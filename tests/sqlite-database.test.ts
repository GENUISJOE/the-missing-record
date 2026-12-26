import { describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import {
  ARCHIVE_HUB_SAVE_KEY,
  GameDatabase,
  MUTE_SETTING_KEY,
  QUALITY_SETTING_KEY,
  SCHEMA_VERSION,
  initGameDatabase,
  type DatabasePersistenceAdapter,
  type DatabaseSnapshot,
  type SchemaMigration,
} from '../src/engine/database'
import { SAVE_KEY } from '../src/engine/save'
import { ARCHIVE_SEQUENCE_SAVE_KEY, loadArchiveSequence, saveArchiveSequence } from '../src/game/worlds/archive-sequence'
import { ECONOMY_SAVE_KEY, loadEconomyProgress, saveEconomyProgress } from '../src/game/worlds/economy-progress'
import {
  KINGDOM_LEGACY_SAVE_KEY,
  KINGDOM_SAVE_KEY,
  loadKingdomProgress,
  saveKingdomProgress,
} from '../src/game/worlds/kingdom-progress'
import {
  LAND_SAVE_KEY,
  LAND_STATE_KEY,
  loadLandState,
  saveLandState,
} from '../src/game/worlds/land-progress'
import { loadInitialQuality, saveQuality } from '../src/engine/renderer'

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial))
  return {
    map,
    getItem(key: string): string | null {
      return map.has(key) ? map.get(key)! : null
    },
    setItem(key: string, value: string): void {
      map.set(key, String(value))
    },
    snapshot(): Record<string, string> {
      return Object.fromEntries(map.entries())
    },
  }
}

function createFakePersistence(options?: {
  initial?: DatabaseSnapshot | null
  failLoad?: boolean
  failSave?: boolean
}): DatabasePersistenceAdapter & {
  savedSnapshots: DatabaseSnapshot[]
  current: DatabaseSnapshot | null
  inFlightMax: number
} {
  let current: DatabaseSnapshot | null = options?.initial ?? null
  let inFlight = 0
  const savedSnapshots: DatabaseSnapshot[] = []
  const adapter = {
    name: 'fake-indexeddb',
    savedSnapshots,
    inFlightMax: 0,
    get current() {
      return current
    },
    set current(val: DatabaseSnapshot | null) {
      current = val
    },
    async load(): Promise<DatabaseSnapshot | null> {
      if (options?.failLoad) throw new Error('IndexedDB blocked')
      return current
        ? { bytes: new Uint8Array(current.bytes), schemaVersion: current.schemaVersion, updatedAt: current.updatedAt }
        : null
    },
    async save(snapshot: DatabaseSnapshot): Promise<void> {
      inFlight += 1
      if (inFlight > adapter.inFlightMax) adapter.inFlightMax = inFlight
      await new Promise(resolve => setTimeout(resolve, 5))
      try {
        if (options?.failSave) throw new Error('IndexedDB quota exceeded')
        const copy: DatabaseSnapshot = {
          bytes: new Uint8Array(snapshot.bytes),
          schemaVersion: snapshot.schemaVersion,
          updatedAt: snapshot.updatedAt,
        }
        current = copy
        savedSnapshots.push(copy)
      } finally {
        inFlight -= 1
      }
    },
    async clear(): Promise<void> {
      current = null
    },
  }
  return adapter
}

