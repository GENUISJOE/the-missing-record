import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CONFIG } from '../src/game/config'
import { AMENHOTEP_STATUE_HEIGHT, ArchiveScene, PLAYER_COLLISION_RADIUS, STATUE_COURT_YAW, computeCameraArmFraction, normalizeStatueTemplate, resolveCircleBoxCollisions, type BoxCollider } from '../src/game/archive'
import type { Input } from '../src/engine/input'
import type { Renderer } from '../src/engine/renderer'
import { ISLANDS, planStones, rng } from '../src/game/world'
import { ExplorerController } from '../src/game/worlds/explorer-controller'
import { LAND_EVIDENCE_ID, LAND_SPAWN, LandWorld, createLandColliders } from '../src/game/worlds/land'

// Jump reach from config: apex height and flat walking distance.
const apex = CONFIG.player.jumpSpeed ** 2 / (2 * -CONFIG.player.gravity)
const airtime = (2 * CONFIG.player.jumpSpeed) / -CONFIG.player.gravity
const reach = CONFIG.player.walkSpeed * airtime

describe('level', () => {
  it('generates stepping stones that are always jumpable', () => {
    for (let a = 0; a < ISLANDS.length; a += 1) {
      for (let b = 0; b < ISLANDS.length; b += 1) {
        if (a === b) continue
        const stones = planStones(ISLANDS[a], ISLANDS[b])
        const hops = [ISLANDS[a].top, ...stones.map(s => s.top), ISLANDS[b].top]
        for (let i = 1; i < hops.length; i += 1) expect(hops[i] - hops[i - 1]).toBeLessThan(apex * 0.75)
      }
    }
    expect(reach).toBeGreaterThan(2.3 + 1)
  })

  it('rng is deterministic', () => {
    const a = rng(7)
    const b = rng(7)
    for (let i = 0; i < 5; i += 1) expect(a()).toBe(b())
  })
})

describe('archive collision resolution', () => {
  const column: BoxCollider = { x: 12.7, z: 4.9, hx: 0.725, hz: 0.725, cos: 1, sin: 0 }
  const pedestal: BoxCollider = { x: 0, z: -1.2, hx: 3.08, hz: 2.75, cos: 1, sin: 0 }
  const statueAngle = 0.28
  const statue: BoxCollider = {
    x: -12.2,
    z: 1.4,
    hx: 1.9,
    hz: 1.3,
    cos: Math.cos(statueAngle),
    sin: Math.sin(statueAngle),
  }

  it('blocks penetration into columns and slides diagonally along faces', () => {
    const pos = { x: 12.7 - 0.725 - PLAYER_COLLISION_RADIUS + 0.15, z: 4.9 }
    resolveCircleBoxCollisions(pos, PLAYER_COLLISION_RADIUS, [column])
    expect(pos.x).toBeCloseTo(12.7 - 0.725 - PLAYER_COLLISION_RADIUS, 4)
    expect(pos.z).toBeCloseTo(4.9, 4)

    // Diagonal movement against the face preserves tangential progress.
    pos.x += 0.12
    pos.z -= 0.18
    resolveCircleBoxCollisions(pos, PLAYER_COLLISION_RADIUS, [column])
    expect(pos.x).toBeCloseTo(12.7 - 0.725 - PLAYER_COLLISION_RADIUS, 4)
    expect(pos.z).toBeCloseTo(4.72, 4)
  })

  it('blocks penetration into the central pedestal and rotated statues', () => {
    const pedPos = { x: 0, z: -1.2 + 2.75 + 0.1 }
    resolveCircleBoxCollisions(pedPos, PLAYER_COLLISION_RADIUS, [pedestal])
    expect(pedPos.z).toBeGreaterThanOrEqual(-1.2 + 2.75 + PLAYER_COLLISION_RADIUS - 1e-4)

    const statuePos = { x: -12.2, z: 1.4 }
    resolveCircleBoxCollisions(statuePos, PLAYER_COLLISION_RADIUS, [statue])
    const dx = statuePos.x - statue.x
    const dz = statuePos.z - statue.z
    const lx = dx * statue.cos - dz * statue.sin
    const lz = dx * statue.sin + dz * statue.cos
    const outside = Math.abs(lx) >= statue.hx + PLAYER_COLLISION_RADIUS - 1e-4 || Math.abs(lz) >= statue.hz + PLAYER_COLLISION_RADIUS - 1e-4
    expect(outside).toBe(true)
  })

  it('clamps player position inside room wall bounds', () => {
    const pos = { x: 25, z: -18 }
    resolveCircleBoxCollisions(pos, PLAYER_COLLISION_RADIUS, [column, pedestal])
    expect(pos.x).toBe(21.3)
    expect(pos.z).toBe(-12.6)
  })
})

