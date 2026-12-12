import * as THREE from 'three'
import type { Input } from '../../engine/input'
import type { Renderer } from '../../engine/renderer'
import type { BoxCollider } from '../archive/types'
import { ExplorerController } from './explorer-controller'
import { LAND_EVIDENCE_ID, LAND_EVIDENCE_IDS, LAND_PAPYRUS_ID } from './land-progress'
import type { PlayableWorld, WorldCollisionContext, WorldEvidenceRecord, WorldHudState, WorldInteraction } from './types'

export const LAND_BOUNDS = { minX: -32, maxX: 32, minZ: -32, maxZ: 30 } as const
export const LAND_CAMERA_BOUNDS = { minX: -35, maxX: 35, minZ: -35, maxZ: 33, minY: 0.65, maxY: 18 } as const
export const LAND_SPAWN = { x: 0, y: 0, z: 14, yaw: Math.PI } as const

export { LAND_EVIDENCE_ID, LAND_PAPYRUS_ID }
export const LAND_EVIDENCE: WorldEvidenceRecord = {
  id: LAND_EVIDENCE_ID,
  title: 'شظية ختم الأرض',
  location: 'المسلة الشرقية',
  description: 'تستقر شظية من اللازورد فوق قاعدة المسلة، وتحمل خطًا متخيّلًا يطابق كسر الختم في السجل الناقص.',
  clue: 'يبدو أن الأرض ليست وجهة عابرة؛ فقد تُركت علامة متعمدة عند أول معبر.',
  fictionalNote: 'قرينة تحقيق متخيّلة — تنتمي إلى عالم اللعبة وحده وليست أثرًا تاريخيًا حقيقيًا.',
  discovery: {
    explanation: 'تعثر على شظية لازورد عند المسلة الشرقية، تحمل خطًا صُمّم ليتطابق مع كسر الختم في سجل اللعبة. هذه القطعة والعلامة والارتباط بينهما عناصر سردية متخيّلة بالكامل، وليست أثرًا مكتشفًا أو شاهدًا على حدث تاريخي حقيقي.',
    terms: [
      { term: 'شظية ختم الأرض', definition: 'قطعة سردية متخيّلة صُنعت لتكون قرينة داخل عالم اللعبة.' },
      { term: 'قرينة اللعبة', definition: 'عنصر يساعد على متابعة اللغز الخيالي، ولا يثبت واقعة تاريخية.' },
    ],
    significance: 'تساعد الشظية اللاعب على فهم أن فصل الأرض جزء من لغز اللعبة، مع التمييز بين القرائن الخيالية والآثار التاريخية الحقيقية.',
    reference: 'مادة سردية أصلية داخل اللعبة؛ لا تستند هذه القطعة إلى مرجع أثري أو مدرسي بوصفها أثرًا حقيقيًا.',
    fictionalNote: 'شظية اللازورد والختم والعلامة المقروءة عليها عناصر خيالية صُممت للعبة، ولا تمثل قطعة أثرية أو نقشًا تاريخيًا.',
  },
  archive: {
    intro: 'تسجل هذه البطاقة قرينة قصصية من عالم اللعبة. لا تُقدَّم الشظية بوصفها مصدرًا تاريخيًا، ولا تُنسب إليها معلومات عن مصر القديمة أو عن قطعة أثرية حقيقية.',
    sections: [
      {
        heading: 'وصف القرينة داخل اللعبة',
        body: 'تظهر شظية لازورد فوق قاعدة المسلة الشرقية، وتحمل خطًا متخيّلًا يطابق كسرًا في السجل الناقص. وظيفتها السردية هي الإشارة إلى فصل الأرض وفتح مسار الاستكشاف فيه.',
      },
      {
        heading: 'حدود الدليل والتمييز التاريخي',
        body: 'المسلة في هذا الموضع والشظية والختم والعلامة عناصر خيالية. لا تثبت وجود أثر تاريخي، ولا يجوز استخدامها مصدرًا لمعلومة تاريخية خارج سياق اللعبة.',
      },
    ],
    terms: [
      { term: 'شظية ختم الأرض', definition: 'قرينة سردية متخيّلة مرتبطة بفصل الأرض في اللعبة.' },
      { term: 'المسلة الشرقية', definition: 'معلم خيالي في بيئة اللعبة وموضع ظهور القرينة.' },
    ],
    significance: 'تخدم القطعة تقدم اللغز داخل اللعبة، وتوضح أهمية فصل القرائن التعليمية أو التاريخية الحقيقية عن العناصر المصممة للخيال.',
    reference: 'لا يوجد مرجع أثري أو مدرسي لهذه القطعة؛ فهي عنصر خيالي صُمم للعبة.',
    textbookFacts: 'لا تُنسب إلى هذه القطعة أي حقائق من كتاب مدرسي؛ جميع أوصافها تقتصر على عالم اللعبة.',
    textbookLimitation: 'هذه ليست قطعة أثرية حقيقية ولا شاهدًا تاريخيًا، ولا ينبغي الاستشهاد بها خارج سياق اللعبة.',
    fictionalElements: 'الشظية والختم والخط المنقوش والمسلة الشرقية وصلتها بالسجل الناقص وفصل الأرض كلها عناصر سردية متخيّلة.',
  },
  position: new THREE.Vector3(6.5, 0.95, -2),
}

