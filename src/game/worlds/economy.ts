import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { Input } from '../../engine/input'
import type { Renderer } from '../../engine/renderer'
import { resolveCircleBoxCollisions } from '../archive/collision'
import type { BoxCollider } from '../archive/types'
import { ExplorerController } from './explorer-controller'
import { ECONOMY_ACTIVITY_IDS, type EconomyActivityId } from './economy-types'
import {
  attachDonkeyRidingTack,
  buildAmphora,
  buildAncientSluiceGate,
  buildBoatFishingNet,
  buildCanalRepairStaging,
  buildDamagedCanalSection,
  buildDatePalm,
  buildGrainSack,
  buildFishBasket,
  buildNileBoat,
  buildNpcQuestBeacon,
  buildPierCastFishingNet,
  buildPierDryingFishingNet,
  buildRepairedCanalSection,
  buildStylizedBird,
  buildStylizedCattle,
  buildStylizedDonkey,
  buildStylizedGoat,
  buildStylizedScribe,
  buildStylizedSteward,
  buildVillageHouse,
  buildWickerBasket,
  buildWoodenBridge,
  createAmbientDustMotes,
  createEconomyVisualResources,
  ECONOMY_ENVIRONMENT_PALETTE,
  createSkyDome,
  populateWheatField,
  stepBirdRig,
  stepCattleRig,
  stepDonkeyRig,
  stepGoatRig,
  stepScribeRig,
  stepSluiceGateRig,
  stepStewardRig,
  updateDonkeyReins,
  type BirdAnimRig,
  type CattleAnimRig,
  type DonkeyAnimRig,
  type EconomyVisualResources,
  type GoatAnimRig,
  type ScribeAnimRig,
  type SluiceGateRig,
  type StewardAnimRig,
} from './economy-visuals'
import type { PlayableWorld, WorldCollisionContext, WorldEvidenceRecord, WorldHudState, WorldInteraction } from './types'

export const ECONOMY_BOUNDS = { minX: -36, maxX: 36, minZ: -34, maxZ: 31 } as const
export const ECONOMY_CAMERA_BOUNDS = { minX: -39, maxX: 39, minZ: -37, maxZ: 34, minY: -2.5, maxY: 18 } as const
export const ECONOMY_SPAWN = { x: 0, y: 0, z: 8.0, yaw: Math.PI } as const
export const ECONOMY_STEWARD_POS = { x: -18.5, y: 0.045, z: -15.4 } as const
export const ECONOMY_SCRIBE_POS = { x: 13.2, y: 0, z: 5.95 } as const
export const ECONOMY_SCRIBE_PAVILION_POS = { x: 14.5, y: 0, z: 8.05 } as const

export const BOAT_START_POS = { x: 22.8, z: 14.5 } as const
export const BOAT_START_HEADING = Math.PI
export const BOAT_DOCK_POS = { x: 19.3, z: -10.2 } as const
export const BOAT_DOCK_HEADING = -Math.PI / 2
export const BOAT_DOCK_ZONE = { minX: 18.2, maxX: 22.2, minZ: -11.4, maxZ: -9.0 } as const
export const BOAT_UNLOAD_PIER = { x: 14.8, z: -10.2 } as const
export const BOAT_MAX_FORWARD_SPEED = 3.0
export const BOAT_MAX_REVERSE_SPEED = 1.25
export const BOAT_ACCEL_FORWARD = 1.6
export const BOAT_ACCEL_REVERSE = 1.3
export const BOAT_BRAKE_DECEL = 2.4
export const BOAT_WATER_DRAG = 0.85
export const BOAT_TURN_RATE = 0.95
export const BOAT_TURN_ACCEL = 3.2
export const BOAT_IDLE_TURN_FACTOR = 0.65
export const BOAT_DOCK_MAX_SPEED = 0.45
export const BOAT_DOCK_MAX_ANGLE_RAD = 0.65
export const BOAT_HULL_HALF_BEAM = 0.92
export const BOAT_HULL_CHECK_OFFSET = 1.5
const BOAT_SEAT_LOCAL = new THREE.Vector3(0.30, 0.38, -0.92)
export const DONKEY_SEAT_LOCAL = new THREE.Vector3(0, 1.14, 0.02)

export const BOAT_WATERWAY_NILE = { minX: 19.7, maxX: 28.9, minZ: -31.5, maxZ: 27.5 } as const
export const BOAT_WATERWAY_BASIN = { minX: 17.6, maxX: 22.4, minZ: -11.3, maxZ: -9.1 } as const
export const BOAT_PIER_OBSTACLE = { minX: 16.0, maxX: 21.7, minZ: 7.4, maxZ: 12.6 } as const

export function normalizeBoatAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle))
}

export function isBoatAlignedWithDock(heading: number): boolean {
  return Math.abs(normalizeBoatAngle(heading - BOAT_DOCK_HEADING)) <= BOAT_DOCK_MAX_ANGLE_RAD
}

export function isBoatInDockZone(x: number, z: number): boolean {
  return x >= BOAT_DOCK_ZONE.minX && x <= BOAT_DOCK_ZONE.maxX && z >= BOAT_DOCK_ZONE.minZ && z <= BOAT_DOCK_ZONE.maxZ
}

export function computeBoatJourneyProgress(x: number, z: number): number {
  const totalDist = Math.hypot(BOAT_START_POS.x - BOAT_DOCK_POS.x, BOAT_START_POS.z - BOAT_DOCK_POS.z)
  const remaining = Math.hypot(x - BOAT_DOCK_POS.x, z - BOAT_DOCK_POS.z)
  return THREE.MathUtils.clamp(1 - remaining / Math.max(0.01, totalDist), 0, 1)
}

function pointInWaterway(x: number, z: number): boolean {
  const inNile =
    x >= BOAT_WATERWAY_NILE.minX
    && x <= BOAT_WATERWAY_NILE.maxX
    && z >= BOAT_WATERWAY_NILE.minZ
    && z <= BOAT_WATERWAY_NILE.maxZ
  const inBasin =
    x >= BOAT_WATERWAY_BASIN.minX
    && x <= BOAT_WATERWAY_BASIN.maxX
    && z >= BOAT_WATERWAY_BASIN.minZ
    && z <= BOAT_WATERWAY_BASIN.maxZ
  if (!inNile && !inBasin) return false
  const hitsPier =
    x >= BOAT_PIER_OBSTACLE.minX
    && x <= BOAT_PIER_OBSTACLE.maxX
    && z >= BOAT_PIER_OBSTACLE.minZ
    && z <= BOAT_PIER_OBSTACLE.maxZ
  return !hitsPier
}

export function clampBoatToWaterway(x: number, z: number, heading: number): { x: number; z: number; collided: boolean } {
  let cx = x
  let cz = z
  let collided = false

  // Clamp center into the nearest valid waterway rectangle (Nile main channel or Market Canal basin)
  const inBasinBand = cz >= BOAT_WATERWAY_BASIN.minZ && cz <= BOAT_WATERWAY_BASIN.maxZ && cx < BOAT_WATERWAY_NILE.minX + 0.2
  if (inBasinBand) {
    const nx = THREE.MathUtils.clamp(cx, BOAT_WATERWAY_BASIN.minX, BOAT_WATERWAY_NILE.maxX)
    const nz = THREE.MathUtils.clamp(cz, BOAT_WATERWAY_BASIN.minZ, BOAT_WATERWAY_BASIN.maxZ)
    if (nx !== cx || nz !== cz) collided = true
    cx = nx
    cz = nz
  } else {
    const clampedNileX = THREE.MathUtils.clamp(cx, BOAT_WATERWAY_NILE.minX, BOAT_WATERWAY_NILE.maxX)
    const clampedNileZ = THREE.MathUtils.clamp(cz, BOAT_WATERWAY_NILE.minZ, BOAT_WATERWAY_NILE.maxZ)
    const clampedBasinX = THREE.MathUtils.clamp(cx, BOAT_WATERWAY_BASIN.minX, BOAT_WATERWAY_BASIN.maxX)
    const clampedBasinZ = THREE.MathUtils.clamp(cz, BOAT_WATERWAY_BASIN.minZ, BOAT_WATERWAY_BASIN.maxZ)
    const dNile = Math.hypot(cx - clampedNileX, cz - clampedNileZ)
    const dBasin = Math.hypot(cx - clampedBasinX, cz - clampedBasinZ)
    const nx = dBasin < dNile ? clampedBasinX : clampedNileX
    const nz = dBasin < dNile ? clampedBasinZ : clampedNileZ
    if (nx !== cx || nz !== cz) collided = true
    cx = nx
    cz = nz
  }

  // Keep hull clear of the fishermen's pier & cast fishing net on the west Nile bank
  if (
    cx > BOAT_PIER_OBSTACLE.minX
    && cx < BOAT_PIER_OBSTACLE.maxX
    && cz > BOAT_PIER_OBSTACLE.minZ
    && cz < BOAT_PIER_OBSTACLE.maxZ
  ) {
    const pushEast = BOAT_PIER_OBSTACLE.maxX - cx
    const pushNorth = cz - BOAT_PIER_OBSTACLE.minZ
    const pushSouth = BOAT_PIER_OBSTACLE.maxZ - cz
    if (pushEast <= pushNorth && pushEast <= pushSouth) cx = BOAT_PIER_OBSTACLE.maxX
    else if (pushNorth <= pushSouth) cz = BOAT_PIER_OBSTACLE.minZ
    else cz = BOAT_PIER_OBSTACLE.maxZ
    collided = true
  }

  // Sample bow and stern along the actual heading so the long wooden hull stays inside navigable water
  const fx = Math.sin(heading)
  const fz = Math.cos(heading)
  for (const sign of [1, -1] as const) {
    const sx = cx + fx * BOAT_HULL_CHECK_OFFSET * sign
    const sz = cz + fz * BOAT_HULL_CHECK_OFFSET * sign
    if (!pointInWaterway(sx, sz)) {
      collided = true
      if (sx < BOAT_WATERWAY_BASIN.minX) cx += BOAT_WATERWAY_BASIN.minX - sx
      else if (sx > BOAT_WATERWAY_NILE.maxX) cx -= sx - BOAT_WATERWAY_NILE.maxX
      else if (sx < BOAT_WATERWAY_NILE.minX && (sz < BOAT_WATERWAY_BASIN.minZ || sz > BOAT_WATERWAY_BASIN.maxZ)) {
        cx += BOAT_WATERWAY_NILE.minX - sx
      }
      if (sz < BOAT_WATERWAY_NILE.minZ) cz += BOAT_WATERWAY_NILE.minZ - sz
      else if (sz > BOAT_WATERWAY_NILE.maxZ) cz -= sz - BOAT_WATERWAY_NILE.maxZ
      else if (sx < BOAT_WATERWAY_NILE.minX - 0.1) {
        if (sz < BOAT_WATERWAY_BASIN.minZ) cz += BOAT_WATERWAY_BASIN.minZ - sz
        else if (sz > BOAT_WATERWAY_BASIN.maxZ) cz -= sz - BOAT_WATERWAY_BASIN.maxZ
      }
      if (
        sx > BOAT_PIER_OBSTACLE.minX
        && sx < BOAT_PIER_OBSTACLE.maxX
        && sz > BOAT_PIER_OBSTACLE.minZ
        && sz < BOAT_PIER_OBSTACLE.maxZ
      ) {
        cx += BOAT_PIER_OBSTACLE.maxX - sx
      }
    }
  }

  return { x: cx, z: cz, collided }
}

export function projectEconomyPoint(x: number, z: number): { x: number; z: number } {
  return {
    x: THREE.MathUtils.clamp((x - ECONOMY_BOUNDS.minX) / (ECONOMY_BOUNDS.maxX - ECONOMY_BOUNDS.minX), 0, 1),
    z: THREE.MathUtils.clamp((z - ECONOMY_BOUNDS.minZ) / (ECONOMY_BOUNDS.maxZ - ECONOMY_BOUNDS.minZ), 0, 1),
  }
}

export type EconomyActivityState = {
  irrigationGatesOpen: boolean
  irrigationCanalRepaired: boolean
  plantedPlots: string[]
  harvestedSections: string[]
  produce: number
  fishingStarted: boolean
  fishCaught: number
  boatCargoLoaded: boolean
  boatCargoProduce: number
  boatCargoFish: number
  boatJourneyProgress: number
  boatSpeed: number
  boatHeading: number
  boatPosX: number
  boatPosZ: number
  boatDocked: boolean
  boatArrived: boolean
  boatUnloaded: boolean
  donkeyCargoLoaded: boolean
  donkeyCargoProduce: number
  caravanJourneyProgress: number
  caravanArrived: boolean
  donkeyUnloaded: boolean
  marketGrain: number
  marketFish: number
  grainWeighed: boolean
  fishExchanged: boolean
  tradeCompleted: boolean
  stateAdminInspected: boolean
  stateMapExamined: boolean
  oldRecordViewed: boolean
  stateRecordViewed: boolean
  discrepancyIdentified: boolean
  mechanismActivated: boolean
  chamberOpen: boolean
  chamberEntered: boolean
  missingRecordCollected: boolean
  scribeConfirmed: boolean
}
export type EconomyPlayerPose = { x: number; y: number; z: number; yaw: number }
export type EconomyProgressSnapshot = { collected: string[]; activities: EconomyActivityId[]; state: EconomyActivityState; playerPose: EconomyPlayerPose }
export type EconomyWorldOptions = {
  initialCollected?: string[]
  initialActivities?: EconomyActivityId[]
  initialState?: Partial<EconomyActivityState>
  initialPlayerPose?: EconomyPlayerPose
  onProgress?: (snapshot: EconomyProgressSnapshot) => void
}

const PLOT_IDS = ['furrow-west', 'furrow-centre', 'furrow-east'] as const
const HARVEST_IDS = ['crop-west', 'crop-centre', 'crop-east'] as const
const DEFAULT_STATE: EconomyActivityState = { irrigationGatesOpen: false, irrigationCanalRepaired: false, plantedPlots: [], harvestedSections: [], produce: 0, fishingStarted: false, fishCaught: 0, boatCargoLoaded: false, boatCargoProduce: 0, boatCargoFish: 0, boatJourneyProgress: 0, boatSpeed: 0, boatHeading: BOAT_START_HEADING, boatPosX: BOAT_START_POS.x, boatPosZ: BOAT_START_POS.z, boatDocked: false, boatArrived: false, boatUnloaded: false, donkeyCargoLoaded: false, donkeyCargoProduce: 0, caravanJourneyProgress: 0, caravanArrived: false, donkeyUnloaded: false, marketGrain: 0, marketFish: 0, grainWeighed: false, fishExchanged: false, tradeCompleted: false, stateAdminInspected: false, stateMapExamined: false, oldRecordViewed: false, stateRecordViewed: false, discrepancyIdentified: false, mechanismActivated: false, chamberOpen: false, chamberEntered: false, missingRecordCollected: false, scribeConfirmed: false }

const stationInfo: Record<EconomyActivityId, { label: string; position: THREE.Vector3; prerequisite?: EconomyActivityId }> = {
  'scribe-briefing': { label: 'استمع إلى تكليف الكاتب داخل مخزن الحبوب', position: new THREE.Vector3(ECONOMY_SCRIBE_POS.x, ECONOMY_SCRIBE_POS.y, ECONOMY_SCRIBE_POS.z) },
  irrigation: { label: 'افتح بوابة القناة ثم أصلح الجزء المتضرر', position: new THREE.Vector3(-18, 0, 6), prerequisite: 'scribe-briefing' },
  sowing: { label: 'ازرع الأخاديد المحددة في الحقل', position: new THREE.Vector3(-10, 0, -3), prerequisite: 'irrigation' },
  harvest: { label: 'احصد أقسام الحقل الناضج', position: new THREE.Vector3(10, 0, -4), prerequisite: 'sowing' },
  fishing: { label: 'اسحب شبكة الصيد إلى القارب', position: new THREE.Vector3(19, 0, 10), prerequisite: 'harvest' },
  'boat-transport': { label: 'حمّل البضائع وأبحر يدويًا عبر قناة السوق حتى ترسو أمام الرصيف', position: new THREE.Vector3(19.0, 0, 14.5), prerequisite: 'fishing' },
  'donkey-transport': { label: 'حمّل الحمير وانضم إلى القافلة', position: new THREE.Vector3(4, 0, 4), prerequisite: 'boat-transport' },
  'market-trade': { label: 'قِس الحبوب وبادل السمك في السوق', position: new THREE.Vector3(4, 0, -13), prerequisite: 'donkey-transport' },
  'state-role': { label: 'استمع إلى شرح المشرف عند خريطة الزراعة', position: new THREE.Vector3(ECONOMY_STEWARD_POS.x, ECONOMY_STEWARD_POS.y, ECONOMY_STEWARD_POS.z), prerequisite: 'market-trade' },
  'record-comparison': { label: 'قارن سجل التجارة القديم بسجل الدولة', position: new THREE.Vector3(-20, 0, -23), prerequisite: 'state-role' },
  'hidden-chamber': { label: 'فعّل آلية الأرضية واستخرج سجل الزراعة المفقود', position: new THREE.Vector3(8, 0, 8), prerequisite: 'record-comparison' },
  'scribe-confirm': { label: 'سلّم سجل الزراعة إلى الكاتب ليؤكده', position: new THREE.Vector3(ECONOMY_SCRIBE_POS.x, ECONOMY_SCRIBE_POS.y, ECONOMY_SCRIBE_POS.z), prerequisite: 'hidden-chamber' },
}

function evidence(id: string, title: string, location: string, description: string, clue: string, position: THREE.Vector3): WorldEvidenceRecord {
  const fictional = 'قرينة تحقيق متخيّلة — عنصر سردي داخل اللعبة، وليست أثرًا تاريخيًا حقيقيًا.'
  return {
    id, title, location, description, clue, fictionalNote: fictional, position,
    discovery: { explanation: `${description} ${fictional}`, terms: [{ term: title, definition: 'قرينة قصصية تربط الزراعة والسجل المفقود.' }], significance: clue, reference: 'مادة سردية أصلية داخل اللعبة، وليست مرجعًا تاريخيًا.', fictionalNote: fictional },
    archive: { intro: `تسجل هذه البطاقة ${title} بوصفها قرينة من فصل الاقتصاد.`, sections: [{ heading: 'ما وجده اللاعب', body: description }, { heading: 'حدود الدليل', body: fictional }], terms: [{ term: 'الاقتصاد الزراعي', definition: 'تنظيم المحاصيل والحصاد والتخزين والتبادل.' }], significance: clue, reference: 'مادة سردية أصلية داخل اللعبة.', textbookFacts: 'تظهر الزراعة والري والتخزين والقياس بوصفها موضوعات دراسية عامة، دون اعتبار هذه القرينة مصدرًا تاريخيًا.', textbookLimitation: 'القرينة نفسها خيالية وليست وثيقة أثرية.', fictionalElements: fictional },
  }
}

export const ECONOMY_EVIDENCE: WorldEvidenceRecord[] = [
  evidence('economy-canal-symbol', 'رمز حجر القناة', 'قناة الري', 'يحمل الحجر الذي أصلحه اللاعب رمزًا يطابق نصف الختم.', 'يربط الرمز بين إدارة الماء وحركة الحبوب.', new THREE.Vector3(-18, 0.8, 6)),
  evidence('economy-broken-seal', 'الختم الطيني المكسور', 'الحقل المحصود', 'يكشف الحصاد ختمًا طينيًا مكسورًا كان يثبت حزمة مخزنة.', 'يشير الكسر إلى أن سجل المحاصيل مرّ بمرحلة نقل غير مكتملة.', new THREE.Vector3(10, 0.9, -4)),
  evidence('economy-market-discrepancy', 'فرق سجل السوق', 'منطقة الوزن', 'يظهر في سجل التجارة القديم فرق بين كمية مقاسة وكمية منقولة.', 'يجب مقارنة الفرق بسجل الدولة دون اتهام أي موظف.', new THREE.Vector3(4, 0.85, -13)),
  evidence('economy-clay-tablet', 'اللوح الطيني', 'مخزن الحبوب', 'يشرح لوح صغير أن آلية بسيطة تحت أرضية المخزن تقود إلى حجرة قديمة.', 'يفتح اللوح طريق البحث الأخير دون إضافة وجهة جديدة.', new THREE.Vector3(8, 0.85, 8)),
  evidence('economy-missing-register', 'سجل الزراعة المفقود', 'الحجرة تحت المخزن', 'يوثق السجل محاصيل وحصادًا ونقل حبوب كان سطره مفقودًا من لغز الأرشيف.', 'توضح القرينة معلومات انتقال الحبوب وتكمل دليل فصل الاقتصاد.', new THREE.Vector3(8, 0.85, 8)),
]

export function advanceEconomyGatewayOpening(current: number, dt: number): number {
  return THREE.MathUtils.lerp(current, 1.35, 1 - Math.exp(-7 * dt))
}

