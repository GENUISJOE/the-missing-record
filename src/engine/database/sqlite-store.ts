import type { Database, SqlJsStatic, SqlValue } from 'sql.js'
import { SAVE_KEY, parseSave, type Quality, type SaveData, type StorageAdapter } from '../save'
import {
  ARCHIVE_SEQUENCE_SAVE_KEY,
  normalizeArchiveSequence,
  type ArchiveSequenceState,
} from '../../game/worlds/archive-sequence'
import {
  ECONOMY_SAVE_KEY,
  loadEconomyProgress,
  type EconomyProgress,
} from '../../game/worlds/economy-progress'
import {
  KINGDOM_LEGACY_SAVE_KEY,
  KINGDOM_SAVE_KEY,
  loadKingdomProgress,
  type KingdomProgress,
} from '../../game/worlds/kingdom-progress'
import {
  LAND_EVIDENCE_ID,
  LAND_SAVE_KEY,
  LAND_STATE_KEY,
  loadLandState,
  type LandPersistentState,
} from '../../game/worlds/land-progress'
import {
  INITIAL_MIGRATIONS,
  SCHEMA_VERSION,
  applySchemaMigrations,
  getAppliedSchemaVersion,
  type DbWorldId,
  type EvidenceKind,
  type SchemaMigration,
} from './schema'

export const ARCHIVE_HUB_SAVE_KEY = 'missing-record.archive-hub.progress.v1'
export const MUTE_SETTING_KEY = 'missing-record.muted.v1'
export const QUALITY_SETTING_KEY = 'missing-record.quality.v1'

export const ALL_LEGACY_STORAGE_KEYS = [
  ARCHIVE_HUB_SAVE_KEY,
  MUTE_SETTING_KEY,
  QUALITY_SETTING_KEY,
  LAND_SAVE_KEY,
  LAND_STATE_KEY,
  ECONOMY_SAVE_KEY,
  KINGDOM_SAVE_KEY,
  KINGDOM_LEGACY_SAVE_KEY,
  ARCHIVE_SEQUENCE_SAVE_KEY,
  SAVE_KEY,
] as const

const ARCHIVE_EVIDENCE_IDS = new Set(['record-fragment', 'stone-palette-fragment', 'missing-cartouche'])
const LEGACY_MIGRATION_STATE_KEY = 'legacy_migration_v1'
const KINGDOM_LEGACY_BACKUP_STATE_KEY = 'kingdom_legacy_backup'
const GENERIC_SAVE_EXTRA_STATE_KEY = 'game3d_save_extra'
const ARCHIVE_SEQUENCE_STATE_KEY = 'archive_sequence'
const KV_PREFIX = 'kv:'

const SQLITE_HEADER_MAGIC = 'SQLite format 3\0'

export interface LegacyMigrationResult {
  status: 'migrated' | 'already-migrated' | 'no-legacy-data' | 'skipped-newer-db' | 'failed'
  migratedKeys: string[]
  skippedKeys: string[]
  backupRetained: boolean
  error?: string
}

export interface DatabaseSummary {
  schemaVersion: number
  integrityOk: boolean
  counts: {
    appState: number
    playerProfile: number
    worldProgress: number
    collectedEvidence: number
    completedActivities: number
    gameSettings: number
    schemaMigrations: number
  }
  migrationStatus: Record<string, unknown> | null
}

function hasValidSqliteHeader(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 100) return false
  for (let i = 0; i < SQLITE_HEADER_MAGIC.length; i += 1) {
    if (bytes[i] !== SQLITE_HEADER_MAGIC.charCodeAt(i)) return false
  }
  return true
}

function safeParseJson(raw: string | null | undefined): Record<string, unknown> | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

function extractSavedAt(raw: string | null | undefined): string {
  const parsed = safeParseJson(raw)
  return typeof parsed?.savedAt === 'string' ? parsed.savedAt : ''
}

function isTimestampNewerOrEqual(candidate: string, existing: string): boolean {
  if (!existing) return false
  if (!candidate) return true
  const existingMs = Date.parse(existing)
  const candidateMs = Date.parse(candidate)
  if (!Number.isFinite(existingMs) || !Number.isFinite(candidateMs)) return false
  return existingMs >= candidateMs
}

function readSingleValue(storage: Pick<Storage, 'getItem'>, key: string): string | null {
  try {
    return storage.getItem(key)
  } catch {
    return null
  }
}

function createMapAdapter(entries: Map<string, string>): StorageAdapter {
  return {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => { entries.set(key, String(value)) },
  }
}

export class GameDatabase {
  private readonly db: Database
  readonly recoveredFromCorruption: boolean
  readonly migrationResult: { fromVersion: number; toVersion: number; appliedVersions: number[] }
  private readonly cache = new Map<string, string>()
  private readonly onDirty?: () => void
  private closed = false

  constructor(
    SQL: SqlJsStatic,
    options?: {
      initialBytes?: Uint8Array | null
      migrations?: readonly SchemaMigration[]
      onDirty?: () => void
      now?: () => string
    },
  ) {
    this.onDirty = options?.onDirty
    const nowIso = options?.now ? options.now() : new Date().toISOString()
    let instance: Database | null = null
    let recovered = false

    const bytes = options?.initialBytes
    if (bytes && bytes.byteLength > 0) {
      if (!hasValidSqliteHeader(bytes)) {
        recovered = true
      } else {
        try {
          const candidate = new SQL.Database(bytes)
          const check = candidate.exec('PRAGMA integrity_check;')
          const verdict = check[0]?.values[0]?.[0]
          if (verdict !== 'ok') {
            candidate.close()
            recovered = true
          } else {
            instance = candidate
          }
        } catch {
          recovered = true
        }
      }
    }

    this.db = instance ?? new SQL.Database()
    this.recoveredFromCorruption = recovered
    this.migrationResult = applySchemaMigrations(
      this.db,
      options?.migrations ?? INITIAL_MIGRATIONS,
      nowIso,
    )
    this.hydrateCacheFromDb()
  }

