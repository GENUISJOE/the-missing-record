import * as THREE from 'three'
import type { Input } from '../../engine/input'
import type { Renderer } from '../../engine/renderer'
import type { BoxCollider } from '../archive/types'
import { ExplorerController } from './explorer-controller'
import { KINGDOM_MISSION_IDS, type KingdomMissionId, type KingdomProgressSnapshot, type KingdomProgressState } from './kingdom-types'
import type { PlayableWorld, WorldCollisionContext, WorldEvidenceRecord, WorldHudState, WorldInteraction } from './types'

export const KINGDOM_BOUNDS = { minX: -38, maxX: 38, minZ: -34, maxZ: 32 } as const
export const KINGDOM_CAMERA_BOUNDS = { minX: -41, maxX: 41, minZ: -37, maxZ: 35, minY: 0.65, maxY: 20 } as const
export const KINGDOM_SPAWN = { x: 0, y: 0, z: 26, yaw: Math.PI } as const

const DEFAULT_STATE: KingdomProgressState = {
  pharaohBriefed: false, officeInspected: false, unfinishedRecordCollected: false, pharaohReported: false,
  grainStoreVisited: false, grainRecordInspected: false, grainBinsChecked: 0, grainRecordsCorrected: false, vizierReported: false,
  craftsmanBriefed: false, brickMixPrepared: false, bricksPressed: 0, buildingRepaired: false, craftsmanReported: false,
  workerBriefed: false, loomPrepared: false, textilePasses: 0, clothCompleted: false, workerReported: false,
}

export const KINGDOM_EVIDENCE: WorldEvidenceRecord = {
  id: 'kingdom-unfinished-record', title: 'السجل الإداري غير المكتمل', location: 'مكتب الحاكم الإقليمي',
  description: 'وجدت شكوى محلية وسجلًا إداريًا لم يُستكمل في مكتب الحاكم.',
  clue: 'قرينة قصصية على أهمية الإدارة المركزية في سيناريو اللعبة.',
  fictionalNote: 'قرينة تحقيق متخيّلة — ليست وثيقة أثرية حقيقية.',
  position: new THREE.Vector3(-18, 0.8, -12),
  discovery: { explanation: 'يوضح السجل كيف صيغت الشكاوى وسجلت الأعمال غير المكتملة. هذه قرينة قصصية داخل اللعبة.', terms: [{ term: 'الإدارة المركزية', definition: 'تنظيم شؤون الدولة ومتابعة أعمال الأقاليم.' }], significance: 'تربط القرينة بين الدرس ومهمة خيالية عن متابعة الحاكم.', reference: 'مادة اللعبة مستوحاة من درس الحياة الاجتماعية، وليست مصدرًا تاريخيًا.', fictionalNote: 'قرينة تحقيق متخيّلة.' },
  archive: { intro: 'بطاقة تعليمية عن مهمة الحاكم المهملة.', sections: [{ heading: 'ما وجده اللاعب', body: 'شكوى محلية وسجل إداري غير مكتمل.' }], terms: [{ term: 'الحاكم الإقليمي', definition: 'ممثل إداري في الإقليم ضمن سيناريو اللعبة.' }], significance: 'توضح القرينة قيمة التنظيم والمتابعة.', reference: 'مادة اللعبة مستوحاة من الكتاب المدرسي.', textbookFacts: 'يعرض الكتاب طبقات المجتمع وأدوار الإدارة.', textbookLimitation: 'هذا السجل نفسه خيالي.', fictionalElements: 'مكتب الحاكم ومهمته جزء من السيناريو.' },
}

const MISSION_LABELS: Record<KingdomMissionId, string> = {
  'pharaoh-governor': 'قابل الفرعون وتحقق من إهمال الحاكم الإقليمي',
  'vizier-grain': 'ساعد الوزير على تنظيم مخازن الغلال وتصحيح السجلات',
  'craftsman-bricks': 'شارك الحرفي في إعداد الطوب اللبن وإصلاح المبنى',
  'worker-textiles': 'شارك العامل الصناعي في نسج قطعة من الكتان',
}

type KingdomOptions = { initialMissions?: KingdomMissionId[]; initialState?: Partial<KingdomProgressState>; initialPlayerPose?: { x: number; y: number; z: number; yaw: number }; onProgress?: (snapshot: KingdomProgressSnapshot) => void }