export class EconomyWorld implements PlayableWorld {
  readonly id = 'economy' as const
  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  readonly ready: Promise<void>
  private readonly renderer: Renderer
  private readonly input: Input
  private readonly controller: ExplorerController
  private readonly visualRes: EconomyVisualResources
  private readonly skyDome: THREE.Mesh
  private readonly sunLight: THREE.DirectionalLight
  private readonly chamberLight: THREE.PointLight
  private readonly disposables: Array<{ dispose: () => void }> = []
  private readonly colliders: BoxCollider[] = []
  private readonly owned: THREE.Object3D[] = []
  private readonly collected = new Set<string>()
  private readonly activities = new Set<EconomyActivityId>()
  private readonly stationMarkers = new Map<EconomyActivityId, THREE.Group>()
  private readonly plantedPlots = new Map<string, THREE.Object3D>()
  private readonly harvestSections = new Map<string, THREE.Object3D>()
  private readonly plantedPlotPositions = new Map<string, THREE.Vector3>()
  private readonly harvestPositions = new Map<string, THREE.Vector3>()
  private sluiceRig!: SluiceGateRig
  private sluiceOpenAnim = 0
  private repairFlowAnim = 0
  private sluiceInitialized = false
  private feederFlowMesh!: THREE.Mesh
  private midFlowMesh!: THREE.Mesh
  private breachPuddle!: THREE.Mesh
  private flowStreaks: Array<{ mesh: THREE.Mesh; axis: 'x' | 'z'; start: number; span: number; dir: number; speed: number; phase: number; gateReq: 'routed' | 'repaired' | 'always' }> = []
  private damagedCanal!: THREE.Object3D
  private routedWater!: THREE.Object3D
  private repairedCanal!: THREE.Object3D
  private repairedFlowWater!: THREE.Object3D
  private fishingNet!: THREE.Object3D
  private dryingFishingNet!: THREE.Object3D
  private fishingNetSwayImpulse = 0
  private fishBasket!: THREE.Object3D
  private boat!: THREE.Group
  private boatHull!: THREE.Group
  private boatCargo!: THREE.Object3D
  private boatNet!: THREE.Object3D
  private boatWake!: THREE.Group
  private boatWakeMaterials: THREE.MeshBasicMaterial[] = []
  private boatCollider!: BoxCollider
  private boatAngularVelocity = 0
  private boatColliding = false
  private boatSaveTimer = 0
  private readonly tempWorldPlayerPos = new THREE.Vector3()
  private donkeys!: THREE.Group
  private donkeyCargo!: THREE.Object3D
  private marketScale!: THREE.Group
  private marketGrain!: THREE.Object3D
  private marketFish!: THREE.Object3D
  private administrationMap!: THREE.Object3D
  private oldRecord!: THREE.Object3D
  private stateRecord!: THREE.Object3D
  private mechanism!: THREE.Object3D
  private chamberHatchClosed!: THREE.Object3D
  private chamberHatchOpen!: THREE.Object3D
  private chamberRoom!: THREE.Object3D
  private chamberStairs!: THREE.Object3D
  private missingRecord!: THREE.Object3D
  private scribeGroup!: THREE.Group
  private scribeBeacon!: THREE.Group
  private stewardGroup!: THREE.Group
  private stewardBeacon!: THREE.Group
  private stewardSpeaking = false
  private stewardSpeakTimer = 0
  private handoverScroll!: THREE.Group
  private scribeHandoverPhase: 'idle' | 'giving' | 'examining' | 'returning' | 'complete' = 'idle'
  private scribeHandoverTimer = 0
  private pendingScribeCompletion = false
  private readonly tempHandoverStart = new THREE.Vector3()
  private readonly tempHandoverEnd = new THREE.Vector3()
  private donkeyLeft!: THREE.Group
  private donkeyRight!: THREE.Group
  private readonly goatEntries: Array<{
    group: THREE.Group
    cx: number
    cz: number
    rx: number
    rz: number
    phase: number
    walkPhase: number
  }> = []
  private readonly cattleEntries: Array<{
    group: THREE.Group
    cx: number
    cz: number
    rx: number
    rz: number
    phase: number
    walkPhase: number
  }> = []
  private readonly birdEntries: Array<{
    group: THREE.Group
    cx: number
    cz: number
    rx: number
    rz: number
    alt: number
    speed: number
    phase: number
  }> = []
  private readonly palmCrowns: Array<{ obj: THREE.Object3D; phase: number }> = []
  private readonly reedClumps: Array<{ obj: THREE.Object3D; phase: number }> = []
  private granaryHatchCollider!: BoxCollider
  private readonly chamberActiveColliders: BoxCollider[] = []
  private state: EconomyActivityState
  private readonly onProgress?: (snapshot: EconomyProgressSnapshot) => void
  private readonly returnGatewayCollider: BoxCollider
  private readonly leftDoorPivot: THREE.Group
  private readonly rightDoorPivot: THREE.Group
  private readonly returnGlow: THREE.MeshStandardMaterial
  private readonly returnPortalMaterial: THREE.MeshBasicMaterial
  private readonly returnPortalRimMaterial: THREE.MeshStandardMaterial
  private elapsed = 0
  private returnOpen = false
  private returnAngle = 0
  private inputLocked = false
  private disposed = false
  private returnCompletion?: () => void
  private mountedTransport: 'boat' | 'donkeys' | null = null
  private donkeyTurnRate = 0
  private donkeyGaitPhase = 0
  private donkeySpeedRatio = 0
  private readonly tempLeftHandLocal = new THREE.Vector3()
  private readonly tempRightHandLocal = new THREE.Vector3()
  private readonly tempDonkeyWorldPos = new THREE.Vector3()
  private readonly tempDonkeyInv = new THREE.Matrix4()

  constructor(renderer: Renderer, controller: ExplorerController, input: Input, options: EconomyWorldOptions = {}) {
    this.renderer = renderer
    this.controller = controller
    this.input = input
    this.onProgress = options.onProgress
    this.camera = controller.camera
    this.visualRes = createEconomyVisualResources(renderer.shadowMapSize >= 1024 ? 4 : 2)

    for (const id of options.initialCollected ?? []) {
      if (ECONOMY_EVIDENCE.some(item => item.id === id)) this.collected.add(id)
    }
    for (const id of options.initialActivities ?? []) {
      if (ECONOMY_ACTIVITY_IDS.includes(id)) this.activities.add(id)
    }
    this.state = {
      ...DEFAULT_STATE,
      ...options.initialState,
      plantedPlots: [...new Set(options.initialState?.plantedPlots ?? [])].filter(id =>
        PLOT_IDS.includes(id as (typeof PLOT_IDS)[number]),
      ),
      harvestedSections: [...new Set(options.initialState?.harvestedSections ?? [])].filter(id =>
        HARVEST_IDS.includes(id as (typeof HARVEST_IDS)[number]),
      ),
      produce: Math.max(0, Math.floor(options.initialState?.produce ?? 0)),
      marketGrain: Math.max(0, Math.floor(options.initialState?.marketGrain ?? 0)),
      marketFish: Math.max(0, Math.floor(options.initialState?.marketFish ?? 0)),
    }
    this.normalizeInitialBoatState(options.initialState)
    if (!options.initialState?.marketGrain && !options.initialState?.marketFish && !this.state.tradeCompleted) {
      if (this.state.boatUnloaded) {
        this.state.marketGrain += 1
        this.state.marketFish += 3
      }
      if (this.state.donkeyUnloaded) this.state.marketGrain += 2
    }
    if (this.state.scribeConfirmed) {
      this.scribeHandoverPhase = 'complete'
    }

    if (renderer.gl && typeof window !== 'undefined') {
      const pmrem = new THREE.PMREMGenerator(renderer.gl)
      const roomEnv = new RoomEnvironment()
      const envRT = pmrem.fromScene(roomEnv, 0.04)
      this.scene.environment = envRT.texture
      this.scene.environmentIntensity = 0.45
      this.disposables.push(envRT)
      roomEnv.dispose()
      pmrem.dispose()
    }

    this.scene.background = new THREE.Color(ECONOMY_ENVIRONMENT_PALETTE.background)
    this.scene.fog = new THREE.FogExp2(ECONOMY_ENVIRONMENT_PALETTE.fog, 0.0062)
    this.skyDome = createSkyDome(this.visualRes)
    this.scene.add(this.skyDome)

    this.scene.add(new THREE.HemisphereLight(ECONOMY_ENVIRONMENT_PALETTE.hemisphereSky, ECONOMY_ENVIRONMENT_PALETTE.hemisphereGround, 1.08))
    this.sunLight = new THREE.DirectionalLight(ECONOMY_ENVIRONMENT_PALETTE.sunlight, 2.25)
    this.sunLight.position.set(-30, 38, 20)
    this.sunLight.castShadow = true
    this.configureSunShadowCamera()
    this.scene.add(this.sunLight, this.sunLight.target)

    this.chamberLight = new THREE.PointLight('#ffca74', 0, 18, 1.5)
    this.chamberLight.position.set(8, -0.8, 8.6)
    this.scene.add(this.chamberLight)

    this.buildTerrain()
    this.buildNileAndCanals()
    this.buildFields()
    this.buildVillage()
    this.buildMarketAndHarbour()
    this.buildStateAdministration()
    this.buildAmbientWildlifeAndAtmosphere()
    this.buildEvidenceMarkers()
    const gateway = this.buildReturnGateway()
    this.leftDoorPivot = gateway.left
    this.rightDoorPivot = gateway.right
    this.returnGlow = gateway.glow
    this.returnPortalMaterial = gateway.portalMaterial
    this.returnPortalRimMaterial = gateway.portalRimMaterial
    this.returnGatewayCollider = gateway.collider
    for (const id of ECONOMY_ACTIVITY_IDS) this.buildStationMarker(id)
    this.returnOpen = this.isWorldComplete()
    if (this.returnOpen) {
      this.returnAngle = 1.35
      this.leftDoorPivot.rotation.y = -1.35
      this.rightDoorPivot.rotation.y = 1.35
      this.returnGatewayCollider.active = false
      this.returnPortalMaterial.opacity = 0.56
      this.returnPortalRimMaterial.opacity = 0.82
    }
    this.applyVisualState()

    this.ready = Promise.resolve().then(() => {
      const pose = options.initialPlayerPose
      this.controller.setPose(
        pose ? new THREE.Vector3(pose.x, pose.y, pose.z) : new THREE.Vector3(ECONOMY_SPAWN.x, 0, ECONOMY_SPAWN.z),
        pose?.yaw ?? ECONOMY_SPAWN.yaw,
      )
      this.renderer.invalidateShadows?.()
    })
  }

  static createEmptyState(): EconomyActivityState {
    return { ...DEFAULT_STATE, plantedPlots: [], harvestedSections: [] }
  }

  isWorldComplete(): boolean {
    return this.activities.size === ECONOMY_ACTIVITY_IDS.length && this.collected.size === ECONOMY_EVIDENCE.length
  }

  setInputLocked(locked: boolean): void {
    this.inputLocked = locked
    this.controller.setInputLocked(locked)
  }
  getSpawn(): { position: THREE.Vector3; yaw: number } {
    return { position: new THREE.Vector3(ECONOMY_SPAWN.x, 0, ECONOMY_SPAWN.z), yaw: ECONOMY_SPAWN.yaw }
  }
  saveProgress(): void {
    this.emitProgress()
  }
  getCollisionContext(): WorldCollisionContext {
    return {
      colliders: this.colliders,
      bounds: ECONOMY_BOUNDS,
      cameraBounds: ECONOMY_CAMERA_BOUNDS,
      getFloorHeight: (x, z, currentY) => this.getFloorHeight(x, z, currentY),
    }
  }
  attachPlayer(): void {
    this.controller.attachTo(this.scene)
  }
  detachPlayer(): void {
    this.controller.setMountedMode(false)
    this.controller.detach()
  }
  waitForReturnGatewayOpen(): Promise<void> {
    return this.returnGatewayCollider.active === false
      ? Promise.resolve()
      : new Promise(resolve => {
          this.returnCompletion = resolve
        })
  }
  private configureSunShadowCamera(): void {
    const mapSize = this.renderer.shadowMapSize
    if (this.sunLight.shadow.mapSize.x !== mapSize || this.sunLight.shadow.mapSize.y !== mapSize) {
      this.sunLight.shadow.mapSize.set(mapSize, mapSize)
      this.sunLight.shadow.map?.dispose()
      this.sunLight.shadow.map = null
    }
    const camera = this.sunLight.shadow.camera
    camera.near = 2
    camera.far = 140
    camera.left = -46
    camera.right = 46
    camera.top = 46
    camera.bottom = -46
    camera.updateProjectionMatrix()
    this.sunLight.shadow.bias = -0.0004
    this.sunLight.shadow.normalBias = 0.02
  }

  refreshQualitySettings(): void {
    this.configureSunShadowCamera()
    this.renderer.invalidateShadows?.()
  }
  isEvidenceCollected(id: string): boolean {
    return this.collected.has(id)
  }
  getEvidence(id: string): WorldEvidenceRecord | undefined {
    return ECONOMY_EVIDENCE.find(item => item.id === id)
  }
  isActivityComplete(id: EconomyActivityId): boolean {
    return this.activities.has(id)
  }
  getActivityState(): EconomyActivityState {
    return { ...this.state, plantedPlots: [...this.state.plantedPlots], harvestedSections: [...this.state.harvestedSections] }
  }
  getScribeHandoverPhase(): 'idle' | 'giving' | 'examining' | 'returning' | 'complete' {
    return this.scribeHandoverPhase
  }
  setStewardSpeaking(speaking: boolean): void {
    this.stewardSpeaking = speaking
  }

  clearDiscoveries(): void {
    this.collected.clear()
    this.applyVisualState()
    this.emitProgress()
  }

  collectEvidence(id: string): boolean {
    if (!this.getEvidence(id) || this.collected.has(id) || !this.isEvidenceAvailable(id)) return false
    if (id === 'economy-missing-register') this.state.missingRecordCollected = true
    this.collected.add(id)
    if (this.isWorldComplete()) this.returnOpen = true
    this.applyVisualState()
    this.emitProgress()
    return true
  }

  completeActivity(id: EconomyActivityId): boolean {
    if (!ECONOMY_ACTIVITY_IDS.includes(id) || this.activities.has(id)) return false
    const previous = stationInfo[id].prerequisite
    if (previous && !this.activities.has(previous)) return false
    if (id === 'irrigation' && (!this.state.irrigationGatesOpen || !this.state.irrigationCanalRepaired)) return false
    if (id === 'sowing' && this.state.plantedPlots.length !== PLOT_IDS.length) return false
    if (id === 'harvest' && this.state.harvestedSections.length !== HARVEST_IDS.length) return false
    if (id === 'fishing' && this.state.fishCaught < 1) return false
    if (id === 'boat-transport' && !this.state.boatUnloaded) return false
    if (id === 'donkey-transport' && !this.state.donkeyUnloaded) return false
    if (id === 'market-trade' && !this.state.tradeCompleted) return false
    if (id === 'state-role' && (!this.state.stateAdminInspected || !this.state.stateMapExamined)) return false
    if (id === 'record-comparison' && !this.state.discrepancyIdentified) return false
    if (id === 'hidden-chamber' && !this.state.missingRecordCollected) return false
    if (id === 'scribe-confirm' && !this.state.scribeConfirmed) return false
    this.activities.add(id)
    if (this.isWorldComplete()) this.returnOpen = true
    this.applyVisualState()
    this.emitProgress()
    return true
  }

  private normalizeInitialBoatState(initial?: Partial<EconomyActivityState>): void {
    const rawSpeed = initial?.boatSpeed
    this.state.boatSpeed = typeof rawSpeed === 'number' && Number.isFinite(rawSpeed)
      ? THREE.MathUtils.clamp(rawSpeed, -BOAT_MAX_REVERSE_SPEED, BOAT_MAX_FORWARD_SPEED)
      : 0

    const rawHeading = initial?.boatHeading
    let heading = typeof rawHeading === 'number' && Number.isFinite(rawHeading)
      ? normalizeBoatAngle(rawHeading)
      : BOAT_START_HEADING

    const hasExplicitPos =
      typeof initial?.boatPosX === 'number'
      && Number.isFinite(initial.boatPosX)
      && typeof initial?.boatPosZ === 'number'
      && Number.isFinite(initial.boatPosZ)

    if (this.state.boatUnloaded) {
      this.state.boatDocked = true
      this.state.boatArrived = true
      this.state.boatSpeed = 0
      this.state.boatPosX = BOAT_DOCK_POS.x
      this.state.boatPosZ = BOAT_DOCK_POS.z
      this.state.boatHeading = BOAT_DOCK_HEADING
      this.state.boatJourneyProgress = 1
      return
    }

    if (initial?.boatDocked === true) {
      const dockCandidateX = hasExplicitPos ? initial!.boatPosX! : BOAT_DOCK_POS.x
      const dockCandidateZ = hasExplicitPos ? initial!.boatPosZ! : BOAT_DOCK_POS.z
      const dockHeading = typeof rawHeading === 'number' && Number.isFinite(rawHeading)
        ? normalizeBoatAngle(rawHeading)
        : BOAT_DOCK_HEADING
      const clamped = clampBoatToWaterway(dockCandidateX, dockCandidateZ, dockHeading)
      if (isBoatInDockZone(clamped.x, clamped.z) && isBoatAlignedWithDock(dockHeading) && !clamped.collided) {
        this.state.boatPosX = clamped.x
        this.state.boatPosZ = clamped.z
        this.state.boatHeading = dockHeading
      } else {
        this.state.boatPosX = BOAT_DOCK_POS.x
        this.state.boatPosZ = BOAT_DOCK_POS.z
        this.state.boatHeading = BOAT_DOCK_HEADING
      }
      this.state.boatDocked = true
      this.state.boatArrived = true
      this.state.boatSpeed = 0
      this.state.boatJourneyProgress = computeBoatJourneyProgress(this.state.boatPosX, this.state.boatPosZ)
      return
    }

    // Legacy boatJourneyProgress must NEVER be treated as proof that the boat docked.
    this.state.boatDocked = false
    this.state.boatArrived = false

    let px: number = BOAT_START_POS.x
    let pz: number = BOAT_START_POS.z
    if (hasExplicitPos) {
      px = initial!.boatPosX!
      pz = initial!.boatPosZ!
    } else if (typeof initial?.boatJourneyProgress === 'number' && Number.isFinite(initial.boatJourneyProgress) && initial.boatJourneyProgress > 0) {
      // Restore interrupted legacy journeys to a navigable spot on the Nile approach (capped shy of dock).
      const t = THREE.MathUtils.clamp(initial.boatJourneyProgress, 0, 0.85)
      px = 23.4
      pz = THREE.MathUtils.lerp(BOAT_START_POS.z, -8.5, t)
      heading = BOAT_START_HEADING
      this.state.boatSpeed = 0
    }
    const safe = clampBoatToWaterway(px, pz, heading)
    this.state.boatPosX = safe.x
    this.state.boatPosZ = safe.z
    this.state.boatHeading = heading
    this.state.boatJourneyProgress = computeBoatJourneyProgress(safe.x, safe.z)
  }

  private getPlayerWorldPos(): THREE.Vector3 {
    return this.controller.player.getWorldPosition(this.tempWorldPlayerPos)
  }

  private isBoatReadyToDock(): boolean {
    return (
      !this.state.boatUnloaded
      && !this.collidingWithBankOrStructure()
      && isBoatInDockZone(this.state.boatPosX, this.state.boatPosZ)
      && isBoatAlignedWithDock(this.state.boatHeading)
      && Math.abs(this.state.boatSpeed) <= BOAT_DOCK_MAX_SPEED
    )
  }

  private collidingWithBankOrStructure(): boolean {
    return this.boatColliding
  }

  private syncBoatCollider(): void {
    if (!this.boatCollider) return
    this.boatCollider.active = this.mountedTransport !== 'boat'
    this.boatCollider.x = this.state.boatPosX
    this.boatCollider.z = this.state.boatPosZ
    this.boatCollider.cos = Math.cos(this.state.boatHeading)
    this.boatCollider.sin = Math.sin(this.state.boatHeading)
  }

