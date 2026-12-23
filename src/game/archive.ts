import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Input } from '../engine/input'
import type { Renderer } from '../engine/renderer'
import type { ArchiveMaterials } from './archive/materials'
import { ExplorerController } from './worlds/explorer-controller'
import type { WorldCollisionContext, WorldHudState, WorldInteraction } from './worlds/types'
import {
  ECONOMY_FINAL_OBJECT_ID,
  FINAL_OBJECTS,
  KINGDOM_FINAL_OBJECT_ID,
  LAND_FINAL_OBJECT_ID,
  type ArchiveSequenceState,
  type FinalObjectId,
} from './worlds/archive-sequence'
import {
  buildNarmerPalettePlinth,
  buildStatueDisplayPlinth,
  getNarmerPlinthTopY,
  loadGalleryModels,
  normalizeModelTemplate,
  type LoadedGalleryReport,
  type GalleryLoadProgress,
} from './archive/statues'

import {
  ARCHIVE_ROOM_BOUNDS,
  EVIDENCE,
  LAND_GATEWAY_CENTER_X,
  LAND_PORTAL_PASSAGE,
  LAND_PORTAL_THRESHOLD_Z,
  NARMER_PALETTE_DISPLAY,
  PLAYER_COLLISION_RADIUS,
  STATUE_INFOS,
  STATUE_PLACEMENTS,
  VESSEL_STAND_POSITIONS,
  type CameraMode,
  type EvidenceArchiveContent,
  type EvidenceDiscoveryContent,
  type EvidenceId,
  type EvidenceRecord,
  type EvidenceTerm,
  type GlyphKind,
  type StatueId,
  type StatueInfo,
  type StatuePlacement,
  type StatueSide,
  type BoxCollider,
} from './archive/types'
import { computeCameraArmFraction, resolveCircleBoxCollisions } from './archive/collision'

export {
  ARCHIVE_ROOM_BOUNDS,
  EVIDENCE,
  NARMER_PALETTE_DISPLAY,
  PLAYER_COLLISION_RADIUS,
  STATUE_INFOS,
  STATUE_PLACEMENTS,
  VESSEL_STAND_POSITIONS,
  getNarmerPlinthTopY,
  normalizeModelTemplate,
  computeCameraArmFraction,
  resolveCircleBoxCollisions,
  type CameraMode,
  type BoxCollider,
  type EvidenceArchiveContent,
  type EvidenceDiscoveryContent,
  type EvidenceId,
  type EvidenceRecord,
  type EvidenceTerm,
  type LoadedGalleryReport,
  type StatueId,
  type StatueInfo,
  type StatuePlacement,
  type StatueSide,
}

export type InteractionTarget =
  | { kind: 'evidence'; record: EvidenceRecord }
  | { kind: 'statue'; statue: StatueInfo }

const modelModules = import.meta.glob('/assets/models/*.glb', { eager: true, query: '?url', import: 'default' }) as Record<string, string>

const glyphs = ['eye', 'reed', 'ankh', 'bird', 'lotus', 'sun', 'reed', 'eye', 'bird', 'ankh', 'lotus', 'sun'] as const

import { EXPLORER_LOCAL_FORWARD_OFFSET } from './archive/types'

type ArchiveOptions = {
  initialCollected: EvidenceId[]
  initialRecordRestored?: boolean
  initialLandUnlocked?: boolean
  initialEconomyUnlocked?: boolean
  initialKingdomUnlocked?: boolean
  initialSequenceState?: ArchiveSequenceState
  onCharacterStatus?: (status: string) => void
  onAudioEvent?: (event: 'jump' | 'land') => void
}

type ExplorerState = 'idle' | 'walk' | 'run' | 'jump'
type DepositFlight = { objectId: FinalObjectId; mesh: THREE.Group; elapsed: number; duration: number; start: THREE.Vector3; target: THREE.Vector3 }
type FinalePhase = 'idle' | 'surge' | 'manifest' | 'anubis' | 'raise' | 'snap' | 'vanish' | 'anubisFade' | 'fade' | 'complete'
export type FinaleHooks = {
  onSnap?: () => void
  onSubtitle?: (text: string | null) => void
  onFadeChange?: (opacity: number) => void
}

/** Deterministic intensity envelope for the archive's escalating collapse tremor. */
export function getArchiveCollapseIntensity(elapsedSeconds: number): number {
  const t = Math.max(0, Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0)
  const build = 0.12
    + 0.22 * THREE.MathUtils.smoothstep(t, 0.15, 1.35)
    + 0.10 * THREE.MathUtils.smoothstep(t, 7.4, 9.35)
  const snapAftershock = t >= 9.35
    ? 0.68 * Math.exp(-Math.max(0, t - 9.48) * 1.08)
    : 0
  return THREE.MathUtils.clamp(build + snapAftershock, 0, 1)
}


type GatewayShaderPalette = {
  deep: readonly [number, number, number]
  primary: readonly [number, number, number]
  glow: readonly [number, number, number]
  gold: readonly [number, number, number]
  mote: readonly [number, number, number]
  moteGold: readonly [number, number, number]
}

type GatewayPalette = {
  accent: string
  emissive: string
  portalBackdrop: string
  portalLight: string
  shader: GatewayShaderPalette
}

type GatewayVisualParts = {
  portalGroup?: THREE.Group
  portalMaterial?: THREE.ShaderMaterial
  motesMaterial?: THREE.ShaderMaterial
  portalLight?: THREE.PointLight
  goldAccent?: THREE.MeshStandardMaterial
  primaryAccent?: THREE.MeshStandardMaterial
}

export const ARCHIVE_GATEWAY_COLORS = {
  land: '#1b8a8f',
  economy: '#174c91',
  kingdom: '#842c3e',
} as const

const ECONOMY_GATEWAY_PALETTE: GatewayPalette = {
  accent: ARCHIVE_GATEWAY_COLORS.economy,
  emissive: '#3d8dff',
  portalBackdrop: '#041a38',
  portalLight: '#58a8ff',
  shader: {
    deep: [0.015, 0.06, 0.16],
    primary: [0.07, 0.36, 0.88],
    glow: [0.24, 0.68, 1.0],
    gold: [0.96, 0.76, 0.32],
    mote: [0.3, 0.7, 1.0],
    moteGold: [0.98, 0.8, 0.36],
  },
}

const KINGDOM_GATEWAY_PALETTE: GatewayPalette = {
  accent: ARCHIVE_GATEWAY_COLORS.kingdom,
  emissive: '#e02844',
  portalBackdrop: '#29060d',
  portalLight: '#f04a62',
  shader: {
    deep: [0.1, 0.01, 0.025],
    primary: [0.64, 0.07, 0.16],
    glow: [0.98, 0.24, 0.34],
    gold: [0.96, 0.76, 0.32],
    mote: [0.98, 0.3, 0.42],
    moteGold: [0.98, 0.8, 0.36],
  },
}

export type PavingStripSegment = Readonly<{ start: number; end: number }>

/**
 * Splits one paving strip around perpendicular strip intersections.
 * The returned segments stop at crossing-strip edges, preventing the
 * two decorative runs from occupying the same floor area.
 */
export function splitPavingStripAtCrossings(
  start: number,
  end: number,
  crossings: readonly number[],
  crossingWidth: number,
): PavingStripSegment[] {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return []
  const halfWidth = Math.max(0, crossingWidth) * 0.5
  const sorted = [...new Set(crossings)]
    .filter(value => Number.isFinite(value) && value > start && value < end)
    .sort((a, b) => a - b)
  const segments: PavingStripSegment[] = []
  let cursor = start
  for (const crossing of sorted) {
    const cutStart = Math.max(start, crossing - halfWidth)
    const cutEnd = Math.min(end, crossing + halfWidth)
    if (cutStart > cursor + 1e-6) segments.push({ start: cursor, end: cutStart })
    cursor = Math.max(cursor, cutEnd)
  }
  if (end > cursor + 1e-6) segments.push({ start: cursor, end })
  return segments
}

export class ArchiveScene {
  readonly scene = new THREE.Scene()
  readonly controller: ExplorerController
  readonly player: ExplorerController['player']
  readonly playerVisual: ExplorerController['playerVisual']
  readonly playerShadow: ExplorerController['playerShadow']
  readonly camera: ExplorerController['camera']
  private readonly sandstone: THREE.MeshStandardMaterial
  private readonly sandstoneLight: THREE.MeshStandardMaterial
  private readonly sandstoneDark: THREE.MeshStandardMaterial
  private readonly basalt: THREE.MeshStandardMaterial
  private readonly bronze: THREE.MeshStandardMaterial
  private readonly lapis: THREE.MeshStandardMaterial
  private readonly gold: THREE.MeshStandardMaterial
  private readonly vesselBronze: THREE.MeshStandardMaterial
  private readonly vesselBronzeTrim: THREE.MeshStandardMaterial
  private readonly vesselGold: THREE.MeshStandardMaterial
  private readonly vesselGoldBand: THREE.MeshStandardMaterial
  private readonly vesselLapis: THREE.MeshStandardMaterial
  private readonly vesselCavity: THREE.MeshStandardMaterial
  private readonly cartoucheStone: THREE.MeshStandardMaterial
  private readonly cartoucheCavity: THREE.MeshStandardMaterial
  private readonly cartoucheRelief: THREE.MeshStandardMaterial
  private readonly cartoucheFracture: THREE.MeshStandardMaterial
  private readonly torchFlames: Array<{
    mesh: THREE.Mesh
    baseScaleX: number
    baseScaleY: number
    baseScaleZ: number
    baseRotX: number
    baseRotY: number
    baseRotZ: number
    phase: number
    speed: number
  }> = []
  private readonly torchFireMaterials: THREE.ShaderMaterial[] = []
  private readonly torches: THREE.PointLight[] = []
  private readonly evidenceMarkers = new Map<EvidenceId, THREE.Group>()
  private readonly collected = new Set<EvidenceId>()
  private readonly interactableById = new Map<EvidenceId, EvidenceRecord>()
  private readonly colliders: BoxCollider[] = []
  private landGatewayCollider?: BoxCollider
  private landGatewayLeftDoor?: THREE.Group
  private landGatewayRightDoor?: THREE.Group
  private landGatewayUnlocked = false
  private landGatewayOpening = false
  private landGatewayProgress = 0
  private landPortalTriggered = false
  private economyGatewayUnlocked = false
  private economyGatewayOpening = false
  private economyGatewayProgress = 0
  private economyPortalTriggered = false
  private economyGatewayCollider?: BoxCollider
  private economyGatewayLeftDoor?: THREE.Group
  private economyGatewayRightDoor?: THREE.Group
  private kingdomGatewayUnlocked = false
  private kingdomGatewayOpening = false
  private kingdomGatewayProgress = 0
  private kingdomPortalTriggered = false
  private kingdomGatewayCollider?: BoxCollider
  private kingdomGatewayLeftDoor?: THREE.Group
  private kingdomGatewayRightDoor?: THREE.Group
  private landPortalGroup?: THREE.Group
  private landPortalMaterial?: THREE.ShaderMaterial
  private landPortalMotesMaterial?: THREE.ShaderMaterial
  private landPortalLight?: THREE.PointLight
  private economyGatewayVisual: GatewayVisualParts = {}
  private kingdomGatewayVisual: GatewayVisualParts = {}
  private landGateGoldAccent?: THREE.MeshStandardMaterial
  private landGateTurquoiseAccent?: THREE.MeshStandardMaterial
  private missingRecordSlot?: THREE.Mesh
  private missingRecordInlay?: THREE.Group
  private missingRecordLight?: THREE.PointLight
  private recordRestored = false
  private recordRestoreProgress = 0
  private recordRestoring = false
  private readonly gltfLoader = new GLTFLoader()
  private readonly unitBoxGeo = new THREE.BoxGeometry(1, 1, 1)
  private readonly sun: THREE.DirectionalLight
  private readonly hemiLight: THREE.HemisphereLight
  private readonly bounceLight: THREE.DirectionalLight
  private readonly hallFog: THREE.Fog
  private galleryGroup?: THREE.Group
  private statueLoadToken = 0
  private galleryLoadPromise?: Promise<LoadedGalleryReport>
  galleryLoadReport?: LoadedGalleryReport
  readonly ready: Promise<void>
  private explorerMixer?: THREE.AnimationMixer
  private explorerActions: Partial<Record<ExplorerState, THREE.AnimationAction>> = {}
  private explorerState: ExplorerState = 'idle'
  private fallbackLimbs?: {
    torsoPivot: THREE.Group
    headPivot: THREE.Group
    leftLeg: THREE.Group
    rightLeg: THREE.Group
    leftKnee: THREE.Group
    rightKnee: THREE.Group
    leftArm: THREE.Group
    rightArm: THREE.Group
    leftElbow: THREE.Group
    rightElbow: THREE.Group
    leftHand: THREE.Object3D
    rightHand: THREE.Object3D
  }
  private rideBlend = 0
  private readonly options: ArchiveOptions
  private elapsed = 0
  private explorerElapsed = 0
  private shadowRefreshTimer = 0
  private wasExplorerActive = false
  private sequenceState: ArchiveSequenceState
  private availableDeposit?: FinalObjectId
  private readonly depositPositions = FINAL_OBJECTS.map((object, index) => ({ id: object.id, x: [-2.8, 0, 2.8][index], z: 3.35 }))
  private centralMechanism?: THREE.Group
  private readonly archiveStructure = new THREE.Group()
  private mechanismCore?: THREE.Mesh
  private mechanismLight?: THREE.PointLight
  private readonly mechanismSlots = new Map<FinalObjectId, THREE.Group>()
  private readonly mechanismObjects = new Map<FinalObjectId, THREE.Group>()
  private readonly depositFlights: DepositFlight[] = []
  private anubis?: THREE.Group
  private anubisHeadPivot?: THREE.Group
  private anubisJawPivot?: THREE.Group
  private anubisRightShoulder?: THREE.Group
  private anubisRightElbow?: THREE.Group
  private anubisRightHand?: THREE.Group
  private anubisRightThumb?: THREE.Mesh
  private anubisRightFingers?: THREE.Mesh
  private anubisSnapRing?: THREE.Mesh
  private anubisSnapEchoRing?: THREE.Mesh
  private anubisSnapLight?: THREE.PointLight
  private anubisLight?: THREE.PointLight
  private anubisKeyLight?: THREE.SpotLight
  private anubisRimLight?: THREE.PointLight
  private anubisAuraMaterial?: THREE.MeshBasicMaterial
  private anubisSpeechEnvelope?: number[]
  private finaleParticles?: THREE.Points
  private finaleDebris?: THREE.Points
  private finaleDebrisVelocities?: THREE.Vector3[]
  private playerVanishParticles?: THREE.Points
  private playerVanishVelocities?: THREE.Vector3[]
  private playerSnapRing?: THREE.Mesh
  private playerSnapRingMaterial?: THREE.MeshBasicMaterial
  private finalePhase: FinalePhase = 'idle'
  private finaleElapsed = 0
  private finaleSpeech?: () => void
  private finaleComplete?: () => void
  private finaleHooks?: FinaleHooks
  private finaleCameraOrigin = new THREE.Vector3()
  private finaleSnapTriggered = false
  private finaleSpeechTriggered = false
  private finaleSubtitleCleared = false
  private finaleAnubisFadeBurst = false
  private finaleDialogueReleased = false
  private finaleThirdPersonSwitched = false
  private torchDimFactor = 1
  private sceneDim = 0

