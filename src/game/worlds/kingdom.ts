import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { Input } from '../../engine/input'
import type { Renderer } from '../../engine/renderer'
import type { BoxCollider } from '../archive/types'
import { ExplorerController } from './explorer-controller'
import {
  KINGDOM_BOUNDS,
  KINGDOM_CAMERA_BOUNDS,
  KINGDOM_NPC_COORDS,
  KINGDOM_SPAWN,
  KINGDOM_STATION_COORDS,
  KINGDOM_STREETS,
  KINGDOM_STRUCTURES,
  projectKingdomPoint,
  resolveKingdomZone,
} from './kingdom-layout'
import {
  applyTiledBoxUv,
  buildAmphora,
  buildBrickWorkshop,
  buildDatePalm,
  buildDesertHorizon,
  buildGovernorOffice,
  buildKingdomDistrictStory,
  buildGrainSack,
  buildKingdomNpc,
  buildMiddleHome,
  buildOrdinaryHome,
  buildRoyalPalace,
  buildStateGranary,
  buildWealthyEstate,
  buildWeavingHall,
  buildWickerBasket,
  createKingdomSkyDome,
  createKingdomVisualResources,
  noShadow,
  stepKingdomNpcRig,
  type KingdomNpcRig,
  type KingdomVisualResources,
} from './kingdom-visuals'
import { KINGDOM_MISSION_IDS, type KingdomMissionId, type KingdomProgressSnapshot, type KingdomProgressState } from './kingdom-types'
import type { PlayableWorld, WorldCollisionContext, WorldEvidenceRecord, WorldHudState, WorldInteraction } from './types'
import { extractNarmerMissingSectionFragment, normalizeModelTemplate, parseGlbFromUrl } from '../archive/statues'

export { KINGDOM_BOUNDS, KINGDOM_CAMERA_BOUNDS, KINGDOM_SPAWN, projectKingdomPoint } from './kingdom-layout'

const DEFAULT_STATE: KingdomProgressState = {
  pharaohBriefed: false,
  officeInspected: false,
  unfinishedRecordCollected: false,
  palettePieceCollected: false,
  pharaohReported: false,
  grainStoreVisited: false,
  grainRecordInspected: false,
  grainBinsChecked: 0,
  grainRecordsCorrected: false,
  vizierReported: false,
  craftsmanBriefed: false,
  brickMixPrepared: false,
  bricksPressed: 0,
  buildingRepaired: false,
  craftsmanReported: false,
  workerBriefed: false,
  loomPrepared: false,
  textilePasses: 0,
  clothCompleted: false,
  workerReported: false,
}

export const KINGDOM_PALETTE_EVIDENCE: WorldEvidenceRecord = {
  id: 'kingdom-palette-piece',
  title: 'قطعة صلاية نعرمر المادية',
  location: 'أمام قصر الفرعون · صندوق الشواهد',
  description: 'قطعة حجرية منفصلة محفوظة في صندوق الشواهد، وليست السجل الإداري الذي عُثر عليه في المكتب.',
  clue: 'الشاهد المادي المطلوب لإعادة بناء آلية الأرشيف.',
  fictionalNote: 'قطعة التحقيق جزء من سيناريو اللعبة؛ صلاية نعرمر الأثرية الحقيقية معروضة في الأرشيف.',
  position: new THREE.Vector3(16.5, 0.8, -1.0),
  discovery: {
    explanation: 'هذه قطعة مادية منفصلة عن السجل الإداري، وتبقى بحوزتك طوال الوقت لتعود بها مباشرة إلى قاعة الأرشيف دون تسليمها للفرعون أو لأي شخصية.',
    terms: [{ term: 'الشاهد المادي', definition: 'جسم أثري منفصل يمكن لمسه وحفظه وإيداعه.' }],
    significance: 'تصل القطعة المادية بين مهام المملكة وآلية الأرشيف المركزية، ويمكن عرضها على الفرعون لمناقشة دلالتها مع احتفاظك الكامل بها.',
    reference: 'قطعة التحقيق متخيّلة داخل اللعبة.',
    fictionalNote: 'لا تخلط بين قطعة الشاهد المادية والسجل الإداري غير المكتمل.',
  },
  archive: {
    intro: 'قطعة صخرية صغيرة من صندوق الشواهد.',
    sections: [{ heading: 'تمييز الشاهد', body: 'القطعة المادية ليست السجل الإداري، ولذلك تُحفظ في حالة تقدم مستقلة.' }],
    terms: [{ term: 'صلاية نعرمر', definition: 'لوحة أثرية مصرية معروفة؛ أما هذه القطعة فشاهد قصصي داخل اللعبة.' }],
    significance: 'تثبت أن المفقود المادي يحتاج إلى دليل مادي مستقل.',
    reference: 'مادة اللعبة مستوحاة من الدرس المدرسي.',
    textbookFacts: 'تظهر صلاية نعرمر في سياق توحيد مصر المبكر.',
    textbookLimitation: 'هذه القطعة المحددة ليست أثرًا تاريخيًا حقيقيًا.',
    fictionalElements: 'صندوق الشواهد ومسار الإيداع جزء من السيناريو.',
  },
}

export const KINGDOM_EVIDENCE: WorldEvidenceRecord = {
  id: 'kingdom-unfinished-record',
  title: 'السجل الإداري غير المكتمل',
  location: 'مكتب الحاكم الإقليمي',
  description: 'وجدت شكوى محلية وسجلًا إداريًا لم يُستكمل في مكتب الحاكم.',
  clue: 'قرينة قصصية على أهمية الإدارة المركزية في سيناريو اللعبة.',
  fictionalNote: 'قرينة تحقيق متخيّلة — ليست وثيقة أثرية حقيقية.',
  position: new THREE.Vector3(-18, 0.8, -12),
  discovery: {
    explanation: 'يوضح السجل كيف صيغت الشكاوى وسجلت الأعمال غير المكتملة. هذه قرينة قصصية داخل اللعبة.',
    terms: [{ term: 'الإدارة المركزية', definition: 'تنظيم شؤون الدولة ومتابعة أعمال الأقاليم.' }],
    significance: 'تربط القرينة بين الدرس ومهمة خيالية عن متابعة الحاكم.',
    reference: 'مادة اللعبة مستوحاة من درس الحياة الاجتماعية، وليست مصدرًا تاريخيًا.',
    fictionalNote: 'قرينة تحقيق متخيّلة.',
  },
  archive: {
    intro: 'بطاقة تعليمية عن مهمة الحاكم المهملة.',
    sections: [{ heading: 'ما وجده اللاعب', body: 'شكوى محلية وسجل إداري غير مكتمل.' }],
    terms: [{ term: 'الحاكم الإقليمي', definition: 'ممثل إداري في الإقليم ضمن سيناريو اللعبة.' }],
    significance: 'توضح القرينة قيمة التنظيم والمتابعة.',
    reference: 'مادة اللعبة مستوحاة من الكتاب المدرسي.',
    textbookFacts: 'يعرض الكتاب طبقات المجتمع وأدوار الإدارة.',
    textbookLimitation: 'هذا السجل نفسه خيالي.',
    fictionalElements: 'مكتب الحاكم ومهمته جزء من السيناريو.',
  },
}

const MISSION_LABELS: Record<KingdomMissionId, string> = {
  'pharaoh-governor': 'قابل الفرعون وتحقق من إهمال الحاكم الإقليمي',
  'vizier-grain': 'ساعد الوزير على تنظيم مخازن الغلال وتصحيح السجلات',
  'craftsman-bricks': 'شارك الحرفي في إعداد الطوب اللبن وإصلاح المبنى',
  'worker-textiles': 'شارك العامل الصناعي في نسج قطعة من الكتان',
}

function disposeImportedModelResources(root: THREE.Object3D, includeGeometry = true): void {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  const textures = new Set<THREE.Texture>()

  root.traverse(object => {
    const mesh = object as THREE.Mesh
    if (!mesh.isMesh) return
    if (includeGeometry && mesh.geometry) geometries.add(mesh.geometry)
    const meshMaterials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const material of meshMaterials) {
      if (!material) continue
      materials.add(material)
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) textures.add(value)
      }
    }
  })

  textures.forEach(texture => texture.dispose())
  materials.forEach(material => material.dispose())
  geometries.forEach(geometry => geometry.dispose())
}

type KingdomOptions = {
  initialMissions?: KingdomMissionId[]
  initialState?: Partial<KingdomProgressState>
  initialPlayerPose?: { x: number; y: number; z: number; yaw: number }
  onProgress?: (snapshot: KingdomProgressSnapshot) => void
}

