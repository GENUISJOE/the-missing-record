export const KINGDOM_MISSION_IDS = ['pharaoh-governor', 'vizier-grain', 'craftsman-bricks', 'worker-textiles'] as const
export type KingdomMissionId = typeof KINGDOM_MISSION_IDS[number]

export type KingdomProgressState = {
  pharaohBriefed: boolean
  officeInspected: boolean
  unfinishedRecordCollected: boolean
  palettePieceCollected: boolean
  pharaohPaletteInspected?: boolean
  pharaohReported: boolean
  grainStoreVisited: boolean
  grainRecordInspected: boolean
  grainBinsChecked: number
  grainRecordsCorrected: boolean
  vizierReported: boolean
  craftsmanBriefed: boolean
  brickMixPrepared: boolean
  bricksPressed: number
  buildingRepaired: boolean
  craftsmanReported: boolean
  workerBriefed: boolean
  loomPrepared: boolean
  textilePasses: number
  clothCompleted: boolean
  workerReported: boolean
}

export type KingdomPlayerPose = { x: number; y: number; z: number; yaw: number }
export type KingdomProgressSnapshot = {
  missions: KingdomMissionId[]
  state: KingdomProgressState
  playerPose: KingdomPlayerPose
}