export class KingdomWorld implements PlayableWorld {
  readonly id = 'kingdom' as const
  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  readonly ready: Promise<void>
  private readonly controller: ExplorerController
  private readonly input: Input
  private readonly renderer: Renderer
  private readonly onProgress?: (snapshot: KingdomProgressSnapshot) => void
  private readonly colliders: BoxCollider[] = []
  private readonly roots: THREE.Object3D[] = []
  private readonly missions = new Set<KingdomMissionId>()
  private readonly collected = new Set<string>()
  private state: KingdomProgressState
  private inputLocked = false
  private disposed = false
  private elapsed = 0
  private returnOpen = false
  private returnCollider!: BoxCollider
  private returnGlow!: THREE.MeshStandardMaterial
  private readonly npcPositions = { pharaoh: new THREE.Vector3(18, 0, 13), vizier: new THREE.Vector3(5, 0, -3), craftsman: new THREE.Vector3(-13, 0, 8), worker: new THREE.Vector3(-22, 0, -5) }
  private readonly office = new THREE.Vector3(-18, 0, -12)
  private readonly grainStore = new THREE.Vector3(5, 0, -13)
  private readonly brickStation = new THREE.Vector3(-13, 0, 2)
  private readonly loomStation = new THREE.Vector3(-22, 0, -13)

  constructor(renderer: Renderer, controller: ExplorerController, input: Input, options: KingdomOptions = {}) {
    this.renderer = renderer; this.controller = controller; this.input = input; this.camera = controller.camera; this.onProgress = options.onProgress
    for (const id of options.initialMissions ?? []) if (KINGDOM_MISSION_IDS.includes(id)) this.missions.add(id)
    this.returnOpen = this.missions.size === KINGDOM_MISSION_IDS.length
    this.state = { ...DEFAULT_STATE, ...options.initialState, grainBinsChecked: Math.max(0, Math.min(3, Math.floor(options.initialState?.grainBinsChecked ?? 0))), bricksPressed: Math.max(0, Math.min(3, Math.floor(options.initialState?.bricksPressed ?? 0))), textilePasses: Math.max(0, Math.min(3, Math.floor(options.initialState?.textilePasses ?? 0))) }
    if (this.state.unfinishedRecordCollected) this.collected.add(KINGDOM_EVIDENCE.id)
    this.scene.background = new THREE.Color('#d9a66b'); this.scene.fog = new THREE.Fog('#d9a66b', 42, 145)
    this.scene.add(new THREE.HemisphereLight('#fff1c9', '#5c3d29', 1.9))
    const sun = new THREE.DirectionalLight('#fff2c7', 3.2); sun.position.set(-25, 45, 20); sun.castShadow = true; sun.shadow.mapSize.set(renderer.shadowMapSize, renderer.shadowMapSize); this.scene.add(sun, sun.target)
    this.buildSettlement(); this.buildCharacters(); this.buildReturnGateway(); this.applyVisualState()
    this.ready = Promise.resolve().then(() => { const pose = options.initialPlayerPose; this.controller.setPose(pose ? new THREE.Vector3(pose.x, pose.y, pose.z) : new THREE.Vector3(KINGDOM_SPAWN.x, 0, KINGDOM_SPAWN.z), pose?.yaw ?? KINGDOM_SPAWN.yaw); this.renderer.invalidateShadows?.() })
  }

