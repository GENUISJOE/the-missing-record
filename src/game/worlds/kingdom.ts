import * as THREE from 'three'
import type { Input } from '../../engine/input'
import type { Renderer } from '../../engine/renderer'
import type { BoxCollider } from '../archive/types'
import type { ExplorerController } from './explorer-controller'
import { KINGDOM_ACTIVITY_IDS, KINGDOM_EVIDENCE_IDS, KINGDOM_MISSION_COMPLETE_ACTIVITY, type KingdomActivityId, type KingdomEvidenceId, type KingdomMissionId, type KingdomProgress } from './kingdom-types'
import type { PlayableWorld, WorldCollisionContext, WorldEvidenceRecord, WorldHudState, WorldInteraction } from './types'

export const KINGDOM_SPAWN = { position: new THREE.Vector3(0, 0, 31), yaw: Math.PI }
export const KINGDOM_BOUNDS = { minX: -43, maxX: 43, minZ: -37, maxZ: 40 }
export const KINGDOM_CAMERA_BOUNDS = { ...KINGDOM_BOUNDS, minY: 0.55, maxY: 15 }
export const KINGDOM_BRIEFINGS: Record<KingdomMissionId, { characterId: 'pharaoh' | 'vizier' | 'craftsman' | 'industrial-worker'; text: string }> = {
  'neglectful-governor': { characterId: 'pharaoh', text: 'مرحبًا. يشرح هذا الفصل مجتمع مصر القديمة بوصفه طبقات مترابطة: في القمة الملك، ثم كبار المسؤولين والكتبة، ثم الحرفيون والتجار، ثم الفلاحون والعمال. كان الفرعون رمز الحكم، واعتمدت الإدارة على مسؤولين وكتبة لتنظيم شؤون الدولة. في حكايتنا الخيالية، وصلني بلاغ عن إهمال حاكم محلي؛ افحص مكتبه واستعد سجلًا متخيّلًا ثم أبلغني. هذا الحدث والشخص والسجل من نسج اللعبة، لا واقعة تاريخية موثقة.' },
  'organizing-grain-stores': { characterId: 'vizier', text: 'أنا الوزير، وأشرح لك المجتمع كله لا منصبي وحده: الملك في القمة، تليه الإدارة والكتبة، ثم الحرفيون والتجار، ثم الفلاحون والعمال. كان المسؤولون والكتبة يعينون على إدارة الدولة؛ وتذكر الكتب المدرسية تسجيل المحاصيل والحصص وتخزين الحبوب ومتابعة المخازن. في سيناريو اللعبة الخيالي يحتاج مخزننا إلى تنظيم حساباته؛ افحصه ورتّب سجله ثم أبلغني. هذا المخزن ومشكلته وشخصياته خيالية، وليست حادثة تاريخية بعينها.' },
  'sun-dried-bricks': { characterId: 'craftsman', text: 'أنا حرفي ماهر، وفئتي جزء من مجتمع طبقي أوسع: الفرعون في القمة، ثم المسؤولون والكتبة، ثم الحرفيون والتجار، ثم الفلاحون والعمال. وتصف الكتب المدرسية أعمال الحرفيين والبنائين، ومنها طوب طيني يُخلط بالقش ويُجفف تحت الشمس، بينما استخدم الحجر في مبانٍ ومنشآت كثيرة. في مهمتنا المتخيّلة أعدّ الطوب وضعه لبناء جدار. هذا المشروع وشخصياته حدث قصصي لا واقعة أثرية.' },
  'textile-production': { characterId: 'industrial-worker', text: 'أنا عامل في ورشة نسيج، وفئة العمال جزء من مجتمع أوسع: الفرعون في القمة، ثم الإدارة والكتبة، ثم الحرفيون والتجار، ثم الفلاحون والعمال. وتذكر الكتب المدرسية صناعة النسيج والعمل بالكتان، من إعداد الألياف إلى الغزل والنسج. في حكايتنا الخيالية أقم النول وانسج قطعة قماش ثم أتمّها. لا تمثل الورشة أو المهمة أو شخصياتها واقعة تاريخية موثقة.' },
}