  step(dt: number): void {
    if (this.disposed) return
    const safeDt = Math.max(0, dt)
    this.elapsed += safeDt
    this.visualRes.waterUniforms.uTime.value = this.elapsed
    this.visualRes.skyUniforms.uTime.value = this.elapsed
    this.visualRes.dustUniforms.uTime.value = this.elapsed
    this.stepMountedTransport(safeDt)
    this.stepBoatControls(safeDt)
    this.visualRes.waterUniforms.uBoatPos.value.set(this.state.boatPosX, this.state.boatPosZ)
    this.visualRes.waterUniforms.uBoatSpeed.value = Math.min(1, Math.abs(this.state.boatSpeed) / BOAT_MAX_FORWARD_SPEED)
    const caravanJustFinished = this.stepCaravanJourney(safeDt)
    this.controller.step(safeDt, this.getCollisionContext())
    if (!this.mountedTransport && !caravanJustFinished && this.state.donkeyCargoLoaded && !this.state.caravanArrived && this.state.caravanJourneyProgress > 0) {
      this.controller.player.position.set(this.donkeys.position.x + 1.4, 0, this.donkeys.position.z)
    }
    const pos = this.getPlayerWorldPos()
    if (
      this.state.chamberOpen
      && !this.state.chamberEntered
      && pos.y <= -2.2
      && pos.x > 5
      && pos.x < 11
      && pos.z > 5
      && pos.z < 12
    ) {
      this.state.chamberEntered = true
      this.applyVisualState()
      this.emitProgress()
    }
    this.skyDome.position.copy(this.camera.position)
    const speedRatio = Math.min(1, Math.abs(this.state.boatSpeed) / BOAT_MAX_FORWARD_SPEED)
    const heave = Math.sin(this.elapsed * 1.65) * 0.032 + Math.sin(this.elapsed * 0.8) * 0.012
    const waveRoll = Math.sin(this.elapsed * 1.15) * 0.014
    const wavePitch = Math.sin(this.elapsed * 1.35 + 0.7) * 0.009
    const motionPitch = (this.state.boatSpeed / BOAT_MAX_FORWARD_SPEED) * 0.022
    const motionRoll = THREE.MathUtils.clamp(-this.boatAngularVelocity * 0.055, -0.06, 0.06)
    this.boatHull.position.y = -0.04 + heave
    this.boatHull.rotation.x = wavePitch + motionPitch
    this.boatHull.rotation.z = waveRoll + motionRoll
    this.syncBoatCollider()

    const ridingDonkey = this.mountedTransport === 'donkeys'
    const manualDonkeyMove = ridingDonkey && Math.hypot(this.input.move.x, this.input.move.y) >= 0.02
    const donkeySprinting = manualDonkeyMove && this.input.held('sprint')
    const donkeysWalking = manualDonkeyMove || (this.state.donkeyCargoLoaded && !this.state.caravanArrived && this.state.caravanJourneyProgress > 0)
    const donkeySpeedScale = donkeySprinting ? 1.4 : 1.0
    const leftDonkeyRig = this.donkeyLeft.userData.rig as DonkeyAnimRig | undefined
    const leftDonkeyBob = stepDonkeyRig(leftDonkeyRig, this.elapsed, 0, donkeysWalking, donkeySpeedScale)
    stepDonkeyRig(this.donkeyRight.userData.rig as DonkeyAnimRig | undefined, this.elapsed, 1.4, donkeysWalking, donkeySpeedScale)

    this.donkeySpeedRatio = THREE.MathUtils.damp(this.donkeySpeedRatio, donkeysWalking ? (donkeySprinting ? 1 : 0.72) : 0, 8, dt)
    if (donkeysWalking) {
      this.donkeyGaitPhase += dt * (5.6 * donkeySpeedScale)
    }
    if (!manualDonkeyMove) {
      this.donkeyTurnRate = THREE.MathUtils.damp(this.donkeyTurnRate, 0, 8, dt)
    }
    if (ridingDonkey) {
      this.controller.setRidingAnimationState({
        walking: donkeysWalking,
        sprinting: donkeySprinting,
        speedRatio: this.donkeySpeedRatio,
        turnRate: this.donkeyTurnRate,
        gaitPhase: this.donkeyGaitPhase,
        donkeyBob: leftDonkeyBob,
      })
      const hands = this.controller.playerVisual.userData.riderHands as
        | { leftHand?: THREE.Object3D; rightHand?: THREE.Object3D }
        | undefined
      if (hands?.leftHand && hands?.rightHand) {
        this.donkeyLeft.updateMatrixWorld(true)
        this.tempDonkeyInv.copy(this.donkeyLeft.matrixWorld).invert()
        hands.leftHand.getWorldPosition(this.tempLeftHandLocal).applyMatrix4(this.tempDonkeyInv)
        hands.rightHand.getWorldPosition(this.tempRightHandLocal).applyMatrix4(this.tempDonkeyInv)
        updateDonkeyReins(leftDonkeyRig, true, this.tempLeftHandLocal, this.tempRightHandLocal)
      } else {
        updateDonkeyReins(leftDonkeyRig, true)
      }
    } else {
      updateDonkeyReins(leftDonkeyRig, false)
    }

    const donkeyAlert = THREE.MathUtils.clamp(1 - Math.hypot(pos.x - this.donkeys.position.x, pos.z - this.donkeys.position.z) / 6, 0, 1)
    if (!this.mountedTransport && donkeyAlert > 0) {
      for (const donkey of [this.donkeyLeft, this.donkeyRight]) {
        const rig = donkey.userData.rig as DonkeyAnimRig | undefined
        if (rig) {
          const world = donkey.getWorldPosition(this.tempDonkeyWorldPos)
          const dx = pos.x - world.x
          const dz = pos.z - world.z
          rig.headPivot.rotation.x = -0.06 * donkeyAlert + Math.sin(this.elapsed * 2.4) * 0.025
          rig.headPivot.rotation.y = THREE.MathUtils.clamp(Math.atan2(dx, -dz), -0.55, 0.55) * donkeyAlert
          rig.ears[0].rotation.z += 0.12 * donkeyAlert
          rig.ears[1].rotation.z -= 0.12 * donkeyAlert
          rig.tailPivot.rotation.z += Math.sin(this.elapsed * 4.5) * 0.08 * donkeyAlert
          donkey.rotation.y += Math.sin(this.elapsed * 1.2) * 0.004 * donkeyAlert
        }
      }
    }
    if (this.fishingNetSwayImpulse > 0.001) {
      this.fishingNetSwayImpulse *= Math.exp(-safeDt * 1.45)
    } else {
      this.fishingNetSwayImpulse = 0
    }
    const netKick = Math.sin(this.elapsed * 5.2) * this.fishingNetSwayImpulse
    if (this.dryingFishingNet) {
      this.dryingFishingNet.rotation.z = Math.sin(this.elapsed * 1.15) * 0.024 + netKick * 0.065
      this.dryingFishingNet.rotation.x = Math.cos(this.elapsed * 0.85) * 0.006
    }
    if (this.fishingNet && this.fishingNet.visible) {
      this.fishingNet.position.y = 0.15 + Math.sin(this.elapsed * 1.55) * 0.012 + netKick * 0.028
      this.fishingNet.rotation.z = Math.sin(this.elapsed * 1.25) * 0.008 + netKick * 0.022
    }
    if (this.boatNet) {
      // Pivot cleanly on the starboard gunwale rail so rope lashings remain seated on the wood
      this.boatNet.rotation.x = Math.sin(this.elapsed * 1.55) * 0.042
      this.boatNet.rotation.z = Math.sin(this.elapsed * 1.15) * 0.012
      this.boatNet.position.y = 0.57 + Math.sin(this.elapsed * 1.4) * 0.004
    }
    if (this.boatWake) {
      const wakeStrength = THREE.MathUtils.clamp((Math.abs(this.state.boatSpeed) - 0.06) / (BOAT_MAX_FORWARD_SPEED * 0.85), 0, 1)
      this.boatWake.visible = wakeStrength > 0.02
      const stretch = 0.45 + wakeStrength * 0.95 + Math.sin(this.elapsed * 3.4) * 0.04 * wakeStrength
      const spread = 0.55 + wakeStrength * 0.65 + Math.cos(this.elapsed * 2.9) * 0.03 * wakeStrength
      const reverseFlip = this.state.boatSpeed < -0.1 ? -1 : 1
      this.boatWake.scale.set(spread, 1, stretch * reverseFlip)
      this.boatWake.position.set(0, 0.075, reverseFlip > 0 ? -2.35 : 2.35)
      const wakeOpacity = wakeStrength > 0.02 ? (0.06 + wakeStrength * 0.28) : 0
      for (let i = 0; i < this.boatWakeMaterials.length; i += 1) {
        this.boatWakeMaterials[i].opacity = i === 2 ? wakeOpacity * 0.65 : wakeOpacity
      }
    }
    void speedRatio

    const p = pos
    for (const entry of this.goatEntries) {
      const cycle = (this.elapsed * 0.34 + entry.phase) % (Math.PI * 2)
      // Three organic states: walk -> pause/look around -> graze
      const walkWeight = THREE.MathUtils.clamp((Math.sin(cycle) - 0.22) * 1.85, 0, 1)
      const grazingWeight = THREE.MathUtils.clamp((-Math.sin(cycle) - 0.22) * 1.85, 0, 1)
      entry.walkPhase += safeDt * 0.48 * walkWeight
      const gx = entry.cx + Math.cos(entry.walkPhase) * entry.rx
      const gz = entry.cz + Math.sin(entry.walkPhase * 1.25) * entry.rz
      entry.group.position.set(gx, 0, gz)
      if (walkWeight > 0.08) {
        const vx = -Math.sin(entry.walkPhase) * entry.rx
        const vz = Math.cos(entry.walkPhase * 1.25) * entry.rz * 1.25
        // Goat local head faces -Z, so facing velocity (vx, vz) uses atan2(-vx, -vz)
        const targetYaw = Math.atan2(-vx, -vz)
        const delta = Math.atan2(Math.sin(targetYaw - entry.group.rotation.y), Math.cos(targetYaw - entry.group.rotation.y))
        entry.group.rotation.y += delta * Math.min(1, safeDt * 3.5)
      }
      stepGoatRig(entry.group.userData.rig as GoatAnimRig | undefined, this.elapsed, entry.phase, grazingWeight, walkWeight)
      const goatPlayerDistance = Math.hypot(p.x - gx, p.z - gz)
      const goatAlert = THREE.MathUtils.clamp(1 - goatPlayerDistance / 4.2, 0, 1)
      const goatRig = entry.group.userData.rig as GoatAnimRig | undefined
      if (goatRig && goatAlert > 0) {
        const awayYaw = Math.atan2(gx - p.x, gz - p.z)
        goatRig.neckPivot.rotation.y += Math.sin(awayYaw - entry.group.rotation.y) * 0.32 * goatAlert
        goatRig.ears[0].rotation.z += 0.18 * goatAlert
        goatRig.ears[1].rotation.z -= 0.18 * goatAlert
        goatRig.tailPivot.rotation.z += Math.sin(this.elapsed * 4.2) * 0.12 * goatAlert
      }
    }

    // Asynchronous cattle grazing, slow pasture wandering, and calm look-around pauses
    for (const entry of this.cattleEntries) {
      const cycle = (this.elapsed * 0.21 + entry.phase) % (Math.PI * 2)
      const walkWeight = THREE.MathUtils.clamp((Math.sin(cycle) - 0.38) * 2.1, 0, 1)
      const grazingWeight = THREE.MathUtils.clamp((-Math.sin(cycle) - 0.1) * 1.6, 0, 1)
      entry.walkPhase += safeDt * 0.26 * walkWeight
      const cx = entry.cx + Math.cos(entry.walkPhase) * entry.rx
      const cz = entry.cz + Math.sin(entry.walkPhase * 0.9) * entry.rz
      entry.group.position.set(cx, 0, cz)
      if (walkWeight > 0.08) {
        const vx = -Math.sin(entry.walkPhase) * entry.rx
        const vz = Math.cos(entry.walkPhase * 0.9) * entry.rz * 0.9
        const targetYaw = Math.atan2(-vx, -vz)
        const delta = Math.atan2(Math.sin(targetYaw - entry.group.rotation.y), Math.cos(targetYaw - entry.group.rotation.y))
        entry.group.rotation.y += delta * Math.min(1, safeDt * 1.8)
      }
      stepCattleRig(entry.group.userData.rig as CattleAnimRig | undefined, this.elapsed, entry.phase, grazingWeight, walkWeight)
    }

    // Gentle soaring Nile egrets / ibises circling above the river and fields
    for (const bird of this.birdEntries) {
      const a = this.elapsed * bird.speed + bird.phase
      const bx = bird.cx + Math.cos(a) * bird.rx
      const bz = bird.cz + Math.sin(a) * bird.rz
      const by = bird.alt + Math.sin(a * 2.1 + bird.phase) * 0.55
      const vx = -Math.sin(a) * bird.rx
      const vz = Math.cos(a) * bird.rz
      bird.group.position.set(bx, by, bz)
      bird.group.rotation.y = Math.atan2(-vx, -vz)
      bird.group.rotation.z = THREE.MathUtils.clamp(Math.sin(a) * 0.09, -0.14, 0.14)
      stepBirdRig(bird.group.userData.rig as BirdAnimRig | undefined, this.elapsed, bird.phase)
    }

    // Subtle desert breeze swaying palm crowns and riverbank reeds
    for (let i = 0; i < this.palmCrowns.length; i += 1) {
      const crown = this.palmCrowns[i]
      crown.obj.rotation.z = Math.sin(this.elapsed * 0.85 + crown.phase) * 0.042
      crown.obj.rotation.x = Math.cos(this.elapsed * 0.65 + crown.phase * 1.3) * 0.032
    }
    for (let i = 0; i < this.reedClumps.length; i += 1) {
      const clump = this.reedClumps[i]
      clump.obj.rotation.z = Math.sin(this.elapsed * 1.35 + clump.phase) * 0.06
      clump.obj.rotation.x = Math.cos(this.elapsed * 1.05 + clump.phase * 0.8) * 0.035
    }

    // Smoothly animate Ancient Egyptian sluice gate lifting, windlass wheel rotation, and water surges
    const gateTarget = this.state.irrigationGatesOpen ? 1 : 0
    if (Math.abs(this.sluiceOpenAnim - gateTarget) > 0.001) {
      const stepAmt = Math.min(Math.abs(gateTarget - this.sluiceOpenAnim), safeDt * 1.15)
      this.sluiceOpenAnim += Math.sign(gateTarget - this.sluiceOpenAnim) * stepAmt
    } else {
      this.sluiceOpenAnim = gateTarget
    }
    const repairTarget = this.state.irrigationGatesOpen && this.state.irrigationCanalRepaired ? 1 : 0
    if (Math.abs(this.repairFlowAnim - repairTarget) > 0.001) {
      const stepAmt = Math.min(Math.abs(repairTarget - this.repairFlowAnim), safeDt * 1.05)
      this.repairFlowAnim += Math.sign(repairTarget - this.repairFlowAnim) * stepAmt
    } else {
      this.repairFlowAnim = repairTarget
    }
    if (this.sluiceRig) {
      stepSluiceGateRig(this.sluiceRig, this.sluiceOpenAnim, this.elapsed)
    }
    if (this.feederFlowMesh && this.midFlowMesh) {
      const feederT = THREE.MathUtils.clamp((this.sluiceOpenAnim - 0.08) / 0.48, 0, 1)
      const midT = THREE.MathUtils.clamp((this.sluiceOpenAnim - 0.56) / 0.44, 0, 1)
      const feederLen = Math.max(0.05, feederT * 3.11)
      this.feederFlowMesh.visible = feederT > 0.02
      this.feederFlowMesh.scale.y = feederLen / 3.11
      this.feederFlowMesh.position.z = 5.80 - feederLen * 0.5
      const midLen = Math.max(0.05, midT * 4.96)
      this.midFlowMesh.visible = midT > 0.02
      this.midFlowMesh.scale.x = midLen / 4.96
      this.midFlowMesh.position.x = -18.66 + midLen * 0.5
    }
    if (this.repairedFlowWater) {
      const repT = this.repairFlowAnim
      const repLen = Math.max(0.05, repT * 3.40)
      this.repairedFlowWater.scale.x = repLen / 3.40
      this.repairedFlowWater.position.x = -13.70 + repLen * 0.5
    }
    if (this.breachPuddle) {
      this.breachPuddle.visible = this.state.irrigationGatesOpen && !this.state.irrigationCanalRepaired && this.sluiceOpenAnim > 0.55
    }
    for (let i = 0; i < this.flowStreaks.length; i += 1) {
      const s = this.flowStreaks[i]
      const active =
        s.gateReq === 'always'
          ? true
          : s.gateReq === 'routed'
            ? s.axis === 'z'
              ? this.sluiceOpenAnim > 0.50
              : this.sluiceOpenAnim > 0.85
            : this.repairFlowAnim > 0.55
      s.mesh.visible = active
      if (active) {
        const u = (this.elapsed * s.speed + s.phase) % 1
        const offset = s.start + u * s.span * s.dir
        if (s.axis === 'z') s.mesh.position.z = offset
        else s.mesh.position.x = offset
      }
    }

    const sdx = p.x - ECONOMY_SCRIBE_POS.x
    const sdz = p.z - ECONOMY_SCRIBE_POS.z
    const scribeDist = Math.hypot(sdx, sdz)
    const lookWorldYaw = Math.atan2(sdx, sdz)
    const lookDelta = Math.atan2(
      Math.sin(lookWorldYaw - this.scribeGroup.rotation.y),
      Math.cos(lookWorldYaw - this.scribeGroup.rotation.y),
    )
    stepScribeRig(
      this.scribeGroup.userData.rig as ScribeAnimRig | undefined,
      this.elapsed,
      dt,
      scribeDist,
      this.state.missingRecordCollected || this.state.scribeConfirmed,
      lookDelta,
      this.scribeHandoverPhase === 'examining',
    )

    if (this.stewardSpeakTimer > 0) {
      this.stewardSpeakTimer = Math.max(0, this.stewardSpeakTimer - safeDt)
    }
    if (this.stewardGroup) {
      const adx = p.x - ECONOMY_STEWARD_POS.x
      const adz = p.z - ECONOMY_STEWARD_POS.z
      const stewardDist = Math.hypot(adx, adz)
      const stewardLookWorld = Math.atan2(adx, adz)
      const stewardLookDelta = Math.atan2(
        Math.sin(stewardLookWorld - this.stewardGroup.rotation.y),
        Math.cos(stewardLookWorld - this.stewardGroup.rotation.y),
      )
      stepStewardRig(
        this.stewardGroup.userData.rig as StewardAnimRig | undefined,
        this.elapsed,
        dt,
        stewardDist,
        this.stewardSpeaking || this.stewardSpeakTimer > 0,
        stewardLookDelta,
      )
    }

    if (this.scribeBeacon) {
      const scribeBriefingActive = !this.activities.has('scribe-briefing') && this.isStationAvailable('scribe-briefing')
      const scribeConfirmActive =
        !this.activities.has('scribe-confirm')
        && this.isStationAvailable('scribe-confirm')
        && this.scribeHandoverPhase === 'idle'
      this.scribeBeacon.visible = scribeBriefingActive || scribeConfirmActive
      if (this.scribeBeacon.visible) {
        this.scribeBeacon.position.y = 2.38 + Math.sin(this.elapsed * 3.1) * 0.08
        this.scribeBeacon.rotation.y = this.elapsed * 1.4
      }
    }
    if (this.stewardBeacon) {
      this.stewardBeacon.visible = !this.activities.has('state-role') && this.isStationAvailable('state-role')
      if (this.stewardBeacon.visible) {
        this.stewardBeacon.position.y = 2.38 + Math.sin(this.elapsed * 3.1 + 0.8) * 0.08
        this.stewardBeacon.rotation.y = -this.elapsed * 1.4
      }
    }

    // Staged physical handover: player gives register -> Scribe inspects -> Scribe returns it -> mission completes
    if (
      this.scribeHandoverPhase === 'giving'
      || this.scribeHandoverPhase === 'examining'
      || this.scribeHandoverPhase === 'returning'
    ) {
      this.scribeHandoverTimer += safeDt
      this.handoverScroll.visible = true
      const playerAnchor = this.tempHandoverStart.set(p.x, p.y + 1.15, p.z)
      const scribeAnchor = this.tempHandoverEnd.set(
        ECONOMY_SCRIBE_POS.x + Math.sin(this.scribeGroup.rotation.y) * 0.42,
        ECONOMY_SCRIBE_POS.y + 1.18,
        ECONOMY_SCRIBE_POS.z + Math.cos(this.scribeGroup.rotation.y) * 0.42,
      )
      if (this.scribeHandoverTimer < 1.1) {
        this.scribeHandoverPhase = 'giving'
        const u = THREE.MathUtils.clamp(this.scribeHandoverTimer / 1.1, 0, 1)
        const ease = u * u * (3 - 2 * u)
        this.handoverScroll.position.lerpVectors(playerAnchor, scribeAnchor, ease)
        this.handoverScroll.position.y += Math.sin(u * Math.PI) * 0.28
        this.handoverScroll.rotation.set(0.2, this.elapsed * 2.2, 0)
      } else if (this.scribeHandoverTimer < 3.1) {
        this.scribeHandoverPhase = 'examining'
        const local = this.scribeHandoverTimer - 1.1
        this.handoverScroll.position.copy(scribeAnchor)
        this.handoverScroll.position.y += 0.05 + Math.sin(local * 3.2) * 0.03
        this.handoverScroll.rotation.set(-0.35 + Math.sin(local * 2.1) * 0.08, this.scribeGroup.rotation.y + Math.PI * 0.5, 0)
      } else if (this.scribeHandoverTimer < 4.3) {
        this.scribeHandoverPhase = 'returning'
        const u = THREE.MathUtils.clamp((this.scribeHandoverTimer - 3.1) / 1.2, 0, 1)
        const ease = u * u * (3 - 2 * u)
        this.handoverScroll.position.lerpVectors(scribeAnchor, playerAnchor, ease)
        this.handoverScroll.position.y += Math.sin(u * Math.PI) * 0.26
        this.handoverScroll.rotation.set(0.15, this.elapsed * -1.8, 0)
      } else {
        this.handoverScroll.visible = false
        this.scribeHandoverPhase = 'complete'
        this.state.scribeConfirmed = true
        this.completeActivity('scribe-confirm')
        this.pendingScribeCompletion = true
        this.emitProgress()
      }
    }

    for (const [id, marker] of this.stationMarkers) {
      marker.visible = !this.activities.has(id) && this.isStationAvailable(id)
      marker.rotation.y = this.elapsed * 0.65
      if (id === 'irrigation') {
        if (!this.state.irrigationGatesOpen) {
          marker.position.x = -16.15
          marker.position.z = 6.0
        } else {
          marker.position.x = -12.0
          marker.position.z = 3.98
        }
      }
      const baseY = id === 'hidden-chamber' && this.state.chamberOpen ? -2.92 : 0.06
      marker.position.y = baseY + Math.sin(this.elapsed * 2.2) * 0.04
    }
    for (const record of ECONOMY_EVIDENCE) {
      const marker = this.scene.getObjectByName(`economy-evidence-${record.id}`)
      if (marker) {
        marker.visible = !this.collected.has(record.id) && this.isEvidenceAvailable(record.id)
        marker.rotation.y = -this.elapsed * 0.9
      }
    }
    if (!this.returnOpen) this.returnGlow.emissiveIntensity = 1.15 + Math.sin(this.elapsed * 3) * 0.18
    if (this.returnOpen && this.returnGatewayCollider.active !== false) {
      this.returnAngle = advanceEconomyGatewayOpening(this.returnAngle, dt)
      this.leftDoorPivot.rotation.y = -this.returnAngle
      this.rightDoorPivot.rotation.y = this.returnAngle
      if (this.returnAngle > 1.34) {
        this.returnAngle = 1.35
        this.returnGatewayCollider.active = false
        this.returnCompletion?.()
        this.returnCompletion = undefined
      }
    }
    const portalProgress = this.returnOpen ? THREE.MathUtils.smoothstep(this.returnAngle, 0.02, 1.35) : 0
    this.returnPortalMaterial.opacity = 0.56 * portalProgress
    this.returnPortalRimMaterial.opacity = portalProgress * (0.76 + 0.06 * Math.sin(this.elapsed * 2.4))
    this.returnPortalRimMaterial.emissiveIntensity = 0.85 + 0.18 * Math.sin(this.elapsed * 2.4)
  }
  render(): void {
    this.skyDome.position.copy(this.camera.position)
    this.renderer.render(this.scene, this.camera)
  }

  getHudState(): WorldHudState {
    const p = this.getPlayerWorldPos()
    const next = ECONOMY_ACTIVITY_IDS.find(id => !this.activities.has(id))
    const nearbyActivity =
      this.mountedTransport === 'boat' && next === 'boat-transport'
        ? { id: next, label: this.activityLabel(next), completed: false as const }
        : next && this.isStationAvailable(next) && this.isNearActivity(next)
          ? { id: next, label: this.activityLabel(next), completed: false as const }
          : undefined
    const finished = this.isWorldComplete()
    const playerMap = projectEconomyPoint(p.x, p.z)
    const boatMap = projectEconomyPoint(this.boat.position.x, this.boat.position.z)
    const donkeyMap = projectEconomyPoint(this.donkeys.position.x, this.donkeys.position.z)
    const evidencePins = ECONOMY_EVIDENCE.map(record => {
      const pt = projectEconomyPoint(record.position.x, record.position.z)
      return { id: record.id, x: pt.x, z: pt.z, collected: this.collected.has(record.id) }
    })
    return {
      world: 'economy',
      identity: 'الاقتصاد / ECONOMY',
      objective: finished
        ? 'اكتمل سجل الزراعة. عد إلى الأرشيف لتسجيل القرينة النهائية.'
        : next
          ? stationInfo[next].label
          : 'اجمع القرائن المتبقية في العالم لفتح بوابة العودة.',
      zone:
        p.x < -10
          ? 'قنوات الري والحقول'
          : p.x > 12
            ? 'النيل والمرفأ'
            : p.z < -10
              ? 'السوق ومبنى الإدارة'
              : 'القرية ومخزن الحبوب',
      nearbyEvidence: this.mountedTransport ? undefined : this.getNearbyEvidence(),
      nearbyActivity,
      nearbyGateway: this.isNearReturn()
        ? (finished ? 'العودة إلى الأرشيف' : 'بوابة العودة مغلقة حتى اكتمال المهام والقرائن')
        : undefined,
      progress: this.activities.size,
      total: ECONOMY_ACTIVITY_IDS.length,
      collected: [...this.collected],
      archiveControls: false,
      map: {
        x: playerMap.x,
        z: playerMap.z,
        yaw: this.controller.playerYaw,
        cameraMode: this.controller.cameraMode,
        progress: this.activities.size,
        total: ECONOMY_ACTIVITY_IDS.length,
        evidencePins,
        dynamicMarkers: [
          { id: 'economy-boat', x: boatMap.x, z: boatMap.z, active: this.state.boatCargoLoaded || this.state.boatDocked || Math.abs(this.state.boatSpeed) > 0.05 },
          { id: 'economy-donkeys', x: donkeyMap.x, z: donkeyMap.z, active: this.state.donkeyCargoLoaded || this.state.caravanArrived },
        ],
        nextTarget: this.getNextMapTarget(next, finished),
      },
    }
  }

