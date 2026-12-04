import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { Input } from '../engine/input'
import type { Renderer } from '../engine/renderer'

export type CameraMode = 'first' | 'third'
export type EvidenceId = 'record-fragment' | 'royal-seal' | 'missing-cartouche'

export type EvidenceRecord = {
  id: EvidenceId
  title: string
  location: string
  description: string
  clue: string
  fictionalNote: string
  position: THREE.Vector3
}

export const EVIDENCE: EvidenceRecord[] = [
  {
    id: 'record-fragment',
    title: 'السجل الناقص',
    location: 'منصة الأدلة المركزية',
    description: 'يستقر لوح من البازلت المشقوق أسفل خرطوش ذهبي مختوم. وقد أُزيل سطره الأخير عمدًا، ليترك مدخلًا أرشيفيًا متخيّلًا دون خاتمة.',
    clue: 'يشير السطر المفقود إلى ثلاث وجهات: الأرض، والاقتصاد، والمملكة.',
    fictionalNote: 'قطعة تحقيق متخيّلة — وليست اكتشافًا تاريخيًا حقيقيًا.',
    position: new THREE.Vector3(0, 3.35, -1.2),
  },
  {
    id: 'royal-seal',
    title: 'الختم الملكي المنقول',
    location: 'ساحة التماثيل',
    description: 'وُضع ختم من اللازورد والبرونز مقلوبًا على وجهه بجانب التمثالين الجالسين. ويحمل ظهره نمط الخرطوش المكسور نفسه الموجود على لوح المنصة.',
    clue: 'فُهرس الختم لموكب ملكي لم يصل قط إلى مدخل الأرشيف.',
    fictionalNote: 'قطعة تحقيق متخيّلة — تاريخها ينتمي إلى هذه اللعبة وحدها.',
    position: new THREE.Vector3(-10.9, 1.55, 1.2),
  },
  {
    id: 'missing-cartouche',
    title: 'الخرطوش المفقود',
    location: 'قاعة النقوش الهيروغليفية',
    description: 'يقطع تجويف ضحل شريطًا متواصلًا من النقوش البارزة. وتصف الرموز المحيطة اسمًا غائبًا دون أن تشير إلى شخصية تاريخية حقيقية.',
    clue: 'يحاذي التجويف الفارغ البوابات الثلاث المختومة في أقصى القاعة.',
    fictionalNote: 'قطعة تحقيق متخيّلة — وليست ترجمة لنقش أثري حقيقي.',
    position: new THREE.Vector3(20.9, 5.1, -2.4),
  },
]

const modelModules = import.meta.glob('/assets/models/*.glb', { eager: true, query: '?url', import: 'default' }) as Record<string, string>

const glyphs = ['eye', 'reed', 'ankh', 'bird', 'lotus', 'sun', 'reed', 'eye', 'bird', 'ankh', 'lotus', 'sun'] as const

// The procedural explorer is authored facing -Z. Keep the logical player heading independent
// from the visual's local forward axis so future GLBs can be normalized at load time as well.
const EXPLORER_LOCAL_FORWARD_OFFSET = Math.PI

type ArchiveOptions = {
  initialCollected: EvidenceId[]
  onCharacterStatus?: (status: string) => void
}

type ExplorerState = 'idle' | 'walk' | 'run' | 'jump'

export type BoxCollider = {
  x: number
  z: number
  hx: number
  hz: number
  cos: number
  sin: number
}

export const PLAYER_COLLISION_RADIUS = 0.38
export const ARCHIVE_ROOM_BOUNDS = { minX: -21.3, maxX: 21.3, minZ: -12.6, maxZ: 13.1 } as const