describe('ArchiveScene solid environment collisions', () => {
  const prevDocument = globalThis.document

  beforeAll(() => {
    ;(globalThis as unknown as { document: unknown }).document = {
      createElement: () => ({
        width: 128,
        height: 128,
        getContext: () => ({
          createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
          putImageData: () => {},
        }),
      }),
    }
  })

  afterAll(() => {
    ;(globalThis as unknown as { document: unknown }).document = prevDocument
  })

  function createTestScene() {
    const held = new Set<string>()
    const pressed = new Set<string>()
    const input = {
      move: { x: 0, y: 0 },
      look: { x: 0, y: 0 },
      held: (action: string) => held.has(action),
      consume: (action: string) => pressed.delete(action),
      takeLook: () => ({ x: 0, y: 0 }),
    } as unknown as Input
    const renderer = { shadowMapSize: 512, render: () => {} } as unknown as Renderer
    const scene = new ArchiveScene(renderer, input, { initialCollected: [] })
    const player = (scene as unknown as { player: { position: { x: number; y: number; z: number } } }).player
    const walkSteps = (mx: number, my: number, steps: number, opts: { sprint?: boolean; jump?: boolean } = {}) => {
      input.move.x = mx
      input.move.y = my
      if (opts.sprint) held.add('sprint')
      else held.delete('sprint')
      if (opts.jump) pressed.add('jump')
      for (let i = 0; i < steps; i += 1) scene.step(1 / 60)
      input.move.x = 0
      input.move.y = 0
      held.delete('sprint')
    }
    return { scene, player, walkSteps }
  }

  it('prevents passing through columns, pedestal, statues, stands, table, torches, entrance, and walls', () => {
    const { player, walkSteps } = createTestScene()

    // 1. Central pedestal (walk forward -Z toward (0, -1.2))
    player.position.x = 0; player.position.z = 3.0
    walkSteps(0, 1, 90)
    expect(player.position.z).toBeGreaterThanOrEqual(-1.2 + 2.75 + PLAYER_COLLISION_RADIUS - 0.01)

    // 2. Column (12.7, 4.9) while sprinting and jumping
    player.position.x = 10.5; player.position.z = 4.9
    walkSteps(1, 0, 90, { sprint: true, jump: true })
    expect(player.position.x).toBeLessThanOrEqual(12.7 - 0.725 - PLAYER_COLLISION_RADIUS + 0.01)

    // 3. Statue A (-12.2, 1.4, parallel facing +X central hall)
    player.position.x = -9.0; player.position.z = 1.4
    walkSteps(-1, 0, 90)
    expect(player.position.x).toBeGreaterThanOrEqual(-12.2 + 1.32 + PLAYER_COLLISION_RADIUS - 0.001)

    // 4. Statue B (-12.2, -7.2, parallel facing +X central hall)
    player.position.x = -9.0; player.position.z = -7.2
    walkSteps(-1, 0, 90)
    expect(player.position.x).toBeGreaterThan(-10.7)

    // 5. Open Statue Court passage (rails removed) and nearby column (-12.7, 4.9)
    player.position.x = -11.0; player.position.z = 7.0
    walkSteps(0, 1, 60)
    expect(player.position.z).toBeLessThan(5.0)
    player.position.x = -12.7; player.position.z = 7.0
    walkSteps(0, 1, 90)
    expect(player.position.z).toBeGreaterThanOrEqual(4.9 + 0.725 + PLAYER_COLLISION_RADIUS - 0.01)

    // 6. Artifact display stands (10.6, -2.5) and (15.5, -2.5)
    player.position.x = 10.6; player.position.z = 0.0
    walkSteps(0, 1, 90)
    expect(player.position.z).toBeGreaterThanOrEqual(-2.5 + 1.4 + PLAYER_COLLISION_RADIUS - 0.01)

    player.position.x = 18.0; player.position.z = -2.5
    walkSteps(-1, 0, 90)
    expect(player.position.x).toBeGreaterThanOrEqual(15.5 + 1.4 + PLAYER_COLLISION_RADIUS - 0.01)

    // 7. Display table (12.2, 6.8)
    player.position.x = 12.2; player.position.z = 9.0
    walkSteps(0, 1, 90)
    expect(player.position.z).toBeGreaterThanOrEqual(6.8 + 1.1 + PLAYER_COLLISION_RADIUS - 0.01)

    // 8. Torch stand (20.6, 8.1) with expanded stepped sandstone base (half-extent 0.48)
    player.position.x = 19.0; player.position.z = 8.1
    walkSteps(1, 0, 90)
    expect(player.position.x).toBeLessThanOrEqual(20.6 - 0.48 - PLAYER_COLLISION_RADIUS + 0.01)

    // 9. Entrance pillar (7.1, 13.45)
    player.position.x = 7.1; player.position.z = 11.5
    walkSteps(0, -1, 90)
    expect(player.position.z).toBeLessThanOrEqual(13.45 - 0.725 - PLAYER_COLLISION_RADIUS + 0.01)

    // 10. Room walls & sealed gateways
    player.position.x = 19.0; player.position.z = -11.0
    walkSteps(1, 1, 120, { sprint: true })
    expect(player.position.x).toBe(21.3)
    expect(player.position.z).toBe(-12.6)
  })

  it('supports diagonal sliding, walking around obstacles, camera modes, and evidence proximity', () => {
    const { scene, player, walkSteps } = createTestScene()

    // Slide diagonally along the front face of the central pedestal
    player.position.x = 0; player.position.z = 2.1
    walkSteps(1, 1, 45)
    expect(player.position.x).toBeGreaterThan(1.5)
    expect(player.position.z).toBeGreaterThanOrEqual(-1.2 + 2.75 + PLAYER_COLLISION_RADIUS - 0.01)

    // Evidence proximity works when standing beside each evidence area
    player.position.x = 3.08 + PLAYER_COLLISION_RADIUS; player.position.z = -1.2
    expect(scene.getNearbyEvidence()?.id).toBe('record-fragment')

    player.position.x = -9.8; player.position.z = 1.2
    expect(scene.getNearbyEvidence()?.id).toBe('royal-seal')

    player.position.x = 20.9; player.position.z = -2.4
    expect(scene.getNearbyEvidence()?.id).toBe('missing-cartouche')

    // Camera switching remains intact and third-person stays inside walls & below roof
    expect(scene.toggleCameraMode()).toBe('third')
    player.position.x = 0; player.position.z = 11.2
    for (let i = 0; i < 60; i += 1) scene.step(1 / 60)
    expect(scene.camera.position.z).toBeLessThan(14.8)
    expect(scene.camera.position.y).toBeLessThan(11.3)
    expect(scene.toggleCameraMode()).toBe('first')
  })

  it('encloses the ceiling with a high temple roof and closes behind the player with a colliding south wall', () => {
    const { scene, player, walkSteps } = createTestScene()
    scene.scene.updateMatrixWorld(true)

    const roof = scene.scene.getObjectByName('Temple roof')
    expect(roof).toBeDefined()
    const roofBounds = new THREE.Box3().setFromObject(roof!)
    expect(roofBounds.min.y).toBeGreaterThanOrEqual(11.3)
    expect(roofBounds.min.x).toBeLessThanOrEqual(-24)
    expect(roofBounds.max.x).toBeGreaterThanOrEqual(24)
    expect(roofBounds.min.z).toBeLessThanOrEqual(-15)
    expect(roofBounds.max.z).toBeGreaterThanOrEqual(16)

    const southWall = scene.scene.getObjectByName('South temple wall')
    expect(southWall).toBeDefined()
    const southBounds = new THREE.Box3().setFromObject(southWall!)
    expect(southBounds.min.x).toBeLessThanOrEqual(-23.9)
    expect(southBounds.max.x).toBeGreaterThanOrEqual(23.9)
    expect(southBounds.max.y).toBeGreaterThanOrEqual(12.4)
    expect(southBounds.min.z).toBeGreaterThan(13.3)

    // Walking backwards (+Z) from start stops cleanly before the south wall / threshold
    player.position.x = 0; player.position.z = 11.2
    walkSteps(0, -1, 120, { sprint: true })
    expect(player.position.z).toBeLessThanOrEqual(13.101)

    // Wing sections of the south wall also keep the player inside the hall
    player.position.x = -16.0; player.position.z = 11.2
    walkSteps(0, -1, 120, { sprint: true })
    expect(player.position.z).toBeLessThanOrEqual(13.101)
  })

  it('grounds distinct bronze, gold, and lapis Egyptian vessels flush on both East Gallery basalt pedestals without handle overlap', () => {
    const { scene } = createTestScene()
    scene.scene.updateMatrixWorld(true)

    const basaltTopY = 1.55
    let totalTrianglesAllSix = 0

    for (const standX of [10.6, 15.5]) {
      const stand = scene.scene.getObjectByName(`East gallery artifact stand ${standX}`)
      expect(stand).toBeDefined()

      const bronze = stand!.getObjectByName('Bronze amphora vessel')
      const gold = stand!.getObjectByName('Gold unguent jar')
      const lapis = stand!.getObjectByName('Lapis stone vessel')
      expect(bronze).toBeDefined()
      expect(gold).toBeDefined()
      expect(lapis).toBeDefined()

      const vesselBounds = [bronze!, gold!, lapis!].map((v) => {
        const box = new THREE.Box3().setFromObject(v)
        expect(box.min.y).toBeCloseTo(basaltTopY, 4)
        expect(box.min.x).toBeGreaterThanOrEqual(standX - 0.7)
        expect(box.max.x).toBeLessThanOrEqual(standX + 0.7)
        expect(box.min.z).toBeGreaterThanOrEqual(-2.5 - 0.45)
        expect(box.max.z).toBeLessThanOrEqual(-2.5 + 0.45)
        return box
      })

      // Distinct silhouettes and heights (bronze amphora > gold unguent jar > lapis stone jar)
      const heights = vesselBounds.map((b) => b.max.y - b.min.y)
      expect(heights[0]).toBeGreaterThan(heights[1] + 0.25)
      expect(heights[1]).toBeGreaterThan(heights[2])

      // Verify bronze amphora handles and vessel bodies have zero triangle overlap and real 3D clearance
      for (const [a, b] of [
        [bronze!, gold!],
        [bronze!, lapis!],
        [gold!, lapis!],
      ] as const) {
        const clearance = measureMinTriangleClearance(a, b)
        expect(clearance.overlappingTriBoxes).toBe(0)
        expect(clearance.minDistance).toBeGreaterThan(0.05)
      }

      const countStats = (root: THREE.Object3D) => {
        let verts = 0
        let tris = 0
        root.traverse((obj) => {
          const mesh = obj as THREE.Mesh
          if (!mesh.isMesh) return
          const pos = mesh.geometry.attributes.position
          verts += pos.count
          tris += (mesh.geometry.index ? mesh.geometry.index.count : pos.count) / 3
        })
        return { verts, tris }
      }

      const bStats = countStats(bronze!)
      const gStats = countStats(gold!)
      const lStats = countStats(lapis!)
      expect(new Set([bStats.verts, gStats.verts, lStats.verts]).size).toBe(3)
      totalTrianglesAllSix += bStats.tris + gStats.tris + lStats.tris
    }

    expect(totalTrianglesAllSix).toBeLessThan(20000)
  })

  it('builds four grounded Egyptian standing torches with bronze braziers, multi-tongue curved fire, updated colliders, and flicker animation', () => {
    const { scene, player, walkSteps } = createTestScene()
    scene.scene.updateMatrixWorld(true)

    const torches = scene.scene.children.filter((obj) => obj.name === 'Ancient Egyptian standing torch')
    expect(torches.length).toBe(4)

    const expectedCoords = new Set(['-20.6,-8.6', '20.6,-8.6', '-20.6,8.1', '20.6,8.1'])
    let totalTorchTriangles = 0
    let totalGlowHalos = 0
    let totalEmberClouds = 0
    const sampleFlameMeshes: THREE.Mesh[] = []

    for (const torch of torches) {
      expect(expectedCoords.delete(`${torch.position.x},${torch.position.z}`)).toBe(true)

      const bounds = new THREE.Box3().setFromObject(torch)
      expect(bounds.min.y).toBeCloseTo(-0.05, 4)

      let flameCount = 0
      torch.traverse((obj) => {
        if ((obj as THREE.Points).isPoints) {
          const pts = obj as THREE.Points
          expect(pts.geometry.attributes.position.count).toBe(6)
          expect((pts.material as THREE.ShaderMaterial).uniforms.uTime).toBeDefined()
          totalEmberClouds += 1
          return
        }
        const mesh = obj as THREE.Mesh
        if (!mesh.isMesh) return
        expect(mesh.geometry.type).not.toBe('SphereGeometry')
        const pos = mesh.geometry.attributes.position
        const tris = (mesh.geometry.index ? mesh.geometry.index.count : pos.count) / 3
        totalTorchTriangles += tris

        if (mesh.userData.isTorchGlow) {
          totalGlowHalos += 1
          return
        }

        if (mesh.userData.isTorchFlame) {
          flameCount += 1
          sampleFlameMeshes.push(mesh)
          const flameBox = new THREE.Box3().setFromObject(mesh)
          expect(flameBox.min.y).toBeGreaterThanOrEqual(2.13)
          expect(flameBox.max.y).toBeLessThanOrEqual(3.25)
          expect((mesh.material as THREE.ShaderMaterial).uniforms.uTime).toBeDefined()
        }
      })

      expect(flameCount).toBe(7)
    }

    expect(expectedCoords.size).toBe(0)
    expect(totalGlowHalos).toBe(4)
    expect(totalEmberClouds).toBe(4)
    expect(totalTorchTriangles).toBeLessThan(20000)

    const torchLights = scene.scene.children.filter(
      (obj): obj is THREE.PointLight =>
        (obj as THREE.PointLight).isPointLight && Math.abs(obj.position.x) === 20.6 && obj.position.y === 2.7,
    )
    expect(torchLights.length).toBe(4)

    const initialScaleY = sampleFlameMeshes[0].scale.y
    const initialRotZ = sampleFlameMeshes[0].rotation.z
    const initialShaderTime = (sampleFlameMeshes[0].material as THREE.ShaderMaterial).uniforms.uTime.value
    const initialLightIntensity = torchLights[0].intensity
    scene.step(0.18)
    expect((sampleFlameMeshes[0].material as THREE.ShaderMaterial).uniforms.uTime.value).toBeGreaterThan(initialShaderTime)
    expect(sampleFlameMeshes[0].scale.y).not.toBe(initialScaleY)
    expect(sampleFlameMeshes[0].rotation.z).not.toBe(initialRotZ)
    expect(torchLights[0].intensity).not.toBe(initialLightIntensity)
    expect(Math.abs(torchLights[0].intensity - initialLightIntensity)).toBeLessThan(0.25)

    // Verify collision radius covers the wider 0.96x0.96 stepped sandstone base at all four corners
    for (const [tx, tz] of [
      [-20.6, -8.6],
      [20.6, -8.6],
      [-20.6, 8.1],
      [20.6, 8.1],
    ] as const) {
      const dirX = tx > 0 ? 1 : -1
      player.position.x = tx - dirX * 1.5
      player.position.y = 0
      player.position.z = tz
      walkSteps(dirX, 0, 90)
      if (dirX > 0) {
        expect(player.position.x).toBeLessThanOrEqual(tx - 0.48 - PLAYER_COLLISION_RADIUS + 0.01)
      } else {
        expect(player.position.x).toBeGreaterThanOrEqual(tx + 0.48 + PLAYER_COLLISION_RADIUS - 0.01)
      }
    }
  })
})