export class KingdomWorld implements PlayableWorld {
  readonly id = 'kingdom' as const
  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  readonly ready: Promise<void>
  private readonly controller: ExplorerController
  private readonly input: Input
  private readonly renderer: Renderer
  private readonly onProgress?: (snapshot: KingdomProgressSnapshot) => void
  private readonly visualRes: KingdomVisualResources
  private readonly skyDome: THREE.Mesh
  private readonly sunLight: THREE.DirectionalLight
  private readonly colliders: BoxCollider[] = []
  private readonly disposables: Array<{ dispose: () => void }> = []
  private readonly npcRigs: KingdomNpcRig[] = []
  private readonly palmCrowns: THREE.Group[] = []
  private ambientDust!: THREE.Points
  private ambientDustBase = new Float32Array(0)
  private ambientDustPhases = new Float32Array(0)
  private readonly stationRings = new Map<string, THREE.Mesh>()
  private readonly missions = new Set<KingdomMissionId>()
  private readonly collected = new Set<string>()
  private state: KingdomProgressState
  private inputLocked = false
  private disposed = false
  private elapsed = 0
  private returnOpen = false
  private returnCollider!: BoxCollider
  private returnGlow!: THREE.MeshStandardMaterial
  private returnBarrier!: THREE.Mesh
  private officeScrollProp!: THREE.Object3D
  private palettePieceProp!: THREE.Group
  private palettePedestalLight!: THREE.PointLight
  private palettePedestalGlow!: THREE.Mesh
  private palettePickupAnim: { progress: number; startPos: THREE.Vector3; startScale: number } | null = null
  private paletteCollectionPromise: Promise<void> = Promise.resolve()
  private resolvePaletteCollectionAnimation: (() => void) | undefined
  private granaryBins: THREE.Mesh[] = []
  private granaryLedger!: THREE.Mesh
  private brickWorkshopVisuals!: ReturnType<typeof buildBrickWorkshop>
  private weavingVisuals!: ReturnType<typeof buildWeavingHall>

  private readonly npcPositions = {
    pharaoh: new THREE.Vector3(KINGDOM_NPC_COORDS.pharaoh.x, 0, KINGDOM_NPC_COORDS.pharaoh.z),
    vizier: new THREE.Vector3(KINGDOM_NPC_COORDS.vizier.x, 0, KINGDOM_NPC_COORDS.vizier.z),
    craftsman: new THREE.Vector3(KINGDOM_NPC_COORDS.craftsman.x, 0, KINGDOM_NPC_COORDS.craftsman.z),
    worker: new THREE.Vector3(KINGDOM_NPC_COORDS.worker.x, 0, KINGDOM_NPC_COORDS.worker.z),
  }
  private readonly office = new THREE.Vector3(KINGDOM_STATION_COORDS.office.x, 0, KINGDOM_STATION_COORDS.office.z)
  private readonly palacePalettePiece = new THREE.Vector3(16.5, 0, -1.0)
  private readonly grainStore = new THREE.Vector3(KINGDOM_STATION_COORDS.grainStore.x, 0, KINGDOM_STATION_COORDS.grainStore.z)
  private readonly brickStation = new THREE.Vector3(KINGDOM_STATION_COORDS.brickStation.x, 0, KINGDOM_STATION_COORDS.brickStation.z)
  private readonly loomStation = new THREE.Vector3(KINGDOM_STATION_COORDS.loomStation.x, 0, KINGDOM_STATION_COORDS.loomStation.z)

  constructor(renderer: Renderer, controller: ExplorerController, input: Input, options: KingdomOptions = {}) {
    this.renderer = renderer
    this.controller = controller
    this.input = input
    this.camera = controller.camera
    this.onProgress = options.onProgress
    for (const id of options.initialMissions ?? []) {
      if (KINGDOM_MISSION_IDS.includes(id)) this.missions.add(id)
    }
    this.state = {
      ...DEFAULT_STATE,
      ...options.initialState,
      grainBinsChecked: Math.max(0, Math.min(3, Math.floor(options.initialState?.grainBinsChecked ?? 0))),
      bricksPressed: Math.max(0, Math.min(3, Math.floor(options.initialState?.bricksPressed ?? 0))),
      textilePasses: Math.max(0, Math.min(3, Math.floor(options.initialState?.textilePasses ?? 0))),
    }
    if (this.state.unfinishedRecordCollected) this.collected.add(KINGDOM_EVIDENCE.id)
    if (this.state.palettePieceCollected) this.collected.add(KINGDOM_PALETTE_EVIDENCE.id)
    this.returnOpen = this.isWorldComplete()

    this.visualRes = createKingdomVisualResources(renderer.shadowMapSize >= 1024 ? 4 : 2)
    this.scene.background = new THREE.Color('#e2c391')
    this.scene.fog = new THREE.FogExp2('#e2c391', 0.0072)

    if (renderer.gl && typeof window !== 'undefined') {
      try {
        const pmrem = new THREE.PMREMGenerator(renderer.gl)
        const roomEnv = new RoomEnvironment()
        const envRT = pmrem.fromScene(roomEnv, 0.04)
        this.scene.environment = envRT.texture
        this.scene.environmentIntensity = 0.46
        this.disposables.push(envRT)
        roomEnv.dispose()
        pmrem.dispose()
      } catch {
        // Fallback smoothly when WebGL PMREM is unavailable
      }
    }

    this.skyDome = createKingdomSkyDome(this.visualRes)
    this.scene.add(this.skyDome)

    this.scene.add(new THREE.HemisphereLight('#fff2d6', '#9a6e44', 0.92))
    this.sunLight = new THREE.DirectionalLight('#ffdfb0', 2.05)
    this.sunLight.position.set(-26, 46, 22)
    this.sunLight.castShadow = true
    this.configureSunShadowCamera()
    this.scene.add(this.sunLight, this.sunLight.target)

    this.buildSettlement()
    this.buildAmbientDust()
    const palettePieceLoad = this.loadPalettePieceModel()
    this.buildCharacters()
    this.buildReturnGateway()
    this.applyVisualState()

    this.ready = palettePieceLoad.then(() => {
      const pose = options.initialPlayerPose
      this.controller.setPose(
        pose ? new THREE.Vector3(pose.x, pose.y, pose.z) : new THREE.Vector3(KINGDOM_SPAWN.x, 0, KINGDOM_SPAWN.z),
        pose?.yaw ?? KINGDOM_SPAWN.yaw,
      )
      this.renderer.invalidateShadows?.()
    })
  }

  private configureSunShadowCamera(): void {
    const mapSize = Math.min(1024, this.renderer.shadowMapSize)
    if (this.sunLight.shadow.mapSize.x !== mapSize || this.sunLight.shadow.mapSize.y !== mapSize) {
      this.sunLight.shadow.mapSize.setScalar(mapSize)
      this.sunLight.shadow.map?.dispose()
      this.sunLight.shadow.map = null
    }
    const camera = this.sunLight.shadow.camera
    camera.near = 4
    camera.far = 140
    const bounds = 44
    camera.left = -bounds
    camera.right = bounds
    camera.top = bounds
    camera.bottom = -bounds
    camera.updateProjectionMatrix()
    this.sunLight.shadow.bias = -0.0005
  }

  setInputLocked(locked: boolean): void {
    this.inputLocked = locked
    this.controller.setInputLocked(locked)
  }

  static createEmptyState(): KingdomProgressState {
    return { ...DEFAULT_STATE }
  }

  isWorldComplete(): boolean {
    return this.missions.size === KINGDOM_MISSION_IDS.length
      && this.state.unfinishedRecordCollected
      && this.state.palettePieceCollected
  }

  getSpawn(): { position: THREE.Vector3; yaw: number } {
    return { position: new THREE.Vector3(KINGDOM_SPAWN.x, 0, KINGDOM_SPAWN.z), yaw: KINGDOM_SPAWN.yaw }
  }

  attachPlayer(): void {
    this.controller.attachTo(this.scene)
  }

  detachPlayer(): void {
    this.controller.detach()
  }

  refreshQualitySettings(): void {
    this.configureSunShadowCamera()
    const paletteShadowsEnabled = this.renderer.quality !== 'low'
    this.palettePieceProp?.traverse(object => {
      const mesh = object as THREE.Mesh
      if (mesh.isMesh) mesh.castShadow = paletteShadowsEnabled && !mesh.userData.noCastShadow
    })
    this.renderer.invalidateShadows?.()
  }

  waitForReturnGatewayOpen(): Promise<void> {
    return Promise.resolve()
  }

  saveProgress(): void {
    this.emitProgress()
  }

  getCollisionContext(): WorldCollisionContext {
    return { colliders: this.colliders, bounds: KINGDOM_BOUNDS, cameraBounds: KINGDOM_CAMERA_BOUNDS }
  }

  getEvidence(id: string): WorldEvidenceRecord | undefined {
    if (id === KINGDOM_EVIDENCE.id) return KINGDOM_EVIDENCE
    if (id === KINGDOM_PALETTE_EVIDENCE.id) return KINGDOM_PALETTE_EVIDENCE
    return undefined
  }

  isEvidenceCollected(id: string): boolean {
    return this.collected.has(id)
  }

  waitForPalettePieceCollectionAnimation(): Promise<void> {
    return this.paletteCollectionPromise
  }

  private finishPaletteCollectionAnimation(): void {
    this.resolvePaletteCollectionAnimation?.()
    this.resolvePaletteCollectionAnimation = undefined
    this.paletteCollectionPromise = Promise.resolve()
  }