export function resolveCircleBoxCollisions(
  pos: { x: number; z: number },
  radius: number,
  colliders: readonly BoxCollider[],
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number } = ARCHIVE_ROOM_BOUNDS,
): void {
  for (let pass = 0; pass < 4; pass += 1) {
    let moved = false
    for (const box of colliders) {
      const dx = pos.x - box.x
      const dz = pos.z - box.z
      const lx = dx * box.cos - dz * box.sin
      const lz = dx * box.sin + dz * box.cos
      const clx = THREE.MathUtils.clamp(lx, -box.hx, box.hx)
      const clz = THREE.MathUtils.clamp(lz, -box.hz, box.hz)
      const ox = lx - clx
      const oz = lz - clz
      const distSq = ox * ox + oz * oz
      if (distSq >= radius * radius) continue

      let pushLocalX = 0
      let pushLocalZ = 0
      if (distSq > 1e-10) {
        const dist = Math.sqrt(distSq)
        const push = radius - dist
        pushLocalX = (ox / dist) * push
        pushLocalZ = (oz / dist) * push
      } else {
        const penX = box.hx - Math.abs(lx)
        const penZ = box.hz - Math.abs(lz)
        if (penX < penZ) pushLocalX = (lx >= 0 ? 1 : -1) * (penX + radius)
        else pushLocalZ = (lz >= 0 ? 1 : -1) * (penZ + radius)
      }

      pos.x += pushLocalX * box.cos + pushLocalZ * box.sin
      pos.z += -pushLocalX * box.sin + pushLocalZ * box.cos
      moved = true
    }

    const clampedX = THREE.MathUtils.clamp(pos.x, bounds.minX, bounds.maxX)
    const clampedZ = THREE.MathUtils.clamp(pos.z, bounds.minZ, bounds.maxZ)
    if (clampedX !== pos.x || clampedZ !== pos.z) {
      pos.x = clampedX
      pos.z = clampedZ
      moved = true
    }

    if (!moved) break
  }
}

export class ArchiveScene {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(54, 1, 0.1, 180)
  private readonly sandstone: THREE.MeshStandardMaterial
  private readonly sandstoneLight: THREE.MeshStandardMaterial
  private readonly sandstoneDark: THREE.MeshStandardMaterial
  private readonly basalt: THREE.MeshStandardMaterial
  private readonly bronze: THREE.MeshStandardMaterial
  private readonly lapis: THREE.MeshStandardMaterial
  private readonly gold: THREE.MeshStandardMaterial
  private readonly torchFlames: THREE.Mesh[] = []
  private readonly torches: THREE.PointLight[] = []
  private readonly player = new THREE.Group()
  private readonly playerVisual = new THREE.Group()
  private readonly playerShadow: THREE.Mesh
  private readonly evidenceMarkers = new Map<EvidenceId, THREE.Group>()
  private readonly collected = new Set<EvidenceId>()
  private readonly interactableById = new Map<EvidenceId, EvidenceRecord>()
  private readonly colliders: BoxCollider[] = []
  private readonly tempForward = new THREE.Vector3()
  private readonly tempRight = new THREE.Vector3()
  private readonly tempMove = new THREE.Vector3()
  private readonly tempTarget = new THREE.Vector3()
  private readonly tempCamera = new THREE.Vector3()
  private readonly gltfLoader = new GLTFLoader()
  private explorerMixer?: THREE.AnimationMixer
  private explorerActions: Partial<Record<ExplorerState, THREE.AnimationAction>> = {}
  private explorerState: ExplorerState = 'idle'
  private readonly options: ArchiveOptions
  private elapsed = 0
  private yaw = Math.PI
  private pitch = -0.06
  private verticalVelocity = 0
  private grounded = true
  private cameraMode: CameraMode = 'first'
  private inputLocked = false