  private getNextMapTarget(
    next: EconomyActivityId | undefined,
    finished: boolean,
  ): NonNullable<WorldHudState['map']>['nextTarget'] {
    const project = (wx: number, wz: number) => projectEconomyPoint(wx, wz)
    if (finished) {
      return { ...project(0, 13), label: 'بوابة العودة للأرشيف', kind: 'gate' }
    }
    const pendingEvidence = ECONOMY_EVIDENCE.find(
      record => !this.collected.has(record.id) && this.isEvidenceAvailable(record.id),
    )
    if (!next) {
      if (pendingEvidence) {
        return { ...project(pendingEvidence.position.x, pendingEvidence.position.z), label: pendingEvidence.title, kind: 'evidence' }
      }
      return { ...project(0, 13), label: 'بوابة العودة للأرشيف', kind: 'gate' }
    }
    if (next === 'scribe-briefing') return { ...project(ECONOMY_SCRIBE_POS.x, ECONOMY_SCRIBE_POS.z), label: 'الكاتب (بدء التحقيق)', kind: 'npc' }
    if (next === 'irrigation') {
      return !this.state.irrigationGatesOpen
        ? { ...project(-18, 6), label: 'فتح بوابة القناة', kind: 'station' }
        : { ...project(-12, 2), label: 'إصلاح القناة', kind: 'station' }
    }
    if (next === 'sowing') {
      const id = PLOT_IDS.find(plot => !this.state.plantedPlots.includes(plot))
      const pt = id ? this.plantedPlotPositions.get(id)! : stationInfo.sowing.position
      return { ...project(pt.x, pt.z), label: 'حقول البذر', kind: 'station' }
    }
    if (next === 'harvest') {
      const id = HARVEST_IDS.find(section => !this.state.harvestedSections.includes(section))
      const pt = id ? this.harvestPositions.get(id)! : stationInfo.harvest.position
      return { ...project(pt.x, pt.z), label: 'حصاد القمح', kind: 'station' }
    }
    if (next === 'fishing') return { ...project(19, 10), label: 'مصيد النيل', kind: 'station' }
    if (next === 'boat-transport') {
      if (!this.state.boatCargoLoaded) return { ...project(19.0, 14.5), label: 'تحميل القارب', kind: 'station' }
      if (!this.state.boatDocked) return { ...project(BOAT_DOCK_POS.x, BOAT_DOCK_POS.z), label: 'مرسى قناة السوق', kind: 'station' }
      return { ...project(BOAT_UNLOAD_PIER.x, BOAT_UNLOAD_PIER.z), label: 'تفريغ المرفأ الشرقي', kind: 'station' }
    }
    if (next === 'donkey-transport') {
      if (!this.state.donkeyCargoLoaded) return { ...project(4, 4), label: 'تحميل قافلة الحمير', kind: 'station' }
      if (!this.state.caravanArrived) return { ...project(this.donkeys.position.x, this.donkeys.position.z), label: 'مسار القافلة', kind: 'station' }
      return { ...project(4, -12), label: 'تفريغ بالسوق', kind: 'station' }
    }
    if (next === 'market-trade') return { ...project(1.5, -12.2), label: 'السوق والميزان', kind: 'station' }
    if (next === 'state-role') return { ...project(ECONOMY_STEWARD_POS.x, ECONOMY_STEWARD_POS.z), label: 'المشرف الزراعي (خريطة الزراعة)', kind: 'npc' }
    if (next === 'record-comparison') {
      if (!this.state.oldRecordViewed) return { ...project(-22.5, -18), label: 'سجل السوق القديم', kind: 'station' }
      if (!this.state.stateRecordViewed) return { ...project(-17.5, -18), label: 'سجل الدولة', kind: 'station' }
      return { ...project(-20, -23), label: 'مطابقة السجلين', kind: 'station' }
    }
    if (next === 'hidden-chamber') {
      if (!this.state.mechanismActivated) return { ...project(8, 4.5), label: 'آلية الأرضية', kind: 'station' }
      if (!this.state.chamberEntered) return { ...project(8, 6.2), label: 'مدخل الحجرة الخفية', kind: 'station' }
      return { ...project(8, 8), label: 'سجل الزراعة المفقود', kind: 'evidence' }
    }
    return { ...project(ECONOMY_SCRIBE_POS.x, ECONOMY_SCRIBE_POS.z), label: 'سلّم السجل للكاتب', kind: 'npc' }
  }

  consumeInteraction(): WorldInteraction | undefined {
    if (this.mountedTransport) {
      if (this.input.consume('interact') || this.input.consume('dash')) {
        if (this.mountedTransport === 'boat') {
          this.dismountBoatSafely()
        } else {
          this.dismountTransport(this.controller.player.getWorldPosition(new THREE.Vector3()), this.controller.playerYaw)
        }
      }
      return undefined
    }
    if (this.inputLocked) return undefined
    if (this.pendingScribeCompletion) {
      this.pendingScribeCompletion = false
      return { type: 'economy-activity', activityId: 'scribe-confirm' }
    }
    const p = this.controller.player.position
    if (
      this.returnOpen
      && this.returnGatewayCollider.active === false
      && Math.abs(p.x) <= 1.9
      && p.z >= 12.25
      && p.z <= 13.65
    ) {
      return { type: 'return-to-archive' }
    }
    if (!this.input.consume('interact') && !this.input.consume('dash')) return undefined
    const clue = this.getNearbyEvidence()
    if (clue) return { type: 'evidence', evidenceId: clue.id }
    const next = ECONOMY_ACTIVITY_IDS.find(id => !this.activities.has(id))
    if (next && this.isStationAvailable(next)) {
      if (next === 'irrigation') {
        this.handleIrrigationInteraction()
        return this.state.irrigationGatesOpen && this.state.irrigationCanalRepaired
          ? { type: 'economy-activity', activityId: next }
          : undefined
      }
      if (next === 'sowing') {
        this.handleSowingInteraction()
        return this.state.plantedPlots.length === PLOT_IDS.length ? { type: 'economy-activity', activityId: next } : undefined
      }
      if (next === 'harvest') {
        this.handleHarvestInteraction()
        return this.state.harvestedSections.length === HARVEST_IDS.length ? { type: 'economy-activity', activityId: next } : undefined
      }
      if (next === 'scribe-briefing' && this.isNearActivity(next)) return { type: 'economy-briefing' }
      if (next === 'fishing') {
        this.handleFishingInteraction()
        return this.state.fishCaught > 0 ? { type: 'economy-activity', activityId: next } : undefined
      }
      if (next === 'boat-transport') {
        this.handleBoatInteraction()
        return this.state.boatUnloaded ? { type: 'economy-activity', activityId: next } : undefined
      }
      if (next === 'donkey-transport') {
        this.handleDonkeyInteraction()
        return this.state.donkeyUnloaded ? { type: 'economy-activity', activityId: next } : undefined
      }
      if (next === 'market-trade') {
        this.handleMarketInteraction()
        return this.state.tradeCompleted ? { type: 'economy-activity', activityId: next } : undefined
      }
      if (next === 'state-role') {
        if (!this.isNearActivity(next)) return undefined
        this.handleAdministrationInteraction()
        return { type: 'economy-steward-map' }
      }
      if (next === 'record-comparison') {
        this.handleComparisonInteraction()
        return this.state.discrepancyIdentified ? { type: 'economy-activity', activityId: next } : undefined
      }
      if (next === 'hidden-chamber') {
        this.handleChamberInteraction()
        return this.state.missingRecordCollected ? { type: 'economy-activity', activityId: next } : undefined
      }
      if (next === 'scribe-confirm') {
        this.handleScribeInteraction()
        return undefined
      }
      if (this.isNearActivity(next)) return { type: 'economy-activity', activityId: next }
    }
    if (this.isNearReturn() && this.isWorldComplete()) {
      this.returnOpen = true
      return { type: 'return-to-archive' }
    }
    return undefined
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    if (this.controller.player.parent === this.scene) this.controller.detach()
    this.returnGatewayCollider.active = false
    const geometries = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()
    for (const root of this.owned) {
      root.traverse(object => {
        const mesh = object as THREE.Mesh
        if (mesh.geometry) geometries.add(mesh.geometry)
        const list = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : []
        for (const material of list) materials.add(material)
      })
    }
    for (const root of this.owned) root.parent?.remove(root)
    this.scene.clear()
    this.owned.length = 0
    this.colliders.length = 0
    for (const geometry of geometries) geometry.dispose()
    for (const material of materials) material.dispose()
    for (const disposable of this.disposables) disposable.dispose()
    this.disposables.length = 0
    this.visualRes.dispose()
  }

  private emitProgress(): void {
    const p = this.getPlayerWorldPos()
    this.onProgress?.({
      collected: [...this.collected],
      activities: [...this.activities],
      state: this.getActivityState(),
      playerPose: { x: p.x, y: p.y, z: p.z, yaw: this.controller.playerYaw },
    })
  }
  private isNearBoat(): boolean {
    const p = this.controller.player.position
    const nearActualBoat = Math.hypot(p.x - this.state.boatPosX, p.z - this.state.boatPosZ) < 5.2
    const nearStartBerth = Math.hypot(p.x - 19.0, p.z - 14.5) < 3.6 && Math.hypot(this.state.boatPosX - BOAT_START_POS.x, this.state.boatPosZ - BOAT_START_POS.z) < 6.5
    return nearActualBoat || nearStartBerth
  }
  private isNearUnloadDock(): boolean {
    const p = this.controller.player.position
    return Math.hypot(p.x - BOAT_UNLOAD_PIER.x, p.z - BOAT_UNLOAD_PIER.z) < 4.5 || Math.hypot(p.x - 4, p.z + 12) < 4.5
  }
  private isNearActivity(id: EconomyActivityId): boolean {
    const p = this.controller.player.position
    if (id === 'record-comparison') return Math.hypot(p.x + 20, p.z + 23) < 6
    if (id === 'hidden-chamber') return Math.hypot(p.x - 8, p.z - 8) < 6 || Math.hypot(p.x - 8, p.z - 4.5) < 6
    if (id === 'irrigation') return Math.hypot(p.x + 18, p.z - 6) < 4.5 || Math.hypot(p.x + 12, p.z - 2) < 4.5
    if (id === 'fishing') return this.isNearFishing()
    if (id === 'boat-transport') return this.isNearBoat() || this.isNearUnloadDock()
    if (id === 'donkey-transport') return Math.hypot(p.x - 4, p.z - 4) < 4.5 || Math.hypot(p.x - 4, p.z + 12) < 4.5
    if (id === 'state-role') {
      return Math.hypot(p.x - ECONOMY_STEWARD_POS.x, p.z - ECONOMY_STEWARD_POS.z) < 4.5
        || Math.hypot(p.x + 20, p.z + 16) < 4.5
    }
    return Math.hypot(p.x - stationInfo[id].position.x, p.z - stationInfo[id].position.z) < 4.5
  }
  private activityLabel(id: EconomyActivityId): string {
    if (id === 'irrigation') {
      const p = this.controller.player.position
      if (Math.hypot(p.x + 18, p.z - 6) < 4.5)
        return this.state.irrigationGatesOpen ? 'أغلق بوابة القناة أو تابع إلى الجزء المتضرر' : 'افتح بوابة القناة لتوجيه الماء'
      return 'أصلح الجزء المتضرر من القناة'
    }
    if (id === 'sowing') return `ازرع الأخاديد المحددة (${this.state.plantedPlots.length}/${PLOT_IDS.length})`
    if (id === 'harvest') return `احصد أقسام الحقل (${this.state.harvestedSections.length}/${HARVEST_IDS.length})`
    if (id === 'fishing') return this.state.fishingStarted ? 'اسحب الشبكة — الصيد جاهز' : 'جهّز الشبكة وألقها في النيل'
    if (id === 'market-trade') {
      if (!this.state.grainWeighed) return `زِن الحبوب (${this.state.marketGrain})`
      if (!this.state.fishExchanged) return `بادل السمك (${this.state.marketFish})`
      return 'ثبّت نتيجة التبادل في سجل السوق'
    }
    if (id === 'state-role') return 'استمع إلى شرح المشرف عند خريطة الزراعة'
    if (id === 'record-comparison')
      return !this.state.oldRecordViewed
        ? 'افحص سجل السوق القديم'
        : !this.state.stateRecordViewed
          ? 'افحص سجل الدولة الزراعي'
          : 'حدد فرق الكمية بين السجلين'
    if (id === 'hidden-chamber')
      return !this.state.mechanismActivated
        ? 'اكتشف آلية الأرضية قرب المخزن'
        : !this.state.chamberEntered
          ? 'انزل عبر الدرج إلى الحجرة'
          : !this.state.missingRecordCollected
            ? 'ابحث عن سجل الزراعة داخل الحجرة'
            : 'تأكيد العثور على سجل الزراعة المفقود'
    if (id === 'scribe-confirm') {
      if (this.scribeHandoverPhase === 'giving') return 'تُسلِّم السجل إلى الكاتب…'
      if (this.scribeHandoverPhase === 'examining') return 'يعاين الكاتب سجل الزراعة وأختامه…'
      if (this.scribeHandoverPhase === 'returning') return 'يُعيد الكاتب السجل إليك بعد اعتماده…'
      return 'سلّم سجل الزراعة إلى الكاتب'
    }
    if (id === 'boat-transport') {
      if (!this.state.boatCargoLoaded && !this.state.boatUnloaded) return 'حمّل الحبوب والسمك على القارب'
      if (this.mountedTransport === 'boat') {
        if (this.state.boatDocked) return 'تم رسوّ القارب أمام الرصيف — اضغط E للنزول'
        if (isBoatInDockZone(this.state.boatPosX, this.state.boatPosZ)) {
          if (!isBoatAlignedWithDock(this.state.boatHeading)) return 'عدّل توجيه القارب نحو الرصيف الغربي'
          if (Math.abs(this.state.boatSpeed) > BOAT_DOCK_MAX_SPEED) return 'خفّف سرعة القارب لإتمام الرسوّ'
          return 'ابتعد عن جدار القناة لإتمام الرسوّ'
        }
        return 'أبحر بـ W/S/A/D شمالًا ثم غربًا إلى مرسى قناة السوق (E للنزول)'
      }
      if (!this.state.boatDocked && !this.state.boatUnloaded) return 'اركب القارب وأبحر به إلى مرسى قناة السوق'
      if (!this.state.boatUnloaded) return 'أفرغ حمولة القارب في السوق'
    }
    if (id === 'donkey-transport') {
      if (!this.state.donkeyCargoLoaded) return 'حمّل الحمير بالحزمة المتبقية'
      if (!this.state.caravanArrived) return 'سر مع قافلة الحمير إلى السوق'
      if (!this.state.donkeyUnloaded) return 'أفرغ حمولة القافلة في السوق'
    }
    return stationInfo[id].label
  }
  private handleIrrigationInteraction(): void {
    const p = this.controller.player.position
    if (Math.hypot(p.x + 18, p.z - 6) < 3.5 && !this.state.irrigationCanalRepaired) {
      this.state.irrigationGatesOpen = !this.state.irrigationGatesOpen
      this.applyVisualState()
      this.emitProgress()
      return
    }
    if (this.state.irrigationGatesOpen && !this.state.irrigationCanalRepaired && Math.hypot(p.x + 12, p.z - 2) < 3.5) {
      this.state.irrigationCanalRepaired = true
      this.applyVisualState()
      this.emitProgress()
    }
  }
  private handleSowingInteraction(): void {
    const p = this.controller.player.position
    const id = PLOT_IDS.find(
      plot =>
        !this.state.plantedPlots.includes(plot) &&
        Math.hypot(p.x - this.plantedPlotPositions.get(plot)!.x, p.z - this.plantedPlotPositions.get(plot)!.z) < 2.3,
    )
    if (!id) return
    this.state.plantedPlots = [...this.state.plantedPlots, id]
    this.plantedPlots.get(id)!.visible = true
    this.emitProgress()
  }
  private handleHarvestInteraction(): void {
    const p = this.controller.player.position
    const id = HARVEST_IDS.find(
      section =>
        !this.state.harvestedSections.includes(section) &&
        Math.hypot(p.x - this.harvestPositions.get(section)!.x, p.z - this.harvestPositions.get(section)!.z) < 2.3,
    )
    if (!id) return
    this.state.harvestedSections = [...this.state.harvestedSections, id]
    this.state.produce += 1
    this.harvestSections.get(id)!.visible = false
    this.emitProgress()
  }
  private handleFishingInteraction(): void {
    if (!this.isNearFishing()) return
    this.fishingNetSwayImpulse = 1
    if (!this.state.fishingStarted) {
      this.state.fishingStarted = true
      this.fishingNet.visible = true
      this.emitProgress()
      return
    }
    this.state.fishingStarted = false
    this.state.fishCaught = Math.max(this.state.fishCaught, 3)
    this.fishBasket.visible = true
    this.emitProgress()
  }
  private handleBoatInteraction(): void {
    const nearBoat = this.isNearBoat()
    const nearUnloadDock = this.isNearUnloadDock()
    if (
      !this.state.boatUnloaded
      && !this.state.boatCargoLoaded
      && nearBoat
      && this.state.produce > 0
      && this.state.fishCaught > 0
    ) {
      this.state.boatCargoLoaded = true
      this.state.boatCargoProduce = Math.min(1, this.state.produce)
      this.state.boatCargoFish = this.state.fishCaught
      this.state.produce -= this.state.boatCargoProduce
      this.state.fishCaught = 0
      this.boatCargo.visible = true
      this.fishBasket.visible = false
      this.emitProgress()
      return
    }
    if (this.state.boatDocked && !this.state.boatUnloaded && nearUnloadDock) {
      this.state.boatUnloaded = true
      this.state.boatCargoLoaded = false
      this.state.boatArrived = true
      this.state.boatSpeed = 0
      this.state.marketGrain += this.state.boatCargoProduce
      this.state.marketFish += this.state.boatCargoFish
      this.state.boatCargoProduce = 0
      this.state.boatCargoFish = 0
      this.boatCargo.visible = false
      this.applyVisualState()
      this.emitProgress()
      return
    }
    if (this.state.boatCargoLoaded && !this.state.boatUnloaded && nearBoat) {
      this.mountTransport('boat', BOAT_SEAT_LOCAL)
      this.controller.setYaw(this.state.boatHeading)
      this.controller.player.rotation.y = 0
      this.emitProgress()
    }
  }
  private handleDonkeyInteraction(): void {
    const p = this.controller.player.position
    const nearDonkeys = Math.hypot(p.x - 4, p.z - 4) < 4.5
    const nearMarket = Math.hypot(p.x - 4, p.z + 12) < 4.5
    if (!this.state.donkeyUnloaded && !this.state.donkeyCargoLoaded && nearDonkeys && this.state.produce > 0) {
      this.state.donkeyCargoLoaded = true
      this.state.donkeyCargoProduce = this.state.produce
      this.state.produce = 0
      this.donkeyCargo.visible = true
      this.emitProgress()
      return
    }
    if (this.state.donkeyCargoLoaded && !this.state.caravanArrived && nearDonkeys) {
      this.mountTransport('donkeys', DONKEY_SEAT_LOCAL)
      this.state.caravanJourneyProgress = Math.max(this.state.caravanJourneyProgress, 0.01)
      this.emitProgress()
      return
    }
    if (this.state.caravanArrived && !this.state.donkeyUnloaded && nearMarket) {
      this.state.donkeyUnloaded = true
      this.state.donkeyCargoLoaded = false
      this.state.marketGrain += this.state.donkeyCargoProduce
      this.state.donkeyCargoProduce = 0
      this.donkeyCargo.visible = false
      this.applyVisualState()
      this.emitProgress()
    }
  }
  private isNearFishing(): boolean {
    const p = this.controller.player.position
    return Math.hypot(p.x - 19, p.z - 10) < 4.5
  }
  private handleMarketInteraction(): void {
    if (!this.isNearActivity('market-trade')) return
    if (!this.state.grainWeighed && this.state.marketGrain > 0) {
      this.state.grainWeighed = true
      this.marketScale.rotation.z = -0.18
      this.emitProgress()
      return
    }
    if (this.state.grainWeighed && !this.state.fishExchanged && this.state.marketFish > 0) {
      this.state.fishExchanged = true
      this.state.marketFish = 0
      this.applyVisualState()
      this.emitProgress()
      return
    }
    if (this.state.grainWeighed && this.state.fishExchanged) {
      this.state.tradeCompleted = true
      this.applyVisualState()
      this.emitProgress()
    }
  }
  private handleAdministrationInteraction(): void {
    if (!this.isNearActivity('state-role')) return
    this.state.stateAdminInspected = true
    this.state.stateMapExamined = true
    this.stewardSpeakTimer = 6.0
    this.administrationMap.rotation.y = 0
    this.emitProgress()
  }
  private handleComparisonInteraction(): void {
    const p = this.controller.player.position
    if (!this.isNearActivity('record-comparison')) return
    if (!this.state.oldRecordViewed && Math.hypot(p.x + 22.5, p.z + 18) < 4.5) {
      this.state.oldRecordViewed = true
      this.oldRecord.visible = true
      this.emitProgress()
      return
    }
    if (!this.state.stateRecordViewed && Math.hypot(p.x + 17.5, p.z + 18) < 4.5) {
      this.state.stateRecordViewed = true
      this.stateRecord.visible = true
      this.emitProgress()
      return
    }
    if (this.state.oldRecordViewed && this.state.stateRecordViewed) {
      this.state.discrepancyIdentified = true
      this.emitProgress()
    }
  }
  private handleChamberInteraction(): void {
    const p = this.controller.player.position
    if (!this.state.mechanismActivated && Math.hypot(p.x - 8, p.z - 4.5) < 4.5) {
      this.state.mechanismActivated = true
      this.state.chamberOpen = true
      this.applyVisualState()
      this.emitProgress()
      return
    }
    if (this.state.chamberOpen && p.y < -1.0 && p.x > 5 && p.x < 11 && p.z > 5 && p.z < 12) {
      this.state.chamberEntered = true
      this.applyVisualState()
      this.emitProgress()
    }
  }
  private handleScribeInteraction(): void {
    if (
      this.scribeHandoverPhase === 'idle'
      && this.isNearActivity('scribe-confirm')
      && this.state.missingRecordCollected
    ) {
      this.scribeHandoverPhase = 'giving'
      this.scribeHandoverTimer = 0
      this.emitProgress()
    }
  }
  private stepBoatControls(dt: number): void {
    const safeDt = Math.max(0, Math.min(dt, 0.1))
    const prevDocked = this.state.boatDocked
    let stateChanged = false

    if (this.mountedTransport === 'boat' && !this.inputLocked) {
      const throttle = THREE.MathUtils.clamp(this.input.move.y, -1, 1)
      const steer = THREE.MathUtils.clamp(this.input.move.x, -1, 1)

      if (throttle > 0.02) {
        const accel = this.state.boatSpeed < 0 ? BOAT_BRAKE_DECEL : BOAT_ACCEL_FORWARD
        this.state.boatSpeed = Math.min(BOAT_MAX_FORWARD_SPEED, this.state.boatSpeed + accel * throttle * safeDt)
      } else if (throttle < -0.02) {
        const decel = this.state.boatSpeed > 0 ? BOAT_BRAKE_DECEL : BOAT_ACCEL_REVERSE
        this.state.boatSpeed = Math.max(-BOAT_MAX_REVERSE_SPEED, this.state.boatSpeed + decel * throttle * safeDt)
      } else {
        const drag = Math.exp(-BOAT_WATER_DRAG * safeDt)
        this.state.boatSpeed *= drag
        if (Math.abs(this.state.boatSpeed) < 0.015) this.state.boatSpeed = 0
      }

      const speedFactor = Math.min(1, Math.abs(this.state.boatSpeed) / (BOAT_MAX_FORWARD_SPEED * 0.5))
      const turnAuthority = THREE.MathUtils.lerp(BOAT_IDLE_TURN_FACTOR, 1, speedFactor)
      const targetAngularVel = -steer * BOAT_TURN_RATE * turnAuthority
      const turnLerp = 1 - Math.exp(-BOAT_TURN_ACCEL * safeDt)
      this.boatAngularVelocity += (targetAngularVel - this.boatAngularVelocity) * turnLerp
      if (Math.abs(this.boatAngularVelocity) < 0.002 && Math.abs(steer) < 0.02) this.boatAngularVelocity = 0
      const prevHeading = this.state.boatHeading
      this.state.boatHeading = normalizeBoatAngle(this.state.boatHeading + this.boatAngularVelocity * safeDt)
      const headingDelta = normalizeBoatAngle(this.state.boatHeading - prevHeading)
      if (Math.abs(headingDelta) > 1e-6) {
        this.controller.rotateViewYaw(headingDelta)
      }
    } else {
      // Unmounted or locked: natural water drag slows boat smoothly until parked
      this.boatAngularVelocity *= Math.exp(-5 * safeDt)
      if (Math.abs(this.boatAngularVelocity) < 0.002) this.boatAngularVelocity = 0
      if (Math.abs(this.state.boatSpeed) > 0) {
        this.state.boatSpeed *= Math.exp(-BOAT_WATER_DRAG * 1.6 * safeDt)
        if (Math.abs(this.state.boatSpeed) < 0.015) this.state.boatSpeed = 0
      }
    }

    const nx = this.state.boatPosX + Math.sin(this.state.boatHeading) * this.state.boatSpeed * safeDt
    const nz = this.state.boatPosZ + Math.cos(this.state.boatHeading) * this.state.boatSpeed * safeDt
    const clamped = clampBoatToWaterway(nx, nz, this.state.boatHeading)
    this.boatColliding = clamped.collided
    if (clamped.collided) {
      // Lose momentum when scraping riverbanks, canal walls, or pier
      this.state.boatSpeed *= Math.abs(this.state.boatSpeed) > 0.5 ? 0.25 : 0
    }
    if (clamped.x !== this.state.boatPosX || clamped.z !== this.state.boatPosZ) {
      stateChanged = true
    }
    this.state.boatPosX = clamped.x
    this.state.boatPosZ = clamped.z
    this.boat.position.set(this.state.boatPosX, 0, this.state.boatPosZ)
    this.boat.rotation.y = this.state.boatHeading
    this.state.boatJourneyProgress = computeBoatJourneyProgress(this.state.boatPosX, this.state.boatPosZ)

    if (!this.state.boatUnloaded) {
      const canDock = this.isBoatReadyToDock()
      if (canDock) {
        this.state.boatDocked = true
        this.state.boatArrived = true
      } else if (
        this.state.boatDocked
        && (!isBoatInDockZone(this.state.boatPosX, this.state.boatPosZ)
          || !isBoatAlignedWithDock(this.state.boatHeading)
          || Math.abs(this.state.boatSpeed) > BOAT_DOCK_MAX_SPEED)
      ) {
        this.state.boatDocked = false
        this.state.boatArrived = false
      }
    }

    if (this.state.boatDocked !== prevDocked) {
      stateChanged = true
      this.emitProgress()
      this.boatSaveTimer = 0
      return
    }
    if (stateChanged || Math.abs(this.state.boatSpeed) > 0.02 || Math.abs(this.boatAngularVelocity) > 0.01) {
      this.boatSaveTimer += safeDt
      if (this.boatSaveTimer >= 0.4) {
        this.boatSaveTimer = 0
        this.emitProgress()
      }
    }
  }
  private stepCaravanJourney(dt: number): boolean {
    if (!this.state.donkeyCargoLoaded || this.state.caravanArrived || this.state.caravanJourneyProgress <= 0) return false
    if (this.mountedTransport === 'donkeys' && Math.hypot(this.input.move.x, this.input.move.y) >= 0.02) return false
    this.state.caravanJourneyProgress = Math.min(1, this.state.caravanJourneyProgress + dt * 0.18)
    const t = this.state.caravanJourneyProgress
    this.donkeys.position.set(4, 0, 4 - 16 * t)
    if (this.mountedTransport !== 'donkeys') this.controller.player.position.set(this.donkeys.position.x + 1.4, 0, this.donkeys.position.z)
    if (t >= 1) {
      this.state.caravanArrived = true
      this.dismountTransport(new THREE.Vector3(5.6, 0, -11.2), Math.PI * 0.5)
      this.emitProgress()
      return true
    }
    this.emitProgress()
    return false
  }
  private stepMountedTransport(dt: number): void {
    if (this.mountedTransport !== 'donkeys') return
    const move = this.input.move
    if (Math.hypot(move.x, move.y) < 0.02) {
      this.donkeyTurnRate = THREE.MathUtils.damp(this.donkeyTurnRate, 0, 8, dt)
      return
    }
    const speed = this.input.held('sprint') ? 5.2 : 2.8
    const yaw = this.controller.playerYaw
    const fwdX = Math.sin(yaw)
    const fwdZ = Math.cos(yaw)
    const rightX = -Math.cos(yaw)
    const rightZ = Math.sin(yaw)
    const dirX = fwdX * move.y + rightX * move.x
    const dirZ = fwdZ * move.y + rightZ * move.x
    this.donkeys.position.x = THREE.MathUtils.clamp(this.donkeys.position.x + dirX * speed * dt, -28, 17.8)
    this.donkeys.position.z = THREE.MathUtils.clamp(this.donkeys.position.z + dirZ * speed * dt, -27, 20)
    resolveCircleBoxCollisions(this.donkeys.position, 0.92, this.colliders, ECONOMY_BOUNDS, 0)
    // Donkey nose points locally along -Z, so align -Z with (dirX, dirZ)
    const targetHeading = Math.atan2(-dirX, -dirZ)
    const delta = Math.atan2(Math.sin(targetHeading - this.donkeys.rotation.y), Math.cos(targetHeading - this.donkeys.rotation.y))
    const step = delta * (1 - Math.exp(-8.5 * dt))
    this.donkeys.rotation.y += step
    this.donkeyTurnRate = dt > 0.0001 ? THREE.MathUtils.clamp(step / dt, -3.5, 3.5) : 0
  }

