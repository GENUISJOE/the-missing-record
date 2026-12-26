import { createResilientStorage, type StorageAdapter } from '../save'
import {
  createIndexedDbPersistence,
  isIndexedDbAvailable,
  type DatabasePersistenceAdapter,
} from './indexeddb'
import {
  GameDatabase,
  type DatabaseSummary,
  type LegacyMigrationResult,
} from './sqlite-store'
import { loadSqlJs } from './sqlite-wasm'
import type { SchemaMigration } from './schema'

export type DatabaseBackend = 'sqlite-indexeddb' | 'sqlite-memory' | 'localstorage-fallback'

export interface DatabaseDiagnostics {
  backend: DatabaseBackend
  schemaVersion: number
  persistedToIndexedDb: boolean
  lastPersistedAt: string | null
  recoveredFromCorruption: boolean
  migration: LegacyMigrationResult
  lastError: string | null
  summary: DatabaseSummary | null
}

export interface GameDatabaseHandle {
  readonly backend: DatabaseBackend
  readonly storage: StorageAdapter
  readonly db: GameDatabase | null
  readonly schemaVersion: number
  readonly recoveredFromCorruption: boolean
  readonly migration: LegacyMigrationResult
  flush(): Promise<boolean>
  attachLifecycleFlush(): () => void
  getDiagnostics(): DatabaseDiagnostics
  close(): Promise<void>
}

export interface InitGameDatabaseOptions {
  persistence?: DatabasePersistenceAdapter | null
  legacyStorage?: Pick<Storage, 'getItem' | 'setItem'>
  wasmBinary?: ArrayBuffer | Uint8Array
  locateFile?: (file: string) => string
  migrations?: readonly SchemaMigration[]
  persistDebounceMs?: number
  now?: () => string
}

function getSafeLocalStorage(): Storage | undefined {
  try {
    const candidate = globalThis.localStorage
    if (candidate && typeof candidate.getItem === 'function' && typeof candidate.setItem === 'function') {
      return candidate
    }
  } catch {
    // Restricted browser contexts can throw while accessing localStorage.
  }
  return undefined
}