const ACTIVITY_LABELS: Record<KingdomActivityId, string> = {
  'brief-pharaoh': 'استمع إلى شرح الفرعون عن طبقات المجتمع', 'inspect-governor-office': 'افحص مكتب الحاكم في مبنى الإدارة', 'recover-governor-record': 'استعد سجل الحاكم من المكتب', 'report-pharaoh': 'قدّم تقريرك إلى الفرعون',
  'brief-vizier': 'استمع إلى شرح الوزير عن المجتمع والإدارة', 'inspect-grain-store': 'افحص مخزن الحبوب وحساباته', 'organize-grain-store': 'رتّب سجل الحبوب في المخزن', 'report-vizier': 'سلّم سجل المخزن إلى الوزير',
  'brief-craftsman': 'استمع إلى شرح الحرفي عن طبقات المجتمع والبناء', 'prepare-bricks': 'حضّر الطين والقش للطوب', 'lay-bricks': 'ضع الطوب المجفف في الجدار',
  'brief-industrial-worker': 'استمع إلى شرح عامل النسيج عن المجتمع والعمل', 'set-up-loom': 'أقم النول في ورشة النسيج', 'weave-cloth': 'انسج القماش على النول', 'finish-cloth': 'أتمّ القماش وسلّمه للعامل',
}
const SITE: Record<KingdomActivityId, [number, number]> = {
  'brief-pharaoh': [0, -28], 'inspect-governor-office': [-12, -15], 'recover-governor-record': [-12, -15], 'report-pharaoh': [0, -28],
  'brief-vizier': [14, -15], 'inspect-grain-store': [17, -7], 'organize-grain-store': [17, -7], 'report-vizier': [14, -15],
  'brief-craftsman': [-18, 5], 'prepare-bricks': [-20, 11], 'lay-bricks': [-20, 11],
  'brief-industrial-worker': [18, 6], 'set-up-loom': [20, 12], 'weave-cloth': [20, 12], 'finish-cloth': [20, 12],
}
const COMPLETION_EVIDENCE: Partial<Record<KingdomActivityId, KingdomEvidenceId>> = { 'report-pharaoh': 'kingdom-governor-report', 'report-vizier': 'kingdom-grain-ledger', 'lay-bricks': 'kingdom-sun-dried-bricks', 'finish-cloth': 'kingdom-woven-cloth' }
const FICTION = 'قرينة قصصية خيالية داخل اللعبة، وليست أثرًا تاريخيًا أو وثيقة أصلية.'
export const KINGDOM_NPCS = [
  { characterId: 'pharaoh', name: 'الفرعون', position: [0, -27] as [number, number], robe: '#d0a544', accessory: 'crown' },
  { characterId: 'vizier', name: 'الوزير', position: [14, -14] as [number, number], robe: '#526b55', accessory: 'staff' },
  { characterId: 'craftsman', name: 'الحرفي الماهر', position: [-18, 5] as [number, number], robe: '#9d5839', accessory: 'tool' },
  { characterId: 'industrial-worker', name: 'عامل النسيج', position: [18, 6] as [number, number], robe: '#52768a', accessory: 'shuttle' },
] as const
function evidence(id: KingdomEvidenceId, title: string, location: string, description: string): WorldEvidenceRecord {
  return { id, title, location, description, clue: description, fictionalNote: FICTION, position: new THREE.Vector3(0, 0.8, 0), discovery: { explanation: `${description} ${FICTION}`, terms: [{ term: title, definition: 'عنصر سردي تمثيلي من مهمات مملكة اللعبة.' }], significance: 'يسجل تقدم المهمة دون الادعاء بأنه دليل أثري.', reference: 'مادة سردية أصلية داخل اللعبة؛ الحقائق العامة موضحة في موجز الشخصية.', fictionalNote: FICTION }, archive: { intro: `${title} من فصل المملكة.`, sections: [{ heading: 'ما أنجزه اللاعب', body: description }, { heading: 'حدود الدليل', body: FICTION }], terms: [{ term: title, definition: 'عنصر سردي خيالي.' }], significance: 'قرينة تقدم لعب فقط.', reference: 'مادة سردية أصلية داخل اللعبة، وليست مرجعًا تاريخيًا.', textbookFacts: 'الموجز يميز المعلومات العامة المدرسية عن الحدث المتخيل.', textbookLimitation: 'هذا العنصر نفسه ليس وثيقة تاريخية.', fictionalElements: FICTION } }
}
export const KINGDOM_EVIDENCE: WorldEvidenceRecord[] = [
  evidence('kingdom-governor-report', 'تقرير الحاكم', 'مكتب الإدارة', 'تقرير قصصي يسجل نتيجة فحص المكتب واستعادة سجل متخيّل.'),
  evidence('kingdom-grain-ledger', 'دفتر مخزن الحبوب', 'مخزن الحبوب', 'دفتر قصصي يثبت أن اللاعب نظم حسابات المخزن داخل المهمة.'),
  evidence('kingdom-sun-dried-bricks', 'طوب مجفف بالشمس', 'ساحة البناء', 'عينة قصصية تمثل الطوب الطيني الممزوج بالقش والمجفف للشمس.'),
  evidence('kingdom-woven-cloth', 'قطعة كتان منسوجة', 'ورشة النسيج', 'قطعة قماش قصصية تمثل خطوات إعداد النول والنسج والإتمام.'),
]
export type KingdomWorldOptions = { initialActivities?: KingdomActivityId[]; initialCollected?: string[]; onProgress?: (snapshot: KingdomProgress) => void }