  constructor(private readonly renderer: Renderer, private readonly input: Input, options: ArchiveOptions, controller?: ExplorerController) {
    this.controller = controller ?? new ExplorerController(renderer, input)
    this.player = this.controller.player
    this.playerVisual = this.controller.playerVisual
    this.playerShadow = this.controller.playerShadow
    this.camera = this.controller.camera
    this.options = options
    this.sequenceState = options.initialSequenceState ?? { deposited: [], finaleStarted: false, finaleCompleted: false, replayUnlocked: [] }
    for (const id of options.initialCollected) this.collected.add(id)

    const bump = makeNoiseTexture(128, 0.52)
    const roughness = makeNoiseTexture(128, 0.82)
    bump.wrapS = bump.wrapT = THREE.RepeatWrapping
    roughness.wrapS = roughness.wrapT = THREE.RepeatWrapping
    bump.repeat.set(5, 5)
    roughness.repeat.set(4, 4)

    this.sandstone = new THREE.MeshStandardMaterial({ color: '#aa7950', roughness: 0.94, metalness: 0, bumpMap: bump, bumpScale: 0.12, roughnessMap: roughness })
    this.sandstoneLight = this.sandstone.clone()
    this.sandstoneLight.color.set('#c89b6b')
    this.sandstoneLight.bumpScale = 0.08
    this.sandstoneDark = this.sandstone.clone()
    this.sandstoneDark.color.set('#765039')
    this.sandstoneDark.bumpScale = 0.1
    const vesselEnv = makeWarmTempleEnvTexture()
    const patinaRoughness = makePatinaRoughnessTexture(128)
    const lapisTextures = makeLapisStoneTextures(128)
    const basaltTextures = makeBasaltStoneTextures(128)

    this.basalt = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: basaltTextures.colorMap,
      roughness: 0.66,
      metalness: 0.14,
      roughnessMap: basaltTextures.roughnessMap,
      bumpMap: basaltTextures.bumpMap,
      bumpScale: 0.024,
      envMap: vesselEnv,
      envMapIntensity: 0.35,
    })
    this.bronze = new THREE.MeshStandardMaterial({ color: '#5f432b', roughness: 0.58, metalness: 0.66 })
    this.lapis = new THREE.MeshStandardMaterial({ color: '#31516a', roughness: 0.72, metalness: 0.08 })
    this.gold = new THREE.MeshStandardMaterial({ color: '#b9873f', roughness: 0.5, metalness: 0.72 })
    this.vesselBronze = new THREE.MeshStandardMaterial({
      color: '#8e6239',
      roughness: 0.42,
      metalness: 0.7,
      roughnessMap: patinaRoughness,
      bumpMap: patinaRoughness,
      bumpScale: 0.025,
      envMap: vesselEnv,
      envMapIntensity: 0.7,
    })
    this.vesselBronzeTrim = new THREE.MeshStandardMaterial({
      color: '#a37544',
      roughness: 0.34,
      metalness: 0.76,
      envMap: vesselEnv,
      envMapIntensity: 0.75,
    })
    this.vesselGold = new THREE.MeshStandardMaterial({
      color: '#c99746',
      roughness: 0.3,
      metalness: 0.82,
      roughnessMap: patinaRoughness,
      bumpMap: patinaRoughness,
      bumpScale: 0.015,
      envMap: vesselEnv,
      envMapIntensity: 0.85,
    })
    this.vesselGoldBand = new THREE.MeshStandardMaterial({
      color: '#9c6e2c',
      roughness: 0.42,
      metalness: 0.74,
      envMap: vesselEnv,
      envMapIntensity: 0.65,
    })
    this.vesselLapis = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: lapisTextures.colorMap,
      roughness: 0.64,
      metalness: 0.04,
      bumpMap: lapisTextures.bumpMap,
      bumpScale: 0.02,
    })
    this.vesselCavity = new THREE.MeshStandardMaterial({
      color: '#19130f',
      roughness: 0.94,
      metalness: 0.05,
    })
    const cartoucheTextures = makeCartoucheStoneTextures(128)
    this.cartoucheStone = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: cartoucheTextures.colorMap,
      roughness: 0.78,
      metalness: 0.02,
      roughnessMap: cartoucheTextures.roughnessMap,
      bumpMap: cartoucheTextures.bumpMap,
      bumpScale: 0.026,
      envMap: vesselEnv,
      envMapIntensity: 0.24,
    })
    this.cartoucheCavity = new THREE.MeshStandardMaterial({
      color: '#6b533b',
      roughness: 0.92,
      metalness: 0.02,
      bumpMap: cartoucheTextures.bumpMap,
      bumpScale: 0.034,
    })
    this.cartoucheRelief = new THREE.MeshStandardMaterial({
      color: '#d4b787',
      roughness: 0.7,
      metalness: 0.04,
      bumpMap: cartoucheTextures.bumpMap,
      bumpScale: 0.016,
      envMap: vesselEnv,
      envMapIntensity: 0.3,
    })
    this.cartoucheFracture = new THREE.MeshStandardMaterial({
      color: '#8f7250',
      roughness: 0.92,
      metalness: 0.02,
      bumpMap: cartoucheTextures.bumpMap,
      bumpScale: 0.036,
    })

    this.scene.background = new THREE.Color('#201912')
    this.hallFog = new THREE.Fog('#30241a', 30, 92)
    this.scene.fog = this.hallFog
    this.hemiLight = new THREE.HemisphereLight('#f7ddba', '#211711', 1.35)
    this.scene.add(this.hemiLight)

    const sun = new THREE.DirectionalLight('#ffe1ad', 3.4)
    sun.position.set(-25, 34, 18)
    sun.castShadow = true
    this.sun = sun
    this.configureSunShadowCamera()
    this.scene.add(sun, sun.target)

    const bounceLight = new THREE.DirectionalLight('#f4c78d', 1.05)
    bounceLight.position.set(8, -20, -24)
    bounceLight.castShadow = false
    this.bounceLight = bounceLight
    this.scene.add(bounceLight)

    this.archiveStructure.name = 'Archive hub structural collapse rig'
    this.scene.add(this.archiveStructure)
    this.archiveStructure.add(this.buildRoom())
    this.buildSouthWall()
    this.buildRoof()
    this.buildEntrance()
    this.buildColumns()
    this.buildPedestal()
    this.buildCentralMechanism()
    if (options.initialRecordRestored) this.restoreMissingRecord(false)
    this.buildStatueCourt()
    this.buildReliefGallery()
    this.buildArtifacts()
    this.buildFutureGateways()
    this.economyGatewayUnlocked = options.initialEconomyUnlocked === true
    if (this.economyGatewayUnlocked) this.openEconomyGateway()
    this.landGatewayUnlocked = options.initialLandUnlocked === true
    if (this.landGatewayUnlocked) this.openLandGateway()
    this.kingdomGatewayUnlocked = options.initialKingdomUnlocked === true
    if (this.kingdomGatewayUnlocked) this.openKingdomGateway()
    this.buildTorches()

    this.controller.setPose(new THREE.Vector3(0, 0, 11.2), Math.PI)
    this.attachPlayer()
    this.buildFallbackExplorer()
    this.registerEvidence()
    this.setCameraMode('first')
    const explorerReady = this.loadExplorer()
    this.ready = explorerReady.then(() => {
      this.renderer.invalidateShadows?.()
    })
    this.renderer.invalidateShadows?.()
  }

  get cameraModeLabel(): string { return this.controller.cameraModeLabel }
  get progressCount(): number { return this.collected.size }
  get progressComplete(): boolean { return this.collected.size === EVIDENCE.length }
  get collectedIds(): EvidenceId[] { return [...this.collected] }
  get landGatewayIsOpen(): boolean { return this.landGatewayUnlocked }
  get economyGatewayIsOpen(): boolean { return this.economyGatewayUnlocked }
  isEconomyPortalTraversable(): boolean { return this.economyGatewayUnlocked && this.economyGatewayCollider?.active === false && this.economyGatewayProgress >= 1 }
  get kingdomGatewayIsOpen(): boolean { return this.kingdomGatewayUnlocked }
  get archiveSequenceState(): ArchiveSequenceState {
    return { ...this.sequenceState, deposited: [...this.sequenceState.deposited], replayUnlocked: [...this.sequenceState.replayUnlocked] }
  }

  setArchiveSequenceState(state: ArchiveSequenceState): void {
    this.sequenceState = { ...state, deposited: [...state.deposited], replayUnlocked: [...state.replayUnlocked] }
    this.applyMechanismState()
  }

  setAvailableDeposit(id: FinalObjectId | undefined): void { this.availableDeposit = id }

  startFinalObjectDeposit(objectId: FinalObjectId, onComplete: () => void): boolean {
    if (this.depositFlights.length > 0 || this.mechanismObjects.has(objectId)) return false
    const slot = this.mechanismSlots.get(objectId)
    if (!slot) return false
    const mesh = this.buildFinalObjectVisual(objectId)
    const start = this.player.position.clone().add(new THREE.Vector3(0, 1.35, -0.45))
    const target = slot.position.clone()
    this.centralMechanism?.localToWorld(target)
    mesh.position.copy(start)
    this.scene.add(mesh)
    this.depositFlights.push({ objectId, mesh, elapsed: 0, duration: 1.65, start, target })
    mesh.userData.onComplete = onComplete
    return true
  }

  setAnubisSpeechEnvelope(envelope: number[]): void {
    this.anubisSpeechEnvelope = envelope
  }

  startAnubisFinale(onSpeech: () => void, onComplete: () => void, hooks?: FinaleHooks): void {
    if (this.finalePhase !== 'idle') return
    this.finalePhase = 'surge'
    this.finaleElapsed = 0
    this.finaleSpeech = onSpeech
    this.finaleComplete = onComplete
    this.finaleHooks = hooks
    this.finaleSnapTriggered = false
    this.finaleSpeechTriggered = false
    this.finaleSubtitleCleared = false
    this.finaleAnubisFadeBurst = false
    this.finaleDialogueReleased = false
    this.finaleThirdPersonSwitched = false
    this.setInputLocked(true)
    this.controller.setLookOnlyMode(null)
    this.setCameraMode('first')
    this.player.visible = true
    this.playerVisual.visible = false
    this.playerVisual.scale.setScalar(1)
    this.restorePlayerVisualOpacity()
    ;(this.playerShadow.material as THREE.MeshBasicMaterial).opacity = 0
    this.finaleCameraOrigin.set(this.player.position.x, this.player.position.y + 1.58, this.player.position.z)
    this.controller.setScriptedCamera(
      this.finaleCameraOrigin.clone(),
      new THREE.Vector3(0, 4.85, 1.5),
      { fov: 54, roll: 0, lerpSpeed: 5.0 },
    )
    this.buildAnubisFinaleActors()
    hooks?.onSubtitle?.(null)
    hooks?.onFadeChange?.(0)
  }

  private restorePlayerVisualOpacity(): void {
    this.playerVisual.traverse(obj => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const m of mats) {
        if (m && 'opacity' in m && m.userData?.finaleFaded) {
          m.opacity = m.userData.origOpacity ?? 1
          m.transparent = Boolean(m.userData.origTransparent)
          delete m.userData.finaleFaded
        }
      }
    })
  }

  private setPlayerVisualDissolve(alpha: number): void {
    this.playerVisual.traverse(obj => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const m of mats) {
        if (!m || !('opacity' in m)) continue
        if (!m.userData.finaleFaded) {
          m.userData.origOpacity = m.opacity
          m.userData.origTransparent = m.transparent
          m.userData.finaleFaded = true
        }
        m.transparent = true
        m.opacity = THREE.MathUtils.clamp((m.userData.origOpacity ?? 1) * alpha, 0, 1)
      }
    })
  }

  resetFinaleState(): void {
    this.finalePhase = 'idle'
    this.finaleElapsed = 0
    this.finaleSpeech = undefined
    this.finaleComplete = undefined
    this.finaleHooks?.onSubtitle?.(null)
    this.finaleHooks?.onFadeChange?.(0)
    this.finaleHooks = undefined
    this.anubisSpeechEnvelope = undefined
    this.finaleSnapTriggered = false
    this.finaleSpeechTriggered = false
    this.finaleSubtitleCleared = false
    this.finaleAnubisFadeBurst = false
    this.finaleDialogueReleased = false
    this.finaleThirdPersonSwitched = false
    this.torchDimFactor = 1
    this.sceneDim = 0
    this.archiveStructure.position.set(0, 0, 0)
    this.archiveStructure.rotation.set(0, 0, 0)
    this.archiveStructure.scale.setScalar(1)
    this.hemiLight.intensity = 1.35
    this.sun.intensity = 3.4
    this.bounceLight.intensity = 1.05
    if (this.scene.background instanceof THREE.Color) this.scene.background.set('#201912')
    this.hallFog.color.set('#30241a')
    if (this.centralMechanism) {
      this.centralMechanism.position.set(0, 0, 3.35)
    }
    if (this.mechanismCore) {
      this.mechanismCore.rotation.set(0, 0, 0)
    }
    this.anubis?.removeFromParent()
    this.anubis = undefined
    this.anubisHeadPivot = undefined
    this.anubisJawPivot = undefined
    this.anubisRightShoulder = undefined
    this.anubisRightElbow = undefined
    this.anubisRightHand = undefined
    this.anubisRightThumb = undefined
    this.anubisRightFingers = undefined
    this.anubisSnapRing = undefined
    this.anubisSnapEchoRing = undefined
    this.anubisSnapLight?.removeFromParent()
    this.anubisSnapLight = undefined
    this.anubisLight?.removeFromParent()
    this.anubisLight = undefined
    this.anubisKeyLight?.target.removeFromParent()
    this.anubisKeyLight?.removeFromParent()
    this.anubisKeyLight = undefined
    this.anubisRimLight?.removeFromParent()
    this.anubisRimLight = undefined
    this.anubisAuraMaterial = undefined
    this.finaleParticles?.removeFromParent()
    this.finaleParticles = undefined
    this.playerVanishParticles?.removeFromParent()
    this.playerVanishParticles?.geometry.dispose()
    ;(this.playerVanishParticles?.material as THREE.PointsMaterial | undefined)?.dispose()
    this.playerVanishParticles = undefined
    this.playerVanishVelocities = undefined
    this.finaleDebris?.removeFromParent()
    this.finaleDebris?.geometry.dispose()
    ;(this.finaleDebris?.material as THREE.PointsMaterial | undefined)?.dispose()
    this.finaleDebris = undefined
    this.finaleDebrisVelocities = undefined
    this.playerSnapRing?.removeFromParent()
    this.playerSnapRing?.geometry.dispose()
    this.playerSnapRingMaterial?.dispose()
    this.playerSnapRing = undefined
    this.playerSnapRingMaterial = undefined
    this.player.visible = true
    this.playerVisual.scale.setScalar(1)
    this.restorePlayerVisualOpacity()
    ;(this.playerShadow.material as THREE.MeshBasicMaterial).opacity = 0.28
    this.controller.setLookOnlyMode(null)
    this.controller.setCameraTremor(0, 0, 0, 0)
    this.controller.clearScriptedCamera()
    this.setCameraMode('first')
  }

  get isFinaleActive(): boolean { return this.finalePhase !== 'idle' && this.finalePhase !== 'complete' }

  getNearbyDeposit(): { id: FinalObjectId; label: string } | undefined {
    if (!this.availableDeposit) return undefined
    const slot = this.depositPositions.find(item => item.id === this.availableDeposit)
    const object = FINAL_OBJECTS.find(item => item.id === this.availableDeposit)
    if (!slot || !object) return undefined
    return Math.hypot(this.player.position.x - slot.x, this.player.position.z - slot.z) < 4.4
      ? { id: object.id, label: object.label }
      : undefined
  }
  isKingdomPortalTraversable(): boolean { return this.kingdomGatewayUnlocked && this.kingdomGatewayCollider?.active === false && this.kingdomGatewayProgress >= 1 }

  setLandGatewayUnlocked(unlocked: boolean): void {
    this.landGatewayUnlocked = unlocked
    if (unlocked) this.openLandGateway()
    else this.resetLandGateway()
  }

  setEconomyGatewayUnlocked(unlocked: boolean): void {
    this.economyGatewayUnlocked = unlocked
    if (unlocked) this.openEconomyGateway()
    else this.resetEconomyGateway()
  }

  setKingdomGatewayUnlocked(unlocked: boolean): void {
    this.kingdomGatewayUnlocked = unlocked
    if (unlocked) this.openKingdomGateway()
    else this.resetKingdomGateway()
  }

  getController(): ExplorerController { return this.controller }

  getCollisionContext(): WorldCollisionContext {
    const landOpen = this.isLandPortalTraversable()
    const economyOpen = this.isEconomyPortalTraversable()
    const kingdomOpen = this.isKingdomPortalTraversable()
    const passages = [
      ...(landOpen ? [LAND_PORTAL_PASSAGE] : []),
      ...(economyOpen ? [{ minX: -16.75, maxX: -13.85, minZ: -14.55, maxZ: -12.0 }] : []),
      ...(kingdomOpen ? [{ minX: -1.45, maxX: 1.45, minZ: -14.55, maxZ: -12.0 }] : []),
    ]
    const inLandDoorwayX = landOpen && this.player.position.x >= LAND_PORTAL_PASSAGE.minX && this.player.position.x <= LAND_PORTAL_PASSAGE.maxX
    const inEconomyDoorwayX = economyOpen && this.player.position.x >= -16.75 && this.player.position.x <= -13.85
    const inKingdomDoorwayX = kingdomOpen && Math.abs(this.player.position.x) <= 1.45
    return {
      colliders: this.colliders,
      bounds: passages.length ? { ...ARCHIVE_ROOM_BOUNDS, passages } : ARCHIVE_ROOM_BOUNDS,
      cameraBounds: {
        minX: -22.2,
        maxX: 22.2,
        minZ: inLandDoorwayX || inEconomyDoorwayX || inKingdomDoorwayX ? -14.7 : -13.6,
        maxZ: Math.abs(this.player.position.x) < 5.4 ? 14.55 : 13.75,
        minY: 0.65,
        maxY: 11.0,
      },
    }
  }

  getSpawn(): { position: THREE.Vector3; yaw: number } {
    return { position: new THREE.Vector3(0, 0, 11.2), yaw: Math.PI }
  }

  attachPlayer(): void {
    this.landPortalTriggered = false
    this.economyPortalTriggered = false
    this.kingdomPortalTriggered = false
    this.controller.attachTo(this.scene)
  }

  detachPlayer(): void { this.controller.detach() }

  setInputLocked(locked: boolean): void { this.controller.setInputLocked(locked) }

  setCameraMode(mode: CameraMode): void {
    this.controller.setCameraMode(mode)
  }

  private configureSunShadowCamera(): void {
    const mapSize = this.renderer.shadowMapSize
    if (this.sun.shadow.mapSize.x !== mapSize || this.sun.shadow.mapSize.y !== mapSize) {
      this.sun.shadow.mapSize.set(mapSize, mapSize)
      this.sun.shadow.map?.dispose()
      this.sun.shadow.map = null
    }
    const camera = this.sun.shadow.camera
    camera.left = -34
    camera.right = 34
    camera.top = 30
    camera.bottom = -22
    camera.near = 1
    camera.far = 110
    camera.updateProjectionMatrix()
    this.sun.shadow.bias = -0.00025
    this.sun.shadow.normalBias = 0.035
  }

  refreshQualitySettings(): void {
    this.configureSunShadowCamera()
    const enableShadows = this.renderer.quality !== 'low'
    this.galleryGroup?.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (mesh.isMesh) mesh.castShadow = enableShadows
    })
    this.renderer.invalidateShadows?.()
  }

  toggleCameraMode(): CameraMode {
    return this.controller.toggleCameraMode()
  }

  getObjective(): string {
    const deposits = new Set(this.sequenceState.deposited)
    if (this.availableDeposit) return 'اقترب من الآلية المصرية العائمة وأودع القرينة التالية.'
    if (this.landGatewayUnlocked && !deposits.has(LAND_FINAL_OBJECT_ID)) return 'اتجه إلى بوابة الأرض.'
    if (this.kingdomGatewayUnlocked && !deposits.has(KINGDOM_FINAL_OBJECT_ID)) return 'اتجه إلى بوابة المملكة.'
    if (this.economyGatewayUnlocked && !deposits.has(ECONOMY_FINAL_OBJECT_ID)) return 'اتجه إلى بوابة الاقتصاد.'
    if (this.progressComplete) return 'اكتملت أدلة الأرشيف. تابع استعادة السجل عبر العوالم الثلاثة.'
    if (!this.collected.has('record-fragment')) return 'ادخل الأرشيف واعثر على السجل الناقص عند المنصة المركزية.'
    if (!this.collected.has('stone-palette-fragment')) return 'تفقّد الجناح الغربي وافحص صلاية نعرمر غير المكتملة لتكتشف دليلها.'
    return 'اقرأ جدار النقوش الهيروغليفية واستعد دليل الخرطوش المفقود.'
  }

  getNearbyEvidence(): EvidenceRecord | undefined {
    let nearest: EvidenceRecord | undefined
    let best = 3.5
    for (const record of EVIDENCE) {
      if (this.collected.has(record.id)) continue
      const distance = Math.hypot(this.player.position.x - record.position.x, this.player.position.z - record.position.z)
      if (distance < best) {
        nearest = record
        best = distance
      }
    }
    return nearest
  }

  private getNearestStatueMatch(): { placement: StatuePlacement; distance: number } | undefined {
    let nearest: StatuePlacement | undefined
    let best = 3.45
    for (const placement of STATUE_PLACEMENTS) {
      const distance = Math.hypot(this.player.position.x - placement.x, this.player.position.z - placement.z)
      if (distance < best) {
        best = distance
        nearest = placement
      }
    }
    return nearest ? { placement: nearest, distance: best } : undefined
  }

  getNearbyStatue(): StatueInfo | undefined {
    const match = this.getNearestStatueMatch()
    return match ? STATUE_INFOS[match.placement.id] : undefined
  }

  getNearbyInteractable(): InteractionTarget | undefined {
    const ev = this.getNearbyEvidence()
    const statueMatch = this.getNearestStatueMatch()
    if (!ev && !statueMatch) return undefined
    if (ev && !statueMatch) return { kind: 'evidence', record: ev }
    if (!ev && statueMatch) return { kind: 'statue', statue: STATUE_INFOS[statueMatch.placement.id] }
    const evDist = Math.hypot(this.player.position.x - ev!.position.x, this.player.position.z - ev!.position.z)
    return evDist <= statueMatch!.distance
      ? { kind: 'evidence', record: ev! }
      : { kind: 'statue', statue: STATUE_INFOS[statueMatch!.placement.id] }
  }

  getEvidence(id: EvidenceId): EvidenceRecord | undefined {
    return this.interactableById.get(id)
  }

  consumeInteraction(): EvidenceRecord | undefined {
    if (!this.input.consume('interact') && !this.input.consume('dash')) return undefined
    return this.getNearbyEvidence()
  }

  consumeInteractable(): InteractionTarget | undefined {
    if (!this.input.consume('interact') && !this.input.consume('dash')) return undefined
    return this.getNearbyInteractable()
  }

  isEvidenceCollected(id: EvidenceId): boolean { return this.collected.has(id) }

  collectEvidence(id: EvidenceId): boolean {
    if (this.collected.has(id)) return false
    this.collected.add(id)
    const marker = this.evidenceMarkers.get(id)
    if (marker) marker.visible = false
    return true
  }

  clearDiscoveries(): void {
    this.collected.clear()
    for (const [, marker] of this.evidenceMarkers) {
      marker.visible = true
    }
  }

  resetProgress(): void {
    this.resetFinaleState()
    for (const flight of this.depositFlights) flight.mesh.removeFromParent()
    this.depositFlights.length = 0
    this.sequenceState = { deposited: [], finaleStarted: false, finaleCompleted: false, replayUnlocked: [] }
    this.availableDeposit = undefined
    this.applyMechanismState()
    this.collected.clear()
    for (const [, marker] of this.evidenceMarkers) {
      marker.visible = true
    }
    this.landGatewayUnlocked = false
    this.resetLandGateway()
    this.setEconomyGatewayUnlocked(false)
    this.setKingdomGatewayUnlocked(false)
    this.recordRestored = false
    this.recordRestoreProgress = 0
    this.recordRestoring = false
    if (this.missingRecordSlot) this.missingRecordSlot.visible = true
    if (this.missingRecordInlay) this.missingRecordInlay.visible = false
    if (this.missingRecordLight) this.missingRecordLight.intensity = 0
  }

  isLandPortalTraversable(): boolean {
    return this.landGatewayUnlocked && this.landGatewayCollider?.active === false && this.landGatewayProgress >= 1
  }

  private isInsideLandPortalThreshold(): boolean {
    return this.isLandPortalTraversable()
      && Math.abs(this.player.position.x - LAND_GATEWAY_CENTER_X) <= 1.45
      && this.player.position.z <= LAND_PORTAL_THRESHOLD_Z
  }

  private isInsideEconomyPortalThreshold(): boolean {
    return this.isEconomyPortalTraversable() && this.player.position.x >= -16.75 && this.player.position.x <= -13.85 && this.player.position.z <= LAND_PORTAL_THRESHOLD_Z
  }

  private isInsideKingdomPortalThreshold(): boolean {
    return this.isKingdomPortalTraversable() && Math.abs(this.player.position.x) <= 1.45 && this.player.position.z <= LAND_PORTAL_THRESHOLD_Z
  }

  getZoneLabel(): string {
    const x = this.player.position.x
    const z = this.player.position.z
    if (z > 9.2) return 'المدخل الملكي للأرشيف'
    if (z < -10.2) return 'البوابات الثلاث المختومة'
    if (x < -7.5) return 'الجناح الغربي · حتشبسوت وتحتمس الثالث وصلاية نعرمر'
    if (x > 7.5) return 'الجناح الشرقي · سنوسرت وحورمحب'
    return 'القاعة المركزية ومنصة السجل'
  }

  getNearbyGateway(): string | undefined {
    const gateways: Array<{ label: string; x: number; z: number }> = [
      { label: 'الاقتصاد', x: -15.3, z: -13.65 },
      { label: 'المملكة', x: 0, z: -13.65 },
      { label: 'الأرض', x: 15.3, z: -13.65 },
    ]
    let nearest: string | undefined
    let best = 4.2
    for (const gw of gateways) {
      const d = Math.hypot(this.player.position.x - gw.x, this.player.position.z - gw.z)
      if (d < best) {
        best = d
        nearest = gw.label
      }
    }
    return nearest
  }

  getHudState(): WorldHudState {
    return {
      world: 'archive',
      identity: 'قاعة الأرشيف / ARCHIVE HALL',
      objective: this.getObjective(),
      nearbyEvidence: this.getNearbyEvidence(),
      nearbyDeposit: this.getNearbyDeposit(),
      nearbyGateway: this.getNearbyGateway(),
      landPortalOpen: this.isLandPortalTraversable(),
      economyPortalOpen: this.isEconomyPortalTraversable(),
      kingdomPortalOpen: this.isKingdomPortalTraversable(),
      zone: this.getZoneLabel(),
      progress: this.progressCount,
      total: EVIDENCE.length,
      map: this.getMapState(),
      collected: this.collectedIds,
      archiveControls: true,
    }
  }

  consumeWorldInteraction(): WorldInteraction | undefined {
    const nearby = this.getNearbyInteractable()
    const nearbyDeposit = this.getNearbyDeposit()
    // Leave the key available to the established Archive statue-inspection handler.
    if (nearby?.kind === 'statue') return undefined

    // Automatically enter THE LAND once the player physically crosses the open portal threshold.
    if (!this.landPortalTriggered && this.isInsideLandPortalThreshold()) {
      this.landPortalTriggered = true
      return { type: 'enter-world', worldId: 'land' }
    }
    if (!this.economyPortalTriggered && this.isInsideEconomyPortalThreshold()) {
      this.economyPortalTriggered = true
      return { type: 'enter-world', worldId: 'economy' }
    }
    if (!this.kingdomPortalTriggered && this.isInsideKingdomPortalThreshold()) {
      this.kingdomPortalTriggered = true
      return { type: 'enter-world', worldId: 'kingdom' }
    }

    if (!this.input.consume('interact') && !this.input.consume('dash')) return undefined
    if (nearbyDeposit) return { type: 'deposit-final-object', objectId: nearbyDeposit.id }
    if (nearby?.kind === 'evidence') return { type: 'evidence', evidenceId: nearby.record.id }

    const gateway = this.getNearbyGateway()
    if (gateway === 'الاقتصاد') return this.isEconomyPortalTraversable() ? { type: 'enter-world', worldId: 'economy' } : { type: 'sealed-gateway', worldId: 'economy' }
    if (gateway === 'المملكة') return this.isKingdomPortalTraversable() ? { type: 'enter-world', worldId: 'kingdom' } : { type: 'sealed-gateway', worldId: 'kingdom' }
    return undefined
  }

  openLandGateway(): void {
    if (!this.landGatewayUnlocked || !this.landGatewayCollider || !this.landGatewayLeftDoor || !this.landGatewayRightDoor) return
    if (this.landGatewayOpening || this.landGatewayCollider.active === false) return
    this.landGatewayOpening = true
  }

  private openEconomyGateway(): void {
    if (!this.economyGatewayUnlocked || !this.economyGatewayCollider || !this.economyGatewayLeftDoor || !this.economyGatewayRightDoor) return
    if (this.economyGatewayOpening || this.economyGatewayCollider.active === false) return
    this.economyGatewayOpening = true
  }

  private openKingdomGateway(): void {
    if (!this.kingdomGatewayUnlocked || !this.kingdomGatewayCollider || !this.kingdomGatewayLeftDoor || !this.kingdomGatewayRightDoor) return
    if (this.kingdomGatewayOpening || this.kingdomGatewayCollider.active === false) return
    this.kingdomGatewayOpening = true
  }

  private resetEconomyGateway(): void {
    this.economyGatewayOpening = false
    this.economyGatewayProgress = 0
    this.economyPortalTriggered = false
    if (this.economyGatewayCollider) this.economyGatewayCollider.active = true
    if (this.economyGatewayLeftDoor) this.economyGatewayLeftDoor.rotation.y = 0
    if (this.economyGatewayRightDoor) this.economyGatewayRightDoor.rotation.y = 0
    this.applyColouredGatewayVisualProgress(0, this.economyGatewayVisual)
  }

  private resetKingdomGateway(): void {
    this.kingdomGatewayOpening = false
    this.kingdomGatewayProgress = 0
    this.kingdomPortalTriggered = false
    if (this.kingdomGatewayCollider) this.kingdomGatewayCollider.active = true
    if (this.kingdomGatewayLeftDoor) this.kingdomGatewayLeftDoor.rotation.y = 0
    if (this.kingdomGatewayRightDoor) this.kingdomGatewayRightDoor.rotation.y = 0
    this.applyColouredGatewayVisualProgress(0, this.kingdomGatewayVisual)
  }

  get isMissingRecordRestored(): boolean {
    return this.recordRestored
  }

  restoreMissingRecord(animate = true): void {
    if (this.recordRestored) return
    this.recordRestored = true
    if (animate) {
      this.recordRestoring = true
      this.recordRestoreProgress = 0
      if (this.missingRecordInlay) {
        this.missingRecordInlay.visible = true
        this.missingRecordInlay.position.set(-0.28, 3.62, -1.32)
      }
      if (this.missingRecordLight) this.missingRecordLight.intensity = 2.2
    } else {
      this.recordRestoring = false
      this.recordRestoreProgress = 1
      if (this.missingRecordSlot) this.missingRecordSlot.visible = false
      if (this.missingRecordInlay) {
        this.missingRecordInlay.visible = true
        this.missingRecordInlay.position.set(-0.28, 3.135, -1.32)
      }
      if (this.missingRecordLight) this.missingRecordLight.intensity = 0.75
    }
  }

  resetLandGateway(): void {
    this.landGatewayOpening = false
    this.landGatewayProgress = 0
    this.landPortalTriggered = false
    if (this.landGatewayCollider) this.landGatewayCollider.active = true
    if (this.landGatewayLeftDoor) this.landGatewayLeftDoor.rotation.y = 0
    if (this.landGatewayRightDoor) this.landGatewayRightDoor.rotation.y = 0
    this.applyLandGatewayVisualProgress(0)
  }

  private getNextMapTarget(): {
    x: number
    z: number
    label: string
    kind: 'evidence' | 'station' | 'npc' | 'gate' | 'mechanism'
  } | undefined {
    const project = (wx: number, wz: number) => ({
      x: THREE.MathUtils.clamp((wx + 22) / 44, 0.06, 0.94),
      z: THREE.MathUtils.clamp((wz + 14) / 28, 0.08, 0.92),
    })
    for (const id of ['record-fragment', 'stone-palette-fragment', 'missing-cartouche'] as const) {
      if (!this.collected.has(id)) {
        const rec = this.interactableById.get(id)
        if (rec) {
          const shortLabel =
            id === 'record-fragment'
              ? 'السجل الناقص'
              : id === 'stone-palette-fragment'
                ? 'صلاية نعرمر'
                : 'جدار الخرطوش'
          return { ...project(rec.position.x, rec.position.z), label: shortLabel, kind: 'evidence' }
        }
      }
    }
    if (this.availableDeposit) {
      const slot = this.depositPositions.find(item => item.id === this.availableDeposit)
      return {
        ...project(slot?.x ?? 0, slot?.z ?? -1.2),
        label: 'أودِع القرينة بالآلية',
        kind: 'mechanism',
      }
    }
    const deposits = new Set(this.sequenceState.deposited)
    if (this.economyGatewayUnlocked && (!deposits.has(ECONOMY_FINAL_OBJECT_ID) || this.sequenceState.replayUnlocked.includes('economy'))) {
      return { ...project(-15.3, -13.65), label: 'بوابة الاقتصاد', kind: 'gate' }
    }
    if (this.kingdomGatewayUnlocked && (!deposits.has(KINGDOM_FINAL_OBJECT_ID) || this.sequenceState.replayUnlocked.includes('kingdom'))) {
      return { ...project(0, -13.65), label: 'بوابة المملكة', kind: 'gate' }
    }
    if (this.landGatewayUnlocked && (!deposits.has(LAND_FINAL_OBJECT_ID) || this.sequenceState.replayUnlocked.includes('land'))) {
      return { ...project(LAND_GATEWAY_CENTER_X, -13.65), label: 'بوابة الأرض', kind: 'gate' }
    }
    return undefined
  }

  getMapState(): {
    x: number
    z: number
    yaw: number
    cameraMode: CameraMode
    progress: number
    total: number
    evidencePins: Array<{ id: EvidenceId; x: number; z: number; collected: boolean }>
    nextTarget?: { x: number; z: number; label: string; kind: 'evidence' | 'station' | 'npc' | 'gate' | 'mechanism' }
  } {
    return {
      x: THREE.MathUtils.clamp((this.player.position.x + 22) / 44, 0, 1),
      z: THREE.MathUtils.clamp((this.player.position.z + 14) / 28, 0, 1),
      yaw: this.controller.playerYaw,
      cameraMode: this.controller.cameraMode,
      progress: this.progressCount,
      total: EVIDENCE.length,
      evidencePins: EVIDENCE.map(record => ({
        id: record.id,
        x: THREE.MathUtils.clamp((record.position.x + 22) / 44, 0.06, 0.94),
        z: THREE.MathUtils.clamp((record.position.z + 14) / 28, 0.08, 0.92),
        collected: this.collected.has(record.id),
      })),
      nextTarget: this.getNextMapTarget(),
    }
  }

  step(dt: number): void {
    this.elapsed += dt
    this.controller.step(dt, this.getCollisionContext(), this.options.onAudioEvent)
    this.updateExplorerAnimation(dt)
    this.updateWorld(dt)
  }

  updateExplorerAnimation(dt: number): void {
    this.explorerElapsed += dt
    this.updateExplorer(dt)
  }

  render(): void { this.renderer.render(this.scene, this.controller.camera) }

  private addCollider(x: number, z: number, hx: number, hz: number, rotationY = 0): BoxCollider {
    const collider: BoxCollider = {
      x,
      z,
      hx,
      hz,
      cos: Math.cos(rotationY),
      sin: Math.sin(rotationY),
    }
    this.colliders.push(collider)
    return collider
  }

  private updateExplorer(dt: number): void {
    const ridingDonkey = this.controller.ridingMountKind === 'donkeys'
    const moving = this.controller.moving
    const sprinting = this.controller.sprinting
    const grounded = this.controller.groundedState
    const state: ExplorerState = ridingDonkey ? 'idle' : !grounded ? 'jump' : moving ? sprinting ? 'run' : 'walk' : 'idle'
    this.playExplorerState(state)

    const targetRide = ridingDonkey ? 1 : 0
    this.rideBlend = THREE.MathUtils.damp(this.rideBlend, targetRide, ridingDonkey ? 9.5 : 14, dt)
    this.playerVisual.userData.rideBlend = this.rideBlend
    this.explorerMixer?.update(dt)

    if (ridingDonkey) {
      const rs = this.controller.ridingAnimationState
      const b = this.rideBlend
      const gp = rs.gaitPhase
      const sr = THREE.MathUtils.clamp(rs.speedRatio, 0, 1)
      const sp = rs.sprinting ? 1 : 0
      const breath = Math.sin(this.explorerElapsed * 2.1)
      const turnLean = THREE.MathUtils.clamp(rs.turnRate * 0.085, -0.14, 0.14)
      const headTurn = THREE.MathUtils.clamp(-rs.turnRate * 0.13, -0.22, 0.22)
      const legSway = Math.sin(gp) * (0.045 * sr + 0.03 * sp) + Math.sin(this.explorerElapsed * 1.4) * 0.012 * (1 - sr)
      const pelvisDrop = THREE.MathUtils.lerp(-0.24, -0.82, THREE.MathUtils.smoothstep(b, 0, 1))
      this.playerVisual.position.y = pelvisDrop + rs.donkeyBob * b

      if (!this.explorerMixer && this.fallbackLimbs) {
        const L = this.fallbackLimbs
        const k = 1 - Math.exp(-12 * dt)
        const targetHipX = THREE.MathUtils.lerp(0.088, 0.175, b)
        L.leftLeg.position.x = THREE.MathUtils.lerp(L.leftLeg.position.x, -targetHipX, k)
        L.rightLeg.position.x = THREE.MathUtils.lerp(L.rightLeg.position.x, targetHipX, k)

        L.leftLeg.rotation.x += ((0.88 * b + legSway) - L.leftLeg.rotation.x) * k
        L.rightLeg.rotation.x += ((0.88 * b - legSway * 0.65) - L.rightLeg.rotation.x) * k
        L.leftLeg.rotation.z += ((-0.44 * b) - L.leftLeg.rotation.z) * k
        L.rightLeg.rotation.z += ((0.44 * b) - L.rightLeg.rotation.z) * k

        L.leftKnee.rotation.x += ((-1.10 * b - legSway * 0.55) - L.leftKnee.rotation.x) * k
        L.rightKnee.rotation.x += ((-1.10 * b + legSway * 0.4) - L.rightKnee.rotation.x) * k
        L.leftKnee.rotation.z += ((0.42 * b) - L.leftKnee.rotation.z) * k
        L.rightKnee.rotation.z += ((-0.42 * b) - L.rightKnee.rotation.z) * k

        L.torsoPivot.position.y = 0.94 + breath * 0.006 * b
        L.torsoPivot.rotation.x += (((-0.09 - 0.05 * sr - 0.06 * sp + Math.sin(gp * 2) * 0.022 * sr) * b) - L.torsoPivot.rotation.x) * k
        L.torsoPivot.rotation.z += (((turnLean + Math.sin(gp) * 0.026 * sr) * b) - L.torsoPivot.rotation.z) * k
        L.torsoPivot.rotation.y += ((headTurn * 0.32 * b) - L.torsoPivot.rotation.y) * k

        L.headPivot.rotation.x += (((0.08 + 0.04 * sr + 0.04 * sp) * b) - L.headPivot.rotation.x) * k
        L.headPivot.rotation.y += ((headTurn * b) - L.headPivot.rotation.y) * k

        const armSteady = -Math.sin(gp * 2) * 0.032 * sr + breath * 0.012
        L.leftArm.rotation.x += (((0.58 + 0.07 * sr + armSteady) * b) - L.leftArm.rotation.x) * k
        L.rightArm.rotation.x += (((0.58 + 0.07 * sr + armSteady) * b) - L.rightArm.rotation.x) * k
        L.leftArm.rotation.z += ((0.18 * b) - L.leftArm.rotation.z) * k
        L.rightArm.rotation.z += ((-0.18 * b) - L.rightArm.rotation.z) * k
        L.leftElbow.rotation.x += (((0.82 + 0.08 * sr) * b) - L.leftElbow.rotation.x) * k
        L.rightElbow.rotation.x += (((0.82 + 0.08 * sr) * b) - L.rightElbow.rotation.x) * k
      }
    } else {
      const bob = moving && grounded ? Math.sin(this.explorerElapsed * (sprinting ? 13 : 8.8)) * (sprinting ? 0.03 : 0.018) : 0
      this.playerVisual.position.y = THREE.MathUtils.damp(this.playerVisual.position.y, bob, 14, dt)
      if (!this.explorerMixer && this.fallbackLimbs) {
        const L = this.fallbackLimbs
        const targetSwing = !grounded
          ? 0.42
          : moving
            ? Math.sin(this.explorerElapsed * (sprinting ? 13 : 8.8)) * (sprinting ? 0.62 : 0.40)
            : 0
        const targetOpp = !grounded ? -0.32 : -targetSwing
        const k = 1 - Math.exp(-13 * dt)
        L.leftLeg.position.x = THREE.MathUtils.lerp(L.leftLeg.position.x, -0.088, k)
        L.rightLeg.position.x = THREE.MathUtils.lerp(L.rightLeg.position.x, 0.088, k)
        L.leftLeg.rotation.x += (targetSwing - L.leftLeg.rotation.x) * k
        L.rightLeg.rotation.x += (targetOpp - L.rightLeg.rotation.x) * k
        L.leftLeg.rotation.z += (0 - L.leftLeg.rotation.z) * k
        L.rightLeg.rotation.z += (0 - L.rightLeg.rotation.z) * k
        L.leftKnee.rotation.x += (0 - L.leftKnee.rotation.x) * k
        L.rightKnee.rotation.x += (0 - L.rightKnee.rotation.x) * k
        L.leftKnee.rotation.z += (0 - L.leftKnee.rotation.z) * k
        L.rightKnee.rotation.z += (0 - L.rightKnee.rotation.z) * k
        L.torsoPivot.position.y = THREE.MathUtils.lerp(L.torsoPivot.position.y, 0.94, k)
        L.torsoPivot.rotation.x += (0 - L.torsoPivot.rotation.x) * k
        L.torsoPivot.rotation.y += (0 - L.torsoPivot.rotation.y) * k
        L.torsoPivot.rotation.z += (0 - L.torsoPivot.rotation.z) * k
        L.headPivot.rotation.x += (0 - L.headPivot.rotation.x) * k
        L.headPivot.rotation.y += (0 - L.headPivot.rotation.y) * k
        L.leftArm.rotation.x += (targetOpp * 0.68 - L.leftArm.rotation.x) * k
        L.rightArm.rotation.x += (targetSwing * 0.68 - L.rightArm.rotation.x) * k
        L.leftArm.rotation.z += (0 - L.leftArm.rotation.z) * k
        L.rightArm.rotation.z += (0 - L.rightArm.rotation.z) * k
        L.leftElbow.rotation.x += (0 - L.leftElbow.rotation.x) * k
        L.rightElbow.rotation.x += (0 - L.rightElbow.rotation.x) * k
      }
    }

    if (this.controller.cameraMode === 'third') {
      const active = moving || !grounded
      this.shadowRefreshTimer += dt
      if (active && this.shadowRefreshTimer >= 0.08) {
        this.shadowRefreshTimer = 0
        this.renderer.invalidateShadows?.()
      } else if (!active && this.wasExplorerActive) {
        this.shadowRefreshTimer = 0
        this.renderer.invalidateShadows?.()
      }
      this.wasExplorerActive = active
    } else {
      this.wasExplorerActive = false
    }
  }

  private playExplorerState(state: ExplorerState): void {
    if (this.explorerState === state) return
    this.explorerState = state
    const next = this.explorerActions[state] ?? this.explorerActions.idle
    if (!next) return
    for (const action of Object.values(this.explorerActions)) if (action && action !== next) action.fadeOut(0.16)
    next.reset().fadeIn(0.16).play()
  }

  private applyColouredGatewayVisualProgress(progress: number, visual: GatewayVisualParts): void {
    const p = THREE.MathUtils.clamp(progress, 0, 1)
    const activation = p <= 0 ? 0.1 : 0.1 + THREE.MathUtils.smoothstep(p, 0.05, 0.94) * 0.9
    const surge = Math.sin(p * Math.PI) * 0.95
    const idlePulse = p >= 1 ? 0.16 * Math.sin(this.elapsed * 2.6) : 0.06 * Math.sin(this.elapsed * 1.4)

    if (visual.portalGroup) visual.portalGroup.visible = true
    if (visual.portalMaterial) {
      visual.portalMaterial.uniforms.uTime.value = this.elapsed
      visual.portalMaterial.uniforms.uActivation.value = activation
    }
    if (visual.motesMaterial) {
      visual.motesMaterial.uniforms.uTime.value = this.elapsed
      visual.motesMaterial.uniforms.uActivation.value = activation
    }
    if (visual.portalLight) {
      visual.portalLight.intensity = 0.55 + activation * 2.7 + surge * 1.4 + (p >= 1 ? idlePulse * 1.1 : idlePulse * 0.5)
    }
    if (visual.goldAccent) {
      const goldPower = THREE.MathUtils.smoothstep(p, 0.0, 0.35)
      visual.goldAccent.emissiveIntensity = 0.12 + goldPower * 0.9 + surge * 0.85 + idlePulse * 0.45
    }
    if (visual.primaryAccent) {
      const accentPower = THREE.MathUtils.smoothstep(p, 0.0, 0.4)
      visual.primaryAccent.emissiveIntensity = 0.22 + accentPower * 1.35 + surge * 1.1 + idlePulse * 0.85
    }
  }

  private applyLandGatewayVisualProgress(progress: number): void {
    const p = THREE.MathUtils.clamp(progress, 0, 1)
    const activation = p <= 0 ? 0.1 : 0.1 + THREE.MathUtils.smoothstep(p, 0.05, 0.94) * 0.9
    const surge = Math.sin(p * Math.PI) * 0.95
    const idlePulse = p >= 1 ? 0.16 * Math.sin(this.elapsed * 2.6) : 0.06 * Math.sin(this.elapsed * 1.4)

    if (this.landPortalGroup) this.landPortalGroup.visible = true
    if (this.landPortalMaterial) {
      this.landPortalMaterial.uniforms.uTime.value = this.elapsed
      this.landPortalMaterial.uniforms.uActivation.value = activation
    }
    if (this.landPortalMotesMaterial) {
      this.landPortalMotesMaterial.uniforms.uTime.value = this.elapsed
      this.landPortalMotesMaterial.uniforms.uActivation.value = activation
    }
    if (this.landPortalLight) {
      this.landPortalLight.intensity = 0.55 + activation * 2.7 + surge * 1.4 + (p >= 1 ? idlePulse * 1.1 : idlePulse * 0.5)
    }
    if (this.landGateGoldAccent) {
      const goldPower = THREE.MathUtils.smoothstep(p, 0.0, 0.35)
      this.landGateGoldAccent.emissiveIntensity = 0.12 + goldPower * 0.9 + surge * 0.85 + idlePulse * 0.45
    }
    if (this.landGateTurquoiseAccent) {
      const turqPower = THREE.MathUtils.smoothstep(p, 0.0, 0.4)
      this.landGateTurquoiseAccent.emissiveIntensity = 0.22 + turqPower * 1.35 + surge * 1.1 + idlePulse * 0.85
    }
  }

  private updateWorld(dt: number): void {
    this.updateDepositFlights(dt)
    this.updateAnubisFinale(dt)
    if (this.landGatewayOpening && this.landGatewayCollider?.active !== false) {
      this.landGatewayProgress = Math.min(1, this.landGatewayProgress + dt / 1.35)
      const p = this.landGatewayProgress
      const smooth = p * p * (3 - 2 * p)
      const opening = 1.35 * (0.12 * p + 0.88 * smooth)
      if (this.landGatewayLeftDoor) this.landGatewayLeftDoor.rotation.y = -opening
      if (this.landGatewayRightDoor) this.landGatewayRightDoor.rotation.y = opening
      if (p >= 1) {
        if (this.landGatewayLeftDoor) this.landGatewayLeftDoor.rotation.y = -1.35
        if (this.landGatewayRightDoor) this.landGatewayRightDoor.rotation.y = 1.35
        if (this.landGatewayCollider) this.landGatewayCollider.active = false
        this.landGatewayOpening = false
      }
    }
    this.applyLandGatewayVisualProgress(this.landGatewayProgress)
    if (this.economyGatewayOpening && this.economyGatewayCollider?.active !== false) {
      this.economyGatewayProgress = Math.min(1, this.economyGatewayProgress + dt / 1.35)
      const p = this.economyGatewayProgress
      const smooth = p * p * (3 - 2 * p)
      const opening = 1.35 * (0.12 * p + 0.88 * smooth)
      if (this.economyGatewayLeftDoor) this.economyGatewayLeftDoor.rotation.y = -opening
      if (this.economyGatewayRightDoor) this.economyGatewayRightDoor.rotation.y = opening
      if (p >= 1) {
        if (this.economyGatewayLeftDoor) this.economyGatewayLeftDoor.rotation.y = -1.35
        if (this.economyGatewayRightDoor) this.economyGatewayRightDoor.rotation.y = 1.35
        if (this.economyGatewayCollider) this.economyGatewayCollider.active = false
        this.economyGatewayOpening = false
      }
    }
    if (this.kingdomGatewayOpening && this.kingdomGatewayCollider?.active !== false) {
      this.kingdomGatewayProgress = Math.min(1, this.kingdomGatewayProgress + dt / 1.35)
      const p = this.kingdomGatewayProgress
      const smooth = p * p * (3 - 2 * p)
      const opening = 1.35 * (0.12 * p + 0.88 * smooth)
      if (this.kingdomGatewayLeftDoor) this.kingdomGatewayLeftDoor.rotation.y = -opening
      if (this.kingdomGatewayRightDoor) this.kingdomGatewayRightDoor.rotation.y = opening
      if (p >= 1) {
        if (this.kingdomGatewayLeftDoor) this.kingdomGatewayLeftDoor.rotation.y = -1.35
        if (this.kingdomGatewayRightDoor) this.kingdomGatewayRightDoor.rotation.y = 1.35
        if (this.kingdomGatewayCollider) this.kingdomGatewayCollider.active = false
        this.kingdomGatewayOpening = false
      }
    }
    this.applyColouredGatewayVisualProgress(this.economyGatewayProgress, this.economyGatewayVisual)
    this.applyColouredGatewayVisualProgress(this.kingdomGatewayProgress, this.kingdomGatewayVisual)
    if (this.landPortalTriggered && this.player.position.z > -13.2) this.landPortalTriggered = false
    if (this.economyPortalTriggered && this.player.position.z > -13.2) this.economyPortalTriggered = false
    if (this.kingdomPortalTriggered && this.player.position.z > -13.2) this.kingdomPortalTriggered = false
    if (this.recordRestoring && this.missingRecordInlay) {
      this.recordRestoreProgress = Math.min(1, this.recordRestoreProgress + dt / 1.45)
      const p = this.recordRestoreProgress
      const smooth = p * p * (3 - 2 * p)
      this.missingRecordInlay.position.y = THREE.MathUtils.lerp(3.62, 3.135, smooth)
      if (this.missingRecordLight) this.missingRecordLight.intensity = 2.4 - smooth * 1.65
      if (p >= 1) {
        this.recordRestoring = false
        if (this.missingRecordSlot) this.missingRecordSlot.visible = false
      }
    }
    this.torches.forEach((light, i) => {
      const flicker =
        0.95 + Math.sin(this.elapsed * 5.2 + i * 1.9) * 0.036 + Math.sin(this.elapsed * 11.7 + i * 3.1) * 0.018
      light.intensity = 1.5 * flicker * this.torchDimFactor
      const baseX = (light.userData.baseX as number | undefined) ?? light.position.x
      const baseZ = (light.userData.baseZ as number | undefined) ?? light.position.z
      light.position.set(
        baseX + Math.sin(this.elapsed * 4.1 + i * 1.3) * 0.024,
        2.7 + Math.sin(this.elapsed * 5.8 + i * 2.1) * 0.018,
        baseZ + Math.cos(this.elapsed * 3.7 + i * 1.7) * 0.024,
      )
    })
    for (const mat of this.torchFireMaterials) {
      mat.uniforms.uTime.value = this.elapsed
    }
    for (const flame of this.torchFlames) {
      const t = this.elapsed * flame.speed + flame.phase
      const waveA = Math.sin(t) * 0.65 + Math.sin(t * 1.93 + 0.7) * 0.35
      const waveB = Math.cos(t * 1.27 + 0.4) * 0.65 + Math.sin(t * 2.31) * 0.35
      flame.mesh.scale.set(
        flame.baseScaleX * (1.0 + waveA * 0.07),
        flame.baseScaleY * (0.97 + waveA * 0.09),
        flame.baseScaleZ * (1.0 + waveB * 0.07),
      )
      flame.mesh.rotation.set(
        flame.baseRotX + waveB * 0.055,
        flame.baseRotY + Math.sin(this.elapsed * 2.1 + flame.phase) * 0.09,
        flame.baseRotZ + waveA * 0.065,
      )
    }
    for (const [id, marker] of this.evidenceMarkers) {
      if (this.collected.has(id)) continue
      marker.rotation.y += dt * 1.2
      const pulse = 1 + Math.sin(this.elapsed * 3.2 + marker.position.x) * 0.08
      marker.scale.setScalar(pulse)
    }
  }

  private buildCentralMechanism(): void {
    const mechanism = new THREE.Group()
    mechanism.name = 'Central floating three-position Egyptian mechanism'
    mechanism.position.set(0, 0, 3.35)
    const base = this.rounded(4.9, 0.26, 1.45, 0.08, this.basalt).translateY(0.26)
    mechanism.add(base)
    // Keep the centre sightline open so the dormant KINGDOM portal remains
    // visible from the normal Archive viewing position; the outer columns,
    // ring, core, and all three deposit cradles preserve the mechanism's role.
    for (const x of [-2.15, 2.15]) {
      const column = this.rounded(0.26, 3.4, 0.26, 0.06, this.gold)
      column.position.set(x, 2.0, 0)
      mechanism.add(column)
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.11, 12, 64), this.gold)
    ring.position.set(0, 4.45, 0)
    ring.rotation.x = Math.PI / 2
    ring.castShadow = true
    mechanism.add(ring)
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.52, 2), this.vesselGold)
    core.position.set(0, 4.45, 0)
    core.name = 'Mechanism activation core'
    mechanism.add(core)
    this.mechanismCore = core
    for (let i = 0; i < FINAL_OBJECTS.length; i += 1) {
      const object = FINAL_OBJECTS[i]
      const slot = new THREE.Group()
      slot.name = `Central mechanism designated position: ${object.id}`
      slot.position.set([-2.15, 0, 2.15][i], 3.25, 0.02)
      const cradle = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.08, 8, 24), this.gold)
      cradle.rotation.x = Math.PI / 2
      slot.add(cradle)
      const glyph = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), this.lapis)
      glyph.position.y = 0.05
      slot.add(glyph)
      mechanism.add(slot)
      this.mechanismSlots.set(object.id, slot)
    }
    const light = new THREE.PointLight('#eac76b', 0.3, 8, 2)
    light.position.set(0, 4.45, 0)
    mechanism.add(light)
    this.mechanismLight = light
    this.centralMechanism = mechanism
    this.scene.add(mechanism)
    this.applyMechanismState()
  }

  private buildFinalObjectVisual(objectId: FinalObjectId): THREE.Group {
    const group = new THREE.Group()
    group.name = `Flying final object: ${objectId}`
    const material = objectId === 'economy-missing-register' ? this.vesselGold : objectId === 'stone-palette-fragment' ? this.lapis : this.sandstoneLight
    const tablet = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.12, 0.54), material)
    tablet.castShadow = true
    group.add(tablet)
    if (objectId === 'stone-palette-fragment') {
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.14, 12), this.cartoucheCavity)
      hole.rotation.x = Math.PI / 2
      hole.position.z = -0.01
      group.add(hole)
    } else {
      for (const z of [-0.16, 0, 0.16]) group.add(this.box(0.48, 0.025, 0.025, 0, 0.08, z, this.gold, false, false))
    }
    return group
  }

  private applyMechanismState(): void {
    for (const object of FINAL_OBJECTS) {
      const shouldShow = this.sequenceState.deposited.includes(object.id)
      const slot = this.mechanismSlots.get(object.id)
      if (slot) slot.visible = true
      let placed = this.mechanismObjects.get(object.id)
      if (shouldShow && !placed && slot) {
        placed = this.buildFinalObjectVisual(object.id)
        placed.position.copy(slot.position)
        this.centralMechanism?.add(placed)
        this.mechanismObjects.set(object.id, placed)
      }
      if (placed) placed.visible = shouldShow
    }
    const count = this.sequenceState.deposited.length
    if (this.mechanismCore) {
      this.mechanismCore.material = count === 3 ? this.vesselGold : this.lapis
      this.mechanismCore.scale.setScalar(1 + count * 0.08)
    }
    if (this.mechanismLight) this.mechanismLight.intensity = 0.3 + count * 0.45
  }

  private updateDepositFlights(dt: number): void {
    for (let i = this.depositFlights.length - 1; i >= 0; i -= 1) {
      const flight = this.depositFlights[i]
      flight.elapsed += dt
      const p = THREE.MathUtils.clamp(flight.elapsed / flight.duration, 0, 1)
      const eased = p * p * (3 - 2 * p)
      flight.mesh.position.lerpVectors(flight.start, flight.target, eased)
      flight.mesh.position.y += Math.sin(p * Math.PI) * 1.7
      flight.mesh.rotation.x += dt * 5.2
      flight.mesh.rotation.y += dt * 7.1
      if (p >= 1) {
        flight.mesh.removeFromParent()
        this.depositFlights.splice(i, 1)
        ;(flight.mesh.userData.onComplete as (() => void) | undefined)?.()
      }
    }
  }

  private buildAnubisFinaleActors(): void {
    if (this.anubis) return
    const deity = new THREE.Group()
    deity.name = 'Anubis supernatural jackal-headed deity'
    // Monumental 10.2m god standing directly behind the central Archive mechanism & pedestal, facing +Z toward the player.
    deity.position.set(0, 0, -5.05)
    deity.visible = false

    const obsidianSkin = new THREE.MeshStandardMaterial({
      color: '#1b1721',
      roughness: 0.42,
      metalness: 0.22,
      emissive: '#0c0811',
      emissiveIntensity: 0.28,
    })
    const royalLinen = new THREE.MeshStandardMaterial({
      color: '#e5d4ad',
      roughness: 0.78,
      metalness: 0.04,
      emissive: '#261b0b',
      emissiveIntensity: 0.14,
    })
    const divineGold = new THREE.MeshStandardMaterial({
      color: '#e4b756',
      roughness: 0.25,
      metalness: 0.86,
      emissive: '#6e4710',
      emissiveIntensity: 0.42,
    })
    const lapis = new THREE.MeshStandardMaterial({
      color: '#1d577b',
      roughness: 0.34,
      metalness: 0.36,
      emissive: '#0a2538',
      emissiveIntensity: 0.3,
    })
    const eyeGlow = new THREE.MeshStandardMaterial({
      color: '#ffdf78',
      roughness: 0.15,
      metalness: 0.1,
      emissive: '#ffb830',
      emissiveIntensity: 2.8,
    })

    // Stepped obsidian & gold dais grounding the towering deity cleanly on the hall floor.
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.34, 3.2), obsidianSkin)
    plinth.position.y = 0.17
    plinth.castShadow = true
    plinth.receiveShadow = true
    const plinthGold = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.1, 2.88), divineGold)
    plinthGold.position.y = 0.38
    deity.add(plinth, plinthGold)

    // Muscular striding legs (+Z forward stride) with golden anklets and sandaled feet.
    const legDefs: Array<{ x: number; z: number; rotX: number }> = [
      { x: -0.62, z: 0.36, rotX: -0.14 },
      { x: 0.62, z: -0.24, rotX: 0.14 },
    ]
    for (const legDef of legDefs) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 3.05, 14), obsidianSkin)
      leg.position.set(legDef.x, 1.9, legDef.z)
      leg.rotation.x = legDef.rotX
      leg.castShadow = true
      const anklet = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.08, 8, 18), divineGold)
      anklet.rotation.x = Math.PI / 2
      anklet.position.set(legDef.x, 0.72, legDef.z + (legDef.rotX < 0 ? 0.16 : -0.14))
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 1.15), obsidianSkin)
      foot.position.set(legDef.x, 0.54, legDef.z + (legDef.rotX < 0 ? 0.36 : -0.06))
      deity.add(leg, anklet, foot)
    }

    // Pleated royal linen Shendyt kilt, broad golden girdle belt, and ceremonial front apron (+Z).
    const kilt = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 1.38, 1.65, 14), royalLinen)
    kilt.position.set(0, 3.35, 0.04)
    kilt.scale.z = 0.76
    kilt.castShadow = true
    deity.add(kilt)
    for (let i = 0; i < 13; i += 1) {
      const angle = -1.04 + (i / 12) * 2.08
      const pleat = new THREE.Mesh(
        new THREE.BoxGeometry(0.052, 1.22, 0.045),
        i % 4 === 0 ? lapis : royalLinen,
      )
      pleat.position.set(Math.sin(angle) * 1.02, 3.34, Math.cos(angle) * 0.79 + 0.04)
      pleat.rotation.y = angle
      pleat.rotation.z = 0.035
      deity.add(pleat)
    }
    const kiltHem = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.045, 8, 48), divineGold)
    kiltHem.rotation.x = Math.PI / 2
    kiltHem.position.set(0, 2.53, 0.04)
    kiltHem.scale.z = 0.76
    deity.add(kiltHem)

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.04, 0.36, 18), divineGold)
    belt.position.set(0, 4.18, 0.04)
    belt.scale.z = 0.74
    deity.add(belt)

    const beltBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.44, 0.16), lapis)
    beltBuckle.position.set(0, 4.18, 0.78)
    const beltFrame = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.54, 0.1), divineGold)
    beltFrame.position.set(0, 4.18, 0.73)
    deity.add(beltFrame, beltBuckle)

    const apron = new THREE.Mesh(new THREE.BoxGeometry(0.64, 1.65, 0.12), divineGold)
    apron.position.set(0, 3.22, 0.88)
    apron.rotation.x = -0.14
    const apronInlay = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.36, 0.14), lapis)
    apronInlay.position.set(0, 3.22, 0.9)
    apronInlay.rotation.x = -0.14
    deity.add(apron, apronInlay)

    // Sculpted V-tapered divine torso via LatheGeometry (y = 4.05 .. 7.1).
    const torsoProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.88, 0.0),
      new THREE.Vector2(0.95, 0.75),
      new THREE.Vector2(1.26, 1.75),
      new THREE.Vector2(1.42, 2.38),
      new THREE.Vector2(1.18, 2.74),
      new THREE.Vector2(0.56, 3.02),
    ]
    const torso = new THREE.Mesh(new THREE.LatheGeometry(torsoProfile, 18), obsidianSkin)
    torso.position.set(0, 4.08, 0)
    torso.scale.set(1.08, 1.0, 0.72)
    torso.castShadow = true
    deity.add(torso)

    // Crossed golden chest harness straps & pectoral centerpiece facing +Z.
    for (const side of [-1, 1]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.45, 0.14), divineGold)
      strap.position.set(side * 0.42, 5.45, 0.82)
      strap.rotation.z = side * 0.44
      strap.rotation.x = -0.12
      deity.add(strap)
    }
    const pectoral = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), lapis)
    pectoral.position.set(0, 5.55, 0.96)
    pectoral.scale.set(1.2, 1.35, 0.45)
    const pectoralRim = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.06, 8, 18), divineGold)
    pectoralRim.position.set(0, 5.55, 0.95)
    deity.add(pectoral, pectoralRim)

    // Multi-ring Wesekh collar encircling neck & broad shoulders.
    const collar = new THREE.Group()
    collar.position.set(0, 6.72, 0.05)
    for (let i = 0; i < 5; i += 1) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.18 - i * 0.13, 0.095, 10, 32),
        i % 2 === 0 ? divineGold : lapis,
      )
      ring.rotation.x = Math.PI / 2 + 0.12
      ring.scale.y = 0.76
      ring.position.y = i * 0.09
      collar.add(ring)
    }
    deity.add(collar)

    // Tripartite Nemes front lappets resting on shoulders (+Z) and sculpted rear veil (-Z).
    for (const side of [-1, 1]) {
      const lappet = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.55, 0.34), lapis)
      lappet.position.set(side * 0.92, 6.58, 0.46)
      lappet.rotation.z = -side * 0.08
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.14, 0.38), divineGold)
      trim.position.set(side * 0.92, 5.95, 0.46)
      deity.add(lappet, trim)
    }

    // Articulated Jackal Head Pivot (tracks player's camera directly + animates jaw while speaking).
    const headPivot = new THREE.Group()
    headPivot.name = 'Anubis head pivot'
    headPivot.position.set(0, 7.64, 0.1)

    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.74, 20, 16), obsidianSkin)
    cranium.scale.set(0.86, 1.06, 1.12)
    headPivot.add(cranium)

    // Nemes back hood framing behind head without covering face.
    const nemesBack = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 1.08, 1.75, 12), lapis)
    nemesBack.position.set(0, -0.35, -0.32)
    nemesBack.scale.set(1.06, 1.0, 0.62)
    headPivot.add(nemesBack)

    // Golden royal diadem & Uraeus cobra crest facing +Z.
    const diadem = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.085, 10, 28), divineGold)
    diadem.rotation.x = Math.PI / 2
    diadem.position.set(0, 0.36, 0.08)
    const uraeus = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 8), divineGold)
    uraeus.position.set(0, 0.56, 0.72)
    uraeus.rotation.x = 0.25
    headPivot.add(diadem, uraeus)

    // Long sculpted upper jackal snout extending +Z toward player.
    const upperSnout = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.44, 1.28, 12), obsidianSkin)
    upperSnout.rotation.x = Math.PI / 2 + 0.06
    upperSnout.scale.set(0.82, 1.0, 0.68)
    upperSnout.position.set(0, -0.02, 1.02)
    headPivot.add(upperSnout)

    const muzzlePads: THREE.Mesh[] = []
    for (const side of [-1, 1]) {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), obsidianSkin)
      pad.scale.set(1.0, 0.72, 0.82)
      pad.position.set(side * 0.17, -0.16, 1.25)
      muzzlePads.push(pad)
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), obsidianSkin)
      cheek.scale.set(0.92, 1.05, 0.68)
      cheek.position.set(side * 0.49, -0.12, 0.43)
      headPivot.add(cheek)
      const cheekInlay = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.055, 0.055), divineGold)
      cheekInlay.position.set(side * 0.48, -0.24, 0.61)
      cheekInlay.rotation.z = side * 0.22
      headPivot.add(cheekInlay)
    }
    const noseTip = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 1), obsidianSkin)
    noseTip.scale.set(1.12, 0.82, 0.72)
    noseTip.position.set(0, -0.04, 1.68)
    const noseBridge = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), obsidianSkin)
    noseBridge.scale.set(1.0, 0.72, 1.25)
    noseBridge.position.set(0, 0.05, 1.48)
    const nostrilMat = new THREE.MeshStandardMaterial({ color: '#08070b', roughness: 0.92, metalness: 0.02 })
    const nostrils = [-1, 1].map(side => {
      const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), nostrilMat)
      nostril.position.set(side * 0.095, -0.075, 1.805)
      return nostril
    })
    const muzzleGold = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.04, 8, 18), divineGold)
    muzzleGold.position.set(0, -0.02, 0.76)
    muzzleGold.scale.set(0.95, 0.72, 1.0)
    const mouthInterior = new THREE.Mesh(
      new THREE.BoxGeometry(0.54, 0.16, 0.56),
      new THREE.MeshBasicMaterial({ color: '#08060a' }),
    )
    mouthInterior.position.set(0, -0.235, 1.02)
    headPivot.add(noseTip, noseBridge, ...nostrils, ...muzzlePads, muzzleGold, mouthInterior)

    // Articulated lower jaw pivot hinged cleanly beneath the snout for speaking animation.
    const jawPivot = new THREE.Group()
    jawPivot.name = 'Anubis jaw pivot'
    jawPivot.position.set(0, -0.18, 0.42)
    const lowerJaw = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.32, 1.04, 10), obsidianSkin)
    lowerJaw.rotation.x = Math.PI / 2
    lowerJaw.scale.set(0.84, 1.0, 0.52)
    lowerJaw.position.set(0, -0.06, 0.52)
    const chinGold = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.14), divineGold)
    chinGold.position.set(0, -0.22, 0.92)
    const jawGuard = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.075, 0.12), divineGold)
    jawGuard.position.set(0, -0.20, 0.84)
    const ivory = new THREE.MeshStandardMaterial({ color: '#f0dfb2', roughness: 0.38, metalness: 0.02 })
    const upperFangs = [-1, 1].map(side => {
      const fang = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.19, 7), ivory)
      fang.position.set(side * 0.22, -0.13, 1.16)
      fang.rotation.z = Math.PI
      return fang
    })
    const lowerFangs = [-1, 1].map(side => {
      const fang = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.15, 7), ivory)
      fang.position.set(side * 0.20, 0.02, 0.84)
      return fang
    })
    jawPivot.add(lowerJaw, chinGold, jawGuard, ...lowerFangs)
    headPivot.add(...upperFangs)
    headPivot.add(jawPivot)
    this.anubisJawPivot = jawPivot

    // Piercing glowing golden-amber eyes facing +Z under sculpted brow ridges + gold Wedjat kohl markings.
    for (const side of [-1, 1]) {
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.25), divineGold)
      brow.position.set(side * 0.28, 0.22, 0.66)
      brow.rotation.z = -side * 0.18
      const eyeSocket = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), lapis)
      eyeSocket.scale.set(1.18, 0.78, 0.48)
      eyeSocket.position.set(side * 0.27, 0.13, 0.62)
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), eyeGlow)
      eye.scale.set(1.2, 0.72, 0.78)
      eye.position.set(side * 0.27, 0.13, 0.69)
      const kohlWing = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.036, 0.06), divineGold)
      kohlWing.position.set(side * 0.45, 0.13, 0.62)
      kohlWing.rotation.y = side * 0.48
      kohlWing.rotation.z = side * 0.1
      const kohlDrop = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.14, 0.06), divineGold)
      kohlDrop.position.set(side * 0.25, 0.02, 0.7)
      const eyeGlint = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), new THREE.MeshBasicMaterial({ color: '#fff5d8' }))
      eyeGlint.position.set(side * 0.25 - 0.025, 0.155, 0.77)
      headPivot.add(brow, eyeSocket, eye, eyeGlint, kohlWing, kohlDrop)
    }

    // Tall sweeping jackal ears reaching ~10.2m world height.
    for (const side of [-1, 1]) {
      const earGroup = new THREE.Group()
      earGroup.position.set(side * 0.44, 0.68, -0.05)
      earGroup.rotation.z = -side * 0.12
      earGroup.rotation.x = -0.08
      const earOuter = new THREE.Mesh(new THREE.ConeGeometry(0.25, 1.88, 6), obsidianSkin)
      earOuter.scale.set(0.72, 1.0, 0.46)
      earOuter.position.y = 0.94
      const earInner = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.48, 4), lapis)
      earInner.scale.set(0.66, 1.0, 0.26)
      earInner.position.set(0, 0.86, 0.07)
      const earTrim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.032, 6, 16), divineGold)
      earTrim.rotation.x = Math.PI / 2
      earTrim.scale.set(0.75, 0.52, 1)
      earTrim.position.y = 0.12
      earGroup.add(earOuter, earInner, earTrim)
      headPivot.add(earGroup)
    }

    deity.add(headPivot)
    this.anubisHeadPivot = headPivot

    // Left Arm gripping tall ceremonial Was-scepter / Ankh staff grounded on plinth.
    const leftArm = new THREE.Group()
    leftArm.position.set(-1.44, 6.45, 0.05)
    const leftUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.23, 1.56, 12), obsidianSkin)
    leftUpper.position.set(-0.08, -0.74, 0.08)
    leftUpper.rotation.z = -0.14
    leftUpper.rotation.x = -0.18
    const leftFore = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 1.45, 12), obsidianSkin)
    leftFore.position.set(-0.18, -1.62, 0.56)
    leftFore.rotation.x = -0.72
    const leftBracer = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.21, 0.48, 12), divineGold)
    leftBracer.position.set(-0.18, -1.68, 0.64)
    leftBracer.rotation.x = -0.72
    leftArm.add(leftUpper, leftFore, leftBracer)
    deity.add(leftArm)

    const staff = new THREE.Group()
    staff.position.set(-1.65, 0.35, 0.98)
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 8.2, 12), divineGold)
    shaft.position.y = 4.1
    const ankhLoop = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.07, 10, 20), divineGold)
    ankhLoop.position.set(0, 8.48, 0)
    const ankhBar = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.12, 0.12), divineGold)
    ankhBar.position.set(0, 8.08, 0)
    const ankhGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), lapis)
    ankhGem.position.set(0, 8.48, 0)
    staff.add(shaft, ankhLoop, ankhBar, ankhGem)
    deity.add(staff)

    // Right Articulated Arm + Elbow + Snap Hand Rig (raises cleanly into camera view & snaps fingers).
    const rightShoulder = new THREE.Group()
    rightShoulder.name = 'Anubis right shoulder'
    rightShoulder.position.set(1.44, 6.45, 0.05)

    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 12), obsidianSkin)
    const rightUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.23, 1.56, 12), obsidianSkin)
    rightUpper.position.set(0.06, -0.76, 0)
    const rightArmlet = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.055, 8, 18), divineGold)
    rightArmlet.rotation.x = Math.PI / 2
    rightArmlet.position.set(0.06, -0.62, 0)
    rightShoulder.add(shoulderCap, rightUpper, rightArmlet)

    const rightElbow = new THREE.Group()
    rightElbow.name = 'Anubis right elbow'
    rightElbow.position.set(0.08, -1.52, 0)
    const rightFore = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.17, 1.46, 12), obsidianSkin)
    rightFore.position.set(0, -0.72, 0)
    const rightBracer = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.19, 0.48, 12), divineGold)
    rightBracer.position.set(0, -1.04, 0)
    rightElbow.add(rightFore, rightBracer)

    const rightHand = new THREE.Group()
    rightHand.name = 'Anubis right hand'
    rightHand.position.set(0, -1.48, 0)
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.18), obsidianSkin)
    palm.position.y = -0.14
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.24, 6, 8), obsidianSkin)
    thumb.position.set(-0.14, -0.2, 0.12)
    thumb.rotation.z = 0.45
    const snapFingers = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.34, 6, 8), obsidianSkin)
    snapFingers.position.set(0.04, -0.44, 0.06)
    const curledFingers = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.14), obsidianSkin)
    curledFingers.position.set(0.1, -0.34, -0.02)
    rightHand.add(palm, thumb, snapFingers, curledFingers)

    // Expanding golden-turquoise shockwave ring & burst light at Anubis's fingertips for the snap.
    const snapRingMat = new THREE.MeshBasicMaterial({
      color: '#ffe38e',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
    const snapRing = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.34, 32), snapRingMat)
    snapRing.position.set(0, -0.42, 0.16)
    const snapEchoMat = new THREE.MeshBasicMaterial({
      color: '#72d9dc',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
    const snapEchoRing = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.48, 32), snapEchoMat)
    snapEchoRing.position.set(0, -0.42, 0.145)
    rightHand.add(snapRing, snapEchoRing)

    rightElbow.add(rightHand)
    rightShoulder.add(rightElbow)
    deity.add(rightShoulder)

    this.anubisRightShoulder = rightShoulder
    this.anubisRightElbow = rightElbow
    this.anubisRightHand = rightHand
    this.anubisRightThumb = thumb
    this.anubisRightFingers = snapFingers
    this.anubisSnapRing = snapRing
    this.anubisSnapEchoRing = snapEchoRing

    // Subtle ground divine seal & restrained shoulder halo (never obscuring face or chest).
    const auraMaterial = new THREE.MeshBasicMaterial({
      color: '#e5ba5c',
      transparent: true,
      opacity: 0.1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const groundSeal = new THREE.Mesh(new THREE.RingGeometry(2.3, 2.55, 48), auraMaterial)
    groundSeal.rotation.x = -Math.PI / 2
    groundSeal.position.y = 0.04
    const innerSeal = new THREE.Mesh(new THREE.RingGeometry(1.65, 1.78, 48), auraMaterial)
    innerSeal.rotation.x = -Math.PI / 2
    innerSeal.position.y = 0.045
    deity.add(groundSeal, innerSeal)
    this.anubisAuraMaterial = auraMaterial

    this.anubis = deity
    this.scene.add(deity)

    // Hero Key Spotlight aimed directly down onto Anubis's jackal face, gold collar, and snapping hand.
    const keySpot = new THREE.SpotLight('#ffdf94', 0, 28, 0.62, 0.6, 1.15)
    keySpot.position.set(2.2, 10.8, 2.4)
    keySpot.target.position.set(0, 6.2, -5.05)
    keySpot.castShadow = false
    this.anubisKeyLight = keySpot
    this.scene.add(keySpot, keySpot.target)

    // Dramatic cool-turquoise rim light behind Anubis separating his 10m silhouette from the north wall.
    const rimLight = new THREE.PointLight('#74d0f2', 0, 20, 1.4)
    rimLight.position.set(0, 8.3, -8.35)
    this.anubisRimLight = rimLight
    this.scene.add(rimLight)

    // Warm golden chest/face fill light in front of Anubis.
    const fillLight = new THREE.PointLight('#efc05b', 0, 24, 1.3)
    fillLight.position.set(0, 6.0, -1.6)
    this.anubisLight = fillLight
    this.scene.add(fillLight)

    // Snap flash point light positioned near his snapping hand.
    const snapLight = new THREE.PointLight('#fff0b5', 0, 18, 1.5)
    snapLight.position.set(1.2, 6.8, -3.1)
    this.anubisSnapLight = snapLight
    this.scene.add(snapLight)

    // Rising sandstone & golden chamber dust motes sweeping across the hall during tremor.
    const count = 260
    const positions = new Float32Array(count * 3)
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (Math.random() - 0.5) * 24
      positions[i * 3 + 1] = 0.2 + Math.random() * 9.8
      positions[i * 3 + 2] = -7.5 + Math.random() * 16.5
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    this.finaleParticles = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        color: '#efd185',
        size: 0.068,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    )
    this.scene.add(this.finaleParticles)

    // Light sandstone chips begin falling from the archive roof as the snap shockwave hits.
    const debrisCount = 72
    const debrisPositions = new Float32Array(debrisCount * 3)
    const debrisVelocities: THREE.Vector3[] = []
    for (let i = 0; i < debrisCount; i += 1) {
      debrisPositions[i * 3] = (Math.random() - 0.5) * 43
      debrisPositions[i * 3 + 1] = 10.4 + Math.random() * 2.0
      debrisPositions[i * 3 + 2] = (Math.random() - 0.5) * 26
      debrisVelocities.push(new THREE.Vector3((Math.random() - 0.5) * 0.75, -(2.2 + Math.random() * 3.0), (Math.random() - 0.5) * 0.75))
    }
    const debrisGeometry = new THREE.BufferGeometry()
    debrisGeometry.setAttribute('position', new THREE.BufferAttribute(debrisPositions, 3))
    this.finaleDebris = new THREE.Points(debrisGeometry, new THREE.PointsMaterial({
      color: '#d9bd91',
      size: 0.12,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }))
    this.finaleDebrisVelocities = debrisVelocities
    this.scene.add(this.finaleDebris)
  }

  private emitPlayerSnapImpact(): void {
    if (this.playerSnapRing) return
    const material = new THREE.MeshBasicMaterial({
      color: '#ffe8a5',
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.48, 56), material)
    ring.rotation.x = -Math.PI / 2
    ring.position.copy(this.player.position)
    ring.position.y += 0.055
    ring.scale.setScalar(0.45)
    this.playerSnapRing = ring
    this.playerSnapRingMaterial = material
    this.scene.add(ring)
  }

  private emitFirstPersonVanishParticles(): void {
    if (this.playerVanishParticles) return
    const count = 520
    const positions = new Float32Array(count * 3)
    const velocities: THREE.Vector3[] = []
    const origin = this.player.position.clone()
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2
      const height = Math.random()
      const bodyRadius = 0.12 + Math.sin(height * Math.PI) * 0.27
      const radial = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle))
      const tangent = new THREE.Vector3(-radial.z, 0, radial.x)
      positions[i * 3] = origin.x + radial.x * bodyRadius
      positions[i * 3 + 1] = origin.y + 0.08 + height * 1.72
      positions[i * 3 + 2] = origin.z + radial.z * bodyRadius
      const outward = 0.28 + Math.random() * 0.72
      const swirl = 0.35 + Math.random() * 0.75
      velocities.push(new THREE.Vector3(
        radial.x * outward + tangent.x * swirl,
        0.75 + Math.random() * 2.35,
        radial.z * outward + tangent.z * swirl - 0.18,
      ))
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    this.playerVanishParticles = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        color: '#f7d882',
        size: 0.095,
        transparent: true,
        opacity: 0.98,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    )
    this.playerVanishVelocities = velocities
    this.scene.add(this.playerVanishParticles)
  }

  private emitAnubisDisappearDust(): void {
    if (!this.finaleParticles) return
    const pos = this.finaleParticles.geometry.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i += 1) {
      const angle = Math.random() * Math.PI * 2
      const r = Math.random() * 1.9
      pos.setXYZ(
        i,
        Math.cos(angle) * r,
        0.5 + Math.random() * 8.8,
        -5.05 + Math.sin(angle) * r,
      )
    }
    pos.needsUpdate = true
  }

  private sampleAnubisSpeechAmplitude(speechSeconds: number): number {
    if (speechSeconds < 0 || speechSeconds > 5.55) return 0
    const env = this.anubisSpeechEnvelope
    if (env && env.length > 0) {
      const idx = Math.min(env.length - 1, Math.floor(speechSeconds * 30))
      return env[idx]
    }
    // Natural fallback Arabic phrase cadence over 5.6s when audio hasn't decoded yet.
    const pulse = Math.max(0, Math.sin(speechSeconds * 11.4)) * 0.65 + Math.max(0, Math.sin(speechSeconds * 6.1 + 0.8)) * 0.35
    const phraseEnvelope = speechSeconds < 0.25 ? speechSeconds / 0.25 : speechSeconds > 4.9 ? Math.max(0, (5.55 - speechSeconds) / 0.65) : 1
    return THREE.MathUtils.clamp(pulse * phraseEnvelope, 0, 1)
  }

  private updateAnubisFinale(dt: number): void {
    if (this.finalePhase === 'idle' || this.finalePhase === 'complete') return
    this.finaleElapsed += dt
    const t = this.finaleElapsed

    // Phase timeline (14.35s total, keeping full 5.6s intact for /audio/anubis-final-line.wav):
    // 0.00 - 1.20: surge      (mechanism flares, hall trembles, player moves to natural forward 1st-person vantage)
    // 1.20 - 2.25: manifest   (Anubis manifests at ~10.2m height behind mechanism in natural 1st-person view)
    // 2.25 - 7.85: anubis     (full 5.6s Arabic line + stone-hall echo + jaw motion + natural 1st-person look + tremor)
    // 7.85 - 9.35: raise      (switches cleanly to 3rd-person view as Anubis raises right arm toward explorer)
    // 9.35 - 9.80: snap       (finger snap + shockwave ring + flash + echoed snap SFX)
    // 9.80 - 11.75: vanish    (explorer disintegrates into rising golden dust in 3rd-person view)
    // 11.75 - 12.95: anubisFade (Anubis dissolves into golden motes & shadow)
    // 12.95 - 14.35: fade     (screen fades cleanly to pure black -> complete -> Game Over menu)

    const vantagePos = new THREE.Vector3(3.45, 0, 3.85)
    const forwardYaw = Math.PI + 0.364

    if (t >= 1.2 && this.finalePhase === 'surge') {
      this.finalePhase = 'manifest'
      if (this.anubis) {
        this.anubis.visible = true
        this.anubis.position.y = -0.35
      }
    }
    if (t >= 1.2 && !this.finaleDialogueReleased) {
      this.finaleDialogueReleased = true
      this.setCameraMode('first')
      this.playerVisual.visible = false
      this.controller.clearScriptedCamera()
      this.controller.setPose(vantagePos, forwardYaw, 0.42)
      this.controller.setLookOnlyMode({
        minYaw: forwardYaw - 0.62,
        maxYaw: forwardYaw + 0.62,
        minPitch: -0.08,
        maxPitch: 0.72,
      })
    }
    if (t >= 2.25 && !this.finaleSpeechTriggered) {
      this.finaleSpeechTriggered = true
      this.finalePhase = 'anubis'
      this.finaleHooks?.onSubtitle?.('«ما كان ينبغي لك أن تكون هنا.»')
      this.finaleSpeech?.()
    }
    if (t >= 7.85 && this.finalePhase === 'anubis') {
      this.finalePhase = 'raise'
    }
    if (t >= 8.1 && !this.finaleThirdPersonSwitched) {
      this.finaleThirdPersonSwitched = true
      this.controller.setLookOnlyMode(null)
      this.controller.setCameraTremor(0, 0, 0, 0)
      this.controller.setPose(vantagePos, forwardYaw, 0.34)
      this.setCameraMode('third')
      this.playerVisual.visible = true
      ;(this.playerShadow.material as THREE.MeshBasicMaterial).opacity = 0.28
    }
    if (t >= 8.15 && !this.finaleSubtitleCleared) {
      this.finaleSubtitleCleared = true
      this.finaleHooks?.onSubtitle?.(null)
    }
    if (t >= 9.35 && !this.finaleSnapTriggered) {
      this.finaleSnapTriggered = true
      this.finalePhase = 'snap'
      this.finaleHooks?.onSnap?.()
      this.emitPlayerSnapImpact()
      if (this.anubisRightHand && this.anubisSnapLight) {
        this.anubisRightHand.getWorldPosition(this.anubisSnapLight.position)
      }
    }
    if (t >= 9.8 && this.finalePhase === 'snap') {
      this.finalePhase = 'vanish'
      this.emitFirstPersonVanishParticles()
    }
    if (t >= 11.75 && !this.finaleAnubisFadeBurst) {
      this.finaleAnubisFadeBurst = true
      this.finalePhase = 'anubisFade'
      this.emitAnubisDisappearDust()
    }
    if (t >= 12.95 && this.finalePhase === 'anubisFade') {
      if (this.anubis) this.anubis.visible = false
      this.finalePhase = 'fade'
    }
    if (t >= 14.35 && this.finalePhase === 'fade') {
      this.finalePhase = 'complete'
      this.playerVisual.visible = false
      this.finaleHooks?.onFadeChange?.(1)
      this.finaleComplete?.()
      return
    }

    const collapseIntensity = getArchiveCollapseIntensity(t)
    const structureShake = collapseIntensity
    this.archiveStructure.position.set(
      Math.sin(t * 33.5) * 0.052 * structureShake,
      Math.sin(t * 46.0) * 0.034 * structureShake,
      Math.cos(t * 29.2) * 0.045 * structureShake,
    )
    this.archiveStructure.rotation.set(
      Math.sin(t * 21.7) * 0.0019 * structureShake,
      Math.cos(t * 17.4) * 0.0012 * structureShake,
      Math.sin(t * 25.3) * 0.0027 * structureShake,
    )

    // Smooth atmospheric dimming so Anubis dominates the hall visually.
    const dimTarget = t < 1.2 ? THREE.MathUtils.clamp(t / 1.2, 0, 1) * 0.78 : t < 11.75 ? 0.86 : 1.0
    this.sceneDim = THREE.MathUtils.lerp(this.sceneDim, dimTarget, 1 - Math.exp(-3.5 * dt))
    this.hemiLight.intensity = THREE.MathUtils.lerp(1.35, 0.28, this.sceneDim)
    this.sun.intensity = THREE.MathUtils.lerp(3.4, 0.42, this.sceneDim)
    this.bounceLight.intensity = THREE.MathUtils.lerp(1.05, 0.22, this.sceneDim)
    this.torchDimFactor = THREE.MathUtils.lerp(1.0, 0.28, this.sceneDim)
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.set('#201912').lerp(new THREE.Color('#090706'), this.sceneDim)
    }
    this.hallFog.color.set('#30241a').lerp(new THREE.Color('#0b0807'), this.sceneDim)

    // Physical chamber tremor on central mechanism & camera.
    const tremorStrength = t < 2.25
      ? 0.018 * THREE.MathUtils.smoothstep(t, 0.15, 1.4)
      : t < 8.1
        ? 0.009 + 0.005 * Math.sin(t * 2.2)
        : t < 9.35
          ? 0.014
          : t < 10.2
            ? Math.exp(-(t - 9.35) * 4.5) * 0.055
            : 0.004 * Math.max(0, 1 - (t - 10.2) / 2.2)

    if (this.centralMechanism) {
      this.centralMechanism.position.set(
        Math.sin(t * 34) * tremorStrength * 0.7,
        Math.cos(t * 41) * tremorStrength * 0.3,
        3.35 + Math.cos(t * 29) * tremorStrength * 0.6,
      )
    }

    // Mechanism core surge (dims quietly after Anubis asserts dominance).
    const surge = THREE.MathUtils.clamp(t / 1.2, 0, 1)
    if (this.mechanismCore) {
      this.mechanismCore.rotation.y += dt * (t < 3.0 ? 2.5 + surge * 7.5 : 1.8)
    }
    if (this.mechanismLight) {
      this.mechanismLight.intensity = t < 2.2 ? 1.2 + surge * 2.4 + Math.sin(t * 9) * 0.45 : THREE.MathUtils.lerp(2.2, 0.65, THREE.MathUtils.clamp((t - 2.2) / 1.5, 0, 1))
    }

    // Camera choreography:
    // - 0.00..1.20s: smooth glide to natural forward 1st-person standing point.
    // - 1.20..8.10s: zero scripted camera hijack — natural forward 1st-person view with subtle tremor & mouse look!
    // - 8.10..14.35s: smooth 3rd-person framing of explorer + Anubis behind mechanism so snap disintegration is clearly visible.
    if (t < 1.2) {
      this.playerVisual.visible = false
      const p = THREE.MathUtils.smoothstep(t, 0, 1.2)
      const camPos = new THREE.Vector3().lerpVectors(
        this.finaleCameraOrigin,
        new THREE.Vector3(vantagePos.x, 1.58, vantagePos.z),
        p,
      )
      const camTarget = new THREE.Vector3(
        0,
        THREE.MathUtils.lerp(4.45, 6.2, p),
        THREE.MathUtils.lerp(1.5, -5.05, p),
      )
      const introShake = collapseIntensity * 0.018
      this.controller.setCameraTremor(
        Math.sin(t * 21) * introShake,
        Math.cos(t * 26) * introShake * 0.65,
        0,
        Math.sin(t * 16) * introShake * 0.16,
      )
      this.controller.setScriptedCamera(camPos, camTarget, {
        fov: 54,
        roll: Math.sin(t * 21) * 0.004 * p,
        lerpSpeed: 5.2,
      })
    } else if (t < 8.1) {
      this.playerVisual.visible = false
      const cameraShake = 0.008 + collapseIntensity * 0.042
      this.controller.setCameraTremor(
        Math.sin(t * 22.3) * cameraShake,
        Math.cos(t * 27.1) * cameraShake * 0.7,
        Math.sin(t * 18.4) * cameraShake * 0.42,
        Math.sin(t * 16.4) * cameraShake * 0.16,
      )
    } else {
      // Third-person framing right before snap through fade-out.
      const cameraShake = 0.018 + collapseIntensity * 0.082
      this.controller.setCameraTremor(
        Math.sin(t * 35.4) * cameraShake,
        Math.cos(t * 43.2) * cameraShake * 0.72,
        Math.sin(t * 28.6) * cameraShake * 0.54,
        Math.sin(t * 17.3) * cameraShake * 0.19,
      )
      const thirdCamPos = new THREE.Vector3(4.95, 2.15, 6.55)
      const thirdCamTarget = new THREE.Vector3(1.05, 2.88, -2.1)
      let camFov = 56
      if (t >= 9.35 && t < 9.9) {
        const sp = (t - 9.35) / 0.55
        camFov = 56 + Math.sin(sp * Math.PI) * 3.8
      } else if (t >= 11.75) {
        camFov = THREE.MathUtils.lerp(56, 61, THREE.MathUtils.clamp((t - 11.75) / 2.2, 0, 1))
      }
      this.controller.setScriptedCamera(thirdCamPos, thirdCamTarget, {
        fov: camFov,
        roll: t < 10.1 ? Math.sin(t * 46) * tremorStrength * 0.28 : 0,
        lerpSpeed: 6.5,
      })

      // Explorer disintegration into golden dust starting at snap (t = 9.35..10.85s).
      if (t < 9.8) {
        this.playerVisual.visible = true
        this.playerVisual.scale.setScalar(1)
        this.restorePlayerVisualOpacity()
      } else if (t < 10.95) {
        const dp = THREE.MathUtils.clamp((t - 9.8) / 1.15, 0, 1)
        const alpha = Math.pow(Math.max(0, 1 - dp), 1.22)
        this.playerVisual.visible = alpha > 0.02
        this.playerVisual.scale.set(1 + dp * 0.16, 1 + dp * 0.34, 1 + dp * 0.16)
        this.setPlayerVisualDissolve(alpha)
        ;(this.playerShadow.material as THREE.MeshBasicMaterial).opacity = 0.28 * alpha
      } else {
        this.playerVisual.visible = false
        ;(this.playerShadow.material as THREE.MeshBasicMaterial).opacity = 0
      }
    }

    // Animate monumental Anubis presence, eye contact, jaw speech, arm raise, and finger snap.
    if (this.anubis) {
      const manifestP = THREE.MathUtils.smoothstep(t, 1.2, 2.25)
      const fadeOutP = t >= 11.75 ? THREE.MathUtils.clamp((t - 11.75) / 1.15, 0, 1) : 0
      this.anubis.position.y = THREE.MathUtils.lerp(-0.38, 0, manifestP) + (this.anubis.visible ? Math.sin(t * 1.45) * 0.04 : 0)

      const lightFade = manifestP * (1 - fadeOutP)
      if (this.anubisKeyLight) this.anubisKeyLight.intensity = 90 * lightFade
      if (this.anubisRimLight) this.anubisRimLight.intensity = 26 * lightFade
      if (this.anubisLight) this.anubisLight.intensity = (11.2 + Math.sin(t * 3.8) * 0.7) * lightFade
      if (this.anubisAuraMaterial) this.anubisAuraMaterial.opacity = 0.14 * lightFade

      // Direct eye contact: turn head pivot subtly toward the player's standing position.
      if (this.anubisHeadPivot) {
        const dx = this.player.position.x - this.anubis.position.x
        const dz = this.player.position.z - this.anubis.position.z
        const dy = (this.player.position.y + 1.58) - (this.anubis.position.y + 7.64)
        const desiredYaw = THREE.MathUtils.clamp(Math.atan2(dx, dz), -0.45, 0.45)
        const desiredPitch = THREE.MathUtils.clamp(-Math.atan2(dy, Math.hypot(dx, dz)) * 0.78, -0.25, 0.48)
        const k = 1 - Math.exp(-6.5 * dt)
        this.anubisHeadPivot.rotation.y = THREE.MathUtils.lerp(this.anubisHeadPivot.rotation.y, desiredYaw, k)
        this.anubisHeadPivot.rotation.x = THREE.MathUtils.lerp(this.anubisHeadPivot.rotation.x, desiredPitch, k)
      }

      // Synchronized jaw motion while delivering «ما كان ينبغي لك أن تكون هنا.»
      if (this.anubisJawPivot) {
        const speechSec = t - 2.25
        const amp = this.finalePhase === 'anubis' ? this.sampleAnubisSpeechAmplitude(speechSec) : 0
        const targetJaw = amp * 0.34
        this.anubisJawPivot.rotation.x = THREE.MathUtils.lerp(this.anubisJawPivot.rotation.x, targetJaw, 1 - Math.exp(-22 * dt))
      }

      // Articulated right arm raise -> crisp finger snap -> gentle lower.
      if (this.anubisRightShoulder && this.anubisRightElbow && this.anubisRightHand) {
        const raiseP = THREE.MathUtils.smoothstep(t, 7.85, 9.25)
        const lowerP = t >= 10.6 ? THREE.MathUtils.smoothstep(t, 10.6, 12.2) : 0
        const armP = raiseP * (1 - lowerP * 0.65)
        this.anubisRightShoulder.rotation.x = THREE.MathUtils.lerp(-0.08, -1.62, armP)
        this.anubisRightShoulder.rotation.y = THREE.MathUtils.lerp(0, -0.22, armP)
        this.anubisRightShoulder.rotation.z = THREE.MathUtils.lerp(0.06, -0.18, armP)
        this.anubisRightElbow.rotation.x = THREE.MathUtils.lerp(-0.18, -0.58, armP)
        this.anubisRightHand.rotation.z = THREE.MathUtils.lerp(0, 0.42, armP)

        if (this.anubisRightThumb && this.anubisRightFingers) {
          if (t >= 9.35 && t < 9.9) {
            const sp = (t - 9.35) / 0.55
            this.anubisRightFingers.rotation.x = -0.55 * Math.sin(Math.min(1, sp * 2.2) * Math.PI)
            this.anubisRightThumb.rotation.z = 0.72
          } else {
            this.anubisRightFingers.rotation.x = 0
            this.anubisRightThumb.rotation.z = 0.45
          }
        }
      }

      // Expanding golden snap shockwave ring & flash light.
      if (this.anubisSnapRing && this.anubisSnapLight) {
        if (t >= 9.35 && t <= 10.55) {
          const sp = THREE.MathUtils.clamp((t - 9.35) / 0.82, 0, 1)
          this.anubisSnapRing.scale.setScalar(1 + sp * 11)
          ;(this.anubisSnapRing.material as THREE.MeshBasicMaterial).opacity = (1 - sp) * 0.98
          if (this.anubisSnapEchoRing) {
            const echo = THREE.MathUtils.clamp((t - 9.47) / 0.92, 0, 1)
            this.anubisSnapEchoRing.scale.setScalar(1 + echo * 8.5)
            ;(this.anubisSnapEchoRing.material as THREE.MeshBasicMaterial).opacity = (1 - echo) * 0.68
          }
          this.anubisSnapLight.intensity = Math.max(0, 1 - sp * 1.35) * 24
        } else {
          ;(this.anubisSnapRing.material as THREE.MeshBasicMaterial).opacity = 0
          if (this.anubisSnapEchoRing) (this.anubisSnapEchoRing.material as THREE.MeshBasicMaterial).opacity = 0
          this.anubisSnapLight.intensity = 0
        }
      }
    }

    // Rising hall dust motes across the room during tremor + dissolution dust.
    if (this.finaleParticles) {
      const material = this.finaleParticles.material as THREE.PointsMaterial
      const positions = this.finaleParticles.geometry.getAttribute('position') as THREE.BufferAttribute
      for (let i = 0; i < positions.count; i += 1) {
        let ny = positions.getY(i) + dt * (t < 11.75 ? 0.55 + (i % 5) * 0.14 : 1.15)
        if (ny > 10.2) ny = 0.25
        positions.setY(i, ny)
      }
      positions.needsUpdate = true
      if (t >= 11.75) {
        const dp = THREE.MathUtils.clamp((t - 11.75) / 1.2, 0, 1)
        material.opacity = (1 - dp) * 0.88
      } else {
        material.opacity = THREE.MathUtils.smoothstep(t, 0.4, 2.0) * 0.48
        this.finaleParticles.rotation.y += dt * 0.12
      }
    }

    // Roof fragments drop and bounce through the hall once the snap shockwave begins.
    if (this.finaleDebris && this.finaleDebrisVelocities) {
      const positions = this.finaleDebris.geometry.getAttribute('position') as THREE.BufferAttribute
      const active = THREE.MathUtils.smoothstep(t, 8.9, 9.55)
      const debrisMat = this.finaleDebris.material as THREE.PointsMaterial
      debrisMat.opacity = 0.62 * active * (1 - THREE.MathUtils.smoothstep(t, 13.1, 14.35) * 0.78)
      for (let i = 0; i < this.finaleDebrisVelocities.length; i += 1) {
        const velocity = this.finaleDebrisVelocities[i]
        positions.setXYZ(
          i,
          positions.getX(i) + velocity.x * dt,
          positions.getY(i) + velocity.y * dt,
          positions.getZ(i) + velocity.z * dt,
        )
        if (positions.getY(i) < -0.18) {
          positions.setXYZ(i, (Math.random() - 0.5) * 43, 10.4 + Math.random() * 2.0, (Math.random() - 0.5) * 26)
        }
      }
      positions.needsUpdate = true
    }

    if (this.playerSnapRing && this.playerSnapRingMaterial) {
      const ringProgress = THREE.MathUtils.clamp((t - 9.35) / 0.78, 0, 1)
      this.playerSnapRing.scale.setScalar(0.45 + ringProgress * 8.5)
      this.playerSnapRingMaterial.opacity = (1 - ringProgress) * 0.86
    }

    // Third-person explorer disintegration particles swirling upward from player's body.
    if (this.playerVanishParticles && this.playerVanishVelocities) {
      const positions = this.playerVanishParticles.geometry.getAttribute('position') as THREE.BufferAttribute
      for (let i = 0; i < this.playerVanishVelocities.length; i += 1) {
        positions.setXYZ(
          i,
          positions.getX(i) + this.playerVanishVelocities[i].x * dt,
          positions.getY(i) + this.playerVanishVelocities[i].y * dt,
          positions.getZ(i) + this.playerVanishVelocities[i].z * dt,
        )
        this.playerVanishVelocities[i].y += dt * 0.42
      }
      positions.needsUpdate = true
      const vp = THREE.MathUtils.clamp((t - 9.8) / 1.9, 0, 1)
      ;(this.playerVanishParticles.material as THREE.PointsMaterial).opacity = Math.max(0, 0.95 * (1 - vp * 0.78))
    }

    // Screen fades gently during vanish (up to ~0.28 vignette dim) and fully to pure black 12.95s -> 14.25s.
    const vanishFade = t >= 10.35 ? THREE.MathUtils.smoothstep(t, 10.35, 11.75) * 0.26 : 0
    const blackFade = t >= 12.75 ? THREE.MathUtils.smoothstep(t, 12.75, 14.25) : 0
    this.finaleHooks?.onFadeChange?.(Math.min(1, Math.max(vanishFade, blackFade)))
  }

  private registerEvidence(): void {
    for (const record of EVIDENCE) {
      this.interactableById.set(record.id, record)
      const marker = new THREE.Group()
      marker.name = `Evidence marker: ${record.title}`
      marker.position.copy(record.position)
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.045, 8, 20), this.gold)
      ring.rotation.x = Math.PI / 2
      const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), this.lapis)
      diamond.position.y = 0.32
      marker.add(ring, diamond)
      marker.visible = !this.collected.has(record.id)
      this.evidenceMarkers.set(record.id, marker)
      this.scene.add(marker)
    }
  }

  private async loadExplorer(): Promise<void> {
    const url = Object.entries(modelModules).find(([key]) => key.endsWith('/archive-explorer.glb'))?.[1]
    if (!url) {
      this.options.onCharacterStatus?.('مستكشف إجرائي بديل · النموذج ثلاثي الأبعاد مؤجل')
      return
    }
    await new Promise<void>(resolve => {
      this.gltfLoader.load(url, gltf => {
        const model = gltf.scene
        // Normalize the expected GLB +Z forward axis to the fallback explorer's -Z axis.
        model.rotation.y = EXPLORER_LOCAL_FORWARD_OFFSET
        const bounds = new THREE.Box3().setFromObject(model)
        const size = bounds.getSize(new THREE.Vector3())
        const scale = 1.75 / Math.max(size.y, 0.001)
        model.scale.setScalar(scale)
        model.position.y = -bounds.min.y * scale
        model.traverse(object => {
          const mesh = object as THREE.Mesh
          if (mesh.isMesh) {
            mesh.castShadow = true
            mesh.receiveShadow = true
          }
        })
        this.playerVisual.clear()
        this.playerVisual.add(model)
        if (gltf.animations.length) {
          this.explorerMixer = new THREE.AnimationMixer(model)
          const find = (pattern: RegExp) => gltf.animations.find(clip => pattern.test(clip.name))
          const idle = find(/idle|stand/i) ?? gltf.animations[0]
          const walk = find(/walk/i) ?? idle
          const run = find(/run/i) ?? walk
          const jump = find(/jump/i) ?? idle
          this.explorerActions = {
            idle: this.explorerMixer.clipAction(idle),
            walk: this.explorerMixer.clipAction(walk),
            run: this.explorerMixer.clipAction(run),
            jump: this.explorerMixer.clipAction(jump),
          }
          this.explorerActions.idle?.play()
        }
        this.options.onCharacterStatus?.('تم تحميل نموذج المستكشف')
        resolve()
      }, undefined, () => {
        this.options.onCharacterStatus?.('مستكشف إجرائي بديل · النموذج غير متوفر')
        resolve()
      })
    })
  }

  private buildFallbackExplorer(): void {
    // Realistic modern field explorer (~1.75m tall, ~0.48m shoulder width, authored facing -Z)
    const shirt = new THREE.MeshStandardMaterial({ color: '#d7c3a3', roughness: 0.85, metalness: 0.02 })
    const vest = new THREE.MeshStandardMaterial({ color: '#8f6b47', roughness: 0.86, metalness: 0.02 })
    const trousers = new THREE.MeshStandardMaterial({ color: '#4d4136', roughness: 0.88, metalness: 0.02 })
    const bootMat = new THREE.MeshStandardMaterial({ color: '#3a2a1e', roughness: 0.72, metalness: 0.08 })
    const skin = new THREE.MeshStandardMaterial({ color: '#c48962', roughness: 0.68, metalness: 0.02 })
    const hairMat = new THREE.MeshStandardMaterial({ color: '#271e19', roughness: 0.78, metalness: 0.05 })
    const scarfMat = new THREE.MeshStandardMaterial({ color: '#355169', roughness: 0.84, metalness: 0.02 })
    const packMat = new THREE.MeshStandardMaterial({ color: '#6b533b', roughness: 0.85, metalness: 0.04 })

    // Pelvis, belt & buckle
    const pelvis = this.rounded(0.31, 0.14, 0.19, 0.03, trousers)
    pelvis.position.set(0, 0.89, 0)
    const belt = this.rounded(0.325, 0.048, 0.20, 0.015, bootMat)
    belt.position.set(0, 0.945, 0)
    const buckle = this.box(0.05, 0.04, 0.02, 0, 0.945, -0.102, this.gold, false, true)
    this.playerVisual.add(pelvis, belt, buckle)

    // Articulated upper-body pivot at waist (y = 0.94) overlapping the belt so forward lean never opens a gap
    const torsoPivot = new THREE.Group()
    torsoPivot.name = 'explorer torso pivot'
    torsoPivot.position.set(0, 0.94, 0)

    // Upper shirt torso + tailored khaki field vest with front pocket reliefs
    const torso = this.rounded(0.33, 0.50, 0.19, 0.04, shirt)
    torso.position.set(0, 0.24, 0)
    const fieldVest = this.rounded(0.35, 0.44, 0.205, 0.035, vest)
    fieldVest.position.set(0, 0.225, 0)
    const pocketL = this.rounded(0.085, 0.10, 0.02, 0.008, packMat)
    pocketL.position.set(-0.085, 0.30, -0.102)
    const pocketR = pocketL.clone()
    pocketR.position.x = 0.085
    torsoPivot.add(torso, fieldVest, pocketL, pocketR)

    // Slim modern canvas backpack (+Z rear, compact depth to avoid corridor clipping)
    const backpack = this.rounded(0.24, 0.34, 0.11, 0.03, packMat)
    backpack.position.set(0, 0.26, 0.15)
    const packFlap = this.rounded(0.245, 0.09, 0.12, 0.02, bootMat)
    packFlap.position.set(0, 0.39, 0.155)
    torsoPivot.add(backpack, packFlap)

    // Articulated thigh -> knee -> calf/boot legs grounded cleanly at y = 0
    const makeLegPivot = (side: -1 | 1) => {
      const hip = new THREE.Group()
      hip.name = side < 0 ? 'explorer left leg' : 'explorer right leg'
      hip.position.set(side * 0.088, 0.86, 0)
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.275, 4, 10), trousers)
      thigh.position.set(0, -0.19, 0)
      thigh.castShadow = true
      const cargoPocket = this.rounded(0.03, 0.11, 0.09, 0.01, vest)
      cargoPocket.position.set(side * 0.062, -0.22, 0)

      const knee = new THREE.Group()
      knee.name = side < 0 ? 'explorer left knee' : 'explorer right knee'
      knee.position.set(0, -0.39, 0)
      const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.066, 12, 10), trousers)
      kneeCap.castShadow = true
      const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.060, 0.30, 4, 10), trousers)
      calf.position.set(0, -0.198, 0)
      calf.castShadow = true
      const boot = this.rounded(0.11, 0.105, 0.22, 0.025, bootMat)
      boot.position.set(0, -0.417, -0.035)
      boot.castShadow = true
      knee.add(kneeCap, calf, boot)
      hip.add(thigh, cargoPocket, knee)
      this.playerVisual.add(hip)
      return { hip, knee }
    }

    // Articulated shoulder -> elbow -> forearm/hand arms inside torsoPivot
    const makeArmPivot = (side: -1 | 1) => {
      const shoulder = new THREE.Group()
      shoulder.name = side < 0 ? 'explorer left arm' : 'explorer right arm'
      shoulder.position.set(side * 0.205, 0.43, 0)
      const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), shirt)
      shoulderCap.position.set(0, -0.008, 0)
      const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.049, 0.165, 4, 8), shirt)
      sleeve.position.set(0, -0.108, 0)
      sleeve.rotation.z = side * -0.05

      const elbow = new THREE.Group()
      elbow.name = side < 0 ? 'explorer left elbow' : 'explorer right elbow'
      elbow.position.set(side * 0.012, -0.24, 0)
      const elbowCap = new THREE.Mesh(new THREE.SphereGeometry(0.043, 8, 8), skin)
      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.041, 0.18, 4, 8), skin)
      forearm.position.set(0, -0.095, -0.006)
      forearm.rotation.z = side * -0.04
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.043, 10, 8), skin)
      hand.scale.set(0.85, 1.12, 0.72)
      hand.position.set(side * 0.006, -0.24, -0.015)
      elbow.add(elbowCap, forearm, hand)
      shoulder.add(shoulderCap, sleeve, elbow)
      torsoPivot.add(shoulder)
      return { shoulder, elbow, hand }
    }

    const leftLegRig = makeLegPivot(-1)
    const rightLegRig = makeLegPivot(1)
    const leftArmRig = makeArmPivot(-1)
    const rightArmRig = makeArmPivot(1)

    // Neck, scarf collar, head with facial features & sculpted hair
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.064, 0.10, 10), skin)
    neck.position.set(0, 0.52, 0)
    const scarfCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.115, 0.075, 14), scarfMat)
    scarfCollar.position.set(0, 0.49, 0)
    torsoPivot.add(neck, scarfCollar)

    const headGroup = new THREE.Group()
    headGroup.name = 'explorer head pivot'
    headGroup.position.set(0, 0.67, 0)
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.112, 16, 12), skin)
    head.scale.set(0.88, 1.12, 0.96)
    head.castShadow = true
    const nose = this.rounded(0.022, 0.036, 0.028, 0.008, skin)
    nose.position.set(0, -0.005, -0.105)
    for (const ex of [-0.034, 0.034]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 8), hairMat)
      eye.position.set(ex, 0.014, -0.098)
      const brow = this.box(0.028, 0.008, 0.012, ex, 0.032, -0.101, hairMat, false, false)
      headGroup.add(eye, brow)
    }
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.116, 16, 12), hairMat)
    hair.scale.set(0.92, 1.05, 1.01)
    hair.position.set(0, 0.028, 0.012)
    headGroup.add(head, nose, hair)
    torsoPivot.add(headGroup)
    this.playerVisual.add(torsoPivot)

    this.fallbackLimbs = {
      torsoPivot,
      headPivot: headGroup,
      leftLeg: leftLegRig.hip,
      rightLeg: rightLegRig.hip,
      leftKnee: leftLegRig.knee,
      rightKnee: rightLegRig.knee,
      leftArm: leftArmRig.shoulder,
      rightArm: rightArmRig.shoulder,
      leftElbow: leftArmRig.elbow,
      rightElbow: rightArmRig.elbow,
      leftHand: leftArmRig.hand,
      rightHand: rightArmRig.hand,
    }
    this.playerVisual.userData.riderHands = {
      leftHand: leftArmRig.hand,
      rightHand: rightArmRig.hand,
    }
    this.playerVisual.userData.fallbackLimbs = this.fallbackLimbs
  }

  private buildRoom(): THREE.Group {
    const room = new THREE.Group()
    room.name = 'Monumental sandstone archive chamber'
    room.add(this.box(48, 0.6, 30, 0, -0.35, 0, this.sandstoneDark, true, true))
    // North perimeter wall carved cleanly around all three gateway doorways.
    // The explicit gateway colliders remain authoritative for locked access; these
    // gaps only prevent the render wall from hiding the dormant portal surfaces.
    const northWallY = 3.175
    const northWallHeight = 6.35
    const northWallSegments: Array<readonly [number, number]> = [
      [-24, -17.15],
      [-13.45, -1.85],
      [1.85, 13.45],
      [17.15, 24],
    ]
    for (const [start, end] of northWallSegments) {
      const width = end - start
      room.add(this.box(width, northWallHeight, 0.9, (start + end) * 0.5, northWallY, -14.7, this.sandstone, true, true))
    }
    for (const x of [-15.3, 0, LAND_GATEWAY_CENTER_X]) {
      room.add(this.box(3.7, 6.15, 0.9, x, 9.425, -14.7, this.sandstone, true, true))
    }
    room.add(this.box(0.9, 13, 30, -23.5, 6, 0, this.sandstone, true, true))
    room.add(this.box(0.9, 13, 30, 23.5, 6, 0, this.sandstone, true, true))
    room.add(this.box(7.0, 0.55, 1.2, -20.5, 0.5, -14.15, this.sandstoneLight, true, true))
    room.add(this.box(11.9, 0.55, 1.2, -7.65, 0.5, -14.15, this.sandstoneLight, true, true))
    room.add(this.box(11.9, 0.55, 1.2, 7.65, 0.5, -14.15, this.sandstoneLight, true, true))
    room.add(this.box(7.0, 0.55, 1.2, 20.5, 0.5, -14.15, this.sandstoneLight, true, true))
    room.add(this.box(0.6, 0.55, 30, -23.05, 0.5, 0, this.sandstoneLight, true, true))
    room.add(this.box(0.6, 0.55, 30, 23.05, 0.5, 0, this.sandstoneLight, true, true))
    room.add(this.box(48, 0.7, 1.35, 0, 11.6, -14.05, this.sandstoneLight, true, true))
    room.add(this.box(1.35, 0.7, 30, -22.85, 11.6, 0, this.sandstoneLight, true, true))
    room.add(this.box(1.35, 0.7, 30, 22.85, 11.6, 0, this.sandstoneLight, true, true))
    const paving = new THREE.Group()
    paving.name = 'Floor paving strips'
    const addStrip = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const strip = new THREE.Mesh(this.unitBoxGeo, this.sandstone)
      strip.scale.set(w, h, d)
      strip.position.set(x, y, z)
      strip.castShadow = false
      strip.receiveShadow = false
      paving.add(strip)
    }
    const pavingLineWidth = 0.035
    const horizontalLineZs = [-12, -8, -4, 0, 4, 8, 12]
    for (let x = -20; x <= 20; x += 4) {
      const verticalRuns: Array<readonly [number, number]> = x === -12
        ? [[-13.5, -7.7], [-6.42, 0.85], [2.24, 13.5]]
        : [[-13.5, 13.5]]
      for (const [runStart, runEnd] of verticalRuns) {
        // At x = -12, the z = -8 horizontal course intentionally has a gap.
        const crossings = horizontalLineZs.filter(z => !(x === -12 && z === -8))
        const segments = splitPavingStripAtCrossings(runStart, runEnd, crossings, pavingLineWidth)
        for (const segment of segments) {
          const length = segment.end - segment.start
          if (length <= 0.001) continue
          addStrip(pavingLineWidth, 0.018, length, x, -0.047, (segment.start + segment.end) * 0.5)
        }
      }
    }
    for (let z = -12; z <= 12; z += 4) {
      if (z === -8) {
        addStrip(10, 0.018, pavingLineWidth, -17.5, -0.047, -8)
        addStrip(34.54, 0.018, pavingLineWidth, 5.23, -0.047, -8)
      } else {
        addStrip(45, 0.018, pavingLineWidth, 0, -0.047, z)
      }
    }
    room.add(paving)
    return mergeStaticGroup(room, obj => obj.name === 'Floor paving strips')
  }

  private buildSouthWall(): void {
    const south = new THREE.Group()
    south.name = 'South temple wall'

    // Main south perimeter wings and upper spandrel enclosing the hall behind the entrance portal.
    south.add(this.box(16.1, 13, 0.9, -15.95, 6, 14.7, this.sandstone, true, true))
    south.add(this.box(16.1, 13, 0.9, 15.95, 6, 14.7, this.sandstone, true, true))
    south.add(this.box(16.0, 3.22, 0.9, 0, 10.89, 14.7, this.sandstone, true, true))

    // Matching base skirting along both wings and continuous upper wall cornice at y = 11.6.
    south.add(this.box(16.0, 0.55, 1.2, -16.0, 0.5, 14.15, this.sandstoneLight, true, true))
    south.add(this.box(16.0, 0.55, 1.2, 16.0, 0.5, 14.15, this.sandstoneLight, true, true))
    south.add(this.box(48, 0.7, 1.35, 0, 11.6, 14.05, this.sandstoneLight, true, true))

    // Sandstone pilasters aligned with the four south colonnade rows plus engaged cornice caps.
    for (const x of [-19.4, -12.7, 12.7, 19.4]) {
      south.add(this.box(1.15, 0.45, 0.42, x, 0.98, 14.08, this.sandstoneLight, true, true))
      south.add(this.box(0.88, 9.6, 0.34, x, 5.95, 14.1, this.sandstoneLight, true, true))
      south.add(this.box(1.25, 0.52, 0.48, x, 10.95, 14.06, this.sandstoneLight, true, true))
    }

    // Subtle ashlar masonry courses across both south wings and the upper spandrel.
    for (const cx of [-16.0, 16.0]) {
      this.addAshlarWallCourses(south, cx, 14.23, 15.2, [1.9, 3.7, 5.5, 7.3, 9.1])
    }
    this.addAshlarWallCourses(south, 0, 14.23, 15.2, [10.35])

    // Recessed sandstone threshold alcove directly behind the entrance pillars so no void is visible.
    south.add(this.box(16.8, 0.6, 1.2, 0, -0.35, 15.6, this.sandstoneDark, false, true))
    south.add(this.box(1.5, 9.6, 1.6, -7.15, 4.7, 15.0, this.sandstone, true, true))
    south.add(this.box(1.5, 9.6, 1.6, 7.15, 4.7, 15.0, this.sandstone, true, true))
    south.add(this.box(16.4, 9.8, 0.8, 0, 4.8, 15.65, this.sandstone, true, true))

    // Carved sandstone temple stele & masonry courses inside the entrance threshold wall.
    this.addAshlarWallCourses(south, 0, 15.22, 12.6, [1.6, 3.2, 4.8, 6.4, 8.0])
    const stele = new THREE.Group()
    stele.name = 'South entrance sandstone stele'
    stele.position.set(0, 0, 15.16)
    stele.add(this.rounded(5.4, 0.38, 0.55, 0.08, this.sandstoneDark).translateY(0.14))
    stele.add(this.box(4.8, 6.9, 0.24, 0, 3.65, 0, this.sandstoneDark, false, true))
    stele.add(this.box(3.8, 5.9, 0.16, 0, 3.55, -0.08, this.sandstoneLight, false, true))
    stele.add(this.box(2.1, 4.4, 0.14, 0, 3.2, -0.14, this.sandstone, false, true))
    stele.add(this.box(5.3, 0.56, 0.34, 0, 7.25, -0.06, this.sandstoneLight, false, true))
    stele.add(this.box(4.9, 0.12, 0.26, 0, 6.9, -0.14, this.gold, false, false))
    const steleSun = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 18), this.gold)
    steleSun.rotation.x = Math.PI / 2
    steleSun.position.set(0, 7.25, -0.24)
    stele.add(steleSun)
    for (const side of [-1, 1]) {
      stele.add(this.box(0.55, 5.2, 0.18, side * 1.48, 3.45, -0.14, this.sandstoneLight, false, true))
      for (let row = 0; row < 4; row += 1) {
        const glyph = this.makeGlyph(glyphs[(row + (side > 0 ? 3 : 0)) % glyphs.length])
        glyph.position.set(side * 1.48, 1.55 + row * 1.22, -0.24)
        glyph.rotation.y = Math.PI
        stele.add(glyph)
      }
    }
    south.add(stele)
    this.archiveStructure.add(mergeStaticGroup(south))

    // Solid colliders backing the south wing walls and entrance threshold wall.
    this.addCollider(-16.0, 14.15, 8.0, 0.6)
    this.addCollider(16.0, 14.15, 8.0, 0.6)
    this.addCollider(0, 15.05, 7.8, 0.55)
  }

  private addAshlarWallCourses(
    parent: THREE.Group,
    centerX: number,
    z: number,
    spanWidth: number,
    ys: readonly number[],
  ): void {
    const segCount = Math.max(3, Math.round(spanWidth / 2.6))
    const cellW = spanWidth / segCount
    const blockW = cellW - 0.14
    for (let row = 0; row < ys.length; row += 1) {
      const y = ys[row]
      const stagger = row % 2 === 0 ? 0 : cellW * 0.45
      for (let i = 0; i < segCount; i += 1) {
        const x = centerX - spanWidth * 0.5 + (i + 0.5) * cellW + (stagger - cellW * 0.2)
        if (Math.abs(x - centerX) + blockW * 0.5 > spanWidth * 0.51) continue
        const mat = (row + i) % 3 === 0 ? this.sandstoneLight : this.sandstone
        const depth = (row + i) % 2 === 0 ? 0.08 : 0.05
        parent.add(this.box(blockW, 1.32, depth, x, y, z, mat, false, true))
      }
    }
  }

  private buildRoof(): void {
    const roof = new THREE.Group()
    roof.name = 'Temple roof'

    // Main sandstone roof deck spanning the full hall and entrance alcove (castShadow=false preserves sunbeams).
    roof.add(this.box(48.6, 0.6, 32.0, 0, 12.45, 0.4, this.sandstone, false, true))

    // Substantial transverse stone ceiling beams spanning East-West between wall cornices.
    const beamZs = [-10.7, -6.8, -2.9, 1.0, 4.9, 10.6]
    for (const z of beamZs) {
      roof.add(this.box(46.2, 0.78, 0.96, 0, 11.76, z, this.sandstoneLight, false, true))
      roof.add(this.box(45.8, 0.16, 1.12, 0, 11.42, z, this.sandstoneDark, false, true))
    }

    // Longitudinal stone coffer beams tying the colonnade bays North-South at y = 11.84.
    for (const x of [-19.4, -12.7, -6.8, 6.8, 12.7, 19.4]) {
      roof.add(this.box(0.84, 0.62, 28.4, x, 11.84, 0, this.sandstone, false, true))
    }

    // Framed temple coffer moldings & subtle gold/lapis accents neatly inside each central nave bay.
    for (let i = 0; i < beamZs.length - 1; i += 1) {
      const z0 = beamZs[i] + 0.52
      const z1 = beamZs[i + 1] - 0.52
      const bayDepth = z1 - z0
      const bayCenter = (z0 + z1) * 0.5
      for (const x of [-6.25, 6.25]) {
        roof.add(this.box(0.18, 0.16, bayDepth, x, 12.06, bayCenter, this.sandstoneDark, false, true))
        roof.add(this.box(0.08, 0.08, Math.max(0.5, bayDepth - 0.35), x - Math.sign(x) * 0.06, 11.98, bayCenter, this.gold, false, false))
      }
      roof.add(this.box(12.3, 0.18, 0.24, 0, 12.06, bayCenter, this.sandstoneDark, false, true))
      roof.add(this.box(11.8, 0.08, 0.1, 0, 11.96, bayCenter, this.gold, false, false))
    }

    this.archiveStructure.add(mergeStaticGroup(roof))
  }

  private buildEntrance(): void {
    const entrance = new THREE.Group()
    entrance.name = 'Archive entrance'
    entrance.position.z = 13.45
    for (const x of [-7.1, 7.1]) {
      entrance.add(this.rounded(1.65, 8.8, 1.45, 0.12, this.sandstoneLight).translateX(x).translateY(4.2))
      entrance.add(this.box(1.9, 0.18, 1.7, x, 8.85, 0, this.gold, false, false))
      this.addCollider(x, 13.45, 0.825, 0.725)
    }
    entrance.add(this.box(16.2, 1.4, 1.6, 0, 8.45, 0, this.sandstone, true, true))
    entrance.add(this.box(17.6, 0.25, 1.9, 0, 9.2, 0, this.sandstoneLight, true, true))
    entrance.add(this.box(15.1, 0.12, 1.72, 0, 8.25, -0.04, this.gold, false, false))
    const sunDisk = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.16, 20), this.gold)
    sunDisk.rotation.x = Math.PI / 2
    sunDisk.position.set(0, 8.62, -0.88)
    entrance.add(sunDisk)
    this.archiveStructure.add(mergeStaticGroup(entrance))
  }

  private buildColumns(): void {
    const columnsGroup = new THREE.Group()
    columnsGroup.name = 'Columns & architraves'
    const xs = [-19.4, -12.7, 12.7, 19.4]
    const zs = [-10.7, -2.9, 4.9, 10.6]
    for (const x of xs) for (const z of zs) this.addColumn(columnsGroup, x, z, 1)
    for (const x of [-6.8, 6.8]) this.addColumn(columnsGroup, x, -10.7, 0.92)
    columnsGroup.add(this.box(44, 0.78, 0.88, 0, 10.8, -10.6, this.sandstoneLight, true, true))
    columnsGroup.add(this.box(44, 0.72, 0.78, 0, 10.0, 10.55, this.sandstoneLight, true, true))
    columnsGroup.add(this.box(0.82, 0.78, 22, -19.4, 10.8, 0, this.sandstoneLight, true, true))
    columnsGroup.add(this.box(0.82, 0.78, 22, 19.4, 10.8, 0, this.sandstoneLight, true, true))
    this.archiveStructure.add(mergeStaticGroup(columnsGroup))
  }

  private addColumn(parent: THREE.Group, x: number, z: number, scale: number): void {
    const group = new THREE.Group()
    group.position.set(x, 0, z)
    group.add(this.rounded(1.45 * scale, 0.35, 1.45 * scale, 0.08, this.sandstoneLight).translateY(0.2))
    group.add(this.rounded(1.1 * scale, 0.22, 1.1 * scale, 0.05, this.sandstone).translateY(0.52))
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.62 * scale, 0.7 * scale, 7.4 * scale, 16), this.sandstone)
    shaft.position.y = 4.35 * scale
    shaft.castShadow = true
    shaft.receiveShadow = true
    group.add(shaft)
    for (let i = 0; i < 12; i += 1) {
      const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.038 * scale, 0.055 * scale, 7.15 * scale, 5), this.sandstoneDark)
      const a = (i / 12) * Math.PI * 2
      rib.position.set(Math.cos(a) * 0.66 * scale, 4.35 * scale, Math.sin(a) * 0.66 * scale)
      group.add(rib)
    }
    group.add(this.rounded(1.25 * scale, 0.32, 1.25 * scale, 0.07, this.sandstoneLight).translateY(8.16 * scale))
    const capital = new THREE.Mesh(new THREE.CylinderGeometry(0.95 * scale, 1.38 * scale, 0.92 * scale, 16), this.sandstoneLight)
    capital.position.y = 8.72 * scale
    capital.castShadow = true
    group.add(capital)
    for (let i = 0; i < 8; i += 1) {
      const petal = new THREE.Mesh(new THREE.ConeGeometry(0.42 * scale, 0.9 * scale, 6), this.sandstone)
      const a = (i / 8) * Math.PI * 2
      petal.position.set(Math.cos(a) * 1.12 * scale, 9.02 * scale, Math.sin(a) * 1.12 * scale)
      petal.scale.y = 0.7
      petal.rotation.y = a
      group.add(petal)
    }
    group.add(this.rounded(2.55 * scale, 0.38, 2.55 * scale, 0.08, this.sandstoneLight).translateY(9.52 * scale))
    parent.add(group)
    this.addCollider(x, z, 0.725 * scale, 0.725 * scale)
  }

  private buildPedestal(): void {
    const group = new THREE.Group()
    group.name = 'Central evidence pedestal'
    group.position.set(0, 0, -1.2)
    group.add(this.rounded(6.4, 0.38, 5.6, 0.12, this.sandstoneDark).translateY(0.2))
    group.add(this.rounded(5.7, 0.42, 4.9, 0.1, this.sandstoneLight).translateY(0.58))
    group.add(this.rounded(5.0, 0.5, 4.25, 0.11, this.sandstone).translateY(1.02))
    group.add(this.box(4.2, 1.25, 3.5, 0, 1.78, 0, this.sandstone, true, true))
    group.add(this.box(4.48, 0.18, 3.78, 0, 2.47, 0, this.sandstoneLight, true, true))
    group.add(this.rounded(4.18, 0.22, 3.48, 0.08, this.basalt).translateY(2.65))
    for (const x of [-1.82, 1.82]) for (const z of [-1.48, 1.48]) group.add(this.rounded(0.28, 1.8, 0.28, 0.07, this.gold).translateX(x).translateY(1.58).translateZ(z))
    const wing = new THREE.Group()
    wing.position.set(0, 1.92, 1.75)
    wing.add(this.box(2.5, 0.16, 0.16, 0, 0, 0, this.gold, false, false))
    const wingSun = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 20), this.gold)
    wingSun.rotation.x = Math.PI / 2
    wingSun.position.set(0, 0.04, 0.06)
    wing.add(wingSun)
    const wingSunCore = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.16, 16), this.vesselGold)
    wingSunCore.rotation.x = Math.PI / 2
    wingSunCore.position.set(0, 0.04, 0.07)
    wing.add(wingSunCore)
    for (const side of [-1, 1]) for (let i = 0; i < 6; i += 1) {
      const feather = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.56 - i * 0.05, 3, 8), this.gold)
      feather.position.set(side * (0.3 + i * 0.21), 0.04 + i * 0.03, 0)
      feather.rotation.z = -side * (0.52 - i * 0.045)
      wing.add(feather)
    }
    group.add(wing)
    const capstone = this.rounded(2.2, 0.22, 2.0, 0.06, this.sandstoneLight).translateY(2.86)
    group.add(capstone)
    const tablet = this.rounded(1.26, 0.16, 0.86, 0.05, this.basalt)
    tablet.position.set(0, 3.05, -0.1)
    tablet.rotation.y = -0.08
    group.add(tablet)
    const split = this.box(0.05, 0.04, 0.78, 0, 3.13, -0.11, this.sandstoneDark, false, false)
    split.rotation.z = 0.14
    split.rotation.y = -0.08
    group.add(split)
    const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 16), this.gold)
    seal.rotation.x = Math.PI / 2
    seal.position.set(0.36, 3.17, -0.14)
    group.add(seal)
    this.scene.add(mergeStaticGroup(group))

    // Visible missing section cavity & restorable papyrus-gold inlay on the existing tablet (no duplicate display)
    const slotMesh = this.box(0.46, 0.05, 0.56, -0.28, 3.13, -1.32, this.cartoucheCavity, false, false)
    slotMesh.rotation.y = -0.08
    this.missingRecordSlot = slotMesh
    this.scene.add(slotMesh)

    const inlay = new THREE.Group()
    inlay.position.set(-0.28, 3.135, -1.32)
    inlay.rotation.y = -0.08
    inlay.add(this.box(0.45, 0.06, 0.54, 0, 0, 0, this.sandstoneLight, false, false))
    inlay.add(this.box(0.41, 0.072, 0.06, 0, 0.005, -0.2, this.gold, false, false))
    inlay.add(this.box(0.41, 0.072, 0.06, 0, 0.005, 0.0, this.gold, false, false))
    inlay.add(this.box(0.41, 0.072, 0.06, 0, 0.005, 0.2, this.gold, false, false))
    inlay.visible = false
    this.missingRecordInlay = inlay
    this.scene.add(inlay)

    const restoreLight = new THREE.PointLight('#ffd478', 0, 4.5, 2)
    restoreLight.position.set(-0.28, 3.55, -1.32)
    restoreLight.castShadow = false
    this.missingRecordLight = restoreLight
    this.scene.add(restoreLight)

    this.addCollider(0, -1.2, 3.08, 2.75)
  }

  private getGalleryMaterials(): ArchiveMaterials {
    return {
      sandstone: this.sandstone,
      sandstoneLight: this.sandstoneLight,
      sandstoneDark: this.sandstoneDark,
      basalt: this.basalt,
      bronze: this.bronze,
      lapis: this.lapis,
      gold: this.gold,
      vesselBronze: this.vesselBronze,
      vesselBronzeTrim: this.vesselBronzeTrim,
      vesselGold: this.vesselGold,
      vesselGoldBand: this.vesselGoldBand,
      vesselLapis: this.vesselLapis,
      vesselCavity: this.vesselCavity,
    }
  }

  private buildStatueCourt(): void {
    const mats = this.getGalleryMaterials()
    for (const placement of STATUE_PLACEMENTS) {
      const { group: plinth } = buildStatueDisplayPlinth(placement, mats)
      this.scene.add(mergeStaticGroup(plinth))
      this.addCollider(
        placement.x,
        placement.z,
        placement.plinthWidth * 0.5,
        placement.plinthDepth * 0.5,
        placement.yaw,
      )
    }

    const { group: narmerPlinth } = buildNarmerPalettePlinth(mats)
    this.scene.add(mergeStaticGroup(narmerPlinth))
    this.addCollider(
      NARMER_PALETTE_DISPLAY.x,
      NARMER_PALETTE_DISPLAY.z,
      NARMER_PALETTE_DISPLAY.plinthWidth * 0.5,
      NARMER_PALETTE_DISPLAY.plinthDepth * 0.5,
      NARMER_PALETTE_DISPLAY.yaw,
    )

    const galleryGroup = new THREE.Group()
    galleryGroup.name = 'Central Hall royal gallery'
    this.galleryGroup = galleryGroup
    this.scene.add(galleryGroup)

    this.addHoremhebFillLighting()
  }

  /**
   * Preloads gallery models while the welcome screen is visible, before the player enters.
   * The promise is shared so repeated calls never start duplicate downloads.
   */
  startGalleryModelLoading(
    onProgress?: (progress: GalleryLoadProgress) => void,
  ): Promise<LoadedGalleryReport> {
    if (this.galleryLoadPromise) return this.galleryLoadPromise

    const allModelPaths = [
      NARMER_PALETTE_DISPLAY.modelPath,
      ...STATUE_PLACEMENTS.map(placement => placement.modelPath),
    ]
    if (!this.galleryGroup) {
      const report: LoadedGalleryReport = { loadedIds: [], missingOrFailedPaths: allModelPaths }
      onProgress?.({
        completed: allModelPaths.length,
        total: allModelPaths.length,
        loadedIds: [],
        missingOrFailedPaths: [...allModelPaths],
      })
      this.galleryLoadReport = report
      return Promise.resolve(report)
    }

    const loadToken = ++this.statueLoadToken
    const maxTexSize = this.renderer.maxModelTextureSize ?? 1024
    const enableShadows = this.renderer.quality !== 'low'

    this.galleryLoadPromise = loadGalleryModels(
      this.galleryGroup,
      maxTexSize,
      enableShadows,
      () => loadToken !== this.statueLoadToken,
      () => this.renderer.invalidateShadows?.(),
      { onProgress },
    ).then((report) => {
      if (loadToken === this.statueLoadToken) this.galleryLoadReport = report
      return report
    }).catch((error) => {
      console.warn('Could not finish loading Archive gallery models:', error)
      const report: LoadedGalleryReport = {
        loadedIds: [],
        missingOrFailedPaths: [...allModelPaths],
      }
      if (loadToken === this.statueLoadToken) this.galleryLoadReport = report
      onProgress?.({
        completed: allModelPaths.length,
        total: allModelPaths.length,
        loadedIds: [],
        missingOrFailedPaths: [...allModelPaths],
      })
      return report
    })

    return this.galleryLoadPromise
  }

  private addHoremhebFillLighting(): void {
    const horemheb = STATUE_PLACEMENTS.find((s) => s.id === 'horemheb')
    if (!horemheb) return

    // Five tightly bounded, shadowless statue-specific SpotLights calibrated for the restored
    // Sketchfab GLTF `baseColorTexture`, providing soft neutral-museum illumination so Amun,
    // Horemheb, facial features, and throne reliefs remain clearly legible in muted dark
    // brown-grey stone without copper/orange cast or washed-out highlights.
    const frontalKey = new THREE.SpotLight('#e6ebe8', 30, 4.35, 0.36, 0.86, 2)
    frontalKey.name = 'Horemheb statue frontal key'
    frontalKey.position.set(horemheb.x - 2.35, 2.25, horemheb.z + 1.05)
    frontalKey.target.position.set(horemheb.x - 0.1, 2.08, horemheb.z)
    frontalKey.castShadow = false

    const amunFaceFill = new THREE.SpotLight('#dce4e6', 36, 3.15, 0.24, 0.78, 2)
    amunFaceFill.name = 'Horemheb statue Amun face fill'
    amunFaceFill.position.set(horemheb.x - 1.55, 2.24, horemheb.z - 0.2)
    amunFaceFill.target.position.set(horemheb.x + 0.14, 2.5, horemheb.z)
    amunFaceFill.castShadow = false

    const lowerFrontFill = new THREE.SpotLight('#dce4e6', 44, 2.35, 0.32, 0.82, 2)
    lowerFrontFill.name = 'Horemheb statue lower front fill'
    lowerFrontFill.position.set(horemheb.x - 1.65, 1.52, horemheb.z - 0.32)
    lowerFrontFill.target.position.set(horemheb.x - 0.48, 1.56, horemheb.z)
    lowerFrontFill.castShadow = false

    const southSideFill = new THREE.SpotLight('#e2e7e4', 42, 3.9, 0.34, 0.88, 2)
    southSideFill.name = 'Horemheb statue south flank fill'
    southSideFill.position.set(horemheb.x - 0.55, 1.55, horemheb.z + 2.2)
    southSideFill.target.position.set(horemheb.x - 0.1, 1.66, horemheb.z)
    southSideFill.castShadow = false

    const northReliefFill = new THREE.SpotLight('#e2e7e4', 42, 3.95, 0.34, 0.88, 2)
    northReliefFill.name = 'Horemheb statue north relief fill'
    northReliefFill.position.set(horemheb.x - 0.55, 1.58, horemheb.z - 2.35)
    northReliefFill.target.position.set(horemheb.x - 0.1, 1.66, horemheb.z)
    northReliefFill.castShadow = false

    this.scene.add(
      frontalKey,
      frontalKey.target,
      amunFaceFill,
      amunFaceFill.target,
      lowerFrontFill,
      lowerFrontFill.target,
      southSideFill,
      southSideFill.target,
      northReliefFill,
      northReliefFill.target,
    )
  }

  private buildReliefGallery(): void {
    const reliefs = new THREE.Group()
    reliefs.name = 'Hieroglyphic relief gallery'
    reliefs.add(this.makeReliefPanel(-7.65, 5.9, -14.18, 0, 6.1))
    reliefs.add(this.makeReliefPanel(7.65, 5.9, -14.18, 0, 6.1))
    reliefs.add(this.makeReliefPanel(-23.02, 6.3, -2.4, Math.PI / 2, 13.0))
    reliefs.add(this.makeReliefPanel(23.02, 6.3, -2.4, -Math.PI / 2, 13.0))
    this.scene.add(mergeStaticGroup(reliefs))
    this.buildMissingCartoucheDisplay()
  }

  private buildMissingCartoucheDisplay(): void {
    const yaw = -Math.PI * 0.4

    const plinth = new THREE.Group()
    plinth.name = 'Missing cartouche plinth'
    plinth.position.set(20.9, 0, -2.4)
    plinth.rotation.y = yaw
    plinth.add(this.rounded(0.92, 0.18, 0.66, 0.04, this.sandstoneDark).translateY(0.03))
    plinth.add(this.box(0.66, 0.96, 0.42, 0, 0.58, 0, this.sandstone, true, true))
    plinth.add(this.rounded(0.82, 0.16, 0.54, 0.04, this.sandstoneLight).translateY(1.12))
    this.scene.add(mergeStaticGroup(plinth))
    this.addCollider(20.9, -2.4, 0.46, 0.33, yaw)

    const display = new THREE.Group()
    display.name = 'Missing cartouche display'
    display.position.set(20.9, 1.2, -2.4)
    display.rotation.y = yaw

    // Basalt tray and bronze museum bracket seated flush on sandstone cap (y = 1.20).
    display.add(this.rounded(0.66, 0.06, 0.44, 0.02, this.basalt).translateY(0.025))

    const cradle = new THREE.Group()
    cradle.position.set(0, 0.055, 0)
    cradle.add(this.box(0.48, 0.018, 0.19, 0, 0.009, 0, this.vesselBronze, true, true))
    for (const bx of [-0.15, 0.15]) {
      cradle.add(this.box(0.034, 0.052, 0.028, bx, 0.034, 0.062, this.vesselBronzeTrim, true, true))
      const rearBrace = this.box(0.03, 0.16, 0.026, bx, 0.088, -0.062, this.vesselBronze, true, true)
      rearBrace.rotation.x = -0.15
      cradle.add(rearBrace)
    }

    // Upright weathered Egyptian stone stele fragment tilted slightly toward overhead light.
    const tabletTilt = new THREE.Group()
    tabletTilt.name = 'Missing cartouche tablet'
    tabletTilt.position.set(0, 0.018, 0.004)
    tabletTilt.rotation.x = -0.15

    const createTabletShape = () => {
      const s = new THREE.Shape()
      s.moveTo(-0.21, 0.0)
      s.lineTo(0.21, 0.0)
      s.lineTo(0.23, 0.38)
      s.quadraticCurveTo(0.23, 0.56, 0.145, 0.625)
      s.quadraticCurveTo(0.06, 0.665, -0.02, 0.648)
      // Weathered archaeological corner break along upper-left edge
      s.lineTo(-0.085, 0.605)
      s.lineTo(-0.125, 0.618)
      s.lineTo(-0.178, 0.555)
      s.lineTo(-0.168, 0.502)
      s.lineTo(-0.222, 0.455)
      s.lineTo(-0.228, 0.24)
      s.closePath()
      return s
    }

    // Solid rear/core limestone slab body
    const backSlabGeo = new THREE.ExtrudeGeometry(createTabletShape(), {
      depth: 0.062,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
      curveSegments: 12,
    })
    backSlabGeo.translate(0, 0, -0.048)
    const backSlab = new THREE.Mesh(backSlabGeo, this.cartoucheStone)
    backSlab.castShadow = true
    backSlab.receiveShadow = true
    tabletTilt.add(backSlab)

    // Front carved stone face with an elongated oval cartouche recess cut directly into it
    const cartoucheCx = 0.006
    const cartoucheRx = 0.096
    const cartoucheLowY = 0.235
    const cartoucheHighY = 0.448

    const frontFaceShape = createTabletShape()
    // Outer shape is CCW; hole winding is CW so ExtrudeGeometry bevels inward cleanly.
    const holePath = new THREE.Path()
    holePath.moveTo(cartoucheCx + cartoucheRx, cartoucheLowY)
    holePath.absarc(cartoucheCx, cartoucheLowY, cartoucheRx, 0, -Math.PI, true)
    holePath.lineTo(cartoucheCx - cartoucheRx, cartoucheHighY)
    holePath.absarc(cartoucheCx, cartoucheHighY, cartoucheRx, Math.PI, 0, true)
    holePath.closePath()
    frontFaceShape.holes.push(holePath)

    const frontFaceGeo = new THREE.ExtrudeGeometry(frontFaceShape, {
      depth: 0.026,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.004,
      bevelSegments: 2,
      curveSegments: 16,
    })
    frontFaceGeo.translate(0, 0, 0.015)
    const frontFace = new THREE.Mesh(frontFaceGeo, this.cartoucheStone)
    frontFace.castShadow = true
    frontFace.receiveShadow = true
    tabletTilt.add(frontFace)

    // Deep shaded stone cavity floor inside the carved oval cartouche
    const cavityShape = new THREE.Shape()
    cavityShape.moveTo(cartoucheCx + cartoucheRx + 0.003, cartoucheLowY)
    cavityShape.lineTo(cartoucheCx + cartoucheRx + 0.003, cartoucheHighY)
    cavityShape.absarc(cartoucheCx, cartoucheHighY, cartoucheRx + 0.003, 0, Math.PI, false)
    cavityShape.lineTo(cartoucheCx - cartoucheRx - 0.003, cartoucheLowY)
    cavityShape.absarc(cartoucheCx, cartoucheLowY, cartoucheRx + 0.003, Math.PI, Math.PI * 2, false)
    cavityShape.closePath()
    const cavityGeo = new THREE.ExtrudeGeometry(cavityShape, {
      depth: 0.009,
      bevelEnabled: false,
      curveSegments: 16,
    })
    cavityGeo.translate(0, 0, 0.018)
    const cavityBed = new THREE.Mesh(cavityGeo, this.cartoucheCavity)
    cavityBed.receiveShadow = true
    tabletTilt.add(cavityBed)

    // Matte chipped stone fracture facet along the broken upper-left corner
    const fractureShape = new THREE.Shape()
    fractureShape.moveTo(-0.02, 0.648)
    fractureShape.lineTo(-0.085, 0.605)
    fractureShape.lineTo(-0.125, 0.618)
    fractureShape.lineTo(-0.178, 0.555)
    fractureShape.lineTo(-0.168, 0.502)
    fractureShape.lineTo(-0.222, 0.455)
    fractureShape.lineTo(-0.204, 0.448)
    fractureShape.lineTo(-0.152, 0.494)
    fractureShape.lineTo(-0.161, 0.545)
    fractureShape.lineTo(-0.114, 0.602)
    fractureShape.lineTo(-0.075, 0.588)
    fractureShape.lineTo(-0.016, 0.63)
    fractureShape.closePath()
    const fractureGeo = new THREE.ExtrudeGeometry(fractureShape, {
      depth: 0.092,
      bevelEnabled: false,
      curveSegments: 4,
    })
    fractureGeo.translate(-0.003, 0, -0.048)
    const fracture = new THREE.Mesh(fractureGeo, this.cartoucheFracture)
    fracture.castShadow = true
    fracture.receiveShadow = true
    tabletTilt.add(fracture)

    // Raised carved oval rope-ring perimeter & bottom horizontal shen tie-bar
    const ropePts: THREE.Vector3[] = []
    const ropeZ = 0.043
    const arcSegs = 16
    for (let i = 0; i <= arcSegs; i += 1) {
      const a = (i / arcSegs) * Math.PI
      ropePts.push(new THREE.Vector3(cartoucheCx + Math.cos(a) * cartoucheRx, cartoucheHighY + Math.sin(a) * cartoucheRx, ropeZ))
    }
    for (let i = 0; i <= arcSegs; i += 1) {
      const a = Math.PI + (i / arcSegs) * Math.PI
      ropePts.push(new THREE.Vector3(cartoucheCx + Math.cos(a) * cartoucheRx, cartoucheLowY + Math.sin(a) * cartoucheRx, ropeZ))
    }
    const ropeCurve = new THREE.CatmullRomCurve3(ropePts, true)
    const ropeRing = new THREE.Mesh(new THREE.TubeGeometry(ropeCurve, 56, 0.013, 8, true), this.cartoucheRelief)
    ropeRing.castShadow = true
    ropeRing.receiveShadow = true
    tabletTilt.add(ropeRing)

    // Horizontal shen tie-bar & central rope binding knot at the base of the oval cartouche
    const shenBar = this.rounded(0.236, 0.026, 0.022, 0.007, this.cartoucheRelief)
    shenBar.position.set(cartoucheCx, 0.128, ropeZ)
    const shenKnot = this.rounded(0.04, 0.034, 0.028, 0.008, this.cartoucheRelief)
    shenKnot.position.set(cartoucheCx, 0.128, ropeZ + 0.002)
    tabletTilt.add(shenBar, shenKnot)

    // Incised stone register grooves & flanking inscription frame hints on the tablet face
    tabletTilt.add(this.box(0.3, 0.011, 0.008, 0.032, 0.585, 0.044, this.cartoucheCavity, false, true))
    tabletTilt.add(this.box(0.36, 0.011, 0.008, 0.004, 0.088, 0.044, this.cartoucheCavity, false, true))
    for (const sideX of [-0.155, 0.168]) {
      tabletTilt.add(this.box(0.011, 0.44, 0.008, sideX, 0.34, 0.044, this.cartoucheCavity, false, true))
    }

    // Carved 3D Egyptian hieroglyphic symbols inside the recessed oval cavity (sunk relief)
    const glyphZ = 0.033
    // 1. Top glyph: Solar Disc (Ra) with central boss
    const sunDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.014, 20), this.cartoucheRelief)
    sunDisc.rotation.x = Math.PI / 2
    sunDisc.position.set(cartoucheCx, 0.478, glyphZ)
    sunDisc.castShadow = true
    const sunBoss = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.017, 16), this.cartoucheRelief)
    sunBoss.rotation.x = Math.PI / 2
    sunBoss.position.set(cartoucheCx, 0.478, glyphZ + 0.002)
    tabletTilt.add(sunDisc, sunBoss)

    // 2. Upper-middle glyph: Carved Ankh (Symbol of Life)
    const ankhLoop = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.0065, 6, 16), this.cartoucheRelief)
    ankhLoop.scale.set(0.84, 1.18, 1.0)
    ankhLoop.position.set(cartoucheCx, 0.402, glyphZ + 0.001)
    ankhLoop.castShadow = true
    const ankhCross = this.box(0.068, 0.012, 0.014, cartoucheCx, 0.372, glyphZ, this.cartoucheRelief, true, true)
    const ankhStem = this.box(0.013, 0.044, 0.014, cartoucheCx, 0.352, glyphZ, this.cartoucheRelief, true, true)
    tabletTilt.add(ankhLoop, ankhCross, ankhStem)

    // 3. Lower-middle glyph: Carved Sacred Falcon silhouette
    const falconShape = new THREE.Shape()
    falconShape.moveTo(-0.036, 0.0)
    falconShape.lineTo(0.018, 0.0)
    falconShape.lineTo(0.038, 0.026)
    falconShape.lineTo(0.042, 0.064)
    falconShape.lineTo(0.026, 0.084)
    falconShape.lineTo(0.004, 0.078)
    falconShape.lineTo(0.012, 0.058)
    falconShape.lineTo(-0.016, 0.034)
    falconShape.lineTo(-0.042, 0.008)
    falconShape.closePath()
    const falconGeo = new THREE.ExtrudeGeometry(falconShape, { depth: 0.013, bevelEnabled: false })
    const falcon = new THREE.Mesh(falconGeo, this.cartoucheRelief)
    falcon.position.set(cartoucheCx - 0.004, 0.246, 0.027)
    falcon.castShadow = true
    tabletTilt.add(falcon)

    // 4. Bottom glyph: Carved Neb basket sitting in the lower oval curve
    const basketShape = new THREE.Shape()
    basketShape.moveTo(-0.054, 0.018)
    basketShape.lineTo(0.054, 0.018)
    basketShape.quadraticCurveTo(0.044, -0.018, 0.0, -0.02)
    basketShape.quadraticCurveTo(-0.044, -0.018, -0.054, 0.018)
    basketShape.closePath()
    const basketGeo = new THREE.ExtrudeGeometry(basketShape, { depth: 0.013, bevelEnabled: false, curveSegments: 10 })
    const basket = new THREE.Mesh(basketGeo, this.cartoucheRelief)
    basket.position.set(cartoucheCx, 0.194, 0.027)
    basket.castShadow = true
    tabletTilt.add(basket)

    cradle.add(tabletTilt)
    display.add(cradle)
    this.scene.add(mergeStaticGroup(display))
  }

  private makeReliefPanel(x: number, y: number, z: number, rotationY: number, width = 15.5): THREE.Group {
    const panel = new THREE.Group()
    panel.name = 'Deep-carved hieroglyphic relief'
    panel.position.set(x, y, z)
    panel.rotation.y = rotationY
    const innerWidth = width - 1.0
    const dividerWidth = width - 2.0
    const borderX = width / 2 - 1.05
    panel.add(this.rounded(width, 6.4, 0.28, 0.06, this.sandstoneDark))
    panel.add(this.rounded(innerWidth, 5.55, 0.16, 0.04, this.sandstoneLight).translateZ(0.14))
    for (const yy of [-2.15, -0.72, 0.72, 2.15]) panel.add(this.box(dividerWidth, 0.055, 0.08, 0, yy, 0.22, this.sandstoneDark, false, false))
    for (const xx of [-borderX, borderX]) panel.add(this.box(0.16, 5.75, 0.08, xx, 0, 0.22, this.sandstoneDark, false, false))
    const cols = Math.max(3, Math.floor((width - 2.3) / 1.3))
    const colSpacing = Math.min(1.28, (width - 2.6) / Math.max(1, cols - 1))
    for (let row = 0; row < 4; row += 1) for (let col = 0; col < cols; col += 1) {
      const glyph = this.makeGlyph(glyphs[(row * 3 + col) % glyphs.length])
      const colX = (col - (cols - 1) / 2) * colSpacing
      glyph.position.set(colX, -2.1 + row * 1.42, 0.22)
      panel.add(glyph)
    }
    const sunDisk = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.12, 18), this.gold)
    sunDisk.rotation.x = Math.PI / 2
    sunDisk.position.set(0, 2.83, 0.16)
    panel.add(sunDisk)
    for (const side of [-1, 1]) for (let i = 0; i < 6; i += 1) {
      const feather = this.box(0.65 - i * 0.08, 0.18, 0.1, side * (0.7 + i * 0.42), 2.82 - i * 0.1, 0.14, this.gold, false, false)
      feather.rotation.z = -side * (0.18 + i * 0.04)
      panel.add(feather)
    }
    return panel
  }

  private makeGlyph(kind: typeof glyphs[number]): THREE.Group {
    const g = new THREE.Group()
    const m = this.sandstoneDark
    if (kind === 'eye') {
      const eye = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.06, 6, 12), m)
      eye.scale.y = 0.65
      g.add(eye, this.box(0.45, 0.05, 0.06, 0, -0.2, 0, m, false, false))
    } else if (kind === 'reed') g.add(this.box(0.08, 0.52, 0.07, 0, 0, 0, m, false, false), this.box(0.28, 0.08, 0.07, 0, 0.1, 0, m, false, false))
    else if (kind === 'ankh') {
      const loop = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.05, 6, 12), m)
      loop.position.y = 0.18
      g.add(loop, this.box(0.08, 0.5, 0.06, 0, -0.05, 0, m, false, false), this.box(0.44, 0.08, 0.06, 0, 0.02, 0, m, false, false))
    } else if (kind === 'bird') {
      g.add(new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), m), this.box(0.1, 0.26, 0.07, 0, -0.18, 0, m, false, false))
      const wing = this.box(0.34, 0.14, 0.05, 0.18, 0.02, 0, m, false, false)
      wing.rotation.z = 0.5
      g.add(wing)
    } else if (kind === 'lotus') {
      for (const side of [-1, 0, 1]) {
        const petal = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.46, 5), m)
        petal.position.set(side * 0.17, 0.08 - Math.abs(side) * 0.03, 0)
        petal.rotation.z = -side * 0.42
        g.add(petal)
      }
      g.add(this.box(0.06, 0.24, 0.06, 0, -0.25, 0, m, false, false))
    } else {
      const sun = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 10), m)
      sun.rotation.x = Math.PI / 2
      g.add(sun)
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2
        const ray = this.box(0.04, 0.16, 0.04, Math.sin(a) * 0.22, Math.cos(a) * 0.22, 0, m, false, false)
        ray.rotation.z = -a
        g.add(ray)
      }
    }
    return g
  }

  private buildArtifacts(): void {
    const basaltTopY = 1.55
    for (const { x, z } of VESSEL_STAND_POSITIONS) {
      const stand = new THREE.Group()
      stand.name = `East gallery artifact stand ${x}`
      stand.position.set(x, 0, z)
      stand.add(this.rounded(2.8, 0.24, 2.8, 0.06, this.sandstoneDark).translateY(0.16))
      stand.add(this.rounded(2.25, 0.34, 2.25, 0.06, this.sandstoneLight).translateY(0.46))
      stand.add(this.box(1.4, 1.0, 0.9, 0, 1.05, 0, this.basalt, true, true))

      const bronzeAmphora = this.buildBronzeAmphoraVessel()
      bronzeAmphora.position.set(0, basaltTopY, 0)
      stand.add(bronzeAmphora)

      const goldJar = this.buildGoldUnguentJar()
      goldJar.position.set(-0.45, basaltTopY, -0.2)
      stand.add(goldJar)

      const lapisJar = this.buildLapisCanopicJar()
      lapisJar.position.set(0.5, basaltTopY, -0.2)
      stand.add(lapisJar)

      this.scene.add(
        mergeStaticGroup(
          stand,
          obj =>
            obj.name === 'Bronze amphora vessel' ||
            obj.name === 'Gold unguent jar' ||
            obj.name === 'Lapis stone vessel',
        ),
      )
      this.addCollider(x, z, 1.4, 1.4)
    }
    const table = new THREE.Group()
    table.name = 'East gallery display table'
    table.position.set(12.2, 0, 6.8)
    table.add(this.rounded(5.0, 0.32, 2.2, 0.07, this.sandstoneDark).translateY(0.2))
    table.add(this.rounded(4.4, 0.4, 1.7, 0.07, this.sandstoneLight).translateY(0.56))
    for (const x of [-1.5, 1.5]) {
      table.add(this.box(0.48, 1.5, 0.48, x, 1.36, 0, this.sandstone, true, true))
      const ewer = this.buildTableCeremonialEwer()
      ewer.position.set(x, 2.11, 0)
      table.add(ewer)
    }
    this.scene.add(mergeStaticGroup(table))
    this.addCollider(12.2, 6.8, 2.5, 1.1)
  }

  private buildTableCeremonialEwer(): THREE.Group {
    const ewer = new THREE.Group()
    ewer.name = 'Table ceremonial gold ewer'
    const profile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.16, 0.0),
      new THREE.Vector2(0.17, 0.028),
      new THREE.Vector2(0.12, 0.075),
      new THREE.Vector2(0.095, 0.13),
      new THREE.Vector2(0.18, 0.25),
      new THREE.Vector2(0.23, 0.42),
      new THREE.Vector2(0.215, 0.56),
      new THREE.Vector2(0.14, 0.68),
      new THREE.Vector2(0.092, 0.76),
      new THREE.Vector2(0.096, 0.92),
      new THREE.Vector2(0.145, 1.02),
      new THREE.Vector2(0.152, 1.06),
      new THREE.Vector2(0.128, 1.07),
      new THREE.Vector2(0.076, 1.04),
      new THREE.Vector2(0.068, 0.88),
      new THREE.Vector2(0.064, 0.72),
      new THREE.Vector2(0.0, 0.72),
    ]
    const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 28), this.vesselGold)
    body.castShadow = true
    body.receiveShadow = true
    ewer.add(body)
    const cavity = new THREE.Mesh(new THREE.CircleGeometry(0.064, 16), this.vesselCavity)
    cavity.rotation.x = -Math.PI / 2
    cavity.position.y = 0.725
    ewer.add(cavity)
    for (const [y, r, tube] of [
      [0.56, 0.216, 0.008],
      [0.76, 0.094, 0.009],
      [0.92, 0.098, 0.008],
    ] as Array<[number, number, number]>) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 6, 22), this.vesselGoldBand)
      band.rotation.x = Math.PI / 2
      band.position.y = y
      ewer.add(band)
    }
    return ewer
  }

  private buildFutureGateways(): void {
    const labels: Array<'الاقتصاد' | 'المملكة' | 'الأرض'> = ['الاقتصاد', 'المملكة', 'الأرض']
    const xs = [-15.3, 0, 15.3]
    for (let i = 0; i < labels.length; i += 1) {
      const label = labels[i]
      const gate = new THREE.Group()
      gate.name = `بوابة مستقبلية مختومة: ${label}`
      gate.position.set(xs[i], 0, -13.65)
      gate.add(this.rounded(2.2, 7.2, 1.1, 0.1, this.sandstoneLight).translateX(-2.8).translateY(3.25))
      gate.add(this.rounded(2.2, 7.2, 1.1, 0.1, this.sandstoneLight).translateX(2.8).translateY(3.25))
      gate.add(this.box(7.8, 1.35, 1.15, 0, 7.0, 0, this.sandstone, true, true))
      gate.add(this.box(5.7, 0.16, 0.24, 0, 6.24, 0.56, this.gold, false, false))
      if (label === 'الأرض') {
        const goldAccent = new THREE.MeshStandardMaterial({
          color: '#d9a44c',
          roughness: 0.36,
          metalness: 0.78,
          emissive: '#f5b842',
          emissiveIntensity: 0.05,
        })
        const turqAccent = new THREE.MeshStandardMaterial({
          color: '#1b8a8f',
          roughness: 0.28,
          metalness: 0.24,
          emissive: '#22e3dc',
          emissiveIntensity: 0.04,
        })
        this.landGateGoldAccent = goldAccent
        this.landGateTurquoiseAccent = turqAccent

        // Egyptian illuminated inlays around the LAND jambs, lintel winged sun disc, and threshold sill.
        gate.add(this.box(3.52, 0.06, 1.55, 0, -0.02, -0.78, this.sandstoneDark, false, true))
        gate.add(this.box(3.38, 0.025, 0.12, 0, 0.015, -0.35, turqAccent, false, false))
        for (const side of [-1, 1]) {
          gate.add(this.box(0.14, 5.6, 0.06, side * 2.18, 3.15, 0.57, goldAccent, false, false))
          gate.add(this.box(0.06, 5.4, 0.07, side * 2.18, 3.15, 0.59, turqAccent, false, false))
          for (let row = 0; row < 4; row += 1) {
            const glyph = this.makeGatewayAccentGlyph(glyphs[(row * 2 + (side > 0 ? 1 : 0)) % glyphs.length], goldAccent, turqAccent)
            glyph.position.set(side * 2.75, 1.45 + row * 1.32, 0.59)
            gate.add(glyph)
          }
        }
        // Winged solar disc frieze above the LAND lintel band.
        const sunRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.045, 8, 24), goldAccent)
        sunRing.position.set(0, 6.95, 0.6)
        const sunCore = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 20), turqAccent)
        sunCore.rotation.x = Math.PI / 2
        sunCore.position.set(0, 6.95, 0.61)
        gate.add(sunRing, sunCore)
        for (const side of [-1, 1]) {
          for (let w = 0; w < 3; w += 1) {
            const wing = this.box(0.68 - w * 0.12, 0.1, 0.06, side * (0.95 + w * 0.58), 7.05 - w * 0.14, 0.59, w === 1 ? turqAccent : goldAccent, false, false)
            wing.rotation.z = -side * (0.14 + w * 0.06)
            gate.add(wing)
          }
        }

        // Recessed stone passage frame + deep backdrop + animated luminous turquoise-gold portal surface.
        gate.add(this.box(0.18, 6.45, 1.15, -1.76, 3.18, -1.12, this.sandstoneDark, false, true))
        gate.add(this.box(0.18, 6.45, 1.15, 1.76, 3.18, -1.12, this.sandstoneDark, false, true))
        gate.add(this.box(3.7, 0.25, 1.15, 0, 6.42, -1.12, this.sandstoneDark, false, true))

        const portalGroup = new THREE.Group()
        portalGroup.name = 'LAND gateway portal'
        portalGroup.visible = true
        const backdrop = new THREE.Mesh(
          new THREE.PlaneGeometry(3.56, 6.45),
          new THREE.MeshBasicMaterial({ color: '#031319', side: THREE.DoubleSide }),
        )
        backdrop.position.set(0, 3.16, -1.56)
        portalGroup.add(backdrop)

        const portalMat = makeLandPortalShaderMaterial()
        this.landPortalMaterial = portalMat
        const portalSurface = new THREE.Mesh(new THREE.PlaneGeometry(3.38, 6.28, 12, 20), portalMat)
        portalSurface.name = 'LAND gateway portal surface'
        portalSurface.position.set(0, 3.12, -0.94)
        portalGroup.add(portalSurface)

        const motesMat = makeLandPortalMotesMaterial()
        this.landPortalMotesMaterial = motesMat
        const motes = new THREE.Points(makeLandPortalMotesGeometry(28), motesMat)
        motes.name = 'LAND gateway portal motes'
        motes.position.set(0, 3.12, -0.82)
        portalGroup.add(motes)

        const portalLight = new THREE.PointLight('#3ae3dc', 0.55, 12, 2)
        portalLight.position.set(0, 3.1, 0.7)
        portalLight.castShadow = false
        this.landPortalLight = portalLight
        portalGroup.add(portalLight)
        gate.add(portalGroup)
        this.landPortalGroup = portalGroup

        gate.add(this.makeGatewayTitlePlaque(label, '#1b8a8f', '#22e3dc'))

        const halfWidth = 3.125
        const leftDoor = this.buildGatewayDoorLeaf(label, 'left', halfWidth, goldAccent, turqAccent)
        this.landGatewayLeftDoor = leftDoor

        const rightDoor = this.buildGatewayDoorLeaf(label, 'right', halfWidth, goldAccent, turqAccent)
        this.landGatewayRightDoor = rightDoor

        const emblem = this.makeGatewayEmblem(label, goldAccent, turqAccent)
        emblem.position.set(halfWidth, 3.4, 0.15)
        emblem.scale.setScalar(0.68)
        leftDoor.add(emblem)
        gate.add(leftDoor, rightDoor)
        this.applyLandGatewayVisualProgress(this.landGatewayProgress)
      } else if (label === 'الاقتصاد') {
        const built = this.buildMatchingGateway(gate, label, ECONOMY_GATEWAY_PALETTE)
        this.economyGatewayLeftDoor = built.leftDoor
        this.economyGatewayRightDoor = built.rightDoor
        this.economyGatewayVisual = built.visual
        this.applyColouredGatewayVisualProgress(this.economyGatewayProgress, this.economyGatewayVisual)
      } else {
        const built = this.buildMatchingGateway(gate, label, KINGDOM_GATEWAY_PALETTE)
        this.kingdomGatewayLeftDoor = built.leftDoor
        this.kingdomGatewayRightDoor = built.rightDoor
        this.kingdomGatewayVisual = built.visual
        this.applyColouredGatewayVisualProgress(this.kingdomGatewayProgress, this.kingdomGatewayVisual)
      }
      this.scene.add(gate)
      this.addCollider(xs[i] - 2.8, -13.65, 1.1, 0.55)
      this.addCollider(xs[i] + 2.8, -13.65, 1.1, 0.55)
      const doorwayCollider = this.addCollider(xs[i], -13.65, 1.7, 0.55)
      doorwayCollider.active = true
      if (label === 'الأرض') this.landGatewayCollider = doorwayCollider
      else if (label === 'الاقتصاد') this.economyGatewayCollider = doorwayCollider
      else this.kingdomGatewayCollider = doorwayCollider
    }
  }

  private buildGatewayDoorLeaf(
    label: 'الأرض' | 'الاقتصاد' | 'المملكة',
    side: 'left' | 'right',
    halfWidth: number,
    goldAccent: THREE.Material,
    primaryAccent: THREE.Material,
  ): THREE.Group {
    const prefix = label === 'الأرض' ? 'LAND' : label
    const hinge = new THREE.Group()
    hinge.name = `${prefix} gateway ${side} door hinge`
    hinge.position.set(side === 'left' ? -halfWidth : halfWidth, 0, -0.58)

    const leaf = new THREE.Group()
    leaf.name = `${prefix} gateway ${side} door leaf`
    const dir = side === 'left' ? 1 : -1

    // Framed basalt-and-gold double door leaf with tall central portal viewport so locked portals remain visible.
    const behindJamb = this.box(1.58, 5.95, 0.22, dir * 0.79, 3.3, 0, this.basalt, true, true)
    const topRail = this.box(halfWidth - 1.5, 0.62, 0.22, dir * (1.5 + (halfWidth - 1.5) * 0.5), 5.96, 0, this.basalt, true, true)
    const bottomRail = this.box(halfWidth - 1.5, 0.48, 0.22, dir * (1.5 + (halfWidth - 1.5) * 0.5), 0.56, 0, this.basalt, true, true)
    const meetingStile = this.box(0.11, 4.86, 0.22, dir * (halfWidth - 0.055), 3.22, 0, this.basalt, true, true)
    const goldInnerTrim = this.box(0.04, 4.86, 0.24, dir * (halfWidth - 0.12), 3.22, 0, goldAccent, false, false)
    const topTrim = this.box(1.48, 0.055, 0.24, dir * 2.28, 5.63, 0, goldAccent, false, false)
    const bottomTrim = this.box(1.48, 0.055, 0.24, dir * 2.28, 0.82, 0, goldAccent, false, false)
    const upperTie = this.box(1.42, 0.045, 0.08, dir * 2.28, 4.5, 0, goldAccent, false, false)
    const lowerTie = this.box(1.42, 0.045, 0.08, dir * 2.28, 1.95, 0, goldAccent, false, false)
    const barrierTint = new THREE.MeshBasicMaterial({
      color: (primaryAccent as THREE.MeshStandardMaterial).color,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const barrierPane = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 4.8), barrierTint)
    barrierPane.position.set(dir * 2.28, 3.22, 0)
    leaf.add(behindJamb, topRail, bottomRail, meetingStile, goldInnerTrim, topTrim, bottomTrim, upperTie, lowerTie, barrierPane)
    hinge.add(leaf)
    return hinge
  }

  private makeGatewayTitlePlaque(
    label: 'الأرض' | 'الاقتصاد' | 'المملكة',
    accentHex: string,
    glowHex: string,
  ): THREE.Group {
    const group = new THREE.Group()
    group.name = `${label} gateway title plaque`
    group.position.set(0, 6.46, 0.64)
    const frame = this.box(3.15, 0.56, 0.08, 0, 0, 0, this.sandstoneDark, false, false)
    const border = this.box(3.04, 0.46, 0.09, 0, 0, 0.01, this.gold, false, false)
    group.add(frame, border)

    const english = label === 'الاقتصاد' ? 'ECONOMY' : label === 'المملكة' ? 'KINGDOM' : 'LAND'
    let tex: THREE.CanvasTexture | undefined
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas')
      canvas.width = 512
      canvas.height = 96
      const ctx = canvas.getContext('2d')
      if (ctx && typeof ctx.fillRect === 'function') {
        ctx.fillStyle = '#17120d'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.strokeStyle = glowHex
        ctx.lineWidth = 4
        ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16)
        ctx.fillStyle = accentHex
        ctx.fillRect(14, 14, 18, canvas.height - 28)
        ctx.fillRect(canvas.width - 32, 14, 18, canvas.height - 28)
        ctx.fillStyle = '#f8e6b4'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.font = 'bold 34px "Cairo", "Noto Sans Arabic", system-ui, sans-serif'
        if (typeof ctx.fillText === 'function') {
          ctx.fillText(`${label}  ·  ${english}`, canvas.width / 2, canvas.height / 2 + 2)
        }
        tex = new THREE.CanvasTexture(canvas)
        tex.colorSpace = THREE.SRGBColorSpace
      }
    }
    const faceMat = tex
      ? new THREE.MeshBasicMaterial({ map: tex })
      : new THREE.MeshBasicMaterial({ color: accentHex })
    const face = new THREE.Mesh(new THREE.PlaneGeometry(2.92, 0.38), faceMat)
    face.position.z = 0.06
    group.add(face)
    return group
  }

  private buildMatchingGateway(
    gate: THREE.Group,
    label: 'الاقتصاد' | 'المملكة',
    palette: GatewayPalette,
  ): { leftDoor: THREE.Group; rightDoor: THREE.Group; visual: GatewayVisualParts } {
    const goldAccent = new THREE.MeshStandardMaterial({
      color: '#d9a44c',
      roughness: 0.36,
      metalness: 0.78,
      emissive: '#f5b842',
      emissiveIntensity: 0.12,
    })
    const primaryAccent = new THREE.MeshStandardMaterial({
      color: palette.accent,
      roughness: 0.28,
      metalness: 0.24,
      emissive: palette.emissive,
      emissiveIntensity: 0.22,
    })
    const deepAccent = new THREE.MeshStandardMaterial({
      color: palette.portalBackdrop,
      roughness: 0.62,
      metalness: 0.22,
    })

    // Match the LAND sill, coloured inlay, jamb rails, and glyph plaques.
    gate.add(this.box(3.52, 0.06, 1.55, 0, -0.02, -0.78, this.sandstoneDark, false, true))
    gate.add(this.box(3.38, 0.025, 0.12, 0, 0.015, -0.35, primaryAccent, false, false))
    for (const side of [-1, 1]) {
      gate.add(this.box(0.14, 5.6, 0.06, side * 2.18, 3.15, 0.57, goldAccent, false, false))
      gate.add(this.box(0.06, 5.4, 0.07, side * 2.18, 3.15, 0.59, primaryAccent, false, false))
      for (let row = 0; row < 4; row += 1) {
        const glyph = this.makeGatewayAccentGlyph(glyphs[(row * 2 + (side > 0 ? 1 : 0)) % glyphs.length], goldAccent, primaryAccent)
        glyph.position.set(side * 2.75, 1.45 + row * 1.32, 0.59)
        gate.add(glyph)
      }
    }

    // Same winged solar-disc crown as LAND; the centre inlay carries this world's colour.
    const sunRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.045, 8, 24), goldAccent)
    sunRing.position.set(0, 6.95, 0.6)
    const sunCore = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 20), primaryAccent)
    sunCore.rotation.x = Math.PI / 2
    sunCore.position.set(0, 6.95, 0.61)
    gate.add(sunRing, sunCore)
    for (const side of [-1, 1]) {
      for (let w = 0; w < 3; w += 1) {
        const wing = this.box(0.68 - w * 0.12, 0.1, 0.06, side * (0.95 + w * 0.58), 7.05 - w * 0.14, 0.59, w === 1 ? primaryAccent : goldAccent, false, false)
        wing.rotation.z = -side * (0.14 + w * 0.06)
        gate.add(wing)
      }
    }

    gate.add(this.makeGatewayTitlePlaque(label, palette.accent, palette.emissive))

    // Same recessed passage frame and animated portal treatment as LAND.
    gate.add(this.box(0.18, 6.45, 1.15, -1.76, 3.18, -1.12, this.sandstoneDark, false, true))
    gate.add(this.box(0.18, 6.45, 1.15, 1.76, 3.18, -1.12, this.sandstoneDark, false, true))
    gate.add(this.box(3.7, 0.25, 1.15, 0, 6.42, -1.12, this.sandstoneDark, false, true))

    const portalGroup = new THREE.Group()
    portalGroup.name = label + ' gateway portal'
    portalGroup.visible = true
    const backdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(3.56, 6.45),
      new THREE.MeshBasicMaterial({ color: palette.portalBackdrop, side: THREE.DoubleSide }),
    )
    backdrop.position.set(0, 3.16, -1.56)
    portalGroup.add(backdrop)

    const portalMaterial = makeLandPortalShaderMaterial(palette.shader)
    const portalSurface = new THREE.Mesh(new THREE.PlaneGeometry(3.38, 6.28, 12, 20), portalMaterial)
    portalSurface.name = label + ' gateway portal surface'
    portalSurface.position.set(0, 3.12, -0.94)
    portalGroup.add(portalSurface)

    const motesMaterial = makeLandPortalMotesMaterial(palette.shader)
    const motes = new THREE.Points(makeLandPortalMotesGeometry(28), motesMaterial)
    motes.name = label + ' gateway portal motes'
    motes.position.set(0, 3.12, -0.82)
    portalGroup.add(motes)

    const portalLight = new THREE.PointLight(palette.portalLight, 0.55, 12, 2)
    portalLight.position.set(0, 3.1, 0.7)
    portalLight.castShadow = false
    portalGroup.add(portalLight)
    gate.add(portalGroup)

    const halfWidth = 3.125
    const leftDoor = this.buildGatewayDoorLeaf(label, 'left', halfWidth, goldAccent, primaryAccent)
    const rightDoor = this.buildGatewayDoorLeaf(label, 'right', halfWidth, goldAccent, primaryAccent)

    const emblem = this.makeGatewayEmblem(label, goldAccent, primaryAccent, deepAccent)
    emblem.position.set(halfWidth, 3.4, 0.15)
    emblem.scale.setScalar(0.68)
    leftDoor.add(emblem)
    gate.add(leftDoor, rightDoor)

    return {
      leftDoor,
      rightDoor,
      visual: { portalGroup, portalMaterial, motesMaterial, portalLight, goldAccent, primaryAccent },
    }
  }

  private makeGatewayAccentGlyph(
    kind: GlyphKind,
    goldMat: THREE.Material,
    accentMat: THREE.Material,
  ): THREE.Group {
    const g = new THREE.Group()
    g.add(this.box(0.58, 0.58, 0.04, 0, 0, -0.01, this.sandstoneDark, false, false))
    const glyph = this.makeGlyph(kind)
    glyph.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (mesh.isMesh) mesh.material = goldMat
    })
    glyph.scale.setScalar(0.85)
    glyph.position.z = 0.02
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 0), accentMat)
    gem.position.set(0, -0.34, 0.02)
    g.add(glyph, gem)
    return g
  }

  private makeGatewayEmblem(
    kind: 'الأرض' | 'الاقتصاد' | 'المملكة',
    goldAccent?: THREE.Material,
    turqAccent?: THREE.Material,
    backdropAccent?: THREE.Material,
  ): THREE.Group {
    const emblem = new THREE.Group()
    emblem.position.set(0, 3.4, -0.43)
    const ringMat = goldAccent ?? this.vesselGold
    const highlightMat = turqAccent ?? this.gold
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.055, 8, 24), ringMat)
    emblem.add(ring)
    const backDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.04, 24), backdropAccent ?? this.basalt)
    backDisc.rotation.x = Math.PI / 2
    backDisc.position.z = -0.02
    emblem.add(backDisc)

    if (kind === 'الأرض') {
      // Land: horizon mound + solar disc + lotus shoots
      emblem.add(this.box(0.84, 0.1, 0.07, 0, -0.22, 0.02, ringMat, false, false))
      const sun = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.08, 18), highlightMat)
      sun.rotation.x = Math.PI / 2
      sun.position.set(0, 0.08, 0.03)
      emblem.add(sun)
      for (const s of [-1, 0, 1]) {
        const stem = this.box(0.055, 0.36, 0.06, s * 0.22, -0.02, 0.02, ringMat, false, false)
        stem.rotation.z = -s * 0.28
        emblem.add(stem)
      }
    } else if (kind === 'الاقتصاد') {
      // Economy: balanced temple scales / grain measure
      emblem.add(this.box(0.07, 0.72, 0.07, 0, 0.0, 0.02, highlightMat, false, false))
      emblem.add(this.box(0.76, 0.065, 0.07, 0, 0.26, 0.02, highlightMat, false, false))
      for (const s of [-1, 1]) {
        emblem.add(this.box(0.035, 0.32, 0.05, s * 0.34, 0.08, 0.02, this.gold, false, false))
        emblem.add(this.box(0.24, 0.06, 0.08, s * 0.34, -0.09, 0.03, this.vesselGold, false, false))
      }
      emblem.add(this.box(0.32, 0.08, 0.08, 0, -0.36, 0.02, this.gold, false, false))
    } else {
      // Kingdom: royal cartouche + flanking protective feathers + solar crown
      const cartouche = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.04, 8, 20), this.vesselGold)
      cartouche.scale.set(0.75, 1.35, 1)
      cartouche.position.set(0, -0.02, 0.03)
      emblem.add(cartouche)
      emblem.add(this.box(0.38, 0.06, 0.07, 0, -0.38, 0.03, this.gold, false, false))
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 16), highlightMat)
      crown.rotation.x = Math.PI / 2
      crown.position.set(0, 0.38, 0.03)
      emblem.add(crown)
      for (const s of [-1, 1]) {
        const wing = this.box(0.26, 0.07, 0.06, s * 0.34, 0.1, 0.02, this.gold, false, false)
        wing.rotation.z = -s * 0.32
        emblem.add(wing)
      }
    }
    return emblem
  }

  private buildBronzeAmphoraVessel(): THREE.Group {
    const vessel = new THREE.Group()
    vessel.name = 'Bronze amphora vessel'

    // Outer-to-inner continuous hollow profile grounded cleanly at local y = 0.
    const profile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.162, 0.0),
      new THREE.Vector2(0.17, 0.022),
      new THREE.Vector2(0.155, 0.048),
      new THREE.Vector2(0.122, 0.082),
      new THREE.Vector2(0.104, 0.118),
      new THREE.Vector2(0.118, 0.16),
      new THREE.Vector2(0.172, 0.245),
      new THREE.Vector2(0.228, 0.365),
      new THREE.Vector2(0.262, 0.495),
      new THREE.Vector2(0.266, 0.585),
      new THREE.Vector2(0.248, 0.665),
      new THREE.Vector2(0.212, 0.725),
      new THREE.Vector2(0.145, 0.772),
      new THREE.Vector2(0.114, 0.805),
      new THREE.Vector2(0.102, 0.885),
      new THREE.Vector2(0.10, 0.985),
      new THREE.Vector2(0.108, 1.06),
      new THREE.Vector2(0.138, 1.12),
      new THREE.Vector2(0.162, 1.148),
      new THREE.Vector2(0.164, 1.17),
      new THREE.Vector2(0.15, 1.18),
      new THREE.Vector2(0.124, 1.18),
      new THREE.Vector2(0.108, 1.16),
      new THREE.Vector2(0.092, 1.095),
      new THREE.Vector2(0.085, 0.96),
      new THREE.Vector2(0.08, 0.82),
      new THREE.Vector2(0.0, 0.82),
    ]
    const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 32), this.vesselBronze)
    body.castShadow = true
    body.receiveShadow = true
    vessel.add(body)

    // Deep throat shadow disc so the inner neck opening reads clearly hollow.
    const cavityCap = new THREE.Mesh(new THREE.CircleGeometry(0.08, 20), this.vesselCavity)
    cavityCap.rotation.x = -Math.PI / 2
    cavityCap.position.y = 0.825
    vessel.add(cavityCap)

    // Decorative bronze collar bands at the foot, shoulder, and neck.
    for (const [y, r, tube] of [
      [0.082, 0.122, 0.009],
      [0.726, 0.21, 0.01],
      [0.806, 0.113, 0.011],
      [1.062, 0.11, 0.01],
    ] as Array<[number, number, number]>) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 6, 24), this.vesselBronzeTrim)
      band.rotation.x = Math.PI / 2
      band.position.y = y
      vessel.add(band)
    }

    // Twin arched loop handles sweeping from upper shoulder to neck collar without touching neighbor vessels.
    for (const side of [-1, 1] as const) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.195, 0.7, 0),
        new THREE.Vector3(side * 0.278, 0.78, 0),
        new THREE.Vector3(side * 0.302, 0.9, 0),
        new THREE.Vector3(side * 0.258, 1.02, 0),
        new THREE.Vector3(side * 0.172, 1.075, 0),
        new THREE.Vector3(side * 0.104, 1.06, 0),
      ])
      const handle = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.02, 8, false), this.vesselBronzeTrim)
      handle.castShadow = true
      vessel.add(handle)

      const lowerBoss = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.024, 12), this.vesselBronzeTrim)
      lowerBoss.position.set(side * 0.205, 0.708, 0)
      lowerBoss.rotation.z = side * -0.58
      vessel.add(lowerBoss)
    }

    return mergeStaticGroup(vessel)
  }

  private buildGoldUnguentJar(): THREE.Group {
    const vessel = new THREE.Group()
    vessel.name = 'Gold unguent jar'

    // Rounded pear-shaped Egyptian unguent jar with slender collared neck and wide beveled rim.
    const profile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.112, 0.0),
      new THREE.Vector2(0.118, 0.02),
      new THREE.Vector2(0.106, 0.042),
      new THREE.Vector2(0.145, 0.095),
      new THREE.Vector2(0.184, 0.18),
      new THREE.Vector2(0.194, 0.265),
      new THREE.Vector2(0.182, 0.35),
      new THREE.Vector2(0.152, 0.43),
      new THREE.Vector2(0.112, 0.5),
      new THREE.Vector2(0.082, 0.542),
      new THREE.Vector2(0.074, 0.585),
      new THREE.Vector2(0.076, 0.65),
      new THREE.Vector2(0.096, 0.7),
      new THREE.Vector2(0.136, 0.735),
      new THREE.Vector2(0.138, 0.766),
      new THREE.Vector2(0.128, 0.78),
      new THREE.Vector2(0.076, 0.78),
      new THREE.Vector2(0.066, 0.752),
      new THREE.Vector2(0.056, 0.665),
      new THREE.Vector2(0.052, 0.5),
      new THREE.Vector2(0.0, 0.5),
    ]
    const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 32), this.vesselGold)
    body.castShadow = true
    body.receiveShadow = true
    vessel.add(body)

    const cavityCap = new THREE.Mesh(new THREE.CircleGeometry(0.052, 18), this.vesselCavity)
    cavityCap.rotation.x = -Math.PI / 2
    cavityCap.position.y = 0.505
    vessel.add(cavityCap)

    // Raised decorative neck collar rings and subtle engraved gold bands around the upper belly.
    for (const [y, r, tube, mat] of [
      [0.37, 0.175, 0.0055, this.vesselGoldBand],
      [0.41, 0.16, 0.0055, this.vesselGoldBand],
      [0.546, 0.083, 0.0085, this.vesselGold],
      [0.59, 0.078, 0.0075, this.vesselGoldBand],
    ] as Array<[number, number, number, THREE.Material]>) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 6, 24), mat)
      band.rotation.x = Math.PI / 2
      band.position.y = y
      vessel.add(band)
    }

    return mergeStaticGroup(vessel)
  }

  private buildLapisCanopicJar(): THREE.Group {
    const vessel = new THREE.Group()
    vessel.name = 'Lapis stone vessel'

    // Rounded carved lapis stone jar body with recessed lip collar and hollow interior.
    const bodyProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.12, 0.0),
      new THREE.Vector2(0.126, 0.024),
      new THREE.Vector2(0.114, 0.046),
      new THREE.Vector2(0.15, 0.115),
      new THREE.Vector2(0.178, 0.21),
      new THREE.Vector2(0.184, 0.295),
      new THREE.Vector2(0.168, 0.378),
      new THREE.Vector2(0.136, 0.434),
      new THREE.Vector2(0.098, 0.456),
      new THREE.Vector2(0.104, 0.478),
      new THREE.Vector2(0.114, 0.492),
      new THREE.Vector2(0.088, 0.492),
      new THREE.Vector2(0.076, 0.458),
      new THREE.Vector2(0.072, 0.34),
      new THREE.Vector2(0.0, 0.34),
    ]
    const body = new THREE.Mesh(new THREE.LatheGeometry(bodyProfile, 32), this.vesselLapis)
    body.castShadow = true
    body.receiveShadow = true
    vessel.add(body)

    // Fitted domed stone lid with collar overhang and sculpted lotus-bud finial.
    const lidProfile = [
      new THREE.Vector2(0.084, 0.476),
      new THREE.Vector2(0.125, 0.476),
      new THREE.Vector2(0.128, 0.496),
      new THREE.Vector2(0.122, 0.526),
      new THREE.Vector2(0.102, 0.558),
      new THREE.Vector2(0.066, 0.585),
      new THREE.Vector2(0.028, 0.6),
      new THREE.Vector2(0.025, 0.614),
      new THREE.Vector2(0.039, 0.626),
      new THREE.Vector2(0.028, 0.64),
      new THREE.Vector2(0.046, 0.664),
      new THREE.Vector2(0.041, 0.688),
      new THREE.Vector2(0.02, 0.708),
      new THREE.Vector2(0.0, 0.72),
    ]
    const lid = new THREE.Mesh(new THREE.LatheGeometry(lidProfile, 32), this.vesselLapis)
    lid.castShadow = true
    lid.receiveShadow = true
    vessel.add(lid)

    // Subtle Egyptian-inspired carved lotus collar & gold-inlaid neck/finial rings.
    const collarInlay = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.006, 6, 24), this.vesselGoldBand)
    collarInlay.rotation.x = Math.PI / 2
    collarInlay.position.y = 0.436
    vessel.add(collarInlay)

    const finialCollar = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.005, 6, 18), this.vesselGoldBand)
    finialCollar.rotation.x = Math.PI / 2
    finialCollar.position.y = 0.612
    vessel.add(finialCollar)

    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * Math.PI * 2
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.017, 6, 5), this.vesselLapis)
      petal.scale.set(0.85, 1.55, 0.45)
      petal.position.set(Math.sin(a) * 0.156, 0.396, Math.cos(a) * 0.156)
      petal.rotation.y = a
      petal.rotation.x = 0.38
      vessel.add(petal)
    }

    return mergeStaticGroup(vessel)
  }

  private buildTorches(): void {
    // Shared stepped sandstone & bronze geometries across all four torches for Chromebook performance.
    const lowerBaseGeo = new RoundedBoxGeometry(0.96, 0.16, 0.96, 1, 0.03)
    const upperBaseGeo = new RoundedBoxGeometry(0.72, 0.14, 0.72, 1, 0.03)
    const cornerTabGeo = new THREE.BoxGeometry(0.15, 0.11, 0.15)
    const basePlateGeo = new RoundedBoxGeometry(0.54, 0.045, 0.54, 1, 0.015)
    const baseTrimGeo = new RoundedBoxGeometry(0.44, 0.028, 0.44, 1, 0.01)

    const shaftProfile = [
      new THREE.Vector2(0.0, 0.31),
      new THREE.Vector2(0.195, 0.31),
      new THREE.Vector2(0.188, 0.35),
      new THREE.Vector2(0.156, 0.39),
      new THREE.Vector2(0.126, 0.43),
      new THREE.Vector2(0.106, 0.52),
      new THREE.Vector2(0.094, 0.92),
      new THREE.Vector2(0.088, 1.36),
      new THREE.Vector2(0.096, 1.74),
      new THREE.Vector2(0.118, 1.86),
      new THREE.Vector2(0.15, 1.95),
      new THREE.Vector2(0.172, 2.0),
      new THREE.Vector2(0.135, 2.02),
      new THREE.Vector2(0.0, 2.02),
    ]
    const shaftGeo = new THREE.LatheGeometry(shaftProfile, 16)
    const ribGeo = new THREE.BoxGeometry(0.024, 1.28, 0.024)
    const footBandGeo = new THREE.TorusGeometry(0.128, 0.012, 5, 16)
    const midBandGeo = new THREE.TorusGeometry(0.095, 0.011, 5, 16)
    const engravedRingGeo = new THREE.TorusGeometry(0.092, 0.006, 4, 16)
    const neckBandGeo = new THREE.TorusGeometry(0.12, 0.012, 5, 16)
    const lotusPetalGeo = new THREE.CylinderGeometry(0.026, 0.012, 0.11, 5)

    // Hollow bronze brazier bowl with flared belly, rolled rim, and recessed charcoal chamber.
    const brazierProfile = [
      new THREE.Vector2(0.0, 2.0),
      new THREE.Vector2(0.135, 2.0),
      new THREE.Vector2(0.23, 2.05),
      new THREE.Vector2(0.325, 2.15),
      new THREE.Vector2(0.365, 2.26),
      new THREE.Vector2(0.376, 2.32),
      new THREE.Vector2(0.405, 2.35),
      new THREE.Vector2(0.408, 2.38),
      new THREE.Vector2(0.36, 2.38),
      new THREE.Vector2(0.34, 2.34),
      new THREE.Vector2(0.315, 2.27),
      new THREE.Vector2(0.23, 2.18),
      new THREE.Vector2(0.12, 2.14),
      new THREE.Vector2(0.0, 2.14),
    ]
    const brazierGeo = new THREE.LatheGeometry(brazierProfile, 22)
    const rimRingGeo = new THREE.TorusGeometry(0.395, 0.013, 5, 20)
    const bowlLugGeo = new THREE.BoxGeometry(0.044, 0.068, 0.036)
    const emberMoundGeo = new THREE.CylinderGeometry(0.23, 0.14, 0.055, 10)
    const emberChunkGeo = new THREE.DodecahedronGeometry(0.052, 0)

    const emberBedMat = new THREE.MeshStandardMaterial({
      color: '#1b0c06',
      emissive: '#b82805',
      emissiveIntensity: 0.68,
      roughness: 0.94,
      metalness: 0.04,
    })
    const emberCoalMat = new THREE.MeshStandardMaterial({
      color: '#240f07',
      emissive: '#ff4d0d',
      emissiveIntensity: 1.05,
      roughness: 0.88,
      metalness: 0.04,
    })

    // Curved, overlapping flame-veil geometries (zero cone/spike tips; shader carves turbulent tongues).
    const coreFlameVeilGeo = makeCurvedFlameVeilGeometry(0.4, 0.94, 2.2, 0.1, 0.035, 0.025)
    const midFlameVeilGeo = makeCurvedFlameVeilGeometry(0.46, 0.8, 1.95, 0.085, 0.06, -0.035)
    const outerFlameVeilGeo = makeCurvedFlameVeilGeometry(0.4, 0.68, 1.75, 0.075, -0.05, 0.04)
    const glowHaloGeo = new THREE.IcosahedronGeometry(0.6, 3)
    const emberPointsGeo = makeRisingEmbersGeometry(6)

    const positions: Array<[number, number]> = [
      [-20.6, -8.6],
      [20.6, -8.6],
      [-20.6, 8.1],
      [20.6, 8.1],
    ]

    positions.forEach(([x, z], torchIdx) => {
      const group = new THREE.Group()
      group.name = 'Ancient Egyptian standing torch'
      group.position.set(x, 0, z)

      const staticTorch = new THREE.Group()
      staticTorch.name = 'Torch architectural structure'

      // 1. Stepped sandstone pedestal base flush on floor at y = -0.05
      const lowerBase = new THREE.Mesh(lowerBaseGeo, this.sandstone)
      lowerBase.position.y = 0.03
      lowerBase.castShadow = true
      lowerBase.receiveShadow = true
      staticTorch.add(lowerBase)

      const upperBase = new THREE.Mesh(upperBaseGeo, this.sandstoneLight)
      upperBase.position.y = 0.18
      upperBase.castShadow = true
      upperBase.receiveShadow = true
      staticTorch.add(upperBase)

      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const tab = new THREE.Mesh(cornerTabGeo, this.sandstone)
          tab.position.set(sx * 0.28, 0.255, sz * 0.28)
          tab.castShadow = true
          tab.receiveShadow = true
          staticTorch.add(tab)
        }
      }

      const basePlate = new THREE.Mesh(basePlateGeo, this.vesselBronze)
      basePlate.position.y = 0.272
      basePlate.castShadow = true
      basePlate.receiveShadow = true
      staticTorch.add(basePlate)

      const baseTrim = new THREE.Mesh(baseTrimGeo, this.vesselBronzeTrim)
      baseTrim.position.y = 0.305
      baseTrim.castShadow = true
      staticTorch.add(baseTrim)

      // 2. Refined bronze shaft with tapered waist, vertical flutes, engraved rings & lotus collar
      const shaft = new THREE.Mesh(shaftGeo, this.vesselBronze)
      shaft.castShadow = true
      shaft.receiveShadow = true
      staticTorch.add(shaft)

      for (let i = 0; i < 4; i += 1) {
        const angle = (i / 4) * Math.PI * 2 + Math.PI / 4
        const rib = new THREE.Mesh(ribGeo, this.vesselBronzeTrim)
        rib.position.set(Math.cos(angle) * 0.092, 1.13, Math.sin(angle) * 0.092)
        rib.rotation.y = -angle
        rib.castShadow = true
        staticTorch.add(rib)
      }

      for (const [bandGeo, bandMat, bandY] of [
        [footBandGeo, this.vesselBronzeTrim, 0.43],
        [engravedRingGeo, this.vesselGoldBand, 1.11],
        [midBandGeo, this.vesselBronzeTrim, 1.15],
        [engravedRingGeo, this.vesselGoldBand, 1.19],
        [neckBandGeo, this.vesselBronzeTrim, 1.85],
      ] as Array<[THREE.BufferGeometry, THREE.Material, number]>) {
        const band = new THREE.Mesh(bandGeo, bandMat)
        band.rotation.x = Math.PI / 2
        band.position.y = bandY
        staticTorch.add(band)
      }

      for (let i = 0; i < 8; i += 1) {
        const angle = (i / 8) * Math.PI * 2
        const petal = new THREE.Mesh(lotusPetalGeo, this.vesselBronzeTrim)
        petal.position.set(Math.sin(angle) * 0.145, 1.95, Math.cos(angle) * 0.145)
        petal.rotation.y = angle
        petal.rotation.x = 0.36
        staticTorch.add(petal)
      }

      // 3. Open bronze brazier bowl & glowing ember bed
      const brazier = new THREE.Mesh(brazierGeo, this.vesselBronze)
      brazier.castShadow = true
      brazier.receiveShadow = true
      staticTorch.add(brazier)

      const rimRing = new THREE.Mesh(rimRingGeo, this.vesselBronzeTrim)
      rimRing.rotation.x = Math.PI / 2
      rimRing.position.y = 2.36
      staticTorch.add(rimRing)

      for (let i = 0; i < 4; i += 1) {
        const angle = (i / 4) * Math.PI * 2
        const lug = new THREE.Mesh(bowlLugGeo, this.vesselBronzeTrim)
        lug.position.set(Math.sin(angle) * 0.368, 2.26, Math.cos(angle) * 0.368)
        lug.rotation.y = angle
        staticTorch.add(lug)
      }

      const emberMound = new THREE.Mesh(emberMoundGeo, emberBedMat)
      emberMound.position.y = 2.17
      staticTorch.add(emberMound)

      for (let c = 0; c < 5; c += 1) {
        const ca = (c / 5) * Math.PI * 2 + torchIdx * 0.5
        const cr = c === 0 ? 0.02 : 0.115
        const chunk = new THREE.Mesh(emberChunkGeo, emberCoalMat)
        chunk.scale.set(1.1, 0.55, 0.9)
        chunk.position.set(Math.cos(ca) * cr, 2.205, Math.sin(ca) * cr)
        chunk.rotation.set(c * 0.4, ca, c * 0.3)
        staticTorch.add(chunk)
      }

      group.add(mergeStaticGroup(staticTorch, undefined, false))

      // 4. Soft warm glow aura around the flame heart
      const haloMat = makeTorchGlowMaterial(torchIdx * 2.1 + 0.7)
      this.torchFireMaterials.push(haloMat)
      const halo = new THREE.Mesh(glowHaloGeo, haloMat)
      halo.position.y = 2.5
      halo.renderOrder = 1
      halo.userData.isTorchGlow = true
      group.add(halo)

      // 5. Overlapping turbulent curved flame veils rising organically from inside the brazier
      const flameSpecs: Array<{
        geo: THREE.BufferGeometry
        pos: [number, number, number]
        scale: [number, number, number]
        rot: [number, number, number]
        seed: number
        speed: number
        sway: number
        stretch: number
        opacity: number
        coreHeat: number
        order: number
      }> = [
        {
          geo: coreFlameVeilGeo,
          pos: [0.0, 2.18, 0.0],
          scale: [1.0, 1.0, 1.0],
          rot: [0.02, 0.35 + torchIdx * 0.85, -0.02],
          seed: 1.3 + torchIdx * 3.7,
          speed: 3.6,
          sway: 0.065,
          stretch: 0.14,
          opacity: 0.96,
          coreHeat: 1.0,
          order: 3,
        },
        {
          geo: coreFlameVeilGeo,
          pos: [0.02, 2.18, -0.02],
          scale: [0.9, 0.88, 0.9],
          rot: [-0.04, 1.92 + torchIdx * 0.7, 0.05],
          seed: 4.9 + torchIdx * 3.1,
          speed: 4.1,
          sway: 0.075,
          stretch: 0.16,
          opacity: 0.92,
          coreHeat: 0.94,
          order: 3,
        },
        {
          geo: midFlameVeilGeo,
          pos: [-0.05, 2.17, 0.03],
          scale: [1.06, 0.96, 1.02],
          rot: [0.06, 0.15 + torchIdx * 0.63, 0.08],
          seed: 7.4 + torchIdx * 2.9,
          speed: 3.3,
          sway: 0.09,
          stretch: 0.18,
          opacity: 0.86,
          coreHeat: 0.56,
          order: 2,
        },
        {
          geo: midFlameVeilGeo,
          pos: [0.06, 2.17, 0.02],
          scale: [0.96, 0.88, 0.96],
          rot: [0.04, 2.48 + torchIdx * 0.75, -0.09],
          seed: 10.8 + torchIdx * 2.3,
          speed: 3.9,
          sway: 0.095,
          stretch: 0.17,
          opacity: 0.84,
          coreHeat: 0.52,
          order: 2,
        },
        {
          geo: outerFlameVeilGeo,
          pos: [-0.07, 2.17, -0.05],
          scale: [1.08, 1.04, 1.02],
          rot: [-0.09, 3.74 + torchIdx * 0.52, 0.1],
          seed: 14.1 + torchIdx * 4.1,
          speed: 4.4,
          sway: 0.11,
          stretch: 0.2,
          opacity: 0.82,
          coreHeat: 0.3,
          order: 2,
        },
        {
          geo: outerFlameVeilGeo,
          pos: [0.05, 2.17, -0.06],
          scale: [0.96, 0.92, 0.96],
          rot: [-0.08, 4.92 + torchIdx * 0.68, -0.09],
          seed: 18.6 + torchIdx * 3.3,
          speed: 4.7,
          sway: 0.105,
          stretch: 0.19,
          opacity: 0.8,
          coreHeat: 0.28,
          order: 2,
        },
        {
          geo: midFlameVeilGeo,
          pos: [-0.01, 2.17, 0.06],
          scale: [0.88, 0.78, 0.88],
          rot: [0.11, 5.65 + torchIdx * 0.57, 0.02],
          seed: 22.2 + torchIdx * 2.7,
          speed: 4.9,
          sway: 0.1,
          stretch: 0.18,
          opacity: 0.82,
          coreHeat: 0.38,
          order: 2,
        },
      ]

      for (const spec of flameSpecs) {
        const mat = makeTurbulentFlameMaterial(
          spec.seed,
          spec.speed,
          spec.sway,
          spec.stretch,
          spec.opacity,
          spec.coreHeat,
        )
        this.torchFireMaterials.push(mat)
        const mesh = new THREE.Mesh(spec.geo, mat)
        mesh.position.set(spec.pos[0], spec.pos[1], spec.pos[2])
        mesh.scale.set(spec.scale[0], spec.scale[1], spec.scale[2])
        mesh.rotation.set(spec.rot[0], spec.rot[1], spec.rot[2])
        mesh.renderOrder = spec.order
        mesh.userData.isTorchFlame = true
        group.add(mesh)
        this.torchFlames.push({
          mesh,
          baseScaleX: spec.scale[0],
          baseScaleY: spec.scale[1],
          baseScaleZ: spec.scale[2],
          baseRotX: spec.rot[0],
          baseRotY: spec.rot[1],
          baseRotZ: spec.rot[2],
          phase: spec.seed,
          speed: spec.speed * 1.4,
        })
      }

      // 6. Occasional glowing embers rising above the brazier
      const embersMat = makeRisingEmbersMaterial(torchIdx * 2.9 + 1.1)
      this.torchFireMaterials.push(embersMat)
      const embers = new THREE.Points(emberPointsGeo, embersMat)
      embers.position.y = 2.22
      embers.renderOrder = 4
      embers.frustumCulled = false
      group.add(embers)

      const light = new THREE.PointLight('#ffad63', 1.5, 13, 2)
      light.position.set(x, 2.7, z)
      light.userData.baseX = x
      light.userData.baseZ = z
      light.castShadow = false
      this.torches.push(light)
      this.scene.add(group, light)
      this.addCollider(x, z, 0.48, 0.48)
    })
  }

  private box(width: number, height: number, depth: number, x: number, y: number, z: number, material: THREE.Material, castShadow: boolean, receiveShadow: boolean): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material)
    mesh.position.set(x, y, z)
    mesh.castShadow = castShadow
    mesh.receiveShadow = receiveShadow
    return mesh
  }

  private rounded(width: number, height: number, depth: number, radius: number, material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(width, height, depth, 2, radius), material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    return mesh
  }

  dispose(): void {
    this.statueLoadToken += 1
    const geometries = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()
    const textures = new Set<THREE.Texture>()
    this.scene.traverse((obj) => {
      const renderable = obj as THREE.Mesh
      if (renderable.geometry) geometries.add(renderable.geometry)
      const mats = renderable.material ? (Array.isArray(renderable.material) ? renderable.material : [renderable.material]) : []
      for (const mat of mats) {
        materials.add(mat)
        const std = mat as THREE.MeshStandardMaterial
        for (const tex of [std.map, std.bumpMap, std.roughnessMap, std.envMap]) {
          if (tex) textures.add(tex)
        }
      }
    })
    for (const geo of geometries) geo.dispose()
    for (const mat of materials) mat.dispose()
    for (const tex of textures) tex.dispose()
    this.unitBoxGeo.dispose()
  }
}