describe('Arabic localization & RTL audit', () => {
  const prevDocument = globalThis.document

  beforeAll(() => {
    ;(globalThis as unknown as { document: unknown }).document = {
      createElement: () => ({
        width: 128,
        height: 128,
        getContext: () => ({
          createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
          putImageData: () => {},
        }),
      }),
    }
  })

  afterAll(() => {
    ;(globalThis as unknown as { document: unknown }).document = prevDocument
  })

  it('presents all ArchiveScene evidence, objectives, and camera labels in Arabic', () => {
    const input = {
      move: { x: 0, y: 0 },
      look: { x: 0, y: 0 },
      held: () => false,
      consume: () => false,
      takeLook: () => ({ x: 0, y: 0 }),
    } as unknown as Input
    const renderer = { shadowMapSize: 512, render: () => {} } as unknown as Renderer
    const scene = new ArchiveScene(renderer, input, { initialCollected: [] })

    expect(scene.cameraModeLabel).toBe('منظور الشخص الأول')
    scene.toggleCameraMode()
    expect(scene.cameraModeLabel).toBe('منظور الشخص الثالث')

    expect(scene.getObjective()).toContain('السجل الناقص')
    expect(scene.collectEvidence('record-fragment')).toBe(true)
    expect(scene.getObjective()).toContain('ساحة التماثيل')
    expect(scene.collectEvidence('royal-seal')).toBe(true)
    expect(scene.getObjective()).toContain('النقوش الهيروغليفية')
    expect(scene.collectEvidence('missing-cartouche')).toBe(true)
    expect(scene.getObjective()).toContain('ثلاث بوابات مختومة')
  })

  it('renders RTL Arabic UI templates with LTR isolation on keycaps and no leaked English copy', async () => {
    const { ArchiveUi } = await import('../src/ui/archive-ui')

    const tpl = (ArchiveUi.prototype as unknown as { template(): string }).template()
    expect(tpl).toContain('السجل المفقود')
    expect(tpl).toContain('دخول قاعة الأرشيف')
    expect(tpl).toContain('دفتر التحقيق')
    expect(tpl).toContain('<div class="map-viewport" dir="ltr">')
    expect(tpl).toContain('<span dir="ltr">WASD</span>')
    expect(tpl).toContain('<span dir="ltr">Esc</span>')
    expect(tpl).toContain('العودة إلى القاعة')

    const visibleText = tpl
      .replace(/<[^>]+>/g, ' ')
      .replace(/\b(WASD|Shift|Space|Esc|W|A|S|D|E|N|C)\b/g, '')
      .replace(/\d+/g, '')
    expect(visibleText).not.toMatch(/[A-Za-z]/)
  })
})