function buildFullLegacyData() {
  return {
    [ARCHIVE_HUB_SAVE_KEY]: JSON.stringify({
      collected: ['record-fragment', 'stone-palette-fragment', 'missing-cartouche'],
      landUnlocked: true,
      savedAt: '2026-10-01T10:00:00.000Z',
    }),
    [MUTE_SETTING_KEY]: '1',
    [QUALITY_SETTING_KEY]: 'medium',
    [LAND_SAVE_KEY]: JSON.stringify({
      collected: ['land-seal-fragment'],
      savedAt: '2026-10-02T10:00:00.000Z',
    }),
    [LAND_STATE_KEY]: JSON.stringify({
      collected: ['land-seal-fragment'],
      clues: ['land-clue-bridge', 'land-clue-marsh', 'land-clue-stela'],
      judgmentPassed: true,
      judgmentAnswers: {
        'stage-1': { optionId: 'a', correct: true },
      },
      archiveRestored: true,
      missionComplete: true,
      economyUnlocked: true,
      playerPose: { x: 12.5, y: 1, z: -42.25, yaw: 1.57 },
      savedAt: '2026-10-02T10:00:00.000Z',
    }),
    [ECONOMY_SAVE_KEY]: JSON.stringify({
      collected: ['economy-missing-register'],
      activities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing', 'boat-transport', 'donkey-transport', 'market-trade', 'state-role', 'record-comparison', 'hidden-chamber', 'scribe-confirm'],
      state: {
        irrigationGatesOpen: true,
        produce: 6,
        fishCaught: 3,
        boatDocked: true,
        boatUnloaded: true,
        tradeCompleted: true,
        scribeConfirmed: true,
      },
      playerPose: { x: 4, y: 0.5, z: -8, yaw: 0.25 },
    }),
    [KINGDOM_SAVE_KEY]: JSON.stringify({
      missions: ['pharaoh-governor', 'vizier-grain', 'craftsman-bricks', 'worker-textiles'],
      state: {
        pharaohBriefed: true,
        unfinishedRecordCollected: true,
        palettePieceCollected: true,
        pharaohPaletteInspected: true,
        pharaohReported: true,
        vizierReported: true,
        craftsmanReported: true,
        workerReported: true,
        grainBinsChecked: 3,
        bricksPressed: 3,
        textilePasses: 3,
      },
      playerPose: { x: -3, y: 0, z: 14, yaw: -0.5 },
    }),
    [KINGDOM_LEGACY_SAVE_KEY]: JSON.stringify({
      activities: ['brief-pharaoh', 'inspect-governor-office'],
    }),
    [ARCHIVE_SEQUENCE_SAVE_KEY]: JSON.stringify({
      deposited: ['economy-missing-register', 'stone-palette-fragment'],
      finaleStarted: false,
      finaleCompleted: false,
      replayUnlocked: ['economy'],
    }),
    [SAVE_KEY]: JSON.stringify({
      version: 1,
      locale: 'en',
      musicVolume: 0.45,
      sfxVolume: 0.9,
      muted: true,
      sensitivity: 1.4,
      invertY: true,
      quality: 'low',
      reducedMotion: true,
      tutorialDone: true,
      playerName: 'SCRIBE',
      leaderboard: [{ name: 'SCRIBE', score: 1200, seconds: 95, at: 1700000000000 }],
    }),
  }
}