export const LAND_PAPYRUS: WorldEvidenceRecord = {
  id: LAND_PAPYRUS_ID,
  title: 'بردية الزراعة المفقودة',
  location: 'ممر الأراضي المزروعة',
  description: 'تظهر بردية ملفوفة بين أدوات القياس، وتحمل عنوانًا يذكر المحاصيل قبل أن ينقطع السطر الأخير.',
  clue: 'هذه هي البردية المفقودة التي تفتح فصل الاقتصاد تلقائيًا.',
  fictionalNote: 'قرينة تحقيق متخيّلة — تنتمي إلى عالم اللعبة وحده وليست بردية تاريخية حقيقية.',
  discovery: { explanation: 'تعثر على بردية سردية عند ممر الأراضي. لا تقدم نفسها كوثيقة أثرية حقيقية، لكنها تحمل أثرًا يقود إلى سجل الاقتصاد.', terms: [{ term: 'البردية المفقودة', definition: 'عنصر قصصي يفتح بوابة الاقتصاد.' }], significance: 'تربط البردية فصل الأرض بفصل الاقتصاد وتفعّل البوابة التالية.', reference: 'مادة سردية أصلية داخل اللعبة.', fictionalNote: 'البردية ومحتواها عناصر خيالية صممت للعبة.' },
  archive: { intro: 'تسجل البطاقة انتقال التحقيق من الأرض إلى الاقتصاد.', sections: [{ heading: 'القرينة', body: 'بردية قصصية تذكر المحاصيل قبل انقطاع السطر الأخير.' }], terms: [{ term: 'سجل المحاصيل', definition: 'مفهوم قصصي يمهد لمهمة سجل الزراعة المفقود.' }], significance: 'تفتح البردية مسار الاقتصاد بعد اكتمال بحث الأرض.', reference: 'مادة سردية أصلية داخل اللعبة.', textbookFacts: 'لا تنسب اللعبة إلى هذه البردية أي معلومة تاريخية حقيقية.', textbookLimitation: 'البردية عنصر خيالي.', fictionalElements: 'البردية والممر والسطر الناقص كلها عناصر خيالية.' },
  position: new THREE.Vector3(20, 0.95, 4),
}

export const LAND_EVIDENCE_RECORDS = [LAND_EVIDENCE, LAND_PAPYRUS]

export type LandWorldOptions = {
  initialCollected?: string[]
  onProgress?: (collected: string[]) => void
}

export function advanceReturnGatewayRotation(current: number, dt: number): number {
  return THREE.MathUtils.lerp(current, 1.35, 1 - Math.exp(-8 * dt))
}

export function createLandColliders(): BoxCollider[] {
  const colliders: BoxCollider[] = []
  const add = (x: number, z: number, hx: number, hz: number, rotationY = 0): void => {
    colliders.push({ x, z, hx, hz, cos: Math.cos(rotationY), sin: Math.sin(rotationY), active: true })
  }
  for (const z of [-16, -7, 2, 11]) add(-10.1, z, 0.7, 2.6)
  add(8, -2, 0.75, 0.45)
  for (const [x, z] of [[-21, -3], [-18, -3], [-15, -3], [-21, 0], [-15, 0]] as const) add(x, z, 1.25, 0.65)
  add(0, 9, 3.9, 0.65)
  return colliders
}

export class LandWorld implements PlayableWorld {
  readonly id = 'land' as const
  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  readonly ready: Promise<void>
  private readonly renderer: Renderer
  private readonly input: Input
  private readonly controller: ExplorerController
  private readonly colliders: BoxCollider[] = []
  private readonly owned: THREE.Object3D[] = []
  private readonly leftDoorPivot: THREE.Group
  private readonly rightDoorPivot: THREE.Group
  private readonly returnGlow: THREE.MeshStandardMaterial
  private readonly returnGatewayCollider: BoxCollider
  private readonly evidenceMarkers = new Map<string, THREE.Group>()
  private readonly collected = new Set<string>()
  private readonly onProgress?: (collected: string[]) => void
  private elapsed = 0
  private returnDoorAngle = 0
  private returnOpen = false
  private disposed = false
  private inputLocked = false
  private returnGatewayCompletion?: () => void