  private findSafeBoatDismountPose(): { position: THREE.Vector3; yaw: number } {
    const candidates: Array<{ x: number; z: number; yaw: number }> = []
    if (this.state.boatDocked || isBoatInDockZone(this.state.boatPosX, this.state.boatPosZ)) {
      candidates.push(
        { x: BOAT_UNLOAD_PIER.x, z: BOAT_UNLOAD_PIER.z, yaw: Math.PI * 0.5 },
        { x: 13.8, z: -10.2, yaw: Math.PI * 0.5 },
        { x: 14.8, z: -11.2, yaw: Math.PI * 0.5 },
      )
    }
    if (Math.abs(this.state.boatPosZ - 10) < 4.5) {
      candidates.push({ x: 16.3, z: 10.0, yaw: Math.PI * 0.5 })
    }
    if (Math.abs(this.state.boatPosZ - 14.5) < 5.5) {
      candidates.push(
        { x: 18.0, z: 14.5, yaw: Math.PI * 0.5 },
        { x: 16.8, z: 14.5, yaw: Math.PI * 0.5 },
      )
    }
    candidates.push(
      { x: 16.6, z: THREE.MathUtils.clamp(this.state.boatPosZ, -20, 22), yaw: Math.PI * 0.5 },
      { x: 15.2, z: THREE.MathUtils.clamp(this.state.boatPosZ, -20, 22), yaw: Math.PI * 0.5 },
      { x: 18.0, z: 14.5, yaw: Math.PI * 0.5 },
    )
    for (const c of candidates) {
      const testPos = new THREE.Vector3(c.x, 0, c.z)
      resolveCircleBoxCollisions(testPos, 0.34, this.colliders, ECONOMY_BOUNDS, 0)
      if (testPos.x <= 18.6 && Math.hypot(testPos.x - c.x, testPos.z - c.z) < 0.75) {
        return { position: testPos, yaw: c.yaw }
      }
    }
    return { position: new THREE.Vector3(14.8, 0, -10.2), yaw: Math.PI * 0.5 }
  }

  private dismountBoatSafely(): void {
    const safe = this.findSafeBoatDismountPose()
    this.dismountTransport(safe.position, safe.yaw)
    this.syncBoatCollider()
    this.emitProgress()
  }

  private mountTransport(kind: 'boat' | 'donkeys', localSeat: THREE.Vector3): void {
    if (this.mountedTransport === kind) return
    if (this.mountedTransport) {
      if (this.mountedTransport === 'boat') this.dismountBoatSafely()
      else this.dismountTransport(this.controller.player.getWorldPosition(new THREE.Vector3()), this.controller.playerYaw)
    }
    const carrier = kind === 'boat' ? this.boat : this.donkeyLeft
    carrier.attach(this.controller.player)
    this.controller.player.position.copy(localSeat)
    // Both boat bow and donkey nose align with explorer's local -Z forward axis
    this.controller.player.rotation.y = 0
    this.mountedTransport = kind
    this.donkeyTurnRate = 0
    this.controller.setMountedMode(true, kind)
    if (kind === 'donkeys') {
      this.donkeyLeft.rotation.y = 0
      this.donkeyGaitPhase = this.elapsed * 5.6
      this.controller.setYaw(this.donkeys.rotation.y + Math.PI)
      this.controller.player.rotation.y = 0
    }
    if (kind === 'boat') this.syncBoatCollider()
  }

  private dismountTransport(position: THREE.Vector3, yaw: number): void {
    if (!this.mountedTransport) return
    const wasDonkey = this.mountedTransport === 'donkeys'
    this.scene.attach(this.controller.player)
    this.controller.setMountedMode(false)
    this.controller.setPose(position, yaw)
    this.mountedTransport = null
    this.donkeyTurnRate = 0
    if (wasDonkey) {
      updateDonkeyReins(this.donkeyLeft.userData.rig as DonkeyAnimRig | undefined, false)
    }
    this.syncBoatCollider()
  }