  setInputLocked(locked: boolean): void { this.inputLocked = locked; this.controller.setInputLocked(locked) }
  getSpawn(): { position: THREE.Vector3; yaw: number } { return { position: new THREE.Vector3(KINGDOM_SPAWN.x, 0, KINGDOM_SPAWN.z), yaw: KINGDOM_SPAWN.yaw } }
  attachPlayer(): void { this.controller.attachTo(this.scene) }
  detachPlayer(): void { this.controller.detach() }
  refreshQualitySettings(): void { this.renderer.invalidateShadows?.() }
  waitForReturnGatewayOpen(): Promise<void> { return this.returnCollider.active === false ? Promise.resolve() : Promise.resolve() }
  saveProgress(): void { this.emitProgress() }
  getCollisionContext(): WorldCollisionContext { return { colliders: this.colliders, bounds: KINGDOM_BOUNDS, cameraBounds: KINGDOM_CAMERA_BOUNDS } }
  getEvidence(id: string): WorldEvidenceRecord | undefined { return id === KINGDOM_EVIDENCE.id ? KINGDOM_EVIDENCE : undefined }
  isEvidenceCollected(id: string): boolean { return this.collected.has(id) }
  collectEvidence(id: string): boolean { if (id !== KINGDOM_EVIDENCE.id || this.collected.has(id) || !this.state.officeInspected) return false; this.collected.add(id); this.state.unfinishedRecordCollected = true; this.applyVisualState(); this.emitProgress(); return true }
  clearDiscoveries(): void { this.collected.clear(); this.state.unfinishedRecordCollected = false; this.applyVisualState(); this.emitProgress() }
  getActivityState(): KingdomProgressState { return { ...this.state } }

  step(dt: number): void {
    if (this.disposed) return
    this.elapsed += dt; this.controller.step(dt, this.getCollisionContext())
    if (this.returnOpen && this.returnCollider.active !== false) { this.returnCollider.active = false; this.returnGlow.emissiveIntensity = 2.4 }
    else this.returnGlow.emissiveIntensity = 1.35 + Math.sin(this.elapsed * 3) * 0.2
  }
  render(): void { this.renderer.render(this.scene, this.camera) }

  getHudState(): WorldHudState {
    const next = KINGDOM_MISSION_IDS.find(id => !this.missions.has(id))
    const nearbyActivity = this.nearNpc('pharaoh') && next === 'pharaoh-governor' ? { id: 'pharaoh-governor', label: this.pharaohLabel(), completed: false as const } : this.nearNpc('vizier') && next === 'vizier-grain' ? { id: 'vizier-grain', label: this.vizierLabel(), completed: false as const } : this.nearNpc('craftsman') && next === 'craftsman-bricks' ? { id: 'craftsman-bricks', label: this.craftsmanLabel(), completed: false as const } : this.nearNpc('worker') && next === 'worker-textiles' ? { id: 'worker-textiles', label: this.workerLabel(), completed: false as const } : undefined
    const finished = this.missions.size === KINGDOM_MISSION_IDS.length
    return { world: 'kingdom', identity: 'المملكة / KINGDOM', objective: finished ? 'اكتملت مهام الطبقات الاجتماعية. عد إلى الأرشيف.' : MISSION_LABELS[next ?? 'worker-textiles'], zone: this.zone(), nearbyEvidence: this.getNearbyEvidence(), nearbyActivity: nearbyActivity as WorldHudState['nearbyActivity'], nearbyGateway: this.nearReturn() ? 'العودة إلى الأرشيف' : undefined, progress: this.missions.size, total: KINGDOM_MISSION_IDS.length, collected: [...this.collected], kingdomMissions: [...this.missions], missionActive: Boolean(next), missionComplete: finished, archiveControls: false }
  }

  consumeInteraction(): WorldInteraction | undefined {
    if (this.inputLocked || (!this.input.consume('interact') && !this.input.consume('dash'))) return undefined
    const next = KINGDOM_MISSION_IDS.find(id => !this.missions.has(id))
    if (!next) { if (this.nearReturn()) { this.returnOpen = true; return { type: 'return-to-archive' } } return undefined }
    if (next === 'pharaoh-governor') return this.handlePharaoh()
    if (next === 'vizier-grain') return this.handleVizier()
    if (next === 'craftsman-bricks') return this.handleCraftsman()
    return this.handleWorker()
  }

  dispose(): void { if (this.disposed) return; this.disposed = true; this.controller.detach(); this.scene.clear(); this.colliders.length = 0; this.roots.length = 0 }

