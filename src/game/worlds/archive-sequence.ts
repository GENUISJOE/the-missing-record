import { ECONOMY_ACTIVITY_IDS } from './economy-types'
import { KINGDOM_MISSION_IDS } from './kingdom-types'
import { LAND_EVIDENCE_ID } from './land-progress'

export const ARCHIVE_SEQUENCE_SAVE_KEY = 'missing-record.archive.sequence.v1'
export const ECONOMY_FINAL_OBJECT_ID = 'economy-missing-register'
export const KINGDOM_FINAL_OBJECT_ID = 'stone-palette-fragment'
export const LAND_FINAL_OBJECT_ID = LAND_EVIDENCE_ID

export const FINAL_OBJECTS = [
  { id: ECONOMY_FINAL_OBJECT_ID, label: 'سجل الزراعة المفقود', world: 'economy' },
  { id: KINGDOM_FINAL_OBJECT_ID, label: 'قطعة صلاية نعرمر المفقودة', world: 'kingdom' },
  { id: LAND_FINAL_OBJECT_ID, label: 'البردية المفقودة', world: 'land' },
] as const

export type FinalObjectId = typeof FINAL_OBJECTS[number]['id']
export type ArchiveSequenceState = {
  deposited: FinalObjectId[]
  finaleStarted: boolean
  finaleCompleted: boolean
  replayUnlocked: Array<'economy' | 'kingdom' | 'land'>
}
export type SequenceStorage = Pick<Storage, 'getItem' | 'setItem'>

export type SequenceReadiness = {
  archiveEvidenceComplete: boolean
  economyActivities: readonly string[]
  economyEvidence: readonly string[]
  kingdomMissions: readonly string[]
  kingdomPalettePieceCollected: boolean
  landMissionComplete: boolean
  landPapyrusCollected: boolean
}

export const EMPTY_ARCHIVE_SEQUENCE: ArchiveSequenceState = {
  deposited: [],
  finaleStarted: false,
  finaleCompleted: false,
  replayUnlocked: [],
}

const OBJECT_IDS = new Set<string>(FINAL_OBJECTS.map(item => item.id))

export function normalizeDeposits(value: unknown): FinalObjectId[] {
  if (!Array.isArray(value)) return []
  const raw = new Set(value
    .filter((id): id is string => typeof id === 'string')
    .filter((id): id is FinalObjectId => OBJECT_IDS.has(id)))
  const contiguous: FinalObjectId[] = []
  for (const item of FINAL_OBJECTS) {
    if (!raw.has(item.id)) break
    contiguous.push(item.id)
  }
  return contiguous
}

export function normalizeArchiveSequence(value: unknown): ArchiveSequenceState {
  if (!value || typeof value !== 'object') return { ...EMPTY_ARCHIVE_SEQUENCE, deposited: [] }
  const raw = value as Record<string, unknown>
  const deposited = normalizeDeposits(raw.deposited)
  const allDeposited = deposited.length === FINAL_OBJECTS.length
  const finaleStarted = allDeposited && raw.finaleStarted === true
  const finaleCompleted = finaleStarted && raw.finaleCompleted === true
  const replayUnlocked = Array.isArray(raw.replayUnlocked)
    ? [...new Set(raw.replayUnlocked.filter((world): world is 'economy' | 'kingdom' | 'land' => world === 'economy' || world === 'kingdom' || world === 'land'))]
    : []
  return { deposited, finaleStarted, finaleCompleted, replayUnlocked }
}

export function loadArchiveSequence(storage: SequenceStorage): ArchiveSequenceState {
  try {
    const raw = storage.getItem(ARCHIVE_SEQUENCE_SAVE_KEY)
    return raw ? normalizeArchiveSequence(JSON.parse(raw)) : { ...EMPTY_ARCHIVE_SEQUENCE, deposited: [] }
  } catch {
    return { ...EMPTY_ARCHIVE_SEQUENCE, deposited: [] }
  }
}

export function saveArchiveSequence(storage: SequenceStorage, state: ArchiveSequenceState): void {
  storage.setItem(ARCHIVE_SEQUENCE_SAVE_KEY, JSON.stringify(normalizeArchiveSequence(state)))
}

