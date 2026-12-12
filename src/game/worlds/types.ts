import * as THREE from 'three'
import type { Input } from '../../engine/input'
import type { Renderer } from '../../engine/renderer'
import type { CameraMode, EvidenceId, EvidenceRecord } from '../archive/types'
import type { BoxCollider } from '../archive/types'
import type { EconomyActivityId } from './economy-types'

export type WorldId = 'archive' | 'land' | 'economy' | 'kingdom'

export type WorldBounds = {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export type CameraBounds = WorldBounds & {
  minY?: number
  maxY?: number
}

export type WorldCollisionContext = {
  colliders: readonly BoxCollider[]
  bounds: WorldBounds
  cameraBounds: CameraBounds
}

export type WorldInteraction =
  | { type: 'evidence'; evidenceId: string }
  | { type: 'enter-world'; worldId: 'land' | 'economy' }
  | { type: 'economy-activity'; activityId: EconomyActivityId }
  | { type: 'economy-briefing' }
  | { type: 'return-to-archive' }
  | { type: 'sealed-gateway'; worldId: 'economy' | 'kingdom' }

export type WorldHudState = {
  world: WorldId
  identity: string
  objective?: string
  nearbyEvidence?: WorldEvidenceRecord
  nearbyGateway?: string
  nearbyActivity?: { id: EconomyActivityId; label: string; completed: false }
  zone?: string
  progress: number
  total: number
  map?: {
    x: number
    z: number
    yaw: number
    cameraMode: CameraMode
    progress: number
    total: number
    evidencePins?: Array<{ id: EvidenceId; x: number; z: number; collected: boolean }>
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