  constructor(renderer: Renderer, controller: ExplorerController, input: Input, options: LandWorldOptions = {}) {
    this.renderer = renderer
    this.controller = controller
    this.input = input
    this.onProgress = options.onProgress
    for (const id of options.initialCollected ?? []) {
      if (LAND_EVIDENCE_IDS.includes(id as typeof LAND_EVIDENCE_IDS[number])) this.collected.add(id)
    }
    this.camera = controller.camera
    this.scene.background = new THREE.Color('#d79c63')
    this.scene.fog = new THREE.Fog('#d79c63', 28, 120)
    this.scene.add(new THREE.HemisphereLight('#ffe8be', '#6a3d26', 1.7))

    const sun = new THREE.DirectionalLight('#fff0c2', 3.2)
    sun.position.set(-28, 42, 18)
    sun.castShadow = true
    sun.shadow.mapSize.set(renderer.shadowMapSize, renderer.shadowMapSize)
    sun.shadow.camera.left = -42
    sun.shadow.camera.right = 42
    sun.shadow.camera.top = 40
    sun.shadow.camera.bottom = -38
    sun.shadow.camera.far = 140
    this.scene.add(sun, sun.target)

    this.buildTerrain()
    this.buildRidges()
    this.buildRiverbed()
    this.buildEntryTerrace()
    this.buildLandmarks()
    for (const record of LAND_EVIDENCE_RECORDS) this.evidenceMarkers.set(record.id, this.buildEvidenceMarker(record))
    const returnGateway = this.buildReturnGateway()
    this.leftDoorPivot = returnGateway.leftDoorPivot
    this.rightDoorPivot = returnGateway.rightDoorPivot
    this.returnGlow = returnGateway.glow
    this.colliders.push(...createLandColliders())
    this.returnGatewayCollider = this.colliders.find(collider => collider.x === 0 && collider.z === 9)!
    this.ready = Promise.resolve().then(() => {
      this.controller.setPose(new THREE.Vector3(LAND_SPAWN.x, LAND_SPAWN.y, LAND_SPAWN.z), LAND_SPAWN.yaw)
      this.controller.setCameraMode(this.controller.cameraMode)
      this.renderer.invalidateShadows?.()
    })
  }

  setInputLocked(locked: boolean): void {
    this.inputLocked = locked
    this.controller.setInputLocked(locked)
  }

  getCollisionContext(): WorldCollisionContext {
    return { colliders: this.colliders, bounds: LAND_BOUNDS, cameraBounds: LAND_CAMERA_BOUNDS }
  }

  waitForReturnGatewayOpen(): Promise<void> {
    if (this.returnGatewayCollider.active === false) return Promise.resolve()
    return new Promise(resolve => { this.returnGatewayCompletion = resolve })
  }

  getSpawn(): { position: THREE.Vector3; yaw: number } {
    return { position: new THREE.Vector3(LAND_SPAWN.x, LAND_SPAWN.y, LAND_SPAWN.z), yaw: LAND_SPAWN.yaw }
  }

  attachPlayer(): void { this.controller.attachTo(this.scene) }
  detachPlayer(): void { this.controller.detach() }

  step(dt: number): void {
    if (this.disposed) return
    this.elapsed += dt
    this.controller.step(dt, this.getCollisionContext())
    if (!this.returnOpen) {
      this.returnGlow.emissiveIntensity = 1.2 + Math.sin(this.elapsed * 3) * 0.15
    }
    for (const [id, marker] of this.evidenceMarkers) { marker.rotation.y = this.elapsed * 0.55; marker.visible = !this.collected.has(id) }
    if (this.returnOpen && this.returnGatewayCollider.active !== false) {
      const opening = advanceReturnGatewayRotation(this.returnDoorAngle, dt)
      this.returnDoorAngle = opening
      this.leftDoorPivot.rotation.y = -opening
      this.rightDoorPivot.rotation.y = opening
      if (Math.abs(opening - 1.35) <= 0.01) {
        this.returnDoorAngle = 1.35
        this.leftDoorPivot.rotation.y = -1.35
        this.rightDoorPivot.rotation.y = 1.35
        this.returnGatewayCollider.active = false
        this.returnGatewayCompletion?.()
        this.returnGatewayCompletion = undefined
      }
    }
  }

  render(): void { this.renderer.render(this.scene, this.camera) }