  constructor(private readonly renderer: Renderer, private readonly input: Input, options: ArchiveOptions) {
    this.options = options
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
    this.basalt = new THREE.MeshStandardMaterial({ color: '#161514', roughness: 0.78, metalness: 0.12 })
    this.bronze = new THREE.MeshStandardMaterial({ color: '#5f432b', roughness: 0.58, metalness: 0.66 })
    this.lapis = new THREE.MeshStandardMaterial({ color: '#31516a', roughness: 0.72, metalness: 0.08 })
    this.gold = new THREE.MeshStandardMaterial({ color: '#b9873f', roughness: 0.5, metalness: 0.72 })

    this.scene.background = new THREE.Color('#201912')
    this.scene.fog = new THREE.Fog('#30241a', 30, 92)
    this.scene.add(new THREE.HemisphereLight('#f7ddba', '#211711', 1.35))

    const sun = new THREE.DirectionalLight('#ffe1ad', 3.4)
    sun.position.set(-25, 34, 18)
    sun.castShadow = true
    sun.shadow.mapSize.set(renderer.shadowMapSize, renderer.shadowMapSize)
    sun.shadow.camera.left = -34
    sun.shadow.camera.right = 34
    sun.shadow.camera.top = 30
    sun.shadow.camera.bottom = -22
    sun.shadow.camera.near = 1
    sun.shadow.camera.far = 110
    sun.shadow.bias = -0.00025
    sun.shadow.normalBias = 0.035
    this.scene.add(sun, sun.target)

    this.scene.add(this.buildRoom())
    this.buildEntrance()
    this.buildColumns()
    this.buildPedestal()
    this.buildStatueCourt()
    this.buildReliefGallery()
    this.buildArtifacts()
    this.buildFutureGateways()
    this.buildTorches()

    this.player.position.set(0, 0, 11.2)
    this.player.name = 'Explorer logical root'
    this.player.add(this.playerVisual)
    this.playerShadow = new THREE.Mesh(new THREE.CircleGeometry(0.48, 20), new THREE.MeshBasicMaterial({ color: '#17100c', transparent: true, opacity: 0.28, depthWrite: false }))
    this.playerShadow.rotation.x = -Math.PI / 2
    this.playerShadow.position.y = 0.025
    this.player.add(this.playerShadow)
    this.scene.add(this.player)
    this.buildFallbackExplorer()
    this.registerEvidence()
    this.setCameraMode('first')
    void this.loadExplorer()
  }

  get cameraModeLabel(): string { return this.cameraMode === 'first' ? 'منظور الشخص الأول' : 'منظور الشخص الثالث' }
  get progressCount(): number { return this.collected.size }
  get progressComplete(): boolean { return this.collected.size === EVIDENCE.length }
  get collectedIds(): EvidenceId[] { return [...this.collected] }

