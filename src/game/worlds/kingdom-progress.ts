import { KINGDOM_MISSION_IDS, type KingdomMissionId, type KingdomProgressState, type KingdomPlayerPose } from './kingdom-types'

export const KINGDOM_SAVE_KEY = 'missing-record.kingdom.progress.v1'

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>
export type KingdomProgress = { missions?: KingdomMissionId[]; state?: Partial<KingdomProgressState>; playerPose?: KingdomPlayerPose }

const BOOLEAN_KEYS = [
  'pharaohBriefed', 'officeInspected', 'unfinishedRecordCollected', 'palettePieceCollected', 'pharaohReported',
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

export function loadKingdomProgress(storage: StorageLike): KingdomProgress {
  try {
    const parsed = JSON.parse(storage.getItem(KINGDOM_SAVE_KEY) ?? '{}') as Record<string, unknown>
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
