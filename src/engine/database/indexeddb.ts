export const INDEXED_DB_NAME = 'the-missing-record-sqlite'
export const INDEXED_DB_VERSION = 1
export const INDEXED_DB_STORE = 'database'
export const INDEXED_DB_KEY = 'primary'

export interface DatabaseSnapshot {
  bytes: Uint8Array
  schemaVersion: number
  updatedAt: string
}

export interface DatabasePersistenceAdapter {
  readonly name: string
  load(): Promise<DatabaseSnapshot | null>
  save(snapshot: DatabaseSnapshot): Promise<void>
  clear(): Promise<void>
}

export function isIndexedDbAvailable(factory?: IDBFactory | undefined): boolean {
  try {
    const idb = factory ?? globalThis.indexedDB
    return Boolean(idb && typeof idb.open === 'function')
  } catch {
    return false
  }
}

function normalizeBytes(value: unknown): Uint8Array | null {
  if (value instanceof Uint8Array) return value
  if (value instanceof ArrayBuffer) return new Uint8Array(value)
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength))
  }
  return null
}

function openDatabase(factory: IDBFactory, name: string, version: number): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest
    try {
      request = factory.open(name, version)
    } catch (error) {
      reject(error)
      return
    }
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(INDEXED_DB_STORE)) {
        db.createObjectStore(INDEXED_DB_STORE)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'))
    request.onblocked = () => reject(new Error('IndexedDB open request was blocked'))
  })
}

export function createIndexedDbPersistence(options?: {
  dbName?: string
  recordKey?: string
  factory?: IDBFactory
}): DatabasePersistenceAdapter {
  const dbName = options?.dbName ?? INDEXED_DB_NAME
  const recordKey = options?.recordKey ?? INDEXED_DB_KEY
  let openPromise: Promise<IDBDatabase> | null = null

  const getDb = async (): Promise<IDBDatabase> => {
    if (!openPromise) {
      const factory = options?.factory ?? globalThis.indexedDB
      if (!isIndexedDbAvailable(factory)) {
        throw new Error('IndexedDB is unavailable in this browser context')
      }
      openPromise = openDatabase(factory, dbName, INDEXED_DB_VERSION).then(db => {
        db.onversionchange = () => {
          db.close()
          openPromise = null
        }
        return db
      }).catch(error => {
        openPromise = null
        throw error
      })
    }
    return openPromise
  }

  return {
    name: 'indexeddb',
    async load(): Promise<DatabaseSnapshot | null> {
      const db = await getDb()
      return new Promise((resolve, reject) => {
        let tx: IDBTransaction
        try {
          tx = db.transaction(INDEXED_DB_STORE, 'readonly')
        } catch (error) {
          reject(error)
          return
        }
        const store = tx.objectStore(INDEXED_DB_STORE)
        const request = store.get(recordKey)
        request.onsuccess = () => {
          const raw = request.result as unknown
          if (raw === undefined || raw === null) {
            resolve(null)
            return
          }
          // Handle both structured snapshot records and raw byte buffers.
          const directBytes = normalizeBytes(raw)
          if (directBytes) {
            resolve({ bytes: directBytes, schemaVersion: 0, updatedAt: '' })
            return
          }
          if (typeof raw === 'object') {
            const record = raw as Partial<DatabaseSnapshot>
            const bytes = normalizeBytes(record.bytes)
            if (bytes) {
              resolve({
                bytes,
                schemaVersion: typeof record.schemaVersion === 'number' ? record.schemaVersion : 0,
                updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : '',
              })
              return
            }
          }
          // Treat unrecognized non-null record as corrupted bytes so recovery triggers cleanly.
          resolve({ bytes: new Uint8Array([0xff, 0xff]), schemaVersion: -1, updatedAt: '' })
        }
        request.onerror = () => reject(request.error ?? new Error('Failed to read SQLite snapshot from IndexedDB'))
      })
    },
    async save(snapshot: DatabaseSnapshot): Promise<void> {
      const db = await getDb()
      const copy: DatabaseSnapshot = {
        bytes: new Uint8Array(snapshot.bytes),
        schemaVersion: snapshot.schemaVersion,
        updatedAt: snapshot.updatedAt,
      }
      return new Promise((resolve, reject) => {
        let tx: IDBTransaction
        try {
          tx = db.transaction(INDEXED_DB_STORE, 'readwrite')
        } catch (error) {
          reject(error)
          return
        }
        const store = tx.objectStore(INDEXED_DB_STORE)
        store.put(copy, recordKey)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error ?? new Error('Failed to write SQLite snapshot to IndexedDB'))
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write transaction aborted'))
      })
    },
    async clear(): Promise<void> {
      const db = await getDb()
      return new Promise((resolve, reject) => {
        let tx: IDBTransaction
        try {
          tx = db.transaction(INDEXED_DB_STORE, 'readwrite')
        } catch (error) {
          reject(error)
          return
        }
        tx.objectStore(INDEXED_DB_STORE).delete(recordKey)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error ?? new Error('Failed to clear SQLite snapshot in IndexedDB'))
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB delete transaction aborted'))
      })
    },
  }
}