  getHudState(): WorldHudState {
    const p = this.controller.player.position
    const collected = [...this.collected]
    return {
      world: 'land',
      identity: 'الأرض / THE LAND',
      objective: this.collected.has(LAND_PAPYRUS_ID)
        ? 'عُثر على البردية المفقودة. بوابة الاقتصاد مفتوحة في الأرشيف.'
        : this.collected.has(LAND_EVIDENCE_ID)
          ? 'اعثر على بردية الزراعة المفقودة لفتح بوابة الاقتصاد.'
          : 'اعثر على شظية ختم الأرض عند المسلة الشرقية لتثبيت أول قرينة.',
      zone: p.z > 7 ? 'بوابة العودة إلى قاعة الأرشيف' : p.z < -8 ? 'حافة الوادي الجاف' : p.x < -8 ? 'خرائب الطين والحدود' : p.x > 8 ? 'ممر الأراضي المزروعة' : 'مصطبة الأرض الأولى',
      nearbyEvidence: this.getNearbyEvidence(),
      nearbyGateway: this.isNearReturn() ? 'العودة إلى الأرشيف' : undefined,
      progress: collected.length,
      total: LAND_EVIDENCE_RECORDS.length,
      collected,
      archiveControls: false,
    }
  }

  consumeInteraction(): WorldInteraction | undefined {
    if (this.inputLocked) return undefined
    if (!this.input.consume('interact') && !this.input.consume('dash')) return undefined
    const nearbyEvidence = this.getNearbyEvidence()
    if (nearbyEvidence) return { type: 'evidence', evidenceId: nearbyEvidence.id }
    if (!this.isNearReturn()) return undefined
    this.returnOpen = true
    return { type: 'return-to-archive' }
  }

  getEvidence(id: string): WorldEvidenceRecord | undefined {
    return LAND_EVIDENCE_RECORDS.find(record => record.id === id)
  }

  isEvidenceCollected(id: string): boolean {
    return this.collected.has(id)
  }

  collectEvidence(id: string): boolean {
    const record = this.getEvidence(id)
    if (!record || this.collected.has(id)) return false
    this.collected.add(id)
    this.onProgress?.([...this.collected])
    return true
  }

  refreshQualitySettings(): void {
    this.renderer.invalidateShadows?.()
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
  }

  private isNearReturn(): boolean {
    const p = this.controller.player.position
    return Math.hypot(p.x, p.z - 9) < 4.5
  }

  private getNearbyEvidence(): WorldEvidenceRecord | undefined {
    const p = this.controller.player.position
    return LAND_EVIDENCE_RECORDS.find(record => !this.collected.has(record.id) && Math.hypot(p.x - record.position.x, p.z - record.position.z) < 3.4)
  }

  private add(mesh: THREE.Object3D): void {
    const renderable = mesh as THREE.Mesh
    renderable.castShadow = true
    renderable.receiveShadow = true
    this.scene.add(mesh)
    this.owned.push(mesh)
  }