  setInputLocked(locked: boolean): void { this.inputLocked = locked }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode
    if (mode === 'first') this.playerVisual.visible = false
    else this.playerVisual.visible = true
  }

  toggleCameraMode(): CameraMode {
    this.setCameraMode(this.cameraMode === 'first' ? 'third' : 'first')
    return this.cameraMode
  }

  getObjective(): string {
    if (this.progressComplete) return 'اكتملت إعادة بناء السجل المتخيّل. ثلاث بوابات مختومة بانتظار الفصول القادمة.'
    if (!this.collected.has('record-fragment')) return 'ادخل الأرشيف واعثر على السجل الناقص عند المنصة المركزية.'
    if (!this.collected.has('royal-seal')) return 'تفقّد ساحة التماثيل بحثًا عن الختم الملكي المنقول.'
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

  getEvidence(id: EvidenceId): EvidenceRecord | undefined {
    return this.interactableById.get(id)
  }

  consumeInteraction(): EvidenceRecord | undefined {
    if (!this.input.consume('interact') && !this.input.consume('dash')) return undefined
    return this.getNearbyEvidence()
  }

  isEvidenceCollected(id: EvidenceId): boolean { return this.collected.has(id) }

  collectEvidence(id: EvidenceId): boolean {
    if (this.collected.has(id)) return false
    this.collected.add(id)
    const marker = this.evidenceMarkers.get(id)
    if (marker) marker.visible = false
    return true
  }

  getMapState(): { x: number; z: number; cameraMode: CameraMode; progress: number; total: number } {
    return {
      x: THREE.MathUtils.clamp((this.player.position.x + 22) / 44, 0, 1),
      z: THREE.MathUtils.clamp((this.player.position.z + 14) / 28, 0, 1),
      cameraMode: this.cameraMode,
      progress: this.progressCount,
      total: EVIDENCE.length,
    }
  }

  step(dt: number): void {
    this.elapsed += dt
    const look = this.input.takeLook()
    if (!this.inputLocked) {
      this.yaw -= look.x
      // Pointer movementY is positive when the mouse moves down. A positive pitch looks down,
      // therefore subtracting the input makes mouse-up look up and mouse-down look down.
      this.pitch = THREE.MathUtils.clamp(this.pitch - look.y, -0.78, 0.68)
      this.movePlayer(dt)
    }
    this.updateCamera(dt)
    this.updateExplorer(dt)
    this.updateWorld(dt)
  }

  render(): void { this.renderer.render(this.scene, this.camera) }

  private movePlayer(dt: number): void {
    const moveLength = Math.hypot(this.input.move.x, this.input.move.y)
    const moving = moveLength > 0.02
    const sprinting = this.input.held('sprint') && moving
    const speed = sprinting ? 7.4 : 4.2

    this.tempForward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw))
    // This is the camera screen-right basis for the scene's +Z-forward yaw convention.
    // At the default heading (yaw = PI), screen-right is +X, so A is -X and D is +X.
    this.tempRight.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw))
    this.tempMove.set(0, 0, 0)
    this.tempMove.addScaledVector(this.tempForward, this.input.move.y * speed * dt)
    this.tempMove.addScaledVector(this.tempRight, this.input.move.x * speed * dt)
    this.player.position.x += this.tempMove.x
    this.player.position.z += this.tempMove.z
    this.resolveCollisions()

    if (this.input.consume('jump') && this.grounded) {
      this.verticalVelocity = 6.3
      this.grounded = false
    }
    this.verticalVelocity -= 17.5 * dt
    this.player.position.y += this.verticalVelocity * dt
    if (this.player.position.y <= 0) {
      this.player.position.y = 0
      this.verticalVelocity = 0
      this.grounded = true
    }

    if (moving) {
      const travelYaw = Math.atan2(this.tempMove.x, this.tempMove.z)
      // The explorer visual faces -Z at local rotation zero. Offset the logical travel heading
      // once so the character faces its movement direction instead of walking backwards.
      const visualYaw = travelYaw - EXPLORER_LOCAL_FORWARD_OFFSET
      this.player.rotation.y = THREE.MathUtils.damp(this.player.rotation.y, visualYaw, 10, dt)
    }
    this.player.userData.moving = moving
    this.player.userData.sprinting = sprinting
  }

  private resolveCollisions(): void {
    resolveCircleBoxCollisions(this.player.position, PLAYER_COLLISION_RADIUS, this.colliders, ARCHIVE_ROOM_BOUNDS)
  }

  private addCollider(x: number, z: number, hx: number, hz: number, rotationY = 0): void {
    this.colliders.push({
      x,
      z,
      hx,
      hz,
      cos: Math.cos(rotationY),
      sin: Math.sin(rotationY),
    })
  }

  private updateCamera(dt: number): void {
    const forward = this.tempForward.set(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch))
    if (this.cameraMode === 'first') {
      this.tempCamera.set(this.player.position.x, this.player.position.y + 1.7, this.player.position.z)
      this.camera.position.lerp(this.tempCamera, 1 - Math.pow(0.0001, dt))
      this.tempTarget.copy(this.camera.position).addScaledVector(forward, 7)
    } else {
      this.tempCamera.copy(this.player.position)
      this.tempCamera.y += 2.2
      this.tempCamera.x -= Math.sin(this.yaw) * 5.2
      this.tempCamera.z -= Math.cos(this.yaw) * 5.2
      this.camera.position.lerp(this.tempCamera, 1 - Math.pow(0.001, dt))
      this.tempTarget.set(this.player.position.x, this.player.position.y + 1.35, this.player.position.z)
      this.tempTarget.addScaledVector(forward, 1.2)
    }
    this.camera.lookAt(this.tempTarget)
  }

  private updateExplorer(dt: number): void {
    const moving = Boolean(this.player.userData.moving)
    const sprinting = Boolean(this.player.userData.sprinting)
    const state: ExplorerState = !this.grounded ? 'jump' : moving ? sprinting ? 'run' : 'walk' : 'idle'
    this.playExplorerState(state)
    const bob = moving && this.grounded ? Math.sin(this.elapsed * (sprinting ? 12 : 8)) * (sprinting ? 0.035 : 0.02) : 0
    this.playerVisual.position.y = THREE.MathUtils.damp(this.playerVisual.position.y, bob, 12, dt)
    this.explorerMixer?.update(dt)
  }

  private playExplorerState(state: ExplorerState): void {
    if (this.explorerState === state) return
    this.explorerState = state
    const next = this.explorerActions[state] ?? this.explorerActions.idle
    if (!next) return
    for (const action of Object.values(this.explorerActions)) if (action && action !== next) action.fadeOut(0.16)
    next.reset().fadeIn(0.16).play()
  }

  private updateWorld(dt: number): void {
    this.torches.forEach((light, i) => {
      const flicker = 0.92 + Math.sin(this.elapsed * 6.5 + i * 1.7) * 0.06 + Math.sin(this.elapsed * 14 + i) * 0.025
      light.intensity = 1.45 * flicker
      this.torchFlames[i].scale.y = 0.92 + flicker * 0.11
    })
    for (const [id, marker] of this.evidenceMarkers) {
      if (this.collected.has(id)) continue
      marker.rotation.y += dt * 1.2
      const pulse = 1 + Math.sin(this.elapsed * 3.2 + marker.position.x) * 0.08
      marker.scale.setScalar(pulse)
    }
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
        const scale = 3.25 / Math.max(size.y, 0.001)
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
    const cloth = this.sandstoneLight.clone()
    cloth.color.set('#b78359')
    const darkCloth = this.sandstoneDark.clone()
    const skin = this.sandstoneLight.clone()
    skin.color.set('#b77d58')
    const scarf = this.lapis.clone()
    scarf.color.set('#3d5367')
    const torso = this.rounded(0.86, 1.45, 0.52, 0.1, cloth)
    torso.position.y = 1.45
    this.playerVisual.add(torso)
    const vest = this.box(0.9, 0.76, 0.09, 0, 1.55, -0.3, darkCloth, false, false)
    this.playerVisual.add(vest)
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.78, 4, 8), darkCloth)
      leg.position.set(side * 0.22, 0.65, 0)
      this.playerVisual.add(leg)
      const boot = this.rounded(0.34, 0.22, 0.55, 0.05, this.bronze)
      boot.position.set(side * 0.22, 0.13, -0.1)
      this.playerVisual.add(boot)
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.7, 4, 8), cloth)
      arm.position.set(side * 0.57, 1.55, 0)
      arm.rotation.z = side * -0.1
      this.playerVisual.add(arm)
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), skin)
      hand.position.set(side * 0.59, 1.08, 0)
      this.playerVisual.add(hand)
    }
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.18, 10), skin)
    neck.position.y = 2.23
    this.playerVisual.add(neck)
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.33, 16, 12), skin)
    head.scale.set(0.9, 1.08, 0.9)
    head.position.y = 2.55
    this.playerVisual.add(head)
    const hood = this.rounded(0.78, 0.3, 0.72, 0.12, darkCloth)
    hood.position.set(0, 2.75, 0.02)
    this.playerVisual.add(hood)
    const scarfBand = this.box(0.72, 0.12, 0.08, 0, 2.48, -0.31, scarf, false, false)
    this.playerVisual.add(scarfBand)
    const satchel = this.rounded(0.34, 0.5, 0.16, 0.05, this.bronze)
    satchel.position.set(-0.48, 1.1, -0.16)
    satchel.rotation.z = -0.2
    this.playerVisual.add(satchel)
  }

  private buildRoom(): THREE.Group {
    const room = new THREE.Group()
    room.name = 'Monumental sandstone archive chamber'
    room.add(this.box(48, 0.6, 30, 0, -0.35, 0, this.sandstoneDark, true, true))
    room.add(this.box(48, 13, 0.9, 0, 6, -14.7, this.sandstone, true, true))
    room.add(this.box(0.9, 13, 30, -23.5, 6, 0, this.sandstone, true, true))
    room.add(this.box(0.9, 13, 30, 23.5, 6, 0, this.sandstone, true, true))
    room.add(this.box(48, 0.55, 1.2, 0, 0.5, -14.15, this.sandstoneLight, true, true))
    room.add(this.box(0.6, 0.55, 30, -23.05, 0.5, 0, this.sandstoneLight, true, true))
    room.add(this.box(0.6, 0.55, 30, 23.05, 0.5, 0, this.sandstoneLight, true, true))
    room.add(this.box(48, 0.7, 1.35, 0, 11.6, -14.05, this.sandstoneLight, true, true))
    room.add(this.box(1.35, 0.7, 30, -22.85, 11.6, 0, this.sandstoneLight, true, true))
    room.add(this.box(1.35, 0.7, 30, 22.85, 11.6, 0, this.sandstoneLight, true, true))
    for (let x = -20; x <= 20; x += 4) room.add(this.box(0.035, 0.018, 27, x, -0.049, 0, this.sandstone, false, false))
    for (let z = -12; z <= 12; z += 4) room.add(this.box(45, 0.018, 0.035, 0, -0.047, z, this.sandstone, false, false))
    return room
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
    this.scene.add(entrance)
  }

  private buildColumns(): void {
    const xs = [-19.4, -12.7, 12.7, 19.4]
    const zs = [-10.7, -2.9, 4.9, 10.6]
    for (const x of xs) for (const z of zs) this.addColumn(x, z, 1)
    for (const x of [-6.8, 6.8]) this.addColumn(x, -10.7, 0.92)
    this.scene.add(this.box(44, 0.78, 0.88, 0, 10.8, -10.6, this.sandstoneLight, true, true))
    this.scene.add(this.box(44, 0.72, 0.78, 0, 10.0, 10.55, this.sandstoneLight, true, true))
    this.scene.add(this.box(0.82, 0.78, 22, -19.4, 10.8, 0, this.sandstoneLight, true, true))
    this.scene.add(this.box(0.82, 0.78, 22, 19.4, 10.8, 0, this.sandstoneLight, true, true))
  }

  private addColumn(x: number, z: number, scale: number): void {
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
    this.scene.add(group)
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
    for (const side of [-1, 1]) for (let i = 0; i < 6; i += 1) {
      const feather = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.56 - i * 0.05, 3, 8), this.gold)
      feather.position.set(side * (0.3 + i * 0.21), 0.04 + i * 0.03, 0)
      feather.rotation.z = -side * (0.52 - i * 0.045)
      wing.add(feather)
    }
    group.add(wing)
    const tablet = this.rounded(1.22, 0.16, 0.82, 0.06, this.sandstoneLight)
    tablet.position.set(0, 2.93, -0.1)
    tablet.rotation.y = -0.08
    group.add(tablet)
    const split = this.box(0.045, 0.04, 0.72, 0, 3.04, -0.12, this.basalt, false, false)
    split.rotation.z = 0.16
    group.add(split)
    const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 12), this.gold)
    seal.rotation.x = Math.PI / 2
    seal.position.set(0.36, 3.08, -0.14)
    group.add(seal)
    group.add(this.rounded(2.2, 0.3, 2.0, 0.08, this.sandstoneLight).translateY(3.0))
    this.scene.add(group)
    this.addCollider(0, -1.2, 3.08, 2.75)
  }

  private buildStatueCourt(): void {
    const a = this.makeStatue()
    // Load the museum-quality Seated Statue of Amenhotep III GLB model
    this.gltfLoader.load(
        `${import.meta.env.BASE_URL}models/amenhotep-iii/scene.gltf`,
        (gltf) => {
            const statueModel = gltf.scene;

            // Statue A: at (-12.2, 0, 1.4), rotation.y = 0.28
            const a = statueModel.clone();
            a.position.set(-12.2, 0, 1.4);
            a.rotation.y = 0.28;
            a.traverse((mesh) => {
                mesh.castShadow = true;
                mesh.receiveShadow = true;
            });
            this.scene.add(a);

            // Statue B: at (-12.2, 0, -7.2), rotation.y = -0.15, scale 0.92
            const b = statueModel.clone();
            b.position.set(-12.2, 0, -7.2);
            b.rotation.y = -0.15;
            b.scale.setScalar(0.92);
            b.traverse((mesh) => {
                mesh.castShadow = true;
                mesh.receiveShadow = true;
            });
            this.scene.add(b);
        },
        (_xhr) => {
            // Progress handling optional
        },
        (error) => {
            console.error('GLTFLoader error loading Amenhotep III statue:', error);
        }
    );
    a.position.set(-12.2, 0, 1.4)
    a.rotation.y = 0.28
    this.scene.add(a)
    this.addCollider(-12.2, 1.4, 1.9, 1.3, 0.28)
    this.addCollider(-12.2 - 1.05 * Math.sin(0.28), 1.4 - 1.05 * Math.cos(0.28), 0.78, 0.575, 0.28)
    const b = this.makeStatue()
    b.position.set(-12.2, 0, -7.2)
    b.rotation.y = -0.15
    b.scale.setScalar(0.92)
    this.scene.add(b)
    this.addCollider(-12.2, -7.2, 1.9 * 0.92, 1.3 * 0.92, -0.15)
    this.addCollider(-12.2 - 1.05 * 0.92 * Math.sin(-0.15), -7.2 - 1.05 * 0.92 * Math.cos(-0.15), 0.78 * 0.92, 0.575 * 0.92, -0.15)
    const sealPlinth = new THREE.Group()
    sealPlinth.position.set(-10.9, 0, 1.2)
    sealPlinth.add(this.rounded(0.92, 0.18, 0.66, 0.04, this.sandstoneDark).translateY(0.03))
    sealPlinth.add(this.box(0.66, 0.96, 0.42, 0, 0.58, 0, this.sandstone, true, true))
    sealPlinth.add(this.rounded(0.82, 0.16, 0.54, 0.04, this.sandstoneLight).translateY(1.12))
    this.scene.add(sealPlinth)
    const seal = new THREE.Group()
    seal.position.set(-10.9, 1.25, 1.2)
    seal.add(this.rounded(0.78, 0.12, 0.5, 0.06, this.lapis))
    seal.add(this.box(0.14, 0.07, 0.14, 0, 0.08, 0, this.gold, false, false))
    this.scene.add(seal)
  }

  private makeStatue(): THREE.Group {
    const group = new THREE.Group()
    group.name = 'Seated royal statue'
    group.add(this.rounded(3.8, 0.34, 2.6, 0.08, this.sandstoneDark).translateY(0.18))
    group.add(this.rounded(2.7, 2.7, 1.85, 0.13, this.sandstoneLight).translateY(1.65).translateZ(0.18))
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.94, 2.05, 16), this.sandstone)
    torso.position.set(0, 3.15, -0.12)
    torso.castShadow = true
    group.add(torso)
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.64, 18, 12), this.sandstoneLight)
    head.scale.set(0.9, 1.18, 0.9)
    head.position.set(0, 4.55, -0.12)
    head.castShadow = true
    group.add(head)
    const nemes = new THREE.Mesh(new THREE.ConeGeometry(1.12, 1.75, 4), this.sandstoneLight)
    nemes.scale.set(0.98, 1, 0.72)
    nemes.position.set(0, 4.55, 0.04)
    nemes.rotation.y = Math.PI / 4
    group.add(nemes)
    for (let i = 0; i < 5; i += 1) group.add(this.box(1.44 - i * 0.12, 0.065, 0.04, 0, 4.0 + i * 0.23, -0.82 + i * 0.03, this.lapis, false, false))
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.52, 6), this.bronze)
    beard.position.set(0, 4.0, -0.68)
    beard.rotation.x = -Math.PI / 2
    group.add(beard)
    for (const side of [-1, 1]) {
      const arm = this.rounded(0.35, 1.65, 0.38, 0.1, this.sandstone)
      arm.position.set(side * 0.92, 2.95, -0.25)
      arm.rotation.z = side * -0.1
      group.add(arm)
      group.add(new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 8), this.sandstoneLight)).position.set(side * 0.91, 2.27, -0.9)
      const leg = this.rounded(0.62, 1.4, 0.68, 0.11, this.sandstoneLight)
      leg.position.set(side * 0.42, 1.5, -0.86)
      group.add(leg)
      group.add(this.rounded(0.72, 0.22, 1.15, 0.06, this.sandstone).translateX(side * 0.42).translateY(0.76).translateZ(-1.05))
      group.add(this.box(0.16, 1.1, 0.08, side * 1.37, 2.4, 0.18, this.lapis, false, false))
    }
    return group
  }

  private buildReliefGallery(): void {
    this.scene.add(this.makeReliefPanel(-7.65, 5.9, -14.18, 0, 6.1))
    this.scene.add(this.makeReliefPanel(7.65, 5.9, -14.18, 0, 6.1))
    this.scene.add(this.makeReliefPanel(-23.02, 6.3, -2.4, Math.PI / 2, 13.0))
    this.scene.add(this.makeReliefPanel(23.02, 6.3, -2.4, -Math.PI / 2, 13.0))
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
    for (const x of [10.6, 15.5]) {
      const stand = new THREE.Group()
      stand.position.set(x, 0, -2.5)
      stand.add(this.rounded(2.8, 0.24, 2.8, 0.06, this.sandstoneDark).translateY(0.16))
      stand.add(this.rounded(2.25, 0.34, 2.25, 0.06, this.sandstoneLight).translateY(0.46))
      stand.add(this.box(1.4, 1.0, 0.9, 0, 1.05, 0, this.basalt, true, true))
      stand.add(this.lathedArtifact(0, 1.85, 0.0, this.bronze))
      const goldArtifact = this.lathedArtifact(-0.45, 1.82, -0.2, this.gold)
      goldArtifact.scale.setScalar(0.72)
      stand.add(goldArtifact)
      const lapisArtifact = this.lathedArtifact(0.5, 1.82, -0.2, this.lapis)
      lapisArtifact.scale.setScalar(0.62)
      stand.add(lapisArtifact)
      this.scene.add(stand)
      this.addCollider(x, -2.5, 1.4, 1.4)
    }
    const table = new THREE.Group()
    table.position.set(12.2, 0, 6.8)
    table.add(this.rounded(5.0, 0.32, 2.2, 0.07, this.sandstoneDark).translateY(0.2))
    table.add(this.rounded(4.4, 0.4, 1.7, 0.07, this.sandstoneLight).translateY(0.56))
    for (const x of [-1.5, 1.5]) {
      table.add(this.box(0.48, 1.5, 0.48, x, 1.36, 0, this.sandstone, true, true))
      table.add(this.lathedArtifact(x, 2.42, 0, this.gold))
    }
    this.scene.add(table)
    this.addCollider(12.2, 6.8, 2.5, 1.1)
  }

  private buildFutureGateways(): void {
    const labels = ['الأرض', 'الاقتصاد', 'المملكة']
    const xs = [-15.3, 0, 15.3]
    for (let i = 0; i < labels.length; i += 1) {
      const gate = new THREE.Group()
      gate.name = `بوابة مستقبلية مختومة: ${labels[i]}`
      gate.position.set(xs[i], 0, -13.65)
      gate.add(this.rounded(2.2, 7.2, 1.1, 0.1, this.sandstoneLight).translateX(-2.8).translateY(3.25))
      gate.add(this.rounded(2.2, 7.2, 1.1, 0.1, this.sandstoneLight).translateX(2.8).translateY(3.25))
      gate.add(this.box(7.8, 1.35, 1.15, 0, 7.0, 0, this.sandstone, true, true))
      gate.add(this.box(6.25, 5.95, 0.22, 0, 3.3, -0.58, this.basalt, false, false))
      gate.add(this.box(5.7, 0.16, 0.3, 0, 6.2, -0.72, this.gold, false, false))
      const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 16), this.gold)
      seal.rotation.x = Math.PI / 2
      seal.position.set(0, 3.4, -0.75)
      gate.add(seal)
      this.scene.add(gate)
      this.addCollider(xs[i], -13.65, 3.9, 0.55)
    }
  }

  private lathedArtifact(x: number, y: number, z: number, material: THREE.Material): THREE.Mesh {
    const profile = [new THREE.Vector2(0.08, 0), new THREE.Vector2(0.38, 0.05), new THREE.Vector2(0.44, 0.2), new THREE.Vector2(0.31, 0.46), new THREE.Vector2(0.34, 0.75), new THREE.Vector2(0.18, 0.98), new THREE.Vector2(0.16, 1.22), new THREE.Vector2(0.1, 1.3)]
    const mesh = new THREE.Mesh(new THREE.LatheGeometry(profile, 18), material)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    return mesh
  }

  private buildTorches(): void {
    for (const [x, z] of [[-20.6, -8.6], [20.6, -8.6], [-20.6, 8.1], [20.6, 8.1]] as Array<[number, number]>) {
      const group = new THREE.Group()
      group.position.set(x, 0, z)
      group.add(this.box(0.34, 2.1, 0.34, 0, 1.2, 0, this.bronze, true, true))
      group.add(this.rounded(0.74, 0.18, 0.74, 0.04, this.gold).translateY(0.18))
      group.add(this.rounded(0.52, 0.22, 0.52, 0.04, this.bronze).translateY(2.25))
      const flameMat = new THREE.MeshStandardMaterial({ color: '#ffb450', emissive: '#ff6a22', emissiveIntensity: 1.7, roughness: 0.35 })
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 8), flameMat)
      flame.scale.set(0.75, 1.65, 0.75)
      flame.position.y = 2.63
      group.add(flame)
      const light = new THREE.PointLight('#ffad63', 1.45, 13, 2)
      light.position.set(x, 2.7, z)
      light.castShadow = false
      this.torches.push(light)
      this.torchFlames.push(flame)
      this.scene.add(group, light)
      this.addCollider(x, z, 0.37, 0.37)
    }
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