export async function initGameDatabase(
  options?: InitGameDatabaseOptions,
): Promise<GameDatabaseHandle> {
  const debounceMs = options?.persistDebounceMs ?? 120
  const nowFn = options?.now ?? (() => new Date().toISOString())
  const legacyStorage = options?.legacyStorage ?? getSafeLocalStorage()

  let persistence: DatabasePersistenceAdapter | null = null
  if (options?.persistence !== undefined) {
    persistence = options.persistence
  } else if (isIndexedDbAvailable()) {
    persistence = createIndexedDbPersistence()
  }

  let SQL
  try {
    SQL = await loadSqlJs({
      wasmBinary: options?.wasmBinary,
      locateFile: options?.locateFile,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const fallbackStorage = options?.legacyStorage ?? createResilientStorage()
    return {
      backend: 'localstorage-fallback',
      storage: fallbackStorage,
      db: null,
      schemaVersion: 0,
      recoveredFromCorruption: false,
      migration: {
        status: 'failed',
        migratedKeys: [],
        skippedKeys: [],
        backupRetained: Boolean(legacyStorage),
        error: message,
      },
      flush: async () => false,
      attachLifecycleFlush: () => () => {},
      getDiagnostics: () => ({
        backend: 'localstorage-fallback',
        schemaVersion: 0,
        persistedToIndexedDb: false,
        lastPersistedAt: null,
        recoveredFromCorruption: false,
        migration: {
          status: 'failed',
          migratedKeys: [],
          skippedKeys: [],
          backupRetained: Boolean(legacyStorage),
          error: message,
        },
        lastError: message,
        summary: null,
      }),
      close: async () => {},
    }
  }

  let initialBytes: Uint8Array | null = null
  let persistedBackend: DatabaseBackend = persistence ? 'sqlite-indexeddb' : 'sqlite-memory'
  let lastError: string | null = null

  if (persistence) {
    try {
      const snapshot = await persistence.load()
      initialBytes = snapshot?.bytes ?? null
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
      persistence = null
      persistedBackend = 'sqlite-memory'
    }
  }

  let dirty = false
  let persistedToIndexedDb = false
  let lastPersistedAt: string | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let writeChain: Promise<boolean> = Promise.resolve(true)
  let closed = false
  let closePromise: Promise<void> | null = null

  const scheduleFlush = () => {
    if (closed || !persistence) return
    dirty = true
    if (timer !== null) return
    timer = setTimeout(() => {
      timer = null
      void flush()
    }, debounceMs)
  }

  const db = new GameDatabase(SQL, {
    initialBytes,
    migrations: options?.migrations,
    onDirty: scheduleFlush,
    now: nowFn,
  })

  const flush = (): Promise<boolean> => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    if (closed || !persistence) return Promise.resolve(false)

    // Serialize exports & IndexedDB writes so concurrent flushes never race or overlap.
    writeChain = writeChain.then(async () => {
      if (closed || !persistence || db.isClosed) return false
      if (!dirty && persistedToIndexedDb) return true
      dirty = false
      const snapshotBytes = db.exportBytes()
      const updatedAt = nowFn()
      try {
        await persistence.save({
          bytes: snapshotBytes,
          schemaVersion: db.schemaVersion,
          updatedAt,
        })
        persistedToIndexedDb = true
        lastPersistedAt = updatedAt
        return true
      } catch (error) {
        dirty = true
        lastError = error instanceof Error ? error.message : String(error)
        return false
      }
    })
    return writeChain
  }

  // Run idempotent transactional legacy migration before exposing the storage adapter.
  const migration = db.migrateFromLegacyStorage(legacyStorage, { now: nowFn })
  const baseStorage = db.createStorageAdapter()
  const storage: StorageAdapter = {
    getItem: key => baseStorage.getItem(key),
    setItem: (key, value) => {
      baseStorage.setItem(key, value)
      // Keep localStorage untouched as backup when IndexedDB is active;
      // only mirror to localStorage when IndexedDB is unavailable/failed.
      if (!persistence && legacyStorage && typeof (legacyStorage as Storage).setItem === 'function') {
        try {
          legacyStorage.setItem(key, String(value))
        } catch {
          // Ignore blocked or full localStorage in fallback mode.
        }
      }
    },
  }

  // Persist initial/migrated/recovered snapshot so IndexedDB holds a verified copy immediately.
  if (persistence && (initialBytes === null || db.recoveredFromCorruption || migration.migratedKeys.length > 0 || db.migrationResult.appliedVersions.length > 0)) {
    dirty = true
    const ok = await flush()
    if (!ok && !persistedToIndexedDb) {
      persistedBackend = 'sqlite-memory'
    }
  } else if (persistence && initialBytes !== null) {
    persistedToIndexedDb = true
  }

  const attachLifecycleFlush = (): (() => void) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return () => {}
    const handleFlush = () => {
      if (dirty) void flush()
    }
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden' && dirty) void flush()
    }
    window.addEventListener('pagehide', handleFlush)
    window.addEventListener('beforeunload', handleFlush)
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      window.removeEventListener('pagehide', handleFlush)
      window.removeEventListener('beforeunload', handleFlush)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }

  return {
    backend: persistedBackend,
    storage,
    db,
    schemaVersion: db.schemaVersion,
    recoveredFromCorruption: db.recoveredFromCorruption,
    migration,
    flush,
    attachLifecycleFlush,
    getDiagnostics: () => ({
      backend: persistedBackend,
      schemaVersion: db.isClosed ? 0 : db.schemaVersion,
      persistedToIndexedDb,
      lastPersistedAt,
      recoveredFromCorruption: db.recoveredFromCorruption,
      migration,
      lastError,
      summary: db.isClosed ? null : db.getSummary(),
    }),
    close: () => {
      if (closePromise) return closePromise
      closePromise = (async () => {
        if (timer !== null) {
          clearTimeout(timer)
          timer = null
        }
        try {
          if (dirty) {
            await flush()
          } else {
            await writeChain
          }
        } finally {
          closed = true
          if (timer !== null) {
            clearTimeout(timer)
            timer = null
          }
          db.close()
        }
      })()
      return closePromise
    },
  }
}

export {
  GameDatabase,
  ALL_LEGACY_STORAGE_KEYS,
  ARCHIVE_HUB_SAVE_KEY,
  MUTE_SETTING_KEY,
  QUALITY_SETTING_KEY,
  type DatabaseSummary,
  type LegacyMigrationResult,
} from './sqlite-store'
export {
  createIndexedDbPersistence,
  isIndexedDbAvailable,
  INDEXED_DB_NAME,
  INDEXED_DB_STORE,
  INDEXED_DB_KEY,
  type DatabasePersistenceAdapter,
  type DatabaseSnapshot,
} from './indexeddb'
export { SCHEMA_VERSION, WORLD_IDS, type DbWorldId, type SchemaMigration } from './schema'