  collectEvidence(id: string): boolean {
    if ((id !== KINGDOM_EVIDENCE.id && id !== KINGDOM_PALETTE_EVIDENCE.id) || this.collected.has(id) || !this.state.officeInspected) return false
    this.collected.add(id)
    if (id === KINGDOM_EVIDENCE.id) {
      this.state.unfinishedRecordCollected = true
    } else {
      this.state.palettePieceCollected = true
      if (this.palettePieceProp) {
        this.finishPaletteCollectionAnimation()
        this.paletteCollectionPromise = new Promise<void>(resolve => {
          this.resolvePaletteCollectionAnimation = resolve
        })
        this.palettePickupAnim = {
          progress: 0,
          startPos: this.palettePieceProp.position.clone(),
          startScale: this.palettePieceProp.scale.x || 1,
        }
      }
    }
    if (this.isWorldComplete()) this.returnOpen = true
    this.applyVisualState()
    this.emitProgress()
    return true
  }

  clearDiscoveries(): void {
    this.collected.delete(KINGDOM_EVIDENCE.id)
    this.state.unfinishedRecordCollected = false
    this.applyVisualState()
    this.emitProgress()
  }

  getActivityState(): KingdomProgressState {
    return { ...this.state }
  }

  step(dt: number): void {
    if (this.disposed) return
    const safeDt = Math.min(dt, 0.05)
    this.elapsed += safeDt
    this.controller.step(safeDt, this.getCollisionContext())

    const playerPos = this.controller.player.position
    this.skyDome.position.set(playerPos.x, 0, playerPos.z)
    for (const rig of this.npcRigs) {
      stepKingdomNpcRig(rig, this.elapsed, safeDt, playerPos)
    }

    // A slow, low-amplitude breeze moves the palm crowns without affecting their trunks or colliders.
    for (const crown of this.palmCrowns) {
      const phase = Number(crown.userData.windPhase ?? 0)
      const amplitude = Number(crown.userData.windAmplitude ?? 0.018)
      crown.rotation.z = Math.sin(this.elapsed * 0.62 + phase) * amplitude
      crown.rotation.x = Math.cos(this.elapsed * 0.48 + phase * 0.7) * amplitude * 0.52
    }

    // A single small Points draw call provides restrained drifting dust near the outer settlement.
    if (this.ambientDust) {
      const attribute = this.ambientDust.geometry.getAttribute('position') as THREE.BufferAttribute
      const positions = attribute.array as Float32Array
      for (let i = 0; i < this.ambientDustPhases.length; i += 1) {
        const offset = i * 3
        const phase = this.ambientDustPhases[i]
        positions[offset] = this.ambientDustBase[offset] + Math.sin(this.elapsed * 0.18 + phase) * 0.34
        positions[offset + 1] = this.ambientDustBase[offset + 1] + Math.sin(this.elapsed * 0.72 + phase) * 0.055
        positions[offset + 2] = this.ambientDustBase[offset + 2] + Math.cos(this.elapsed * 0.16 + phase) * 0.22
      }
      attribute.needsUpdate = true
    }

    if (this.officeScrollProp && !this.collected.has(KINGDOM_EVIDENCE.id)) {
      this.officeScrollProp.position.y = 1.04 + Math.sin(this.elapsed * 2.3) * 0.025
    }

    if (this.palettePickupAnim && this.palettePieceProp) {
      this.palettePickupAnim.progress = Math.min(1, this.palettePickupAnim.progress + safeDt / 0.65)
      const ease = 1 - Math.pow(1 - this.palettePickupAnim.progress, 3)
      const yaw = this.controller.playerYaw
      const handTarget = new THREE.Vector3(
        playerPos.x + Math.sin(yaw) * 0.45 + Math.cos(yaw) * 0.24,
        playerPos.y + 1.18,
        playerPos.z + Math.cos(yaw) * 0.45 - Math.sin(yaw) * 0.24,
      )
      this.palettePieceProp.visible = true
      this.palettePieceProp.position.lerpVectors(this.palettePickupAnim.startPos, handTarget, ease)
      this.palettePieceProp.position.y += Math.sin(this.palettePickupAnim.progress * Math.PI) * 0.35
      this.palettePieceProp.rotation.y += safeDt * 6.5
      const nextScale = THREE.MathUtils.lerp(this.palettePickupAnim.startScale, 0.28, ease)
      this.palettePieceProp.scale.setScalar(nextScale)
      if (this.palettePickupAnim.progress >= 1) {
        this.palettePickupAnim = null
        this.palettePieceProp.visible = false
        this.palettePieceProp.scale.setScalar(1)
        this.finishPaletteCollectionAnimation()
      }
    } else if (this.palettePieceProp && !this.state.palettePieceCollected) {
      this.palettePieceProp.visible = true
      this.palettePieceProp.position.set(this.palacePalettePiece.x, 1.2 + Math.sin(this.elapsed * 2.1) * 0.045, this.palacePalettePiece.z)
      this.palettePieceProp.rotation.y = Math.PI * 0.5 + Math.sin(this.elapsed * 1.1) * 0.32
    }

    if (this.palettePedestalGlow && this.palettePedestalLight) {
      const ready = this.state.unfinishedRecordCollected && !this.state.palettePieceCollected
      const glowMat = this.palettePedestalGlow.material as THREE.MeshStandardMaterial
      glowMat.emissiveIntensity = ready ? 1.45 + Math.sin(this.elapsed * 3.8) * 0.35 : 0.45
      this.palettePedestalLight.intensity = this.state.palettePieceCollected ? 0.35 : ready ? 3.4 + Math.sin(this.elapsed * 3.8) * 0.7 : 1.5
    }

    const pulse = 0.72 + Math.sin(this.elapsed * 3.2) * 0.28
    for (const ring of this.stationRings.values()) {
      if (ring.visible) {
        const mat = ring.material as THREE.MeshStandardMaterial
        mat.emissiveIntensity = pulse
      }
    }

    if (this.returnOpen && this.returnCollider.active !== false) {
      this.returnCollider.active = false
      this.returnBarrier.visible = false
      this.returnGlow.emissiveIntensity = 2.4
    } else if (this.returnOpen) {
      this.returnGlow.emissiveIntensity = 1.9 + Math.sin(this.elapsed * 3.4) * 0.35
    } else {
      this.returnGlow.emissiveIntensity = 0.55 + Math.sin(this.elapsed * 2.0) * 0.15
    }
  }

  render(): void {
    this.skyDome.position.copy(this.camera.position)
    this.renderer.render(this.scene, this.camera)
  }

  getHudState(): WorldHudState {
    const next = KINGDOM_MISSION_IDS.find(id => !this.missions.has(id))
    const nearbyNpc = this.getNearbyNpcPrompt(next)
    const nearbyStation = nearbyNpc ? undefined : this.getNearbyStationPrompt(next)
    const nearbyActivity = nearbyNpc ?? nearbyStation
    const missionsFinished = this.missions.size === KINGDOM_MISSION_IDS.length
    const worldComplete = this.isWorldComplete()
    const p = this.controller.player.position
    const projectedPlayer = projectKingdomPoint(p.x, p.z)
    const evidenceCoord = projectKingdomPoint(this.office.x, this.office.z)

    return {
      world: 'kingdom',
      identity: 'المملكة / KINGDOM',
      objective: worldComplete
        ? (!this.state.pharaohPaletteInspected
          ? 'احتفظ بقطعة صلاية نعرمر معك — يمكنك عرضها على الفرعون عند القصر لمناقشتها تاريخيًا أو العبور مباشرة عبر بوابة العودة للأرشيف.'
          : 'ناقش الفرعون دلالات قطعة صلاية نعرمر مع احتفاظك الكامل بها — اعبر بوابة العودة للأرشيف وأودعها في الآلية المركزية.')
        : missionsFinished
          ? (!this.state.unfinishedRecordCollected
            ? 'افحص مكتب الحاكم واستعد السجل الإداري غير المكتمل.'
            : 'تقدّم إلى القاعدة المضاءة أمام القصر الملكي والتقط الجزء المفقود من صلاية نعرمر (E).')
          : this.currentMissionObjective(next ?? 'worker-textiles'),
      zone: this.zone(),
      nearbyEvidence: this.getNearbyEvidence(),
      nearbyActivity: nearbyActivity as WorldHudState['nearbyActivity'],
      nearbyGateway: this.nearReturn()
        ? (worldComplete ? 'العودة إلى الأرشيف' : 'بوابة العودة مغلقة حتى اكتمال المهام وقطعة صلاية نعرمر')
        : undefined,
      progress: this.missions.size,
      total: KINGDOM_MISSION_IDS.length,
      collected: [...this.collected],
      kingdomMissions: [...this.missions],
      missionActive: Boolean(next),
      missionComplete: missionsFinished,
      map: {
        x: projectedPlayer.x,
        z: projectedPlayer.z,
        yaw: this.controller.playerYaw,
        cameraMode: this.controller.cameraMode,
        progress: this.missions.size,
        total: KINGDOM_MISSION_IDS.length,
        evidencePins: [
          {
            id: KINGDOM_EVIDENCE.id,
            x: evidenceCoord.x,
            z: evidenceCoord.z,
            collected: this.collected.has(KINGDOM_EVIDENCE.id),
          },
        ],
        dynamicMarkers: [
          {
            id: 'kingdom-pharaoh',
            ...projectKingdomPoint(this.npcPositions.pharaoh.x, this.npcPositions.pharaoh.z),
            active: next === 'pharaoh-governor',
          },
          {
            id: 'kingdom-vizier',
            ...projectKingdomPoint(this.npcPositions.vizier.x, this.npcPositions.vizier.z),
            active: next === 'vizier-grain',
          },
          {
            id: 'kingdom-craftsman',
            ...projectKingdomPoint(this.npcPositions.craftsman.x, this.npcPositions.craftsman.z),
            active: next === 'craftsman-bricks',
          },
          {
            id: 'kingdom-worker',
            ...projectKingdomPoint(this.npcPositions.worker.x, this.npcPositions.worker.z),
            active: next === 'worker-textiles',
          },
          {
            id: 'kingdom-station-grain',
            ...projectKingdomPoint(this.grainStore.x, this.grainStore.z),
            active: next === 'vizier-grain' && this.state.grainStoreVisited && !this.state.grainRecordsCorrected,
          },
          {
            id: 'kingdom-station-brick',
            ...projectKingdomPoint(this.brickStation.x, this.brickStation.z),
            active: next === 'craftsman-bricks' && this.state.craftsmanBriefed && !this.state.buildingRepaired,
          },
          {
            id: 'kingdom-station-loom',
            ...projectKingdomPoint(this.loomStation.x, this.loomStation.z),
            active: next === 'worker-textiles' && this.state.workerBriefed && !this.state.clothCompleted,
          },
          {
            id: 'kingdom-return-gate',
            ...projectKingdomPoint(KINGDOM_STATION_COORDS.returnGate.x, KINGDOM_STATION_COORDS.returnGate.z),
            active: worldComplete,
          },
        ],
        nextTarget: this.getNextMapTarget(next, worldComplete),
      },
      archiveControls: false,
    }
  }