type Rect2D = { minX: number; maxX: number; minZ: number; maxZ: number }
type Point2D = readonly [number, number]

async function buildTextureStrippedGlb(gltfUrl: URL, binUrl: URL): Promise<ArrayBuffer> {
  const fsModuleId: string = 'node:fs'
  const fs = (await import(/* @vite-ignore */ fsModuleId)) as {
    readFileSync(fileUrl: URL, encoding?: 'utf8'): string | Uint8Array
  }
  const gltfJson = JSON.parse(fs.readFileSync(gltfUrl, 'utf8') as string) as {
    images?: unknown
    textures?: unknown
    samplers?: unknown
    materials?: Array<{
      normalTexture?: unknown
      occlusionTexture?: unknown
      emissiveTexture?: unknown
      pbrMetallicRoughness?: {
        baseColorTexture?: unknown
        metallicRoughnessTexture?: unknown
      }
    }>
    buffers: Array<{ uri?: string }>
  }
  const binRaw = fs.readFileSync(binUrl) as Uint8Array

  const stripped = structuredClone(gltfJson)
  delete stripped.images
  delete stripped.textures
  delete stripped.samplers
  for (const mat of stripped.materials ?? []) {
    delete mat.normalTexture
    delete mat.occlusionTexture
    delete mat.emissiveTexture
    if (mat.pbrMetallicRoughness) {
      delete mat.pbrMetallicRoughness.baseColorTexture
      delete mat.pbrMetallicRoughness.metallicRoughnessTexture
    }
  }
  delete stripped.buffers[0].uri

  const jsonBytes = new TextEncoder().encode(JSON.stringify(stripped))
  const jsonPad = (4 - (jsonBytes.length % 4)) % 4
  const jsonChunk = new Uint8Array(jsonBytes.length + jsonPad)
  jsonChunk.fill(0x20)
  jsonChunk.set(jsonBytes, 0)

  const binPad = (4 - (binRaw.byteLength % 4)) % 4
  const binChunk = new Uint8Array(binRaw.byteLength + binPad)
  binChunk.set(binRaw, 0)

  const totalLength = 12 + 8 + jsonChunk.length + 8 + binChunk.length
  const glb = new Uint8Array(totalLength)
  const view = new DataView(glb.buffer)
  view.setUint32(0, 0x46546c67, true)
  view.setUint32(4, 2, true)
  view.setUint32(8, totalLength, true)
  view.setUint32(12, jsonChunk.length, true)
  view.setUint32(16, 0x4e4f534a, true)
  glb.set(jsonChunk, 20)
  const binOffset = 20 + jsonChunk.length
  view.setUint32(binOffset, binChunk.length, true)
  view.setUint32(binOffset + 4, 0x004e4942, true)
  glb.set(binChunk, binOffset + 8)

  return glb.buffer
}

