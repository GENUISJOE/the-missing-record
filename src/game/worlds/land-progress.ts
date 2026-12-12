export const LAND_SAVE_KEY = 'missing-record.land.progress.v1'
export const LAND_EVIDENCE_ID = 'land-seal-fragment'
export const LAND_PAPYRUS_ID = 'land-missing-papyrus'
export const LAND_EVIDENCE_IDS = [LAND_EVIDENCE_ID, LAND_PAPYRUS_ID] as const

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

type LandSaveData = { collected: unknown }

export function loadLandProgress(storage: StorageLike): string[] {
  try {
    const raw = storage.getItem(LAND_SAVE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as LandSaveData
    if (!Array.isArray(parsed.collected)) return []
    return [...new Set(parsed.collected.filter(id => LAND_EVIDENCE_IDS.includes(id as typeof LAND_EVIDENCE_IDS[number])))]
  } catch {
    return []
  }
}

export function saveLandProgress(storage: StorageLike, collected: string[]): void {
  try {
    storage.setItem(LAND_SAVE_KEY, JSON.stringify({
      collected: [...new Set(collected.filter(id => LAND_EVIDENCE_IDS.includes(id as typeof LAND_EVIDENCE_IDS[number])))],
      savedAt: new Date().toISOString(),
    }))
  } catch {
    // Local progress is a convenience feature; a blocked storage context should not stop play.
  }
}
