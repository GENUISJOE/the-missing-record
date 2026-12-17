import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { Input } from '../../engine/input'
import type { Renderer } from '../../engine/renderer'
import { resolveCircleBoxCollisions } from '../archive/collision'
import type { BoxCollider } from '../archive/types'
import { ExplorerController } from './explorer-controller'
import { ECONOMY_ACTIVITY_IDS, type EconomyActivityId } from './economy-types'
import {
  buildAmphora,
  buildDatePalm,
  buildGrainSack,
  buildNileBoat,
  buildStylizedDonkey,
  buildStylizedGoat,
  buildStylizedScribe,
  buildVillageHouse,
  buildWickerBasket,
  buildWoodenBridge,
  createEconomyVisualResources,
  createSkyDome,
  populateWheatField,
  stepDonkeyRig,
  stepGoatRig,
  stepScribeRig,
  type DonkeyAnimRig,
  type EconomyVisualResources,
  type GoatAnimRig,
  type ScribeAnimRig,
} from './economy-visuals'
import type { PlayableWorld, WorldCollisionContext, WorldEvidenceRecord, WorldHudState, WorldInteraction } from './types'

export const ECONOMY_BOUNDS = { minX: -36, maxX: 36, minZ: -34, maxZ: 31 } as const
export const ECONOMY_CAMERA_BOUNDS = { minX: -39, maxX: 39, minZ: -37, maxZ: 34, minY: -2.5, maxY: 18 } as const
export const ECONOMY_SPAWN = { x: 0, y: 0, z: 14, yaw: Math.PI } as const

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
const DEFAULT_STATE: EconomyActivityState = { irrigationGatesOpen: false, irrigationCanalRepaired: false, plantedPlots: [], harvestedSections: [], produce: 0, fishingStarted: false, fishCaught: 0, boatCargoLoaded: false, boatCargoProduce: 0, boatCargoFish: 0, boatJourneyProgress: 0, boatArrived: false, boatUnloaded: false, donkeyCargoLoaded: false, donkeyCargoProduce: 0, caravanJourneyProgress: 0, caravanArrived: false, donkeyUnloaded: false, marketGrain: 0, marketFish: 0, grainWeighed: false, fishExchanged: false, tradeCompleted: false, stateAdminInspected: false, stateMapExamined: false, oldRecordViewed: false, stateRecordViewed: false, discrepancyIdentified: false, mechanismActivated: false, chamberOpen: false, chamberEntered: false, missingRecordCollected: false, scribeConfirmed: false }

