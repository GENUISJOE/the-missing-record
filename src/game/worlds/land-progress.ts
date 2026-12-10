export const LAND_SAVE_KEY = 'missing-record.land.progress.v1'
export const LAND_EVIDENCE_ID = 'land-seal-fragment'

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

type LandSaveData = { collected: unknown }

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