export class KingdomWorld implements PlayableWorld {
  readonly id = 'kingdom' as const
  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  readonly ready: Promise<void>
  private readonly controller: ExplorerController
  private readonly renderer: Renderer
  private readonly input: Input
  private readonly activities = new Set<KingdomActivityId>()
  private readonly collected = new Set<KingdomEvidenceId>()
  private readonly colliders: BoxCollider[] = []
  private readonly owned: THREE.Object3D[] = []
  private readonly sites = new Map<KingdomActivityId, THREE.Mesh>()
  private readonly onProgress?: KingdomWorldOptions['onProgress']
  private inputLocked = false
  private disposed = false

  constructor(renderer: Renderer, controller: ExplorerController, input: Input, options: KingdomWorldOptions = {}) {
    this.renderer = renderer; this.controller = controller; this.input = input; this.camera = controller.camera; this.onProgress = options.onProgress
    for (const id of KINGDOM_ACTIVITY_IDS) { if (!options.initialActivities?.includes(id)) break; this.activities.add(id) }
    for (const id of KINGDOM_EVIDENCE_IDS) if (options.initialCollected?.includes(id)) this.collected.add(id)
    this.scene.background = new THREE.Color('#e6bd7c'); this.scene.fog = new THREE.Fog('#e6bd7c', 55, 145)
    this.scene.add(new THREE.HemisphereLight('#fff1cf', '#705036', 1.7))
    const sun = new THREE.DirectionalLight('#ffe2ab', 2.4); sun.position.set(-26, 38, 15); sun.castShadow = true; sun.shadow.mapSize.set(renderer.shadowMapSize, renderer.shadowMapSize); this.scene.add(sun, sun.target)
    const sand = this.mat('#c9a16a'), mud = this.mat('#a96e42'), paleMud = this.mat('#d2a26c'), stone = this.mat('#b8a27d'), dark = this.mat('#493324'), gold = this.mat('#d0a544'), linen = this.mat('#eee0bd')
    this.addMesh(new THREE.Mesh(new THREE.PlaneGeometry(110, 100), sand), 0, -.15, 0, true); this.scene.children.at(-1)!.rotation.x = -Math.PI / 2
    // Broad connected processional street and side lanes remain walkable between districts.
    this.addMesh(new THREE.Mesh(new THREE.BoxGeometry(9, .04, 67), paleMud), 0, -.12, 1)
    this.addMesh(new THREE.Mesh(new THREE.BoxGeometry(66, .04, 8), paleMud), 0, -.1, 1)
    // Ordinary homes (south/west), middle-class homes (centre), wealthy residences (north), palace (north end).
    const home = (x: number, z: number, w: number, d: number, h: number, material: THREE.Material, floors = 1) => {
      const g = new THREE.Group(); const thickness = .35, doorWidth = 1.55
      const wall = (width: number, depth: number, px: number, pz: number) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, h, depth), material); mesh.position.set(px, h / 2, pz); g.add(mesh); this.colliders.push({ x: x + px, z: z + pz, hx: width / 2, hz: depth / 2, cos: 1, sin: 0, maxY: h }) }
      wall(w, thickness, 0, -d / 2); wall(thickness, d, -w / 2, 0); wall(thickness, d, w / 2, 0)
      // Split the +Z frontage around a traversable, person-sized doorway.
      const sideWidth = (w - doorWidth) / 2
      wall(sideWidth, thickness, -(doorWidth + sideWidth) / 2, d / 2)
      wall(sideWidth, thickness, (doorWidth + sideWidth) / 2, d / 2)
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w + .35, .35, d + .35), mud); roof.position.y = h + .16; g.add(roof)
      // Dark jambs and lintel make the opening legible without blocking entry.
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(.12, 1.9, .16), dark); jamb.position.set(-doorWidth/2, .95, d/2); g.add(jamb)
      const otherJamb = jamb.clone(); otherJamb.position.x = doorWidth/2; g.add(otherJamb)
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(doorWidth, .18, .16), dark); lintel.position.set(0, 1.86, d/2); g.add(lintel)
      if (floors > 1) { const upper = new THREE.Mesh(new THREE.BoxGeometry(w - .7, .14, .1), stone); upper.position.set(0, h * .65, d / 2 + .07); g.add(upper); const windows = new THREE.Mesh(new THREE.BoxGeometry(.45, .55, .1), dark); windows.position.set(-w * .25, h * .82, d / 2 + .08); g.add(windows); const w2 = windows.clone(); w2.position.x *= -1; g.add(w2) }
      g.position.set(x, 0, z); this.addObject(g)
    }
    for (const [x,z] of [[-31,23],[-23,27],[-32,14],[-25,9],[-32,-1],[-25,-6]] as const) home(x,z,5,5,2.6,mud)
    for (const [x,z] of [[-16,20],[-8,23],[8,22],[16,19],[-15,9],[11,8]] as const) home(x,z,7,6,4,paleMud,2)
    for (const [x,z] of [[-18,-9],[-8,-14],[8,-15],[20,-6]] as const) home(x,z,9,8,5,stone,2)
    // Palace compound, with a gate gap between pylons and colonnaded stone frontage.
    for (const x of [-8,8]) { this.addMesh(new THREE.Mesh(new THREE.BoxGeometry(4,9,4), gold),x,4.5,-31); this.addMesh(new THREE.Mesh(new THREE.BoxGeometry(4.2,.6,4.2),stone),x,9.2,-31) }
    this.addMesh(new THREE.Mesh(new THREE.BoxGeometry(11,1,1),gold),0,8.5,-31)
    for (const x of [-5,-2.5,2.5,5]) this.addMesh(new THREE.Mesh(new THREE.CylinderGeometry(.42,.52,6,8),stone),x,3,-24)
    this.addMesh(new THREE.Mesh(new THREE.BoxGeometry(17,5,11),stone),0,2.5,-20)
    // Mission buildings at their own locations; openings face the connected streets.
    home(-12,-15,8,7,4,paleMud,2) // office
    home(17,-7,8,7,4,mud,2) // granary
    home(-20,11,8,7,3.4,mud) // brick yard shelter
    home(20,12,9,8,4,paleMud,2) // textile workshop
    // Static, lightweight representatives stand beside their briefing interaction points.
    for (const npc of KINGDOM_NPCS) {
      const group = new THREE.Group(); group.name = `kingdom-npc-${npc.characterId}`
      group.userData = { characterId: npc.characterId, name: npc.name }
      const robe = this.mat(npc.robe), skin = this.mat('#986747'), trim = this.mat('#d0a544'), darkCloth = this.mat('#493324')
      const body = new THREE.Mesh(new THREE.CylinderGeometry(.32,.43,1.25,7),robe); body.position.y=.68; group.add(body)
      const head = new THREE.Mesh(new THREE.SphereGeometry(.25,8,6),skin); head.position.y=1.48; group.add(head)
      const band = new THREE.Mesh(new THREE.BoxGeometry(.5,.12,.42),npc.characterId==='pharaoh'?trim:darkCloth); band.position.y=1.68; group.add(band)
      if (npc.accessory === 'staff') { const prop=new THREE.Mesh(new THREE.CylinderGeometry(.035,.045,1.6,5),trim); prop.position.set(.48,.8,0); group.add(prop) }
      if (npc.accessory === 'crown') { const prop=new THREE.Mesh(new THREE.ConeGeometry(.25,.35,5),trim); prop.position.y=1.88; group.add(prop) }
      if (npc.accessory === 'tool' || npc.accessory === 'shuttle') { const prop=new THREE.Mesh(new THREE.BoxGeometry(.5,.14,.18),npc.accessory==='tool'?darkCloth:trim); prop.position.set(.4,.95,0); group.add(prop) }
      group.position.set(npc.position[0],0,npc.position[1]); this.addObject(group)
    }
    // Activity pads are subtle ground markers, never obstructing passage.
    for (const id of KINGDOM_ACTIVITY_IDS) { const [x,z]=SITE[id]; const marker=new THREE.Mesh(new THREE.CylinderGeometry(.55,.7,.08,12),gold); marker.position.set(x,.06,z); marker.visible=false; this.addMesh(marker); this.sites.set(id,marker) }
    // Palace and district decoration: storage jars, brick stacks, loom frame, and narrow paths.
    for (let i=0;i<6;i++) { const jar=new THREE.Mesh(new THREE.CylinderGeometry(.25,.38,.8,8),linen); jar.position.set(15+(i%3)*1.05,.4,-8+Math.floor(i/3)*1.1); this.addObject(jar) }
    for (let i=0;i<4;i++) { const brick=new THREE.Mesh(new THREE.BoxGeometry(.9,.35,.55),mud); brick.position.set(-22+(i%2)*.65,.18,9+Math.floor(i/2)*.5); this.addObject(brick) }
    this.addMesh(new THREE.Mesh(new THREE.BoxGeometry(2.5,2.6,.15),dark),20,1.3,13); this.addMesh(new THREE.Mesh(new THREE.BoxGeometry(.12,2.9,.12),gold),18.8,1.45,13); this.addMesh(new THREE.Mesh(new THREE.BoxGeometry(.12,2.9,.12),gold),21.2,1.45,13)
    const returnGate = new THREE.Group(); returnGate.name = 'بوابة العودة إلى الأرشيف'
    for (const x of [-2.2, 2.2]) { const post = new THREE.Mesh(new THREE.BoxGeometry(.55, 5.2, .65), stone); post.position.set(x, 2.6, 37); returnGate.add(post); const cap = new THREE.Mesh(new THREE.BoxGeometry(.82, .38, .88), gold); cap.position.set(x, 5.2, 37); returnGate.add(cap) }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(4.9, .52, .75), stone); lintel.position.set(0, 5.15, 37); returnGate.add(lintel)
    const returnSurface = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 4.4), new THREE.MeshBasicMaterial({ color: '#69c7bd', transparent: true, opacity: .22, side: THREE.DoubleSide })); returnSurface.position.set(0, 2.55, 37); returnGate.add(returnSurface)
    this.addObject(returnGate)
    this.ready = Promise.resolve().then(() => { this.controller.setPose(KINGDOM_SPAWN.position, KINGDOM_SPAWN.yaw); this.renderer.invalidateShadows?.() })
  }
  private mat(color: string): THREE.MeshStandardMaterial { return new THREE.MeshStandardMaterial({ color, roughness: .94 }) }
  private addObject(object: THREE.Object3D): void { this.scene.add(object); this.owned.push(object) }
  private addMesh(mesh: THREE.Mesh, x=0, y=0, z=0, floor=false): void { mesh.position.set(x,y,z); if (floor) mesh.rotation.x=-Math.PI/2; mesh.castShadow=!floor; mesh.receiveShadow=true; this.addObject(mesh) }
  getSpawn(): { position: THREE.Vector3; yaw: number } { return { position: KINGDOM_SPAWN.position.clone(), yaw: KINGDOM_SPAWN.yaw } }
  getCollisionContext(): WorldCollisionContext { return { colliders: this.colliders, bounds: KINGDOM_BOUNDS, cameraBounds: KINGDOM_CAMERA_BOUNDS } }
  attachPlayer(): void { this.controller.attachTo(this.scene) }
  detachPlayer(): void { this.controller.detach() }
  setInputLocked(locked: boolean): void { this.inputLocked = locked; this.controller.setInputLocked(locked) }
  refreshQualitySettings(): void { this.renderer.invalidateShadows?.() }
  step(dt: number): void { if (this.disposed) return; this.controller.step(dt, this.getCollisionContext()); for (const [id, marker] of this.sites) marker.visible = this.isAvailable(id) && this.near(id); }
  render(): void { this.renderer.render(this.scene, this.camera) }
  isActivityComplete(id: KingdomActivityId): boolean { return this.activities.has(id) }
  getEvidence(id: string): WorldEvidenceRecord | undefined { return KINGDOM_EVIDENCE.find(record => record.id === id) }
  isEvidenceCollected(id: string): boolean { return this.collected.has(id as KingdomEvidenceId) }
	collectEvidence(id: string): boolean { if (!KINGDOM_EVIDENCE_IDS.includes(id as KingdomEvidenceId) || !this.activities.has(KINGDOM_MISSION_COMPLETE_ACTIVITY[this.missionForEvidence(id as KingdomEvidenceId)!]) || this.collected.has(id as KingdomEvidenceId)) return false; this.collected.add(id as KingdomEvidenceId); this.emit(); return true }
  private missionForEvidence(id: KingdomEvidenceId): KingdomMissionId | undefined { return ({ 'kingdom-governor-report':'neglectful-governor', 'kingdom-grain-ledger':'organizing-grain-stores', 'kingdom-sun-dried-bricks':'sun-dried-bricks', 'kingdom-woven-cloth':'textile-production' } as const)[id] }
  completeActivity(id: KingdomActivityId): boolean {
    if (!KINGDOM_ACTIVITY_IDS.includes(id) || this.activities.has(id) || !this.isAvailable(id)) return false
    this.activities.add(id)
    const evidenceId = COMPLETION_EVIDENCE[id]; if (evidenceId) this.collected.add(evidenceId)
    this.emit(); return true
  }
  private isAvailable(id: KingdomActivityId): boolean { const index=KINGDOM_ACTIVITY_IDS.indexOf(id); return index === this.activities.size && KINGDOM_ACTIVITY_IDS.slice(0,index).every(previous=>this.activities.has(previous)) }
  private near(id: KingdomActivityId): boolean { const [x,z]=SITE[id], p=this.controller.player.position; return Math.hypot(p.x-x,p.z-z)<5 }
  private next(): KingdomActivityId | undefined { return KINGDOM_ACTIVITY_IDS.find(id=>!this.activities.has(id)) }
  private isBriefing(id: KingdomActivityId): boolean { return id.startsWith('brief-') }
  getHudState(): WorldHudState {
    const next=this.next(), near=next && this.near(next); const missionCount=['report-pharaoh','report-vizier','lay-bricks','finish-cloth'].filter(id=>this.activities.has(id as KingdomActivityId)).length
    const npcBriefing=next && this.isBriefing(next)
    return { world:'kingdom', identity:'المملكة / KINGDOM', objective:next?ACTIVITY_LABELS[next]:'اكتملت مهام المملكة؛ عد إلى بوابة الأرشيف.', nearbyInspectable:near?{id:next!,title:ACTIVITY_LABELS[next!],actionLabel:npcBriefing?'تحدث':'تفاعل'}:undefined, nearbyGateway:Math.hypot(this.controller.player.position.x,this.controller.player.position.z-36)<4?'العودة إلى الأرشيف':undefined, kingdomPortalOpen:missionCount===4, missionComplete:missionCount===4, progress:missionCount,total:4,collected:[...this.collected],archiveControls:false }
  }
  consumeInteraction(): WorldInteraction | undefined {
    if (this.inputLocked) return undefined
    if (!this.input.consume('interact') && !this.input.consume('dash')) return undefined
    const next=this.next(); if (next && this.near(next)) return this.isBriefing(next)?{type:'kingdom-briefing',missionId:({ 'brief-pharaoh':'neglectful-governor', 'brief-vizier':'organizing-grain-stores', 'brief-craftsman':'sun-dried-bricks', 'brief-industrial-worker':'textile-production' } as const)[next as 'brief-pharaoh'|'brief-vizier'|'brief-craftsman'|'brief-industrial-worker'] }:{type:'kingdom-activity',activityId:next}
    if (Math.hypot(this.controller.player.position.x,this.controller.player.position.z-36)<4 && this.activities.has('finish-cloth')) return {type:'return-to-archive'}
    return undefined
  }
  private emit(): void { this.onProgress?.({activities:KINGDOM_ACTIVITY_IDS.filter(id=>this.activities.has(id)),collected:KINGDOM_EVIDENCE_IDS.filter(id=>this.collected.has(id))}) }
  dispose(): void { if(this.disposed)return; this.disposed=true; if(this.controller.player.parent===this.scene)this.controller.detach(); const geometries=new Set<THREE.BufferGeometry>(), materials=new Set<THREE.Material>(); for(const root of this.owned)root.traverse(obj=>{const mesh=obj as THREE.Mesh;if(mesh.geometry)geometries.add(mesh.geometry);const list=mesh.material?(Array.isArray(mesh.material)?mesh.material:[mesh.material]):[];list.forEach(m=>materials.add(m))}); for(const root of this.owned)root.parent?.remove(root); this.scene.clear(); this.owned.length=0;this.colliders.length=0;geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose()) }
}