  private handlePharaoh(): WorldInteraction | undefined {
    if (this.nearNpc('pharaoh') && !this.state.pharaohBriefed) { this.state.pharaohBriefed = true; this.emitProgress(); return { type: 'kingdom-dialogue', missionId: 'pharaoh-governor', speaker: 'pharaoh', stage: 'briefing' } }
    if (this.state.pharaohBriefed && this.near(this.office) && !this.state.officeInspected) { this.state.officeInspected = true; this.emitProgress(); return { type: 'kingdom-dialogue', missionId: 'pharaoh-governor', speaker: 'pharaoh', stage: 'progress' } }
    if (this.state.officeInspected && this.near(this.office) && !this.state.unfinishedRecordCollected) return { type: 'evidence', evidenceId: KINGDOM_EVIDENCE.id }
    if (this.state.unfinishedRecordCollected && this.nearNpc('pharaoh')) { this.state.pharaohReported = true; this.complete('pharaoh-governor'); return { type: 'kingdom-dialogue', missionId: 'pharaoh-governor', speaker: 'pharaoh', stage: 'complete' } }
    return undefined
  }
  private handleVizier(): WorldInteraction | undefined {
    if (this.nearNpc('vizier') && !this.state.grainStoreVisited) { this.state.grainStoreVisited = true; this.emitProgress(); return { type: 'kingdom-dialogue', missionId: 'vizier-grain', speaker: 'vizier', stage: 'briefing' } }
    if (this.state.grainStoreVisited && this.near(this.grainStore) && !this.state.grainRecordInspected) { this.state.grainRecordInspected = true; this.emitProgress(); return { type: 'kingdom-dialogue', missionId: 'vizier-grain', speaker: 'vizier', stage: 'progress' } }
    if (this.state.grainRecordInspected && this.near(this.grainStore) && this.state.grainBinsChecked < 3) { this.state.grainBinsChecked += 1; this.emitProgress(); return { type: 'kingdom-dialogue', missionId: 'vizier-grain', speaker: 'vizier', stage: 'progress' } }
    if (this.state.grainBinsChecked >= 3 && this.near(this.grainStore) && !this.state.grainRecordsCorrected) { this.state.grainRecordsCorrected = true; this.emitProgress(); return { type: 'kingdom-dialogue', missionId: 'vizier-grain', speaker: 'vizier', stage: 'progress' } }
    if (this.state.grainRecordsCorrected && this.nearNpc('vizier')) { this.state.vizierReported = true; this.complete('vizier-grain'); return { type: 'kingdom-dialogue', missionId: 'vizier-grain', speaker: 'vizier', stage: 'complete' } }
    return undefined
  }
  private handleCraftsman(): WorldInteraction | undefined {
    if (this.nearNpc('craftsman') && !this.state.craftsmanBriefed) { this.state.craftsmanBriefed = true; this.emitProgress(); return { type: 'kingdom-dialogue', missionId: 'craftsman-bricks', speaker: 'craftsman', stage: 'briefing' } }
    if (this.state.craftsmanBriefed && this.near(this.brickStation) && !this.state.brickMixPrepared) { this.state.brickMixPrepared = true; this.emitProgress(); return { type: 'kingdom-dialogue', missionId: 'craftsman-bricks', speaker: 'craftsman', stage: 'progress' } }
    if (this.state.brickMixPrepared && this.near(this.brickStation) && this.state.bricksPressed < 3) { this.state.bricksPressed += 1; this.emitProgress(); return { type: 'kingdom-dialogue', missionId: 'craftsman-bricks', speaker: 'craftsman', stage: 'progress' } }
    if (this.state.bricksPressed >= 3 && this.near(this.brickStation) && !this.state.buildingRepaired) { this.state.buildingRepaired = true; this.emitProgress(); return { type: 'kingdom-dialogue', missionId: 'craftsman-bricks', speaker: 'craftsman', stage: 'progress' } }
    if (this.state.buildingRepaired && this.nearNpc('craftsman')) { this.state.craftsmanReported = true; this.complete('craftsman-bricks'); return { type: 'kingdom-dialogue', missionId: 'craftsman-bricks', speaker: 'craftsman', stage: 'complete' } }
    return undefined
  }
  private handleWorker(): WorldInteraction | undefined {
    if (this.nearNpc('worker') && !this.state.workerBriefed) { this.state.workerBriefed = true; this.emitProgress(); return { type: 'kingdom-dialogue', missionId: 'worker-textiles', speaker: 'worker', stage: 'briefing' } }
    if (this.state.workerBriefed && this.near(this.loomStation) && !this.state.loomPrepared) { this.state.loomPrepared = true; this.emitProgress(); return { type: 'kingdom-dialogue', missionId: 'worker-textiles', speaker: 'worker', stage: 'progress' } }
    if (this.state.loomPrepared && this.near(this.loomStation) && this.state.textilePasses < 3) { this.state.textilePasses += 1; this.emitProgress(); return { type: 'kingdom-dialogue', missionId: 'worker-textiles', speaker: 'worker', stage: 'progress' } }
    if (this.state.textilePasses >= 3 && this.near(this.loomStation) && !this.state.clothCompleted) { this.state.clothCompleted = true; this.emitProgress(); return { type: 'kingdom-dialogue', missionId: 'worker-textiles', speaker: 'worker', stage: 'progress' } }
    if (this.state.clothCompleted && this.nearNpc('worker')) { this.state.workerReported = true; this.complete('worker-textiles'); return { type: 'kingdom-dialogue', missionId: 'worker-textiles', speaker: 'worker', stage: 'complete' } }
    return undefined
  }