function mergeStaticGroup(
  group: THREE.Group,
  skipPredicate?: (obj: THREE.Object3D) => boolean,
  disposeSources = true,
): THREE.Group {
  group.updateMatrixWorld(true)
  const groupInv = group.matrixWorld.clone().invert()
  const isSkipped = (obj: THREE.Object3D): boolean => {
    if (!skipPredicate) return false
    let cur: THREE.Object3D | null = obj
    while (cur) {
      if (skipPredicate(cur)) return true
      if (cur === group) break
      cur = cur.parent
    }
    return false
  }

  type Bucket = {
    material: THREE.Material
    castShadow: boolean
    receiveShadow: boolean
    geos: THREE.BufferGeometry[]
  }
  const buckets = new Map<string, Bucket>()
  const toRemove: THREE.Mesh[] = []
  const sourceGeos = new Set<THREE.BufferGeometry>()
  const relMatrix = new THREE.Matrix4()

  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh || Array.isArray(mesh.material) || isSkipped(mesh)) return
    const key = `${mesh.material.uuid}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}`
    let bucket = buckets.get(key)
    if (!bucket) {
      bucket = {
        material: mesh.material,
        castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow,
        geos: [],
      }
      buckets.set(key, bucket)
    }

    const baseGeo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
    if (!baseGeo.getAttribute('normal')) baseGeo.computeVertexNormals()
    const pos = baseGeo.getAttribute('position')
    if (!baseGeo.getAttribute('uv')) {
      baseGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2))
    }
    for (const attrName of Object.keys(baseGeo.attributes)) {
      if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
        baseGeo.deleteAttribute(attrName)
      }
    }
    relMatrix.multiplyMatrices(groupInv, mesh.matrixWorld)
    baseGeo.applyMatrix4(relMatrix)
    bucket.geos.push(baseGeo)
    toRemove.push(mesh)
    sourceGeos.add(mesh.geometry)
  })

  for (const mesh of toRemove) {
    mesh.parent?.remove(mesh)
  }
  if (disposeSources) {
    for (const geo of sourceGeos) geo.dispose()
  }

  const pruneEmpty = (node: THREE.Object3D) => {
    for (const child of [...node.children]) {
      pruneEmpty(child)
      if (child instanceof THREE.Group && child.children.length === 0 && !isSkipped(child)) {
        node.remove(child)
      }
    }
  }
  pruneEmpty(group)

  let bucketIndex = 0
  for (const bucket of buckets.values()) {
    const mergedGeo = mergeGeometries(bucket.geos, false)
    for (const g of bucket.geos) g.dispose()
    if (!mergedGeo) continue
    const mergedMesh = new THREE.Mesh(mergedGeo, bucket.material)
    mergedMesh.name = `${group.name || 'Static'} (${bucketIndex})`
    mergedMesh.castShadow = bucket.castShadow
    mergedMesh.receiveShadow = bucket.receiveShadow
    group.add(mergedMesh)
    bucketIndex += 1
  }

  return group
}

