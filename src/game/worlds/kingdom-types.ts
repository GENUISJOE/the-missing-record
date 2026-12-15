export const KINGDOM_MISSION_IDS = [
  'neglectful-governor',
  'organizing-grain-stores',
  'sun-dried-bricks',
  'textile-production',
] as const

export type KingdomMissionId = typeof KINGDOM_MISSION_IDS[number]

export const KINGDOM_CHARACTER_IDS = ['pharaoh', 'vizier', 'craftsman', 'industrial-worker'] as const
export type KingdomCharacterId = typeof KINGDOM_CHARACTER_IDS[number]

export const KINGDOM_ACTIVITY_IDS = [
  'brief-pharaoh',
  'inspect-governor-office',
  'recover-governor-record',
  'report-pharaoh',
  'brief-vizier',
  'inspect-grain-store',
  'organize-grain-store',
  'report-vizier',
  'brief-craftsman',
  'prepare-bricks',
  'lay-bricks',
  'brief-industrial-worker',
  'set-up-loom',
  'weave-cloth',
  'finish-cloth',
] as const

export type KingdomActivityId = typeof KINGDOM_ACTIVITY_IDS[number]

export const KINGDOM_EVIDENCE_IDS = [
  'kingdom-governor-report',
  'kingdom-grain-ledger',
  'kingdom-sun-dried-bricks',
  'kingdom-woven-cloth',
] as const

export type KingdomEvidenceId = typeof KINGDOM_EVIDENCE_IDS[number]

/** The activity list is the single source of truth for mission progress. */
export type KingdomProgress = {
  activities: KingdomActivityId[]
  collected: KingdomEvidenceId[]
}

export type KingdomBriefing = {
  missionId: KingdomMissionId
  characterId: KingdomCharacterId
}

export const KINGDOM_MISSION_COMPLETE_ACTIVITY: Record<KingdomMissionId, KingdomActivityId> = {
  'neglectful-governor': 'report-pharaoh',
  'organizing-grain-stores': 'report-vizier',
  'sun-dried-bricks': 'lay-bricks',
  'textile-production': 'finish-cloth',
}

export const KINGDOM_BRIEFING_ACTIVITY: Record<KingdomMissionId, KingdomActivityId> = {
  'neglectful-governor': 'brief-pharaoh',
  'organizing-grain-stores': 'brief-vizier',
  'sun-dried-bricks': 'brief-craftsman',
  'textile-production': 'brief-industrial-worker',
}