  private complete(id: KingdomMissionId): void { if (!this.missions.has(id)) { this.missions.add(id); if (this.missions.size === KINGDOM_MISSION_IDS.length) this.returnOpen = true; this.applyVisualState(); this.emitProgress() } }
  private emitProgress(): void { const p = this.controller.player.position; this.onProgress?.({ missions: [...this.missions], state: { ...this.state }, playerPose: { x: p.x, y: p.y, z: p.z, yaw: this.controller.playerYaw } }) }
  private near(point: THREE.Vector3): boolean { const p = this.controller.player.position; return Math.hypot(p.x - point.x, p.z - point.z) < 4.8 }
  private nearNpc(id: keyof typeof this.npcPositions): boolean { return this.near(this.npcPositions[id]) }
  private nearReturn(): boolean { const p = this.controller.player.position; return Math.hypot(p.x, p.z + 27) < 4.4 }
  private zone(): string { const p = this.controller.player.position; return p.z > 18 ? 'الطريق والبيوت العادية' : p.x > 10 ? 'القصر الملكي' : p.x > -6 ? 'مخازن الدولة' : p.z < -8 ? 'ورش الحرف والصناعة' : 'مساكن القرية والحدائق' }
  private getNearbyEvidence(): WorldEvidenceRecord | undefined { return this.state.officeInspected && !this.collected.has(KINGDOM_EVIDENCE.id) && this.near(this.office) ? KINGDOM_EVIDENCE : undefined }
  private pharaohLabel(): string { return this.state.unfinishedRecordCollected ? 'قدّم السجل للفرعون' : 'استمع إلى شرح الفرعون عن الطبقة الأولى' }
  private vizierLabel(): string { return this.state.grainRecordsCorrected ? 'أبلغ الوزير بتصحيح السجلات' : 'افحص مخازن الغلال وسجلاتها' }
  private craftsmanLabel(): string { return this.state.buildingRepaired ? 'أبلغ الحرفي بإتمام الإصلاح' : 'اخلط الطين واضغط الطوب وأصلح الجدار' }
  private workerLabel(): string { return this.state.clothCompleted ? 'أبلغ العامل بإتمام النسيج' : 'جهّز النول ومرّر خيط الكتان' }

