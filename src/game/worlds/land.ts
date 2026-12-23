import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { Input } from '../../engine/input'
import type { Renderer } from '../../engine/renderer'
import type { BoxCollider } from '../archive/types'
import type { ExplorerController } from './explorer-controller'
import { LAND_EVIDENCE_ID } from './land-progress'
import type { WorldCollisionContext, WorldEvidenceRecord, WorldHudState, WorldInteraction } from './types'
import { createLandMaterials, type LandMaterials } from './land/materials'
import { buildTemples } from './land/temples'
import { buildGizaAndMastabas } from './land/giza'
import { buildAfterlifeSection, type AfterlifeRig, type ScaleMood } from './land/afterlife'
import { loadGodStatues, loadJudgmentOsirisStatue, type LoadedGodStatuesReport } from './land/god-statues'
import { evaluateJudgmentVerdict, type JudgmentVerdict } from './land/judgment-verdict'
import {
  computeLandFloorHeight,
  LAND_CLUES,
  LAND_CLUE_IDS,
  LAND_EVIDENCE_RECORD,
  type FloorRegion,
  JUDGMENT_CHALLENGE,
  type JudgmentAnswer,
  type JudgmentAnswers,
  type JudgmentFocus,
  type LandBuildContext,
  type LandPlaque,
} from './land/types'

export { LAND_EVIDENCE_ID } from './land-progress'
export { LAND_CLUES, LAND_CLUE_IDS } from './land/types'
export const LAND_EVIDENCE = LAND_EVIDENCE_RECORD

export const LAND_SPAWN = {
  position: new THREE.Vector3(0, 0, 14),
  yaw: Math.PI,
}

export const LAND_BOUNDS = { minX: -84, maxX: 106, minZ: -324, maxZ: 28 }
export const LAND_CAMERA_BOUNDS = { minX: -88, maxX: 110, minZ: -328, maxZ: 32, minY: -8, maxY: 42 }

export type LandZoneAmbience = 'temple' | 'desert' | 'interior' | 'reeds'

export type LandPlayerPose = { x: number; y: number; z: number; yaw: number }

export type LandWorldOptions = {
  initialCollected?: string[]
  initialClues?: string[]
  initialJudgmentPassed?: boolean
  initialJudgmentAnswers?: JudgmentAnswers
  initialMissionComplete?: boolean
  initialPlayerPose?: LandPlayerPose
  onProgress?: (collected: string[]) => void
  onStateChange?: (state: {
    collected: string[]
    clues: string[]
    judgmentPassed: boolean
    judgmentAnswers: JudgmentAnswers
    missionComplete: boolean
    playerPose: LandPlayerPose
  }) => void
}

const _targetBg = new THREE.Color()
const _targetSkyTop = new THREE.Color()
const _targetSkyHorizon = new THREE.Color()
const _targetSkyBottom = new THREE.Color()
const _targetFog = new THREE.Color()
const _targetSun = new THREE.Color()
const _targetAmb = new THREE.Color()
const _playerPos = new THREE.Vector3()

export class LandWorld {
  readonly scene = new THREE.Scene()
  readonly ready: Promise<void>

  private readonly materials: LandMaterials
  private readonly colliders: BoxCollider[] = []
  private readonly floorRegions: FloorRegion[] = []
  private readonly plaques: LandPlaque[] = []
  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly disposables: Array<{ dispose: () => void }> = []

  private readonly collected: Set<string>
  private readonly cluesFound: Set<string>
  private judgmentPassed: boolean
  private judgmentAnswers: JudgmentAnswers
  private missionComplete: boolean
  private missionActive: boolean
  private papyrusSearchStarted = false

  private readonly sunLight: THREE.DirectionalLight
  private readonly ambientLight: THREE.HemisphereLight
  private readonly interiorLight: THREE.PointLight
  private readonly fog: THREE.FogExp2
  private readonly skyDome: THREE.Mesh
  private readonly skyUniforms: {
    uTopColor: { value: THREE.Color }
    uHorizonColor: { value: THREE.Color }
    uBottomColor: { value: THREE.Color }
    uSunDir: { value: THREE.Vector3 }
  }

  private readonly returnDoorLeft: THREE.Mesh
  private readonly returnDoorRight: THREE.Mesh
  private readonly returnPortalVeil: THREE.Mesh
  private readonly returnPortalVeilMat: THREE.MeshBasicMaterial
  private readonly returnGatewayCollider: BoxCollider
  private readonly returnPortalPos = new THREE.Vector3(0, 0, 21)

  private readonly atenRayEmblems: THREE.Mesh[]
  private readonly afterlife: AfterlifeRig

  private godStatuesReport?: LoadedGodStatuesReport
  private disposed = false
  private inputLocked = false
  private returnGatewayTargetOpen = false
  private returnGatewayAnim = 0
  private returnOpening?: { resolve: () => void }
  private elapsed = 0
  private returnPortalCooldown = 0
  private lastAmbience: LandZoneAmbience = 'desert'
  private readonly lastShadowAnchor = new THREE.Vector3(Number.NaN, 0, Number.NaN)