  private material(color: string, roughness = 0.9): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 })
  }

  private box(width: number, height: number, depth: number, position: THREE.Vector3, material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material)
    mesh.position.copy(position)
    return mesh
  }

  private buildTerrain(): void {
    const sand = this.material('#b9814f')
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(66, 64, 24, 24), sand)
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -0.03
    this.add(floor)

    const path = this.box(10, 0.18, 44, new THREE.Vector3(0, 0.04, -7), this.material('#d6a56b'))
    this.add(path)
  }

  private buildRidges(): void {
    const rock = this.material('#895438')
    for (const [x, z, scale] of [[-25, -13, 1.4], [25, -18, 1.7], [-21, 19, 1.2], [23, 18, 1.3]] as const) {
      const ridge = new THREE.Mesh(new THREE.ConeGeometry(8 * scale, 12 * scale, 7, 2), rock)
      ridge.position.set(x, 4 * scale, z)
      ridge.rotation.y = x * 0.03
      this.add(ridge)
    }
  }

  private buildRiverbed(): void {
    const bed = this.material('#70432c')
    const bank = this.material('#9b613c')
    const river = this.box(4.6, 0.12, 30, new THREE.Vector3(-13, 0.06, -3), bed)
    this.add(river)
    for (const z of [-16, -7, 2, 11]) {
      const bankMesh = this.box(1.4, 0.45, 5.2, new THREE.Vector3(-10.1, 0.22, z), bank)
      this.add(bankMesh)
    }
  }

  private buildEntryTerrace(): void {
    const stone = this.material('#d2a06b')
    const terrace = this.box(16, 0.8, 8, new THREE.Vector3(0, 0.4, 12), stone)
    this.add(terrace)
    const step = this.box(14, 0.35, 3, new THREE.Vector3(0, 0.98, 7.2), this.material('#a96f45'))
    this.add(step)
  }

  private buildLandmarks(): void {
    const stelaStone = this.material('#c9955e')
    const stela = this.box(1.2, 4.6, 0.45, new THREE.Vector3(8, 2.3, -2), stelaStone)
    this.add(stela)
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.25, 4), this.material('#d7ad72'))
    cap.position.set(8, 4.7, -2)
    cap.rotation.y = Math.PI / 4
    this.add(cap)

    const mud = this.material('#855337')
    for (const [x, z] of [[-21, -3], [-18, -3], [-15, -3], [-21, 0], [-15, 0]] as const) {
      this.add(this.box(2.4, 2.2, 1.1, new THREE.Vector3(x, 1.1, z), mud))
    }

    const temple = new THREE.Group()
    for (const x of [-4, 4]) temple.add(this.box(1.2, 7, 1.2, new THREE.Vector3(x, 3.5, -27), stelaStone))
    temple.add(this.box(10, 1.4, 1.8, new THREE.Vector3(0, 7, -27), stelaStone))
    this.add(temple)
  }

  private buildEvidenceMarker(record: WorldEvidenceRecord): THREE.Group {
    const root = new THREE.Group()
    root.name = `land-evidence-${record.id}`
    root.position.set(record.position.x, 0, record.position.z)
    root.add(this.box(1.6, 0.28, 1.1, new THREE.Vector3(0, 0.14, 0), this.material('#8e5a3d')))
    const markerMaterial = new THREE.MeshStandardMaterial({ color: '#4b78a6', emissive: '#183957', emissiveIntensity: 0.45, roughness: 0.35, metalness: 0.45 })
    const shard = new THREE.Mesh(record.id === LAND_PAPYRUS_ID ? new THREE.CylinderGeometry(0.34, 0.34, 0.85, 8) : new THREE.OctahedronGeometry(0.42, 0), markerMaterial)
    shard.position.set(0, 0.78, 0)
    shard.scale.set(0.75, 1.25, 0.75)
    root.add(shard)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.035, 8, 24), new THREE.MeshStandardMaterial({ color: '#e0ad59', emissive: '#8c541e', emissiveIntensity: 0.5, metalness: 0.75, roughness: 0.35 }))
    ring.position.set(0, 0.62, 0)
    ring.rotation.x = Math.PI / 2
    root.add(ring)
    this.add(root)
    return root
  }

  private buildReturnGateway(): { leftDoorPivot: THREE.Group; rightDoorPivot: THREE.Group; glow: THREE.MeshStandardMaterial } {
    const stone = this.material('#c89561')
    const dark = this.material('#3b251c')
    const glow = new THREE.MeshStandardMaterial({ color: '#e3ad55', emissive: '#d78b2f', emissiveIntensity: 1.2, roughness: 0.4, metalness: 0.4 })
    const root = new THREE.Group()
    root.position.set(0, 0, 9)
    root.add(this.box(2.2, 6.4, 1.2, new THREE.Vector3(-3, 3.2, 0), stone))
    root.add(this.box(2.2, 6.4, 1.2, new THREE.Vector3(3, 3.2, 0), stone))
    root.add(this.box(8, 1.2, 1.2, new THREE.Vector3(0, 6.2, 0), stone))
    const door = new THREE.Group()
    const leftDoorPivot = new THREE.Group()
    leftDoorPivot.name = 'LAND return left hinge'
    leftDoorPivot.position.set(-3.05, 0, -0.58)
    const leftDoorLeaf = this.box(3.0, 5.2, 0.24, new THREE.Vector3(1.5, 2.6, 0), dark)
    leftDoorLeaf.name = 'LAND return left leaf'
    leftDoorPivot.add(leftDoorLeaf)
    const rightDoorPivot = new THREE.Group()
    rightDoorPivot.name = 'LAND return right hinge'
    rightDoorPivot.position.set(3.05, 0, -0.58)
    const rightDoorLeaf = this.box(3.0, 5.2, 0.24, new THREE.Vector3(-1.5, 2.6, 0), dark)
    rightDoorLeaf.name = 'LAND return right leaf'
    rightDoorPivot.add(rightDoorLeaf)
    door.add(leftDoorPivot, rightDoorPivot)
    door.add(this.box(0.15, 1.5, 0.12, new THREE.Vector3(0, 3.3, -0.76), glow))
    root.add(door)
    this.add(root)
    return { leftDoorPivot, rightDoorPivot, glow }
  }
}
