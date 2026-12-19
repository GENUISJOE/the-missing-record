import { KINGDOM_MISSION_IDS, type KingdomMissionId, type KingdomProgressState, type KingdomPlayerPose } from './kingdom-types'

export const KINGDOM_SAVE_KEY = 'missing-record.kingdom.progress.v1'
export const KINGDOM_LEGACY_SAVE_KEY = 'missing-record.kingdom.legacy-progress.v1'

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>
export type KingdomProgress = { missions?: KingdomMissionId[]; state?: Partial<KingdomProgressState>; playerPose?: KingdomPlayerPose }

const BOOLEAN_KEYS = [
  'pharaohBriefed', 'officeInspected', 'unfinishedRecordCollected', 'palettePieceCollected', 'pharaohPaletteInspected', 'pharaohReported',
  'grainStoreVisited', 'grainRecordInspected', 'grainRecordsCorrected', 'vizierReported',
  'craftsmanBriefed', 'brickMixPrepared', 'buildingRepaired', 'craftsmanReported',
  'workerBriefed', 'loomPrepared', 'clothCompleted', 'workerReported',
] as const
const NUMBER_KEYS = ['grainBinsChecked', 'bricksPressed', 'textilePasses'] as const

function validateState(value: unknown): Partial<KingdomProgressState> | undefined {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as Record<string, unknown>
  const state: Partial<KingdomProgressState> = {}
  for (const key of BOOLEAN_KEYS) if (typeof raw[key] === 'boolean') state[key] = raw[key] as never
  // Backward compatibility: migrate legacy saved handover flag into the non-surrender inspection flag
  const legacyKey = 'pharaohPaletteHandover'
  if (typeof raw[legacyKey] === 'boolean' && raw[legacyKey] && state.pharaohPaletteInspected === undefined) {
    state.pharaohPaletteInspected = true
  }
  for (const key of NUMBER_KEYS) if (typeof raw[key] === 'number' && Number.isFinite(raw[key])) state[key] = Math.max(0, Math.floor(raw[key] as number)) as never
  return Object.keys(state).length ? state : undefined
}

function validatePose(value: unknown): KingdomPlayerPose | undefined {
  if (!value || typeof value !== 'object') return undefined
  const pose = value as Record<string, unknown>
  return [pose.x, pose.y, pose.z, pose.yaw].every(value => typeof value === 'number' && Number.isFinite(value))
    ? { x: pose.x as number, y: pose.y as number, z: pose.z as number, yaw: pose.yaw as number }
    : undefined
}

const LEGACY_ACTIVITY_ORDER = [
  'brief-pharaoh', 'inspect-governor-office', 'recover-governor-record', 'report-pharaoh',
  'brief-vizier', 'inspect-grain-store', 'organize-grain-store', 'report-vizier',
  'brief-craftsman', 'prepare-bricks', 'lay-bricks',
  'brief-industrial-worker', 'set-up-loom', 'weave-cloth', 'finish-cloth',
]

function migrateLegacyProgress(parsed: Record<string, unknown>): KingdomProgress | undefined {
  if (!Array.isArray(parsed.activities)) return undefined

  const stored = new Set(parsed.activities.filter((id): id is string => typeof id === 'string'))
  const activities: string[] = []
  for (const id of LEGACY_ACTIVITY_ORDER) {
    if (!stored.has(id)) break
    activities.push(id)
  }
  const has = (id: string) => activities.includes(id)
  const missions: KingdomMissionId[] = []
  const state: Partial<KingdomProgressState> = {}

  if (has('brief-pharaoh')) state.pharaohBriefed = true
  if (has('inspect-governor-office')) state.officeInspected = true
  if (has('recover-governor-record')) state.unfinishedRecordCollected = true
  if (has('report-pharaoh')) {
    state.pharaohReported = true
    missions.push('pharaoh-governor')
  }

  if (has('inspect-grain-store')) {
    state.grainStoreVisited = true
    state.grainRecordInspected = true
  }
  if (has('organize-grain-store')) {
    state.grainBinsChecked = 3
    state.grainRecordsCorrected = true
  }
  if (has('report-vizier')) {
    state.vizierReported = true
    missions.push('vizier-grain')
  }

  if (has('brief-craftsman')) state.craftsmanBriefed = true
  if (has('prepare-bricks')) state.brickMixPrepared = true
  if (has('lay-bricks')) {
    state.bricksPressed = 3
    state.buildingRepaired = true
    state.craftsmanReported = true
    missions.push('craftsman-bricks')
  }

  if (has('brief-industrial-worker')) state.workerBriefed = true
  if (has('set-up-loom')) state.loomPrepared = true
  if (has('weave-cloth')) state.textilePasses = 3
  if (has('finish-cloth')) {
    state.clothCompleted = true
    state.workerReported = true
    missions.push('worker-textiles')
  }

  // The old format had no equivalent of the newer physical Palette-piece collectible.
  // Keep that gate closed until the player collects it in the current world.
  return { missions, state }
}

export function loadKingdomProgress(storage: StorageLike): KingdomProgress {
  try {
    const raw = storage.getItem(KINGDOM_SAVE_KEY) ?? '{}'
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!Array.isArray(parsed.missions)) {
      const migrated = migrateLegacyProgress(parsed)
      if (migrated) {
        try { storage.setItem(KINGDOM_LEGACY_SAVE_KEY, raw) } catch { /* preserve gameplay when storage is unavailable */ }
        return migrated
      }
    }
    const missions = Array.isArray(parsed.missions)
      ? [...new Set(parsed.missions.filter((id): id is KingdomMissionId => typeof id === 'string' && KINGDOM_MISSION_IDS.includes(id as KingdomMissionId)))]
      : []
    const state = validateState(parsed.state)
    const playerPose = validatePose(parsed.playerPose)
    return { missions, ...(state ? { state } : {}), ...(playerPose ? { playerPose } : {}) }
  } catch {
    return { missions: [] }
  }
}

export function saveKingdomProgress(storage: StorageLike, progress: KingdomProgress): void {
  const missions = [...new Set((progress.missions ?? []).filter((id): id is KingdomMissionId => KINGDOM_MISSION_IDS.includes(id as KingdomMissionId)))]
  storage.setItem(KINGDOM_SAVE_KEY, JSON.stringify({
    missions,
    state: validateState(progress.state),
    playerPose: validatePose(progress.playerPose),
  }))
}