describe('Embedded SQLite database (sql.js + IndexedDB)', () => {
  it('1. initializes SQLite with foreign keys enabled and expected schema tables', async () => {
    const persistence = createFakePersistence()
    const handle = await initGameDatabase({ persistence, legacyStorage: createMemoryStorage() })
    try {
      expect(handle.backend).toBe('sqlite-indexeddb')
      expect(handle.schemaVersion).toBe(SCHEMA_VERSION)
      expect(handle.db).not.toBeNull()
      const db = handle.db!

      const fk = db.queryOne<{ foreign_keys: number }>('PRAGMA foreign_keys;')
      expect(fk?.foreign_keys).toBe(1)
      expect(db.checkIntegrity()).toBe(true)

      const tables = db
        .query<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
        .map(row => row.name)
      for (const required of [
        'app_state',
        'collected_evidence',
        'completed_activities',
        'game_settings',
        'player_profile',
        'schema_migrations',
        'world_progress',
      ]) {
        expect(tables).toContain(required)
      }

      const summary = db.getSummary()
      expect(summary.counts.worldProgress).toBe(4)
      expect(summary.counts.playerProfile).toBe(1)
      expect(summary.counts.schemaMigrations).toBe(1)
    } finally {
      await handle.close()
    }
  })

  it('2. supports versioned schema migrations transactionally and skips already applied versions', async () => {
    const SQL = await initSqlJs()
    const extraMigrations: SchemaMigration[] = [
      {
        version: 1,
        name: 'initial_v1',
        up: db => {
          db.run(`
            CREATE TABLE IF NOT EXISTS sample_items (id INTEGER PRIMARY KEY, label TEXT NOT NULL);
          `)
        },
      },
      {
        version: 2,
        name: 'add_notes_column',
        up: db => {
          db.run('ALTER TABLE sample_items ADD COLUMN note TEXT NOT NULL DEFAULT "";')
        },
      },
    ]

    const first = new GameDatabase(SQL, { migrations: extraMigrations.slice(0, 1) })
    expect(first.schemaVersion).toBe(1)
    first.execute('INSERT INTO sample_items (id, label) VALUES (?, ?)', [1, 'papyrus'])
    const v1Bytes = first.exportBytes()
    first.close()

    const upgraded = new GameDatabase(SQL, { initialBytes: v1Bytes, migrations: extraMigrations })
    expect(upgraded.schemaVersion).toBe(2)
    expect(upgraded.migrationResult.appliedVersions).toEqual([2])
    expect(upgraded.queryOne<{ id: number; label: string; note: string }>('SELECT * FROM sample_items WHERE id = ?', [1]))
      .toEqual({ id: 1, label: 'papyrus', note: '' })
    upgraded.close()

    // Re-running with same version applies zero new migrations
    const rerun = new GameDatabase(SQL, { initialBytes: v1Bytes, migrations: extraMigrations })
    expect(rerun.migrationResult.appliedVersions).toEqual([2])
    rerun.close()
  })

  it('3. handles parameterized insert, update, delete, foreign keys, and injection-safe strings', async () => {
    const persistence = createFakePersistence()
    const handle = await initGameDatabase({ persistence, legacyStorage: createMemoryStorage() })
    try {
      const db = handle.db!
      const hostile = "'; DROP TABLE world_progress; --"
      db.setSetting('custom_note', hostile)
      expect(db.getSetting('custom_note')).toBe(hostile)

      db.saveArchiveHubState(['record-fragment'], true, '2026-11-01T00:00:00.000Z')
      expect(db.loadArchiveHubState().collected).toEqual(['record-fragment'])

      db.saveArchiveHubState(['record-fragment', 'missing-cartouche'], true, '2026-11-02T00:00:00.000Z')
      expect(db.loadArchiveHubState().collected).toEqual(['missing-cartouche', 'record-fragment'])

      // Foreign key constraint rejects unknown world_id
      expect(() => {
        db.execute(
          "INSERT INTO collected_evidence (world_id, evidence_id, kind, collected_at) VALUES (?, ?, 'evidence', ?)",
          ['unknown-world', 'fake-item', new Date().toISOString()],
        )
      }).toThrow()

      // Check constraint rejects invalid evidence kind
      expect(() => {
        db.execute(
          "INSERT INTO collected_evidence (world_id, evidence_id, kind, collected_at) VALUES ('archive', 'fake-item', 'invalid-kind', ?)",
          [new Date().toISOString()],
        )
      }).toThrow()

      // World rows still intact after hostile input
      expect(db.getSummary().counts.worldProgress).toBe(4)
    } finally {
      await handle.close()
    }
  })

  it('4. rolls back transactions cleanly on error without corrupting prior state', async () => {
    const persistence = createFakePersistence()
    const handle = await initGameDatabase({ persistence, legacyStorage: createMemoryStorage() })
    try {
      const db = handle.db!
      db.setSetting('quality', 'high')

      expect(() => {
        db.runInTransaction(() => {
          db.execute("UPDATE game_settings SET value = 'low' WHERE key = 'quality'")
          // Trigger constraint failure mid-transaction
          db.execute(
            "INSERT INTO collected_evidence (world_id, evidence_id, kind, collected_at) VALUES ('nope', 'x', 'evidence', 'now')",
          )
        })
      }).toThrow()

      expect(db.getSetting('quality')).toBe('high')
      expect(db.getSummary().counts.collectedEvidence).toBe(0)
    } finally {
      await handle.close()
    }
  })

  it('5 & 6. persists SQLite bytes to IndexedDB and recovers full state on reload even when localStorage is empty', async () => {
    const persistence = createFakePersistence()

    // Session 1: play and save across all domains
    const session1 = await initGameDatabase({ persistence, legacyStorage: createMemoryStorage() })
    session1.storage.setItem(ARCHIVE_HUB_SAVE_KEY, JSON.stringify({
      collected: ['record-fragment', 'missing-cartouche'],
      landUnlocked: true,
      savedAt: '2026-12-01T12:00:00.000Z',
    }))
    session1.storage.setItem(MUTE_SETTING_KEY, '1')
    saveQuality('medium', session1.storage)
    saveLandState(session1.storage, {
      collected: ['land-seal-fragment'],
      clues: ['land-clue-bridge'],
      judgmentPassed: true,
      judgmentAnswers: {},
      archiveRestored: true,
      missionComplete: true,
      economyUnlocked: true,
      playerPose: { x: 1, y: 2, z: 3, yaw: 0.5 },
    })
    saveEconomyProgress(session1.storage, {
      collected: ['economy-missing-register'],
      activities: ['scribe-briefing', 'irrigation'],
      state: { irrigationGatesOpen: true, produce: 4 },
      playerPose: { x: 5, y: 0, z: -10, yaw: 1 },
    })
    saveKingdomProgress(session1.storage, {
      missions: ['pharaoh-governor'],
      state: { pharaohBriefed: true, unfinishedRecordCollected: true, palettePieceCollected: true },
      playerPose: { x: -2, y: 0, z: 8, yaw: -1 },
    })
    saveArchiveSequence(session1.storage, {
      deposited: ['economy-missing-register'],
      finaleStarted: false,
      finaleCompleted: false,
      replayUnlocked: ['economy'],
    })

    const flushed = await session1.flush()
    expect(flushed).toBe(true)
    expect(persistence.current).not.toBeNull()
    expect(persistence.current!.bytes.byteLength).toBeGreaterThan(100)
    await session1.close()

    // Session 2: completely empty localStorage — loads exclusively from IndexedDB SQLite bytes
    const session2 = await initGameDatabase({ persistence, legacyStorage: createMemoryStorage() })
    try {
      expect(session2.backend).toBe('sqlite-indexeddb')
      expect(session2.recoveredFromCorruption).toBe(false)
      expect(JSON.parse(session2.storage.getItem(ARCHIVE_HUB_SAVE_KEY)!).collected).toEqual([
        'missing-cartouche',
        'record-fragment',
      ])
      expect(session2.storage.getItem(MUTE_SETTING_KEY)).toBe('1')
      expect(loadInitialQuality(session2.storage)).toBe('medium')

      const land = loadLandState(session2.storage)
      expect(land.collected).toEqual(['land-seal-fragment'])
      expect(land.clues).toEqual(['land-clue-bridge'])
      expect(land.archiveRestored).toBe(true)
      expect(land.playerPose).toEqual({ x: 1, y: 2, z: 3, yaw: 0.5 })

      const econ = loadEconomyProgress(session2.storage)
      expect(econ.collected).toEqual(['economy-missing-register'])
      expect(econ.activities).toEqual(['irrigation', 'scribe-briefing'])
      expect(econ.state?.produce).toBe(4)

      const kingdom = loadKingdomProgress(session2.storage)
      expect(kingdom.missions).toEqual(['pharaoh-governor'])
      expect(kingdom.state?.palettePieceCollected).toBe(true)

      const seq = loadArchiveSequence(session2.storage)
      expect(seq.deposited).toEqual(['economy-missing-register'])
      expect(seq.replayUnlocked).toEqual(['economy'])
    } finally {
      await session2.close()
    }
  })

  it('7. migrates ALL legacy localStorage keys into normalized SQLite tables and preserves original backup', async () => {
    const legacy = createMemoryStorage(buildFullLegacyData())
    const originalSnapshot = legacy.snapshot()
    const persistence = createFakePersistence()

    const handle = await initGameDatabase({ persistence, legacyStorage: legacy })
    try {
      expect(handle.migration.status).toBe('migrated')
      expect(handle.migration.backupRetained).toBe(true)
      expect(handle.migration.migratedKeys.length).toBeGreaterThanOrEqual(10)

      // Original localStorage backup MUST remain untouched
      expect(legacy.snapshot()).toEqual(originalSnapshot)

      const db = handle.db!
      expect(db.loadArchiveHubState().collected).toHaveLength(3)
      expect(db.loadLandDomainState().collected).toEqual(['land-seal-fragment'])
      expect(db.loadLandDomainState().clues).toEqual(['land-clue-bridge', 'land-clue-marsh', 'land-clue-stela'])
      expect(db.loadLandDomainState().playerPose).toEqual({ x: 12.5, y: 1, z: -42.25, yaw: 1.57 })
      expect(db.loadEconomyDomainState().activities).toHaveLength(12)
      expect(db.loadEconomyDomainState().state?.scribeConfirmed).toBe(true)
      expect(db.loadKingdomDomainState().missions).toHaveLength(4)
      expect(db.loadKingdomDomainState().state?.palettePieceCollected).toBe(true)
      expect(db.loadArchiveSequenceDomainState().deposited).toEqual([
        'economy-missing-register',
        'stone-palette-fragment',
      ])
      expect(db.loadArchiveSequenceDomainState().replayUnlocked).toEqual(['economy'])
      expect(db.getSetting('muted')).toBe('1')
      expect(db.getSetting('quality')).toBe('medium')
      expect(db.getPlayerProfile().playerName).toBe('SCRIBE')
      expect(db.getPlayerProfile().locale).toBe('en')
      expect(db.getPlayerProfile().tutorialDone).toBe(true)
      expect(handle.storage.getItem(KINGDOM_LEGACY_SAVE_KEY)).toBe(originalSnapshot[KINGDOM_LEGACY_SAVE_KEY])
      expect(JSON.parse(handle.storage.getItem(SAVE_KEY)!).leaderboard).toHaveLength(1)
    } finally {
      await handle.close()
    }
  })

  it('7b. migrates legacy Kingdom activity-array save format and retains legacy backup', async () => {
    const legacy = createMemoryStorage({
      [KINGDOM_SAVE_KEY]: JSON.stringify({
        activities: [
          'brief-pharaoh',
          'inspect-governor-office',
          'recover-governor-record',
          'report-pharaoh',
        ],
      }),
    })
    const persistence = createFakePersistence()
    const handle = await initGameDatabase({ persistence, legacyStorage: legacy })
    try {
      const kingdom = loadKingdomProgress(handle.storage)
      expect(kingdom.missions).toEqual(['pharaoh-governor'])
      expect(kingdom.state?.pharaohReported).toBe(true)
      expect(kingdom.state?.palettePieceCollected).toBeUndefined()
      expect(handle.storage.getItem(KINGDOM_LEGACY_SAVE_KEY)).toBe(legacy.getItem(KINGDOM_SAVE_KEY))
    } finally {
      await handle.close()
    }
  })

  it('8. migration is idempotent, retry-safe, and never overwrites newer SQLite data with older legacy saves', async () => {
    const persistence = createFakePersistence()
    const newerDb = await initGameDatabase({ persistence, legacyStorage: createMemoryStorage() })
    newerDb.db!.saveArchiveHubState(
      ['record-fragment', 'stone-palette-fragment', 'missing-cartouche'],
      true,
      '2026-12-20T00:00:00.000Z',
    )
    newerDb.db!.setSetting('quality', 'high')
    await newerDb.flush()
    await newerDb.close()

    // Old legacy save arrives on a DB without migration marker
    const olderLegacy = createMemoryStorage({
      [ARCHIVE_HUB_SAVE_KEY]: JSON.stringify({
        collected: ['record-fragment'],
        landUnlocked: false,
        savedAt: '2026-01-01T00:00:00.000Z',
      }),
      [QUALITY_SETTING_KEY]: 'low',
    })

    const reopened = await initGameDatabase({ persistence, legacyStorage: olderLegacy })
    try {
      expect(reopened.migration.status).toBe('skipped-newer-db')
      expect(reopened.db!.loadArchiveHubState().collected).toHaveLength(3)
      expect(reopened.db!.getSetting('quality')).toBe('high')

      // Retry again: strictly idempotent
      const retry = reopened.db!.migrateFromLegacyStorage(olderLegacy)
      expect(retry.status).toBe('already-migrated')
      expect(retry.migratedKeys).toEqual([])
      expect(reopened.db!.loadArchiveHubState().collected).toHaveLength(3)
    } finally {
      await reopened.close()
    }
  })

  it('9. detects corrupted IndexedDB SQLite bytes, rebuilds cleanly, and recovers from localStorage backup', async () => {
    const legacy = createMemoryStorage(buildFullLegacyData())
    const corruptedPersistence = createFakePersistence({
      initial: {
        bytes: new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0x00, 0x01, 0x02]),
        schemaVersion: 1,
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    })

    const handle = await initGameDatabase({ persistence: corruptedPersistence, legacyStorage: legacy })
    try {
      expect(handle.recoveredFromCorruption).toBe(true)
      expect(handle.db!.checkIntegrity()).toBe(true)
      expect(handle.migration.status).toBe('migrated')
      expect(handle.db!.loadArchiveHubState().collected).toHaveLength(3)
      // Repaired snapshot persisted back to IndexedDB
      expect(corruptedPersistence.savedSnapshots.length).toBeGreaterThan(0)
    } finally {
      await handle.close()
    }
  })

  it('9b. recovers from a truncated SQLite header matching magic prefix', async () => {
    const prefix = new TextEncoder().encode('SQLite format 3\0' + 'x'.repeat(120))
    const persistence = createFakePersistence({
      initial: { bytes: prefix, schemaVersion: 1, updatedAt: '' },
    })
    const handle = await initGameDatabase({ persistence, legacyStorage: createMemoryStorage() })
    try {
      expect(handle.recoveredFromCorruption).toBe(true)
      expect(handle.db!.checkIntegrity()).toBe(true)
    } finally {
      await handle.close()
    }
  })

  it('10. degrades gracefully when IndexedDB is unavailable and mirrors writes to localStorage', async () => {
    const fallbackLocal = createMemoryStorage()
    const failingPersistence = createFakePersistence({ failLoad: true })

    const handle = await initGameDatabase({
      persistence: failingPersistence,
      legacyStorage: fallbackLocal,
    })
    try {
      expect(handle.backend).toBe('sqlite-memory')
      expect(handle.getDiagnostics().lastError).toContain('IndexedDB blocked')
      handle.storage.setItem(MUTE_SETTING_KEY, '1')
      saveQuality('low', handle.storage)
      expect(handle.storage.getItem(MUTE_SETTING_KEY)).toBe('1')
      expect(fallbackLocal.getItem(MUTE_SETTING_KEY)).toBe('1')
      expect(fallbackLocal.getItem(QUALITY_SETTING_KEY)).toBe('low')
    } finally {
      await handle.close()
    }
  })

  it('11. preserves progress during partial category clears and cleanly resets on full reset', async () => {
    const persistence = createFakePersistence()
    const handle = await initGameDatabase({ persistence, legacyStorage: createMemoryStorage() })
    try {
      handle.storage.setItem(ARCHIVE_HUB_SAVE_KEY, JSON.stringify({
        collected: ['record-fragment', 'missing-cartouche'],
        landUnlocked: true,
        savedAt: '2026-12-10T00:00:00.000Z',
      }))
      saveLandState(handle.storage, {
        collected: ['land-seal-fragment'],
        clues: ['land-clue-bridge'],
        judgmentPassed: true,
        judgmentAnswers: {},
        archiveRestored: true,
        missionComplete: true,
        economyUnlocked: true,
      })

      // Clearing Archive discoveries must not wipe LAND progress
      handle.storage.setItem(ARCHIVE_HUB_SAVE_KEY, JSON.stringify({
        collected: [],
        landUnlocked: false,
        savedAt: '2026-12-11T00:00:00.000Z',
      }))
      expect(handle.db!.loadArchiveHubState().collected).toEqual([])
      expect(handle.db!.loadLandDomainState().collected).toEqual(['land-seal-fragment'])

      // Full reset clears normalized evidence & activities
      saveLandState(handle.storage, {
        collected: [],
        clues: [],
        judgmentPassed: false,
        judgmentAnswers: {},
        archiveRestored: false,
        missionComplete: false,
        economyUnlocked: false,
      })
      saveEconomyProgress(handle.storage, { collected: [], activities: [] })
      saveKingdomProgress(handle.storage, { missions: [] })
      saveArchiveSequence(handle.storage, {
        deposited: [],
        finaleStarted: false,
        finaleCompleted: false,
        replayUnlocked: [],
      })
      expect(handle.db!.getSummary().counts.collectedEvidence).toBe(0)
      expect(handle.db!.getSummary().counts.completedActivities).toBe(0)
    } finally {
      await handle.close()
    }
  })

  it('12. serializes concurrent flush calls with zero overlapping IndexedDB writes', async () => {
    const persistence = createFakePersistence()
    const handle = await initGameDatabase({
      persistence,
      legacyStorage: createMemoryStorage(),
      persistDebounceMs: 5000,
    })
    try {
      handle.storage.setItem(MUTE_SETTING_KEY, '1')
      const p1 = handle.flush()
      handle.storage.setItem(QUALITY_SETTING_KEY, 'low')
      const p2 = handle.flush()
      handle.storage.setItem(QUALITY_SETTING_KEY, 'high')
      const p3 = handle.flush()

      const results = await Promise.all([p1, p2, p3])
      expect(results).toEqual([true, true, true])
      expect(persistence.inFlightMax).toBe(1)

      // Verify latest value landed in final persisted snapshot
      const verify = await initGameDatabase({ persistence, legacyStorage: createMemoryStorage() })
      expect(verify.db!.getSetting('muted')).toBe('1')
      expect(verify.db!.getSetting('quality')).toBe('high')
      await verify.close()
    } finally {
      await handle.close()
    }
  })

  it('13. close() waits for an already in-flight save even after dirty becomes false', async () => {
    const createDeferred = <T = void>() => {
      let resolve!: (value: T | PromiseLike<T>) => void
      const promise = new Promise<T>(r => { resolve = r })
      return { promise, resolve }
    }

    const persistence = createFakePersistence()
    let saveGate: {
      started: ReturnType<typeof createDeferred<void>>
      release: ReturnType<typeof createDeferred<void>>
    } | null = null
    let saveCalls = 0
    const baseSave = persistence.save.bind(persistence)
    persistence.save = async (snapshot: DatabaseSnapshot) => {
      saveCalls += 1
      if (saveGate) {
        const activeGate = saveGate
        saveGate = null
        activeGate.started.resolve()
        await activeGate.release.promise
      }
      await baseSave(snapshot)
    }

    const handle = await initGameDatabase({
      persistence,
      legacyStorage: createMemoryStorage(),
      persistDebounceMs: 5000,
    })
    const savesAfterInit = saveCalls

    // Arm explicit gate for the next save, change a setting, and start flush()
    const started = createDeferred<void>()
    const release = createDeferred<void>()
    saveGate = { started, release }

    handle.storage.setItem(MUTE_SETTING_KEY, '1')
    const flushPromise = handle.flush()

    // Wait until the fake IndexedDB adapter confirms save() has started (dirty is now false)
    await started.promise

    // Call close() while the save is still pending
    let closeResolved = false
    const closePromise = handle.close().then(() => {
      closeResolved = true
    })

    // Yield microtasks and verify close() has NOT resolved and db is still open
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
    expect(closeResolved).toBe(false)
    expect(handle.db!.isClosed).toBe(false)

    // Release the pending save and verify both flush() and close() finish cleanly
    release.resolve()
    const [flushOk] = await Promise.all([flushPromise, closePromise])
    expect(flushOk).toBe(true)
    expect(closeResolved).toBe(true)
    expect(handle.db!.isClosed).toBe(true)
    expect(persistence.inFlightMax).toBe(1)
    // No duplicate save triggered by close()
    expect(saveCalls).toBe(savesAfterInit + 1)

    // Reopen and confirm the changed setting survived in persisted SQLite bytes
    const reopened = await initGameDatabase({ persistence, legacyStorage: createMemoryStorage() })
    try {
      expect(reopened.db!.getSetting('muted')).toBe('1')
      expect(reopened.storage.getItem(MUTE_SETTING_KEY)).toBe('1')
    } finally {
      await reopened.close()
    }
  })
})
