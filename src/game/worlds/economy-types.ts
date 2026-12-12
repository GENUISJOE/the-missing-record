export const ECONOMY_ACTIVITY_IDS = [
  'scribe-briefing',
  'irrigation',
  'sowing',
  'harvest',
  'fishing',
  'boat-transport',
  'donkey-transport',
  'market-trade',
  'state-role',
  'record-comparison',
  'hidden-chamber',
  'scribe-confirm',
] as const

export type EconomyActivityId = typeof ECONOMY_ACTIVITY_IDS[number]