function collectWorldTriangles(root: THREE.Object3D): THREE.Triangle[] {
  root.updateMatrixWorld(true)
  const triangles: THREE.Triangle[] = []
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh) return
    const pos = mesh.geometry.attributes.position
    const idx = mesh.geometry.index
    const count = idx ? idx.count : pos.count
    for (let i = 0; i < count; i += 3) {
      a.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(mesh.matrixWorld)
      b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(mesh.matrixWorld)
      c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(mesh.matrixWorld)
      triangles.push(new THREE.Triangle(a.clone(), b.clone(), c.clone()))
    }
  })
  return triangles
}

function measureMinTriangleClearance(a: THREE.Object3D, b: THREE.Object3D) {
  const trisA = collectWorldTriangles(a).filter((t) => t.getArea() > 1e-12)
  const trisB = collectWorldTriangles(b).filter((t) => t.getArea() > 1e-12)
  const boxA = new THREE.Box3()
  const boxesB = trisB.map((t) => new THREE.Box3().setFromPoints([t.a, t.b, t.c]))
  const p = new THREE.Vector3()
  let minDistSq = trisA[0].a.distanceToSquared(trisB[0].a)
  let overlappingTriBoxes = 0

  for (const ta of trisA) {
    boxA.setFromPoints([ta.a, ta.b, ta.c])
    for (let j = 0; j < trisB.length; j += 1) {
      const tb = trisB[j]
      const bb = boxesB[j]
      if (boxA.intersectsBox(bb)) overlappingTriBoxes += 1
      const dx = Math.max(0, boxA.min.x - bb.max.x, bb.min.x - boxA.max.x)
      const dy = Math.max(0, boxA.min.y - bb.max.y, bb.min.y - boxA.max.y)
      const dz = Math.max(0, boxA.min.z - bb.max.z, bb.min.z - boxA.max.z)
      const boxDistSq = dx * dx + dy * dy + dz * dz
      if (boxDistSq >= minDistSq) continue
      for (const va of [ta.a, ta.b, ta.c]) {
        tb.closestPointToPoint(va, p)
        if (Number.isFinite(p.x)) minDistSq = Math.min(minDistSq, va.distanceToSquared(p))
      }
      for (const vb of [tb.a, tb.b, tb.c]) {
        ta.closestPointToPoint(vb, p)
        if (Number.isFinite(p.x)) minDistSq = Math.min(minDistSq, vb.distanceToSquared(p))
      }
    }
  }

  return {
    overlappingTriBoxes,
    minDistance: Math.sqrt(minDistSq),
  }
}

function clipPolyHalfPlane(pts: Point2D[], nx: number, nz: number, rhs: number): Point2D[] {
  const out: Point2D[] = []
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i]
    const q = pts[(i + 1) % pts.length]
    const dp = nx * p[0] + nz * p[1] - rhs
    const dq = nx * q[0] + nz * q[1] - rhs
    if (dp <= 0) {
      out.push(p)
      if (dq > 0) {
        const t = dp / (dp - dq)
        out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])])
      }
    } else if (dq <= 0) {
      const t = dp / (dp - dq)
      out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])])
    }
  }
  return out
}

function clipPolyRect(pts: Point2D[], rect: Rect2D): Point2D[] {
  let clipped = clipPolyHalfPlane(pts, -1, 0, -rect.minX)
  if (!clipped.length) return []
  clipped = clipPolyHalfPlane(clipped, 1, 0, rect.maxX)
  if (!clipped.length) return []
  clipped = clipPolyHalfPlane(clipped, 0, -1, -rect.minZ)
  if (!clipped.length) return []
  return clipPolyHalfPlane(clipped, 0, 1, rect.maxZ)
}

function polygonArea2D(pts: Point2D[]): number {
  let area = 0
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i]
    const q = pts[(i + 1) % pts.length]
    area += p[0] * q[1] - q[0] * p[1]
  }
  return Math.abs(area) * 0.5
}

function clipSegmentRect(p: Point2D, q: Point2D, rect: Rect2D): [number, number] | null {
  let t0 = 0
  let t1 = 1
  const dx = q[0] - p[0]
  const dz = q[1] - p[1]
  const tests: Array<[number, number]> = [
    [-dx, p[0] - rect.minX],
    [dx, rect.maxX - p[0]],
    [-dz, p[1] - rect.minZ],
    [dz, rect.maxZ - p[1]],
  ]
  for (const [edgeP, edgeQ] of tests) {
    if (Math.abs(edgeP) < 1e-15) {
      if (edgeQ < -1e-12) return null
    } else {
      const ratio = edgeQ / edgeP
      if (edgeP < 0) {
        if (ratio > t1) return null
        if (ratio > t0) t0 = ratio
      } else {
        if (ratio < t0) return null
        if (ratio < t1) t1 = ratio
      }
    }
  }
  return [t0, t1]
}

