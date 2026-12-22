import * as THREE from 'three'
import type { Input } from '../../engine/input'
import type { Renderer } from '../../engine/renderer'
import type { CameraMode, EvidenceRecord } from '../archive/types'
import type { BoxCollider } from '../archive/types'
import type { EconomyActivityId } from './economy-types'
import type { KingdomMissionId } from './kingdom-types'
import type { FinalObjectId } from './archive-sequence'

export type WorldId = 'archive' | 'land' | 'economy' | 'kingdom'

export type WorldBoundsPassage = {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export type WorldBounds = {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  passages?: readonly WorldBoundsPassage[]
}

export type CameraBounds = WorldBounds & {
  minY?: number
  maxY?: number
}

export type WorldCollisionContext = {
  colliders: readonly BoxCollider[]
  bounds: WorldBounds
  cameraBounds: CameraBounds
  getFloorHeight?: (x: number, z: number, currentY: number) => number
}

export type WorldInteraction =
  | { type: 'evidence'; evidenceId: string }
  | { type: 'land-search'; evidenceId: string }
  | { type: 'deposit-final-object'; objectId: FinalObjectId }
  | { type: 'inspect'; title: string; subtitle: string; location: string; fact: string; reference: string; note?: string }
  | { type: 'judgment' }
  | { type: 'enter-world'; worldId: 'land' | 'economy' | 'kingdom' }
  | { type: 'economy-activity'; activityId: EconomyActivityId }
  | { type: 'economy-briefing' }
  | { type: 'economy-steward-map' }
  | { type: 'kingdom-dialogue'; missionId: KingdomMissionId; speaker: 'pharaoh' | 'vizier' | 'craftsman' | 'worker'; stage: 'briefing' | 'progress' | 'complete'; statusText?: string }
  | { type: 'return-to-archive'; immediate?: boolean }
  | { type: 'sealed-gateway'; worldId: 'economy' | 'kingdom' }

export type WorldHudState = {
  world: WorldId
  identity: string
  objective?: string
  nearbyEvidence?: WorldEvidenceRecord
  nearbyDeposit?: { id: FinalObjectId; label: string }
  nearbyInspectable?: { id: string; title: string; actionLabel?: string }
  nearbyGateway?: string
  landPortalOpen?: boolean
  economyPortalOpen?: boolean
  kingdomPortalOpen?: boolean
  nearbyActivity?: { id: EconomyActivityId | KingdomMissionId; label: string; completed: false }
  zone?: string
  progress: number
  total: number
  clues?: string[]
  judgmentPassed?: boolean
  missionActive?: boolean
  missionComplete?: boolean
  kingdomMissions?: KingdomMissionId[]
  notebookEntries?: WorldEvidenceRecord[]
  shallowWater?: boolean
  map?: {
    x: number
    z: number
    yaw: number
    cameraMode: CameraMode
    progress: number
    total: number
    evidencePins?: Array<{ id: string; x: number; z: number; collected: boolean }>
    dynamicMarkers?: Array<{ id: string; x: number; z: number; active?: boolean }>
    nextTarget?: {
      x: number
      z: number
      label: string
      kind?: 'evidence' | 'station' | 'npc' | 'gate' | 'mechanism'
    }
  }
  collected: string[]
  archiveControls: boolean
}

export type WorldEvidenceRecord = Omit<EvidenceRecord, 'id'> & { id: string }

export type WorldContext = {
  renderer: Renderer
  input: Input
  controller: import('./explorer-controller').ExplorerController
}

export type PlayableWorld = {
  readonly id: WorldId
  readonly scene: THREE.Scene
  readonly ready: Promise<void>
  step(dt: number): void
  render(): void
  getHudState(): WorldHudState
  consumeInteraction(): WorldInteraction | undefined
  getCollisionContext(): WorldCollisionContext
  getSpawn(): { position: THREE.Vector3; yaw: number }
  attachPlayer(): void
  detachPlayer(): void
  refreshQualitySettings(): void
  dispose(): void
}
