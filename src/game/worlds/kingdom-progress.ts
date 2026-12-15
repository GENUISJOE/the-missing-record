import { KINGDOM_ACTIVITY_IDS, KINGDOM_EVIDENCE_IDS, type KingdomActivityId, type KingdomEvidenceId, type KingdomProgress } from './kingdom-types'

export const KINGDOM_SAVE_KEY = 'missing-record.kingdom.progress.v1'
export type KingdomProgressSnapshot = KingdomProgress
export type KingdomStorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function clean(value: unknown): KingdomProgress {
  if (!value || typeof value !== 'object') return { activities: [], collected: [] }
  const raw = value as Record<string, unknown>
  const valid = new Set(Array.isArray(raw.activities) ? raw.activities.filter((id): id is KingdomActivityId => typeof id === 'string' && KINGDOM_ACTIVITY_IDS.includes(id as KingdomActivityId)) : [])
  const activities: KingdomActivityId[] = []
  for (const id of KINGDOM_ACTIVITY_IDS) { if (!valid.has(id)) break; activities.push(id) }
  const evidenceActivity: Record<KingdomEvidenceId, KingdomActivityId> = {
    'kingdom-governor-report': 'report-pharaoh',
    'kingdom-grain-ledger': 'report-vizier',
    'kingdom-sun-dried-bricks': 'lay-bricks',
    'kingdom-woven-cloth': 'finish-cloth',
  }
  const collected = Array.isArray(raw.collected)
    ? [...new Set(raw.collected.filter((id): id is KingdomEvidenceId => typeof id === 'string' && KINGDOM_EVIDENCE_IDS.includes(id as KingdomEvidenceId) && activities.includes(evidenceActivity[id as KingdomEvidenceId])))]
    : []
  return { activities, collected }
}

function resolveStorage(storage?: KingdomStorageLike): KingdomStorageLike | undefined {
  if (storage) return storage
  try { return typeof localStorage === 'undefined' ? undefined : localStorage } catch { return undefined }
}

export function loadKingdomProgress(storage?: KingdomStorageLike): KingdomProgress {
  try {
    const raw = resolveStorage(storage)?.getItem(KINGDOM_SAVE_KEY)
    return raw ? clean(JSON.parse(raw)) : { activities: [], collected: [] }
  } catch { return { activities: [], collected: [] } }
}

export function saveKingdomProgress(progress: KingdomProgress, storage?: KingdomStorageLike): void {
  try { resolveStorage(storage)?.setItem(KINGDOM_SAVE_KEY, JSON.stringify(clean(progress))) } catch { /* storage may be unavailable or full */ }
}

export function clearKingdomProgress(storage?: KingdomStorageLike): void {
  try { resolveStorage(storage)?.removeItem(KINGDOM_SAVE_KEY) } catch { /* storage may be unavailable */ }
}