  private getNextMapTarget(
    next: KingdomMissionId | undefined,
    worldComplete: boolean,
  ): NonNullable<WorldHudState['map']>['nextTarget'] {
    if (worldComplete) {
      return {
        ...projectKingdomPoint(KINGDOM_STATION_COORDS.returnGate.x, KINGDOM_STATION_COORDS.returnGate.z),
        label: 'بوابة العودة للأرشيف',
        kind: 'gate',
      }
    }
    if (!next) {
      if (!this.state.unfinishedRecordCollected) {
        return { ...projectKingdomPoint(this.office.x, this.office.z), label: 'مكتب الحاكم الإقليمي', kind: 'evidence' }
      }
      return {
        ...projectKingdomPoint(this.palacePalettePiece.x, this.palacePalettePiece.z),
        label: 'قطعة صلاية نعرمر',
        kind: 'evidence',
      }
    }
    if (next === 'pharaoh-governor') {
      if (!this.state.pharaohBriefed || this.state.unfinishedRecordCollected) {
        return { ...projectKingdomPoint(this.npcPositions.pharaoh.x, this.npcPositions.pharaoh.z), label: 'الفرعون', kind: 'npc' }
      }
      return { ...projectKingdomPoint(this.office.x, this.office.z), label: 'مكتب الحاكم الإقليمي', kind: 'station' }
    }
    if (next === 'vizier-grain') {
      if (!this.state.grainStoreVisited || this.state.grainRecordsCorrected) {
        return { ...projectKingdomPoint(this.npcPositions.vizier.x, this.npcPositions.vizier.z), label: 'الوزير', kind: 'npc' }
      }
      return { ...projectKingdomPoint(this.grainStore.x, this.grainStore.z), label: 'مخزن الغلال', kind: 'station' }
    }
    if (next === 'craftsman-bricks') {
      if (!this.state.craftsmanBriefed || this.state.buildingRepaired) {
        return { ...projectKingdomPoint(this.npcPositions.craftsman.x, this.npcPositions.craftsman.z), label: 'الحرفي الماهر', kind: 'npc' }
      }
      return { ...projectKingdomPoint(this.brickStation.x, this.brickStation.z), label: 'ورشة الطوب اللبن', kind: 'station' }
    }
    if (!this.state.workerBriefed || this.state.clothCompleted) {
      return { ...projectKingdomPoint(this.npcPositions.worker.x, this.npcPositions.worker.z), label: 'العامل الصناعي', kind: 'npc' }
    }
    return { ...projectKingdomPoint(this.loomStation.x, this.loomStation.z), label: 'دار النسيج', kind: 'station' }
  }

  consumeInteraction(): WorldInteraction | undefined {
    if (this.inputLocked) return undefined
    const p = this.controller.player.position
    if (
      this.returnOpen
      && this.returnCollider.active === false
      && Math.abs(p.x) <= 2.1
      && p.z <= -29.4
    ) {
      return { type: 'return-to-archive' }
    }
    if (!this.input.consume('interact') && !this.input.consume('dash')) return undefined
    const next = KINGDOM_MISSION_IDS.find(id => !this.missions.has(id))
    if (this.state.officeInspected && this.state.unfinishedRecordCollected && !this.state.palettePieceCollected && this.near(this.palacePalettePiece)) {
      return { type: 'evidence', evidenceId: KINGDOM_PALETTE_EVIDENCE.id }
    }
    if (!next) {
      if (this.state.palettePieceCollected && this.nearNpc('pharaoh')) {
        if (!this.state.pharaohPaletteInspected) {
          this.state.pharaohPaletteInspected = true
          this.emitProgress()
        }
        return { type: 'kingdom-dialogue', missionId: 'worker-textiles', speaker: 'pharaoh', stage: 'complete', statusText: 'palette-inspection' }
      }
      if (this.isWorldComplete() && this.nearReturn()) {
        this.returnOpen = true
        return { type: 'return-to-archive' }
      }
      return undefined
    }
    if (next === 'pharaoh-governor') return this.handlePharaoh()
    if (next === 'vizier-grain') return this.handleVizier()
    if (next === 'craftsman-bricks') return this.handleCraftsman()
    return this.handleWorker()
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.finishPaletteCollectionAnimation()
    if (this.controller.player.parent === this.scene) this.controller.detach()
    const disposedGeos = new Set<THREE.BufferGeometry>()
    this.scene.traverse(obj => {
      const mesh = obj as THREE.Mesh
      if (mesh.isMesh && mesh.geometry && !disposedGeos.has(mesh.geometry)) {
        disposedGeos.add(mesh.geometry)
        mesh.geometry.dispose()
      }
    })
    this.visualRes.dispose()
    for (const d of this.disposables) d.dispose()
    this.disposables.length = 0
    this.scene.clear()
    this.colliders.length = 0
    this.npcRigs.length = 0
    this.stationRings.clear()
  }

  private currentMissionObjective(next: KingdomMissionId): string {
    if (next === 'pharaoh-governor') {
      if (!this.state.pharaohBriefed) return MISSION_LABELS['pharaoh-governor']
      if (!this.state.officeInspected) return 'اتجه إلى مكتب الحاكم الإقليمي وافحص حالة العمل (E)'
      if (!this.state.unfinishedRecordCollected) return 'التقط السجل الإداري غير المكتمل من مكتب الحاكم (E)'
      return 'عد إلى الفرعون في الساحة الملكية وقدّم له السجل (E)'
    }
    if (next === 'vizier-grain') {
      if (!this.state.grainStoreVisited) return MISSION_LABELS['vizier-grain']
      if (!this.state.grainRecordInspected) return 'اتجه إلى مخزن الغلال وعاين سجل المخزن (E)'
      if (this.state.grainBinsChecked < 3) return `افحص صوامع الغلال في المخزن (${this.state.grainBinsChecked} / 3)`
      if (!this.state.grainRecordsCorrected) return 'صحّح سجلات مخازن الغلال عند المنضدة (E)'
      return 'عد إلى الوزير وأبلغه بتصحيح السجلات (E)'
    }
    if (next === 'craftsman-bricks') {
      if (!this.state.craftsmanBriefed) return MISSION_LABELS['craftsman-bricks']
      if (!this.state.brickMixPrepared) return 'اخلط طين النيل بالقش في ساحة الطوب (E)'
      if (this.state.bricksPressed < 3) return `اكبس لبنات الطوب اللبن (${this.state.bricksPressed} / 3)`
      if (!this.state.buildingRepaired) return 'رمّم الجدار المتضرر بالطوب الجديد (E)'
      return 'عد إلى الحرفي الماهر وأبلغه بإتمام الإصلاح (E)'
    }
    if (!this.state.workerBriefed) return MISSION_LABELS['worker-textiles']
    if (!this.state.loomPrepared) return 'جهّز خيوط السدى على النول في دار النسيج (E)'
    if (this.state.textilePasses < 3) return `مرّر خيط الكتان عبر النول (${this.state.textilePasses} / 3)`
    if (!this.state.clothCompleted) return 'أتمّ نسج قطعة الكتان على النول (E)'
    return 'عد إلى العامل الصناعي وأبلغه بإتمام النسيج (E)'
  }