function makeNoiseTexture(size: number, base: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')!
  const image = context.createImageData(size, size)
  for (let i = 0; i < image.data.length; i += 4) {
    const p = (Math.sin(i * 12.9898) * 43758.5453) % 1
    const value = Math.round(255 * THREE.MathUtils.clamp(base + p * 0.2, 0.1, 0.96))
    image.data[i] = value
    image.data[i + 1] = value
    image.data[i + 2] = value
    image.data[i + 3] = 255
  }
  context.putImageData(image, 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.NoColorSpace
  texture.anisotropy = 4
  return texture
}

function makeBasaltStoneTextures(size: number): {
  colorMap: THREE.CanvasTexture
  bumpMap: THREE.CanvasTexture
  roughnessMap: THREE.CanvasTexture
} {
  const colorCanvas = document.createElement('canvas')
  colorCanvas.width = size
  colorCanvas.height = size
  const colorCtx = colorCanvas.getContext('2d')!
  const colorImg = colorCtx.createImageData(size, size)

  const bumpCanvas = document.createElement('canvas')
  bumpCanvas.width = size
  bumpCanvas.height = size
  const bumpCtx = bumpCanvas.getContext('2d')!
  const bumpImg = bumpCtx.createImageData(size, size)

  const roughCanvas = document.createElement('canvas')
  roughCanvas.width = size
  roughCanvas.height = size
  const roughCtx = roughCanvas.getContext('2d')!
  const roughImg = roughCtx.createImageData(size, size)

  for (let y = 0; y < size; y += 1) {
    const v = y / size
    for (let x = 0; x < size; x += 1) {
      const u = x / size
      const idx = (y * size + x) * 4
      const vein = Math.sin(u * 12 + Math.cos(v * 8) * 1.4) * 0.5 + 0.5
      const grain = Math.abs((Math.sin(x * 17.13 + y * 91.7) * 43758.5453) % 1)
      const baseLum = 34 + vein * 14 + (grain - 0.5) * 12
      const fleck = grain > 0.985 ? 24 : 0
      colorImg.data[idx] = THREE.MathUtils.clamp(Math.round(baseLum + fleck), 24, 96)
      colorImg.data[idx + 1] = THREE.MathUtils.clamp(Math.round(baseLum * 0.94 + fleck * 0.9), 22, 90)
      colorImg.data[idx + 2] = THREE.MathUtils.clamp(Math.round(baseLum * 0.89 + fleck * 0.8), 20, 86)
      colorImg.data[idx + 3] = 255

      const bumpVal = Math.round(255 * THREE.MathUtils.clamp(0.46 + vein * 0.22 + (grain - 0.5) * 0.24, 0.1, 0.95))
      bumpImg.data[idx] = bumpVal
      bumpImg.data[idx + 1] = bumpVal
      bumpImg.data[idx + 2] = bumpVal
      bumpImg.data[idx + 3] = 255

      const roughVal = Math.round(255 * THREE.MathUtils.clamp(0.68 + (0.5 - vein) * 0.14 + (grain - 0.5) * 0.12, 0.45, 0.92))
      roughImg.data[idx] = roughVal
      roughImg.data[idx + 1] = roughVal
      roughImg.data[idx + 2] = roughVal
      roughImg.data[idx + 3] = 255
    }
  }
  colorCtx.putImageData(colorImg, 0, 0)
  bumpCtx.putImageData(bumpImg, 0, 0)
  roughCtx.putImageData(roughImg, 0, 0)

  const colorMap = new THREE.CanvasTexture(colorCanvas)
  colorMap.colorSpace = THREE.SRGBColorSpace
  colorMap.wrapS = colorMap.wrapT = THREE.RepeatWrapping
  colorMap.anisotropy = 4

  const bumpMap = new THREE.CanvasTexture(bumpCanvas)
  bumpMap.colorSpace = THREE.NoColorSpace
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping
  bumpMap.anisotropy = 4

  const roughnessMap = new THREE.CanvasTexture(roughCanvas)
  roughnessMap.colorSpace = THREE.NoColorSpace
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping
  roughnessMap.anisotropy = 4

  return { colorMap, bumpMap, roughnessMap }
}

function makePatinaRoughnessTexture(size: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')!
  const image = context.createImageData(size, size)
  for (let y = 0; y < size; y += 1) {
    const band = Math.sin((y / size) * Math.PI * 18) * 0.06
    for (let x = 0; x < size; x += 1) {
      const idx = (y * size + x) * 4
      const grain = ((Math.sin(x * 19.3 + y * 73.1) * 43758.5453) % 1) * 0.14
      const val = Math.round(255 * THREE.MathUtils.clamp(0.76 + band + grain, 0.5, 0.98))
      image.data[idx] = val
      image.data[idx + 1] = val
      image.data[idx + 2] = val
      image.data[idx + 3] = 255
    }
  }
  context.putImageData(image, 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.NoColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(2, 2)
  texture.anisotropy = 4
  return texture
}

function makeLapisStoneTextures(size: number): { colorMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const colorCanvas = document.createElement('canvas')
  colorCanvas.width = size
  colorCanvas.height = size
  const colorCtx = colorCanvas.getContext('2d')!
  const colorImg = colorCtx.createImageData(size, size)

  const bumpCanvas = document.createElement('canvas')
  bumpCanvas.width = size
  bumpCanvas.height = size
  const bumpCtx = bumpCanvas.getContext('2d')!
  const bumpImg = bumpCtx.createImageData(size, size)

  for (let y = 0; y < size; y += 1) {
    const u = y / size
    for (let x = 0; x < size; x += 1) {
      const v = x / size
      const idx = (y * size + x) * 4
      const wave = Math.sin(u * 14 + Math.cos(v * 9) * 1.6) * 0.5 + 0.5
      const hash = Math.abs((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1)

      // Deep natural lapis blue with subtle pale mineral streaks and rare tiny warm flecks.
      let r = 28 + wave * 18
      let g = 58 + wave * 28
      let b = 104 + wave * 34
      if (hash > 0.985) {
        r = 165; g = 148; b = 102
      } else if (hash < 0.04) {
        r += 24; g += 26; b += 22
      }
      colorImg.data[idx] = Math.min(255, Math.round(r))
      colorImg.data[idx + 1] = Math.min(255, Math.round(g))
      colorImg.data[idx + 2] = Math.min(255, Math.round(b))
      colorImg.data[idx + 3] = 255

      const bumpVal = Math.round(255 * THREE.MathUtils.clamp(0.45 + wave * 0.25 + (hash - 0.5) * 0.2, 0.1, 0.95))
      bumpImg.data[idx] = bumpVal
      bumpImg.data[idx + 1] = bumpVal
      bumpImg.data[idx + 2] = bumpVal
      bumpImg.data[idx + 3] = 255
    }
  }
  colorCtx.putImageData(colorImg, 0, 0)
  bumpCtx.putImageData(bumpImg, 0, 0)

  const colorMap = new THREE.CanvasTexture(colorCanvas)
  colorMap.colorSpace = THREE.SRGBColorSpace
  colorMap.wrapS = colorMap.wrapT = THREE.RepeatWrapping
  colorMap.anisotropy = 4

  const bumpMap = new THREE.CanvasTexture(bumpCanvas)
  bumpMap.colorSpace = THREE.NoColorSpace
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping
  bumpMap.anisotropy = 4

  return { colorMap, bumpMap }
}

function makeCartoucheStoneTextures(size: number): {
  colorMap: THREE.CanvasTexture
  bumpMap: THREE.CanvasTexture
  roughnessMap: THREE.CanvasTexture
} {
  const colorCanvas = document.createElement('canvas')
  colorCanvas.width = size
  colorCanvas.height = size
  const colorCtx = colorCanvas.getContext('2d')!
  const colorImg = colorCtx.createImageData(size, size)

  const bumpCanvas = document.createElement('canvas')
  bumpCanvas.width = size
  bumpCanvas.height = size
  const bumpCtx = bumpCanvas.getContext('2d')!
  const bumpImg = bumpCtx.createImageData(size, size)

  const roughCanvas = document.createElement('canvas')
  roughCanvas.width = size
  roughCanvas.height = size
  const roughCtx = roughCanvas.getContext('2d')!
  const roughImg = roughCtx.createImageData(size, size)

  for (let y = 0; y < size; y += 1) {
    const v = y / size
    for (let x = 0; x < size; x += 1) {
      const u = x / size
      const idx = (y * size + x) * 4
      const strata = Math.sin(v * 20 + Math.cos(u * 9) * 0.9) * 0.5 + 0.5
      const grain = Math.abs((Math.sin(x * 29.71 + y * 83.19) * 43758.5453) % 1)
      const pit = grain < 0.04 ? -22 : grain > 0.975 ? 16 : 0

      // Aged warm Egyptian desert limestone with fine sedimentary strata and mineral pitting.
      const baseR = 176 + strata * 22 + (grain - 0.5) * 18 + pit
      const baseG = 148 + strata * 18 + (grain - 0.5) * 16 + pit * 0.9
      const baseB = 104 + strata * 14 + (grain - 0.5) * 12 + pit * 0.75
      colorImg.data[idx] = THREE.MathUtils.clamp(Math.round(baseR), 118, 224)
      colorImg.data[idx + 1] = THREE.MathUtils.clamp(Math.round(baseG), 96, 194)
      colorImg.data[idx + 2] = THREE.MathUtils.clamp(Math.round(baseB), 66, 146)
      colorImg.data[idx + 3] = 255

      const bumpVal = Math.round(255 * THREE.MathUtils.clamp(0.46 + strata * 0.22 + (grain - 0.5) * 0.3 + (pit < 0 ? -0.18 : 0), 0.08, 0.96))
      bumpImg.data[idx] = bumpVal
      bumpImg.data[idx + 1] = bumpVal
      bumpImg.data[idx + 2] = bumpVal
      bumpImg.data[idx + 3] = 255

      const roughVal = Math.round(255 * THREE.MathUtils.clamp(0.74 + (1 - strata) * 0.14 + (grain - 0.5) * 0.12, 0.55, 0.96))
      roughImg.data[idx] = roughVal
      roughImg.data[idx + 1] = roughVal
      roughImg.data[idx + 2] = roughVal
      roughImg.data[idx + 3] = 255
    }
  }
  colorCtx.putImageData(colorImg, 0, 0)
  bumpCtx.putImageData(bumpImg, 0, 0)
  roughCtx.putImageData(roughImg, 0, 0)

  const colorMap = new THREE.CanvasTexture(colorCanvas)
  colorMap.colorSpace = THREE.SRGBColorSpace
  colorMap.wrapS = colorMap.wrapT = THREE.RepeatWrapping
  colorMap.anisotropy = 4

  const bumpMap = new THREE.CanvasTexture(bumpCanvas)
  bumpMap.colorSpace = THREE.NoColorSpace
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping
  bumpMap.anisotropy = 4

  const roughnessMap = new THREE.CanvasTexture(roughCanvas)
  roughnessMap.colorSpace = THREE.NoColorSpace
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping
  roughnessMap.anisotropy = 4

  return { colorMap, bumpMap, roughnessMap }
}

function makeWarmTempleEnvTexture(): THREE.CanvasTexture {
  const w = 64
  const h = 32
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const context = canvas.getContext('2d')!
  const image = context.createImageData(w, h)
  for (let y = 0; y < h; y += 1) {
    const t = y / (h - 1)
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4
      const az = Math.sin((x / w) * Math.PI * 2 + 0.8) * 0.5 + 0.5
      // Top = warm sandstone ceiling bounce, horizon = sunlit amber/torch glow, bottom = dark basalt.
      const horizon = Math.exp(-Math.pow((t - 0.48) * 3.8, 2))
      const top = Math.max(0, 1 - t * 1.7)
      const r = THREE.MathUtils.clamp(58 + top * 110 + horizon * (120 + az * 45), 35, 245)
      const g = THREE.MathUtils.clamp(40 + top * 78 + horizon * (84 + az * 32), 25, 205)
      const b = THREE.MathUtils.clamp(28 + top * 46 + horizon * (42 + az * 18), 18, 145)
      image.data[idx] = Math.round(r)
      image.data[idx + 1] = Math.round(g)
      image.data[idx + 2] = Math.round(b)
      image.data[idx + 3] = 255
    }
  }
  context.putImageData(image, 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  texture.mapping = THREE.EquirectangularReflectionMapping
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function makeTurbulentFlameMaterial(
  seed: number,
  speed: number,
  swayAmp: number,
  stretchAmp: number,
  opacity: number,
  coreHeat: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSeed: { value: seed },
      uSpeed: { value: speed },
      uSwayAmp: { value: swayAmp },
      uStretchAmp: { value: stretchAmp },
      uOpacity: { value: opacity },
      uCoreHeat: { value: coreHeat },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uSeed;
      uniform float uSpeed;
      uniform float uSwayAmp;
      uniform float uStretchAmp;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float h = uv.y;
        float anchor = h * h;

        float stretch = 1.0 + uStretchAmp * (
          sin(uTime * uSpeed * 0.85 + uSeed) * 0.6 +
          sin(uTime * uSpeed * 1.73 + uSeed * 2.1) * 0.4
        );
        pos.y *= mix(1.0, stretch, h);

        float widthPulse = 1.0 + 0.14 * sin(uTime * uSpeed * 1.15 + h * 3.8 + uSeed) * h;
        pos.x *= widthPulse;
        pos.z *= widthPulse;

        float wave1 = sin(h * 4.6 - uTime * uSpeed * 1.35 + uSeed);
        float wave2 = cos(h * 7.4 - uTime * uSpeed * 2.05 + uSeed * 1.7);
        pos.x += anchor * uSwayAmp * (wave1 * 0.72 + wave2 * 0.28);
        pos.z += anchor * uSwayAmp * 0.78 * (
          cos(h * 4.1 - uTime * uSpeed * 1.18 + uSeed * 0.9) * 0.7 +
          sin(h * 6.7 - uTime * uSpeed * 1.85) * 0.3
        );

        vNormal = normalize(normalMatrix * normal);
        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        vViewPos = mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uSeed;
      uniform float uSpeed;
      uniform float uOpacity;
      uniform float uCoreHeat;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.55;
        for (int i = 0; i < 3; i++) {
          v += a * vnoise(p);
          p = p * 2.12 + vec2(1.7, 9.2);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 nUv = vec2(vUv.x * 2.6 + uSeed * 0.37, vUv.y * 2.3 - uTime * (uSpeed * 0.44));
        float n1 = fbm(nUv);
        float n2 = fbm(nUv * 1.9 + vec2(3.1, -uTime * 0.98));

        float xNorm = (vUv.x - 0.5) * 2.0;
        float xWobble = xNorm + (n1 - 0.5) * (0.36 + 0.96 * vUv.y);
        float widthAtY = mix(1.04, 0.28, pow(vUv.y, 0.66));
        float radialShape = 1.0 - smoothstep(0.0, widthAtY, abs(xWobble));

        float baseAnchor = smoothstep(0.0, 0.09, vUv.y);
        float topBreakup = smoothstep(1.0, 0.22, vUv.y + (n2 - 0.44) * 0.64);
        float density = clamp(radialShape * baseAnchor * topBreakup * (0.76 + 0.66 * n1), 0.0, 1.0);

        vec3 n = normalize(vNormal);
        if (!gl_FrontFacing) n = -n;
        float viewDot = abs(dot(n, normalize(-vViewPos)));
        float viewFade = smoothstep(0.04, 0.34, viewDot);
        density *= viewFade;

        float heat = clamp(density * mix(0.54, 1.15, uCoreHeat) * (1.0 - 0.58 * vUv.y), 0.0, 1.0);
        vec3 deepRedOrange = vec3(0.73, 0.12, 0.01);
        vec3 richOrange    = vec3(0.97, 0.32, 0.02);
        vec3 yellowOrange  = vec3(1.00, 0.70, 0.12);
        vec3 goldenWhite   = vec3(1.00, 0.96, 0.76);

        vec3 col = mix(deepRedOrange, richOrange, smoothstep(0.03, 0.26, heat));
        col = mix(col, yellowOrange, smoothstep(0.24, 0.58, heat));
        col = mix(col, goldenWhite, smoothstep(0.56, 0.88, heat));

        float alpha = smoothstep(0.02, 0.26, density) * uOpacity;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
}

function makeCurvedFlameVeilGeometry(
  width: number,
  height: number,
  arcAngle: number,
  cupDepth: number,
  curveX: number,
  curveZ: number,
): THREE.BufferGeometry {
  const wSegs = 6
  const hSegs = 10
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  for (let row = 0; row <= hSegs; row += 1) {
    const v = row / hSegs
    const y = v * height
    const spineX = curveX * Math.sin(v * Math.PI * 1.15)
    const spineZ = curveZ * Math.sin(v * Math.PI * 0.9)
    const taper = 1.0 - 0.32 * v * v

    for (let col = 0; col <= wSegs; col += 1) {
      const u = col / wSegs
      const angle = (u - 0.5) * arcAngle
      const px = spineX + Math.sin(angle) * (width * 0.5) * taper
      const pz = spineZ + (1.0 - Math.cos(angle)) * cupDepth * taper - cupDepth * 0.45
      positions.push(px, y, pz)
      uvs.push(u, v)
    }
  }

  for (let row = 0; row < hSegs; row += 1) {
    const r0 = row * (wSegs + 1)
    const r1 = (row + 1) * (wSegs + 1)
    for (let col = 0; col < wSegs; col += 1) {
      indices.push(r0 + col, r0 + col + 1, r1 + col + 1)
      indices.push(r0 + col, r1 + col + 1, r1 + col)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function makeTorchGlowMaterial(seed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSeed: { value: seed },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewPos = mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uSeed;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        float facing = clamp(dot(normalize(vNormal), normalize(-vViewPos)), 0.0, 1.0);
        float rimSoft = smoothstep(0.18, 0.72, facing);
        float pulse = 0.88 + 0.12 * sin(uTime * 5.6 + uSeed);
        float alpha = pow(facing, 4.8) * rimSoft * 0.16 * pulse;
        if (alpha < 0.003) discard;
        gl_FragColor = vec4(1.0, 0.5, 0.1, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
}

function makeRisingEmbersGeometry(count: number): THREE.BufferGeometry {
  const positions = new Float32Array(count * 3)
  const seeds = new Float32Array(count)
  const radii = new Float32Array(count)
  for (let i = 0; i < count; i += 1) {
    seeds[i] = (i + 0.37) / count
    radii[i] = 0.06 + ((i * 7) % count) * 0.022
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1))
  geometry.setAttribute('aRadius', new THREE.BufferAttribute(radii, 1))
  return geometry
}

function makeRisingEmbersMaterial(torchSeed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uTorchSeed: { value: torchSeed },
    },
    vertexShader: `
      attribute float aSeed;
      attribute float aRadius;
      uniform float uTime;
      uniform float uTorchSeed;
      varying float vLife;
      void main() {
        float speed = 0.28 + aSeed * 0.18;
        float life = fract(uTime * speed + aSeed * 5.3 + uTorchSeed);
        vLife = life;
        float angle = uTime * (1.8 + aSeed) + aSeed * 12.56 + uTorchSeed;
        float r = aRadius * (0.65 + life * 1.15);
        vec3 pos = vec3(
          cos(angle) * r,
          life * (0.85 + aSeed * 0.35),
          sin(angle) * r
        );
        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = clamp((15.0 * (1.0 - 0.55 * life)) / max(-mvPosition.z, 0.6), 2.0, 8.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying float vLife;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
        if (d > 1.0) discard;
        float radial = pow(1.0 - d, 1.8);
        float fade = smoothstep(0.0, 0.12, vLife) * smoothstep(1.0, 0.55, vLife);
        vec3 col = mix(vec3(1.0, 0.88, 0.42), vec3(0.95, 0.28, 0.02), smoothstep(0.15, 0.85, vLife));
        gl_FragColor = vec4(col, radial * fade * 0.9);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
}

function makeLandPortalShaderMaterial(palette: GatewayShaderPalette = {
  deep: [0.02, 0.16, 0.22],
  primary: [0.07, 0.68, 0.72],
  glow: [0.28, 0.88, 0.96],
  gold: [0.96, 0.76, 0.32],
  mote: [0.28, 0.94, 0.96],
  moteGold: [0.98, 0.8, 0.36],
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uActivation: { value: 0.1 },
      uDeepColor: { value: new THREE.Vector3(...palette.deep) },
      uPrimaryColor: { value: new THREE.Vector3(...palette.primary) },
      uGlowColor: { value: new THREE.Vector3(...palette.glow) },
      uGoldColor: { value: new THREE.Vector3(...palette.gold) },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uActivation;
      uniform vec3 uDeepColor;
      uniform vec3 uPrimaryColor;
      uniform vec3 uGlowColor;
      uniform vec3 uGoldColor;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float edgeMask = smoothstep(0.0, 0.18, uv.x) * smoothstep(1.0, 0.82, uv.x)
                       * smoothstep(0.0, 0.14, uv.y) * smoothstep(1.0, 0.86, uv.y);
        float ripple = sin(uv.y * 12.0 - uTime * 2.6) * cos(uv.x * 9.0 + uTime * 1.9);
        pos.z += ripple * 0.045 * edgeMask * uActivation;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uActivation;
      uniform vec3 uDeepColor;
      uniform vec3 uPrimaryColor;
      uniform vec3 uGlowColor;
      uniform vec3 uGoldColor;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      void main() {
        float speed = mix(0.32, 1.0, uActivation);
        float t = uTime * speed;

        vec2 p = vUv * 2.0 - 1.0;
        vec2 ap = vec2(p.x * 0.72, p.y);
        float r = length(ap);
        float angle = atan(ap.y, ap.x);

        float swirl = angle + (1.45 - r) * 2.6 - t * 0.85;
        vec2 flowUv = vec2(cos(swirl) * r * 2.4, sin(swirl) * r * 2.4) + vec2(0.0, -t * 0.35);
        float n1 = noise2(flowUv * 1.9 + vec2(t * 0.25, -t * 0.3));
        float n2 = noise2(flowUv * 3.8 - vec2(t * 0.42, t * 0.22));
        float energy = clamp(n1 * 0.62 + n2 * 0.38, 0.0, 1.0);

        float rippleWave = 0.5 + 0.5 * sin(r * 16.0 - t * 3.2 + n1 * 2.6);
        float innerDepth = smoothstep(1.05, 0.05, r);
        float coreHorizon = smoothstep(0.62, 0.0, length(vec2(ap.x * 0.9, ap.y + 0.06)));

        vec3 deepTeal = uDeepColor;
        vec3 turquoise = uPrimaryColor;
        vec3 azureGlow = uGlowColor;
        vec3 goldAccent = uGoldColor;

        vec3 col = mix(deepTeal, turquoise, smoothstep(0.18, 0.82, energy * 0.75 + innerDepth * 0.42));
        col = mix(col, azureGlow, smoothstep(0.48, 0.96, rippleWave * 0.55 + energy * 0.55) * innerDepth * mix(0.55, 1.0, uActivation));

        float ring1 = smoothstep(0.022, 0.0, abs(r - 0.54 + 0.015 * sin(angle * 4.0 + t * 1.4)));
        float ring2 = smoothstep(0.016, 0.0, abs(r - 0.31 - 0.012 * cos(angle * 6.0 - t * 1.8)));
        float rays = pow(max(0.0, cos(angle * 12.0 + t * 0.45)), 12.0) * smoothstep(0.22, 0.46, r) * smoothstep(0.75, 0.42, r);
        float goldMask = clamp(ring1 * 0.65 + ring2 * 0.75 + rays * 0.55 + coreHorizon * 0.32 * energy, 0.0, 1.0);
        col = mix(col, goldAccent, goldMask * mix(0.22, 0.68, uActivation));
        col += goldAccent * (coreHorizon * 0.24 * uActivation);

        float frameX = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
        float frameY = smoothstep(0.0, 0.06, vUv.y) * smoothstep(1.0, 0.94, vUv.y);
        float alpha = frameX * frameY * clamp(mix(0.68, 0.78, uActivation) + 0.24 * energy + goldMask * 0.22 * uActivation, 0.0, 0.96);
        if (alpha < 0.005) discard;

        gl_FragColor = vec4(col * mix(0.72, 1.45, uActivation), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
}

function makeLandPortalMotesGeometry(count: number): THREE.BufferGeometry {
  const positions = new Float32Array(count * 3)
  const seeds = new Float32Array(count)
  for (let i = 0; i < count; i += 1) {
    seeds[i] = (i + 0.27) / count
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1))
  return geometry
}

function makeLandPortalMotesMaterial(palette: GatewayShaderPalette = {
  deep: [0.02, 0.16, 0.22],
  primary: [0.07, 0.68, 0.72],
  glow: [0.28, 0.88, 0.96],
  gold: [0.96, 0.76, 0.32],
  mote: [0.28, 0.94, 0.96],
  moteGold: [0.98, 0.8, 0.36],
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uActivation: { value: 0.1 },
      uPrimaryColor: { value: new THREE.Vector3(...palette.mote) },
      uGoldColor: { value: new THREE.Vector3(...palette.moteGold) },
    },
    vertexShader: `
      attribute float aSeed;
      uniform float uTime;
      uniform float uActivation;
      uniform vec3 uPrimaryColor;
      uniform vec3 uGoldColor;
      varying float vLife;
      varying float vGold;
      void main() {
        float speed = mix(0.35, 1.0, uActivation);
        float life = fract(uTime * speed * (0.18 + aSeed * 0.14) + aSeed * 3.7);
        vLife = life;
        vGold = step(0.68, fract(aSeed * 7.13));
        float angle = uTime * speed * (0.65 + aSeed * 0.5) + aSeed * 18.84;
        float radiusX = (0.35 + 1.05 * fract(aSeed * 3.91)) * (1.0 - 0.18 * life);
        vec3 pos = vec3(
          cos(angle) * radiusX,
          -2.4 + life * 4.9,
          sin(angle) * 0.22 + 0.08
        );
        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = clamp((mix(10.0, 24.0, uActivation) * (1.0 - 0.35 * life)) / max(-mvPosition.z, 0.75), 1.5, 9.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform float uActivation;
      uniform vec3 uPrimaryColor;
      uniform vec3 uGoldColor;
      varying float vLife;
      varying float vGold;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
        if (d > 1.0) discard;
        float radial = pow(1.0 - d, 2.0);
        float fade = smoothstep(0.0, 0.18, vLife) * smoothstep(1.0, 0.62, vLife);
        vec3 col = mix(uPrimaryColor, uGoldColor, vGold);
        gl_FragColor = vec4(col, radial * fade * mix(0.22, 0.85, uActivation));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
}