function countTriangleObbContainmentFailures(
  triangles: readonly THREE.Triangle[],
  cx: number,
  cz: number,
  rotY: number,
  hx: number,
  hz: number,
): { areaFailures: number; edgeFailures: number; maxOutsideArea: number } {
  const cos = Math.cos(rotY)
  const sin = Math.sin(rotY)
  const toLocal = (p: { x: number; z: number }): Point2D => {
    const dx = p.x - cx
    const dz = p.z - cz
    return [dx * cos - dz * sin, dx * sin + dz * cos]
  }

  const rect: Rect2D = { minX: -hx, maxX: hx, minZ: -hz, maxZ: hz }

  let areaFailures = 0
  let edgeFailures = 0
  let maxOutsideArea = 0

  for (const tri of triangles) {
    const tri2: Point2D[] = [toLocal(tri.a), toLocal(tri.b), toLocal(tri.c)]
    const areaTotal = polygonArea2D(tri2)
    const areaCovered = polygonArea2D(clipPolyRect(tri2, rect))
    const outside = Math.max(0, areaTotal - areaCovered)
    if (outside > maxOutsideArea) maxOutsideArea = outside
    if (outside > 1e-10) areaFailures += 1

    for (let i = 0; i < 3; i += 1) {
      const p = tri2[i]
      const q = tri2[(i + 1) % 3]
      const seg = clipSegmentRect(p, q, rect)
      if (!seg || seg[0] > 1e-10 || seg[1] < 1 - 1e-10) edgeFailures += 1
    }
  }

  return { areaFailures, edgeFailures, maxOutsideArea }
}

function minChebyshevBoxClearance(triangles: readonly THREE.Triangle[], box: THREE.Box3): number {
  if (triangles.some((t) => box.intersectsTriangle(t))) return 0
  let lo = 0
  let hi = 2
  for (let i = 0; i < 36; i += 1) {
    const mid = (lo + hi) * 0.5
    const expanded = box.clone().expandByScalar(mid)
    if (triangles.some((t) => expanded.intersectsTriangle(t))) hi = mid
    else lo = mid
  }
  return hi
}

describe('Amenhotep III GLTF statue integration', () => {
  const prevDocument = globalThis.document

  beforeAll(() => {
    ;(globalThis as unknown as { document: unknown }).document = {
      createElement: () => ({
        width: 128,
        height: 128,
        getContext: () => ({
          createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
          putImageData: () => {},
        }),
      }),
    }
  })

  afterAll(() => {
    ;(globalThis as unknown as { document: unknown }).document = prevDocument
  })

  it('normalizes real GLTF geometry, rests flush at y = -0.05 without hitting paving strips, and fits completely within OBB unions and seal clearance', async () => {
    const glbBuffer = await buildTextureStrippedGlb(
      new URL('../public/models/amenhotep-iii/scene.gltf', import.meta.url),
      new URL('../public/models/amenhotep-iii/scene.bin', import.meta.url),
    )

    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      new GLTFLoader().parse(glbBuffer, '', resolve, reject)
    })

    let meshCount = 0
    let vertexCount = 0
    let triangleCount = 0
    gltf.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      meshCount += 1
      const pos = mesh.geometry.attributes.position
      vertexCount += pos.count
      triangleCount += (mesh.geometry.index ? mesh.geometry.index.count : pos.count) / 3
    })
    expect(meshCount).toBe(2)
    expect(vertexCount).toBe(13023)
    expect(triangleCount).toBe(23698)

    const template = normalizeStatueTemplate(gltf.scene, AMENHOTEP_STATUE_HEIGHT)
    const localBounds = new THREE.Box3().setFromObject(template)
    const localSize = localBounds.getSize(new THREE.Vector3())
    const localCenter = localBounds.getCenter(new THREE.Vector3())
    expect(localSize.y).toBeCloseTo(AMENHOTEP_STATUE_HEIGHT, 4)
    expect(localBounds.min.y).toBeCloseTo(0, 5)
    expect(localCenter.x).toBeCloseTo(0, 5)
    expect(localCenter.z).toBeCloseTo(0, 5)

    // Verify face normals in the upper head band (72%..92% height) face -Z after Math.PI pivot rotation.
    let faceNegZ = 0
    let facePosZ = 0
    const v = new THREE.Vector3()
    const n = new THREE.Vector3()
    const normalMatrix = new THREE.Matrix3()
    template.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh || !mesh.geometry.attributes.normal) return
      const pos = mesh.geometry.attributes.position
      const nrm = mesh.geometry.attributes.normal
      normalMatrix.getNormalMatrix(mesh.matrixWorld)
      for (let i = 0; i < pos.count; i += 1) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
        if (v.y < AMENHOTEP_STATUE_HEIGHT * 0.72 || v.y > AMENHOTEP_STATUE_HEIGHT * 0.92) continue
        n.fromBufferAttribute(nrm, i).applyMatrix3(normalMatrix).normalize()
        if (n.z < -0.5) faceNegZ += 1
        else if (n.z > 0.5) facePosZ += 1
      }
    })
    expect(faceNegZ).toBeGreaterThan(facePosZ)

    const statueA = template.clone()
    statueA.position.set(-12.2, -0.05, 1.4)
    statueA.rotation.y = STATUE_COURT_YAW

    const statueB = template.clone()
    statueB.position.set(-12.2, -0.05, -7.2)
    statueB.rotation.y = STATUE_COURT_YAW
    statueB.scale.setScalar(0.92)

    const boundsA = new THREE.Box3().setFromObject(statueA)
    const boundsB = new THREE.Box3().setFromObject(statueB)
    expect(boundsA.min.y).toBeCloseTo(-0.05, 5)
    expect(boundsB.min.y).toBeCloseTo(-0.05, 5)

    // Verify both statues share the exact same world-space yaw and face parallel (+X) into the central hall.
    expect(statueA.rotation.y).toBe(statueB.rotation.y)
    const forwardA = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), statueA.rotation.y)
    const forwardB = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), statueB.rotation.y)
    expect(forwardA.x).toBeCloseTo(1, 5)
    expect(forwardA.z).toBeCloseTo(0, 5)
    expect(forwardB.x).toBeCloseTo(1, 5)
    expect(forwardB.z).toBeCloseTo(0, 5)

    const trisA = collectWorldTriangles(statueA)
    const trisB = collectWorldTriangles(statueB)
    expect(trisA.length).toBe(23698)
    expect(trisB.length).toBe(23698)

    // Verify against actual ArchiveScene floor paving strips and statue group setup.
    const input = {
      move: { x: 0, y: 0 },
      look: { x: 0, y: 0 },
      held: () => false,
      consume: () => false,
      takeLook: () => ({ x: 0, y: 0 }),
    } as unknown as Input
    const renderer = { shadowMapSize: 512, render: () => {} } as unknown as Renderer
    const archiveScene = new ArchiveScene(renderer, input, { initialCollected: [] })

    const statueGroup = archiveScene.scene.getObjectByName('Amenhotep III statues')
    expect(statueGroup).toBeDefined()
    expect(statueGroup?.children.length).toBe(0)

    const pavingGroup = archiveScene.scene.getObjectByName('Floor paving strips')
    expect(pavingGroup).toBeDefined()
    archiveScene.scene.updateMatrixWorld(true)

    const stripBoxes: THREE.Box3[] = []
    pavingGroup?.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (mesh.isMesh) stripBoxes.push(new THREE.Box3().setFromObject(mesh))
    })
    expect(stripBoxes.length).toBe(21)

    for (const stripBox of stripBoxes) {
      expect(trisA.some((t) => stripBox.intersectsTriangle(t))).toBe(false)
      expect(trisB.some((t) => stripBox.intersectsTriangle(t))).toBe(false)
    }

    // Complete analytical triangle-vs-OBB containment (interior + edges) matching buildStatueCourt() colliders.
    const containA = countTriangleObbContainmentFailures(trisA, -12.2, 1.4, STATUE_COURT_YAW, 0.95, 1.32)
    const containB = countTriangleObbContainmentFailures(trisB, -12.2, -7.2, STATUE_COURT_YAW, 0.95 * 0.92, 1.32 * 0.92)
    expect(containA.areaFailures).toBe(0)
    expect(containA.edgeFailures).toBe(0)
    expect(containB.areaFailures).toBe(0)
    expect(containB.edgeFailures).toBe(0)

    // Triangle-vs-Box3 clearance for royal seal plinth & seal at (-10.8, 0..1.25, -0.45).
    const sealParts = [
      new THREE.Box3(new THREE.Vector3(-11.26, -0.06, -0.78), new THREE.Vector3(-10.34, 0.12, -0.12)),
      new THREE.Box3(new THREE.Vector3(-11.13, 0.1, -0.66), new THREE.Vector3(-10.47, 1.06, -0.24)),
      new THREE.Box3(new THREE.Vector3(-11.21, 1.04, -0.72), new THREE.Vector3(-10.39, 1.2, -0.18)),
      new THREE.Box3(new THREE.Vector3(-11.19, 1.19, -0.7), new THREE.Vector3(-10.41, 1.31, -0.2)),
      new THREE.Box3(new THREE.Vector3(-10.87, 1.295, -0.52), new THREE.Vector3(-10.73, 1.365, -0.38)),
    ]
    for (const part of sealParts) {
      expect(trisA.some((t) => part.intersectsTriangle(t))).toBe(false)
      expect(trisB.some((t) => part.intersectsTriangle(t))).toBe(false)
      expect(minChebyshevBoxClearance(trisA, part)).toBeGreaterThan(0.5)
    }
  })
})