  private handlePharaoh(): WorldInteraction | undefined {
    if (this.nearNpc('pharaoh') && !this.state.pharaohBriefed) {
      this.state.pharaohBriefed = true
      this.applyVisualState()
      this.emitProgress()
      return { type: 'kingdom-dialogue', missionId: 'pharaoh-governor', speaker: 'pharaoh', stage: 'briefing' }
    }
    if (this.state.pharaohBriefed && this.near(this.office) && !this.state.officeInspected) {
      this.state.officeInspected = true
      this.applyVisualState()
      this.emitProgress()
      return {
        type: 'kingdom-dialogue',
        missionId: 'pharaoh-governor',
        speaker: 'pharaoh',
        stage: 'progress',
        statusText: 'تم فحص مكتب الحاكم المهمل — اضغط (E) لالتقاط السجل الإداري غير المكتمل.',
      }
    }
    if (this.state.officeInspected && this.near(this.office) && !this.state.unfinishedRecordCollected) {
      return { type: 'evidence', evidenceId: KINGDOM_EVIDENCE.id }
    }
    if (this.state.unfinishedRecordCollected && this.nearNpc('pharaoh')) {
      this.state.pharaohReported = true
      this.complete('pharaoh-governor')
      return { type: 'kingdom-dialogue', missionId: 'pharaoh-governor', speaker: 'pharaoh', stage: 'complete' }
    }
    return undefined
  }

  private handleVizier(): WorldInteraction | undefined {
    if (this.nearNpc('vizier') && !this.state.grainStoreVisited) {
      this.state.grainStoreVisited = true
      this.applyVisualState()
      this.emitProgress()
      return { type: 'kingdom-dialogue', missionId: 'vizier-grain', speaker: 'vizier', stage: 'briefing' }
    }
    if (this.state.grainStoreVisited && this.near(this.grainStore) && !this.state.grainRecordInspected) {
      this.state.grainRecordInspected = true
      this.applyVisualState()
      this.emitProgress()
      return {
        type: 'kingdom-dialogue',
        missionId: 'vizier-grain',
        speaker: 'vizier',
        stage: 'progress',
        statusText: 'تمت معاينة سجل مخزن الغلال — افحص الآن الصوامع الثلاث (0 / 3).',
      }
    }
    if (this.state.grainRecordInspected && this.near(this.grainStore) && this.state.grainBinsChecked < 3) {
      this.state.grainBinsChecked += 1
      this.applyVisualState()
      this.emitProgress()
      return {
        type: 'kingdom-dialogue',
        missionId: 'vizier-grain',
        speaker: 'vizier',
        stage: 'progress',
        statusText: `فحص صوامع الغلال: ${this.state.grainBinsChecked} / 3`,
      }
    }
    if (this.state.grainBinsChecked >= 3 && this.near(this.grainStore) && !this.state.grainRecordsCorrected) {
      this.state.grainRecordsCorrected = true
      this.applyVisualState()
      this.emitProgress()
      return {
        type: 'kingdom-dialogue',
        missionId: 'vizier-grain',
        speaker: 'vizier',
        stage: 'progress',
        statusText: 'تم تصحيح سجلات الغلال (3 / 3) — عد إلى الوزير للإبلاغ.',
      }
    }
    if (this.state.grainRecordsCorrected && this.nearNpc('vizier')) {
      this.state.vizierReported = true
      this.complete('vizier-grain')
      return { type: 'kingdom-dialogue', missionId: 'vizier-grain', speaker: 'vizier', stage: 'complete' }
    }
    return undefined
  }

  private handleCraftsman(): WorldInteraction | undefined {
    if (this.nearNpc('craftsman') && !this.state.craftsmanBriefed) {
      this.state.craftsmanBriefed = true
      this.applyVisualState()
      this.emitProgress()
      return { type: 'kingdom-dialogue', missionId: 'craftsman-bricks', speaker: 'craftsman', stage: 'briefing' }
    }
    if (this.state.craftsmanBriefed && this.near(this.brickStation) && !this.state.brickMixPrepared) {
      this.state.brickMixPrepared = true
      this.applyVisualState()
      this.emitProgress()
      return {
        type: 'kingdom-dialogue',
        missionId: 'craftsman-bricks',
        speaker: 'craftsman',
        stage: 'progress',
        statusText: 'تم خلط طين النيل بالقش — اكبس الآن ثلاث لبنات من الطوب (0 / 3).',
      }
    }
    if (this.state.brickMixPrepared && this.near(this.brickStation) && this.state.bricksPressed < 3) {
      this.state.bricksPressed += 1
      this.applyVisualState()
      this.emitProgress()
      return {
        type: 'kingdom-dialogue',
        missionId: 'craftsman-bricks',
        speaker: 'craftsman',
        stage: 'progress',
        statusText: `كبس الطوب اللبن: ${this.state.bricksPressed} / 3`,
      }
    }
    if (this.state.bricksPressed >= 3 && this.near(this.brickStation) && !this.state.buildingRepaired) {
      this.state.buildingRepaired = true
      this.applyVisualState()
      this.emitProgress()
      return {
        type: 'kingdom-dialogue',
        missionId: 'craftsman-bricks',
        speaker: 'craftsman',
        stage: 'progress',
        statusText: 'تم إصلاح الجدار بالطوب اللبن (3 / 3) — أبلغ الحرفي الآن.',
      }
    }
    if (this.state.buildingRepaired && this.nearNpc('craftsman')) {
      this.state.craftsmanReported = true
      this.complete('craftsman-bricks')
      return { type: 'kingdom-dialogue', missionId: 'craftsman-bricks', speaker: 'craftsman', stage: 'complete' }
    }
    return undefined
  }

  private handleWorker(): WorldInteraction | undefined {
    if (this.nearNpc('worker') && !this.state.workerBriefed) {
      this.state.workerBriefed = true
      this.applyVisualState()
      this.emitProgress()
      return { type: 'kingdom-dialogue', missionId: 'worker-textiles', speaker: 'worker', stage: 'briefing' }
    }
    if (this.state.workerBriefed && this.near(this.loomStation) && !this.state.loomPrepared) {
      this.state.loomPrepared = true
      this.applyVisualState()
      this.emitProgress()
      return {
        type: 'kingdom-dialogue',
        missionId: 'worker-textiles',
        speaker: 'worker',
        stage: 'progress',
        statusText: 'تم تجهيز خيوط السدى على النول — مرّر خيط الكتان ثلاث مرات (0 / 3).',
      }
    }
    if (this.state.loomPrepared && this.near(this.loomStation) && this.state.textilePasses < 3) {
      this.state.textilePasses += 1
      this.applyVisualState()
      this.emitProgress()
      return {
        type: 'kingdom-dialogue',
        missionId: 'worker-textiles',
        speaker: 'worker',
        stage: 'progress',
        statusText: `تمرير خيط الكتان على النول: ${this.state.textilePasses} / 3`,
      }
    }
    if (this.state.textilePasses >= 3 && this.near(this.loomStation) && !this.state.clothCompleted) {
      this.state.clothCompleted = true
      this.applyVisualState()
      this.emitProgress()
      return {
        type: 'kingdom-dialogue',
        missionId: 'worker-textiles',
        speaker: 'worker',
        stage: 'progress',
        statusText: 'اكتمل نسج قطعة الكتان (3 / 3) — عد إلى العامل الصناعي للإبلاغ.',
      }
    }
    if (this.state.clothCompleted && this.nearNpc('worker')) {
      this.state.workerReported = true
      this.complete('worker-textiles')
      return { type: 'kingdom-dialogue', missionId: 'worker-textiles', speaker: 'worker', stage: 'complete' }
    }
    return undefined
  }

  private complete(id: KingdomMissionId): void {
    if (!this.missions.has(id)) {
      this.missions.add(id)
      if (this.isWorldComplete()) this.returnOpen = true
      this.applyVisualState()
      this.emitProgress()
    }
  }

  private emitProgress(): void {
    const p = this.controller.player.position
    this.onProgress?.({
      missions: [...this.missions],
      state: { ...this.state },
      playerPose: { x: p.x, y: p.y, z: p.z, yaw: this.controller.playerYaw },
    })
  }

  private near(point: THREE.Vector3): boolean {
    const p = this.controller.player.position
    return Math.hypot(p.x - point.x, p.z - point.z) < 4.8
  }

  private nearNpc(id: keyof typeof this.npcPositions): boolean {
    return this.near(this.npcPositions[id])
  }

  private nearReturn(): boolean {
    const p = this.controller.player.position
    return Math.hypot(p.x, p.z + 27) < 4.4
  }

  private zone(): string {
    const p = this.controller.player.position
    return resolveKingdomZone(p.x, p.z)
  }

  private getNearbyEvidence(): WorldEvidenceRecord | undefined {
    if (!this.state.officeInspected) return undefined
    if (!this.collected.has(KINGDOM_EVIDENCE.id) && this.near(this.office)) return KINGDOM_EVIDENCE
    if (this.state.unfinishedRecordCollected && !this.collected.has(KINGDOM_PALETTE_EVIDENCE.id) && this.near(this.palacePalettePiece)) return KINGDOM_PALETTE_EVIDENCE
    return undefined
  }