export function getArchiveGates(state: ArchiveSequenceState, archiveEvidenceComplete: boolean): {
  economy: boolean
  kingdom: boolean
  land: boolean
} {
  const deposits = normalizeDeposits(state.deposited)
  const allFinalObjectsDeposited = deposits.length === FINAL_OBJECTS.length
  return {
    economy: !allFinalObjectsDeposited && (state.replayUnlocked.includes('economy') || (archiveEvidenceComplete && !deposits.includes(ECONOMY_FINAL_OBJECT_ID))),
    kingdom: !allFinalObjectsDeposited && (state.replayUnlocked.includes('kingdom') || (deposits.includes(ECONOMY_FINAL_OBJECT_ID) && !deposits.includes(KINGDOM_FINAL_OBJECT_ID))),
    land: !allFinalObjectsDeposited && (state.replayUnlocked.includes('land') || (deposits.includes(KINGDOM_FINAL_OBJECT_ID) && !deposits.includes(LAND_FINAL_OBJECT_ID))),
  }
}

export function getAccessibleArchiveGates(state: ArchiveSequenceState, archiveEvidenceComplete: boolean): {
  economy: boolean
  kingdom: boolean
  land: boolean
} {
  const deposits = normalizeDeposits(state.deposited)
  const allFinalObjectsDeposited = deposits.length === FINAL_OBJECTS.length
  return {
    economy: !allFinalObjectsDeposited && (state.replayUnlocked.includes('economy') || archiveEvidenceComplete),
    kingdom: !allFinalObjectsDeposited && (state.replayUnlocked.includes('kingdom') || deposits.includes(ECONOMY_FINAL_OBJECT_ID)),
    land: !allFinalObjectsDeposited && (state.replayUnlocked.includes('land') || deposits.includes(KINGDOM_FINAL_OBJECT_ID)),
  }
}

export function unlockWorldForReplay(state: ArchiveSequenceState, world: 'economy' | 'kingdom' | 'land'): ArchiveSequenceState {
  const normalized = normalizeArchiveSequence(state)
  return { ...normalized, replayUnlocked: [...new Set([...normalized.replayUnlocked, world])] }
}

export function getEligibleFinalObject(
  state: ArchiveSequenceState,
  readiness: SequenceReadiness,
): FinalObjectId | undefined {
  const deposited = normalizeDeposits(state.deposited)
  const next = FINAL_OBJECTS[deposited.length]
  if (!next) return undefined

  if (next.id === ECONOMY_FINAL_OBJECT_ID) {
    const allActivities = ECONOMY_ACTIVITY_IDS.every(id => readiness.economyActivities.includes(id))
    return readiness.archiveEvidenceComplete
      && allActivities
      && readiness.economyEvidence.includes(ECONOMY_FINAL_OBJECT_ID)
      ? next.id
      : undefined
  }
  if (next.id === KINGDOM_FINAL_OBJECT_ID) {
    const allMissions = KINGDOM_MISSION_IDS.every(id => readiness.kingdomMissions.includes(id))
    return deposited.includes(ECONOMY_FINAL_OBJECT_ID)
      && allMissions
      && readiness.kingdomPalettePieceCollected
      ? next.id
      : undefined
  }
  return deposited.includes(KINGDOM_FINAL_OBJECT_ID)
    && readiness.landMissionComplete
    && readiness.landPapyrusCollected
    ? next.id
    : undefined
}

export function appendFinalObjectDeposit(
  state: ArchiveSequenceState,
  id: string,
): ArchiveSequenceState | undefined {
  const deposited = normalizeDeposits(state.deposited)
  const expected = FINAL_OBJECTS[deposited.length]
  if (!expected || expected.id !== id) return undefined
  const world = FINAL_OBJECTS.find(item => item.id === expected.id)!.world
  return {
    deposited: [...deposited, expected.id],
    finaleStarted: false,
    finaleCompleted: false,
    replayUnlocked: normalizedReplayUnlocks(state).filter(item => item !== world),
  }
}

function normalizedReplayUnlocks(state: ArchiveSequenceState): Array<'economy' | 'kingdom' | 'land'> {
  return normalizeArchiveSequence(state).replayUnlocked
}

export function markFinaleStarted(state: ArchiveSequenceState): ArchiveSequenceState | undefined {
  const normalized = normalizeArchiveSequence(state)
  if (normalized.deposited.length !== FINAL_OBJECTS.length || normalized.finaleStarted) return undefined
  return { ...normalized, finaleStarted: true, finaleCompleted: false }
}

export function markFinaleCompleted(state: ArchiveSequenceState): ArchiveSequenceState | undefined {
  const normalized = normalizeArchiveSequence(state)
  if (!normalized.finaleStarted || normalized.finaleCompleted) return undefined
  return { ...normalized, finaleCompleted: true }
}

export function isFinalObjectId(value: string): value is FinalObjectId {
  return OBJECT_IDS.has(value)
}