  get schemaVersion(): number {
    return getAppliedSchemaVersion(this.db)
  }

  get isClosed(): boolean {
    return this.closed
  }

  private assertOpen(): void {
    if (this.closed) throw new Error('GameDatabase is closed')
  }

  query<T extends Record<string, SqlValue> = Record<string, SqlValue>>(
    sql: string,
    params: SqlValue[] = [],
  ): T[] {
    this.assertOpen()
    const stmt = this.db.prepare(sql)
    const rows: T[] = []
    try {
      stmt.bind(params)
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as T)
      }
    } finally {
      stmt.free()
    }
    return rows
  }

  queryOne<T extends Record<string, SqlValue> = Record<string, SqlValue>>(
    sql: string,
    params: SqlValue[] = [],
  ): T | null {
    const rows = this.query<T>(sql, params)
    return rows.length ? rows[0] : null
  }

  execute(sql: string, params: SqlValue[] = []): void {
    this.assertOpen()
    const stmt = this.db.prepare(sql)
    try {
      stmt.run(params)
    } finally {
      stmt.free()
    }
  }

  runInTransaction<T>(fn: () => T): T {
    this.assertOpen()
    this.db.run('BEGIN TRANSACTION;')
    try {
      const result = fn()
      this.db.run('COMMIT;')
      return result
    } catch (error) {
      try {
        this.db.run('ROLLBACK;')
      } catch {
        // Ignore rollback errors if SQLite already reverted.
      }
      throw error
    }
  }

  checkIntegrity(): boolean {
    this.assertOpen()
    const row = this.queryOne<{ integrity_check?: string }>('PRAGMA integrity_check;')
    return row?.integrity_check === 'ok'
  }

  exportBytes(): Uint8Array {
    this.assertOpen()
    return this.db.export()
  }

  close(): void {
    if (this.closed) return
    this.closed = true
    this.db.close()
  }

  private markDirty(): void {
    this.onDirty?.()
  }

  private setAppStateRow(key: string, value: unknown, nowIso: string): void {
    this.execute(
      `INSERT INTO app_state (key, value_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      [key, JSON.stringify(value), nowIso],
    )
  }

  setAppState(key: string, value: unknown, nowIso = new Date().toISOString()): void {
    this.setAppStateRow(key, value, nowIso)
    this.markDirty()
  }

  getAppState<T = unknown>(key: string): T | null {
    const row = this.queryOne<{ value_json: string }>(
      'SELECT value_json FROM app_state WHERE key = ?',
      [key],
    )
    if (!row) return null
    try {
      return JSON.parse(row.value_json) as T
    } catch {
      return null
    }
  }

  private setSettingRow(key: string, value: string, nowIso: string): void {
    this.execute(
      `INSERT INTO game_settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [key, value, nowIso],
    )
  }

  setSetting(key: string, value: string, nowIso = new Date().toISOString()): void {
    this.setSettingRow(key, value, nowIso)
    if (key === 'muted') this.cache.set(MUTE_SETTING_KEY, value === '1' ? '1' : '0')
    if (key === 'quality') this.cache.set(QUALITY_SETTING_KEY, value)
    this.markDirty()
  }

  getSetting(key: string): string | null {
    const row = this.queryOne<{ value: string }>(
      'SELECT value FROM game_settings WHERE key = ?',
      [key],
    )
    return row ? row.value : null
  }

  getAllSettings(): Record<string, string> {
    const rows = this.query<{ key: string; value: string }>('SELECT key, value FROM game_settings')
    const out: Record<string, string> = {}
    for (const row of rows) out[row.key] = row.value
    return out
  }

  private replaceEvidenceForWorld(
    worldId: DbWorldId,
    kind: EvidenceKind,
    ids: readonly string[],
    nowIso: string,
  ): void {
    this.execute('DELETE FROM collected_evidence WHERE world_id = ? AND kind = ?', [worldId, kind])
    const uniqueIds = Array.from(new Set(ids))
    for (const id of uniqueIds) {
      this.execute(
        `INSERT OR REPLACE INTO collected_evidence (world_id, evidence_id, kind, collected_at)
         VALUES (?, ?, ?, ?)`,
        [worldId, id, kind, nowIso],
      )
    }
  }

  private replaceActivitiesForWorld(
    worldId: DbWorldId,
    ids: readonly string[],
    nowIso: string,
  ): void {
    this.execute('DELETE FROM completed_activities WHERE world_id = ?', [worldId])
    const uniqueIds = Array.from(new Set(ids))
    for (const id of uniqueIds) {
      this.execute(
        `INSERT OR REPLACE INTO completed_activities (world_id, activity_id, completed_at)
         VALUES (?, ?, ?)`,
        [worldId, id, nowIso],
      )
    }
  }

  private getEvidenceIds(worldId: DbWorldId, kind: EvidenceKind): string[] {
    return this.query<{ evidence_id: string }>(
      'SELECT evidence_id FROM collected_evidence WHERE world_id = ? AND kind = ? ORDER BY evidence_id ASC',
      [worldId, kind],
    ).map(r => r.evidence_id)
  }

  private getActivityIds(worldId: DbWorldId): string[] {
    return this.query<{ activity_id: string }>(
      'SELECT activity_id FROM completed_activities WHERE world_id = ? ORDER BY activity_id ASC',
      [worldId],
    ).map(r => r.activity_id)
  }

  private writeArchiveHubInternal(
    collected: readonly string[],
    landUnlocked: boolean,
    savedAt: string,
    nowIso: string,
  ): string {
    const valid = Array.from(new Set(collected.filter(id => ARCHIVE_EVIDENCE_IDS.has(id))))
    this.replaceEvidenceForWorld('archive', 'evidence', valid, nowIso)
    this.execute(
      `UPDATE world_progress
       SET land_unlocked = ?, saved_at = ?, updated_at = ?
       WHERE world_id = 'archive'`,
      [landUnlocked ? 1 : 0, savedAt, nowIso],
    )
    const serialized = JSON.stringify({
      collected: valid,
      landUnlocked: Boolean(landUnlocked),
      savedAt,
    })
    this.cache.set(ARCHIVE_HUB_SAVE_KEY, serialized)
    return serialized
  }

  saveArchiveHubState(collected: readonly string[], landUnlocked = false, savedAt?: string): void {
    const nowIso = new Date().toISOString()
    const effectiveSavedAt = savedAt ?? nowIso
    this.runInTransaction(() => {
      this.writeArchiveHubInternal(collected, landUnlocked, effectiveSavedAt, nowIso)
    })
    this.markDirty()
  }

  loadArchiveHubState(): { collected: string[]; landUnlocked: boolean; savedAt: string } {
    const row = this.queryOne<{ land_unlocked: number; saved_at: string }>(
      "SELECT land_unlocked, saved_at FROM world_progress WHERE world_id = 'archive'",
    )
    return {
      collected: this.getEvidenceIds('archive', 'evidence'),
      landUnlocked: Boolean(row?.land_unlocked),
      savedAt: row?.saved_at ?? '',
    }
  }

  private writeLandInternal(state: LandPersistentState, savedAt: string, nowIso: string): string {
    const collected = Array.from(new Set(state.collected.filter(id => id === LAND_EVIDENCE_ID)))
    const clues = Array.from(new Set(state.clues))
    const hasPapyrus = collected.includes(LAND_EVIDENCE_ID)
    const missionComplete = Boolean(state.missionComplete || hasPapyrus)
    const economyUnlocked = Boolean(state.economyUnlocked || hasPapyrus)
    const pose = state.playerPose

    this.replaceEvidenceForWorld('land', 'evidence', collected, nowIso)
    this.replaceEvidenceForWorld('land', 'clue', clues, nowIso)

    this.execute(
      `UPDATE world_progress
       SET mission_complete = ?, judgment_passed = ?, economy_unlocked = ?, archive_restored = ?,
           pose_x = ?, pose_y = ?, pose_z = ?, pose_yaw = ?,
           state_json = ?, saved_at = ?, updated_at = ?
       WHERE world_id = 'land'`,
      [
        missionComplete ? 1 : 0,
        state.judgmentPassed ? 1 : 0,
        economyUnlocked ? 1 : 0,
        state.archiveRestored ? 1 : 0,
        pose ? pose.x : null,
        pose ? pose.y : null,
        pose ? pose.z : null,
        pose ? pose.yaw : null,
        JSON.stringify({ judgmentAnswers: state.judgmentAnswers ?? {} }),
        savedAt,
        nowIso,
      ],
    )

    const progressSerialized = JSON.stringify({ collected, savedAt })
    const stateSerialized = JSON.stringify({
      collected,
      clues,
      judgmentPassed: Boolean(state.judgmentPassed),
      judgmentAnswers: state.judgmentAnswers ?? {},
      archiveRestored: Boolean(state.archiveRestored),
      missionComplete,
      economyUnlocked,
      ...(pose ? { playerPose: pose } : {}),
      savedAt,
    })
    this.cache.set(LAND_SAVE_KEY, progressSerialized)
    this.cache.set(LAND_STATE_KEY, stateSerialized)
    return stateSerialized
  }

  saveLandDomainState(state: LandPersistentState, savedAt?: string): void {
    const nowIso = new Date().toISOString()
    const effectiveSavedAt = savedAt ?? nowIso
    this.runInTransaction(() => {
      this.writeLandInternal(state, effectiveSavedAt, nowIso)
    })
    this.markDirty()
  }

  loadLandDomainState(): LandPersistentState & { savedAt: string } {
    const row = this.queryOne<{
      mission_complete: number
      judgment_passed: number
      economy_unlocked: number
      archive_restored: number
      pose_x: number | null
      pose_y: number | null
      pose_z: number | null
      pose_yaw: number | null
      state_json: string
      saved_at: string
    }>("SELECT * FROM world_progress WHERE world_id = 'land'")
    const collected = this.getEvidenceIds('land', 'evidence')
    const clues = this.getEvidenceIds('land', 'clue')
    const extra = safeParseJson(row?.state_json)
    const pose =
      row &&
      row.pose_x !== null &&
      row.pose_y !== null &&
      row.pose_z !== null &&
      row.pose_yaw !== null
        ? { x: row.pose_x, y: row.pose_y, z: row.pose_z, yaw: row.pose_yaw }
        : undefined
    return {
      collected,
      clues,
      judgmentPassed: Boolean(row?.judgment_passed),
      judgmentAnswers: (extra?.judgmentAnswers ?? {}) as LandPersistentState['judgmentAnswers'],
      archiveRestored: Boolean(row?.archive_restored),
      missionComplete: Boolean(row?.mission_complete),
      economyUnlocked: Boolean(row?.economy_unlocked),
      ...(pose ? { playerPose: pose } : {}),
      savedAt: row?.saved_at ?? '',
    }
  }

  private writeEconomyInternal(progress: EconomyProgress, savedAt: string, nowIso: string): string {
    const collected = Array.from(new Set(progress.collected))
    const activities = Array.from(new Set(progress.activities))
    const pose = progress.playerPose
    const statePayload = progress.state ?? {}

    this.replaceEvidenceForWorld('economy', 'evidence', collected, nowIso)
    this.replaceActivitiesForWorld('economy', activities, nowIso)

    this.execute(
      `UPDATE world_progress
       SET mission_complete = ?, pose_x = ?, pose_y = ?, pose_z = ?, pose_yaw = ?,
           state_json = ?, saved_at = ?, updated_at = ?
       WHERE world_id = 'economy'`,
      [
        activities.includes('scribe-confirm') ? 1 : 0,
        pose ? pose.x : null,
        pose ? pose.y : null,
        pose ? pose.z : null,
        pose ? pose.yaw : null,
        JSON.stringify(statePayload),
        savedAt,
        nowIso,
      ],
    )

    const serialized = JSON.stringify({
      collected,
      activities,
      ...(progress.state ? { state: progress.state } : {}),
      ...(pose ? { playerPose: pose } : {}),
    })
    this.cache.set(ECONOMY_SAVE_KEY, serialized)
    return serialized
  }

  saveEconomyDomainState(progress: EconomyProgress, savedAt?: string): void {
    const nowIso = new Date().toISOString()
    const effectiveSavedAt = savedAt ?? nowIso
    this.runInTransaction(() => {
      this.writeEconomyInternal(progress, effectiveSavedAt, nowIso)
    })
    this.markDirty()
  }

  loadEconomyDomainState(): EconomyProgress & { savedAt: string } {
    const row = this.queryOne<{
      pose_x: number | null
      pose_y: number | null
      pose_z: number | null
      pose_yaw: number | null
      state_json: string
      saved_at: string
    }>("SELECT * FROM world_progress WHERE world_id = 'economy'")
    const collected = this.getEvidenceIds('economy', 'evidence')
    const activities = this.getActivityIds('economy') as EconomyProgress['activities']
    const stateObj = safeParseJson(row?.state_json)
    const pose =
      row &&
      row.pose_x !== null &&
      row.pose_y !== null &&
      row.pose_z !== null &&
      row.pose_yaw !== null
        ? { x: row.pose_x, y: row.pose_y, z: row.pose_z, yaw: row.pose_yaw }
        : undefined
    return {
      collected,
      activities,
      ...(stateObj && Object.keys(stateObj).length ? { state: stateObj as EconomyProgress['state'] } : {}),
      ...(pose ? { playerPose: pose } : {}),
      savedAt: row?.saved_at ?? '',
    }
  }

  private writeKingdomInternal(progress: KingdomProgress, savedAt: string, nowIso: string): string {
    const missions = Array.from(new Set(progress.missions ?? []))
    const stateObj = progress.state ?? {}
    const pose = progress.playerPose
    const kingdomEvidence: string[] = []
    if (stateObj.unfinishedRecordCollected) kingdomEvidence.push('kingdom-unfinished-record')
    if (stateObj.palettePieceCollected) kingdomEvidence.push('stone-palette-fragment')

    this.replaceEvidenceForWorld('kingdom', 'evidence', kingdomEvidence, nowIso)
    this.replaceActivitiesForWorld('kingdom', missions, nowIso)

    this.execute(
      `UPDATE world_progress
       SET mission_complete = ?, pose_x = ?, pose_y = ?, pose_z = ?, pose_yaw = ?,
           state_json = ?, saved_at = ?, updated_at = ?
       WHERE world_id = 'kingdom'`,
      [
        missions.length === 4 && Boolean(stateObj.palettePieceCollected) ? 1 : 0,
        pose ? pose.x : null,
        pose ? pose.y : null,
        pose ? pose.z : null,
        pose ? pose.yaw : null,
        JSON.stringify(stateObj),
        savedAt,
        nowIso,
      ],
    )

    const serialized = JSON.stringify({
      missions,
      ...(progress.state ? { state: progress.state } : {}),
      ...(pose ? { playerPose: pose } : {}),
    })
    this.cache.set(KINGDOM_SAVE_KEY, serialized)
    return serialized
  }

  saveKingdomDomainState(progress: KingdomProgress, savedAt?: string): void {
    const nowIso = new Date().toISOString()
    const effectiveSavedAt = savedAt ?? nowIso
    this.runInTransaction(() => {
      this.writeKingdomInternal(progress, effectiveSavedAt, nowIso)
    })
    this.markDirty()
  }

  loadKingdomDomainState(): KingdomProgress & { savedAt: string } {
    const row = this.queryOne<{
      pose_x: number | null
      pose_y: number | null
      pose_z: number | null
      pose_yaw: number | null
      state_json: string
      saved_at: string
    }>("SELECT * FROM world_progress WHERE world_id = 'kingdom'")
    const missions = this.getActivityIds('kingdom') as NonNullable<KingdomProgress['missions']>
    const stateObj = safeParseJson(row?.state_json)
    const pose =
      row &&
      row.pose_x !== null &&
      row.pose_y !== null &&
      row.pose_z !== null &&
      row.pose_yaw !== null
        ? { x: row.pose_x, y: row.pose_y, z: row.pose_z, yaw: row.pose_yaw }
        : undefined
    return {
      missions,
      ...(stateObj && Object.keys(stateObj).length ? { state: stateObj as KingdomProgress['state'] } : {}),
      ...(pose ? { playerPose: pose } : {}),
      savedAt: row?.saved_at ?? '',
    }
  }

  private writeArchiveSequenceInternal(state: ArchiveSequenceState, nowIso: string): string {
    const normalized = normalizeArchiveSequence(state)
    this.setAppStateRow(ARCHIVE_SEQUENCE_STATE_KEY, normalized, nowIso)
    this.replaceEvidenceForWorld('archive', 'final_object', normalized.deposited, nowIso)

    const worldDeposits: Record<'economy' | 'kingdom' | 'land', boolean> = {
      economy: normalized.deposited.includes('economy-missing-register'),
      kingdom: normalized.deposited.includes('stone-palette-fragment'),
      land: normalized.deposited.includes('land-seal-fragment'),
    }
    for (const worldId of ['economy', 'kingdom', 'land'] as const) {
      this.execute(
        `UPDATE world_progress
         SET deposited_in_archive = ?, replay_unlocked = ?, updated_at = ?
         WHERE world_id = ?`,
        [
          worldDeposits[worldId] ? 1 : 0,
          normalized.replayUnlocked.includes(worldId) ? 1 : 0,
          nowIso,
          worldId,
        ],
      )
    }

    const serialized = JSON.stringify(normalized)
    this.cache.set(ARCHIVE_SEQUENCE_SAVE_KEY, serialized)
    return serialized
  }

  saveArchiveSequenceDomainState(state: ArchiveSequenceState): void {
    const nowIso = new Date().toISOString()
    this.runInTransaction(() => {
      this.writeArchiveSequenceInternal(state, nowIso)
    })
    this.markDirty()
  }

  loadArchiveSequenceDomainState(): ArchiveSequenceState {
    const raw = this.getAppState(ARCHIVE_SEQUENCE_STATE_KEY)
    return normalizeArchiveSequence(raw)
  }

  private writeGenericSaveInternal(save: SaveData, nowIso: string): string {
    this.execute(
      `INSERT INTO player_profile (id, player_name, locale, tutorial_done, created_at, updated_at)
       VALUES (1, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         player_name = excluded.player_name,
         locale = excluded.locale,
         tutorial_done = excluded.tutorial_done,
         updated_at = excluded.updated_at`,
      [save.playerName, save.locale, save.tutorialDone ? 1 : 0, nowIso, nowIso],
    )
    this.setSettingRow('music_volume', String(save.musicVolume), nowIso)
    this.setSettingRow('sfx_volume', String(save.sfxVolume), nowIso)
    this.setSettingRow('sensitivity', String(save.sensitivity), nowIso)
    this.setSettingRow('invert_y', save.invertY ? '1' : '0', nowIso)
    this.setSettingRow('reduced_motion', save.reducedMotion ? '1' : '0', nowIso)
    this.setSettingRow('profile_muted', save.muted ? '1' : '0', nowIso)
    this.setSettingRow('profile_quality', save.quality, nowIso)
    this.setAppStateRow(GENERIC_SAVE_EXTRA_STATE_KEY, {
      version: save.version,
      leaderboard: save.leaderboard,
    }, nowIso)

    const serialized = JSON.stringify(save)
    this.cache.set(SAVE_KEY, serialized)
    return serialized
  }

  saveGenericSave(save: SaveData): void {
    const nowIso = new Date().toISOString()
    this.runInTransaction(() => {
      this.writeGenericSaveInternal(save, nowIso)
    })
    this.markDirty()
  }

  getPlayerProfile(): {
    playerName: string
    locale: string
    tutorialDone: boolean
    updatedAt: string
  } {
    const row = this.queryOne<{
      player_name: string
      locale: string
      tutorial_done: number
      updated_at: string
    }>('SELECT player_name, locale, tutorial_done, updated_at FROM player_profile WHERE id = 1')
    return {
      playerName: row?.player_name ?? 'EXPLORER',
      locale: row?.locale ?? '',
      tutorialDone: Boolean(row?.tutorial_done),
      updatedAt: row?.updated_at ?? '',
    }
  }

  hydrateCacheFromDb(): void {
    this.cache.clear()
    const hasCoreTables = this.queryOne<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'world_progress'",
    )
    if (!hasCoreTables) return
    const archive = this.loadArchiveHubState()
    if (archive.collected.length || archive.landUnlocked || archive.savedAt) {
      this.cache.set(ARCHIVE_HUB_SAVE_KEY, JSON.stringify(archive))
    }

    const land = this.loadLandDomainState()
    if (
      land.collected.length ||
      land.clues.length ||
      land.judgmentPassed ||
      Object.keys(land.judgmentAnswers ?? {}).length ||
      land.archiveRestored ||
      land.missionComplete ||
      land.economyUnlocked ||
      land.playerPose ||
      land.savedAt
    ) {
      const { savedAt, ...rest } = land
      this.cache.set(LAND_SAVE_KEY, JSON.stringify({ collected: land.collected, savedAt }))
      this.cache.set(LAND_STATE_KEY, JSON.stringify({ ...rest, savedAt }))
    }

    const economy = this.loadEconomyDomainState()
    if (
      economy.collected.length ||
      economy.activities.length ||
      economy.state ||
      economy.playerPose ||
      economy.savedAt
    ) {
      const { savedAt: _s, ...rest } = economy
      this.cache.set(ECONOMY_SAVE_KEY, JSON.stringify(rest))
    }

    const kingdom = this.loadKingdomDomainState()
    if (
      (kingdom.missions?.length ?? 0) > 0 ||
      kingdom.state ||
      kingdom.playerPose ||
      kingdom.savedAt
    ) {
      const { savedAt: _s, ...rest } = kingdom
      this.cache.set(KINGDOM_SAVE_KEY, JSON.stringify(rest))
    }

    const kingdomLegacy = this.getAppState<{ raw?: string }>(KINGDOM_LEGACY_BACKUP_STATE_KEY)
    if (typeof kingdomLegacy?.raw === 'string') {
      this.cache.set(KINGDOM_LEGACY_SAVE_KEY, kingdomLegacy.raw)
    }

    const sequence = this.getAppState(ARCHIVE_SEQUENCE_STATE_KEY)
    if (sequence) {
      this.cache.set(ARCHIVE_SEQUENCE_SAVE_KEY, JSON.stringify(normalizeArchiveSequence(sequence)))
    }

    const settings = this.getAllSettings()
    if (settings.muted === '0' || settings.muted === '1') {
      this.cache.set(MUTE_SETTING_KEY, settings.muted)
    }
    if (settings.quality === 'low' || settings.quality === 'medium' || settings.quality === 'high') {
      this.cache.set(QUALITY_SETTING_KEY, settings.quality)
    }

    const extra = this.getAppState<{ version?: number; leaderboard?: SaveData['leaderboard'] }>(
      GENERIC_SAVE_EXTRA_STATE_KEY,
    )
    if (extra) {
      const profile = this.getPlayerProfile()
      const reconstructed = parseSave(JSON.stringify({
        version: extra.version ?? 1,
        locale: profile.locale,
        musicVolume: Number(settings.music_volume ?? 0.7),
        sfxVolume: Number(settings.sfx_volume ?? 0.8),
        muted: settings.profile_muted === '1',
        sensitivity: Number(settings.sensitivity ?? 1),
        invertY: settings.invert_y === '1',
        quality: settings.profile_quality ?? 'high',
        reducedMotion: settings.reduced_motion === '1',
        tutorialDone: profile.tutorialDone,
        playerName: profile.playerName,
        leaderboard: extra.leaderboard ?? [],
      }))
      this.cache.set(SAVE_KEY, JSON.stringify(reconstructed))
    }

    const kvRows = this.query<{ key: string; value_json: string }>(
      'SELECT key, value_json FROM app_state WHERE key LIKE ?',
      [`${KV_PREFIX}%`],
    )
    for (const row of kvRows) {
      const originalKey = row.key.slice(KV_PREFIX.length)
      try {
        const parsed = JSON.parse(row.value_json) as { value?: string }
        if (typeof parsed?.value === 'string') {
          this.cache.set(originalKey, parsed.value)
        }
      } catch {
        // Ignore malformed custom kv records.
      }
    }
  }

  private hasAnyDomainProgress(): boolean {
    const archive = this.loadArchiveHubState()
    if (archive.collected.length || archive.savedAt) return true
    const land = this.loadLandDomainState()
    if (land.collected.length || land.clues.length || land.savedAt || land.missionComplete) return true
    const economy = this.loadEconomyDomainState()
    if (economy.collected.length || economy.activities.length || economy.savedAt) return true
    const kingdom = this.loadKingdomDomainState()
    if ((kingdom.missions?.length ?? 0) > 0 || kingdom.state || kingdom.savedAt) return true
    const seq = this.loadArchiveSequenceDomainState()
    if (seq.deposited.length || seq.finaleStarted || seq.finaleCompleted || seq.replayUnlocked.length) return true
    return false
  }

  /**
   * Idempotent, transactional legacy localStorage migration.
   * Never deletes or overwrites original localStorage entries; never clobbers newer DB state.
   */
  migrateFromLegacyStorage(
    legacyStorage: Pick<Storage, 'getItem'> | undefined,
    options?: { now?: () => string; force?: boolean },
  ): LegacyMigrationResult {
    if (!legacyStorage) {
      return {
        status: 'no-legacy-data',
        migratedKeys: [],
        skippedKeys: [],
        backupRetained: false,
      }
    }

    const rawValues = new Map<string, string>()
    for (const key of ALL_LEGACY_STORAGE_KEYS) {
      const value = readSingleValue(legacyStorage, key)
      if (value !== null) rawValues.set(key, value)
    }

    if (rawValues.size === 0) {
      return {
        status: 'no-legacy-data',
        migratedKeys: [],
        skippedKeys: [],
        backupRetained: false,
      }
    }

    const existingMigration = this.getAppState<{ version?: number; status?: string }>(
      LEGACY_MIGRATION_STATE_KEY,
    )
    if (!options?.force && existingMigration?.version === 1 && existingMigration?.status === 'completed') {
      return {
        status: 'already-migrated',
        migratedKeys: [],
        skippedKeys: Array.from(rawValues.keys()),
        backupRetained: true,
      }
    }

    const nowIso = options?.now ? options.now() : new Date().toISOString()
    const migratedKeys: string[] = []
    const skippedKeys: string[] = []

    try {
      this.runInTransaction(() => {
        // 1. Archive Hub
        const rawArchive = rawValues.get(ARCHIVE_HUB_SAVE_KEY)
        if (rawArchive !== undefined) {
          const dbArchive = this.loadArchiveHubState()
          const legacySavedAt = extractSavedAt(rawArchive)
          const dbHasData = dbArchive.collected.length > 0 || Boolean(dbArchive.savedAt)
          if (dbHasData && isTimestampNewerOrEqual(legacySavedAt, dbArchive.savedAt)) {
            skippedKeys.push(ARCHIVE_HUB_SAVE_KEY)
          } else {
            const parsed = safeParseJson(rawArchive)
            const collected = Array.isArray(parsed?.collected)
              ? parsed.collected.filter((id): id is string => typeof id === 'string')
              : []
            this.writeArchiveHubInternal(collected, Boolean(parsed?.landUnlocked), legacySavedAt || nowIso, nowIso)
            migratedKeys.push(ARCHIVE_HUB_SAVE_KEY)
          }
        }

        // 2. LAND (v1 + v2 combined via existing validator)
        const rawLandV1 = rawValues.get(LAND_SAVE_KEY)
        const rawLandV2 = rawValues.get(LAND_STATE_KEY)
        if (rawLandV1 !== undefined || rawLandV2 !== undefined) {
          const dbLand = this.loadLandDomainState()
          const legacySavedAt = extractSavedAt(rawLandV2 ?? rawLandV1)
          const dbHasData = dbLand.collected.length > 0 || dbLand.clues.length > 0 || Boolean(dbLand.savedAt)
          if (dbHasData && isTimestampNewerOrEqual(legacySavedAt, dbLand.savedAt)) {
            if (rawLandV1 !== undefined) skippedKeys.push(LAND_SAVE_KEY)
            if (rawLandV2 !== undefined) skippedKeys.push(LAND_STATE_KEY)
          } else {
            const landAdapter = createMapAdapter(rawValues)
            const landState = loadLandState(landAdapter)
            this.writeLandInternal(landState, legacySavedAt || nowIso, nowIso)
            if (rawLandV1 !== undefined) migratedKeys.push(LAND_SAVE_KEY)
            if (rawLandV2 !== undefined) migratedKeys.push(LAND_STATE_KEY)
          }
        }

        // 3. ECONOMY
        const rawEconomy = rawValues.get(ECONOMY_SAVE_KEY)
        if (rawEconomy !== undefined) {
          const dbEconomy = this.loadEconomyDomainState()
          const legacySavedAt = extractSavedAt(rawEconomy)
          const dbHasData = dbEconomy.collected.length > 0 || dbEconomy.activities.length > 0 || Boolean(dbEconomy.savedAt)
          if (dbHasData && (!legacySavedAt || isTimestampNewerOrEqual(legacySavedAt, dbEconomy.savedAt))) {
            skippedKeys.push(ECONOMY_SAVE_KEY)
          } else {
            const econ = loadEconomyProgress(createMapAdapter(rawValues))
            this.writeEconomyInternal(econ, legacySavedAt || nowIso, nowIso)
            migratedKeys.push(ECONOMY_SAVE_KEY)
          }
        }

        // 4. KINGDOM (including legacy activity-array migration backup)
        const rawKingdom = rawValues.get(KINGDOM_SAVE_KEY)
        const rawKingdomLegacy = rawValues.get(KINGDOM_LEGACY_SAVE_KEY)
        if (rawKingdomLegacy !== undefined) {
          this.setAppStateRow(KINGDOM_LEGACY_BACKUP_STATE_KEY, { raw: rawKingdomLegacy }, nowIso)
          this.cache.set(KINGDOM_LEGACY_SAVE_KEY, rawKingdomLegacy)
          migratedKeys.push(KINGDOM_LEGACY_SAVE_KEY)
        }
        if (rawKingdom !== undefined) {
          const dbKingdom = this.loadKingdomDomainState()
          const legacySavedAt = extractSavedAt(rawKingdom)
          const dbHasData = (dbKingdom.missions?.length ?? 0) > 0 || Boolean(dbKingdom.state) || Boolean(dbKingdom.savedAt)
          if (dbHasData && (!legacySavedAt || isTimestampNewerOrEqual(legacySavedAt, dbKingdom.savedAt))) {
            skippedKeys.push(KINGDOM_SAVE_KEY)
          } else {
            const tempMap = new Map(rawValues)
            const tempAdapter = createMapAdapter(tempMap)
            const kingdom = loadKingdomProgress(tempAdapter)
            // Capture backup produced by loadKingdomProgress if legacy array format was converted.
            const createdLegacyBackup = tempMap.get(KINGDOM_LEGACY_SAVE_KEY)
            if (createdLegacyBackup !== undefined && rawKingdomLegacy === undefined) {
              this.setAppStateRow(KINGDOM_LEGACY_BACKUP_STATE_KEY, { raw: createdLegacyBackup }, nowIso)
              this.cache.set(KINGDOM_LEGACY_SAVE_KEY, createdLegacyBackup)
            }
            this.writeKingdomInternal(kingdom, legacySavedAt || nowIso, nowIso)
            migratedKeys.push(KINGDOM_SAVE_KEY)
          }
        }

        // 5. Archive Sequence (deposits, finale flags, replay unlocks)
        const rawSequence = rawValues.get(ARCHIVE_SEQUENCE_SAVE_KEY)
        if (rawSequence !== undefined) {
          const dbSeq = this.loadArchiveSequenceDomainState()
          const dbSeqScore = dbSeq.deposited.length * 10 + (dbSeq.finaleStarted ? 2 : 0) + (dbSeq.finaleCompleted ? 4 : 0)
          const legacyParsed = normalizeArchiveSequence(safeParseJson(rawSequence))
          const legacyScore = legacyParsed.deposited.length * 10 + (legacyParsed.finaleStarted ? 2 : 0) + (legacyParsed.finaleCompleted ? 4 : 0)
          if (dbSeqScore > legacyScore) {
            skippedKeys.push(ARCHIVE_SEQUENCE_SAVE_KEY)
          } else {
            this.writeArchiveSequenceInternal(legacyParsed, nowIso)
            migratedKeys.push(ARCHIVE_SEQUENCE_SAVE_KEY)
          }
        }

        // 6. Settings: muted & quality
        const rawMuted = rawValues.get(MUTE_SETTING_KEY)
        if (rawMuted === '0' || rawMuted === '1') {
          if (this.getSetting('muted') !== null) {
            skippedKeys.push(MUTE_SETTING_KEY)
          } else {
            this.setSettingRow('muted', rawMuted, nowIso)
            this.cache.set(MUTE_SETTING_KEY, rawMuted)
            migratedKeys.push(MUTE_SETTING_KEY)
          }
        }

        const rawQuality = rawValues.get(QUALITY_SETTING_KEY)
        if (rawQuality === 'low' || rawQuality === 'medium' || rawQuality === 'high') {
          if (this.getSetting('quality') !== null) {
            skippedKeys.push(QUALITY_SETTING_KEY)
          } else {
            this.setSettingRow('quality', rawQuality, nowIso)
            this.cache.set(QUALITY_SETTING_KEY, rawQuality)
            migratedKeys.push(QUALITY_SETTING_KEY)
          }
        }

        // 7. Generic engine SaveData (`game3d.save`)
        const rawGenericSave = rawValues.get(SAVE_KEY)
        if (rawGenericSave !== undefined) {
          if (this.getAppState(GENERIC_SAVE_EXTRA_STATE_KEY) !== null) {
            skippedKeys.push(SAVE_KEY)
          } else {
            const parsedSave = parseSave(rawGenericSave)
            this.writeGenericSaveInternal(parsedSave, nowIso)
            migratedKeys.push(SAVE_KEY)
          }
        }

        this.setAppStateRow(LEGACY_MIGRATION_STATE_KEY, {
          version: 1,
          status: 'completed',
          migratedAt: nowIso,
          migratedKeys,
          skippedKeys,
          backupRetained: true,
        }, nowIso)
      })
    } catch (error) {
      return {
        status: 'failed',
        migratedKeys: [],
        skippedKeys: [],
        backupRetained: true,
        error: error instanceof Error ? error.message : String(error),
      }
    }

    if (migratedKeys.length > 0) this.markDirty()

    if (migratedKeys.length === 0 && skippedKeys.length > 0 && this.hasAnyDomainProgress()) {
      return {
        status: 'skipped-newer-db',
        migratedKeys,
        skippedKeys,
        backupRetained: true,
      }
    }

    return {
      status: 'migrated',
      migratedKeys,
      skippedKeys,
      backupRetained: true,
    }
  }

  /**
   * Synchronous StorageAdapter backed by the in-memory SQLite database.
   * Existing game save modules read/write synchronously without blocking the render loop;
   * dirty snapshots are persisted asynchronously to IndexedDB outside the frame budget.
   */
  createStorageAdapter(): StorageAdapter {
    return {
      getItem: (key: string): string | null => {
        return this.cache.get(key) ?? null
      },
      setItem: (key: string, value: string): void => {
        const serialized = String(value)
        const nowIso = new Date().toISOString()

        this.runInTransaction(() => {
          switch (key) {
            case ARCHIVE_HUB_SAVE_KEY: {
              const parsed = safeParseJson(serialized)
              const collected = Array.isArray(parsed?.collected)
                ? parsed.collected.filter((id): id is string => typeof id === 'string')
                : []
              const savedAt = typeof parsed?.savedAt === 'string' ? parsed.savedAt : nowIso
              this.writeArchiveHubInternal(collected, Boolean(parsed?.landUnlocked), savedAt, nowIso)
              break
            }
            case LAND_SAVE_KEY: {
              const current = this.loadLandDomainState()
              const parsed = safeParseJson(serialized)
              const collected = Array.isArray(parsed?.collected)
                ? parsed.collected.filter((id): id is string => id === LAND_EVIDENCE_ID)
                : []
              const savedAt = typeof parsed?.savedAt === 'string' ? parsed.savedAt : nowIso
              this.writeLandInternal({
                ...current,
                collected,
                missionComplete: current.missionComplete || collected.includes(LAND_EVIDENCE_ID),
                economyUnlocked: current.economyUnlocked || collected.includes(LAND_EVIDENCE_ID),
              }, savedAt, nowIso)
              break
            }
            case LAND_STATE_KEY: {
              const tempMap = new Map<string, string>()
              const prevV1 = this.cache.get(LAND_SAVE_KEY)
              if (prevV1 !== undefined) tempMap.set(LAND_SAVE_KEY, prevV1)
              tempMap.set(LAND_STATE_KEY, serialized)
              const landState = loadLandState(createMapAdapter(tempMap))
              const savedAt = extractSavedAt(serialized) || nowIso
              this.writeLandInternal(landState, savedAt, nowIso)
              break
            }
            case ECONOMY_SAVE_KEY: {
              const tempMap = new Map<string, string>([[ECONOMY_SAVE_KEY, serialized]])
              const econ = loadEconomyProgress(createMapAdapter(tempMap))
              this.writeEconomyInternal(econ, nowIso, nowIso)
              break
            }
            case KINGDOM_SAVE_KEY: {
              const tempMap = new Map<string, string>([[KINGDOM_SAVE_KEY, serialized]])
              const kingdom = loadKingdomProgress(createMapAdapter(tempMap))
              this.writeKingdomInternal(kingdom, nowIso, nowIso)
              break
            }
            case KINGDOM_LEGACY_SAVE_KEY: {
              this.setAppStateRow(KINGDOM_LEGACY_BACKUP_STATE_KEY, { raw: serialized }, nowIso)
              this.cache.set(KINGDOM_LEGACY_SAVE_KEY, serialized)
              break
            }
            case ARCHIVE_SEQUENCE_SAVE_KEY: {
              const parsed = safeParseJson(serialized)
              this.writeArchiveSequenceInternal(normalizeArchiveSequence(parsed), nowIso)
              break
            }
            case MUTE_SETTING_KEY: {
              const normalized = serialized === '1' ? '1' : '0'
              this.setSettingRow('muted', normalized, nowIso)
              this.cache.set(MUTE_SETTING_KEY, normalized)
              break
            }
            case QUALITY_SETTING_KEY: {
              const normalized: Quality =
                serialized === 'low' || serialized === 'medium' || serialized === 'high'
                  ? serialized
                  : 'medium'
              this.setSettingRow('quality', normalized, nowIso)
              this.cache.set(QUALITY_SETTING_KEY, normalized)
              break
            }
            case SAVE_KEY: {
              this.writeGenericSaveInternal(parseSave(serialized), nowIso)
              break
            }
            default: {
              this.setAppStateRow(`${KV_PREFIX}${key}`, { value: serialized }, nowIso)
              this.cache.set(key, serialized)
              break
            }
          }
        })

        this.markDirty()
      },
    }
  }

  getSummary(): DatabaseSummary {
    const count = (table: string): number => {
      const row = this.queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM ${table}`)
      return Number(row?.cnt ?? 0)
    }
    return {
      schemaVersion: this.schemaVersion || SCHEMA_VERSION,
      integrityOk: this.checkIntegrity(),
      counts: {
        appState: count('app_state'),
        playerProfile: count('player_profile'),
        worldProgress: count('world_progress'),
        collectedEvidence: count('collected_evidence'),
        completedActivities: count('completed_activities'),
        gameSettings: count('game_settings'),
        schemaMigrations: count('schema_migrations'),
      },
      migrationStatus: this.getAppState<Record<string, unknown>>(LEGACY_MIGRATION_STATE_KEY),
    }
  }
}