  private getNearbyNpcPrompt(next: KingdomMissionId | undefined) {
    if (!next && this.state.palettePieceCollected && this.nearNpc('pharaoh')) {
      const label = this.state.pharaohPaletteInspected
        ? 'مناقشة قطعة صلاية نعرمر مع الفرعون (تبقى بحوزتك)'
        : 'اعرض قطعة صلاية نعرمر على الفرعون للمعاينة والمناقشة (تبقى بحوزتك)'
      return { id: 'worker-textiles', label, completed: Boolean(this.state.pharaohPaletteInspected) }
    }
    if (this.nearNpc('pharaoh') && next === 'pharaoh-governor') return { id: 'pharaoh-governor', label: this.pharaohLabel(), completed: false as const }
    if (this.nearNpc('vizier') && next === 'vizier-grain') return { id: 'vizier-grain', label: this.vizierLabel(), completed: false as const }
    if (this.nearNpc('craftsman') && next === 'craftsman-bricks') return { id: 'craftsman-bricks', label: this.craftsmanLabel(), completed: false as const }
    if (this.nearNpc('worker') && next === 'worker-textiles') return { id: 'worker-textiles', label: this.workerLabel(), completed: false as const }
    return undefined
  }

  private getNearbyStationPrompt(next: KingdomMissionId | undefined) {
    if (next === 'pharaoh-governor' && this.state.pharaohBriefed && !this.state.officeInspected && this.near(this.office)) {
      return { id: 'pharaoh-governor', label: 'فحص مكتب الحاكم وسجلاته', completed: false as const }
    }
    if (next === 'vizier-grain' && this.state.grainStoreVisited && !this.state.grainRecordsCorrected && this.near(this.grainStore)) {
      const label = !this.state.grainRecordInspected
        ? 'معاينة سجل مخزن الغلال'
        : this.state.grainBinsChecked < 3
          ? `فحص صوامع الغلال (${this.state.grainBinsChecked} / 3)`
          : 'تصحيح سجلات مخازن الغلال'
      return { id: 'vizier-grain', label, completed: false as const }
    }
    if (next === 'craftsman-bricks' && this.state.craftsmanBriefed && !this.state.buildingRepaired && this.near(this.brickStation)) {
      const label = !this.state.brickMixPrepared
        ? 'خلط طين النيل بالقش'
        : this.state.bricksPressed < 3
          ? `كبس الطوب اللبن (${this.state.bricksPressed} / 3)`
          : 'إصلاح الجدار بالطوب الجديد'
      return { id: 'craftsman-bricks', label, completed: false as const }
    }
    if (next === 'worker-textiles' && this.state.workerBriefed && !this.state.clothCompleted && this.near(this.loomStation)) {
      const label = !this.state.loomPrepared
        ? 'تجهيز خيوط السدى على النول'
        : this.state.textilePasses < 3
          ? `تمرير خيط الكتان (${this.state.textilePasses} / 3)`
          : 'إنهاء نسج قطعة القماش'
      return { id: 'worker-textiles', label, completed: false as const }
    }
    return undefined
  }

  private pharaohLabel(): string {
    return this.state.unfinishedRecordCollected ? 'قدّم السجل للفرعون' : 'استمع إلى شرح الفرعون عن الطبقة الأولى'
  }

  private vizierLabel(): string {
    return this.state.grainRecordsCorrected ? 'أبلغ الوزير بتصحيح السجلات' : 'افحص مخازن الغلال وسجلاتها'
  }

  private craftsmanLabel(): string {
    return this.state.buildingRepaired ? 'أبلغ الحرفي بإتمام الإصلاح' : 'اخلط الطين واضغط الطوب وأصلح الجدار'
  }

  private workerLabel(): string {
    return this.state.clothCompleted ? 'أبلغ العامل بإتمام النسيج' : 'جهّز النول ومرّر خيط الكتان'
  }

  private addShadowed(obj: THREE.Object3D, castShadow = true, receiveShadow = true): void {
    obj.traverse(child => {
      if ((child as THREE.Mesh).isMesh) {
        child.castShadow = castShadow && !child.userData.noCastShadow
        child.receiveShadow = receiveShadow
      }
    })
    this.scene.add(obj)
  }

