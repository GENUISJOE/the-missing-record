export const LAND_SAVE_KEY = 'missing-record.land.progress.v1'
export const LAND_STATE_KEY = 'missing-record.land.state.v2'
export const LAND_EVIDENCE_ID = 'land-seal-fragment'
export const LAND_CLUE_STORAGE_IDS = ['land-clue-bridge', 'land-clue-marsh', 'land-clue-stela'] as const

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

type LandSaveData = { collected: unknown }

export type LandPersistentState = {
  collected: string[]
  clues: string[]
  judgmentPassed: boolean
  archiveRestored: boolean
}

export function loadLandProgress(storage: StorageLike): string[] {
  try {
    const raw = storage.getItem(LAND_SAVE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as LandSaveData
    if (!Array.isArray(parsed.collected)) return []
    return [...new Set(parsed.collected.filter(id => id === LAND_EVIDENCE_ID))]
  } catch {
    return []
  }
}

export function saveLandProgress(storage: StorageLike, collected: string[]): void {
  try {
    storage.setItem(LAND_SAVE_KEY, JSON.stringify({
      collected: [...new Set(collected.filter(id => id === LAND_EVIDENCE_ID))],
      savedAt: new Date().toISOString(),
    }))
  } catch {
    // Local progress is a convenience feature; a blocked storage context should not stop play.
  }
}

export function loadLandState(storage: StorageLike): LandPersistentState {
  const fallbackCollected = loadLandProgress(storage)
  try {
    const raw = storage.getItem(LAND_STATE_KEY)
    if (!raw) {
      return {
        collected: fallbackCollected,
        clues: [],
        judgmentPassed: false,
        archiveRestored: false,
      }
    }
    const parsed = JSON.parse(raw) as Partial<LandPersistentState>
    const collected = Array.isArray(parsed.collected)
      ? [...new Set(parsed.collected.filter((id): id is string => id === LAND_EVIDENCE_ID))]
      : fallbackCollected
    const validClues = new Set<string>(LAND_CLUE_STORAGE_IDS)
    const clues = Array.isArray(parsed.clues)
      ? [...new Set(parsed.clues.filter((id): id is string => validClues.has(id)))]
      : []
    return {
      collected,
      clues,
      judgmentPassed: Boolean(parsed.judgmentPassed),
      archiveRestored: Boolean(parsed.archiveRestored),
    }
  } catch {
    return {
      collected: fallbackCollected,
      clues: [],
      judgmentPassed: false,
      archiveRestored: false,
    }
  }
}

export function saveLandState(storage: StorageLike, state: LandPersistentState): void {
  const uniqueCollected = [...new Set(state.collected.filter(id => id === LAND_EVIDENCE_ID))]
  saveLandProgress(storage, uniqueCollected)
  try {
    const validClues = new Set<string>(LAND_CLUE_STORAGE_IDS)
    storage.setItem(LAND_STATE_KEY, JSON.stringify({
      collected: uniqueCollected,
      clues: [...new Set(state.clues.filter(id => validClues.has(id)))],
      judgmentPassed: Boolean(state.judgmentPassed),
      archiveRestored: Boolean(state.archiveRestored),
      savedAt: new Date().toISOString(),
    }))
  } catch {
    // Blocked storage must not stop play.
  }
}
