import type { EconomyActivityId } from './economy-types'
import type { EconomyActivityState, EconomyPlayerPose } from './economy'

export const ECONOMY_SAVE_KEY = 'missing-record.economy.progress.v1'

export type EconomyProgress = { collected: string[]; activities: EconomyActivityId[]; state?: Partial<EconomyActivityState>; playerPose?: EconomyPlayerPose }
const ACTIVITY_IDS: readonly EconomyActivityId[] = ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing', 'boat-transport', 'donkey-transport', 'market-trade', 'state-role', 'record-comparison', 'hidden-chamber', 'scribe-confirm']
const PLOT_IDS = new Set(['furrow-west', 'furrow-centre', 'furrow-east'])
const HARVEST_IDS = new Set(['crop-west', 'crop-centre', 'crop-east'])
const BOOLEAN_STATE_KEYS = ['irrigationGatesOpen', 'irrigationCanalRepaired', 'fishingStarted', 'boatCargoLoaded', 'boatDocked', 'boatArrived', 'boatUnloaded', 'donkeyCargoLoaded', 'caravanArrived', 'donkeyUnloaded', 'grainWeighed', 'fishExchanged', 'tradeCompleted', 'stateAdminInspected', 'stateMapExamined', 'oldRecordViewed', 'stateRecordViewed', 'discrepancyIdentified', 'mechanismActivated', 'chamberOpen', 'chamberEntered', 'missingRecordCollected', 'scribeConfirmed'] as const
const INTEGER_STATE_KEYS = ['produce', 'fishCaught', 'boatCargoProduce', 'boatCargoFish', 'donkeyCargoProduce', 'marketGrain', 'marketFish'] as const
const PROGRESS_STATE_KEYS = ['boatJourneyProgress', 'caravanJourneyProgress'] as const

function validateState(value: unknown): Partial<EconomyActivityState> | undefined {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as Record<string, unknown>
  const state: Partial<EconomyActivityState> = {}
  for (const key of BOOLEAN_STATE_KEYS) if (typeof raw[key] === 'boolean') state[key] = raw[key] as never
  for (const key of INTEGER_STATE_KEYS) if (typeof raw[key] === 'number' && Number.isFinite(raw[key])) state[key] = Math.max(0, Math.floor(raw[key] as number)) as never
  for (const key of PROGRESS_STATE_KEYS) if (typeof raw[key] === 'number' && Number.isFinite(raw[key])) state[key] = Math.max(0, Math.min(1, raw[key] as number)) as never
  if (typeof raw.boatSpeed === 'number' && Number.isFinite(raw.boatSpeed)) {
    state.boatSpeed = Math.max(-1.25, Math.min(3.0, raw.boatSpeed))
  }
  if (typeof raw.boatHeading === 'number' && Number.isFinite(raw.boatHeading)) {
    state.boatHeading = Math.atan2(Math.sin(raw.boatHeading), Math.cos(raw.boatHeading))
  }
  if (typeof raw.boatPosX === 'number' && Number.isFinite(raw.boatPosX)) {
    state.boatPosX = Math.max(15.5, Math.min(29.8, raw.boatPosX))
  }
  if (typeof raw.boatPosZ === 'number' && Number.isFinite(raw.boatPosZ)) {
    state.boatPosZ = Math.max(-33, Math.min(29, raw.boatPosZ))
  }
  // Never infer boatDocked from legacy boatJourneyProgress alone.
  if (state.boatDocked === undefined && raw.boatArrived === true && raw.boatUnloaded !== true && raw.boatDocked !== true) {
    state.boatArrived = false
  }
  if (Array.isArray(raw.plantedPlots)) state.plantedPlots = [...new Set(raw.plantedPlots.filter((id): id is string => typeof id === 'string' && PLOT_IDS.has(id)))]
  if (Array.isArray(raw.harvestedSections)) state.harvestedSections = [...new Set(raw.harvestedSections.filter((id): id is string => typeof id === 'string' && HARVEST_IDS.has(id)))]
  if (typeof raw.produce === 'number' && Number.isFinite(raw.produce)) state.produce = Math.max(0, Math.floor(raw.produce))
  return Object.keys(state).length ? state : undefined
}

export function loadEconomyProgress(storage: StorageLike): EconomyProgress {
  try {
    const raw = storage.getItem(ECONOMY_SAVE_KEY)
    if (!raw) return { collected: [], activities: [] }
    const parsed = JSON.parse(raw) as Partial<EconomyProgress>
    const collected = Array.isArray(parsed.collected) ? [...new Set(parsed.collected.filter((id): id is string => typeof id === 'string'))] : []
    const activities = Array.isArray(parsed.activities) ? [...new Set(parsed.activities.filter((id): id is EconomyActivityId => ACTIVITY_IDS.includes(id as EconomyActivityId)))] : []
    const state = validateState(parsed.state)
    const pose = parsed.playerPose && [parsed.playerPose.x, parsed.playerPose.y, parsed.playerPose.z, parsed.playerPose.yaw].every(Number.isFinite)
      ? { x: parsed.playerPose.x, y: parsed.playerPose.y, z: parsed.playerPose.z, yaw: parsed.playerPose.yaw }
      : undefined
    return { collected, activities, ...(state ? { state } : {}), ...(pose ? { playerPose: pose } : {}) }
  } catch { return { collected: [], activities: [] } }
}

export function saveEconomyProgress(storage: StorageLike, progress: EconomyProgress): void {
  storage.setItem(ECONOMY_SAVE_KEY, JSON.stringify({
    collected: [...new Set(progress.collected.filter(id => typeof id === 'string'))],
    activities: [...new Set(progress.activities.filter(id => ACTIVITY_IDS.includes(id)))],
    state: validateState(progress.state),
    playerPose: progress.playerPose && [progress.playerPose.x, progress.playerPose.y, progress.playerPose.z, progress.playerPose.yaw].every(Number.isFinite) ? progress.playerPose : undefined,
  }))
}

export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>