describe('world-aware third-person camera bounds', () => {
  it('keeps the legacy Archive default and accepts independent Land bounds', () => {
    const defaultFraction = computeCameraArmFraction(0, 11.2, 0, 5.2, [])
    const archiveFraction = computeCameraArmFraction(0, 11.2, 0, 5.2, [], 0.24, { minX: -22.2, maxX: 22.2, minZ: -13.6, maxZ: 14.55 })
    const landFraction = computeCameraArmFraction(0, 0, 0, -20, [], 0.24, { minX: -35, maxX: 35, minZ: -8, maxZ: 33 })
    expect(defaultFraction).toBeCloseTo(archiveFraction, 6)
    expect(landFraction).toBeLessThan(1)
  })

  it('shortens the arm against an active world collider but ignores an inactive one', () => {
    const active = [{ x: 0, z: -2, hx: 1, hz: 0.5, cos: 1, sin: 0, active: true }]
    const inactive = [{ ...active[0], active: false }]
    const blocked = computeCameraArmFraction(0, 0, 0, -5, active, 0.24, { minX: -20, maxX: 20, minZ: -20, maxZ: 20 })
    const clear = computeCameraArmFraction(0, 0, 0, -5, inactive, 0.24, { minX: -20, maxX: 20, minZ: -20, maxZ: 20 })
    expect(blocked).toBeLessThan(clear)
  })
})