  private mat(color: string, roughness = 0.9): THREE.MeshStandardMaterial { return new THREE.MeshStandardMaterial({ color, roughness }) }
  private box(w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material, solid = false): THREE.Mesh { const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material); mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; if (solid) this.colliders.push({ x, z, hx: w / 2, hz: d / 2, cos: 1, sin: 0 }); return mesh }
  private addBuilding(x: number, z: number, w: number, d: number, h: number, color: string, floors = 1, garden = false): void { const root = new THREE.Group(); const wall = this.mat(color); root.add(this.box(w, h, d, x, h / 2, z, wall, true)); root.add(this.box(w + 0.35, 0.22, d + 0.35, x, h + 0.11, z, this.mat('#b8783e'))); const door = this.box(Math.min(1.4, w * 0.22), 2.2, 0.15, x, 1.1, z - d / 2 - 0.08, this.mat('#5a3825')); root.add(door); if (floors > 1) { root.add(this.box(w - 0.5, 0.18, d - 0.5, x, h * 0.52, z, this.mat('#855533'))); root.add(this.box(w + 0.3, 0.2, d + 0.3, x, h + 0.18, z, this.mat('#d2a06a'))); } if (garden) { for (const dx of [-w * 0.35, w * 0.35]) { const trunk = this.box(0.18, 1.7, 0.18, x + dx, 0.85, z - d / 2 - 1.1, this.mat('#684228')); root.add(trunk); const crown = new THREE.Mesh(new THREE.SphereGeometry(0.8, 8, 6), this.mat('#55753e')); crown.position.set(x + dx, 2.0, z - d / 2 - 1.1); root.add(crown) } } this.scene.add(root); this.roots.push(root) }
  private addNpc(position: THREE.Vector3, color: string, label: string): void { const root = new THREE.Group(); root.name = `Kingdom NPC — ${label}`; root.position.copy(position); root.add(this.box(0.65, 1.25, 0.45, 0, 0.75, 0, this.mat(color))); const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), this.mat('#8e5c3b')); head.position.y = 1.58; root.add(head); root.add(this.box(0.9, 0.08, 0.08, 0, 2.0, 0, this.mat('#d1a437'))); this.scene.add(root); this.roots.push(root) }
  private buildSettlement(): void { const sand = this.mat('#c88a4d'); this.scene.add(this.box(78, 0.3, 68, 0, -0.15, -1, sand)); this.addBuilding(-29, 20, 7, 6, 2.8, '#b67642'); this.addBuilding(-18, 21, 8, 7, 3.0, '#c28a50'); this.addBuilding(-6, 20, 10, 8, 3.2, '#d0a06b', 2); this.addBuilding(7, 19, 12, 9, 3.5, '#c79459', 2, true); this.addBuilding(23, 18, 18, 13, 5.4, '#d3ad70', 2, true); this.addBuilding(22, 0, 17, 13, 7.5, '#e1bf82', 2, true); this.addBuilding(-17, -12, 10, 8, 3.4, '#a96c3d'); this.addBuilding(-27, -13, 11, 8, 3.2, '#b87b46'); this.addBuilding(5, -13, 12, 9, 4.2, '#c89a5e'); for (const x of [-34, 34]) this.colliders.push({ x, z: -1, hx: 1, hz: 34, cos: 1, sin: 0 }); for (const z of [-34, 32]) this.colliders.push({ x: 0, z, hx: 38, hz: 1, cos: 1, sin: 0 }); this.colliders.push({ x: -18, z: -12, hx: 5, hz: 4, cos: 1, sin: 0 }, { x: 5, z: -13, hx: 6, hz: 4.5, cos: 1, sin: 0 }, { x: 22, z: 0, hx: 8.5, hz: 6.5, cos: 1, sin: 0 }) }
  private buildCharacters(): void { this.addNpc(this.npcPositions.pharaoh, '#8b3d32', 'Pharaoh'); this.addNpc(this.npcPositions.vizier, '#315d76', 'Vizier'); this.addNpc(this.npcPositions.craftsman, '#9a6a32', 'Skilled craftsman'); this.addNpc(this.npcPositions.worker, '#527244', 'Industrial worker'); const stations = [this.office, this.grainStore, this.brickStation, this.loomStation]; for (const p of stations) { const marker = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.08, 12), this.mat('#d8b54c')); marker.position.set(p.x, 0.04, p.z); marker.name = p === this.office ? 'kingdom-evidence-marker' : 'kingdom-activity-marker'; this.scene.add(marker); this.roots.push(marker) } }
  private buildReturnGateway(): void { const root = new THREE.Group(); root.position.set(0, 0, -30); root.add(this.box(9, 6, 0.5, 0, 3, 0, this.mat('#513628'))); root.add(this.box(3, 4.8, 0.65, 0, 2.4, -0.4, this.mat('#132c2d'))); this.returnGlow = this.mat('#28c8bc', 0.3); const glow = this.box(2.5, 4.0, 0.05, 0, 2.3, -0.75, this.returnGlow); root.add(glow); this.scene.add(root); this.roots.push(root); this.returnCollider = { x: 0, z: -30, hx: 4, hz: 0.55, cos: 1, sin: 0 }; this.colliders.push(this.returnCollider) }
  private applyVisualState(): void { const marker = this.scene.getObjectByName('kingdom-evidence-marker'); if (marker) marker.visible = !this.collected.has(KINGDOM_EVIDENCE.id); }
}