  private applyVisualState(): void {
    // Stone sluice frame stays stationary; moving wooden gate/wheel/ropes animate smoothly in step(dt)
    const gateTarget = this.state.irrigationGatesOpen ? 1 : 0
    const repairTarget = this.state.irrigationGatesOpen && this.state.irrigationCanalRepaired ? 1 : 0
    if (!this.sluiceInitialized) {
      this.sluiceOpenAnim = gateTarget
      this.repairFlowAnim = repairTarget
      this.sluiceInitialized = true
      if (this.sluiceRig) stepSluiceGateRig(this.sluiceRig, this.sluiceOpenAnim, this.elapsed)
    }
    this.routedWater.visible = this.state.irrigationGatesOpen
    this.damagedCanal.visible = !this.state.irrigationCanalRepaired
    this.repairedCanal.visible = this.state.irrigationCanalRepaired
    this.repairedFlowWater.visible = this.state.irrigationGatesOpen && this.state.irrigationCanalRepaired
    if (this.breachPuddle) {
      this.breachPuddle.visible = this.state.irrigationGatesOpen && !this.state.irrigationCanalRepaired && this.sluiceOpenAnim > 0.55
    }
    for (const [id, group] of this.plantedPlots) group.visible = this.state.plantedPlots.includes(id)
    for (const [id, group] of this.harvestSections)
      group.visible = this.activities.has('sowing') && !this.state.harvestedSections.includes(id)
    this.fishingNet.visible = this.state.fishingStarted
    this.fishBasket.visible = this.state.fishCaught > 0 && !this.state.boatCargoLoaded
    this.boatCargo.visible = this.state.boatCargoLoaded
    this.donkeyCargo.visible = this.state.donkeyCargoLoaded
    this.marketGrain.visible = this.state.marketGrain > 0
    this.marketFish.visible = this.state.marketFish > 0
    this.marketScale.rotation.z = this.state.grainWeighed ? -0.18 : 0
    this.administrationMap.rotation.y = 0
    if (this.state.scribeConfirmed) this.scribeHandoverPhase = 'complete'
    this.oldRecord.visible = this.state.oldRecordViewed
    this.stateRecord.visible = this.state.stateRecordViewed
    this.mechanism.rotation.y = this.state.mechanismActivated ? -0.6 : 0
    this.granaryHatchCollider.active = !this.state.chamberOpen
    for (const c of this.chamberActiveColliders) c.active = this.state.chamberOpen
    this.chamberHatchClosed.visible = !this.state.chamberOpen
    this.chamberHatchOpen.visible = this.state.chamberOpen
    this.chamberRoom.visible = this.state.chamberOpen
    this.chamberStairs.visible = this.state.chamberOpen
    this.chamberLight.intensity = this.state.chamberOpen ? 4.6 : 0
    this.missingRecord.visible = this.state.chamberEntered && !this.state.missingRecordCollected
    const chamberMarker = this.stationMarkers.get('hidden-chamber')
    if (chamberMarker) {
      chamberMarker.position.set(8, this.state.chamberOpen ? -2.92 : 0.06, this.state.chamberOpen ? 8 : 4.5)
    }
    this.boat.position.set(this.state.boatPosX, 0, this.state.boatPosZ)
    this.boat.rotation.y = this.state.boatHeading
    this.syncBoatCollider()
    if (this.state.caravanArrived) this.donkeys.position.set(4, 0, -12)
    else if (this.state.donkeyCargoLoaded && this.state.caravanJourneyProgress > 0) {
      const t = this.state.caravanJourneyProgress
      this.donkeys.position.set(4, 0, 4 - 16 * t)
    }
  }
  private isStationAvailable(id: EconomyActivityId): boolean {
    const prerequisite = stationInfo[id].prerequisite
    return !prerequisite || this.activities.has(prerequisite)
  }
  private isEvidenceAvailable(id: string): boolean {
    const record = this.getEvidence(id)!
    if (id === 'economy-broken-seal') return this.activities.has('harvest')
    if (id === 'economy-canal-symbol') return this.activities.has('irrigation')
    if (id === 'economy-clay-tablet') return this.activities.has('record-comparison')
    if (id === 'economy-market-discrepancy') return this.activities.has('market-trade')
    if (id === 'economy-missing-register') {
      return this.state.chamberEntered || this.state.missingRecordCollected || this.activities.has('hidden-chamber')
    }
    return !!record
  }
  private getNearbyEvidence(): WorldEvidenceRecord | undefined {
    const p = this.controller.player.position
    const isUnderground = p.y < -1.0
    return ECONOMY_EVIDENCE.find(record => {
      if (this.collected.has(record.id)) return false
      const isFinalRegister = record.id === 'economy-missing-register'
      if (isFinalRegister !== isUnderground) return false
      if (!this.isEvidenceAvailable(record.id)) return false
      const radius = isFinalRegister && isUnderground ? 5.8 : 3.6
      return Math.hypot(p.x - record.position.x, p.z - record.position.z) < radius
    })
  }
  private isNearReturn(): boolean {
    const p = this.controller.player.position
    return Math.hypot(p.x, p.z - 13) < 4.5
  }
  private getFloorHeight(x: number, z: number, currentY: number): number {
    if (!this.state.chamberOpen) return 0
    if (x > 6.5 && x < 9.5 && z >= 4.65 && z <= 7.45) {
      return THREE.MathUtils.lerp(0, -3, THREE.MathUtils.clamp((z - 4.65) / 2.8, 0, 1))
    }
    if (x > 4.6 && x < 11.4 && z > 4.8 && z < 11.7 && (currentY < -0.5 || (z > 7.45 && x > 6.5 && x < 9.5))) {
      return -3
    }
    return 0
  }
  private add(object: THREE.Object3D, castShadow = true, receiveShadow = true): void {
    object.traverse(item => {
      const mesh = item as THREE.Mesh
      mesh.castShadow = castShadow
      mesh.receiveShadow = receiveShadow
    })
    this.scene.add(object)
    this.owned.push(object)
  }
  private box(w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
    mesh.position.set(x, y, z)
    return mesh
  }
  private cyl(rt: number, rb: number, h: number, seg: number, x: number, y: number, z: number, material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material)
    mesh.position.set(x, y, z)
    return mesh
  }
  private collider(x: number, z: number, hx: number, hz: number, rotationY = 0, minY?: number, maxY?: number, active = true): BoxCollider {
    const box: BoxCollider = {
      x,
      z,
      hx,
      hz,
      cos: Math.cos(rotationY),
      sin: Math.sin(rotationY),
      active,
      ...(minY !== undefined ? { minY } : {}),
      ...(maxY !== undefined ? { maxY } : {}),
    }
    this.colliders.push(box)
    return box
  }

  private buildTerrain(): void {
    const { mats } = this.visualRes
    const terrain = new THREE.Group()
    terrain.name = 'EconomyValleyTerrain'

    // Continuous fertile Nile alluvium replaces the old desert-coloured floor.
    // Keep the hidden granary stairwell opening clear while using a repeatable
    // grass-and-silt texture across the playable settlement and distant ground.
    const addAlluvialSlab = (x0: number, x1: number, z0: number, z1: number) => {
      const w = x1 - x0
      const d = z1 - z0
      const geo = new THREE.PlaneGeometry(w, d, Math.max(2, Math.round(w / 4)), Math.max(2, Math.round(d / 4)))
      const uv = geo.attributes.uv
      for (let i = 0; i < uv.count; i += 1) {
        uv.setXY(i, uv.getX(i) * (w / 30), uv.getY(i) * (d / 80))
      }
      const mesh = new THREE.Mesh(geo, mats.valleyMeadow)
      mesh.name = 'EconomyFertileFloodplainGround'
      mesh.userData.landscapeSurface = 'fertile-nile-alluvium'
      mesh.rotation.x = -Math.PI / 2
      mesh.position.set((x0 + x1) * 0.5, -0.04, (z0 + z1) * 0.5)
      terrain.add(mesh)
    }
    addAlluvialSlab(-110, 110, -110, 4.65)
    addAlluvialSlab(-110, 110, 7.95, 110)
    addAlluvialSlab(-110, 6.5, 4.65, 7.95)
    addAlluvialSlab(9.5, 110, 4.65, 7.95)

    // Low green riverbank rises frame the valley without the golden dune silhouette.
    const banks = new THREE.Group()
    banks.name = 'EconomyGreenRiverBanks'
    const bankSpecs: Array<[number, number, number, number, number]> = [
      [-46, -24, 18, 1.35, 14],
      [-45, 14, 16, 1.2, 18],
      [-44, -55, 22, 1.5, 18],
      [-44, 52, 20, 1.4, 18],
      [-26, -44, 20, 1.35, 13],
      [8, -46, 24, 1.45, 14],
      [48, -16, 17, 1.25, 20],
      [48, 16, 16, 1.15, 16],
      [46, -54, 19, 1.4, 18],
      [46, 52, 18, 1.35, 18],
      [-22, 41, 18, 1.3, 12],
      [18, 40, 17, 1.2, 12],
    ]
    bankSpecs.forEach(([x, z, rx, ry, rz], index) => {
      const bank = new THREE.Mesh(
        new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
        mats.valleyBank,
      )
      bank.name = `EconomyGreenRiverBank${index + 1}`
      bank.scale.set(rx, ry, rz)
      bank.position.set(x, -0.4, z)
      banks.add(bank)
    })
    terrain.add(banks)

    // Neutral limestone-and-packed-earth avenues connect the village, market, and harbor.
    const avenue = this.box(5.2, 0.06, 46, 0, 0.015, 4, mats.sandPath)
    const adminPlazaRoad = this.box(22, 0.06, 4.4, -10.5, 0.015, -16, mats.sandPath)
    const caravanLane = this.box(2.6, 0.05, 19, 4, 0.012, -4, mats.sandPath)
    const villageCrossRoad = this.box(19.5, 0.05, 3.2, 8.25, 0.014, 8, mats.sandPath)
    const harborPath = this.box(8, 0.05, 3.4, 15, 0.014, 12.5, mats.sandPath)
    const quayRoad = this.box(10.5, 0.05, 3.2, 9.8, 0.014, -10.2, mats.sandPath)
    terrain.add(avenue, adminPlazaRoad, caravanLane, villageCrossRoad, harborPath, quayRoad)

    // Low limestone curb stones bordering the central main avenue.
    for (let z = -12; z <= 24; z += 4) {
      if (Math.abs(z - 2) < 2 || Math.abs(z - 11.2) < 2 || Math.abs(z + 8) < 2) continue
      terrain.add(this.box(0.3, 0.12, 1.4, -2.75, 0.06, z, mats.limestone))
      terrain.add(this.box(0.3, 0.12, 1.4, 2.75, 0.06, z, mats.limestone))
    }

    this.add(terrain, false, true)
  }

  private buildNileAndCanals(): void {
    const { mats } = this.visualRes
    const waterGroup = new THREE.Group()
    waterGroup.name = 'NileAndIrrigationWater'
    const banksGroup = new THREE.Group()
    banksGroup.name = 'RiverBanksAndCanals'

    // Greatly lengthened Nile River (stretches 190m north-south beyond the green riverbank rises)
    const riverBed = this.box(11.6, 0.15, 192, 24.4, -0.22, 0, mats.soilMoist)
    const nilePlane = new THREE.Mesh(new THREE.PlaneGeometry(11.2, 190, 14, 72), mats.waterNile)
    nilePlane.rotation.x = -Math.PI / 2
    nilePlane.position.set(24.4, 0.06, 0)
    waterGroup.add(nilePlane)
    banksGroup.add(riverBed)

    // Market canal & eastern Nile harbor unloading basin (x = 15.5..22.2, z = -12.3..-8.1) connected seamlessly into the Nile
    const basinBed = this.box(7.0, 0.12, 4.4, 18.9, -0.18, -10.2, mats.soilMoist)
    const basinWater = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 4.2, 10, 8), mats.waterNile)
    basinWater.rotation.x = -Math.PI / 2
    basinWater.position.set(18.9, 0.055, -10.2)
    waterGroup.add(basinWater)
    banksGroup.add(
      basinBed,
      this.box(0.42, 0.24, 4.6, 15.65, 0.08, -10.2, mats.limestone),
      this.box(5.8, 0.24, 0.36, 18.5, 0.08, -12.4, mats.limestone),
      this.box(3.2, 0.22, 0.32, 17.2, 0.08, -8.1, mats.limestone),
      // Wooden harbor unloading pier at (14.8, -10.2) beside the market canal dock slip
      this.box(2.4, 0.14, 3.2, 14.7, 0.07, -10.2, mats.wood),
      // Timber mooring bollards framing the dock slip & canal entrance posts for clear visual navigation
      this.cyl(0.11, 0.13, 0.72, 8, 15.45, 0.36, -11.35, mats.woodDark),
      this.cyl(0.11, 0.13, 0.72, 8, 15.45, 0.36, -9.05, mats.woodDark),
      this.cyl(0.14, 0.16, 1.35, 8, 18.7, 0.68, -12.35, mats.woodDark),
      this.cyl(0.14, 0.16, 1.35, 8, 18.7, 0.68, -8.05, mats.woodDark),
      this.cyl(0.17, 0.17, 0.22, 8, 18.7, 1.4, -12.35, mats.gold),
      this.cyl(0.17, 0.17, 0.22, 8, 18.7, 1.4, -8.05, mats.gold),
    )
    this.collider(18.6, -10.2, 2.8, 2.25, 0, -0.5, 1.4)

    // Mud & stone riverbank terrace edging along x = 18.5 (closing the bare gap beside the scribe pavilion and framing the fishing pier cleanly)
    for (const seg of [
      [-68, -14.5],
      [-7.5, 8.1],
      [11.9, 68],
    ] as const) {
      const len = seg[1] - seg[0]
      const cz = (seg[0] + seg[1]) * 0.5
      banksGroup.add(this.box(1.1, 0.26, len, 18.5, 0.05, cz, mats.limestone))
    }

    // Riverbank stone jetties & mooring bollards (colliders kept intact along the shore)
    for (const z of [-23, -13, -3, 7, 17]) {
      const jetty = new THREE.Group()
      jetty.position.set(17.4, 0, z)
      jetty.add(
        this.box(2.8, 0.28, 1.6, 0, 0.14, 0, mats.chamberStone),
        this.box(2.4, 0.09, 1.4, 0.1, 0.31, 0, mats.wood),
        this.cyl(0.11, 0.13, 0.72, 8, 1.0, 0.36, -0.5, mats.woodDark),
        this.cyl(0.11, 0.13, 0.72, 8, 1.0, 0.36, 0.5, mats.woodDark),
      )
      banksGroup.add(jetty)
      this.collider(17.4, z, 1.4, 0.85)
    }

    // Reed clusters extending far north and south along both Nile shores
    const reedSpots = [-58, -48, -38, -30, -26, -21, -16, -6, 0, 4, 13, 20, 25, 34, 44, 56]
    for (let i = 0; i < reedSpots.length; i += 1) {
      const rz = reedSpots[i]
      const clump = new THREE.Group()
      clump.position.set(18.9, 0.05, rz)
      for (let s = 0; s < 5; s += 1) {
        const ox = ((s % 2) - 0.5) * 0.45
        const oz = (s - 2) * 0.22
        const h = 0.85 + ((i + s) % 3) * 0.28
        const stem = this.cyl(0.02, 0.03, h, 5, ox, h * 0.5, oz, mats.reedStem)
        stem.rotation.z = ((s % 3) - 1) * 0.08
        const plume = this.cyl(0.045, 0.025, 0.24, 5, ox, h + 0.06, oz, mats.reedPlume)
        clump.add(stem, plume)
      }
      banksGroup.add(clump)
      this.reedClumps.push({ obj: clump, phase: i * 0.9 })
    }

    // Three stone-lined E-W irrigation canals (z = -8, z = 2, z = 11.2)
    // Middle canal (z = 2) carves a REAL 3.4m breach at x = -13.7..-10.3 and opens south at x = -18 for the feeder arm
    for (const z of [-8, 2, 11.2]) {
      const length = 41
      const cx = -2.2
      if (z === 2) {
        // West intact canal bed & north/south walls (-22.7 .. -13.7) with south junction notch at x = -18
        banksGroup.add(
          this.box(9.0, 0.08, 1.5, -18.2, -0.06, 2, mats.soilMoist),
          this.box(9.0, 0.2, 0.24, -18.2, 0.08, 2 - 0.85, mats.limestone),
          this.box(4.05, 0.2, 0.24, -20.675, 0.08, 2 + 0.85, mats.limestone),
          this.box(3.65, 0.2, 0.24, -15.525, 0.08, 2 + 0.85, mats.limestone),
          // East intact canal bed & walls (-10.3 .. 18.3)
          this.box(28.6, 0.08, 1.5, 4.0, -0.06, 2, mats.soilMoist),
          this.box(28.6, 0.2, 0.24, 4.0, 0.08, 2 - 0.85, mats.limestone),
          this.box(28.6, 0.2, 0.24, 4.0, 0.08, 2 + 0.85, mats.limestone),
        )
        const eastWater = new THREE.Mesh(new THREE.PlaneGeometry(28.6, 1.38, 16, 4), mats.waterCanal)
        eastWater.rotation.x = -Math.PI / 2
        eastWater.position.set(4.0, 0.05, 2)
        waterGroup.add(eastWater)
      } else if (z === 11.2) {
        // South canal notched at x = -18 on its north wall so it feeds water straight into the sluice intake channel
        banksGroup.add(
          this.box(length, 0.08, 1.5, cx, -0.06, z, mats.soilMoist),
          this.box(length, 0.2, 0.24, cx, 0.08, z + 0.85, mats.limestone),
          this.box(4.05, 0.2, 0.24, -20.675, 0.08, z - 0.85, mats.limestone),
          this.box(35.65, 0.2, 0.24, 0.475, 0.08, z - 0.85, mats.limestone),
        )
        const cWater = new THREE.Mesh(new THREE.PlaneGeometry(length - 0.4, 1.38, 20, 4), mats.waterCanal)
        cWater.rotation.x = -Math.PI / 2
        cWater.position.set(cx, 0.05, z)
        waterGroup.add(cWater)
      } else {
        banksGroup.add(
          this.box(length, 0.08, 1.5, cx, -0.06, z, mats.soilMoist),
          this.box(length, 0.2, 0.24, cx, 0.08, z - 0.85, mats.limestone),
          this.box(length, 0.2, 0.24, cx, 0.08, z + 0.85, mats.limestone),
        )
        const cWater = new THREE.Mesh(new THREE.PlaneGeometry(length - 0.4, 1.38, 20, 4), mats.waterCanal)
        cWater.rotation.x = -Math.PI / 2
        cWater.position.set(cx, 0.05, z)
        waterGroup.add(cWater)
      }
    }

    // North discharge feeder channel from sluice gate (-18, 6) terminating flush at south wall of middle canal (z = 2.73)
    banksGroup.add(
      this.box(1.36, 0.08, 3.22, -18, -0.055, 4.29, mats.soilMoist),
      this.box(0.22, 0.2, 3.12, -18.75, 0.08, 4.29, mats.limestone),
      this.box(0.22, 0.2, 3.12, -17.25, 0.08, 4.29, mats.limestone),
    )

    // South supply intake channel connecting south canal north wall (z = 10.47) straight up to the closed sluice gate (z = 6.2)
    banksGroup.add(
      this.box(1.36, 0.08, 4.27, -18, -0.055, 8.335, mats.soilMoist),
      this.box(0.22, 0.2, 4.27, -18.75, 0.08, 8.335, mats.limestone),
      this.box(0.22, 0.2, 4.27, -17.25, 0.08, 8.335, mats.limestone),
    )
    const supplyWater = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 4.56, 4, 8), mats.waterCanal)
    supplyWater.rotation.x = -Math.PI / 2
    supplyWater.position.set(-18, 0.05, 8.23)
    waterGroup.add(supplyWater)

    // Lush irrigated reed clumps flanking the feeder channel and canal banks (clear of walk paths)
    for (const [rx, rz, ph] of [
      [-19.15, 3.6, 0.2],
      [-16.85, 3.4, 1.4],
      [-19.15, 7.6, 2.5],
      [-16.85, 8.2, 3.7],
      [-13.85, 0.88, 4.8],
      [-10.15, 0.86, 5.6],
    ] as const) {
      const clump = new THREE.Group()
      clump.position.set(rx, 0, rz)
      for (let j = 0; j < 4; j += 1) {
        const ang = (j / 4) * Math.PI * 2 + ph
        const ox = Math.cos(ang) * 0.14
        const oz = Math.sin(ang) * 0.14
        const h = 0.72 + (j % 2) * 0.26
        const stem = this.cyl(0.02, 0.028, h, 5, ox, h * 0.5, oz, mats.reedStem)
        const plume = this.cyl(0.04, 0.022, 0.20, 5, ox, h + 0.06, oz, mats.reedPlume)
        clump.add(stem, plume)
      }
      banksGroup.add(clump)
      this.reedClumps.push({ obj: clump, phase: ph })
    }

    // Wooden footbridges over canals along main road (x = 0) & caravan lane (x = 4)
    for (const [bx, bz, w] of [
      [0, 11.2, 5.2],
      [0, 2.0, 5.2],
      [0, -8.0, 5.2],
      [4, 2.0, 2.8],
      [4, -8.0, 2.8],
    ] as const) {
      const bridge = buildWoodenBridge(this.visualRes, 2.35, w)
      bridge.position.set(bx, 0, bz)
      banksGroup.add(bridge)
    }

    // Operable Ancient Egyptian stone-and-timber sluice gate at (-18, 0, 6)
    this.sluiceRig = buildAncientSluiceGate(this.visualRes)
    this.sluiceRig.root.position.set(-18, 0, 6)
    this.add(this.sluiceRig.root)
    this.collider(-18, 6, 0.95, 0.8)

    // Routed water when sluice gate is opened (-18, 5.8 -> -18, 2.69 -> -13.70, 2), abutting flush with zero double-alpha seams
    const routed = new THREE.Group()
    routed.name = 'routed irrigation water'
    const feederFlow = new THREE.Mesh(new THREE.PlaneGeometry(1.30, 3.11, 4, 8), mats.waterCanal)
    feederFlow.rotation.x = -Math.PI / 2
    feederFlow.position.set(-18, 0.05, 4.245)
    this.feederFlowMesh = feederFlow
    const midFlow = new THREE.Mesh(new THREE.PlaneGeometry(4.96, 1.38, 8, 4), mats.waterCanal)
    midFlow.rotation.x = -Math.PI / 2
    midFlow.position.set(-16.18, 0.05, 2)
    this.midFlowMesh = midFlow
    routed.add(feederFlow, midFlow)

    // Translucent directional flow streak ribbons so current direction reads unmistakably
    const streakMat = new THREE.MeshBasicMaterial({
      color: '#e6f6f2',
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    this.visualRes.materials.push(streakMat)
    const streakGeoZ = new THREE.PlaneGeometry(0.11, 0.56)
    const streakGeoX = new THREE.PlaneGeometry(0.56, 0.11)
    this.visualRes.geometries.push(streakGeoZ, streakGeoX)
    const addStreak = (
      axis: 'x' | 'z',
      fixed: number,
      start: number,
      span: number,
      dir: number,
      speed: number,
      phase: number,
      gateReq: 'routed' | 'repaired' | 'always',
    ) => {
      const mesh = new THREE.Mesh(axis === 'z' ? streakGeoZ : streakGeoX, streakMat)
      mesh.rotation.x = -Math.PI / 2
      if (axis === 'z') mesh.position.set(fixed, 0.062, start)
      else mesh.position.set(start, 0.062, fixed)
      waterGroup.add(mesh)
      this.flowStreaks.push({ mesh, axis, start, span, dir, speed, phase, gateReq })
    }
    // Always-visible gentle supply current entering south face of gate
    for (let i = 0; i < 3; i += 1) addStreak('z', -18 + (i - 1) * 0.28, 10.6, 3.8, -1, 0.34, i * 0.33, 'always')
    // Active routed feeder flow heading north from sluice gate into middle canal
    for (let i = 0; i < 4; i += 1) addStreak('z', -18 + (i % 2 === 0 ? -0.26 : 0.26), 5.3, 3.4, -1, 0.58, i * 0.25, 'routed')
    // Active middle canal flow heading east toward breach
    for (let i = 0; i < 4; i += 1) addStreak('x', 2 + (i % 2 === 0 ? -0.26 : 0.26), -18.0, 4.3, 1, 0.52, i * 0.26, 'routed')
    // Active flow surging through repaired canal section
    for (let i = 0; i < 3; i += 1) addStreak('x', 2 + (i - 1) * 0.28, -13.6, 3.4, 1, 0.58, i * 0.33, 'repaired')

    this.routedWater = routed
    this.add(this.routedWater, false, true)

    // Subtle seepage pool backing up at the western lip of the broken canal while unrepaired
    const puddleGeo = new THREE.CircleGeometry(0.58, 16)
    const puddleMat = new THREE.MeshStandardMaterial({
      color: '#3e7f8f',
      roughness: 0.25,
      metalness: 0.1,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    })
    this.visualRes.geometries.push(puddleGeo)
    this.visualRes.materials.push(puddleMat)
    const breachPuddle = new THREE.Mesh(puddleGeo, puddleMat)
    breachPuddle.rotation.x = -Math.PI / 2
    breachPuddle.scale.set(1.05, 0.92, 1)
    breachPuddle.position.set(-13.28, 0.025, 2.02)
    breachPuddle.visible = false
    this.breachPuddle = breachPuddle
    this.add(breachPuddle, false, true)

    // Detailed broken canal breach sitting inside the carved 3.4m wall gap at (-12, 2)
    this.damagedCanal = buildDamagedCanalSection(this.visualRes)
    this.add(this.damagedCanal)

    // Dressed limestone repaired canal masonry locking seamlessly flush into both intact wall ends
    this.repairedCanal = buildRepairedCanalSection(this.visualRes)
    this.add(this.repairedCanal)

    // Nearby stacked repair materials & wooden tools tucked south-east of breach (unobstructed approach)
    this.add(buildCanalRepairStaging(this.visualRes))

    // Flowing water through repaired segment spanning exact breach gap (-13.70 .. -10.30) with zero overlap seams
    const repairedFlow = new THREE.Mesh(new THREE.PlaneGeometry(3.40, 1.38, 8, 4), mats.waterCanal)
    repairedFlow.rotation.x = -Math.PI / 2
    repairedFlow.position.set(-12.0, 0.05, 2)
    this.repairedFlowWater = repairedFlow
    this.add(this.repairedFlowWater, false, true)

    this.add(banksGroup)
    this.add(waterGroup, false, true)

    // Date palms lining the Nile banks, green valley edge, and distant river stretches
    const palmCoords: Array<[number, number, number]> = [
      [16.8, -52, 7.1],
      [16.8, -38, 6.8],
      [16.8, -26, 6.8],
      [17.2, -16, 7.2],
      [17.2, -6, 6.4],
      [16.8, 3.5, 7.0],
      [16.8, 21, 6.7],
      [16.8, 38, 7.0],
      [16.8, 54, 6.9],
      [-23, -10, 6.5],
      [-16.5, 9.2, 6.2],
      [-22, 13.5, 6.8],
      [13.5, -15.5, 6.4],
      [-6.5, 22, 6.6],
    ]
    const palms = new THREE.Group()
    palms.name = 'NileDatePalms'
    palmCoords.forEach(([px, pz, h], idx) => {
      const palm = buildDatePalm(this.visualRes, h, idx + 1)
      palm.position.set(px, 0, pz)
      palms.add(palm)
      if (palm.userData.crown) {
        this.palmCrowns.push({ obj: palm.userData.crown as THREE.Object3D, phase: idx * 1.15 })
      }
      if (Math.abs(pz) <= 32) this.collider(px, pz, 0.28, 0.28)
    })
    this.add(palms)
    // Water-blocking colliders: prevent walking or riding donkeys onto the Nile river or irrigation canals (while keeping bridge crossings open and allowing the elevated boat camera clear sightlines)
    this.collider(24.4, -23.5, 5.4, 11.0, 0, -0.5, 1.4)
    this.collider(24.8, -10.2, 4.6, 2.3, 0, -0.5, 1.4)
    this.collider(24.4, 0.1, 5.4, 7.9, 0, -0.5, 1.4)
    this.collider(25.8, 10.0, 5.0, 2.1, 0, -0.5, 1.4)
    this.collider(24.4, 22.8, 5.4, 10.6, 0, -0.5, 1.4)
    // Canal water colliders between bridges (player walks over wooden bridges at x = 0 and x = 4)
    this.collider(-12.6, -8.0, 10.0, 0.65, 0, -0.5, 1.4)
    this.collider(11.8, -8.0, 6.4, 0.65, 0, -0.5, 1.4)
    this.collider(-12.6, 2.0, 10.0, 0.65, 0, -0.5, 1.4)
    this.collider(11.8, 2.0, 6.4, 0.65, 0, -0.5, 1.4)
    this.collider(-12.6, 11.2, 10.0, 0.65, 0, -0.5, 1.4)
    this.collider(10.6, 11.2, 7.8, 0.65, 0, -0.5, 1.4)
  }

  private buildFields(): void {
    const { mats } = this.visualRes
    const fields = new THREE.Group()
    fields.name = 'AgriculturalFields'

    const addFieldBed = (cx: number, cz: number, w: number, d: number, moist: boolean) => {
      const bed = new THREE.Group()
      bed.position.set(cx, 0, cz)
      // Earthen irrigation dike border around plot
      bed.add(
        this.box(w, 0.14, d, 0, 0.07, 0, moist ? mats.soilMoist : mats.soilDry),
        this.box(w + 0.4, 0.2, 0.25, 0, 0.1, -d * 0.5, mats.mudbrickDark),
        this.box(w + 0.4, 0.2, 0.25, 0, 0.1, d * 0.5, mats.mudbrickDark),
        this.box(0.25, 0.2, d, -w * 0.5, 0.1, 0, mats.mudbrickDark),
        this.box(0.25, 0.2, d, w * 0.5, 0.1, 0, mats.mudbrickDark),
      )
      fields.add(bed)
    }

    // 1. West sowing field (-10, -3): border stubble + 3 interactive furrow plots
    addFieldBed(-10, -3, 10.2, 6.4, true)
    populateWheatField(fields, this.visualRes, -10, -5.3, 9.2, 1.3, 3, 16, 0.55, mats.cropYoung, undefined, 0.14)
    populateWheatField(fields, this.visualRes, -10, -0.7, 9.2, 1.3, 3, 16, 0.55, mats.cropYoung, undefined, 0.14)

    for (const [id, x] of [
      ['furrow-west', -13],
      ['furrow-centre', -10],
      ['furrow-east', -7],
    ] as const) {
      const position = new THREE.Vector3(x, 0, -3)
      this.plantedPlotPositions.set(id, position)
      // Permanent soil furrow ridges so unplanted plots look clearly ready for seed
      for (const rz of [-0.55, 0, 0.55]) {
        fields.add(this.box(2.2, 0.08, 0.28, x, 0.16, -3 + rz, mats.soilDry))
      }
      const group = new THREE.Group()
      group.name = `planting plot ${id}`
      group.position.copy(position)
      populateWheatField(group, this.visualRes, 0, 0, 2.2, 1.6, 5, 7, 0.62, mats.cropGreen, mats.cropYoung, 0.18)
      this.add(group)
      this.plantedPlots.set(id, group)
    }

    // 2. East harvest field (10, -4): lush border crops + 3 dense golden ripe harvest sections
    addFieldBed(10, -4, 10.2, 6.6, false)
    populateWheatField(fields, this.visualRes, 10, -6.5, 9.2, 1.2, 3, 16, 0.85, mats.cropGold, mats.cropGold, 0.14)
    populateWheatField(fields, this.visualRes, 10, -1.5, 9.2, 1.2, 3, 16, 0.85, mats.cropGold, mats.cropGold, 0.14)

    for (const [id, x] of [
      ['crop-west', 8],
      ['crop-centre', 10],
      ['crop-east', 12],
    ] as const) {
      const position = new THREE.Vector3(x, 0, -4)
      this.harvestPositions.set(id, position)
      const group = new THREE.Group()
      group.name = `harvest section ${id}`
      group.position.copy(position)
      populateWheatField(group, this.visualRes, 0, 0, 1.8, 3.0, 7, 6, 1.12, mats.cropGold, mats.gold, 0.14)
      this.add(group)
      this.harvestSections.set(id, group)
    }

    // 3. South cultivated barley field (-12, 16.5) — well south of canal z = 11.2
    addFieldBed(-12, 16.5, 9.6, 5.6, true)
    populateWheatField(fields, this.visualRes, -12, 16.5, 8.8, 4.8, 9, 16, 0.92, mats.cropGreen, mats.cropGold, 0.14)

    // 4. North-west golden wheat plot (-11, -13.5)
    addFieldBed(-11, -13.5, 9.2, 5.2, false)
    populateWheatField(fields, this.visualRes, -11, -13.5, 8.4, 4.4, 8, 15, 1.05, mats.cropGold, mats.cropGold, 0.14)

    this.add(fields)
  }

  private buildVillage(): void {
    const { mats } = this.visualRes

    // Mudbrick Egyptian village houses placed cleanly off canals, roads, and fields
    const houses: Array<{ x: number; z: number; w: number; d: number; h: number; door: 'n' | 's' | 'e' | 'w' }> = [
      { x: -7.5, z: 18.0, w: 4.8, d: 4.0, h: 2.6, door: 'e' },
      { x: 9.5, z: 18.2, w: 4.8, d: 4.2, h: 2.7, door: 'w' },
      { x: -19.5, z: 18.0, w: 4.4, d: 3.8, h: 2.5, door: 'n' },
      { x: 9.2, z: 25.0, w: 5.0, d: 4.0, h: 2.6, door: 'n' },
    ]
    for (const h of houses) {
      const house = buildVillageHouse(this.visualRes, h.w, h.d, h.h, h.door)
      house.position.set(h.x, 0, h.z)
      this.add(house)
      this.collider(h.x, h.z, h.w * 0.52, h.d * 0.52)
    }

    // Open-courtyard granary pavilion at (8, 8) with twin beehive silos & uncovered central chamber hatch
    const granary = new THREE.Group()
    granary.name = 'granary with underground chamber'

    // Stone courtyard apron & low perimeter curb around stairwell opening (x: 6.5..9.5, z: 4.7..7.8)
    granary.add(
      this.box(7.8, 0.1, 1.2, 8, 0.05, 10.7, mats.limestone),
      this.box(2.1, 0.14, 5.6, 5.2, 0.07, 8.2, mats.limestone),
      this.box(2.1, 0.14, 5.6, 10.8, 0.07, 8.2, mats.limestone),
      // Rear mudbrick enclosure wall & side screen walls
      this.box(7.4, 2.7, 0.42, 8, 1.35, 11.1, mats.mudbrick),
      this.box(7.5, 0.32, 0.52, 8, 2.82, 11.1, mats.mudbrickLight),
      this.box(0.4, 2.4, 5.8, 4.5, 1.2, 8.2, mats.mudbrick),
      this.box(0.4, 2.4, 5.8, 11.5, 1.2, 8.2, mats.mudbrick),
    )

    // Twin traditional Egyptian beehive grain silos on West & East wings (x = 5.5 & 10.5, z = 8.4)
    for (const sx of [5.5, 10.5]) {
      const silo = new THREE.Group()
      silo.position.set(sx, 0.14, 8.5)
      const drum = this.cyl(0.95, 1.08, 2.55, 14, 0, 1.27, 0, mats.mudbrick)
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.96, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
        mats.mudbrickLight,
      )
      dome.scale.set(1, 0.92, 1)
      dome.position.y = 2.52
      const crown = this.cyl(0.28, 0.34, 0.22, 10, 0, 3.38, 0, mats.limestone)
      const hatch = this.box(0.5, 0.48, 0.12, 0, 1.95, -0.96, mats.woodDark)
      silo.add(drum, dome, crown, hatch)
      granary.add(silo)
    }

    // Limestone portico columns + high timber pergola beams over central courtyard (x = 6.35..9.65)
    for (const px of [6.35, 9.65]) {
      for (const pz of [5.2, 8.0, 10.5]) {
        granary.add(
          this.cyl(0.18, 0.22, 3.1, 10, px, 1.62, pz, mats.limestone),
          this.cyl(0.26, 0.18, 0.24, 10, px, 3.22, pz, mats.sandstone),
        )
      }
      granary.add(this.box(0.22, 0.22, 5.8, px, 3.42, 7.8, mats.woodDark))
    }
    for (let bz = 5.2; bz <= 10.6; bz += 0.9) {
      granary.add(this.box(3.8, 0.14, 0.16, 8, 3.55, bz, mats.wood))
    }
    // Grain sacks & amphorae stacked neatly inside granary wings (clear of stairwell x: 6.5..9.5)
    for (const [gx, gz] of [
      [6.1, 9.8],
      [9.9, 9.8],
      [6.2, 6.2],
    ] as const) {
      const sack = buildGrainSack(mats.linen, mats.netRope)
      sack.position.set(gx, 0.14, gz)
      granary.add(sack)
    }
    const jar = buildAmphora(mats.terracotta, 1.0)
    jar.position.set(9.8, 0.14, 6.2)
    granary.add(jar)

    // Solid dressed-limestone masonry embankment carrying the south canal cleanly beneath the granary's rear wall so no brick wall sits inside open water
    granary.add(
      this.box(8.2, 0.22, 2.08, 8, -0.02, 11.18, mats.limestone),
      this.box(0.24, 0.16, 2.12, 3.9, 0.01, 11.18, mats.chamberStone),
      this.box(0.24, 0.16, 2.12, 12.1, 0.01, 11.18, mats.chamberStone),
      // Recessed stone culvert headers framing where the canal enters/exits under the granary terrace
      this.box(0.16, 0.12, 1.38, 3.84, -0.03, 11.2, mats.soilMoist),
      this.box(0.16, 0.12, 1.38, 12.16, -0.03, 11.2, mats.soilMoist),
    )

    this.add(granary)
    // Permanent granary walls, twin silos, portico columns (keeping north entrance & stairwell path open)
    this.collider(4.5, 8.2, 0.3, 3.0)
    this.collider(11.5, 8.2, 0.3, 3.0)
    this.collider(8, 11.1, 3.8, 0.3)
    this.collider(5.5, 8.5, 1.08, 1.08)
    this.collider(10.5, 8.5, 1.08, 1.08)
    for (const px of [6.35, 9.65]) {
      for (const pz of [5.2, 8.0, 10.5]) {
        this.collider(px, pz, 0.24, 0.24)
      }
    }
    this.granaryHatchCollider = this.collider(8, 6.5, 1.48, 1.4, 0, -0.25, 1.6, !this.state.chamberOpen)
    // Open-pit curbs & stairwell guides (active when chamberOpen === true)
    this.chamberActiveColliders.push(
      this.collider(6.32, 6.3, 0.22, 1.75, 0, -3.4, 0.65, this.state.chamberOpen),
      this.collider(9.68, 6.3, 0.22, 1.75, 0, -3.4, 0.65, this.state.chamberOpen),
      this.collider(8, 8.85, 1.55, 0.95, 0, -0.25, 1.6, this.state.chamberOpen),
      // Underground chamber sandstone walls, pillars, central pedestal, and storage jar (minY: -3.4, maxY: -0.05)
      this.collider(4.2, 8.35, 0.28, 3.85, 0, -3.4, -0.05, this.state.chamberOpen),
      this.collider(11.8, 8.35, 0.28, 3.85, 0, -3.4, -0.05, this.state.chamberOpen),
      this.collider(8, 12.0, 3.9, 0.28, 0, -3.4, -0.05, this.state.chamberOpen),
      this.collider(5.25, 4.65, 1.18, 0.28, 0, -3.4, -0.05, this.state.chamberOpen),
      this.collider(10.75, 4.65, 1.18, 0.28, 0, -3.4, -0.05, this.state.chamberOpen),
      this.collider(5.1, 11.3, 0.34, 0.34, 0, -3.4, -0.05, this.state.chamberOpen),
      this.collider(10.9, 11.3, 0.34, 0.34, 0, -3.4, -0.05, this.state.chamberOpen),
      this.collider(8, 8.68, 0.65, 0.36, 0, -3.4, -1.7, this.state.chamberOpen),
      this.collider(10.4, 9.6, 0.32, 0.32, 0, -3.4, -1.4, this.state.chamberOpen),
    )

    // Closed stone & timber trapdoor covering the stairwell pit (x: 6.5..9.5, z: 4.65..7.95)
    const hatchClosed = new THREE.Group()
    hatchClosed.name = 'closed granary floor hatch'
    hatchClosed.add(
      this.box(3.1, 0.16, 3.4, 8, 0.02, 6.3, mats.limestone),
      this.box(2.5, 0.08, 2.85, 8, 0.12, 6.3, mats.woodDark),
      this.box(0.24, 0.1, 2.9, 7.3, 0.14, 6.3, mats.bronze),
      this.box(0.24, 0.1, 2.9, 8.7, 0.14, 6.3, mats.bronze),
    )
    this.chamberHatchClosed = hatchClosed
    this.add(this.chamberHatchClosed)

    // Open hatch curb + slid stone slab beside stairwell when chamberOpen === true
    const hatchOpen = new THREE.Group()
    hatchOpen.name = 'open granary stairwell rim'
    hatchOpen.add(
      this.box(0.26, 0.28, 3.5, 6.45, 0.1, 6.3, mats.limestone),
      this.box(0.26, 0.28, 3.5, 9.55, 0.1, 6.3, mats.limestone),
      this.box(3.36, 0.28, 0.26, 8, 0.1, 7.98, mats.limestone),
      this.box(2.6, 0.16, 1.3, 8, 0.12, 8.95, mats.woodDark),
    )
    this.chamberHatchOpen = hatchOpen
    this.add(this.chamberHatchOpen)

    // Hidden floor mechanism lever/dial at (8, 0, 4.8)
    const mech = new THREE.Group()
    mech.name = 'hidden floor mechanism'
    mech.position.set(8, 0, 4.5)
    mech.add(
      this.cyl(0.32, 0.38, 0.22, 10, 0, 0.11, 0, mats.limestone),
      this.cyl(0.14, 0.16, 0.78, 8, 0, 0.52, 0, mats.bronze),
      new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), mats.gold),
    )
    mech.children[2].position.set(0, 1.0, 0)
    this.mechanism = mech
    this.add(this.mechanism)

    // Carved stone stairs descending into hidden chamber (z = 4.7..7.3)
    this.chamberStairs = new THREE.Group()
    this.chamberStairs.name = 'stairs descending into hidden chamber'
    for (let i = 0; i < 6; i += 1) {
      this.chamberStairs.add(
        this.box(2.7, 0.28, 0.65, 8, -0.24 - i * 0.48, 4.85 + i * 0.46, mats.chamberStone),
      )
    }
    this.add(this.chamberStairs)

    // Underground sandstone vault chamber (x: 4.2..11.8, z: 4.65..12, y: -3..0)
    this.chamberRoom = new THREE.Group()
    this.chamberRoom.name = 'underground granary chamber'
    this.chamberRoom.add(
      // Flagstone floor, perimeter sandstone walls & vaulted ceiling over rear half (z: 7.95..12.0)
      this.box(7.8, 0.3, 7.6, 8, -3.15, 8.35, mats.chamberStone),
      this.box(7.8, 0.28, 4.2, 8, -0.18, 10.05, mats.chamberStone),
      this.box(0.4, 3.1, 7.6, 4.2, -1.5, 8.35, mats.chamberStone),
      this.box(0.4, 3.1, 7.6, 11.8, -1.5, 8.35, mats.chamberStone),
      this.box(7.8, 3.1, 0.4, 8, -1.5, 12.0, mats.chamberStone),
      this.box(2.3, 3.1, 0.4, 5.25, -1.5, 4.65, mats.chamberStone),
      this.box(2.3, 3.1, 0.4, 10.75, -1.5, 4.65, mats.chamberStone),
      // Front upper lintel beam over stairwell entry + rear vault pillars & wall oil sconces
      this.box(3.2, 0.3, 0.4, 8, -0.18, 4.65, mats.sandstone),
      this.box(0.55, 2.9, 0.55, 5.1, -1.55, 11.3, mats.sandstone),
      this.box(0.55, 2.9, 0.55, 10.9, -1.55, 11.3, mats.sandstone),
      this.box(0.32, 0.22, 0.32, 5.1, -1.1, 10.9, mats.bronze),
      this.box(0.32, 0.22, 0.32, 10.9, -1.1, 10.9, mats.bronze),
      new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), mats.flameGlow),
      new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), mats.flameGlow),
      // Central archive chest pedestal
      this.box(1.35, 0.72, 0.95, 8, -2.64, 8.5, mats.sandstone),
    )
    this.chamberRoom.children[this.chamberRoom.children.length - 3].position.set(5.1, -0.92, 10.9)
    this.chamberRoom.children[this.chamberRoom.children.length - 2].position.set(10.9, -0.92, 10.9)
    const vaultJar = buildAmphora(mats.terracotta, 1.05)
    vaultJar.position.set(10.4, -3.0, 9.6)
    this.chamberRoom.add(vaultJar)
    this.add(this.chamberRoom)

    // Missing agricultural register scroll & seal inside underground chamber
    const registerGroup = new THREE.Group()
    registerGroup.name = 'missing agricultural register'
    registerGroup.position.set(8, -2.23, 8.2)
    registerGroup.add(
      this.box(0.95, 0.06, 0.65, 0, 0, 0, mats.missingScroll),
      this.cyl(0.055, 0.055, 0.72, 8, -0.48, 0.04, 0, mats.woodDark),
      this.cyl(0.055, 0.055, 0.72, 8, 0.48, 0.04, 0, mats.woodDark),
      this.cyl(0.09, 0.09, 0.04, 10, 0.22, 0.05, 0.16, mats.gold),
    )
    registerGroup.children[1].rotation.x = Math.PI / 2
    registerGroup.children[2].rotation.x = Math.PI / 2
    this.missingRecord = registerGroup
    this.add(this.missingRecord)

    // Village Scribe NPC moved clear of granary east wall (x = 11.8 collider) facing NW toward the stairwell exit and approach path
    this.scribeGroup = buildStylizedScribe(this.visualRes)
    this.scribeGroup.position.set(ECONOMY_SCRIBE_POS.x, ECONOMY_SCRIBE_POS.y, ECONOMY_SCRIBE_POS.z)
    this.scribeGroup.rotation.y = -2.42
    this.scribeBeacon = buildNpcQuestBeacon(this.visualRes, '#f2b750', '#ad681f')
    this.scribeBeacon.position.set(0, 2.38, 0)
    this.scribeGroup.add(this.scribeBeacon)
    this.add(this.scribeGroup)
    this.collider(ECONOMY_SCRIBE_POS.x, ECONOMY_SCRIBE_POS.z, 0.38, 0.38)

    // Scroll prop used during the staged handover (player -> Scribe -> inspect -> return to player)
    const handoverScroll = new THREE.Group()
    handoverScroll.name = 'scribe handover agricultural register'
    handoverScroll.add(
      this.box(0.56, 0.04, 0.38, 0, 0, 0, mats.missingScroll),
      this.cyl(0.036, 0.036, 0.44, 8, -0.29, 0.025, 0, mats.woodDark),
      this.cyl(0.036, 0.036, 0.44, 8, 0.29, 0.025, 0, mats.woodDark),
      this.cyl(0.055, 0.055, 0.03, 10, 0.12, 0.03, 0.09, mats.gold),
    )
    handoverScroll.children[1].rotation.x = Math.PI / 2
    handoverScroll.children[2].rotation.x = Math.PI / 2
    handoverScroll.visible = false
    this.handoverScroll = handoverScroll
    this.add(this.handoverScroll)

    const scribeDesk = new THREE.Group()
    scribeDesk.name = 'scribe station pavilion'
    scribeDesk.position.set(ECONOMY_SCRIBE_PAVILION_POS.x, ECONOMY_SCRIBE_PAVILION_POS.y, ECONOMY_SCRIBE_PAVILION_POS.z)
    scribeDesk.add(
      // Grounded dressed limestone foundation plinth seated solidly into dry ground (y = -0.08 .. +0.05)
      this.box(2.68, 0.13, 2.68, 0, -0.015, -0.1, mats.limestone),
      this.box(2.76, 0.08, 2.76, 0, -0.04, -0.1, mats.chamberStone),
      // Woven floor mat, wooden writing desk, scroll, ink palette & amphora resting flush on the plinth
      this.box(2.26, 0.04, 2.26, 0, 0.07, -0.1, mats.thatch),
      this.box(0.85, 0.72, 0.62, 0, 0.45, 0, mats.wood),
      this.cyl(0.045, 0.045, 0.5, 8, 0.1, 0.85, 0, mats.linen),
      buildAmphora(mats.terracotta, 0.75),
      // Shaded linen canopy anchored firmly into the limestone plinth (west edge x = 13.12 clears granary collider x = 11.8)
      this.cyl(0.055, 0.065, 2.55, 6, -1.05, 1.32, -1.15, mats.woodDark),
      this.cyl(0.055, 0.065, 2.55, 6, 1.05, 1.32, -1.15, mats.woodDark),
      this.cyl(0.055, 0.065, 2.55, 6, -1.05, 1.32, 0.95, mats.woodDark),
      this.cyl(0.055, 0.065, 2.55, 6, 1.05, 1.32, 0.95, mats.woodDark),
      this.box(2.35, 0.08, 2.35, 0.0, 2.62, -0.1, mats.awningCream),
      this.box(0.28, 0.05, 0.22, -0.2, 0.84, 0.15, mats.lapis),
      // Low stepping stone connecting the Scribe standing spot directly onto the pavilion terrace
      this.box(0.84, 0.06, 0.84, -0.92, 0.01, -1.62, mats.limestoneTrim),
    )
    scribeDesk.children[4].rotation.z = Math.PI / 2
    scribeDesk.children[5].position.set(-0.62, 0.09, -0.1)
    this.add(scribeDesk)
    this.collider(ECONOMY_SCRIBE_PAVILION_POS.x, ECONOMY_SCRIBE_PAVILION_POS.z, 0.45, 0.35)
    for (const [px, pz] of [
      [-1.05, -1.15],
      [1.05, -1.15],
      [-1.05, 0.95],
      [1.05, 0.95],
    ] as const) {
      this.collider(ECONOMY_SCRIBE_PAVILION_POS.x + px, ECONOMY_SCRIBE_PAVILION_POS.z + pz, 0.12, 0.12, 0, -0.1, 2.55)
    }

    // Dedicated livestock paddock safely west of caravan lane at (-5.8, 0, 7.2)
    const livestock = new THREE.Group()
    livestock.name = 'village livestock enclosure and feeding area'
    livestock.position.set(-5.8, 0, 7.2)
    // Post-and-rail wooden paddock
    for (const [fx, fz] of [
      [-2.5, -2.0],
      [0, -2.0],
      [2.5, -2.0],
      [-2.5, 2.0],
      [0, 2.0],
      [2.5, 2.0],
      [-2.5, 0],
      [2.5, 0],
    ] as const) {
      livestock.add(this.cyl(0.07, 0.08, 1.05, 6, fx, 0.52, fz, mats.woodDark))
    }
    livestock.add(
      this.box(5.1, 0.09, 0.1, 0, 0.8, -2.0, mats.wood),
      this.box(5.1, 0.09, 0.1, 0, 0.45, -2.0, mats.wood),
      this.box(5.1, 0.09, 0.1, 0, 0.8, 2.0, mats.wood),
      this.box(5.1, 0.09, 0.1, 0, 0.45, 2.0, mats.wood),
      this.box(0.1, 0.09, 4.1, -2.5, 0.8, 0, mats.wood),
      this.box(0.1, 0.09, 4.1, -2.5, 0.45, 0, mats.wood),
      this.box(0.1, 0.09, 4.1, 2.5, 0.8, 0, mats.wood),
      this.box(0.1, 0.09, 4.1, 2.5, 0.45, 0, mats.wood),
      // Shade canopy & stone water trough + hay mound
      this.box(2.4, 0.08, 1.9, -1.1, 1.65, -0.9, mats.thatch),
      this.cyl(0.06, 0.07, 1.65, 6, -2.1, 0.82, -1.7, mats.woodDark),
      this.cyl(0.06, 0.07, 1.65, 6, -0.1, 0.82, -1.7, mats.woodDark),
      this.box(1.5, 0.42, 0.65, 1.1, 0.21, -1.2, mats.limestone),
      this.box(1.25, 0.12, 0.45, 1.1, 0.4, -1.2, mats.waterCanal),
      this.box(1.1, 0.35, 0.9, -1.1, 0.18, 1.0, mats.thatch),
    )
    // Paddock perimeter fences prevent walking straight through fence rails
    this.collider(-5.8, 5.2, 2.55, 0.15)
    this.collider(-5.8, 9.2, 2.55, 0.15)
    this.collider(-8.3, 7.2, 0.15, 2.05)
    this.collider(-3.3, 7.2, 0.15, 2.05)

    // Two stylized farm goats wandering & grazing smoothly inside paddock
    for (const [idx, ax, az, rx, rz, rot] of [
      [0, -0.7, -0.35, 0.55, 0.42, 0.5],
      [1, 0.95, 0.65, 0.55, 0.52, -2.1],
    ] as const) {
      const goat = buildStylizedGoat(this.visualRes)
      goat.position.set(ax, 0, az)
      goat.rotation.y = rot
      livestock.add(goat)
      this.goatEntries.push({ group: goat, cx: ax, cz: az, rx, rz, phase: idx * 2.4, walkPhase: idx * 1.1 })
    }
    this.add(livestock)

    // Hitching post & watering trough south of the east-west corridor so opening the chamber never softlocks the player
    const hitch = new THREE.Group()
    hitch.position.set(5.45, 0, 4.75)
    hitch.rotation.y = Math.PI / 2
    hitch.add(
      this.cyl(0.07, 0.08, 1.2, 6, 0, 0.6, -0.9, mats.woodDark),
      this.cyl(0.07, 0.08, 1.2, 6, 0, 0.6, 0.9, mats.woodDark),
      this.box(0.1, 0.1, 2.0, 0, 1.05, 0, mats.wood),
      this.box(0.7, 0.36, 1.2, 0.45, 0.18, 0, mats.limestone),
    )
    this.add(hitch)
    this.collider(5.45, 4.75, 0.95, 0.35)

    // Donkey caravan at (4, 0, 4) walking north along x = 4 to market quay (4, 0, -12)
    this.donkeys = new THREE.Group()
    this.donkeys.name = 'donkey caravan'
    this.donkeys.position.set(4, 0, 4)
    this.donkeyLeft = buildStylizedDonkey(this.visualRes, mats.donkeyGrey)
    this.donkeyLeft.name = 'rideable grey donkey'
    this.donkeyLeft.position.set(-1.15, 0, 0)
    attachDonkeyRidingTack(this.visualRes, this.donkeyLeft)
    this.donkeyRight = buildStylizedDonkey(this.visualRes, mats.donkeyTan)
    this.donkeyRight.name = 'rideable tan donkey'
    this.donkeyRight.position.set(1.15, 0, 0.35)
    this.donkeys.add(this.donkeyLeft, this.donkeyRight)

    const cargoGroup = new THREE.Group()
    cargoGroup.name = 'donkey grain panniers'
    for (const [cx, cz, isRiderMount] of [
      [-1.15, 0, true],
      [1.15, 0.35, false],
    ] as const) {
      const pannierZ = isRiderMount ? cz + 0.28 : cz
      for (const side of [-0.42, 0.42]) {
        const sack = buildGrainSack(
          mats.linen,
          mats.netRope,
          isRiderMount ? 0.26 : 0.34,
          isRiderMount ? 0.36 : 0.44,
          isRiderMount ? 0.24 : 0.3,
        )
        sack.position.set(cx + (isRiderMount ? side * 0.92 : side), isRiderMount ? 0.80 : 0.85, pannierZ)
        sack.rotation.z = side < 0 ? 0.25 : -0.25
        cargoGroup.add(sack)
      }
      const topSack = buildGrainSack(
        mats.thatch,
        mats.netRope,
        isRiderMount ? 0.30 : 0.38,
        isRiderMount ? 0.28 : 0.42,
        isRiderMount ? 0.24 : 0.32,
      )
      topSack.position.set(cx, isRiderMount ? 1.07 : 1.12, isRiderMount ? cz + 0.36 : cz)
      topSack.name = isRiderMount ? 'rider donkey rear grain roll' : 'pack donkey top sack'
      cargoGroup.add(topSack)
    }
    this.donkeyCargo = cargoGroup
    this.donkeyCargo.visible = false
    this.donkeys.add(this.donkeyCargo)
    this.add(this.donkeys)
  }

  private buildMarketAndHarbour(): void {
    const { mats } = this.visualRes
    const market = new THREE.Group()
    market.name = 'EgyptianMarketplace'

    // Market stone paving courtyard
    market.add(this.box(13.5, 0.08, 7.6, 4, 0.04, -13.2, mats.sandPath))

    // Three detailed market stalls at x = 0, 4, 8, z = -14
    for (let idx = 0; idx < 3; idx += 1) {
      const x = idx * 4
      const stall = new THREE.Group()
      stall.position.set(x, 0, -14)
      // Timber counter & four corner posts + striped linen canopy
      stall.add(
        this.box(3.3, 0.92, 1.7, 0, 0.46, 0, mats.wood),
        this.box(3.45, 0.12, 1.85, 0, 0.95, 0, mats.sandstone),
        this.cyl(0.08, 0.09, 2.7, 8, -1.6, 1.35, -0.85, mats.woodDark),
        this.cyl(0.08, 0.09, 2.7, 8, 1.6, 1.35, -0.85, mats.woodDark),
        this.cyl(0.08, 0.09, 2.45, 8, -1.6, 1.22, 0.85, mats.woodDark),
        this.cyl(0.08, 0.09, 2.45, 8, 1.6, 1.22, 0.85, mats.woodDark),
      )
      const awning = this.box(3.9, 0.08, 2.8, 0, 2.55, 0.12, idx === 1 ? mats.awningStripe : mats.awningCream)
      awning.rotation.x = 0.14
      stall.add(awning)

      // Display goods on top of stall counter
      const jar = buildAmphora(mats.terracotta, 0.72)
      jar.position.set(-1.05, 1.01, -0.2)
      const basket = idx === 2
        ? buildFishBasket(this.visualRes, 0.34, 0.28)
        : buildWickerBasket(mats.wicker, mats.cropGold, 0.34, 0.28)
      basket.position.set(0.15, 1.01, 0.1)
      const sack = buildGrainSack(mats.linen, mats.netRope, 0.3, 0.42, 0.26)
      sack.position.set(1.0, 1.01, -0.1)
      stall.add(jar, basket, sack)

      market.add(stall)
      this.collider(x, -14, 1.65, 0.92)
    }

    // Weighing station support gallows placed beside stalls at (1.5, 0, -12.2) so caravan stops cleanly at (4, -12)
    const scaleStand = new THREE.Group()
    scaleStand.position.set(1.5, 0, -12.2)
    scaleStand.add(
      this.cyl(0.32, 0.38, 0.18, 10, 0, 0.09, 0, mats.limestone),
      this.cyl(0.08, 0.1, 2.15, 8, 0, 1.15, 0, mats.woodDark),
      new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), mats.gold),
    )
    scaleStand.children[2].position.set(0, 2.26, 0)
    market.add(scaleStand)

    // Pivoting balance beam & hanging bronze pans
    this.marketScale = new THREE.Group()
    this.marketScale.name = 'grain weighing scale'
    this.marketScale.position.set(1.5, 2.08, -12.2)
    this.marketScale.add(this.box(2.5, 0.09, 0.11, 0, 0, 0, mats.bronze))
    for (const px of [-1.02, 1.02]) {
      this.marketScale.add(
        this.cyl(0.015, 0.015, 0.75, 5, px, -0.38, -0.18, mats.netRope),
        this.cyl(0.015, 0.015, 0.75, 5, px, -0.38, 0.18, mats.netRope),
        this.cyl(0.42, 0.3, 0.1, 12, px, -0.78, 0, mats.gold),
      )
    }
    this.add(this.marketScale)
    this.collider(1.5, -12.2, 0.38, 0.38)

    // Delivered grain sacks cluster at (2.2, 0, -11.0)
    const grainPile = new THREE.Group()
    grainPile.name = 'delivered grain sacks'
    grainPile.position.set(2.2, 0, -11.0)
    for (const [sx, sz, rot] of [
      [-0.35, -0.2, 0.2],
      [0.25, -0.1, -0.3],
      [-0.05, 0.32, 0.1],
    ] as const) {
      const sack = buildGrainSack(mats.linen, mats.netRope, 0.42, 0.56, 0.36)
      sack.position.set(sx, 0, sz)
      sack.rotation.y = rot
      grainPile.add(sack)
    }
    this.marketGrain = grainPile
    this.add(this.marketGrain)
    this.collider(2.2, -11.0, 0.52, 0.46)

    // Delivered fish wicker basket at (6.4, 0, -11.5)
    const mFish = buildFishBasket(this.visualRes, 0.52, 0.42)
    mFish.name = 'delivered fish basket'
    mFish.position.set(6.4, 0, -11.5)
    this.marketFish = mFish
    this.add(this.marketFish)
    this.collider(6.4, -11.5, 0.46, 0.46)
    this.add(market)

    // Fishermen's harbour shelter & plank dock at (18.4, 0, 10)
    const harbour = new THREE.Group()
    harbour.name = 'fishermen shelters and net racks'
    harbour.position.set(18.4, 0, 10)
    harbour.add(
      // Timber plank pier deck extending slightly over the river edge
      this.box(4.2, 0.14, 3.8, 0.2, 0.1, 0, mats.wood),
      this.cyl(0.11, 0.12, 0.9, 7, 2.0, -0.1, -1.6, mats.woodDark),
      this.cyl(0.11, 0.12, 0.9, 7, 2.0, -0.1, 1.6, mats.woodDark),
      // Open-sided thatch shade canopy
      this.cyl(0.08, 0.09, 2.3, 7, -1.2, 1.25, -1.2, mats.woodDark),
      this.cyl(0.08, 0.09, 2.3, 7, -1.2, 1.25, 1.2, mats.woodDark),
      this.cyl(0.08, 0.09, 2.1, 7, 0.8, 1.15, -1.2, mats.woodDark),
      this.cyl(0.08, 0.09, 2.1, 7, 0.8, 1.15, 1.2, mats.woodDark),
      this.box(2.6, 0.12, 3.0, -0.2, 2.32, 0, mats.thatch),
      // Wooden net-drying A-frame rack
      this.box(0.08, 1.75, 0.08, 1.35, 0.95, -0.9, mats.woodDark),
      this.box(0.08, 1.75, 0.08, 1.35, 0.95, 0.9, mats.woodDark),
      this.box(0.08, 0.08, 2.0, 1.35, 1.75, 0, mats.wood),
    )
    const dryingNet = buildPierDryingFishingNet(this.visualRes)
    dryingNet.position.set(1.35, 1.76, -0.14)
    this.dryingFishingNet = dryingNet
    harbour.add(dryingNet)
    const pierJar = buildAmphora(mats.terracotta, 0.9)
    pierJar.position.set(-1.0, 0.17, -0.8)
    harbour.add(pierJar)
    this.add(harbour)
    this.collider(17.2, 8.8, 0.16, 0.16)
    this.collider(17.2, 11.2, 0.16, 0.16)
    this.collider(19.75, 10, 0.18, 0.95)

    // Cast 3D woven fishing net spread from pier tie-stakes out into the Nile
    const netGroup = buildPierCastFishingNet(this.visualRes)
    netGroup.position.set(19.6, 0.15, 10)
    this.fishingNet = netGroup
    this.add(this.fishingNet)

    // Caught fish wicker basket on pier planks
    const fBasket = buildFishBasket(this.visualRes, 0.45, 0.42)
    fBasket.name = 'caught fish basket'
    fBasket.position.set(19.8, 0.17, 10.7)
    this.fishBasket = fBasket
    this.add(this.fishBasket)

    // Nile transport boat group: centered boatHull (0,0,0) rotated +PI/2 so local +Z is the bow and heading matches ExplorerController yaw
    this.boat = new THREE.Group()
    this.boat.name = 'traditional wooden Nile transport boat'
    this.boat.position.set(this.state.boatPosX, 0, this.state.boatPosZ)
    this.boat.rotation.y = this.state.boatHeading
    this.boatHull = buildNileBoat(this.visualRes)
    this.boatHull.position.set(0, -0.04, 0)
    this.boatHull.rotation.y = Math.PI / 2

    const boatCargoGroup = new THREE.Group()
    boatCargoGroup.name = 'boat agricultural cargo and fish'
    const bSack = buildGrainSack(mats.linen, mats.netRope, 0.42, 0.56, 0.36)
    bSack.position.set(-0.95, 0.28, 0)
    const bFish = buildFishBasket(this.visualRes, 0.42, 0.36)
    bFish.position.set(-0.35, 0.28, 0.15)
    boatCargoGroup.add(bSack, bFish)
    boatCargoGroup.visible = false
    this.boatCargo = boatCargoGroup
    this.boatHull.add(this.boatCargo)
    const boatNet = buildBoatFishingNet(this.visualRes)
    boatNet.position.set(0.35, 0.57, -0.82)
    this.boatNet = boatNet
    this.boatHull.add(this.boatNet)

    // V-shaped stern wake ribbons + trailing foam sheen driven smoothly by boat speed
    const wakeGroup = new THREE.Group()
    wakeGroup.name = 'subtle Nile boat wake'
    wakeGroup.position.set(0, 0.075, -2.35)
    this.boatWakeMaterials = []
    for (const side of [-1, 1] as const) {
      const mat = new THREE.MeshBasicMaterial({ color: '#e2f4ec', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })
      const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 2.5), mat)
      ribbon.rotation.x = -Math.PI / 2
      ribbon.rotation.z = side * -0.28
      ribbon.position.set(side * 0.62, 0, -1.05)
      wakeGroup.add(ribbon)
      this.boatWakeMaterials.push(mat)
    }
    const foamMat = new THREE.MeshBasicMaterial({ color: '#d8f1e5', transparent: true, opacity: 0, depthWrite: false })
    const foam = new THREE.Mesh(new THREE.CircleGeometry(0.68, 20), foamMat)
    foam.rotation.x = -Math.PI / 2
    foam.scale.set(0.95, 1.85, 1)
    foam.position.set(0, -0.002, -0.75)
    wakeGroup.add(foam)
    this.boatWakeMaterials.push(foamMat)
    wakeGroup.visible = false
    this.boatWake = wakeGroup

    this.boat.add(this.boatWake)
    this.boat.add(this.boatHull)
    this.add(this.boat)
    this.boatCollider = this.collider(this.state.boatPosX, this.state.boatPosZ, BOAT_HULL_HALF_BEAM, 2.4, this.state.boatHeading, -0.5, 1.4, true)
  }

  private buildStateAdministration(): void {
    const { mats } = this.visualRes
    const admin = new THREE.Group()
    admin.name = 'state administration and agricultural map'

    // Stepped limestone plaza terrace & main pylon facade at (-20, 0, -22)
    admin.add(
      this.box(12.2, 0.22, 8.6, -20, 0.11, -20.5, mats.limestone),
      this.box(9.6, 4.1, 5.0, -20, 2.15, -22.2, mats.limestone),
      // Top Egyptian cavetto cornice & lapis frieze
      this.box(10.2, 0.38, 5.6, -20, 4.35, -22.2, mats.limestoneTrim),
      this.box(9.8, 0.18, 5.2, -20, 4.0, -22.2, mats.lapis),
      // Cedar double administrative entrance doors
      this.box(1.9, 2.75, 0.18, -20, 1.5, -19.65, mats.woodDark),
      this.box(2.3, 0.26, 0.32, -20, 2.98, -19.65, mats.sandstone),
    )

    // Two papyriform portico columns + lotus capitals flank the map without covering its face (z = -18.7)
    for (const [side, cx] of [['left', -23.4], ['right', -16.6]] as const) {
      const column = new THREE.Group()
      column.name = `agriculture map portico column ${side}`
      column.position.set(cx, 0, -18.7)
      column.add(
        this.cyl(0.36, 0.42, 0.25, 12, 0, 0.34, 0, mats.sandstone),
        this.cyl(0.28, 0.34, 3.6, 12, 0, 2.2, 0, mats.limestoneTrim),
        this.cyl(0.46, 0.28, 0.42, 12, 0, 4.1, 0, mats.sandstone),
      )
      admin.add(column)
      this.collider(cx, -18.7, 0.38, 0.38)
    }
    admin.add(this.box(8.8, 0.44, 1.35, -20, 4.46, -18.9, mats.limestone))

    // Flanking stone obelisks with gilded tips
    for (const ox of [-25.3, -14.7]) {
      admin.add(
        this.box(0.85, 0.5, 0.85, ox, 0.25, -17.6, mats.chamberStone),
        this.cyl(0.16, 0.3, 3.2, 4, ox, 2.05, -17.6, mats.sandstone),
      )
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.45, 4), mats.gold)
      tip.rotation.y = Math.PI / 4
      tip.position.set(ox, 3.85, -17.6)
      admin.add(tip)
      this.collider(ox, -17.6, 0.44, 0.44)
    }

    // Two carved stone scribe lecterns at (-22.5, -18) and (-17.5, -18)
    for (const lx of [-22.5, -17.5]) {
      admin.add(
        this.box(1.35, 0.82, 0.9, lx, 0.52, -18.0, mats.sandstone),
        this.box(1.5, 0.14, 1.05, lx, 0.96, -18.0, mats.limestoneTrim),
      )
      this.collider(lx, -18.0, 0.76, 0.52)
    }

    this.add(admin)
    // Extend facade collider to z = -19.4 to seal the snag pocket behind the front terrace columns.
    this.collider(-20, -22.2, 4.8, 2.8)

    // Framed cadastral agricultural Nile map mounted flush on facade between central columns
    const mapGroup = new THREE.Group()
    mapGroup.name = 'agricultural administration map'
    mapGroup.position.set(-20, 2.15, -19.52)
    mapGroup.add(
      this.box(4.8, 2.4, 0.12, 0, 0, 0, mats.woodDark),
      this.box(4.45, 2.08, 0.14, 0, 0, 0.02, mats.adminMap),
    )
    this.administrationMap = mapGroup
    this.add(this.administrationMap)

    // Agriculture Steward NPC standing on the plaza approach road clear of terrace steps, lecterns, and wheat plot
    this.stewardGroup = buildStylizedSteward(this.visualRes)
    this.stewardGroup.name = 'agriculture steward npc'
    this.stewardGroup.position.set(ECONOMY_STEWARD_POS.x, ECONOMY_STEWARD_POS.y, ECONOMY_STEWARD_POS.z)
    this.stewardGroup.rotation.y = -0.35
    this.stewardBeacon = buildNpcQuestBeacon(this.visualRes, '#42c3a2', '#105d4e')
    this.stewardBeacon.position.set(0, 2.38, 0)
    this.stewardGroup.add(this.stewardBeacon)
    this.add(this.stewardGroup)
    this.collider(ECONOMY_STEWARD_POS.x, ECONOMY_STEWARD_POS.z, 0.36, 0.36)

    // Old marketplace papyrus scroll & royal state register scroll resting atop the lecterns
    const oldRec = new THREE.Group()
    oldRec.name = 'old marketplace record'
    oldRec.position.set(-22.5, 1.06, -18.0)
    oldRec.add(
      this.box(1.15, 0.05, 0.72, 0, 0, 0, mats.oldScroll),
      this.cyl(0.055, 0.055, 0.78, 8, -0.58, 0.04, 0, mats.woodDark),
      this.cyl(0.055, 0.055, 0.78, 8, 0.58, 0.04, 0, mats.woodDark),
    )
    oldRec.children[1].rotation.x = Math.PI / 2
    oldRec.children[2].rotation.x = Math.PI / 2
    this.oldRecord = oldRec
    this.add(this.oldRecord)

    const stateRec = new THREE.Group()
    stateRec.name = 'state agricultural record'
    stateRec.position.set(-17.5, 1.06, -18.0)
    stateRec.add(
      this.box(1.15, 0.05, 0.72, 0, 0, 0, mats.stateScroll),
      this.cyl(0.055, 0.055, 0.78, 8, -0.58, 0.04, 0, mats.lapis),
      this.cyl(0.055, 0.055, 0.78, 8, 0.58, 0.04, 0, mats.lapis),
    )
    stateRec.children[1].rotation.x = Math.PI / 2
    stateRec.children[2].rotation.x = Math.PI / 2
    this.stateRecord = stateRec
    this.add(this.stateRecord)
  }

  private buildAmbientWildlifeAndAtmosphere(): void {
    const { mats } = this.visualRes

    // Pasture cattle grazing safely on open green meadows clear of fields, roads, canals, and colliders
    const cattleGroup = new THREE.Group()
    cattleGroup.name = 'EgyptianPastureCattle'
    const cattleSpecs: ReadonlyArray<{ x: number; z: number; rx: number; rz: number; rot: number; phase: number; mat: THREE.Material }> = [
      { x: -20.2, z: -4.2, rx: 0.85, rz: 0.65, rot: 0.7, phase: 4.3, mat: mats.donkeyTan },
      { x: -19.2, z: -2.1, rx: 0.75, rz: 0.55, rot: -1.9, phase: 1.5, mat: mats.donkeyMuzzle },
      { x: 32.8, z: 2.5, rx: 0.85, rz: 1.4, rot: 2.4, phase: 3.1, mat: mats.donkeyGrey },
    ]
    cattleSpecs.forEach((spec, idx) => {
      const ox = buildStylizedCattle(this.visualRes, spec.mat)
      ox.name = `Egyptian longhorn ox ${idx + 1}`
      ox.position.set(spec.x, 0, spec.z)
      ox.rotation.y = spec.rot
      cattleGroup.add(ox)
      this.cattleEntries.push({
        group: ox,
        cx: spec.x,
        cz: spec.z,
        rx: spec.rx,
        rz: spec.rz,
        phase: spec.phase,
        walkPhase: idx * 1.4,
      })
    })
    this.add(cattleGroup, true, true)

    // Soaring Nile egrets / ibises circling gently above the river corridor and agricultural fields
    const birdGroup = new THREE.Group()
    birdGroup.name = 'NileSoaringBirds'
    const birdSpecs: ReadonlyArray<{ cx: number; cz: number; rx: number; rz: number; alt: number; speed: number; phase: number }> = [
      { cx: 23.6, cz: 3.0, rx: 6.2, rz: 12.5, alt: 9.2, speed: 0.22, phase: 0.0 },
      { cx: 24.4, cz: -8.0, rx: 5.0, rz: 10.0, alt: 10.6, speed: 0.19, phase: 2.2 },
      { cx: 22.8, cz: 10.5, rx: 5.8, rz: 9.0, alt: 8.6, speed: 0.25, phase: 4.1 },
      { cx: -7.5, cz: -5.5, rx: 8.5, rz: 7.0, alt: 11.2, speed: 0.16, phase: 1.3 },
      { cx: -11.0, cz: 8.0, rx: 7.5, rz: 6.5, alt: 10.1, speed: 0.18, phase: 3.7 },
    ]
    birdSpecs.forEach((spec, idx) => {
      const bird = buildStylizedBird(this.visualRes)
      bird.name = `Nile bird ${idx + 1}`
      bird.position.set(spec.cx + spec.rx, spec.alt, spec.cz)
      birdGroup.add(bird)
      this.birdEntries.push({ group: bird, ...spec })
    })
    this.add(birdGroup, false, false)

    // Lightweight GPU-animated sunlit dust motes drifting across the Nile settlement
    const motes = createAmbientDustMotes(this.visualRes, 84)
    this.add(motes, false, false)
  }

  private buildEvidenceMarkers(): void {
    const { mats } = this.visualRes
    for (const record of ECONOMY_EVIDENCE) {
      const marker = new THREE.Group()
      marker.name = `economy-evidence-${record.id}`
      marker.position.copy(record.position)
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 8, 18), mats.gold)
      ring.rotation.x = Math.PI / 2
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), mats.gold)
      gem.position.y = 0.25
      marker.add(ring, gem)
      this.add(marker)
    }
  }

  private buildStationMarker(id: EconomyActivityId): void {
    const p = stationInfo[id].position
    const root = new THREE.Group()
    root.name = `economy station ${id}`
    if (id === 'irrigation') {
      // Positioned cleanly beside the bronze handwheel on the east bank so it never clips the sluice wing walls
      root.position.set(-16.15, 0.06, 6.0)
    } else {
      root.position.set(p.x, 0.06, p.z)
    }
    const ringMat = new THREE.MeshStandardMaterial({
      color: '#42c3a2',
      emissive: '#105d4e',
      emissiveIntensity: 0.75,
      roughness: 0.35,
    })
    const radius = id === 'irrigation' ? 0.62 : id === 'scribe-briefing' || id === 'scribe-confirm' ? 0.27 : 1.15
    const tube = id === 'irrigation' ? 0.055 : id === 'scribe-briefing' || id === 'scribe-confirm' ? 0.036 : 0.075
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, 24), ringMat)
    ring.rotation.x = Math.PI / 2
    root.add(ring)
    this.add(root, false, false)
    this.stationMarkers.set(id, root)
  }

  private buildReturnGateway(): {
    left: THREE.Group
    right: THREE.Group
    glow: THREE.MeshStandardMaterial
    portalMaterial: THREE.MeshBasicMaterial
    portalRimMaterial: THREE.MeshStandardMaterial
    collider: BoxCollider
  } {
    const { mats } = this.visualRes
    const glow = new THREE.MeshStandardMaterial({
      color: '#f2b750',
      emissive: '#ad681f',
      emissiveIntensity: 1.15,
      roughness: 0.35,
    })
    const portalMaterial = new THREE.MeshBasicMaterial({
      color: '#147f88',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    })
    const portalRimMaterial = new THREE.MeshStandardMaterial({
      color: '#65ddd1',
      emissive: '#0d7774',
      emissiveIntensity: 0.85,
      metalness: 0.3,
      roughness: 0.28,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
    const root = new THREE.Group()
    root.name = 'EconomyReturnGateway'
    root.position.set(0, 0, 13)

    // Stepped sandstone pylon towers, cavetto lintel and lapis frieze.
    root.add(
      this.box(2.3, 0.35, 1.5, -3.0, 0.17, 0, mats.chamberStone),
      this.box(2.3, 0.35, 1.5, 3.0, 0.17, 0, mats.chamberStone),
      this.box(2.1, 6.4, 1.25, -3.0, 3.2, 0, mats.sandstone),
      this.box(2.1, 6.4, 1.25, 3.0, 3.2, 0, mats.sandstone),
      this.box(8.4, 1.2, 1.35, 0, 6.25, 0, mats.limestoneTrim),
      this.box(8.8, 0.35, 1.55, 0, 6.95, 0, mats.sandstone),
      this.box(7.8, 0.18, 1.42, 0, 5.75, 0, mats.lapis),
    )

    // Carved inset panels and gold register marks give both pylons a finished, monumental face.
    for (const [side, x] of [['left', -3.0], ['right', 3.0]] as const) {
      const pylonRelief = new THREE.Group()
      pylonRelief.name = `economy-return-pylon-${side}-relief`
      pylonRelief.position.x = x
      pylonRelief.add(
        this.box(1.18, 4.72, 0.055, 0, 3.18, 0.66, mats.chamberStone),
        this.box(0.07, 4.9, 0.07, -0.68, 3.18, 0.70, mats.limestoneTrim),
        this.box(0.07, 4.9, 0.07, 0.68, 3.18, 0.70, mats.limestoneTrim),
        this.box(1.36, 0.08, 0.07, 0, 5.62, 0.70, mats.gold),
        this.box(1.36, 0.08, 0.07, 0, 0.74, 0.70, mats.gold),
      )
      for (let mark = 0; mark < 5; mark += 1) {
        const y = 1.25 + mark * 0.78
        pylonRelief.add(
          this.box(0.30, 0.06, 0.05, 0, y, 0.735, mats.gold),
          this.box(0.12, 0.20, 0.05, 0, y + 0.16, 0.735, mats.bronze),
        )
        const rosette = this.cyl(0.075, 0.075, 0.05, 10, 0, y + 0.37, 0.75, mats.gold)
        rosette.rotation.x = Math.PI / 2
        pylonRelief.add(rosette)
      }
      root.add(pylonRelief)
    }

    // Winged sun disc: mirrored feather rows flank the central gold sun emblem.
    const wingedSun = new THREE.Group()
    wingedSun.name = 'economy-return-winged-sun-relief'
    wingedSun.position.z = 0.78
    const sunDisc = this.cyl(0.34, 0.34, 0.16, 16, 0, 6.25, 0, glow)
    sunDisc.rotation.x = Math.PI / 2
    wingedSun.add(sunDisc)
    wingedSun.add(
      this.box(2.6, 0.12, 0.09, 0, 6.25, 0.02, mats.gold),
      this.box(0.68, 0.08, 0.08, 0, 5.93, 0.02, mats.bronze),
    )
    for (const side of [-1, 1] as const) {
      for (let feather = 0; feather < 5; feather += 1) {
        const x = side * (0.48 + feather * 0.26)
        const y = 6.25 - feather * 0.045
        const upper = this.box(0.58, 0.075, 0.07, x, y + 0.12, 0, mats.gold)
        const lower = this.box(0.48, 0.065, 0.07, x, y - 0.02, 0, mats.limestoneTrim)
        upper.rotation.z = -side * 0.10
        lower.rotation.z = -side * 0.10
        wingedSun.add(upper, lower)
      }
    }
    root.add(wingedSun)

    // A concealed turquoise aperture fades in only after the return gate has been earned.
    const portal = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 4.72), portalMaterial)
    portal.name = 'economy-return-portal-surface'
    portal.position.set(0, 2.68, -0.83)
    portal.renderOrder = 1
    const portalRim = new THREE.Mesh(new THREE.TorusGeometry(1.34, 0.055, 8, 48), portalRimMaterial)
    portalRim.name = 'economy-return-portal-rim'
    portalRim.position.set(0, 2.68, -0.76)
    portalRim.scale.y = 1.62
    portalRim.renderOrder = 2
    root.add(portal, portalRim)

    const buildDoor = (side: 'left' | 'right'): THREE.Group => {
      const isLeft = side === 'left'
      const door = new THREE.Group()
      door.name = `economy-return-${side}-door`
      door.position.set(isLeft ? -3.05 : 3.05, 0, -0.58)
      const centerX = isLeft ? 1.525 : -1.525
      door.add(
        this.box(3.05, 5.4, 0.24, centerX, 2.7, 0, mats.woodDark),
        this.box(1.92, 3.86, 0.055, centerX, 2.7, 0.15, mats.chamberStone),
        this.box(2.16, 0.08, 0.06, centerX, 4.68, 0.19, mats.gold),
        this.box(2.16, 0.08, 0.06, centerX, 0.72, 0.19, mats.gold),
        this.box(0.07, 4.02, 0.06, centerX - 1.08, 2.7, 0.19, mats.gold),
        this.box(0.07, 4.02, 0.06, centerX + 1.08, 2.7, 0.19, mats.gold),
        this.box(0.58, 1.12, 0.07, centerX, 2.7, 0.22, mats.lapis),
      )
      const medallion = this.cyl(0.25, 0.25, 0.08, 14, centerX, 2.7, 0.28, mats.gold)
      medallion.rotation.x = Math.PI / 2
      const medallionCore = this.cyl(0.13, 0.13, 0.085, 12, centerX, 2.7, 0.33, glow)
      medallionCore.rotation.x = Math.PI / 2
      door.add(medallion, medallionCore)
      for (let glyph = 0; glyph < 3; glyph += 1) {
        door.add(
          this.box(0.26, 0.055, 0.045, centerX, 3.55 + glyph * 0.22, 0.255, mats.gold),
          this.box(0.18, 0.055, 0.045, centerX, 1.80 - glyph * 0.22, 0.255, mats.gold),
        )
      }
      return door
    }
    const left = buildDoor('left')
    const right = buildDoor('right')

    root.add(left, right, this.box(0.18, 1.6, 0.14, 0, 3.3, -0.76, glow))
    this.add(root)
    this.collider(-3.0, 13, 0.98, 0.62)
    this.collider(3.0, 13, 0.98, 0.62)
    const collider = { x: 0, z: 13, hx: 1.95, hz: 0.55, cos: 1, sin: 0, active: true }
    this.colliders.push(collider)
    return { left, right, glow, portalMaterial, portalRimMaterial, collider }
  }}