describe('Land collision and transition foundations', () => {
  it('activates the LAND objective, discovers one evidence clue, prevents duplicates, and restores progress', async () => {
    let interactPressed = false
    const saved: string[][] = []
    const input = {
      move: { x: 0, y: 0 },
      look: { x: 0, y: 0 },
      held: () => false,
      consume: (action: string) => action === 'interact' && interactPressed ? (interactPressed = false, true) : false,
      takeLook: () => ({ x: 0, y: 0 }),
    } as unknown as Input
    const renderer = { shadowMapSize: 128, render: () => {}, invalidateShadows: () => undefined } as unknown as Renderer
    const controller = new ExplorerController(renderer, input)
    const land = new LandWorld(renderer, controller, input, { onProgress: collected => saved.push(collected) })
    await land.ready
    controller.setPose(new THREE.Vector3(6.5, 0, -2), Math.PI)

    const initial = land.getHudState()
    expect(initial.objective).toContain('شظية ختم الأرض')
    expect(initial.nearbyEvidence?.id).toBe(LAND_EVIDENCE_ID)
    interactPressed = true
    expect(land.consumeInteraction()).toEqual({ type: 'evidence', evidenceId: LAND_EVIDENCE_ID })
    expect(land.collectEvidence(LAND_EVIDENCE_ID)).toBe(true)
    expect(land.collectEvidence(LAND_EVIDENCE_ID)).toBe(false)
    expect(land.getHudState()).toMatchObject({ progress: 1, total: 1, collected: [LAND_EVIDENCE_ID] })
    expect(land.getHudState().objective).toContain('اكتملت')
    expect(saved).toEqual([[LAND_EVIDENCE_ID]])

    const restored = new LandWorld(renderer, controller, input, { initialCollected: saved[0] })
    await restored.ready
    expect(restored.getHudState()).toMatchObject({ progress: 1, total: 1, collected: [LAND_EVIDENCE_ID] })
    expect(restored.getHudState().nearbyEvidence).toBeUndefined()
    land.dispose()
    restored.dispose()
  })

  it('keeps the LAND spawn and central traversal path outside blocking colliders', () => {
    const colliders = createLandColliders()
    const samples = [{ x: LAND_SPAWN.x, z: LAND_SPAWN.z }, { x: 0, z: 0 }, { x: 0, z: -7 }, { x: 0, z: -20 }]
    for (const sample of samples) {
      const before = { ...sample }
      resolveCircleBoxCollisions(sample, PLAYER_COLLISION_RADIUS, colliders, { minX: -32, maxX: 32, minZ: -32, maxZ: 30 })
      expect(sample).toEqual(before)
    }
  })

  it('keeps a gateway collider active until explicitly deactivated', () => {
    const gateway = createLandColliders().find(collider => collider.x === 0 && collider.z === 9)!
    const activePosition = { x: 0, z: 9 }
    resolveCircleBoxCollisions(activePosition, PLAYER_COLLISION_RADIUS, [gateway])
    expect(activePosition).not.toEqual({ x: 0, z: 9 })

    gateway.active = false
    const openPosition = { x: 0, z: 9 }
    resolveCircleBoxCollisions(openPosition, PLAYER_COLLISION_RADIUS, [gateway])
    expect(openPosition).toEqual({ x: 0, z: 9 })
  })

  it('restores the gateway collider after rollback', () => {
    const gateway = createLandColliders().find(collider => collider.x === 0 && collider.z === 9)!
    gateway.active = false
    gateway.active = true
    const position = { x: 0, z: 9 }
    resolveCircleBoxCollisions(position, PLAYER_COLLISION_RADIUS, [gateway])
    expect(position).not.toEqual({ x: 0, z: 9 })
  })

  it('reparents the single shared player root between world scenes', () => {
    const controller = new ExplorerController({ invalidateShadows: () => undefined } as Renderer, {} as Input)
    const archiveScene = new THREE.Scene()
    const landScene = new THREE.Scene()
    controller.attachTo(archiveScene)
    expect(controller.player.parent).toBe(archiveScene)
    controller.detach()
    controller.attachTo(landScene)
    expect(controller.player.parent).toBe(landScene)
  })

  it('opens the real LAND gateway while locked and disables its collision only after opening', async () => {
    let interactPressed = true
    const input = {
      move: { x: 0, y: 0 },
      look: { x: 0, y: 0 },
      held: () => false,
      consume: (action: string) => action === 'interact' && interactPressed ? (interactPressed = false, true) : false,
      takeLook: () => ({ x: 0, y: 0 }),
    } as unknown as Input
    const renderer = { shadowMapSize: 128, render: () => {}, invalidateShadows: () => undefined } as unknown as Renderer
    const controller = new ExplorerController(renderer, input)
    const land = new LandWorld(renderer, controller, input)
    await land.ready
    controller.setPose(new THREE.Vector3(0, 0, 9), Math.PI)
    const gateway = land.getCollisionContext().colliders.find(collider => collider.x === 0 && collider.z === 9)!
    land.scene.updateMatrixWorld(true)
    const closedLeftLeaf = land.scene.getObjectByName('LAND return left leaf')!
    const closedRightLeaf = land.scene.getObjectByName('LAND return right leaf')!
    const centralPassage = new THREE.Box3(new THREE.Vector3(-0.38, 0, 8.30), new THREE.Vector3(0.38, 5.2, 8.55))
    expect(new THREE.Box3().setFromObject(closedLeftLeaf).intersectsBox(centralPassage) || new THREE.Box3().setFromObject(closedRightLeaf).intersectsBox(centralPassage)).toBe(true)

    expect(gateway.active).toBe(true)
    expect(land.consumeInteraction()?.type).toBe('return-to-archive')
    land.setInputLocked(true)
    land.step(0.05)
    expect(gateway.active).toBe(true)

    const activeCamera = computeCameraArmFraction(0, 14, 0, -5, [gateway], 0.24, { minX: -35, maxX: 35, minZ: -35, maxZ: 33 })
    for (let i = 0; i < 120; i += 1) land.step(0.05)
    expect(gateway.active).toBe(false)
    const inactiveCamera = computeCameraArmFraction(0, 14, 0, -5, [gateway], 0.24, { minX: -35, maxX: 35, minZ: -35, maxZ: 33 })
    expect(activeCamera).toBeLessThan(inactiveCamera)

    land.attachPlayer()
    expect(controller.player.parent).toBe(land.scene)
    land.scene.updateMatrixWorld(true)
    const leftLeaf = land.scene.getObjectByName('LAND return left leaf')!
    const rightLeaf = land.scene.getObjectByName('LAND return right leaf')!
    expect(new THREE.Box3().setFromObject(leftLeaf).intersectsBox(centralPassage)).toBe(false)
    expect(new THREE.Box3().setFromObject(rightLeaf).intersectsBox(centralPassage)).toBe(false)
    expect(centralPassage.max.x - centralPassage.min.x).toBeGreaterThanOrEqual(PLAYER_COLLISION_RADIUS * 2)

    land.dispose()
    expect(controller.player.parent).toBeNull()
    expect(land.scene.children).toHaveLength(0)
    expect(() => land.dispose()).not.toThrow()
  })
})
