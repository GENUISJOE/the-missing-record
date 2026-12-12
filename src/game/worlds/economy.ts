import * as THREE from 'three'
import type { Input } from '../../engine/input'
import type { Renderer } from '../../engine/renderer'
import type { BoxCollider } from '../archive/types'
import { ExplorerController } from './explorer-controller'
import { ECONOMY_ACTIVITY_IDS, type EconomyActivityId } from './economy-types'
import type { PlayableWorld, WorldCollisionContext, WorldEvidenceRecord, WorldHudState, WorldInteraction } from './types'

export const ECONOMY_BOUNDS = { minX: -36, maxX: 36, minZ: -34, maxZ: 31 } as const
export const ECONOMY_CAMERA_BOUNDS = { minX: -39, maxX: 39, minZ: -37, maxZ: 34, minY: 0.65, maxY: 18 } as const
export const ECONOMY_SPAWN = { x: 0, y: 0, z: 14, yaw: Math.PI } as const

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
const DEFAULT_STATE: EconomyActivityState = { irrigationGatesOpen: false, irrigationCanalRepaired: false, plantedPlots: [], harvestedSections: [], produce: 0, fishingStarted: false, fishCaught: 0, boatCargoLoaded: false, boatCargoProduce: 0, boatCargoFish: 0, boatJourneyProgress: 0, boatArrived: false, boatUnloaded: false, donkeyCargoLoaded: false, donkeyCargoProduce: 0, caravanJourneyProgress: 0, caravanArrived: false, donkeyUnloaded: false }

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
  'scribe-confirm': { label: 'سلّم سجل الزراعة إلى الكاتب ليؤكده', position: new THREE.Vector3(8, 0, 8), prerequisite: 'hidden-chamber' },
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
  evidence('economy-broken-seal', 'الختم الطيني المكسور', 'الحقل المحصود', 'يكشف الحصاد ختمًا طينيًا مكسورًا كان يثبت حزمة مخزنة.', 'يشير الكسر إلى أن سجل المحاصيل مرّ بمرحلة نقل غير مكتملة.', new THREE.Vector3(10, 0.9, -4)),
  evidence('economy-canal-symbol', 'رمز حجر القناة', 'قناة الري', 'يحمل الحجر الذي أصلحه اللاعب رمزًا يطابق نصف الختم.', 'يربط الرمز بين إدارة الماء وحركة الحبوب.', new THREE.Vector3(-18, 0.8, 6)),
  evidence('economy-clay-tablet', 'اللوح الطيني', 'مخزن الحبوب', 'يشرح لوح صغير أن آلية بسيطة تحت أرضية المخزن تقود إلى حجرة قديمة.', 'يفتح اللوح طريق البحث الأخير دون إضافة وجهة جديدة.', new THREE.Vector3(8, 0.85, 8)),
  evidence('economy-market-discrepancy', 'فرق سجل السوق', 'منطقة الوزن', 'يظهر في سجل التجارة القديم فرق بين كمية مقاسة وكمية منقولة.', 'يجب مقارنة الفرق بسجل الدولة دون اتهام أي موظف.', new THREE.Vector3(4, 0.85, -13)),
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
  private damagedCanal!: THREE.Mesh
  private routedWater!: THREE.Mesh
  private repairedCanal!: THREE.Mesh
  private fishingNet!: THREE.Object3D
  private fishBasket!: THREE.Object3D
  private boat!: THREE.Group
  private boatCargo!: THREE.Object3D
  private donkeys!: THREE.Group
  private donkeyCargo!: THREE.Object3D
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

  constructor(renderer: Renderer, controller: ExplorerController, input: Input, options: EconomyWorldOptions = {}) {
    this.renderer = renderer; this.controller = controller; this.input = input; this.onProgress = options.onProgress; this.camera = controller.camera
    for (const id of options.initialCollected ?? []) if (ECONOMY_EVIDENCE.some(item => item.id === id)) this.collected.add(id)
    for (const id of options.initialActivities ?? []) if (ECONOMY_ACTIVITY_IDS.includes(id)) this.activities.add(id)
    this.state = { ...DEFAULT_STATE, ...options.initialState, plantedPlots: [...new Set(options.initialState?.plantedPlots ?? [])].filter(id => PLOT_IDS.includes(id as typeof PLOT_IDS[number])), harvestedSections: [...new Set(options.initialState?.harvestedSections ?? [])].filter(id => HARVEST_IDS.includes(id as typeof HARVEST_IDS[number])), produce: Math.max(0, Math.floor(options.initialState?.produce ?? 0)) }
    this.scene.background = new THREE.Color('#d9a15c'); this.scene.fog = new THREE.Fog('#d9a15c', 34, 130)
    this.scene.add(new THREE.HemisphereLight('#fff0c7', '#5c3b26', 1.8))
    const sun = new THREE.DirectionalLight('#fff0c2', 3.5); sun.position.set(-28, 44, 18); sun.castShadow = true; sun.shadow.mapSize.set(renderer.shadowMapSize, renderer.shadowMapSize); this.scene.add(sun, sun.target)
    this.buildTerrain(); this.buildNileAndCanals(); this.buildFields(); this.buildVillage(); this.buildMarketAndHarbour(); this.buildStateAdministration(); this.buildEvidenceMarkers();
    const gateway = this.buildReturnGateway(); this.leftDoorPivot = gateway.left; this.rightDoorPivot = gateway.right; this.returnGlow = gateway.glow; this.returnGatewayCollider = gateway.collider
    for (const id of ECONOMY_ACTIVITY_IDS) this.buildStationMarker(id)
    this.applyVisualState()
    this.ready = Promise.resolve().then(() => { const pose = options.initialPlayerPose; this.controller.setPose(pose ? new THREE.Vector3(pose.x, pose.y, pose.z) : new THREE.Vector3(ECONOMY_SPAWN.x, 0, ECONOMY_SPAWN.z), pose?.yaw ?? ECONOMY_SPAWN.yaw); this.renderer.invalidateShadows?.() })
  }

  setInputLocked(locked: boolean): void { this.inputLocked = locked; this.controller.setInputLocked(locked) }
  getSpawn(): { position: THREE.Vector3; yaw: number } { return { position: new THREE.Vector3(ECONOMY_SPAWN.x, 0, ECONOMY_SPAWN.z), yaw: ECONOMY_SPAWN.yaw } }
  saveProgress(): void { this.emitProgress() }
  getCollisionContext(): WorldCollisionContext { return { colliders: this.colliders, bounds: ECONOMY_BOUNDS, cameraBounds: ECONOMY_CAMERA_BOUNDS } }
  attachPlayer(): void { this.controller.attachTo(this.scene) }
  detachPlayer(): void { this.controller.detach() }
  waitForReturnGatewayOpen(): Promise<void> { return this.returnGatewayCollider.active === false ? Promise.resolve() : new Promise(resolve => { this.returnCompletion = resolve }) }
  refreshQualitySettings(): void { this.renderer.invalidateShadows?.() }
  isEvidenceCollected(id: string): boolean { return this.collected.has(id) }
  getEvidence(id: string): WorldEvidenceRecord | undefined { return ECONOMY_EVIDENCE.find(item => item.id === id) }
  isActivityComplete(id: EconomyActivityId): boolean { return this.activities.has(id) }
  getActivityState(): EconomyActivityState { return { ...this.state, plantedPlots: [...this.state.plantedPlots], harvestedSections: [...this.state.harvestedSections] } }

  collectEvidence(id: string): boolean {
    if (!this.getEvidence(id) || this.collected.has(id)) return false
    this.collected.add(id); this.emitProgress(); return true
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
    this.activities.add(id); this.applyVisualState(); this.emitProgress(); return true
  }

  step(dt: number): void {
    if (this.disposed) return
    this.elapsed += dt; this.controller.step(dt, this.getCollisionContext()); this.stepBoatJourney(dt); this.stepCaravanJourney(dt)
    for (const [id, marker] of this.stationMarkers) { marker.visible = !this.activities.has(id) && this.isStationAvailable(id); marker.rotation.y = this.elapsed * 0.6 }
    for (const record of ECONOMY_EVIDENCE) { const marker = this.scene.getObjectByName(`economy-evidence-${record.id}`); if (marker) marker.visible = !this.collected.has(record.id) && this.isEvidenceAvailable(record.id) }
    if (!this.returnOpen) this.returnGlow.emissiveIntensity = 1.15 + Math.sin(this.elapsed * 3) * 0.18
    if (this.returnOpen && this.returnGatewayCollider.active !== false) { this.returnAngle = advanceEconomyGatewayOpening(this.returnAngle, dt); this.leftDoorPivot.rotation.y = -this.returnAngle; this.rightDoorPivot.rotation.y = this.returnAngle; if (this.returnAngle > 1.34) { this.returnAngle = 1.35; this.returnGatewayCollider.active = false; this.returnCompletion?.(); this.returnCompletion = undefined } }
  }
  render(): void { this.renderer.render(this.scene, this.camera) }

  getHudState(): WorldHudState {
    const p = this.controller.player.position; const next = ECONOMY_ACTIVITY_IDS.find(id => !this.activities.has(id)); const nearbyActivity = next && this.isStationAvailable(next) && this.isNearActivity(next) ? { id: next, label: this.activityLabel(next), completed: false as const } : undefined
    const finished = this.activities.size === ECONOMY_ACTIVITY_IDS.length && this.collected.size === ECONOMY_EVIDENCE.length
    return { world: 'economy', identity: 'الاقتصاد / ECONOMY', objective: finished ? 'اكتمل سجل الزراعة. عد إلى الأرشيف لتسجيل القرينة النهائية.' : next ? stationInfo[next].label : 'افحص القرائن ثم فعّل أرضية مخزن الحبوب.', zone: p.x < -10 ? 'قنوات الري والحقول' : p.x > 12 ? 'النيل والمرفأ' : p.z < -10 ? 'السوق ومبنى الإدارة' : 'القرية ومخزن الحبوب', nearbyEvidence: this.getNearbyEvidence(), nearbyActivity, nearbyGateway: this.isNearReturn() ? 'العودة إلى الأرشيف' : undefined, progress: this.activities.size, total: ECONOMY_ACTIVITY_IDS.length, collected: [...this.collected], archiveControls: false }
  }

  consumeInteraction(): WorldInteraction | undefined {
    if (this.inputLocked || (!this.input.consume('interact') && !this.input.consume('dash'))) return undefined
    const clue = this.getNearbyEvidence(); if (clue) return { type: 'evidence', evidenceId: clue.id }
    const next = ECONOMY_ACTIVITY_IDS.find(id => !this.activities.has(id))
    if (next && this.isStationAvailable(next)) {
      if (next === 'irrigation') { this.handleIrrigationInteraction(); return this.state.irrigationGatesOpen && this.state.irrigationCanalRepaired ? { type: 'economy-activity', activityId: next } : undefined }
      if (next === 'sowing') { this.handleSowingInteraction(); return this.state.plantedPlots.length === PLOT_IDS.length ? { type: 'economy-activity', activityId: next } : undefined }
      if (next === 'harvest') { this.handleHarvestInteraction(); return this.state.harvestedSections.length === HARVEST_IDS.length ? { type: 'economy-activity', activityId: next } : undefined }
      if (next === 'scribe-briefing' && this.isNearActivity(next)) return { type: 'economy-briefing' }
      if (next === 'fishing') { this.handleFishingInteraction(); return this.state.fishCaught > 0 ? { type: 'economy-activity', activityId: next } : undefined }
      if (next === 'boat-transport') { this.handleBoatInteraction(); return this.state.boatUnloaded ? { type: 'economy-activity', activityId: next } : undefined }
      if (next === 'donkey-transport') { this.handleDonkeyInteraction(); return this.state.donkeyUnloaded ? { type: 'economy-activity', activityId: next } : undefined }
      if (this.isNearActivity(next)) return { type: 'economy-activity', activityId: next }
    }
    if (this.isNearReturn()) { this.returnOpen = true; return { type: 'return-to-archive' }
    }
    return undefined
  }

  dispose(): void {
    if (this.disposed) return; this.disposed = true; if (this.controller.player.parent === this.scene) this.controller.detach(); this.returnGatewayCollider.active = false
    const geometries = new Set<THREE.BufferGeometry>(); const materials = new Set<THREE.Material>(); for (const root of this.owned) root.traverse(object => { const mesh = object as THREE.Mesh; if (mesh.geometry) geometries.add(mesh.geometry); const list = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : []; for (const material of list) materials.add(material) }); for (const root of this.owned) root.parent?.remove(root); this.scene.clear(); this.owned.length = 0; this.colliders.length = 0; for (const geometry of geometries) geometry.dispose(); for (const material of materials) material.dispose()
  }

  private emitProgress(): void { const p = this.controller.player.position; this.onProgress?.({ collected: [...this.collected], activities: [...this.activities], state: this.getActivityState(), playerPose: { x: p.x, y: p.y, z: p.z, yaw: this.controller.playerYaw } }) }
  private isNearActivity(id: EconomyActivityId): boolean { const p = this.controller.player.position; if (id === 'irrigation') return Math.hypot(p.x + 18, p.z - 6) < 4.5 || Math.hypot(p.x + 12, p.z - 2) < 4.5; if (id === 'fishing') return this.isNearFishing(); if (id === 'boat-transport') return Math.hypot(p.x - 18, p.z - 15) < 4.5 || Math.hypot(p.x - 4, p.z + 12) < 4.5; if (id === 'donkey-transport') return Math.hypot(p.x - 4, p.z - 4) < 4.5 || Math.hypot(p.x - 4, p.z + 12) < 4.5; return Math.hypot(p.x - stationInfo[id].position.x, p.z - stationInfo[id].position.z) < 4.5 }
  private activityLabel(id: EconomyActivityId): string {
    if (id === 'irrigation') { const p = this.controller.player.position; if (Math.hypot(p.x + 18, p.z - 6) < 4.5) return this.state.irrigationGatesOpen ? 'أغلق بوابة القناة أو تابع إلى الجزء المتضرر' : 'افتح بوابة القناة لتوجيه الماء'; return 'أصلح الجزء المتضرر من القناة' }
    if (id === 'sowing') return `ازرع الأخاديد المحددة (${this.state.plantedPlots.length}/${PLOT_IDS.length})`
    if (id === 'harvest') return `احصد أقسام الحقل (${this.state.harvestedSections.length}/${HARVEST_IDS.length})`
    if (id === 'fishing') return this.state.fishingStarted ? 'اسحب الشبكة — الصيد جاهز' : 'جهّز الشبكة وألقها في النيل'
    if (id === 'boat-transport') { if (!this.state.boatCargoLoaded) return 'حمّل الحبوب والسمك على القارب'; if (!this.state.boatArrived) return 'أبحر بالقارب إلى مرسى السوق'; if (!this.state.boatUnloaded) return 'أفرغ حمولة القارب في السوق'; }
    if (id === 'donkey-transport') { if (!this.state.donkeyCargoLoaded) return 'حمّل الحمير بالحزمة المتبقية'; if (!this.state.caravanArrived) return 'سر مع قافلة الحمير إلى السوق'; if (!this.state.donkeyUnloaded) return 'أفرغ حمولة القافلة في السوق'; }
    return stationInfo[id].label
  }
  private handleIrrigationInteraction(): void {
    const p = this.controller.player.position
    if (Math.hypot(p.x + 18, p.z - 6) < 3.5 && !this.state.irrigationCanalRepaired) { this.state.irrigationGatesOpen = !this.state.irrigationGatesOpen; this.routedWater.visible = this.state.irrigationGatesOpen; this.gateControl.rotation.y = this.state.irrigationGatesOpen ? -0.35 : 0; this.emitProgress(); return }
    if (this.state.irrigationGatesOpen && !this.state.irrigationCanalRepaired && Math.hypot(p.x + 12, p.z - 2) < 3.5) { this.state.irrigationCanalRepaired = true; this.damagedCanal.visible = false; this.repairedCanal.visible = true; this.emitProgress() }
  }
  private handleSowingInteraction(): void {
    const p = this.controller.player.position; const id = PLOT_IDS.find(plot => !this.state.plantedPlots.includes(plot) && Math.hypot(p.x - this.plantedPlotPositions.get(plot)!.x, p.z - this.plantedPlotPositions.get(plot)!.z) < 2.3)
    if (!id) return; this.state.plantedPlots = [...this.state.plantedPlots, id]; this.plantedPlots.get(id)!.visible = true; this.emitProgress()
  }
  private handleHarvestInteraction(): void {
    const p = this.controller.player.position; const id = HARVEST_IDS.find(section => !this.state.harvestedSections.includes(section) && Math.hypot(p.x - this.harvestPositions.get(section)!.x, p.z - this.harvestPositions.get(section)!.z) < 2.3)
    if (!id) return; this.state.harvestedSections = [...this.state.harvestedSections, id]; this.state.produce += 1; this.harvestSections.get(id)!.visible = false; this.emitProgress()
  }
  private handleFishingInteraction(): void {
    if (!this.isNearFishing()) return
    if (!this.state.fishingStarted) { this.state.fishingStarted = true; this.fishingNet.visible = true; this.emitProgress(); return }
    this.state.fishingStarted = false; this.state.fishCaught = Math.max(this.state.fishCaught, 3); this.fishBasket.visible = true; this.emitProgress()
  }
  private handleBoatInteraction(): void {
    const p = this.controller.player.position
    const nearBoat = Math.hypot(p.x - 18, p.z - 15) < 4.5
    const nearMarket = Math.hypot(p.x - 4, p.z + 12) < 4.5
    if (!this.state.boatUnloaded && !this.state.boatCargoLoaded && nearBoat && this.state.produce > 0 && this.state.fishCaught > 0) { this.state.boatCargoLoaded = true; this.state.boatCargoProduce = Math.min(1, this.state.produce); this.state.boatCargoFish = this.state.fishCaught; this.state.produce -= this.state.boatCargoProduce; this.state.fishCaught = 0; this.boatCargo.visible = true; this.fishBasket.visible = false; this.emitProgress(); return }
    if (this.state.boatCargoLoaded && !this.state.boatArrived && nearBoat) { this.state.boatJourneyProgress = Math.max(this.state.boatJourneyProgress, 0.01); this.emitProgress(); return }
    if (this.state.boatArrived && !this.state.boatUnloaded && nearMarket) { this.state.boatUnloaded = true; this.state.boatCargoLoaded = false; this.boatCargo.visible = false; this.emitProgress() }
  }
  private handleDonkeyInteraction(): void {
    const p = this.controller.player.position
    const nearDonkeys = Math.hypot(p.x - 4, p.z - 4) < 4.5
    const nearMarket = Math.hypot(p.x - 4, p.z + 12) < 4.5
    if (!this.state.donkeyUnloaded && !this.state.donkeyCargoLoaded && nearDonkeys && this.state.produce > 0) { this.state.donkeyCargoLoaded = true; this.state.donkeyCargoProduce = this.state.produce; this.state.produce = 0; this.donkeyCargo.visible = true; this.emitProgress(); return }
    if (this.state.donkeyCargoLoaded && !this.state.caravanArrived && nearDonkeys) { this.state.caravanJourneyProgress = Math.max(this.state.caravanJourneyProgress, 0.01); this.emitProgress(); return }
    if (this.state.caravanArrived && !this.state.donkeyUnloaded && nearMarket) { this.state.donkeyUnloaded = true; this.state.donkeyCargoLoaded = false; this.donkeyCargo.visible = false; this.emitProgress() }
  }
  private isNearFishing(): boolean { const p = this.controller.player.position; return Math.hypot(p.x - 19, p.z - 10) < 4.5 }
  private stepBoatJourney(dt: number): void {
    if (!this.state.boatCargoLoaded || this.state.boatArrived || this.state.boatJourneyProgress <= 0) return
    this.state.boatJourneyProgress = Math.min(1, this.state.boatJourneyProgress + dt * 0.22)
    const t = this.state.boatJourneyProgress; this.boat.position.set(18 - 14 * t, 0, 15 - 27 * t); this.controller.player.position.set(this.boat.position.x, 0, this.boat.position.z + 1.2)
    if (t >= 1) this.state.boatArrived = true
    this.emitProgress()
  }
  private stepCaravanJourney(dt: number): void {
    if (!this.state.donkeyCargoLoaded || this.state.caravanArrived || this.state.caravanJourneyProgress <= 0) return
    this.state.caravanJourneyProgress = Math.min(1, this.state.caravanJourneyProgress + dt * 0.18)
    const t = this.state.caravanJourneyProgress; this.donkeys.position.set(4, 0, 4 - 16 * t); this.controller.player.position.set(this.donkeys.position.x + 1.4, 0, this.donkeys.position.z)
    if (t >= 1) this.state.caravanArrived = true
    this.emitProgress()
  }
  private applyVisualState(): void {
    this.gateControl.rotation.y = this.state.irrigationGatesOpen ? -0.35 : 0; this.routedWater.visible = this.state.irrigationGatesOpen; this.damagedCanal.visible = !this.state.irrigationCanalRepaired; this.repairedCanal.visible = this.state.irrigationCanalRepaired
    for (const [id, group] of this.plantedPlots) group.visible = this.state.plantedPlots.includes(id)
    for (const [id, group] of this.harvestSections) group.visible = this.activities.has('sowing') && !this.state.harvestedSections.includes(id)
    this.fishingNet.visible = this.state.fishingStarted; this.fishBasket.visible = this.state.fishCaught > 0 && !this.state.boatCargoLoaded; this.boatCargo.visible = this.state.boatCargoLoaded; this.donkeyCargo.visible = this.state.donkeyCargoLoaded
    if (this.state.boatArrived) this.boat.position.set(4, 0, -12)
    else if (this.state.boatCargoLoaded && this.state.boatJourneyProgress > 0) { const t = this.state.boatJourneyProgress; this.boat.position.set(18 - 14 * t, 0, 15 - 27 * t) }
    if (this.state.caravanArrived) this.donkeys.position.set(4, 0, -12)
    else if (this.state.donkeyCargoLoaded && this.state.caravanJourneyProgress > 0) { const t = this.state.caravanJourneyProgress; this.donkeys.position.set(4, 0, 4 - 16 * t) }
  }
  private isStationAvailable(id: EconomyActivityId): boolean { const prerequisite = stationInfo[id].prerequisite; return !prerequisite || this.activities.has(prerequisite) }
  private isEvidenceAvailable(id: string): boolean { const record = this.getEvidence(id)!; if (id === 'economy-broken-seal') return this.activities.has('harvest'); if (id === 'economy-canal-symbol') return this.activities.has('irrigation'); if (id === 'economy-clay-tablet') return this.activities.has('record-comparison'); if (id === 'economy-market-discrepancy') return this.activities.has('market-trade'); if (id === 'economy-missing-register') return this.activities.has('hidden-chamber') && this.collected.size >= 4; return !!record }
  private getNearbyEvidence(): WorldEvidenceRecord | undefined { const p = this.controller.player.position; return ECONOMY_EVIDENCE.find(record => !this.collected.has(record.id) && this.isEvidenceAvailable(record.id) && Math.hypot(p.x - record.position.x, p.z - record.position.z) < 3.6) }
  private isNearReturn(): boolean { const p = this.controller.player.position; return Math.hypot(p.x, p.z - 13) < 4.5 }
  private add(object: THREE.Object3D): void { object.traverse(item => { const mesh = item as THREE.Mesh; mesh.castShadow = true; mesh.receiveShadow = true }); this.scene.add(object); this.owned.push(object) }
  private mat(color: string, emissive?: string): THREE.MeshStandardMaterial { return new THREE.MeshStandardMaterial({ color, roughness: 0.86, ...(emissive ? { emissive, emissiveIntensity: 0.45 } : {}) }) }
  private box(w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material): THREE.Mesh { const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material); mesh.position.set(x, y, z); return mesh }
  private collider(x: number, z: number, hx: number, hz: number, rotationY = 0): void { this.colliders.push({ x, z, hx, hz, cos: Math.cos(rotationY), sin: Math.sin(rotationY), active: true }) }

  private buildTerrain(): void { const floor = new THREE.Mesh(new THREE.PlaneGeometry(74, 68, 20, 20), this.mat('#bc8550')); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.04; this.add(floor); const path = this.box(7, 0.16, 53, 0, 0.05, -8, this.mat('#d9ad72')); this.add(path) }
  private buildNileAndCanals(): void { const water = this.box(8, 0.14, 58, 22, 0.08, -2, this.mat('#306e83')); this.add(water); const bank = this.mat('#855337'); for (const z of [-23, -13, -3, 7, 17]) { this.add(this.box(5, 0.45, 1.8, 16, 0.22, z, bank)); this.collider(16, z, 2.5, 0.9) } const canal = this.mat('#4b8290'); for (const z of [-8, 2, 12]) this.add(this.box(29, 0.12, 1.4, -3, 0.08, z, canal)); const gate = new THREE.Group(); gate.position.set(-18, 0, 6); gate.name = 'operable irrigation gate controls'; gate.add(this.box(1.4, 2.2, 0.35, 0, 1.1, 0, this.mat('#a97945')), this.box(0.18, 2.8, 0.18, -0.55, 1.5, -0.1, this.mat('#d9bd78')), this.box(0.18, 2.8, 0.18, 0.55, 1.5, -0.1, this.mat('#d9bd78'))); this.add(gate); this.collider(-18, 6, 0.8, 0.8); this.routedWater = this.box(14, 0.05, 0.82, -11, 0.2, 2, this.mat('#62bad0', '#155a70')); this.add(this.routedWater); this.damagedCanal = this.box(2.2, 0.18, 1.7, -12, 0.2, 2, this.mat('#6f3f2e')); this.add(this.damagedCanal); this.repairedCanal = this.box(2.2, 0.2, 1.7, -12, 0.23, 2, this.mat('#b98b55')); this.add(this.repairedCanal); this.gateControl = gate }
  private buildFields(): void { const soil = this.mat('#8f5c38'); const crop = this.mat('#d1a348'); const seedling = this.mat('#6b9b43'); for (const [x, z] of [[-10, -3], [10, -4], [-10, 16], [7, 3]] as const) { this.add(this.box(11, 0.16, 7, x, 0.08, z, soil)); for (let row = -3; row <= 3; row += 2) for (let col = -4; col <= 4; col += 2) { const stalk = this.box(0.18, 0.7, 0.18, x + col, 0.42, z + row, crop); this.add(stalk) } } for (const [id, x] of [['furrow-west', -13], ['furrow-centre', -10], ['furrow-east', -7]] as const) { const position = new THREE.Vector3(x, 0, -3); this.plantedPlotPositions.set(id, position); const group = new THREE.Group(); group.name = `planting plot ${id}`; group.position.copy(position); group.add(this.box(2.1, 0.05, 1.4, 0, 0.18, 0, this.mat('#553321'))); group.add(this.box(0.12, 0.55, 0.12, -0.5, 0.45, 0, seedling), this.box(0.12, 0.55, 0.12, 0.5, 0.45, 0, seedling)); this.add(group); this.plantedPlots.set(id, group) } for (const [id, x] of [['crop-west', 8], ['crop-centre', 10], ['crop-east', 12]] as const) { const position = new THREE.Vector3(x, 0, -4); this.harvestPositions.set(id, position); const group = new THREE.Group(); group.name = `harvest section ${id}`; group.position.copy(position); for (let col = -2; col <= 2; col += 2) group.add(this.box(0.22, 1.2, 0.22, col, 0.68, 0, crop)); this.add(group); this.harvestSections.set(id, group) } }
  private buildVillage(): void { const mud = this.mat('#865238'); const roof = this.mat('#c29359'); for (const [x, z] of [[-2, 8], [4, 9], [-5, 19], [10, 18]] as const) { this.add(this.box(5, 2.8, 4, x, 1.4, z, mud)); this.add(this.box(5.6, 0.5, 4.6, x, 3.05, z, roof)); this.collider(x, z, 2.5, 2) }
    const granary = new THREE.Group(); granary.name = 'granary with underground chamber'; granary.add(this.box(7, 4.5, 6, 8, 2.25, 8, mud)); granary.add(this.box(7.6, 0.6, 6.6, 8, 4.8, 8, roof)); granary.add(this.box(2.2, 0.12, 1.2, 8, 0.08, 8, this.mat('#37251d'))); this.add(granary); this.collider(8, 8, 3.5, 3)
    const scribe = new THREE.Group(); scribe.name = 'village scribe NPC'; scribe.position.set(12, 0, 8); scribe.add(this.box(0.65, 1.45, 0.65, 0, 0.85, 0, this.mat('#2c5360')), this.box(0.82, 0.65, 0.82, 0, 1.9, 0, this.mat('#b77b4f')), this.box(0.95, 0.18, 0.95, 0, 2.3, 0, this.mat('#ead0a0'))); this.add(scribe)
    const livestock = new THREE.Group(); livestock.name = 'village livestock enclosure and feeding area'; livestock.position.set(4, 0, 4); livestock.add(this.box(8, 0.25, 0.2, 0, 0.7, -3.2, this.mat('#6f432d')), this.box(8, 0.25, 0.2, 0, 0.7, 3.2, this.mat('#6f432d')), this.box(0.2, 0.25, 6.5, -4, 0.7, 0, this.mat('#6f432d')), this.box(0.2, 0.25, 6.5, 4, 0.7, 0, this.mat('#6f432d')), this.box(2.2, 0.55, 1.2, 0, 0.35, -2.2, this.mat('#9c6c3f')), this.box(1.6, 1.2, 1.2, -2, 0.6, 0, this.mat('#76523c')), this.box(1.6, 1.2, 1.2, 2, 0.6, 0, this.mat('#8f6a4b'))); this.add(livestock)
    this.donkeys = new THREE.Group(); this.donkeys.name = 'donkey caravan'; this.donkeys.position.set(4, 0, 4); for (const x of [-1.5, 1.5]) { const donkey = new THREE.Group(); donkey.add(this.box(1.15, 1.2, 0.55, x, 0.8, 0, this.mat('#80634b')), this.box(0.38, 0.65, 0.42, x + 0.55, 1.3, 0, this.mat('#80634b')), this.box(0.12, 0.5, 0.12, x + 0.65, 1.85, -0.12, this.mat('#3b2a20')), this.box(0.12, 0.5, 0.12, x + 0.65, 1.85, 0.12, this.mat('#3b2a20'))); this.donkeys.add(donkey) } this.donkeyCargo = this.box(3, 0.18, 0.9, 0, 1.55, 0, this.mat('#c58b46')); this.donkeyCargo.visible = false; this.donkeys.add(this.donkeyCargo); this.add(this.donkeys)
  }
  private buildMarketAndHarbour(): void { const wood = this.mat('#6d432c'); for (const x of [0, 4, 8]) { this.add(this.box(3.5, 2.4, 2.2, x, 1.2, -14, wood)); this.add(this.box(4.2, 0.25, 3, x, 2.6, -14, this.mat('#b94f32'))); this.collider(x, -14, 1.8, 1.1) }
    const harbour = new THREE.Group(); harbour.name = 'fishermen shelters and net racks'; harbour.position.set(19, 0, 10); harbour.add(this.box(3.5, 2.2, 2.8, 0, 1.1, 0, wood), this.box(4.2, 0.18, 3.3, 0, 2.35, 0, this.mat('#c29359')), this.box(0.12, 2.2, 0.12, -1.2, 1.1, 0, this.mat('#d3af68')), this.box(0.12, 2.2, 0.12, 1.2, 1.1, 0, this.mat('#d3af68'))); this.add(harbour)
    this.fishingNet = this.box(2.4, 0.05, 1.5, 19, 0.3, 10, this.mat('#d9c18c')); this.fishingNet.name = 'traditional fishing net'; this.add(this.fishingNet); this.fishBasket = this.box(0.9, 0.45, 0.9, 20.5, 0.32, 10, this.mat('#80603d')); this.fishBasket.name = 'caught fish basket'; this.add(this.fishBasket)
    this.boat = new THREE.Group(); this.boat.name = 'traditional wooden Nile transport boat'; this.boat.position.set(18, 0, 15); this.boat.add(this.box(5, 0.5, 1.5, 0, 0.35, 0, wood), this.box(0.15, 4, 0.15, 0, 2.3, 0, wood)); this.boatCargo = this.box(2.3, 0.55, 1, 0, 0.85, 0, this.mat('#b97b37')); this.boatCargo.name = 'boat agricultural cargo and fish'; this.boatCargo.visible = false; this.boat.add(this.boatCargo); this.add(this.boat); this.collider(18, 15, 3, 1.2)
  }
  private buildStateAdministration(): void { const stone = this.mat('#b59b73'); const admin = new THREE.Group(); admin.name = 'state administration and agricultural map'; admin.add(this.box(9, 3.8, 5, -20, 1.9, -22, stone)); for (const x of [-23, -20, -17]) admin.add(this.box(0.7, 5, 0.7, x, 2.5, -19.5, this.mat('#d5bd8f'))); this.add(admin); this.collider(-20, -22, 4.5, 2.5) }
  private buildEvidenceMarkers(): void { for (const record of ECONOMY_EVIDENCE) { const marker = new THREE.Group(); marker.name = `economy-evidence-${record.id}`; marker.position.copy(record.position); const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.07, 8, 18), this.mat('#f2c05c', '#8a4d17')); ring.rotation.x = Math.PI / 2; marker.add(ring); this.add(marker) } }
  private buildStationMarker(id: EconomyActivityId): void { const p = stationInfo[id].position; const root = new THREE.Group(); root.name = `economy station ${id}`; root.position.set(p.x, 0, p.z); const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.08, 8, 24), this.mat('#42c3a2', '#105d4e')); ring.rotation.x = Math.PI / 2; root.add(ring); this.add(root); this.stationMarkers.set(id, root) }
  private buildReturnGateway(): { left: THREE.Group; right: THREE.Group; glow: THREE.MeshStandardMaterial; collider: BoxCollider } { const stone = this.mat('#c89b63'); const doorMat = this.mat('#3b271c'); const glow = this.mat('#e0a447', '#ad681f'); const root = new THREE.Group(); root.position.set(0, 0, 13); root.add(this.box(2.2, 6.5, 1.2, -3, 3.25, 0, stone), this.box(2.2, 6.5, 1.2, 3, 3.25, 0, stone), this.box(8, 1.2, 1.2, 0, 6.25, 0, stone)); const left = new THREE.Group(); left.position.set(-3.05, 0, -0.58); left.add(this.box(3, 5.2, 0.24, 1.5, 2.6, 0, doorMat)); const right = new THREE.Group(); right.position.set(3.05, 0, -0.58); right.add(this.box(3, 5.2, 0.24, -1.5, 2.6, 0, doorMat)); root.add(left, right, this.box(0.15, 1.5, 0.12, 0, 3.3, -0.76, glow)); this.add(root); const collider = { x: 0, z: 13, hx: 3.9, hz: 0.65, cos: 1, sin: 0, active: true }; this.colliders.push(collider); return { left, right, glow, collider } }
}