  constructor(
    private readonly renderer: Renderer,
    private readonly controller: ExplorerController,
    private readonly input: Input,
    private readonly options: LandWorldOptions = {},
  ) {
    this.collected = new Set((options.initialCollected ?? []).filter(id => id === LAND_EVIDENCE_ID))
    const validClues = new Set<string>(LAND_CLUE_IDS)
    this.cluesFound = new Set((options.initialClues ?? []).filter(id => validClues.has(id)))
    this.judgmentAnswers = {}
    for (const stage of JUDGMENT_CHALLENGE.stages) {
      const saved = options.initialJudgmentAnswers?.[stage.id]
      const option = stage.options?.find(candidate => candidate.id === saved?.optionId)
      if (option && saved?.correct === option.correct) {
        this.judgmentAnswers[stage.id] = { optionId: option.id, correct: option.correct }
      }
    }
    const initialVerdict = evaluateJudgmentVerdict(this.judgmentAnswers)
    const hasRecordedAnswers = initialVerdict.answeredCount > 0
    this.judgmentPassed = Boolean(
      this.collected.has(LAND_EVIDENCE_ID)
      || options.initialMissionComplete
      || (initialVerdict.allAnswered
        ? initialVerdict.passed
        : Boolean(options.initialJudgmentPassed) && !hasRecordedAnswers),
    )
    this.missionComplete = Boolean(options.initialMissionComplete || this.collected.has(LAND_EVIDENCE_ID))
    this.missionActive = this.cluesFound.size > 0 || this.collected.has(LAND_EVIDENCE_ID) || this.missionComplete

    this.scene.background = new THREE.Color('#c79f6f')
    this.fog = new THREE.FogExp2('#c79f6f', 0.0034)
    this.scene.fog = this.fog

    this.materials = createLandMaterials(renderer.shadowMapSize >= 1024 ? 4 : 2)

    // Guarded RoomEnvironment PMREM IBL (enhances bronze/gold/stone/GLB PBR speculars safely; skips headless tests)
    if (renderer.gl && typeof window !== 'undefined') {
      try {
        const pmrem = new THREE.PMREMGenerator(renderer.gl)
        const roomEnv = new RoomEnvironment()
        const envRT = pmrem.fromScene(roomEnv, 0.04)
        this.scene.environment = envRT.texture
        this.scene.environmentIntensity = 0.52
        roomEnv.dispose()
        pmrem.dispose()
        this.disposables.push(envRT)
      } catch {
        // Fallback silently when WebGL PMREM is unavailable
      }
    }

    // Procedural SkyDome shader matching Egyptian desert & Field of Reeds atmospheric gradients
    this.skyUniforms = {
      uTopColor: { value: new THREE.Color('#6f96c4') },
      uHorizonColor: { value: new THREE.Color('#ecc78f') },
      uBottomColor: { value: new THREE.Color('#c79f6f') },
      uSunDir: { value: new THREE.Vector3(42, 74, 38).normalize() },
    }
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 worldPos = vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uBottomColor;
        uniform vec3 uSunDir;
        varying vec3 vWorldDir;
        void main() {
          float h = clamp(vWorldDir.y, -1.0, 1.0);
          vec3 sky = h >= 0.0
            ? mix(uHorizonColor, uTopColor, pow(h, 0.55))
            : mix(uHorizonColor, uBottomColor, clamp(-h * 3.0, 0.0, 1.0));
          float sunDot = max(dot(normalize(vWorldDir), uSunDir), 0.0);
          sky += vec3(0.32, 0.24, 0.12) * pow(sunDot, 16.0);
          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    })
    const skyGeo = new THREE.SphereGeometry(155, 24, 14)
    this.skyDome = new THREE.Mesh(skyGeo, skyMat)
    this.skyDome.name = 'SkyDome'
    this.skyDome.renderOrder = -100
    this.geometries.push(skyGeo)
    this.disposables.push(skyMat)
    this.scene.add(this.skyDome)

    // Lighting budget: max 1 shadow-casting directional light + 1 hemisphere + 1 interior player fill light
    this.ambientLight = new THREE.HemisphereLight('#fff2d4', '#8e6943', 0.85)
    this.scene.add(this.ambientLight)

    this.sunLight = new THREE.DirectionalLight('#ffdfb0', 1.85)
    this.sunLight.position.set(42, 74, 38)
    this.sunLight.castShadow = true
    this.configureSunShadowCamera()
    this.scene.add(this.sunLight)
    this.scene.add(this.sunLight.target)

    this.interiorLight = new THREE.PointLight('#ffdca3', 0.0, 14, 1.8)
    this.scene.add(this.interiorLight)