const stationInfo: Record<EconomyActivityId, { label: string; position: THREE.Vector3; prerequisite?: EconomyActivityId }> = {
  'scribe-briefing': { label: 'استمع إلى تكليف الكاتب داخل مخزن الحبوب', position: new THREE.Vector3(12, 0, 8) },
  irrigation: { label: 'افتح بوابة القناة ثم أصلح الجزء المتضرر', position: new THREE.Vector3(-18, 0, 6), prerequisite: 'scribe-briefing' },
  sowing: { label: 'ازرع الأخاديد المحددة في الحقل', position: new THREE.Vector3(-10, 0, -3), prerequisite: 'irrigation' },
  harvest: { label: 'احصد أقسام الحقل الناضج', position: new THREE.Vector3(10, 0, -4), prerequisite: 'sowing' },
  fishing: { label: 'اسحب شبكة الصيد إلى القارب', position: new THREE.Vector3(19, 0, 10), prerequisite: 'harvest' },
  'boat-transport': { label: 'حمّل البضائع وأبحر بها إلى المرسى', position: new THREE.Vector3(16, 0, 15), prerequisite: 'fishing' },
  'donkey-transport': { label: 'حمّل الحمير وانضم إلى القافلة', position: new THREE.Vector3(4, 0, 4), prerequisite: 'boat-transport' },
  'market-trade': { label: 'قِس الحبوب وبادل السمك في السوق', position: new THREE.Vector3(4, 0, -13), prerequisite: 'donkey-transport' },
  'state-role': { label: 'استمع إلى شرح المشرف عند خريطة الزراعة', position: new THREE.Vector3(-20, 0, -16), prerequisite: 'market-trade' },
  'record-comparison': { label: 'قارن سجل التجارة القديم بسجل الدولة', position: new THREE.Vector3(-20, 0, -23), prerequisite: 'state-role' },
  'hidden-chamber': { label: 'فعّل آلية الأرضية واستخرج سجل الزراعة المفقود', position: new THREE.Vector3(8, 0, 8), prerequisite: 'record-comparison' },
  'scribe-confirm': { label: 'سلّم سجل الزراعة إلى الكاتب ليؤكده', position: new THREE.Vector3(12, 0, 8), prerequisite: 'hidden-chamber' },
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
  private gateControl!: THREE.Object3D
  private damagedCanal!: THREE.Object3D
  private routedWater!: THREE.Object3D
  private repairedCanal!: THREE.Object3D
  private repairedFlowWater!: THREE.Object3D
  private fishingNet!: THREE.Object3D
  private fishBasket!: THREE.Object3D
  private boat!: THREE.Group
  private boatHull!: THREE.Group
  private boatCargo!: THREE.Object3D
  private boatNet!: THREE.Object3D
  private boatWake!: THREE.Mesh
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
  private granaryHatchCollider!: BoxCollider
  private readonly chamberActiveColliders: BoxCollider[] = []
  private state: EconomyActivityState
  private readonly onProgress?: (snapshot: EconomyProgressSnapshot) => void
  private readonly returnGatewayCollider: BoxCollider
  private readonly leftDoorPivot: THREE.Group
  private readonly rightDoorPivot: THREE.Group
  private readonly returnGlow: THREE.MeshStandardMaterial
  private elapsed = 0
  private returnOpen = false
  private returnAngle = 0
  private inputLocked = false
  private disposed = false
  private returnCompletion?: () => void
  private mountedTransport: 'boat' | 'donkeys' | null = null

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
    if (!options.initialState?.marketGrain && !options.initialState?.marketFish && !this.state.tradeCompleted) {
      if (this.state.boatUnloaded) {
        this.state.marketGrain += 1
        this.state.marketFish += 3
      }
      if (this.state.donkeyUnloaded) this.state.marketGrain += 2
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

    this.scene.background = new THREE.Color('#dfbe8d')
    this.scene.fog = new THREE.FogExp2('#e4c898', 0.0085)
    this.skyDome = createSkyDome(this.visualRes)
    this.scene.add(this.skyDome)

    this.scene.add(new THREE.HemisphereLight('#cfe7ff', '#8f643e', 1.1))
    const sun = new THREE.DirectionalLight('#fff2cf', 2.45)
    sun.position.set(-28, 44, 18)
    sun.castShadow = true
    sun.shadow.mapSize.set(renderer.shadowMapSize, renderer.shadowMapSize)
    sun.shadow.camera.near = 2
    sun.shadow.camera.far = 140
    sun.shadow.camera.left = -46
    sun.shadow.camera.right = 46
    sun.shadow.camera.top = 46
    sun.shadow.camera.bottom = -46
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.02
    this.scene.add(sun, sun.target)

    this.chamberLight = new THREE.PointLight('#ffca74', 0, 18, 1.5)
    this.chamberLight.position.set(8, -0.8, 8.6)
    this.scene.add(this.chamberLight)

    this.buildTerrain()
    this.buildNileAndCanals()
    this.buildFields()
    this.buildVillage()
    this.buildMarketAndHarbour()
    this.buildStateAdministration()
    this.buildEvidenceMarkers()
    const gateway = this.buildReturnGateway()
    this.leftDoorPivot = gateway.left
    this.rightDoorPivot = gateway.right
    this.returnGlow = gateway.glow
    this.returnGatewayCollider = gateway.collider
    for (const id of ECONOMY_ACTIVITY_IDS) this.buildStationMarker(id)
    this.returnOpen = this.isWorldComplete()
    if (this.returnOpen) {
      this.returnAngle = 1.35
      this.leftDoorPivot.rotation.y = -1.35
      this.rightDoorPivot.rotation.y = 1.35
      this.returnGatewayCollider.active = false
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
  refreshQualitySettings(): void {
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

  step(dt: number): void {
    if (this.disposed) return
    this.elapsed += dt
    this.visualRes.waterUniforms.uTime.value = this.elapsed
    this.stepMountedTransport(dt)
    const boatJustFinished = this.stepBoatJourney(dt)
    const caravanJustFinished = this.stepCaravanJourney(dt)
    this.controller.step(dt, this.getCollisionContext())
    if (!this.mountedTransport && !boatJustFinished && this.state.boatCargoLoaded && !this.state.boatArrived && this.state.boatJourneyProgress > 0) {
      this.controller.player.position.set(this.boat.position.x, 0, this.boat.position.z + 1.2)
    }
    if (!this.mountedTransport && !caravanJustFinished && this.state.donkeyCargoLoaded && !this.state.caravanArrived && this.state.caravanJourneyProgress > 0) {
      this.controller.player.position.set(this.donkeys.position.x + 1.4, 0, this.donkeys.position.z)
    }
    const pos = this.controller.player.position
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
    this.skyDome.position.set(this.controller.player.position.x, 0, this.controller.player.position.z)
    this.boatHull.position.y = Math.sin(this.elapsed * 1.8) * 0.04
    this.boatHull.rotation.z = Math.sin(this.elapsed * 1.2) * 0.015

    const donkeysWalking = this.state.donkeyCargoLoaded && !this.state.caravanArrived && this.state.caravanJourneyProgress > 0
    stepDonkeyRig(this.donkeyLeft.userData.rig as DonkeyAnimRig | undefined, this.elapsed, 0, donkeysWalking)
    stepDonkeyRig(this.donkeyRight.userData.rig as DonkeyAnimRig | undefined, this.elapsed, 1.4, donkeysWalking)
    const donkeyAlert = THREE.MathUtils.clamp(1 - Math.hypot(this.controller.player.position.x - this.donkeys.position.x, this.controller.player.position.z - this.donkeys.position.z) / 6, 0, 1)
    if (!this.mountedTransport && donkeyAlert > 0) {
      for (const donkey of [this.donkeyLeft, this.donkeyRight]) {
        const rig = donkey.userData.rig as DonkeyAnimRig | undefined
        if (rig) {
          const world = donkey.getWorldPosition(new THREE.Vector3())
          const dx = this.controller.player.getWorldPosition(new THREE.Vector3()).x - world.x
          const dz = this.controller.player.getWorldPosition(new THREE.Vector3()).z - world.z
          rig.headPivot.rotation.x = -0.06 * donkeyAlert + Math.sin(this.elapsed * 2.4) * 0.025
          rig.headPivot.rotation.y = THREE.MathUtils.clamp(Math.atan2(dx, -dz), -0.55, 0.55) * donkeyAlert
          rig.ears[0].rotation.z += 0.12 * donkeyAlert
          rig.ears[1].rotation.z -= 0.12 * donkeyAlert
          rig.tailPivot.rotation.z += Math.sin(this.elapsed * 4.5) * 0.08 * donkeyAlert
          donkey.rotation.y += Math.sin(this.elapsed * 1.2) * 0.004 * donkeyAlert
        }
      }
    }
    if (this.boatNet) {
      this.boatNet.rotation.z = Math.sin(this.elapsed * 1.7) * 0.035
      this.boatNet.position.y = 0.18 + Math.sin(this.elapsed * 1.4) * 0.025
    }
    if (this.boatWake) {
      const moving = this.state.boatCargoLoaded && !this.state.boatArrived && this.state.boatJourneyProgress > 0
      this.boatWake.visible = moving
      this.boatWake.scale.set(1 + Math.sin(this.elapsed * 3) * 0.08, 1, 1 + Math.cos(this.elapsed * 2.7) * 0.05)
      ;(this.boatWake.material as THREE.MeshBasicMaterial).opacity = moving ? 0.24 : 0
    }

    const p = this.controller.player.position
    for (const entry of this.goatEntries) {
      const cycle = (this.elapsed * 0.36 + entry.phase) % (Math.PI * 2)
      const walkWeight = THREE.MathUtils.clamp(Math.sin(cycle) * 1.4, 0, 1)
      const grazingWeight = THREE.MathUtils.clamp(-Math.sin(cycle) * 1.4, 0, 1)
      entry.walkPhase += dt * 0.48 * walkWeight
      const gx = entry.cx + Math.cos(entry.walkPhase) * entry.rx
      const gz = entry.cz + Math.sin(entry.walkPhase * 1.25) * entry.rz
      entry.group.position.set(gx, 0, gz)
      if (walkWeight > 0.08) {
        const vx = -Math.sin(entry.walkPhase) * entry.rx
        const vz = Math.cos(entry.walkPhase * 1.25) * entry.rz * 1.25
        // Goat local head faces -Z, so facing velocity (vx, vz) uses atan2(-vx, -vz)
        const targetYaw = Math.atan2(-vx, -vz)
        const delta = Math.atan2(Math.sin(targetYaw - entry.group.rotation.y), Math.cos(targetYaw - entry.group.rotation.y))
        entry.group.rotation.y += delta * Math.min(1, dt * 3.5)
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

    const sdx = p.x - 12
    const sdz = p.z - 8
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
    )

    for (const [id, marker] of this.stationMarkers) {
      marker.visible = !this.activities.has(id) && this.isStationAvailable(id)
      marker.rotation.y = this.elapsed * 0.65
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
  }
  render(): void {
    this.renderer.render(this.scene, this.camera)
  }

  getHudState(): WorldHudState {
    const p = this.controller.player.position
    const next = ECONOMY_ACTIVITY_IDS.find(id => !this.activities.has(id))
    const nearbyActivity =
      next && this.isStationAvailable(next) && this.isNearActivity(next)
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
      nearbyEvidence: this.getNearbyEvidence(),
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
          { id: 'economy-boat', x: boatMap.x, z: boatMap.z, active: this.state.boatCargoLoaded || this.state.boatArrived },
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
    if (next === 'scribe-briefing') return { ...project(12, 8), label: 'الكاتب (بدء التحقيق)', kind: 'npc' }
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
      if (!this.state.boatCargoLoaded) return { ...project(18, 15), label: 'تحميل القارب', kind: 'station' }
      if (!this.state.boatArrived) return { ...project(this.boat.position.x, this.boat.position.z), label: 'رحلة القارب', kind: 'station' }
      return { ...project(14.5, -10.2), label: 'تفريغ المرفأ الشرقي', kind: 'station' }
    }
    if (next === 'donkey-transport') {
      if (!this.state.donkeyCargoLoaded) return { ...project(4, 4), label: 'تحميل قافلة الحمير', kind: 'station' }
      if (!this.state.caravanArrived) return { ...project(this.donkeys.position.x, this.donkeys.position.z), label: 'مسار القافلة', kind: 'station' }
      return { ...project(4, -12), label: 'تفريغ بالسوق', kind: 'station' }
    }
    if (next === 'market-trade') return { ...project(1.5, -12.2), label: 'السوق والميزان', kind: 'station' }
    if (next === 'state-role') return { ...project(-18, -14), label: 'مبنى الإدارة', kind: 'station' }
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
    return { ...project(12, 8), label: 'سلّم السجل للكاتب', kind: 'npc' }
  }

  consumeInteraction(): WorldInteraction | undefined {
    if (this.mountedTransport) {
      if (this.input.consume('interact') || this.input.consume('dash')) {
        this.dismountTransport(this.controller.player.getWorldPosition(new THREE.Vector3()), this.controller.playerYaw)
      }
      return undefined
    }
    if (this.inputLocked) return undefined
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
        this.handleAdministrationInteraction()
        return this.state.stateAdminInspected && this.state.stateMapExamined
          ? { type: 'economy-activity', activityId: next }
          : undefined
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
        return this.state.scribeConfirmed ? { type: 'economy-activity', activityId: next } : undefined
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
    const p = this.controller.player.position
    this.onProgress?.({
      collected: [...this.collected],
      activities: [...this.activities],
      state: this.getActivityState(),
      playerPose: { x: p.x, y: p.y, z: p.z, yaw: this.controller.playerYaw },
    })
  }
  private isNearActivity(id: EconomyActivityId): boolean {
    const p = this.controller.player.position
    if (id === 'record-comparison') return Math.hypot(p.x + 20, p.z + 23) < 6
    if (id === 'hidden-chamber') return Math.hypot(p.x - 8, p.z - 8) < 6 || Math.hypot(p.x - 8, p.z - 4.5) < 6
    if (id === 'irrigation') return Math.hypot(p.x + 18, p.z - 6) < 4.5 || Math.hypot(p.x + 12, p.z - 2) < 4.5
    if (id === 'fishing') return this.isNearFishing()
    if (id === 'boat-transport') return Math.hypot(p.x - 18, p.z - 15) < 4.5 || Math.hypot(p.x - 14.5, p.z + 10.2) < 4.8 || Math.hypot(p.x - 4, p.z + 12) < 4.5
    if (id === 'donkey-transport') return Math.hypot(p.x - 4, p.z - 4) < 4.5 || Math.hypot(p.x - 4, p.z + 12) < 4.5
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
    if (id === 'state-role')
      return this.state.stateAdminInspected ? 'افحص خريطة تنظيم الزراعة' : 'استمع إلى شرح دور الدولة ثم افحص الخريطة'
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
    if (id === 'scribe-confirm') return 'سلّم سجل الزراعة إلى الكاتب'
    if (id === 'boat-transport') {
      if (!this.state.boatCargoLoaded) return 'حمّل الحبوب والسمك على القارب'
      if (!this.state.boatArrived) return 'أبحر بالقارب إلى مرسى السوق'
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
    const p = this.controller.player.position
    const nearBoat = Math.hypot(p.x - 18, p.z - 15) < 4.5
    const nearUnloadDock = Math.hypot(p.x - 14.5, p.z + 10.2) < 4.8 || Math.hypot(p.x - 4, p.z + 12) < 4.5
    if (
      !this.state.boatUnloaded &&
      !this.state.boatCargoLoaded &&
      nearBoat &&
      this.state.produce > 0 &&
      this.state.fishCaught > 0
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
    if (this.state.boatCargoLoaded && !this.state.boatArrived && nearBoat) {
      this.mountTransport('boat', new THREE.Vector3(0, 0.72, 0))
      this.state.boatJourneyProgress = Math.max(this.state.boatJourneyProgress, 0.01)
      this.emitProgress()
      return
    }
    if (this.state.boatArrived && !this.state.boatUnloaded && nearUnloadDock) {
      this.state.boatUnloaded = true
      this.state.boatCargoLoaded = false
      this.state.marketGrain += this.state.boatCargoProduce
      this.state.marketFish += this.state.boatCargoFish
      this.state.boatCargoProduce = 0
      this.state.boatCargoFish = 0
      this.boatCargo.visible = false
      this.applyVisualState()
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
      this.mountTransport('donkeys', new THREE.Vector3(0, 1.3, 0.04))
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
    if (!this.state.stateAdminInspected) {
      this.state.stateAdminInspected = true
      this.emitProgress()
      return
    }
    this.state.stateMapExamined = true
    this.administrationMap.rotation.y = 0.08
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
    if (this.isNearActivity('scribe-confirm') && this.state.missingRecordCollected) {
      this.state.scribeConfirmed = true
      this.emitProgress()
    }
  }
  private stepBoatJourney(dt: number): boolean {
    if (!this.state.boatCargoLoaded || this.state.boatArrived || this.state.boatJourneyProgress <= 0) return false
    this.state.boatJourneyProgress = Math.min(1, this.state.boatJourneyProgress + dt * 0.22)
    const t = this.state.boatJourneyProgress
    // Route stays strictly on the Nile river and eastern harbor basin quay, well east of the donkey road.
    const route: Array<[number, number]> = [[19.2, 13.0], [24.0, 7.5], [24.0, -7.5], [20.5, -9.2], [16.8, -10.2]]
    const scaled = t * (route.length - 1)
    const segment = Math.min(route.length - 2, Math.floor(scaled))
    const localT = Math.min(1, scaled - segment)
    const [x0, z0] = route[segment]
    const [x1, z1] = route[segment + 1]
    this.boat.position.set(THREE.MathUtils.lerp(x0, x1, localT), 0, THREE.MathUtils.lerp(z0, z1, localT))
    this.boat.rotation.y = Math.atan2(x1 - x0, z1 - z0)
    if (this.mountedTransport !== 'boat') this.controller.player.position.set(this.boat.position.x, 0, this.boat.position.z + 1.2)
    if (t >= 1) {
      this.state.boatArrived = true
      this.dismountTransport(new THREE.Vector3(14.5, 0, -10.2), Math.PI * 0.5)
      this.emitProgress()
      return true
    }
    this.emitProgress()
    return false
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
    if (Math.hypot(move.x, move.y) < 0.02) return
    const speed = this.input.held('sprint') ? 5.2 : 2.8
    this.donkeys.position.x = THREE.MathUtils.clamp(this.donkeys.position.x + move.x * speed * dt, -28, 17.8)
    this.donkeys.position.z = THREE.MathUtils.clamp(this.donkeys.position.z + move.y * speed * dt, -27, 20)
    resolveCircleBoxCollisions(this.donkeys.position, 0.92, this.colliders, ECONOMY_BOUNDS, 0)
    this.donkeys.rotation.y = Math.atan2(move.x, move.y)
  }

  private mountTransport(kind: 'boat' | 'donkeys', localSeat: THREE.Vector3): void {
    if (this.mountedTransport === kind) return
    if (this.mountedTransport) this.dismountTransport(this.controller.player.getWorldPosition(new THREE.Vector3()), this.controller.playerYaw)
    const carrier = kind === 'boat' ? this.boatHull : this.donkeyLeft
    carrier.attach(this.controller.player)
    this.controller.player.position.copy(localSeat)
    this.controller.player.rotation.y = kind === 'boat' ? 0 : Math.PI
    this.mountedTransport = kind
    this.controller.setMountedMode(true)
  }

  private dismountTransport(position: THREE.Vector3, yaw: number): void {
    if (!this.mountedTransport) return
    this.scene.attach(this.controller.player)
    this.controller.setMountedMode(false)
    this.controller.setPose(position, yaw)
    this.mountedTransport = null
  }

  private applyVisualState(): void {
    this.gateControl.rotation.y = this.state.irrigationGatesOpen ? -0.35 : 0
    this.routedWater.visible = this.state.irrigationGatesOpen
    this.damagedCanal.visible = !this.state.irrigationCanalRepaired
    this.repairedCanal.visible = this.state.irrigationCanalRepaired
    this.repairedFlowWater.visible = this.state.irrigationGatesOpen && this.state.irrigationCanalRepaired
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
    this.administrationMap.rotation.y = this.state.stateMapExamined ? 0.08 : 0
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
    if (this.state.boatArrived) {
      this.boat.position.set(16.8, 0, -10.2)
      this.boat.rotation.y = -Math.PI * 0.5
    } else if (this.state.boatCargoLoaded && this.state.boatJourneyProgress > 0) {
      const t = this.state.boatJourneyProgress
      const route: Array<[number, number]> = [[19.2, 13.0], [24.0, 7.5], [24.0, -7.5], [20.5, -9.2], [16.8, -10.2]]
      const scaled = t * (route.length - 1)
      const segment = Math.min(route.length - 2, Math.floor(scaled))
      const localT = Math.min(1, scaled - segment)
      const [x0, z0] = route[segment]
      const [x1, z1] = route[segment + 1]
      this.boat.position.set(THREE.MathUtils.lerp(x0, x1, localT), 0, THREE.MathUtils.lerp(z0, z1, localT))
      this.boat.rotation.y = Math.atan2(x1 - x0, z1 - z0)
    }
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

    // Split desert floor around the hidden granary stairwell pit (x: 6.5..9.5, z: 4.65..7.95)
    // with world-scaled UVs so sand ripples tile seamlessly across every slab.
    const addSandSlab = (x0: number, x1: number, z0: number, z1: number) => {
      const w = x1 - x0
      const d = z1 - z0
      const geo = new THREE.PlaneGeometry(w, d, Math.max(2, Math.round(w / 4)), Math.max(2, Math.round(d / 4)))
      const uv = geo.attributes.uv
      for (let i = 0; i < uv.count; i += 1) {
        const u = uv.getX(i)
        const v = uv.getY(i)
        const wx = x0 + u * w
        const wz = z0 + (1 - v) * d
        uv.setXY(i, (wx + 55) / 6.875, (wz + 50) / 6.25)
      }
      const mesh = new THREE.Mesh(geo, mats.sandDesert)
      mesh.rotation.x = -Math.PI / 2
      mesh.position.set((x0 + x1) * 0.5, -0.04, (z0 + z1) * 0.5)
      terrain.add(mesh)
    }
    addSandSlab(-110, 110, -110, 4.65)
    addSandSlab(-110, 110, 7.95, 110)
    addSandSlab(-110, 6.5, 4.65, 7.95)
    addSandSlab(9.5, 110, 4.65, 7.95)

    // Distinct fertile green Nile alluvial valley corridor contrasting clearly against golden outer desert dunes
    const addValleyStrip = (x0: number, x1: number, z0: number, z1: number) => {
      const w = x1 - x0
      const d = z1 - z0
      const geo = new THREE.PlaneGeometry(w, d, 2, 4)
      const mesh = new THREE.Mesh(geo, mats.valleyMeadow)
      mesh.rotation.x = -Math.PI / 2
      mesh.position.set((x0 + x1) * 0.5, -0.015, (z0 + z1) * 0.5)
      terrain.add(mesh)
    }
    addValleyStrip(-24, 6.4, -76, 4.65)
    addValleyStrip(-24, 6.4, 7.95, 76)
    addValleyStrip(-24, 6.4, 4.65, 7.95)
    addValleyStrip(9.6, 18.8, -76, 76)
    addValleyStrip(29.8, 38.5, -76, 76)

    // Smooth outer desert dunes framing the green Nile valley corridor
    const dunes: Array<[number, number, number, number, number]> = [
      [-46, -24, 18, 2.8, 14],
      [-45, 14, 16, 2.5, 18],
      [-44, -55, 22, 3.1, 18],
      [-44, 52, 20, 2.9, 18],
      [-26, -44, 20, 2.9, 13],
      [8, -46, 24, 3.0, 14],
      [48, -16, 17, 2.6, 20],
      [48, 16, 16, 2.4, 16],
      [46, -54, 19, 2.9, 18],
      [46, 52, 18, 2.8, 18],
      [-22, 41, 18, 2.7, 12],
      [18, 40, 17, 2.5, 12],
    ]
    for (const [dx, dz, rx, ry, rz] of dunes) {
      const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), mats.sandDesert)
      mound.scale.set(rx, ry, rz)
      mound.position.set(dx, -0.4, dz)
      terrain.add(mound)
    }

    // Dressed stone & packed sand avenues connecting all zones cleanly (including eastern harbor pier road)
    const avenue = this.box(5.2, 0.06, 46, 0, 0.015, 4, mats.sandPath)
    const adminPlazaRoad = this.box(22, 0.06, 4.4, -10.5, 0.015, -16, mats.sandPath)
    const caravanLane = this.box(2.6, 0.05, 19, 4, 0.012, -4, mats.sandPath)
    const villageCrossRoad = this.box(20, 0.05, 3.2, 8.5, 0.014, 8, mats.sandPath)
    const harborPath = this.box(8, 0.05, 3.4, 15, 0.014, 12.5, mats.sandPath)
    const quayRoad = this.box(10.5, 0.05, 3.2, 9.8, 0.014, -10.2, mats.sandPath)
    terrain.add(avenue, adminPlazaRoad, caravanLane, villageCrossRoad, harborPath, quayRoad)

    // Low desert curb stones bordering the central main avenue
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

    // Greatly lengthened Nile River (stretches 190m north-south past horizon dunes)
    const riverBed = this.box(11.6, 0.15, 192, 24.4, -0.22, 0, mats.soilMoist)
    const nilePlane = new THREE.Mesh(new THREE.PlaneGeometry(11.2, 190, 14, 72), mats.waterNile)
    nilePlane.rotation.x = -Math.PI / 2
    nilePlane.position.set(24.4, 0.06, 0)
    waterGroup.add(nilePlane)
    banksGroup.add(riverBed)

    // Eastern Nile harbor unloading basin (x = 15.8..21.4, z = -12.4..-8.0) keeping market & donkey road completely clear
    const basinBed = this.box(6.2, 0.12, 4.4, 18.6, -0.18, -10.2, mats.soilMoist)
    const basinWater = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 4.2, 8, 8), mats.waterNile)
    basinWater.rotation.x = -Math.PI / 2
    basinWater.position.set(18.6, 0.055, -10.2)
    waterGroup.add(basinWater)
    banksGroup.add(
      basinBed,
      this.box(0.42, 0.24, 4.6, 15.7, 0.08, -10.2, mats.limestone),
      this.box(5.6, 0.24, 0.36, 18.5, 0.08, -12.4, mats.limestone),
      // Wooden harbor unloading pier at (14.8, -10.2) beside the harbor basin
      this.box(2.4, 0.14, 2.8, 14.8, 0.07, -10.2, mats.wood),
    )
    this.collider(18.6, -10.2, 2.8, 2.25, 0, -0.5, 2.5)

    // Mud & stone riverbank terrace edging along x = 18.6
    for (const seg of [
      [-68, -14.5],
      [-7.5, 5],
      [12.5, 68],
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
    }

    // Three stone-lined E-W irrigation canals (z = -8, z = 2, z = 11.2) + sluice feeder arm (x = -18, z = 2..7.2)
    for (const z of [-8, 2, 11.2]) {
      const length = 41
      const cx = -2.2
      banksGroup.add(
        this.box(length, 0.08, 1.5, cx, -0.06, z, mats.soilMoist),
        this.box(length, 0.2, 0.24, cx, 0.08, z - 0.85, mats.limestone),
        this.box(length, 0.2, 0.24, cx, 0.08, z + 0.85, mats.limestone),
      )
      // Animated canal water ribbon (skip dry segment x = -18..-11 on middle canal until gate & repair)
      if (z === 2) {
        const eastWater = new THREE.Mesh(new THREE.PlaneGeometry(29, 1.35, 16, 4), mats.waterCanal)
        eastWater.rotation.x = -Math.PI / 2
        eastWater.position.set(3.8, 0.05, 2)
        waterGroup.add(eastWater)
      } else {
        const cWater = new THREE.Mesh(new THREE.PlaneGeometry(length - 0.4, 1.35, 20, 4), mats.waterCanal)
        cWater.rotation.x = -Math.PI / 2
        cWater.position.set(cx, 0.05, z)
        waterGroup.add(cWater)
      }
    }

    // Feeder arm channel from sluice gate (-18, 6) north into middle canal (-18, 2)
    banksGroup.add(
      this.box(1.3, 0.08, 5.2, -18, -0.05, 4.5, mats.soilMoist),
      this.box(0.22, 0.2, 5.2, -18.75, 0.08, 4.5, mats.limestone),
      this.box(0.22, 0.2, 5.2, -17.25, 0.08, 4.5, mats.limestone),
    )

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

    // Operable irrigation sluice gate structure at (-18, 0, 6)
    const gate = new THREE.Group()
    gate.position.set(-18, 0, 6)
    gate.name = 'operable irrigation gate controls'
    gate.add(
      this.box(1.9, 0.22, 1.2, 0, 0.11, 0, mats.limestone),
      this.box(0.38, 2.45, 0.55, -0.78, 1.25, 0, mats.limestone),
      this.box(0.38, 2.45, 0.55, 0.78, 1.25, 0, mats.limestone),
      this.box(2.1, 0.34, 0.65, 0, 2.55, 0, mats.sandstone),
      this.box(1.18, 1.5, 0.14, 0, 0.95, 0, mats.woodDark),
      // Bronze control wheel & handle bar
      new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.055, 8, 16), mats.bronze),
      this.box(0.14, 1.2, 0.14, 0, 1.55, 0.36, mats.gold),
    )
    gate.children[gate.children.length - 2].position.set(0, 1.85, 0.34)
    this.add(gate)
    this.collider(-18, 6, 0.95, 0.8)
    this.gateControl = gate

    // Routed water when sluice gate is opened (-18, 6 -> -18, 2 -> -13.2, 2)
    const routed = new THREE.Group()
    routed.name = 'routed irrigation water'
    const feederFlow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 4.8, 4, 8), mats.waterCanal)
    feederFlow.rotation.x = -Math.PI / 2
    feederFlow.position.set(-18, 0.08, 4.2)
    const midFlow = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 1.25, 8, 4), mats.waterCanal)
    midFlow.rotation.x = -Math.PI / 2
    midFlow.position.set(-15.5, 0.08, 2)
    routed.add(feederFlow, midFlow)
    this.routedWater = routed
    this.add(this.routedWater, false, true)

    // Damaged canal section (-12, 2)
    const damaged = new THREE.Group()
    damaged.name = 'damaged irrigation canal section'
    damaged.position.set(-12, 0, 2)
    damaged.add(
      this.box(2.4, 0.12, 1.75, 0, 0.04, 0, mats.waterDryBed),
      this.box(0.75, 0.28, 0.36, -0.5, 0.16, -0.82, mats.mudbrickDark),
      this.box(0.65, 0.22, 0.34, 0.45, 0.12, 0.78, mats.mudbrickDark),
      this.box(0.5, 0.18, 0.42, 0.1, 0.1, -0.1, mats.chamberStone),
      this.box(0.42, 0.14, 0.35, -0.35, 0.09, 0.2, mats.limestone),
    )
    this.damagedCanal = damaged
    this.add(this.damagedCanal)

    // Repaired canal section (-12, 2) with dressed limestone & carved keystone mark
    const repaired = new THREE.Group()
    repaired.name = 'repaired irrigation canal section'
    repaired.position.set(-12, 0, 2)
    repaired.add(
      this.box(2.5, 0.14, 1.5, 0, 0.01, 0, mats.limestone),
      this.box(2.5, 0.26, 0.26, 0, 0.13, -0.85, mats.limestoneTrim),
      this.box(2.5, 0.26, 0.26, 0, 0.13, 0.85, mats.limestoneTrim),
      this.box(0.45, 0.06, 0.32, 0, 0.28, -0.85, mats.gold),
    )
    this.repairedCanal = repaired
    this.add(this.repairedCanal)

    // Flowing water through repaired segment when both gate is open and canal is repaired
    const repairedFlow = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.25, 6, 4), mats.waterCanal)
    repairedFlow.rotation.x = -Math.PI / 2
    repairedFlow.position.set(-12, 0.085, 2)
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
      if (Math.abs(pz) <= 32) this.collider(px, pz, 0.28, 0.28)
    })
    this.add(palms)
    // Water-blocking colliders: prevent walking or riding donkeys onto the Nile river or irrigation canals (while keeping bridge crossings open)
    this.collider(24.4, -23.5, 5.4, 11.0, 0, -0.5, 2.5)
    this.collider(24.8, -10.2, 4.6, 2.3, 0, -0.5, 2.5)
    this.collider(24.4, 0.1, 5.4, 7.9, 0, -0.5, 2.5)
    this.collider(25.8, 10.0, 5.0, 2.1, 0, -0.5, 2.5)
    this.collider(24.4, 22.8, 5.4, 10.6, 0, -0.5, 2.5)
    // Canal water colliders between bridges (player walks over wooden bridges at x = 0 and x = 4)
    this.collider(-12.6, -8.0, 10.0, 0.65, 0, -0.5, 2.5)
    this.collider(11.8, -8.0, 6.4, 0.65, 0, -0.5, 2.5)
    this.collider(-12.6, 2.0, 10.0, 0.65, 0, -0.5, 2.5)
    this.collider(11.8, 2.0, 6.4, 0.65, 0, -0.5, 2.5)
    this.collider(-12.6, 11.2, 10.0, 0.65, 0, -0.5, 2.5)
    this.collider(10.6, 11.2, 7.8, 0.65, 0, -0.5, 2.5)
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

    // Village Scribe NPC at (12, 0, 8) + scribe writing table
    this.scribeGroup = buildStylizedScribe(this.visualRes)
    this.scribeGroup.position.set(12, 0, 8)
    this.scribeGroup.rotation.y = -0.65
    this.add(this.scribeGroup)
    this.collider(12, 8, 0.38, 0.38)

    const scribeDesk = new THREE.Group()
    scribeDesk.name = 'scribe station pavilion'
    scribeDesk.position.set(13.1, 0, 8.4)
    scribeDesk.add(
      this.box(2.3, 0.06, 2.3, -0.05, 0.03, -0.1, mats.thatch),
      this.box(0.85, 0.72, 0.62, 0, 0.36, 0, mats.wood),
      this.cyl(0.045, 0.045, 0.5, 8, 0.1, 0.76, 0, mats.linen),
      buildAmphora(mats.terracotta, 0.75),
      // Shaded linen canopy over the Scribe station (clear of the granary east wall at x = 11.7)
      this.cyl(0.055, 0.065, 2.55, 6, -1.05, 1.27, -1.15, mats.woodDark),
      this.cyl(0.055, 0.065, 2.55, 6, 1.05, 1.27, -1.15, mats.woodDark),
      this.cyl(0.055, 0.065, 2.55, 6, -1.05, 1.27, 0.95, mats.woodDark),
      this.cyl(0.055, 0.065, 2.55, 6, 1.05, 1.27, 0.95, mats.woodDark),
      this.box(2.35, 0.08, 2.35, 0.0, 2.56, -0.1, mats.awningCream),
      this.box(0.28, 0.05, 0.22, -0.2, 0.75, 0.15, mats.lapis),
    )
    scribeDesk.children[2].rotation.z = Math.PI / 2
    scribeDesk.children[3].position.set(-0.62, 0, -0.1)
    this.add(scribeDesk)
    this.collider(13.1, 8.4, 0.45, 0.35)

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

    // Hitching post & watering trough beside the caravan start (east of x = 4 so x = 4 lane is unobstructed)
    const hitch = new THREE.Group()
    hitch.position.set(6.0, 0, 4.2)
    hitch.add(
      this.cyl(0.07, 0.08, 1.2, 6, 0, 0.6, -0.9, mats.woodDark),
      this.cyl(0.07, 0.08, 1.2, 6, 0, 0.6, 0.9, mats.woodDark),
      this.box(0.1, 0.1, 2.0, 0, 1.05, 0, mats.wood),
      this.box(0.7, 0.36, 1.2, 0.45, 0.18, 0, mats.limestone),
    )
    this.add(hitch)
    this.collider(6.2, 4.2, 0.65, 1.02)

    // Donkey caravan at (4, 0, 4) walking north along x = 4 to market quay (4, 0, -12)
    this.donkeys = new THREE.Group()
    this.donkeys.name = 'donkey caravan'
    this.donkeys.position.set(4, 0, 4)
    this.donkeyLeft = buildStylizedDonkey(this.visualRes, mats.donkeyGrey)
    this.donkeyLeft.name = 'rideable grey donkey'
    this.donkeyLeft.position.set(-1.15, 0, 0)
    this.donkeyRight = buildStylizedDonkey(this.visualRes, mats.donkeyTan)
    this.donkeyRight.name = 'rideable tan donkey'
    this.donkeyRight.position.set(1.15, 0, 0.35)
    this.donkeys.add(this.donkeyLeft, this.donkeyRight)

    const cargoGroup = new THREE.Group()
    cargoGroup.name = 'donkey grain panniers'
    for (const [cx, cz] of [
      [-1.15, 0],
      [1.15, 0.35],
    ] as const) {
      for (const side of [-0.42, 0.42]) {
        const sack = buildGrainSack(mats.linen, mats.netRope, 0.34, 0.44, 0.3)
        sack.position.set(cx + side, 0.85, cz)
        sack.rotation.z = side < 0 ? 0.25 : -0.25
        cargoGroup.add(sack)
      }
      const topSack = buildGrainSack(mats.thatch, mats.netRope, 0.38, 0.42, 0.32)
      topSack.position.set(cx, 1.12, cz)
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
      const basket = buildWickerBasket(mats.wicker, idx === 2 ? mats.fishSilver : mats.cropGold, 0.34, 0.28)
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
    const mFish = buildWickerBasket(mats.wicker, mats.fishSilver, 0.52, 0.42)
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
    const pierJar = buildAmphora(mats.terracotta, 0.9)
    pierJar.position.set(-1.0, 0.17, -0.8)
    harbour.add(pierJar)
    this.add(harbour)
    this.collider(17.2, 8.8, 0.16, 0.16)
    this.collider(17.2, 11.2, 0.16, 0.16)
    this.collider(19.75, 10, 0.18, 0.95)

    // Cast fishing net spread from pier into river
    const netGroup = new THREE.Group()
    netGroup.name = 'traditional fishing net'
    netGroup.position.set(19.6, 0.15, 10)
    netGroup.add(
      this.box(2.4, 0.04, 1.7, 0.5, 0, 0, mats.netRope),
      this.cyl(0.06, 0.06, 0.25, 6, 1.6, 0.03, -0.75, mats.wood),
      this.cyl(0.06, 0.06, 0.25, 6, 1.6, 0.03, 0.75, mats.wood),
    )
    this.fishingNet = netGroup
    this.add(this.fishingNet)

    // Caught fish wicker basket on pier planks
    const fBasket = buildWickerBasket(mats.wicker, mats.fishSilver, 0.45, 0.42)
    fBasket.name = 'caught fish basket'
    fBasket.position.set(19.8, 0.17, 10.7)
    this.fishBasket = fBasket
    this.add(this.fishBasket)

    // Nile transport boat group (logical root follows (18-14t, 0, 15-27t); child boatHull offsets into water)
    this.boat = new THREE.Group()
    this.boat.name = 'traditional wooden Nile transport boat'
    this.boat.position.set(18, 0, 15)
    this.boatHull = buildNileBoat(this.visualRes)
    this.boatHull.position.set(3.2, 0, 0)
    this.boatHull.rotation.y = Math.PI / 2 + 0.12

    const boatCargoGroup = new THREE.Group()
    boatCargoGroup.name = 'boat agricultural cargo and fish'
    const bSack = buildGrainSack(mats.linen, mats.netRope, 0.42, 0.56, 0.36)
    bSack.position.set(-0.6, 0.28, 0)
    const bFish = buildWickerBasket(mats.wicker, mats.fishSilver, 0.42, 0.36)
    bFish.position.set(0.6, 0.28, 0)
    boatCargoGroup.add(bSack, bFish)
    boatCargoGroup.visible = false
    this.boatCargo = boatCargoGroup
    this.boatHull.add(this.boatCargo)
    const boatNet = new THREE.Group()
    boatNet.name = 'boat-mounted fishing net'
    const netTop = this.cyl(0.045, 0.045, 1.9, 8, 0, 0.62, 0, mats.netRope)
    netTop.rotation.z = Math.PI / 2
    boatNet.add(netTop)
    for (const x of [-0.82, -0.41, 0, 0.41, 0.82]) {
      const strand = this.cyl(0.018, 0.018, 0.72, 6, x, 0.28, 0, mats.netRope)
      strand.rotation.z = (x * 0.22)
      boatNet.add(strand)
    }
    for (const y of [0.42, 0.23]) {
      const strand = this.cyl(0.015, 0.015, 1.75 - (0.62 - y) * 0.65, 6, 0, y, 0, mats.netRope)
      strand.rotation.z = Math.PI / 2
      boatNet.add(strand)
    }
    boatNet.position.set(0, 0.18, 0.38)
    this.boatNet = boatNet
    this.boatHull.add(this.boatNet)
    const wakeMaterial = new THREE.MeshBasicMaterial({ color: '#d8f1e5', transparent: true, opacity: 0, depthWrite: false })
    this.boatWake = new THREE.Mesh(new THREE.CircleGeometry(0.9, 32), wakeMaterial)
    this.boatWake.name = 'subtle Nile boat wake'
    this.boatWake.rotation.x = -Math.PI / 2
    this.boatWake.position.set(0, 0.07, 0.9)
    this.boat.add(this.boatWake)
    this.boat.add(this.boatHull)
    this.add(this.boat)
    this.collider(20.6, 15, 1.4, 1.6)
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

    // Four papyriform portico columns + lotus capitals along front terrace (z = -18.7)
    for (const cx of [-23.4, -21.2, -18.8, -16.6]) {
      admin.add(
        this.cyl(0.36, 0.42, 0.25, 12, cx, 0.34, -18.7, mats.sandstone),
        this.cyl(0.28, 0.34, 3.6, 12, cx, 2.2, -18.7, mats.limestoneTrim),
        this.cyl(0.46, 0.28, 0.42, 12, cx, 4.1, -18.7, mats.sandstone),
      )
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
    this.collider(-20, -22.2, 4.8, 2.55)

    // Framed cadastral agricultural Nile map mounted on facade between central columns
    const mapGroup = new THREE.Group()
    mapGroup.name = 'agricultural administration map'
    mapGroup.position.set(-20, 2.15, -19.52)
    mapGroup.add(
      this.box(4.8, 2.4, 0.12, 0, 0, 0, mats.woodDark),
      this.box(4.45, 2.08, 0.14, 0, 0, 0.02, mats.adminMap),
    )
    this.administrationMap = mapGroup
    this.add(this.administrationMap)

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
    root.position.set(p.x, 0.06, p.z)
    const ringMat = new THREE.MeshStandardMaterial({
      color: '#42c3a2',
      emissive: '#105d4e',
      emissiveIntensity: 0.75,
      roughness: 0.35,
    })
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.075, 8, 24), ringMat)
    ring.rotation.x = Math.PI / 2
    root.add(ring)
    this.add(root, false, false)
    this.stationMarkers.set(id, root)
  }

  private buildReturnGateway(): { left: THREE.Group; right: THREE.Group; glow: THREE.MeshStandardMaterial; collider: BoxCollider } {
    const { mats } = this.visualRes
    const glow = new THREE.MeshStandardMaterial({
      color: '#f2b750',
      emissive: '#ad681f',
      emissiveIntensity: 1.15,
      roughness: 0.35,
    })
    const root = new THREE.Group()
    root.name = 'EconomyReturnGateway'
    root.position.set(0, 0, 13)

    // Stepped sandstone pylon towers + cavetto lintel + winged sun disc relief
    root.add(
      this.box(2.3, 0.35, 1.5, -3.0, 0.17, 0, mats.chamberStone),
      this.box(2.3, 0.35, 1.5, 3.0, 0.17, 0, mats.chamberStone),
      this.box(2.1, 6.4, 1.25, -3.0, 3.2, 0, mats.sandstone),
      this.box(2.1, 6.4, 1.25, 3.0, 3.2, 0, mats.sandstone),
      this.box(8.4, 1.2, 1.35, 0, 6.25, 0, mats.limestoneTrim),
      this.box(8.8, 0.35, 1.55, 0, 6.95, 0, mats.sandstone),
      // Gold & lapis frieze accents + winged sun disc emblem
      this.box(7.8, 0.18, 1.42, 0, 5.75, 0, mats.lapis),
      this.box(2.6, 0.24, 0.16, 0, 6.25, 0.72, mats.gold),
      this.cyl(0.32, 0.32, 0.18, 14, 0, 6.25, 0.72, glow),
    )
    root.children[root.children.length - 1].rotation.x = Math.PI / 2

    const left = new THREE.Group()
    left.position.set(-3.05, 0, -0.58)
    left.add(
      this.box(3.0, 5.4, 0.24, 1.5, 2.7, 0, mats.woodDark),
      this.box(2.6, 0.16, 0.28, 1.5, 1.4, 0, mats.gold),
      this.box(2.6, 0.16, 0.28, 1.5, 3.8, 0, mats.gold),
    )
    const right = new THREE.Group()
    right.position.set(3.05, 0, -0.58)
    right.add(
      this.box(3.0, 5.4, 0.24, -1.5, 2.7, 0, mats.woodDark),
      this.box(2.6, 0.16, 0.28, -1.5, 1.4, 0, mats.gold),
      this.box(2.6, 0.16, 0.28, -1.5, 3.8, 0, mats.gold),
    )
    root.add(left, right, this.box(0.18, 1.6, 0.14, 0, 3.3, -0.76, glow))
    this.add(root)
    this.collider(-3.0, 13, 0.98, 0.62)
    this.collider(3.0, 13, 0.98, 0.62)
    const collider = { x: 0, z: 13, hx: 1.95, hz: 0.55, cos: 1, sin: 0, active: true }
    this.colliders.push(collider)
    return { left, right, glow, collider }
  }
}