  private buildSettlement(): void {
    const { mats, geo } = this.visualRes
    const horizonCrowns = buildDesertHorizon(this.visualRes, this.scene)
    this.palmCrowns.push(...horizonCrowns)

    // Flagstone streets & central plazas rendered seamlessly from shared layout metadata.
    // Distinct top elevations (0.003..0.028) prevent overlap z-fighting while bottoms seat cleanly below outerSand (-0.05).
    const streetTopById: Record<string, number> = {
      'central-avenue': 0.028,
      'admin-boulevard': 0.023,
      'palace-walk': 0.017,
      'residential-lane': 0.013,
      'artisan-lane': 0.009,
    }
    const roadHeight = 0.1
    const streetTile = 2.6
    for (const seg of KINGDOM_STREETS) {
      for (let i = 0; i < seg.points.length - 1; i += 1) {
        const [x1, z1] = seg.points[i]
        const [x2, z2] = seg.points[i + 1]
        const len = Math.hypot(x2 - x1, z2 - z1)
        const roadLen = len + seg.width * 0.45
        const roadGeo = applyTiledBoxUv(
          new THREE.BoxGeometry(seg.width, roadHeight, roadLen),
          seg.width,
          roadHeight,
          roadLen,
          streetTile,
          streetTile,
        )
        this.visualRes.geometries.push(roadGeo)
        const road = new THREE.Mesh(roadGeo, mats.streetStone)
        const topY = (streetTopById[seg.id] ?? 0.015) - i * 0.003
        road.position.set((x1 + x2) * 0.5, topY - roadHeight * 0.5, (z1 + z2) * 0.5)
        road.rotation.y = Math.atan2(x2 - x1, z2 - z1)
        road.castShadow = false
        road.receiveShadow = true
        this.scene.add(road)
      }
    }

    // Ceremonial plazas under Pharaoh (18, 13) & Vizier (5, -3) — top at 0.048 (2.0 cm above highest street, flush under NPC plinths at 0.05)
    const plazaHeight = 0.1
    for (const [px, pz, w, d] of [
      [18, 11.5, 9.2, 8.2],
      [5, -3.5, 8.6, 7.6],
      [-13, 8.5, 6.2, 5.2],
    ] as const) {
      const plaza = new THREE.Mesh(geo.box, mats.courtyardPaving)
      plaza.scale.set(w, plazaHeight, d)
      plaza.position.set(px, 0.048 - plazaHeight * 0.5, pz)
      plaza.castShadow = false
      plaza.receiveShadow = true
      this.scene.add(plaza)
    }

    // Build all social-class-differentiated residences, workshops, administrative halls & palace
    for (const st of KINGDOM_STRUCTURES) {
      if (st.kind === 'ordinary-home') {
        const doorSide = st.id === 'hut-w-worker' ? 'e' : 'n'
        this.addShadowed(buildOrdinaryHome(this.visualRes, this.colliders, st.x, st.z, st.w, st.d, doorSide))
      } else if (st.kind === 'middle-home') {
        const doorSide = st.id === 'middle-home-w' ? 'e' : 'n'
        this.addShadowed(buildMiddleHome(this.visualRes, this.colliders, st.x, st.z, st.w, st.d, doorSide))
      } else if (st.kind === 'wealthy-estate') {
        this.addShadowed(buildWealthyEstate(this.visualRes, this.colliders, st.x, st.z, st.w, st.d, 'n'))
      } else if (st.kind === 'palace') {
        this.addShadowed(buildRoyalPalace(this.visualRes, this.colliders, st.x, st.z))
      }
    }

    // Governor Office (open portico centered at (-18, -12))
    const officeBuild = buildGovernorOffice(this.visualRes, this.colliders, this.office.x, this.office.z)
    this.officeScrollProp = officeBuild.scrollProp
    this.addShadowed(officeBuild.group)

    // Illuminated Royal Narmer Pedestal in front of the Royal Palace at (16.5, 0, -1.0)
    const pedestal = new THREE.Group()
    pedestal.name = 'Narmer Palette Royal Pedestal'
    pedestal.position.set(16.5, 0, -1.0)
    const stepBase = noShadow(new THREE.Mesh(geo.box, mats.limestone))
    stepBase.scale.set(1.06, 0.18, 1.06)
    stepBase.position.y = 0.09
    const shaft = new THREE.Mesh(geo.box, mats.limestoneTrim)
    shaft.scale.set(0.68, 0.78, 0.68)
    shaft.position.y = 0.57
    const lapisBand = noShadow(new THREE.Mesh(geo.box, mats.lapis))
    lapisBand.scale.set(0.74, 0.11, 0.74)
    lapisBand.position.y = 0.94
    const goldCap = noShadow(new THREE.Mesh(geo.box, mats.gold))
    goldCap.scale.set(0.84, 0.08, 0.84)
    goldCap.position.y = 1.04
    const haloMat = new THREE.MeshStandardMaterial({
      color: '#ffdf88',
      emissive: '#d89b2c',
      emissiveIntensity: 0.9,
      roughness: 0.25,
      metalness: 0.6,
    })
    this.visualRes.materials.push(haloMat)
    this.palettePedestalGlow = noShadow(new THREE.Mesh(new THREE.RingGeometry(0.32, 0.44, 24), haloMat))
    this.palettePedestalGlow.rotation.x = -Math.PI / 2
    this.palettePedestalGlow.position.y = 1.088
    pedestal.add(stepBase, shaft, lapisBand, goldCap, this.palettePedestalGlow)
    this.addShadowed(pedestal)
    this.colliders.push({ x: 16.5, z: -1.0, hx: 0.44, hz: 0.44, cos: 1, sin: 0 })

    this.palettePedestalLight = new THREE.PointLight('#ffcf6d', 2.2, 10.5, 1.6)
    this.palettePedestalLight.position.set(16.5, 2.35, -1.0)
    this.scene.add(this.palettePedestalLight)

    // Prominent 3D carved schist-stone & gold Narmer fragment atop the pedestal (replaced with GLB fragment once loaded)
    this.palettePieceProp = new THREE.Group()
    this.palettePieceProp.name = 'Physical Narmer Palette fragment from existing model'
    this.palettePieceProp.position.set(16.5, 1.24, -1.0)
    const fallbackGroup = new THREE.Group()
    fallbackGroup.name = 'Narmer Palette procedural stone fragment'
    const slabMat = new THREE.MeshStandardMaterial({ color: '#4c5250', roughness: 0.65, metalness: 0.14 })
    this.visualRes.materials.push(slabMat)
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.84, 0.14), slabMat)
    slab.position.y = 0.42
    slab.rotation.z = 0.06
    const rimGold = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 0.155), mats.gold)
    rimGold.position.set(-0.27, 0.42, 0)
    rimGold.rotation.z = 0.06
    const emblem = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.16, 14), mats.gold)
    emblem.rotation.x = Math.PI / 2
    emblem.position.set(0.06, 0.5, 0)
    fallbackGroup.add(slab, rimGold, emblem)
    this.palettePieceProp.add(fallbackGroup)
    this.palettePieceProp.rotation.y = Math.PI * 0.5
    this.addShadowed(this.palettePieceProp)

    // State Granary (3 domed silos around (5, -13))
    const granaryBuild = buildStateGranary(this.visualRes, this.colliders, this.grainStore.x, this.grainStore.z)
    this.granaryBins = granaryBuild.binIndicators
    this.granaryLedger = granaryBuild.ledgerScroll
    this.addShadowed(granaryBuild.group)

    // Brickmaker Courtyard at (-13, 2)
    this.brickWorkshopVisuals = buildBrickWorkshop(this.visualRes, this.colliders, this.brickStation.x, this.brickStation.z)
    this.addShadowed(this.brickWorkshopVisuals.group)

    // Weaving Hall at (-22, -13)
    this.weavingVisuals = buildWeavingHall(this.visualRes, this.colliders, this.loomStation.x, this.loomStation.z)
    this.addShadowed(this.weavingVisuals.group)

    // District identity props: static, shadow-free, and intentionally collider-free.
    this.addShadowed(buildKingdomDistrictStory(this.visualRes), false, false)

    // Settlement date palms & inhabited street amphorae/baskets/carts
    const palmSpots: ReadonlyArray<readonly [number, number, number]> = [
      [-24, 15.5, 5.6],
      [-9, 15.5, 6.2],
      [2.5, 16, 6.5],
      [14.0, 17.5, 6.8],
      [14, -7.5, 7.1],
      [-10.5, -14.5, 6.0],
      [-28, -2, 5.9],
      [-3.5, -24, 6.4],
      [3.5, -24, 6.4],
    ]
    palmSpots.forEach(([px, pz, h], idx) => {
      const palm = buildDatePalm(this.visualRes, h, idx)
      palm.position.set(px, 0, pz)
      this.addShadowed(palm)
      this.colliders.push({ x: px, z: pz, hx: 0.35, hz: 0.35, cos: 1, sin: 0 })
    })

    // Inhabited village street props (amphorae, baskets, sacks, lamp braziers along avenues)
    const propClusters: ReadonlyArray<readonly [number, number]> = [
      [-2.8, 16],
      [2.8, 16],
      [-2.8, 2],
      [2.8, 2],
      [-2.8, -11],
      [2.8, -11],
      [13, 9],
      [-16, 12],
    ]
    const brazierPedGeo = geo.cyl(0.28, 0.34, 8)
    const brazierBowlGeo = geo.cyl(0.32, 0.18, 10)
    const emberSphereGeo = geo.sphere(8, 6)
    for (const [cx, cz] of propClusters) {
      const cluster = new THREE.Group()
      cluster.position.set(cx, 0, cz)
      const pedestal = new THREE.Mesh(brazierPedGeo.geometry, mats.limestone)
      pedestal.scale.set(brazierPedGeo.radiusScale, 0.9, brazierPedGeo.radiusScale)
      pedestal.position.y = 0.45
      const bowl = noShadow(new THREE.Mesh(brazierBowlGeo.geometry, mats.bronze))
      bowl.scale.set(brazierBowlGeo.radiusScale, 0.22, brazierBowlGeo.radiusScale)
      bowl.position.y = 0.96
      const glow = noShadow(new THREE.Mesh(emberSphereGeo, mats.ember))
      glow.scale.setScalar(0.16)
      glow.position.y = 1.08
      const jar = buildAmphora(mats.terracotta, 0.85, this.visualRes)
      jar.position.set(cx < 0 ? -0.55 : 0.55, 0, 0.35)
      const basket = buildWickerBasket(mats.wicker, mats.strawDry, 0.28, 0.26, this.visualRes)
      basket.position.set(cx < 0 ? -0.45 : 0.45, 0, -0.4)
      cluster.add(pedestal, bowl, glow, jar, basket)
      this.addShadowed(cluster)
      this.colliders.push({ x: cx, z: cz, hx: 0.42, hz: 0.42, cos: 1, sin: 0 })
    }

    // Extra market crates near Vizier plaza
    const sackCluster = new THREE.Group()
    sackCluster.position.set(8.2, 0, -4.5)
    for (let i = 0; i < 3; i += 1) {
      const sack = buildGrainSack(mats.linenRaw, mats.wicker, 0.4, 0.54, 0.34, this.visualRes)
      sack.position.set((i - 1) * 0.48, 0, (i % 2) * 0.28)
      sackCluster.add(sack)
    }
    this.addShadowed(sackCluster)
    this.colliders.push({ x: 8.2, z: -4.5, hx: 0.9, hz: 0.55, cos: 1, sin: 0 })

    // Outer perimeter stone boundary bollards
    for (const x of [-35.5, 35.5]) this.colliders.push({ x, z: -1, hx: 1, hz: 34, cos: 1, sin: 0 })
    for (const z of [-34, 32]) this.colliders.push({ x: 0, z, hx: 38, hz: 1, cos: 1, sin: 0 })

    // Include the settlement and estate palms as well as the perimeter palms, without duplicates.
    const registeredCrowns = new Set(this.palmCrowns)
    this.scene.traverse(object => {
      if (object.name === 'KingdomPalmCrown' && !registeredCrowns.has(object as THREE.Group)) {
        this.palmCrowns.push(object as THREE.Group)
      }
    })
  }

  private buildAmbientDust(): void {
    const count = 28
    const positions = new Float32Array(count * 3)
    this.ambientDustPhases = new Float32Array(count)
    for (let i = 0; i < count; i += 1) {
      const raw = Math.sin(i * 31.7 + 4.9) * 43758.5453
      const phase = raw - Math.floor(raw)
      this.ambientDustPhases[i] = phase * Math.PI * 2
      const angle = (i / count) * Math.PI * 2 + phase * 0.18
      const radius = 25 + (i % 6) * 2.25
      const offset = i * 3
      positions[offset] = Math.cos(angle) * radius
      positions[offset + 1] = 0.28 + (i % 5) * 0.24
      positions[offset + 2] = Math.sin(angle) * radius * 0.82
    }
    this.ambientDustBase = positions.slice()

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    const material = new THREE.PointsMaterial({
      color: '#f3d9b1',
      size: 0.14,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    })
    const dust = new THREE.Points(geometry, material)
    dust.name = 'KingdomDesertAmbientDust'
    dust.frustumCulled = false
    this.visualRes.geometries.push(geometry)
    this.visualRes.materials.push(material)
    this.ambientDust = dust
    this.scene.add(dust)
  }

  private buildCharacters(): void {
    const npcDefs: ReadonlyArray<{
      role: 'pharaoh' | 'vizier' | 'craftsman' | 'worker'
      pos: THREE.Vector3
      yaw: number
    }> = [
      { role: 'pharaoh', pos: this.npcPositions.pharaoh, yaw: -Math.PI * 0.65 },
      { role: 'vizier', pos: this.npcPositions.vizier, yaw: -Math.PI * 0.15 },
      { role: 'craftsman', pos: this.npcPositions.craftsman, yaw: Math.PI * 0.18 },
      { role: 'worker', pos: this.npcPositions.worker, yaw: Math.PI * 0.35 },
    ]
    for (const def of npcDefs) {
      const rig = buildKingdomNpc(this.visualRes, def.role)
      rig.root.position.copy(def.pos)
      rig.root.rotation.y = def.yaw
      rig.baseYaw = def.yaw
      this.addShadowed(rig.root)
      this.npcRigs.push(rig)
      this.colliders.push({ x: def.pos.x, z: def.pos.z, hx: 0.42, hz: 0.42, cos: 1, sin: 0 })
    }

    const stationEntries: ReadonlyArray<[string, THREE.Vector3]> = [
      ['kingdom-evidence-marker', this.office],
      ['grain-station-marker', this.grainStore],
      ['brick-station-marker', this.brickStation],
      ['loom-station-marker', this.loomStation],
    ]
    for (const [name, p] of stationEntries) {
      const ringMat = new THREE.MeshStandardMaterial({
        color: '#e5b84b',
        emissive: '#a6741e',
        emissiveIntensity: 0.75,
        roughness: 0.38,
        metalness: 0.55,
      })
      this.visualRes.materials.push(ringMat)
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.58, 20), ringMat)
      ring.rotation.x = -Math.PI / 2
      ring.position.set(p.x, 0.065, p.z)
      ring.name = name
      this.scene.add(ring)
      this.stationRings.set(name, ring)
    }
  }

  private buildReturnGateway(): void {
    const { mats, geo } = this.visualRes
    const root = new THREE.Group()
    root.name = 'Kingdom Return Pylon Gateway'
    root.position.set(0, 0, -30)

    // Monumental Egyptian sandstone/limestone pylons flanking the return portal
    const pylonGeo = geo.cyl(1.15, 1.5, 4)
    const gateBrazierGeo = geo.cyl(0.28, 0.34, 8)
    const emberGeo = geo.sphere(8, 6)
    for (const sx of [-3.2, 3.2]) {
      const pylon = new THREE.Mesh(pylonGeo.geometry, mats.limestone)
      pylon.rotation.y = Math.PI / 4
      pylon.scale.set(1.05 * pylonGeo.radiusScale, 5.6, 0.75 * pylonGeo.radiusScale)
      pylon.position.set(sx, 2.8, 0)
      const cornice = new THREE.Mesh(geo.box, mats.palaceFrieze)
      cornice.scale.set(2.35, 0.42, 1.65)
      cornice.position.set(sx, 5.75, 0)
      const brazier = new THREE.Mesh(gateBrazierGeo.geometry, mats.bronze)
      brazier.scale.set(gateBrazierGeo.radiusScale, 0.85, gateBrazierGeo.radiusScale)
      brazier.position.set(sx * 0.85, 0.425, 1.35)
      const ember = noShadow(new THREE.Mesh(emberGeo, mats.ember))
      ember.scale.setScalar(0.18)
      ember.position.set(sx * 0.85, 0.92, 1.35)
      root.add(pylon, cornice, brazier, ember)
    }

    // Architrave lintel & winged solar disc emblem
    const lintel = new THREE.Mesh(geo.box, mats.limestoneTrim)
    lintel.scale.set(8.8, 0.95, 1.55)
    lintel.position.set(0, 5.3, 0)
    const frieze = new THREE.Mesh(geo.box, mats.palaceFrieze)
    frieze.scale.set(9.0, 0.44, 1.65)
    frieze.position.set(0, 5.95, 0)
    const sunDiscGeo = geo.cyl(0.36, 0.36, 16)
    const sunDisc = noShadow(new THREE.Mesh(sunDiscGeo.geometry, mats.gold))
    sunDisc.scale.set(sunDiscGeo.radiusScale, 0.2, sunDiscGeo.radiusScale)
    sunDisc.rotation.x = Math.PI / 2
    sunDisc.position.set(0, 5.32, 0.8)
    root.add(lintel, frieze, sunDisc)

    this.returnGlow = new THREE.MeshStandardMaterial({
      color: '#2ad6c8',
      emissive: '#1ca99d',
      emissiveIntensity: 0.7,
      roughness: 0.22,
      metalness: 0.2,
      transparent: true,
      opacity: 0.85,
    })
    this.visualRes.materials.push(this.returnGlow)
    const veil = noShadow(new THREE.Mesh(geo.box, this.returnGlow))
    veil.scale.set(3.2, 4.5, 0.14)
    veil.position.set(0, 2.25, -0.1)

    this.returnBarrier = new THREE.Mesh(geo.box, mats.bronze)
    this.returnBarrier.scale.set(3.1, 4.4, 0.22)
    this.returnBarrier.position.set(0, 2.2, 0.12)
    root.add(veil, this.returnBarrier)

    this.addShadowed(root)
    this.colliders.push({ x: -3.2, z: -30, hx: 1.25, hz: 0.95, cos: 1, sin: 0 })
    this.colliders.push({ x: 3.2, z: -30, hx: 1.25, hz: 0.95, cos: 1, sin: 0 })
    this.returnCollider = { x: 0, z: -30, hx: 4, hz: 0.55, cos: 1, sin: 0 }
    this.colliders.push(this.returnCollider)
  }

  private async loadPalettePieceModel(): Promise<void> {
    if (typeof window === 'undefined') return
    let importedScene: THREE.Group | null = null
    let attached = false

    try {
      const baseUrl = new URL(import.meta.env.BASE_URL, window.location.href)
      const modelUrl = new URL('models/narmer-palette/narmer-palette.glb', baseUrl).href
      importedScene = await parseGlbFromUrl(modelUrl, this.renderer.maxModelTextureSize)
      if (!importedScene) return

      // A world can be exited while the GLB is downloading or decoding.
      if (this.disposed) {
        disposeImportedModelResources(importedScene)
        return
      }

      const fragment = normalizeModelTemplate(importedScene, {
        name: 'Narmer Palette missing fragment model',
        targetHeight: 1.35,
        maxFootprintX: 1.2,
        maxFootprintZ: 0.8,
        localYawOffset: Math.PI,
        castShadow: this.renderer.quality !== 'low',
      })
      extractNarmerMissingSectionFragment(fragment, 1.35)
      fragment.updateMatrixWorld(true)
      const fragmentBounds = new THREE.Box3().setFromObject(fragment)
      const fragmentCenter = fragmentBounds.getCenter(new THREE.Vector3())
      fragment.position.x -= fragmentCenter.x
      fragment.position.y -= fragmentBounds.min.y
      fragment.position.z -= fragmentCenter.z
      fragment.rotation.y = 0

      // Keep the procedural fallback in the scene graph for clean disposal, but hide it once the real model is ready.
      const fallback = this.palettePieceProp.getObjectByName('Narmer Palette procedural stone fragment')
      if (fallback) fallback.visible = false
      this.palettePieceProp.add(fragment)
      attached = true

      // Geometry is disposed by the world's scene traversal; the GLB owns its own materials and textures.
      this.disposables.push({ dispose: () => disposeImportedModelResources(fragment, false) })
      this.applyVisualState()
    } catch (error) {
      if (importedScene && !attached) disposeImportedModelResources(importedScene)
      console.warn('Could not load the Narmer Palette fragment model:', error)
    }
  }

  private applyVisualState(): void {
    const next = KINGDOM_MISSION_IDS.find(id => !this.missions.has(id))
    const evidenceMarker = this.stationRings.get('kingdom-evidence-marker')
    if (evidenceMarker) evidenceMarker.visible = !this.collected.has(KINGDOM_EVIDENCE.id)

    if (this.officeScrollProp) {
      this.officeScrollProp.visible = !this.collected.has(KINGDOM_EVIDENCE.id)
    }
    if (this.palettePieceProp) {
      this.palettePieceProp.visible = !this.state.palettePieceCollected || Boolean(this.palettePickupAnim)
    }

    const grainRing = this.stationRings.get('grain-station-marker')
    if (grainRing) grainRing.visible = next === 'vizier-grain' && this.state.grainStoreVisited && !this.state.grainRecordsCorrected

    const brickRing = this.stationRings.get('brick-station-marker')
    if (brickRing) brickRing.visible = next === 'craftsman-bricks' && this.state.craftsmanBriefed && !this.state.buildingRepaired

    const loomRing = this.stationRings.get('loom-station-marker')
    if (loomRing) loomRing.visible = next === 'worker-textiles' && this.state.workerBriefed && !this.state.clothCompleted

    this.granaryBins.forEach((seal, idx) => {
      seal.material = idx < this.state.grainBinsChecked ? this.visualRes.mats.turquoise : this.visualRes.mats.crimsonBanner
    })
    if (this.granaryLedger) {
      this.granaryLedger.material = this.state.grainRecordsCorrected ? this.visualRes.mats.turquoise : this.visualRes.mats.scroll
    }

    if (this.brickWorkshopVisuals) {
      this.brickWorkshopVisuals.clayMix.material = this.state.brickMixPrepared ? this.visualRes.mats.clayWet : this.visualRes.mats.mudbrickRaw
      this.brickWorkshopVisuals.bricks.forEach((brick, idx) => {
        brick.visible = idx < this.state.bricksPressed
      })
      this.brickWorkshopVisuals.wallDamaged.visible = !this.state.buildingRepaired
      this.brickWorkshopVisuals.wallRepaired.visible = this.state.buildingRepaired
    }

    if (this.weavingVisuals) {
      this.weavingVisuals.warpThreads.visible = this.state.loomPrepared || this.state.textilePasses > 0 || this.state.clothCompleted
      this.weavingVisuals.clothStrips.forEach((strip, idx) => {
        strip.visible = this.state.clothCompleted || idx < this.state.textilePasses
      })
    }

    if (this.returnBarrier) {
      this.returnBarrier.visible = !this.returnOpen
    }
  }
}
