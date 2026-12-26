import type { Database } from 'sql.js'

export const SCHEMA_VERSION = 1

export const WORLD_IDS = ['archive', 'land', 'economy', 'kingdom'] as const
export type DbWorldId = (typeof WORLD_IDS)[number]

export type EvidenceKind = 'evidence' | 'clue' | 'final_object'

export interface SchemaMigration {
  version: number
  name: string
  up: (db: Database, nowIso: string) => void
}

export const INITIAL_MIGRATIONS: readonly SchemaMigration[] = [
  {
    version: 1,
    name: 'initial_embedded_sqlite_schema',
    up: (db, nowIso) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          version INTEGER PRIMARY KEY,
          name TEXT NOT NULL,
          applied_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS app_state (
          key TEXT PRIMARY KEY,
          value_json TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS player_profile (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          player_name TEXT NOT NULL DEFAULT 'EXPLORER',
          locale TEXT NOT NULL DEFAULT '',
          tutorial_done INTEGER NOT NULL DEFAULT 0 CHECK (tutorial_done IN (0, 1)),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS world_progress (
          world_id TEXT PRIMARY KEY CHECK (world_id IN ('archive', 'land', 'economy', 'kingdom')),
          mission_complete INTEGER NOT NULL DEFAULT 0 CHECK (mission_complete IN (0, 1)),
          judgment_passed INTEGER NOT NULL DEFAULT 0 CHECK (judgment_passed IN (0, 1)),
          economy_unlocked INTEGER NOT NULL DEFAULT 0 CHECK (economy_unlocked IN (0, 1)),
          land_unlocked INTEGER NOT NULL DEFAULT 0 CHECK (land_unlocked IN (0, 1)),
          archive_restored INTEGER NOT NULL DEFAULT 0 CHECK (archive_restored IN (0, 1)),
          deposited_in_archive INTEGER NOT NULL DEFAULT 0 CHECK (deposited_in_archive IN (0, 1)),
          replay_unlocked INTEGER NOT NULL DEFAULT 0 CHECK (replay_unlocked IN (0, 1)),
          pose_x REAL,
          pose_y REAL,
          pose_z REAL,
          pose_yaw REAL,
          state_json TEXT NOT NULL DEFAULT '{}',
          saved_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS collected_evidence (
          world_id TEXT NOT NULL,
          evidence_id TEXT NOT NULL,
          kind TEXT NOT NULL DEFAULT 'evidence' CHECK (kind IN ('evidence', 'clue', 'final_object')),
          collected_at TEXT NOT NULL,
          PRIMARY KEY (world_id, evidence_id, kind),
          FOREIGN KEY (world_id) REFERENCES world_progress(world_id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS completed_activities (
          world_id TEXT NOT NULL,
          activity_id TEXT NOT NULL,
          completed_at TEXT NOT NULL,
          PRIMARY KEY (world_id, activity_id),
          FOREIGN KEY (world_id) REFERENCES world_progress(world_id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS game_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_collected_evidence_world_kind
          ON collected_evidence(world_id, kind);

        CREATE INDEX IF NOT EXISTS idx_completed_activities_world
          ON completed_activities(world_id);

        CREATE INDEX IF NOT EXISTS idx_world_progress_updated
          ON world_progress(updated_at);
      `)

      const seedWorld = db.prepare(`
        INSERT OR IGNORE INTO world_progress (
          world_id, mission_complete, judgment_passed, economy_unlocked, land_unlocked,
          archive_restored, deposited_in_archive, replay_unlocked, state_json, saved_at, updated_at
        ) VALUES (?, 0, 0, 0, 0, 0, 0, 0, '{}', '', ?)
      `)
      try {
        for (const worldId of WORLD_IDS) {
          seedWorld.run([worldId, nowIso])
        }
      } finally {
        seedWorld.free()
      }

      const seedProfile = db.prepare(`
        INSERT OR IGNORE INTO player_profile (id, player_name, locale, tutorial_done, created_at, updated_at)
        VALUES (1, 'EXPLORER', '', 0, ?, ?)
      `)
      try {
        seedProfile.run([nowIso, nowIso])
      } finally {
        seedProfile.free()
      }
    },
  },
]

export function getAppliedSchemaVersion(db: Database): number {
  const tableCheck = db.exec(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'",
  )
  if (!tableCheck.length || !tableCheck[0].values.length) return 0
  const result = db.exec('SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations')
  const raw = result[0]?.values[0]?.[0]
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : 0
}

export function applySchemaMigrations(
  db: Database,
  migrations: readonly SchemaMigration[] = INITIAL_MIGRATIONS,
  nowIso: string = new Date().toISOString(),
): { fromVersion: number; toVersion: number; appliedVersions: number[] } {
  db.run('PRAGMA foreign_keys = ON;')
  db.run(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `)

  const fromVersion = getAppliedSchemaVersion(db)
  const appliedVersions: number[] = []
  const ordered = [...migrations].sort((a, b) => a.version - b.version)

  for (const migration of ordered) {
    if (migration.version <= fromVersion) continue
    db.run('BEGIN TRANSACTION;')
    try {
      migration.up(db, nowIso)
      const record = db.prepare(
        'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
      )
      try {
        record.run([migration.version, migration.name, nowIso])
      } finally {
        record.free()
      }
      db.run('COMMIT;')
      appliedVersions.push(migration.version)
    } catch (error) {
      try {
        db.run('ROLLBACK;')
      } catch {
        // SQLite may already have rolled back automatically.
      }
      throw error
    }
  }

  const toVersion = getAppliedSchemaVersion(db)
  return { fromVersion, toVersion, appliedVersions }
}