    const ctx: LandBuildContext = {
      add: (obj, castShadow = true, receiveShadow = true) => {
        obj.traverse(child => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh
            mesh.castShadow = castShadow
            mesh.receiveShadow = receiveShadow
          }
        })
        this.scene.add(obj)
      },
      addCollider: (x, z, hx, hz, opts) => {
        const ry = opts?.rotationY ?? 0
        const collider: BoxCollider = {
          x,
          z,
          hx,
          hz,
          cos: Math.cos(ry),
          sin: Math.sin(ry),
          active: true,
          minY: opts?.minY,
          maxY: opts?.maxY,
        }
        this.colliders.push(collider)
        return collider
      },
      addFloor: region => {
        this.floorRegions.push(region)
      },
      addPlaque: plaque => {
        this.plaques.push(plaque)
      },
    }

    // 1. Desert valley base terrain, horizon cliffs, subtle route markers & stones
    this.buildValleyTerrain(ctx)

    // 2. Return Gateway at south entrance (0, 0, 21)
    const gate = this.buildReturnGateway(ctx)
    this.returnDoorLeft = gate.left
    this.returnDoorRight = gate.right
    this.returnPortalVeil = gate.veil
    this.returnPortalVeilMat = gate.veilMat
    this.returnGatewayCollider = gate.collider
    this.disposables.push(this.returnPortalVeilMat)

    if (this.missionComplete) {
      this.returnGatewayTargetOpen = true
      this.returnGatewayAnim = 1
      this.returnDoorLeft.position.x = -2.75
      this.returnDoorRight.position.x = 2.75
      this.returnGatewayCollider.active = false
      this.returnPortalVeil.visible = true
      this.returnPortalVeilMat.opacity = 0.24
    }

    // 3. Traditional Egyptian Temple + Small Aten Temple
    const temples = buildTemples(ctx, this.materials)
    this.atenRayEmblems = temples.atenRayEmblems

    // 4. Giza Pyramids (Khufu, Khafre, Menkaure) & 3 Aligned Mastabas
    buildGizaAndMastabas(ctx, this.materials)

    // 5. Judgment Hall & Field of Reeds
    this.afterlife = buildAfterlifeSection(ctx, this.materials)
    this.afterlife.setJudgmentSolved(this.judgmentPassed)
    for (const id of LAND_CLUE_IDS) {
      this.afterlife.setClueCollected(id, this.cluesFound.has(id))
    }
    this.afterlife.setPapyrusCollected(this.collected.has(LAND_EVIDENCE_ID), false)
    this.afterlife.setReturnRouteActive(this.missionComplete)

    this.scene.traverse(obj => {
      if ((obj as THREE.Mesh).isMesh) {
        const geom = (obj as THREE.Mesh).geometry
        if (geom && !this.geometries.includes(geom)) this.geometries.push(geom)
      }
    })

    // Asynchronous real GLB statue integration inside Traditional Temple alcoves & Judgment Hall Osiris Kiosk
    const maxTexSize = renderer.maxModelTextureSize ?? 1024
    const shadowReady = renderer.shadowMapSize >= 1024
    const judgmentOsirisHolder = new THREE.Group()
    this.ready = Promise.all([
      loadGodStatues(
        temples.shrinesGroup,
        maxTexSize,
        shadowReady,
        () => this.disposed,
      ),
      loadJudgmentOsirisStatue(
        judgmentOsirisHolder,
        undefined,
        maxTexSize,
        shadowReady,
        () => this.disposed,
      ),
    ]).then(([report, judgmentOsirisLoaded]) => {
      if (this.disposed) return
      this.godStatuesReport = report
      if (judgmentOsirisLoaded && judgmentOsirisHolder.children.length > 0) {
        this.afterlife.attachOsirisGlb(judgmentOsirisHolder)
      }
    })
  }

  private buildValleyTerrain(ctx: LandBuildContext): void {
    const valley = new THREE.Group()
    valley.name = 'Desert Valley Floor & Route'

    // Main desert floor covering (x: -95..118, z: -242..34)
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(220, 286), this.materials.sandDesert)
    floor.rotation.x = -Math.PI / 2
    floor.position.set(12, -0.015, -104)
    floor.receiveShadow = true
    valley.add(floor)

    // Compressed desert main paths aligned flush to y = 0.00 (micro-staggered to avoid coplanar overlap shimmer)
    let pathIdx = 0
    const addPath = (x: number, z: number, w: number, d: number, rotY = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.012, d), this.materials.sandPath)
      m.position.set(x, -0.006 - (pathIdx % 4) * 0.0004, z)
      m.rotation.y = rotY
      m.receiveShadow = true
      valley.add(m)
      pathIdx += 1
    }

    addPath(0, 8.75, 5.8, 29.5)          // Return Gateway -> Entrance -> Traditional Temple
    addPath(21.5, -18.5, 19, 4.8, 0.35)   // Traditional Courtyard East exit -> Aten West entrance
    addPath(18.5, -33.5, 29, 4.6, 0.78)   // Direct Sanctuary East Portal (7,-44.4) -> Aten West Gate (29,-23)
    addPath(73.5, -51.5, 4.8, 12.5)       // Direct Aten Annex North Processional Exit (x=73.5, z=-45.5 -> -57.5)
    addPath(63.5, -62.0, 22.0, 5.0, 0.56) // Direct Aten North Avenue -> Mastaba junction (54,-66)
    addPath(88.5, -23.0, 9.0, 4.8)        // Aten East exit outward (secondary scenic route)
    addPath(88.5, -40.5, 5.4, 39.0)       // Aten East gate road north -> turn
    addPath(71.5, -61.0, 38.0, 5.4, 0.17) // Turn west toward Giza & Mastaba junction
    addPath(40.0, -67.5, 30.0, 5.4, 0.24) // Step west toward Giza central avenue
    addPath(13.0, -73.5, 28.0, 5.4, 0.18) // Join Giza central avenue at (0, -76)
    addPath(54.0, -80.0, 5.2, 34.0)       // Direct spur north into Mastaba Cemetery street
    addPath(28, -52, 5.4, 22, -0.45)      // Traditional outer north path backup
    addPath(0, -130, 6.4, 118)            // Central desert vista road toward Judgment Hall
    addPath(-18, -148, 24, 4.4)           // Side spur to Khufu & Khafre northern entrances
    addPath(38, -104, 24, 4.2)            // Side spur east to Mastabas

    // Subtle stone route cairns (non-glowing natural carved sandstone markers)
    const cairnCoords: Array<[number, number]> = [
      [-3.5, 9], [3.5, 9],
      [15, -16], [26, -21],
      [11, -43], [24, -26],
      [70, -49], [64, -58],
      [88, -28], [88, -55], [62, -60], [32, -68], [14, -73],
      [-6, -72], [6, -72],
      [-6, -184], [6, -184],
      [42, -101], [20, -166],
    ]
    const cairnBaseGeo = new THREE.BoxGeometry(0.65, 0.85, 0.65)
    const cairnTopGeo = new THREE.ConeGeometry(0.42, 0.42, 4)
    const cairnBase = new THREE.InstancedMesh(cairnBaseGeo, this.materials.sandstoneDark, cairnCoords.length)
    const cairnTop = new THREE.InstancedMesh(cairnTopGeo, this.materials.sandstoneLight, cairnCoords.length)
    const dummy = new THREE.Object3D()
    cairnCoords.forEach(([cx, cz], idx) => {
      dummy.position.set(cx, 0.42, cz)
      dummy.rotation.set(0, idx * 0.4, 0)
      dummy.updateMatrix()
      cairnBase.setMatrixAt(idx, dummy.matrix)
      dummy.position.set(cx, 1.05, cz)
      dummy.rotation.set(0, Math.PI / 4 + idx * 0.4, 0)
      dummy.updateMatrix()
      cairnTop.setMatrixAt(idx, dummy.matrix)
      ctx.addCollider(cx, cz, 0.36, 0.36)
    })
    cairnBase.instanceMatrix.needsUpdate = true
    cairnTop.instanceMatrix.needsUpdate = true
    cairnBase.computeBoundingSphere()
    cairnTop.computeBoundingSphere()
    valley.add(cairnBase, cairnTop)

    // Horizon desert boulders WITH explicit colliders (no clipping!)
    const rockPos: Array<[number, number, number]> = []
    for (let i = 0; i < 48; i += 1) {
      const side = i % 2 === 0 ? -1 : 1
      const rx = side * (48 + ((i * 19) % 36))
      const rz = 20 - ((i * 13.7) % 245)
      if (Math.abs(rx - 54) < 18 && rz > -150 && rz < -56) continue
      if (rx > 20 && rz > -78 && rz < -6) continue
      rockPos.push([rx, rz, 0.8 + (i % 4) * 0.55])
    }
    const rockInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.1, 0), this.materials.sandstoneDark, rockPos.length)
    rockPos.forEach(([rx, rz, s], idx) => {
      dummy.position.set(rx, s * 0.4, rz)
      dummy.rotation.set(idx * 0.3, idx * 0.8, 0)
      dummy.scale.set(s * 1.4, s * 0.75, s)
      dummy.updateMatrix()
      rockInst.setMatrixAt(idx, dummy.matrix)
      ctx.addCollider(rx, rz, s * 1.25, s * 0.92, { minY: -0.5, maxY: s * 1.8 })
    })
    rockInst.instanceMatrix.needsUpdate = true
    rockInst.computeBoundingSphere()
    valley.add(rockInst)

    // Smooth rounded horizon sand swells outside playable bounds (no sharp low-poly triangles)
    const duneSpots: Array<[number, number, number, number, number]> = [
      [-175, -90, 48, 8.5, 68], [-180, -210, 50, 9.5, 72],
      [195, -70, 48, 9.0, 70], [200, -200, 52, 9.5, 74],
      [12, 98, 96, 7.5, 38],
    ]
    const duneGeo = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)
    const duneInst = new THREE.InstancedMesh(duneGeo, this.materials.sandDesert, duneSpots.length)
    duneSpots.forEach(([dx, dz, sx, sy, sz], idx) => {
      dummy.position.set(dx, -0.35, dz)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(sx, sy, sz)
      dummy.updateMatrix()
      duneInst.setMatrixAt(idx, dummy.matrix)
    })
    duneInst.instanceMatrix.needsUpdate = true
    duneInst.computeBoundingSphere()
    valley.add(duneInst)

    // Valley perimeter ridge walls (player boundary backup + low rocky mesa frame)
    const addRim = (x: number, z: number, w: number, d: number, h = 6.5) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.materials.sandstoneDark)
      m.position.set(x, h * 0.5 - 0.5, z)
      valley.add(m)
      ctx.addCollider(x, z, w * 0.5, d * 0.5, { minY: 0, maxY: 14 })
    }
    addRim(-88, -148, 6, 360, 5.5)
    addRim(112, -148, 6, 360, 5.5)
    addRim(12, 31, 206, 5, 5.0)

    ctx.add(valley, false, true)
  }

  private buildReturnGateway(ctx: LandBuildContext): {
    left: THREE.Mesh
    right: THREE.Mesh
    veil: THREE.Mesh
    veilMat: THREE.MeshBasicMaterial
    collider: BoxCollider
  } {
    const gw = new THREE.Group()
    gw.name = 'LAND Return Gateway'
    gw.position.copy(this.returnPortalPos)
    const pillar = (x: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.6, 6.2, 1.5), this.materials.sandstone)
      m.position.set(x, 3.1, 0)
      gw.add(m)
    }
    pillar(-2.6)
    pillar(2.6)
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.4, 1.7), this.materials.sandstoneLight)
    lintel.position.set(0, 6.6, 0)
    gw.add(lintel)
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.5, 1.9), this.materials.gold)
    cornice.position.set(0, 7.5, 0)
    gw.add(cornice)

    const doorGeo = new THREE.BoxGeometry(1.9, 5.4, 0.42)
    const trimGeo = new THREE.BoxGeometry(1.42, 4.4, 0.48)
    const left = new THREE.Mesh(doorGeo, this.materials.bronze)
    left.name = 'ReturnGatewayDoorLeft'
    left.position.set(-0.98, 2.7, 0)
    left.add(new THREE.Mesh(trimGeo, this.materials.gold))
    const right = new THREE.Mesh(doorGeo, this.materials.bronze)
    right.name = 'ReturnGatewayDoorRight'
    right.position.set(0.98, 2.7, 0)
    right.add(new THREE.Mesh(trimGeo, this.materials.gold))
    gw.add(left, right)

    const veilMat = new THREE.MeshBasicMaterial({
      color: '#efc572',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const veil = new THREE.Mesh(new THREE.PlaneGeometry(3.45, 5.8), veilMat)
    veil.name = 'ReturnGatewayPortalVeil'
    veil.position.set(0, 2.9, 0)
    veil.visible = false
    gw.add(veil)

    ctx.add(gw, true, true)
    ctx.addCollider(this.returnPortalPos.x - 2.6, this.returnPortalPos.z, 0.85, 0.8)
    ctx.addCollider(this.returnPortalPos.x + 2.6, this.returnPortalPos.z, 0.85, 0.8)
    const collider = ctx.addCollider(this.returnPortalPos.x, this.returnPortalPos.z, 2.0, 0.55)
    return { left, right, veil, veilMat, collider }
  }

  getSpawn(): { position: THREE.Vector3; yaw: number } {
    return { position: LAND_SPAWN.position.clone(), yaw: LAND_SPAWN.yaw }
  }

  getCollisionContext(): WorldCollisionContext {
    return {
      colliders: this.colliders,
      bounds: LAND_BOUNDS,
      cameraBounds: LAND_CAMERA_BOUNDS,
      getFloorHeight: (x, z, currentY) => computeLandFloorHeight(this.floorRegions, x, z, currentY),
    }
  }

  attachPlayer(): void {
    this.controller.attachTo(this.scene)
    this.lastShadowAnchor.set(Number.NaN, 0, Number.NaN)
    this.renderer.invalidateShadows?.()
  }

  detachPlayer(): void {
    this.controller.detach()
  }

  setInputLocked(locked: boolean): void {
    this.inputLocked = locked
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
    camera.far = 260
    const bounds = 110
    camera.left = -bounds
    camera.right = bounds
    camera.top = bounds
    camera.bottom = -bounds
    camera.updateProjectionMatrix()
    this.sunLight.shadow.bias = -0.0005
  }

  refreshQualitySettings(): void {
    this.configureSunShadowCamera()
    this.renderer.invalidateShadows?.()
  }

  getAudioZone(): LandZoneAmbience {
    return this.lastAmbience
  }

  getGodStatuesReport(): LoadedGodStatuesReport | undefined {
    return this.godStatuesReport
  }

  private computeZoneInfo(pos: THREE.Vector3): {
    label: string
    ambience: LandZoneAmbience
    interior: boolean
  } {
    const x = pos.x
    const y = pos.y
    const z = pos.z

    // Interior checks
    if (z <= -301.8 && x >= 12.8 && x <= 23.2) {
      return { label: 'حجرة البردية المخفية · حقل القصب', ambience: 'interior', interior: true }
    }
    if (x >= 43 && x <= 61 && z <= -97 && z >= -124 && y < -0.5) {
      return {
        label: x < 50.8 ? 'المصطبة الأولى · حجرة الدفن الخفية' : 'المصطبة الأولى · حجرة الدفن السفلية',
        ambience: 'interior',
        interior: true,
      }
    }
    if (x >= 47 && x <= 61 && z <= -97 && z >= -112 && x > 50) {
      return { label: 'المصطبة الأولى · مقصورة القرابين', ambience: 'interior', interior: true }
    }
    if (Math.abs(x + 30) <= 18 && z <= -102 && z >= -141) {
      return { label: 'داخل هرم خوفو الأكبر', ambience: 'interior', interior: true }
    }
    if (Math.abs(x - 24) <= 16 && z <= -127 && z >= -161) {
      return { label: 'داخل هرم خفرع', ambience: 'interior', interior: true }
    }

    if (z < -236) {
      const shallow = this.afterlife.isShallowWater(x, z, y)
      return {
        label: shallow ? 'حقل القصب (يارو) · مياه ضحلة' : 'حقل القصب (يارو)',
        ambience: 'reeds',
        interior: false,
      }
    }
    if (z <= -190 && z >= -236 && Math.abs(x) <= 15) {
      return { label: 'قاعة الحساب وميزان ماعت', ambience: 'temple', interior: false }
    }
    if (x >= 28 && x <= 86 && z <= -8 && z >= -46) {
      return { label: 'معبد آتون الصغير (أخيتاتون)', ambience: 'temple', interior: false }
    }
    if (Math.abs(x) <= 14 && z <= -5 && z >= -55) {
      if (z < -42) return { label: 'المعبد المصري التقليدي · قدس الأقداس (أوزوريس)', ambience: 'temple', interior: false }
      if (z < -22) return { label: 'المعبد المصري التقليدي · بهو الأعمدة والمقاصير', ambience: 'temple', interior: false }
      return { label: 'المعبد المصري التقليدي · الصرح والفناء المكشوف', ambience: 'temple', interior: false }
    }
    if (z <= -80 && z >= -189) {
      if (x > 38) return { label: 'جبّانة المصاطب الشرقية', ambience: 'desert', interior: false }
      return { label: 'هضبة أهرامات الجيزة', ambience: 'desert', interior: false }
    }
    return { label: 'وادي الأرض · طريق المعابد', ambience: 'desert', interior: false }
  }

  private getNearbyClue(): WorldEvidenceRecord | undefined {
    const pos = this.controller.player.position
    for (const clue of LAND_CLUES) {
      if (Math.hypot(pos.x - clue.position.x, pos.z - clue.position.z) <= 3.0) {
        return clue
      }
    }
    return undefined
  }

  private getNearbyPapyrus(): WorldEvidenceRecord | undefined {
    const pos = this.controller.player.position
    if (this.collected.has(LAND_EVIDENCE_ID)) return undefined
    const inConcealedChamber =
      pos.x >= 13.4
      && pos.x <= 22.6
      && pos.z <= -302.6
      && pos.z >= -314.6
      && Math.abs(pos.y - 0.26) < 1.8
    const radius = inConcealedChamber ? 5.6 : 3.1
    if (
      Math.hypot(pos.x - LAND_EVIDENCE_RECORD.position.x, pos.z - LAND_EVIDENCE_RECORD.position.z) <= radius
      && Math.abs(pos.y - 0.2) < 1.8
    ) {
      return LAND_EVIDENCE_RECORD
    }
    return undefined
  }

  private getNearbyPlaque(): LandPlaque | undefined {
    const pos = this.controller.player.position
    let best: LandPlaque | undefined
    let bestDist = Number.POSITIVE_INFINITY
    for (const plaque of this.plaques) {
      const d = Math.hypot(pos.x - plaque.position.x, pos.z - plaque.position.z)
      const dy = Math.abs(pos.y - plaque.position.y)
      const limit = plaque.radius ?? 3.1
      if (d <= limit && dy <= 2.4 && d < bestDist) {
        best = plaque
        bestDist = d
      }
    }
    return best
  }

  private isNearScale(): boolean {
    if (this.judgmentPassed) return false
    const sp = this.afterlife.getScalePosition()
    const pos = this.controller.player.position
    return Math.hypot(pos.x - sp.x, pos.z - sp.z) <= 3.7 && Math.abs(pos.y - sp.y) < 1.8
  }

  private isNearLockedJudgmentDoor(): boolean {
    if (this.judgmentPassed) return false
    const pos = this.controller.player.position
    return Math.hypot(pos.x - 0, pos.z + 225.5) <= 3.2 && Math.abs(pos.y - 0.25) < 1.5
  }

  private isNearReturnRoute(): boolean {
    if (!this.missionComplete) return false
    const rp = this.afterlife.getReturnRoutePosition()
    const pos = this.controller.player.position
    return Math.hypot(pos.x - rp.x, pos.z - rp.z) <= 3.0
  }

  private isNearReturnGateway(): boolean {
    const pos = this.controller.player.position
    return Math.hypot(pos.x - this.returnPortalPos.x, pos.z - (this.returnPortalPos.z - 1.4)) <= 3.4
  }

  getAssessorsCount(): number {
    return this.afterlife.getAssessorsCount()
  }

  isMissionComplete(): boolean {
    return this.missionComplete
  }

  getMapState(): NonNullable<WorldHudState['map']> {
    const pos = this.controller.player.position
    const spanX = LAND_BOUNDS.maxX - LAND_BOUNDS.minX
    const spanZ = LAND_BOUNDS.maxZ - LAND_BOUNDS.minZ
    const normX = (wx: number) => THREE.MathUtils.clamp((wx - LAND_BOUNDS.minX) / spanX, 0.03, 0.97)
    const normZ = (wz: number) => THREE.MathUtils.clamp((wz - LAND_BOUNDS.minZ) / spanZ, 0.03, 0.97)
    const nextTarget = this.getNextMapTarget(normX, normZ)
    return {
      x: THREE.MathUtils.clamp((pos.x - LAND_BOUNDS.minX) / spanX, 0, 1),
      z: THREE.MathUtils.clamp((pos.z - LAND_BOUNDS.minZ) / spanZ, 0, 1),
      yaw: this.controller.playerYaw,
      cameraMode: this.controller.cameraMode,
      progress: this.collected.size,
      total: 1,
      evidencePins: [
        ...LAND_CLUES.map(clue => ({
          id: clue.id,
          x: normX(clue.position.x),
          z: normZ(clue.position.z),
          collected: this.cluesFound.has(clue.id),
        })),
        {
          id: LAND_EVIDENCE_ID,
          x: normX(LAND_EVIDENCE_RECORD.position.x),
          z: normZ(LAND_EVIDENCE_RECORD.position.z),
          collected: this.collected.has(LAND_EVIDENCE_ID),
        },
      ],
      nextTarget,
    }
  }

  private getNextMapTarget(
    normX: (wx: number) => number,
    normZ: (wz: number) => number,
  ): NonNullable<WorldHudState['map']>['nextTarget'] {
    const pos = this.controller.player.position
    if (!this.judgmentPassed) {
      return { x: normX(0), z: normZ(-208), label: 'ميزان ماعت · قاعة الحساب', kind: 'station' }
    }
    if (!this.collected.has(LAND_EVIDENCE_ID)) {
      const nextClue = LAND_CLUES.find(clue => !this.cluesFound.has(clue.id))
      if (nextClue) {
        const idx = LAND_CLUES.indexOf(nextClue) + 1
        return {
          x: normX(nextClue.position.x),
          z: normZ(nextClue.position.z),
          label: `الدليل ${idx} · حقل القصب`,
          kind: 'evidence',
        }
      }
      return {
        x: normX(LAND_EVIDENCE_RECORD.position.x),
        z: normZ(LAND_EVIDENCE_RECORD.position.z),
        label: 'مخبأ البردية المفقودة',
        kind: 'evidence',
      }
    }
    if (pos.z < -230) {
      const rp = this.afterlife.getReturnRoutePosition()
      return { x: normX(rp.x), z: normZ(rp.z), label: 'طريق العودة المباشر', kind: 'gate' }
    }
    return { x: normX(this.returnPortalPos.x), z: normZ(this.returnPortalPos.z), label: 'بوابة العودة للأرشيف', kind: 'gate' }
  }

  getHudState(): WorldHudState {
    const pos = this.controller.player.position
    const zone = this.computeZoneInfo(pos)
    const nearbyPapyrus = this.getNearbyPapyrus()
    const nearbyClue = this.getNearbyClue()
    const nearbyEvidence = nearbyPapyrus ?? nearbyClue
    const nearbyPlaque = nearbyEvidence || this.isNearScale() || this.isNearReturnRoute() ? undefined : this.getNearbyPlaque()

    const verdict = this.getJudgmentVerdict()

    const nearbyGateway = !nearbyEvidence && !this.isNearScale()
      ? (this.isNearReturnRoute()
        ? 'طريق العودة المباشر إلى مدخل الأرض'
        : this.isNearLockedJudgmentDoor()
          ? (verdict.outcome === 'failed'
            ? 'بوابة حقل القصب ما زالت مغلقة — أعد المحاكمة عند ميزان ماعت'
            : verdict.answeredCount > 0
              ? 'بوابة حقل القصب ما زالت مغلقة — أكمل القرارات الأربعة عند ميزان ماعت'
              : 'بوابة حقل القصب مغلقة — أكمل محاكمة الميت عند ميزان ماعت أولًا')
          : this.isNearReturnGateway()
            ? (this.missionComplete
              ? 'بوابة العودة إلى الأرشيف مفتوحة — اعبر البوابة للعودة'
              : 'العودة إلى الأرشيف')
            : undefined)
      : undefined

    let objective: string
    if (this.collected.has(LAND_EVIDENCE_ID) || this.missionComplete) {
      objective = 'عُثر على البردية المفقودة! اسلك طريق العودة المباشر وعد عبر البوابة إلى قاعة الأرشيف.'
    } else if (this.missionActive) {
      objective = `مهمة حقل القصب: تتبّع الأدلة الثلاثة (${this.cluesFound.size} / 3) واكتشف المخبأ المخفي للعثور على البردية المفقودة.`
    } else if (this.judgmentPassed) {
      objective = 'بوابة حقل القصب مفتوحة الآن! استكشف حقل القصب وافحص الحجر المنقوش الأول عند الجسر الغربي لبدء البحث.'
    } else if (verdict.outcome === 'failed') {
      objective = 'لم يُقبل المتوفّى في المحاكمة. بوابة حقل القصب ما زالت مغلقة. يمكنك إعادة المحاكمة عند ميزان ماعت.'
    } else if (verdict.answeredCount > 0) {
      objective = 'أكمل القرارات الأربعة لمعرفة نتيجة المحاكمة. بوابة حقل القصب ما زالت مغلقة.'
    } else {
      objective = 'استكشف المعابد وأهرامات الجيزة والمصاطب وصولًا إلى قاعة الحساب وميزان ماعت شمالًا.'
    }

    const notebookEntries: WorldEvidenceRecord[] = []
    for (const c of LAND_CLUES) {
      if (this.cluesFound.has(c.id)) notebookEntries.push(c)
    }
    if (this.collected.has(LAND_EVIDENCE_ID)) {
      notebookEntries.push(LAND_EVIDENCE_RECORD)
    }

    return {
      world: 'land',
      identity: 'الأرض / THE LAND',
      objective,
      zone: zone.label,
      nearbyEvidence,
      nearbyInspectable: nearbyPlaque
        ? {
            id: nearbyPlaque.id,
            title: nearbyPlaque.title,
          }
        : undefined,
      nearbyGateway: !nearbyEvidence && !nearbyPlaque && this.isNearScale()
        ? (verdict.outcome === 'failed'
          ? 'ميزان ماعت — إعادة محاكمة الميت'
          : verdict.answeredCount > 0
            ? 'ميزان ماعت — استكمال محاكمة الميت'
            : 'ميزان ماعت — بدء محاكمة الميت')
        : nearbyGateway,
      progress: this.collected.size,
      total: 1,
      collected: [...this.collected],
      clues: [...this.cluesFound],
      judgmentPassed: this.judgmentPassed,
      missionActive: this.missionActive,
      missionComplete: this.missionComplete,
      notebookEntries,
      shallowWater: zone.ambience === 'reeds' && this.afterlife.isShallowWater(pos.x, pos.z, pos.y),
      map: this.getMapState(),
      archiveControls: false,
    }
  }

  consumeInteraction(): WorldInteraction | undefined {
    if (this.inputLocked || this.returnOpening) return undefined

    const pos = this.controller.player.position
    if (
      this.missionComplete
      && this.returnGatewayTargetOpen
      && !this.returnGatewayCollider.active
      && this.returnPortalCooldown <= 0
      && Math.abs(pos.x - this.returnPortalPos.x) <= 1.85
      && pos.z >= this.returnPortalPos.z - 0.55
      && pos.z <= this.returnPortalPos.z + 1.8
    ) {
      return { type: 'return-to-archive' }
    }

    if (!this.input.consume('interact')) return undefined

    const papyrus = this.getNearbyPapyrus()
    if (papyrus) {
      if (papyrus.id === LAND_EVIDENCE_ID && !this.papyrusSearchStarted) {
        this.papyrusSearchStarted = true
        this.emitStateChange()
        return { type: 'land-search', evidenceId: papyrus.id }
      }
      return { type: 'evidence', evidenceId: papyrus.id }
    }

    const clue = this.getNearbyClue()
    if (clue) return { type: 'evidence', evidenceId: clue.id }

    if (this.isNearScale()) return { type: 'judgment' }

    if (this.isNearLockedJudgmentDoor()) {
      const verdict = this.getJudgmentVerdict()
      return {
        type: 'inspect',
        title: 'بوابة حقل القصب مغلقة',
        subtitle: verdict.outcome === 'failed' ? verdict.headline : 'يلزم إتمام محاكمة الميت',
        location: 'قاعة الحساب · البوابة الشمالية',
        fact: verdict.answeredCount > 0
          ? verdict.verdictMessage
          : 'تبقى الأبواب البرونزية المؤدية إلى حقل القصب مغلقة حتى يقف المتوفى عند ميزان ماعت في قلب القاعة ويُكمل القرارات الأربعة.',
        reference: 'الوحدة الثانية — عقيدة البعث والخلود والحساب بعد الموت.',
      }
    }

    if (this.isNearReturnRoute()) {
      this.teleportToEntrance()
      return undefined
    }

    const plaque = this.getNearbyPlaque()
    if (plaque) {
      return {
        type: 'inspect',
        title: plaque.title,
        subtitle: plaque.subtitle,
        location: plaque.location,
        fact: plaque.fact,
        reference: plaque.reference,
      }
    }

    if (this.isNearReturnGateway()) return { type: 'return-to-archive' }
    return undefined
  }

  private teleportToEntrance(): void {
    this.returnPortalCooldown = 1.2
    this.controller.setPose(new THREE.Vector3(0, 0, 17.2), 0)
  }

  getEvidence(id: string): WorldEvidenceRecord | undefined {
    if (id === LAND_EVIDENCE_ID) return LAND_EVIDENCE_RECORD
    return LAND_CLUES.find(c => c.id === id)
  }

  isEvidenceCollected(id: string): boolean {
    if (id === LAND_EVIDENCE_ID) return this.collected.has(id)
    return this.cluesFound.has(id)
  }

  waitForPapyrusCollectionAnimation(): Promise<void> {
    return this.afterlife.waitForPapyrusCollectionAnimation()
  }

  collectEvidence(id: string): boolean {
    if (id === LAND_EVIDENCE_ID) {
      if (this.collected.has(id)) return false
      this.papyrusSearchStarted = false
      this.collected.add(id)
      const wasComplete = this.missionComplete
      this.missionComplete = true
      this.missionActive = true
      this.returnGatewayTargetOpen = true
      this.afterlife.setPapyrusCollected(true, !wasComplete)
      this.afterlife.setReturnRouteActive(true)
      this.options.onProgress?.([...this.collected])
      this.emitStateChange()
      return true
    }

    const clue = LAND_CLUES.find(c => c.id === id)
    if (!clue) return false
    if (this.cluesFound.has(id)) return false
    this.cluesFound.add(id)
    this.missionActive = true
    this.afterlife.setClueCollected(id, true)
    this.emitStateChange()
    return true
  }

  clearDiscoveries(): void {
    this.collected.clear()
    this.cluesFound.clear()
    this.papyrusSearchStarted = false
    for (const id of LAND_CLUE_IDS) {
      this.afterlife.setClueCollected(id, false)
    }
    this.afterlife.setPapyrusCollected(false, false)
    this.afterlife.setReturnRouteActive(this.missionComplete)
    this.missionActive = this.missionComplete
    this.emitStateChange()
  }

  saveProgress(): void {
    this.emitStateChange()
  }

  getJudgmentAnswers(): JudgmentAnswers {
    return Object.fromEntries(
      Object.entries(this.judgmentAnswers).map(([stageId, answer]) => [stageId, { ...answer }]),
    )
  }

  recordJudgmentAnswer(stageId: string, optionId: string): JudgmentAnswer | undefined {
    if (this.judgmentPassed || this.judgmentAnswers[stageId]) return undefined
    const stages = JUDGMENT_CHALLENGE.stages.filter(stage => (stage.options?.length ?? 0) > 0)
    const nextStage = stages.find(stage => !this.judgmentAnswers[stage.id])
    if (!nextStage || nextStage.id !== stageId) return undefined
    const stage = stages.find(candidate => candidate.id === stageId)
    const option = stage?.options?.find(candidate => candidate.id === optionId)
    if (!stage || !option) return undefined
    const answer = { optionId: option.id, correct: option.correct }
    this.judgmentAnswers[stageId] = answer
    this.emitStateChange()
    return { ...answer }
  }

  getJudgmentVerdict(): JudgmentVerdict {
    return evaluateJudgmentVerdict(this.judgmentAnswers)
  }

  completeJudgment(): boolean {
    if (this.judgmentPassed) return true
    const verdict = this.getJudgmentVerdict()
    if (!verdict.passed) return false
    this.judgmentPassed = true
    this.afterlife.setJudgmentSolved(true)
    this.emitStateChange()
    return true
  }

  applyJudgmentResult(passed: boolean): void {
    if (passed) this.completeJudgment()
  }

  retryJudgment(): boolean {
    if (this.judgmentPassed) return false
    this.judgmentAnswers = {}
    this.afterlife.setJudgmentSolved(false)
    this.afterlife.setScaleMood('idle')
    this.emitStateChange()
    return true
  }

  setJudgmentScaleMood(mood: ScaleMood): void {
    this.afterlife.setScaleMood(mood)
  }

  setJudgmentFocus(focus: JudgmentFocus | null): void {
    this.afterlife.setJudgmentFocus(focus)
    if (focus) {
      const pose = this.afterlife.getFocusPose(focus)
      this.controller.setScriptedCamera(pose.pos, pose.target)
    } else {
      this.controller.clearScriptedCamera()
    }
  }

  private emitStateChange(): void {
    const pos = this.controller.player.position
    this.options.onStateChange?.({
      collected: [...this.collected],
      clues: [...this.cluesFound],
      judgmentPassed: this.judgmentPassed,
      judgmentAnswers: this.getJudgmentAnswers(),
      missionComplete: this.missionComplete,
      playerPose: { x: pos.x, y: pos.y, z: pos.z, yaw: this.controller.playerYaw },
    })
  }

  waitForReturnGatewayOpen(): Promise<void> {
    if (this.returnGatewayTargetOpen && this.returnGatewayAnim >= 1) {
      this.returnGatewayCollider.active = false
      return Promise.resolve()
    }
    this.returnGatewayTargetOpen = true
    if (this.returnOpening) return new Promise(resolve => {
      const prev = this.returnOpening!.resolve
      this.returnOpening!.resolve = () => { prev(); resolve() }
    })
    return new Promise(resolve => {
      this.returnOpening = { resolve }
    })
  }

  step(dt: number): void {
    const safeDt = Math.min(dt, 0.05)
    this.elapsed += safeDt
    if (this.returnPortalCooldown > 0) this.returnPortalCooldown = Math.max(0, this.returnPortalCooldown - safeDt)

    this.controller.step(safeDt, this.getCollisionContext())

    // Seamless walk-through portal trigger on the separate Field of Reeds return route
    const pos = this.controller.player.position
    if (
      !this.inputLocked
      && this.returnPortalCooldown <= 0
      && this.missionComplete
      && Math.hypot(pos.x - 28, pos.z + 296) <= 1.35
    ) {
      this.teleportToEntrance()
    }

    if (this.returnGatewayTargetOpen) {
      if (this.returnGatewayAnim < 1) {
        this.returnGatewayAnim = Math.min(1, this.returnGatewayAnim + safeDt / 0.65)
        const eased = 1 - Math.pow(1 - this.returnGatewayAnim, 2)
        this.returnDoorLeft.position.x = -0.98 - eased * 1.77
        this.returnDoorRight.position.x = 0.98 + eased * 1.77
        this.returnPortalVeil.visible = eased > 0.08
        this.returnPortalVeilMat.opacity = eased > 0.08 ? eased * (0.22 + Math.sin(this.elapsed * 3.0) * 0.06) : 0
      } else {
        this.returnPortalVeil.visible = true
        this.returnPortalVeilMat.opacity = 0.22 + Math.sin(this.elapsed * 3.0) * 0.06
      }

      if (this.returnGatewayAnim >= 1) {
        this.returnGatewayCollider.active = false
        if (this.returnOpening) {
          const done = this.returnOpening.resolve
          this.returnOpening = undefined
          done()
        }
      }
    }

    // Update water shimmer, Aten ray emblems, scale & Field of Reeds animations
    this.materials.waterUniforms.uTime.value = this.elapsed
    for (let i = 0; i < this.atenRayEmblems.length; i += 1) {
      this.atenRayEmblems[i].position.y = 2.95 + Math.sin(this.elapsed * 1.5 + i * 0.4) * 0.05
    }
    this.afterlife.step(safeDt, this.elapsed, this.controller.player.position, this.controller.playerYaw)

    // Gradual zone lighting, SkyDome & shadow follow (fixed time of day, atmosphere shifts smoothly)
    _playerPos.copy(this.controller.player.position)
    this.skyDome.position.copy(_playerPos)
    const zone = this.computeZoneInfo(_playerPos)
    this.lastAmbience = zone.ambience

    this.sunLight.target.position.set(_playerPos.x, 0, _playerPos.z)
    this.sunLight.position.set(_playerPos.x + 42, 74, _playerPos.z + 38)
    this.interiorLight.position.set(_playerPos.x, _playerPos.y + 1.9, _playerPos.z)
    if (
      Number.isNaN(this.lastShadowAnchor.x) ||
      Math.hypot(_playerPos.x - this.lastShadowAnchor.x, _playerPos.z - this.lastShadowAnchor.z) >= 8
    ) {
      this.lastShadowAnchor.copy(_playerPos)
      this.renderer.invalidateShadows?.()
    }

    let targetFogDensity = 0.0032
    let targetSunInt = 1.85
    let targetAmbInt = 0.85
    let targetInteriorInt = 0

    if (zone.interior) {
      _targetBg.set('#2b2017')
      _targetSkyTop.set('#2b2017')
      _targetSkyHorizon.set('#38281c')
      _targetSkyBottom.set('#1c140d')
      _targetFog.set('#2b2017')
      _targetSun.set('#ffc57e')
      _targetAmb.set('#7a5b3c')
      targetFogDensity = 0.011
      targetSunInt = 0.48
      targetAmbInt = 0.5
      targetInteriorInt = 2.4
    } else if (zone.ambience === 'reeds') {
      _targetBg.set('#a8cc93')
      _targetSkyTop.set('#5a9bd0')
      _targetSkyHorizon.set('#d3eac2')
      _targetSkyBottom.set('#a8cc93')
      _targetFog.set('#b4d49f')
      _targetSun.set('#fff1c7')
      _targetAmb.set('#e9f5d5')
      targetFogDensity = 0.0033
      targetSunInt = 1.9
      targetAmbInt = 0.96
    } else if (_playerPos.z <= -190 && _playerPos.z >= -236) {
      _targetBg.set('#8f6e4e')
      _targetSkyTop.set('#4c5c75')
      _targetSkyHorizon.set('#d5ae78')
      _targetSkyBottom.set('#7e5f44')
      _targetFog.set('#7e5f44')
      _targetSun.set('#ffd59a')
      _targetAmb.set('#d9b68a')
      targetFogDensity = 0.0058
      targetSunInt = 1.25
      targetAmbInt = 0.72
    } else if (zone.ambience === 'temple') {
      _targetBg.set('#d2ae7c')
      _targetSkyTop.set('#628ec4')
      _targetSkyHorizon.set('#edd09c')
      _targetSkyBottom.set('#cfa977')
      _targetFog.set('#cfa977')
      _targetSun.set('#ffe2b4')
      _targetAmb.set('#fff0d1')
      targetFogDensity = 0.0036
      targetSunInt = 1.75
      targetAmbInt = 0.88
    } else {
      _targetBg.set('#d7b685')
      _targetSkyTop.set('#5c8ac2')
      _targetSkyHorizon.set('#efd2a0')
      _targetSkyBottom.set('#d2b07d')
      _targetFog.set('#d2b07d')
      _targetSun.set('#ffdfb0')
      _targetAmb.set('#fff2d4')
      targetFogDensity = 0.0029
      targetSunInt = 1.92
      targetAmbInt = 0.86
    }

    const lerpRate = Math.min(1, safeDt * 2.2)
    ;(this.scene.background as THREE.Color).lerp(_targetBg, lerpRate)
    this.skyUniforms.uTopColor.value.lerp(_targetSkyTop, lerpRate)
    this.skyUniforms.uHorizonColor.value.lerp(_targetSkyHorizon, lerpRate)
    this.skyUniforms.uBottomColor.value.lerp(_targetSkyBottom, lerpRate)
    this.fog.color.lerp(_targetFog, lerpRate)
    this.fog.density = THREE.MathUtils.lerp(this.fog.density, targetFogDensity, lerpRate)
    this.sunLight.color.lerp(_targetSun, lerpRate)
    this.sunLight.intensity = THREE.MathUtils.lerp(this.sunLight.intensity, targetSunInt, lerpRate)
    this.ambientLight.color.lerp(_targetAmb, lerpRate)
    this.ambientLight.intensity = THREE.MathUtils.lerp(this.ambientLight.intensity, targetAmbInt, lerpRate)
    this.interiorLight.intensity = THREE.MathUtils.lerp(this.interiorLight.intensity, targetInteriorInt, lerpRate)
  }

  render(): void {
    this.renderer.render(this.scene, this.controller.camera)
  }

  dispose(): void {
    this.disposed = true
    if (this.controller.player.parent === this.scene) this.detachPlayer()
    this.materials.dispose()
    for (const g of this.geometries) g.dispose()
    for (const d of this.disposables) d.dispose()
    if (this.sunLight.shadow.map) this.sunLight.shadow.map.dispose()
  }
}
