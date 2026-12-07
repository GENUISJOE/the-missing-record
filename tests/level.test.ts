import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CONFIG } from '../src/game/config'
import { ArchiveScene, EVIDENCE, NARMER_PALETTE_DISPLAY, PLAYER_COLLISION_RADIUS, STATUE_INFOS, STATUE_PLACEMENTS, VESSEL_STAND_POSITIONS, normalizeModelTemplate, resolveCircleBoxCollisions, type BoxCollider } from '../src/game/archive'
import { getNarmerPlinthTopY, getStatuePlinthTopY } from '../src/game/archive/statues'
import type { Input } from '../src/engine/input'
import type { Renderer } from '../src/engine/renderer'
import { ISLANDS, planStones, rng } from '../src/game/world'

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

    // 3. Left-side Hatshepsut plinth (-11.4, 2.2) & Thutmose III plinth (-11.4, -6.8)
    player.position.x = -9.0; player.position.z = 2.2
    walkSteps(-1, 0, 90)
    expect(player.position.x).toBeGreaterThanOrEqual(-11.4 + 1.15 + PLAYER_COLLISION_RADIUS - 0.01)

    player.position.x = -9.0; player.position.z = -6.8
    walkSteps(-1, 0, 90)
    expect(player.position.x).toBeGreaterThanOrEqual(-11.4 + 1.15 + PLAYER_COLLISION_RADIUS - 0.01)

    // 4. Right-side Senusret III plinth (10.2, 2.2), Narmer Palette plinth (10.2, -2.3), & Horemheb plinth (10.2, -6.8)
    player.position.x = 7.8; player.position.z = 2.2
    walkSteps(1, 0, 90)
    expect(player.position.x).toBeLessThanOrEqual(10.2 - 1.375 - PLAYER_COLLISION_RADIUS + 0.01)

    player.position.x = 8.4; player.position.z = -2.3
    walkSteps(1, 0, 90)
    expect(player.position.x).toBeLessThanOrEqual(10.2 - 0.48 - PLAYER_COLLISION_RADIUS + 0.01)

    player.position.x = 7.8; player.position.z = -6.8
    walkSteps(1, 0, 90)
    expect(player.position.x).toBeLessThanOrEqual(10.2 - 1.275 - PLAYER_COLLISION_RADIUS + 0.01)

    // 5. Open Statue Court passage (rails removed) and nearby column (-12.7, 4.9)
    player.position.x = -11.0; player.position.z = 7.0
    walkSteps(0, 1, 60)
    expect(player.position.z).toBeLessThan(5.0)
    player.position.x = -12.7; player.position.z = 7.0
    walkSteps(0, 1, 90)
    expect(player.position.z).toBeGreaterThanOrEqual(4.9 + 0.725 + PLAYER_COLLISION_RADIUS - 0.01)

    // 6. Farther East Gallery artifact display stand (15.5, -2.5) remains solid while removed stand (10.6) is open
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
    expect(scene.getNearbyEvidence()?.id).toBe('stone-palette-fragment')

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

  it('removes the closer 10.6 vessel stand while grounding bronze, gold, and lapis vessels flush on the preserved 15.5 East Gallery stand', () => {
    const { scene } = createTestScene()
    scene.scene.updateMatrixWorld(true)

    expect(VESSEL_STAND_POSITIONS).toEqual([{ x: 15.5, z: -2.5 }])
    expect(scene.scene.getObjectByName('East gallery artifact stand 10.6')).toBeUndefined()

    const basaltTopY = 1.55
    const standX = 15.5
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
    expect(bStats.tris + gStats.tris + lStats.tris).toBeLessThan(10000)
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

  it('displays a grounded multi-material stone palette fragment in Statue Court instead of the old royal seal', () => {
    const { scene } = createTestScene()
    scene.scene.updateMatrixWorld(true)

    const plinth = scene.scene.getObjectByName('Stone palette fragment plinth')
    const display = scene.scene.getObjectByName('Stone palette fragment display')
    expect(plinth).toBeDefined()
    expect(display).toBeDefined()

    const plinthBounds = new THREE.Box3().setFromObject(plinth!)
    expect(plinthBounds.min.y).toBeCloseTo(-0.06, 2)
    expect(plinthBounds.max.y).toBeCloseTo(1.2, 2)

    const displayBounds = new THREE.Box3().setFromObject(display!)
    expect(displayBounds.min.y).toBeGreaterThanOrEqual(1.19)
    expect(displayBounds.max.y).toBeGreaterThan(1.65)
    expect(displayBounds.max.y).toBeLessThan(1.88)

    const materialIds = new Set<string>()
    let meshCount = 0
    display!.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      meshCount += 1
      if (!Array.isArray(mesh.material)) materialIds.add(mesh.material.uuid)
    })
    expect(meshCount).toBeGreaterThanOrEqual(3)
    expect(materialIds.size).toBeGreaterThanOrEqual(3)
  })

  it('displays a grounded carved stone cartouche tablet directly beneath the missing-cartouche indicator with a visible gap', () => {
    const { scene, player, walkSteps } = createTestScene()
    scene.scene.updateMatrixWorld(true)

    const plinth = scene.scene.getObjectByName('Missing cartouche plinth')
    const display = scene.scene.getObjectByName('Missing cartouche display')
    const marker = scene.scene.getObjectByName('Evidence marker: الخرطوش المفقود')
    expect(plinth).toBeDefined()
    expect(display).toBeDefined()
    expect(marker).toBeDefined()

    const plinthBounds = new THREE.Box3().setFromObject(plinth!)
    expect(plinthBounds.min.y).toBeCloseTo(-0.06, 2)
    expect(plinthBounds.max.y).toBeCloseTo(1.2, 2)

    const displayBounds = new THREE.Box3().setFromObject(display!)
    expect(displayBounds.min.y).toBeGreaterThanOrEqual(1.19)
    expect(displayBounds.max.y).toBeGreaterThan(1.85)
    expect(displayBounds.max.y).toBeLessThan(1.98)

    const markerBounds = new THREE.Box3().setFromObject(marker!)
    const displayCenter = displayBounds.getCenter(new THREE.Vector3())
    const markerCenter = markerBounds.getCenter(new THREE.Vector3())
    expect(markerCenter.x).toBeCloseTo(displayCenter.x, 1)
    expect(markerCenter.z).toBeCloseTo(displayCenter.z, 1)
    expect(markerBounds.min.y - displayBounds.max.y).toBeGreaterThan(0.12)

    const materialIds = new Set<string>()
    let meshCount = 0
    display!.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      meshCount += 1
      if (!Array.isArray(mesh.material)) materialIds.add(mesh.material.uuid)
    })
    expect(meshCount).toBeGreaterThanOrEqual(4)
    expect(materialIds.size).toBeGreaterThanOrEqual(4)

    // Walking toward the cartouche plinth stops cleanly at the solid pedestal within interaction range
    player.position.x = 18.5
    player.position.y = 0
    player.position.z = -2.4
    walkSteps(1, 0, 90)
    expect(player.position.x).toBeLessThan(20.9)
    expect(scene.getNearbyEvidence()?.id).toBe('missing-cartouche')

    expect(marker!.visible).toBe(true)
    expect(scene.collectEvidence('missing-cartouche')).toBe(true)
    expect(marker!.visible).toBe(false)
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
    expect(scene.getObjective()).toContain('الجناح الغربي')
    expect(scene.getObjective()).toContain('الجزء المفقود من اللوحة الحجرية')
    expect(scene.getObjective()).not.toContain('الختم الملكي المنقول')
    expect(scene.collectEvidence('stone-palette-fragment')).toBe(true)
    expect(scene.getObjective()).toContain('النقوش الهيروغليفية')
    expect(scene.collectEvidence('missing-cartouche')).toBe(true)
    expect(scene.getObjective()).toContain('ثلاث بوابات مختومة')

    const paletteRecord = scene.getEvidence('stone-palette-fragment')
    expect(paletteRecord?.title).toBe('الجزء المفقود من اللوحة الحجرية')
    expect(paletteRecord?.description).toContain('صلاية الملك نعرمر')
    expect(paletteRecord?.fictionalNote).toBe(
      'الشظية الموجودة في اللعبة عنصر متخيّل، ولا يعني وجودها أن صلاية الملك نعرمر الحقيقية مفقودة.',
    )
    expect(paletteRecord?.clue).toContain('صلاية الملك نعرمر')
    expect(scene.getEvidence('royal-seal' as never)).toBeUndefined()
  })

  it('renders RTL Arabic UI templates with LTR isolation on keycaps and no leaked English copy', async () => {
    const { ArchiveUi } = await import('../src/ui/archive-ui')

    const tpl = (ArchiveUi.prototype as unknown as { template(): string }).template()
    expect(tpl).toContain('السجل المفقود')
    expect(tpl).toContain('دخول قاعة الأرشيف')
    expect(tpl).toContain('دفتر التحقيق')
    expect(tpl).toContain('الجزء المفقود من اللوحة الحجرية')
    expect(tpl).not.toContain('الختم الملكي المنقول')
    expect(tpl).not.toContain('data-action="collect-evidence"')
    expect(tpl).not.toContain('أرشفة هذا الدليل')
    expect(tpl).toContain('data-action="back-to-notebook"')
    expect(tpl).toContain('class="inspection-body"')
    expect(tpl).toContain('<div class="map-viewport" dir="ltr">')
    expect(tpl).toContain('<span dir="ltr">WASD</span>')
    expect(tpl).toContain('<span dir="ltr">Esc</span>')
    expect(tpl).toContain('العودة إلى القاعة')
    expect(tpl).toContain('data-action="settings"')
    expect(tpl).toContain('⚙')
    expect(tpl).toContain('class="settings-panel"')
    expect(tpl).toContain('data-action="quality"')
    expect(tpl).toContain('data-action="mute"')

    const headerActionsMatch = tpl.match(/<div class="header-actions">([\s\S]*?)<\/div>\s*<\/header>/)
    expect(headerActionsMatch).toBeTruthy()
    const headerActionsHtml = headerActionsMatch![1]
    const beforeSettingsControl = headerActionsHtml.split('<div class="settings-control">')[0]
    expect(beforeSettingsControl).not.toContain('quality-chip')
    expect(beforeSettingsControl).not.toContain('mute-chip')

    const visibleText = tpl
      .replace(/<[^>]+>/g, ' ')
      .replace(/\b(WASD|Shift|Space|Esc|W|A|S|D|E|N|C)\b/g, '')
      .replace(/\d+/g, '')
    expect(visibleText).not.toMatch(/[A-Za-z]/)
  })
})

describe('Educational Collectibles & Archive content and collection behavior', () => {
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

  it('does not auto-collect on proximity alone and collects once on deliberate interaction', () => {
    let interactQueued = false
    const input = {
      move: { x: 0, y: 0 },
      look: { x: 0, y: 0 },
      held: () => false,
      consume: (action: string) => {
        if (action === 'interact' && interactQueued) {
          interactQueued = false
          return true
        }
        return false
      },
      takeLook: () => ({ x: 0, y: 0 }),
    } as unknown as Input
    const renderer = { shadowMapSize: 512, render: () => {} } as unknown as Renderer
    const scene = new ArchiveScene(renderer, input, { initialCollected: [] })

    const player = (scene as unknown as { player: THREE.Object3D }).player
    for (const record of EVIDENCE) {
      player.position.set(record.position.x, 0, record.position.z + 1.8)
      const countBefore = scene.progressCount
      expect(scene.getNearbyEvidence()?.id).toBe(record.id)
      expect(scene.consumeInteraction()).toBeUndefined()
      expect(scene.progressCount).toBe(countBefore)

      interactQueued = true
      const interacted = scene.consumeInteraction()
      expect(interacted?.id).toBe(record.id)
      expect(scene.collectEvidence(interacted!.id)).toBe(true)
      expect(scene.collectEvidence(interacted!.id)).toBe(false)
      expect(scene.progressCount).toBe(countBefore + 1)
      expect(scene.getNearbyEvidence()?.id).not.toBe(record.id)
    }

    expect(scene.collectedIds).toHaveLength(3)
  })

  it('matches approved textbook facts, terminology, references, and fictional distinctions for all 3 items', () => {
    expect(EVIDENCE).toHaveLength(3)

    const recordFragment = EVIDENCE.find(item => item.id === 'record-fragment')!
    expect(recordFragment.discovery.explanation).toContain('مثالين مهمين على مصادر دراسة التاريخ المكتوبة إلى جانب مصادر أخرى')
    expect(recordFragment.discovery.explanation).not.toContain('بطريقتين مختلفتين')
    expect(recordFragment.discovery.explanation).toContain('بوصفه نقشًا غائرًا')
    expect(recordFragment.discovery.explanation).toContain('بردية إيبرس')
    expect(recordFragment.discovery.reference).toContain('ص 15–17')
    expect(recordFragment.archive.sections).toHaveLength(2)
    expect(recordFragment.archive.sections[0].body).toContain('مثالًا على النقش الغائر')
    expect(recordFragment.archive.sections[1].body).toContain('بردية إيبرس')
    expect(recordFragment.archive.terms.find(t => t.term === 'حجر رشيد')?.definition).toContain('مثال لنقش غائر')
    expect(recordFragment.archive.textbookFacts).toContain('مثالًا على النقش الغائر')

    const cartouche = EVIDENCE.find(item => item.id === 'missing-cartouche')!
    expect(cartouche.discovery.explanation).toContain('نقشًا غائرًا مثل حجر رشيد')
    expect(cartouche.discovery.fictionalNote).toContain('لا تشرح مصطلح «الخرطوش»')
    expect(cartouche.discovery.reference).toContain('ص 16')
    expect(cartouche.archive.intro).toContain('نموذجًا لنقش غائر')
    expect(cartouche.archive.terms.find(t => t.term === 'النقش الغائر')).toBeDefined()
    expect(cartouche.archive.textbookFacts).toContain('بوصفه نقشًا غائرًا')
    expect(cartouche.archive.textbookLimitation).toContain('لا تتضمن صفحات الكتاب المدرسي المستشهد بها تعريفًا لمصطلح «الخرطوش»')

    const palette = EVIDENCE.find(item => item.id === 'stone-palette-fragment')!
    expect(palette.discovery.explanation).toContain('وبنى مدينة منف المعروفة بالقلعة البيضاء')
    expect(palette.discovery.explanation).not.toContain('أصبحت مركزًا سياسيًا مهمًا')
    expect(palette.discovery.explanation).not.toContain('عاصمة')
    expect(palette.discovery.reference).toContain('ص 16')
    expect(palette.discovery.reference).toContain('ص 33–34')
    expect(palette.discovery.fictionalNote).toBe(
      'الشظية الموجودة في اللعبة عنصر متخيّل، ولا يعني وجودها أن صلاية الملك نعرمر الحقيقية مفقودة.',
    )
    expect(palette.archive.sections).toHaveLength(3)
    expect(palette.archive.sections[1].body).toContain('وبنى مدينة منف المعروفة بالقلعة البيضاء')
    expect(palette.archive.sections[1].body).not.toContain('أصبحت مركزًا سياسيًا مهمًا')
    expect(palette.archive.textbookFacts).toContain('وبنى مدينة منف المعروفة بالقلعة البيضاء')
    expect(palette.archive.fictionalElements).toContain(
      'الشظية الموجودة في اللعبة عنصر متخيّل، ولا يعني وجودها أن صلاية الملك نعرمر الحقيقية مفقودة.',
    )

    for (const item of EVIDENCE) {
      expect(item.discovery.explanation).not.toBe(item.archive.intro)
      const valuesText = [
        item.discovery.explanation,
        item.discovery.significance,
        item.discovery.reference,
        item.discovery.fictionalNote,
        ...item.discovery.terms.flatMap(t => [t.term, t.definition]),
        item.archive.intro,
        item.archive.significance,
        item.archive.reference,
        item.archive.textbookFacts,
        item.archive.textbookLimitation ?? '',
        item.archive.fictionalElements,
        ...item.archive.sections.flatMap(s => [s.heading, s.body]),
        ...item.archive.terms.flatMap(t => [t.term, t.definition]),
      ].join(' ')
      expect(valuesText).not.toMatch(/[A-Za-z]/)
    }
  })

  it('positions four royal statues symmetrically (left Hatshepsut/Thutmose III, right Senusret III/Horemheb) with centered Narmer Palette and exact Grade 10 historical panels', () => {
    let interactQueued = false
    const input = {
      move: { x: 0, y: 0 },
      look: { x: 0, y: 0 },
      held: () => false,
      consume: (action: string) => {
        if (action === 'interact' && interactQueued) {
          interactQueued = false
          return true
        }
        return false
      },
      takeLook: () => ({ x: 0, y: 0 }),
    } as unknown as Input
    const renderer = { shadowMapSize: 512, render: () => {} } as unknown as Renderer
    const scene = new ArchiveScene(renderer, input, { initialCollected: [] })
    const player = (scene as unknown as { player: THREE.Object3D }).player

    expect(STATUE_PLACEMENTS).toHaveLength(4)

    const leftStatues = STATUE_PLACEMENTS.filter((s) => s.side === 'left')
    const rightStatues = STATUE_PLACEMENTS.filter((s) => s.side === 'right')
    expect(leftStatues.map((s) => s.id)).toEqual(['hatshepsut', 'thutmose-iii'])
    expect(rightStatues.map((s) => s.id)).toEqual(['senusret-iii', 'horemheb'])

    // Verify player-approach left/right symmetry and orientation facing inward into the central hall
    for (const s of leftStatues) {
      expect(s.x).toBeLessThan(0)
      expect(s.yaw).toBeCloseTo(-Math.PI / 2, 5)
    }
    for (const s of rightStatues) {
      expect(s.x).toBeGreaterThan(0)
      expect(s.yaw).toBeCloseTo(Math.PI / 2, 5)
    }

    // Verify Narmer Palette display is centered cleanly between Senusret III and Horemheb on the right side
    const senusret = STATUE_PLACEMENTS.find((s) => s.id === 'senusret-iii')!
    const horemheb = STATUE_PLACEMENTS.find((s) => s.id === 'horemheb')!
    expect(NARMER_PALETTE_DISPLAY.x).toBe(senusret.x)
    expect(NARMER_PALETTE_DISPLAY.x).toBe(horemheb.x)
    expect(NARMER_PALETTE_DISPLAY.z).toBeCloseTo((senusret.z + horemheb.z) * 0.5, 5)

    // Interacting with each of the 4 statues yields its unique textbook panel without touching 0/3 collectible progress
    for (const placement of STATUE_PLACEMENTS) {
      const approachX = placement.side === 'left' ? placement.x + 1.8 : placement.x - 1.8
      player.position.set(approachX, 0, placement.z)
      expect(scene.getNearbyStatue()?.id).toBe(placement.id)
      expect(scene.getNearbyInteractable()?.kind).toBe('statue')
      interactQueued = true
      const interaction = scene.consumeInteractable()
      expect(interaction?.kind).toBe('statue')
      if (interaction?.kind === 'statue') {
        expect(interaction.statue).toEqual(STATUE_INFOS[placement.id])
      }
      expect(scene.progressCount).toBe(0)
      expect(scene.collectedIds).toEqual([])
    }

    // Standing beside the non-collectible Narmer Palette display does NOT trigger any collectible
    player.position.set(NARMER_PALETTE_DISPLAY.x - 1.2, 0, NARMER_PALETTE_DISPLAY.z)
    expect(scene.getNearbyEvidence()).toBeUndefined()
    expect(scene.progressCount).toBe(0)

    // Near Stone Palette Fragment pedestal -> collectible still takes priority and collects cleanly
    player.position.set(-10.0, 0, -0.45)
    const paletteTarget = scene.getNearbyInteractable()
    expect(paletteTarget?.kind).toBe('evidence')
    if (paletteTarget?.kind === 'evidence') {
      expect(paletteTarget.record.id).toBe('stone-palette-fragment')
    }

    // Verify exact Grade 10 textbook content and citations for all four rulers
    expect(STATUE_INFOS['senusret-iii'].title).toBe('الملك سنوسرت الثالث')
    expect(STATUE_INFOS['senusret-iii'].fact).toBe(
      'عمل الملك سنوسرت الثالث على تنظيم إدارة الأقاليم والقضاء على نفوذ حكامها؛ فألغى توريث منصب حاكم الإقليم، وأنشأ نظامًا يجعل الأقاليم خاضعة لسلطته.',
    )
    expect(STATUE_INFOS['senusret-iii'].reference).toContain('ص 64')

    expect(STATUE_INFOS['thutmose-iii'].title).toBe('الملك تحتمس الثالث')
    expect(STATUE_INFOS['thutmose-iii'].fact).toBe(
      'نجح الملك تحتمس الثالث في تكوين إمبراطورية مصرية واسعة، وقاد أهم المعارك في معركة مجدو عام 1479 ق.م ضد حلفاء أمراء سوريا بقيادة أمير قادش.',
    )
    expect(STATUE_INFOS['thutmose-iii'].reference).toContain('ص 37')

    expect(STATUE_INFOS.horemheb.title).toBe('الملك حورمحب')
    expect(STATUE_INFOS.horemheb.fact).toBe(
      'أصدر الملك حورمحب القوانين والتشريعات لتحقيق الاستقرار الداخلي والقضاء على الفوضى التي حدثت بعد ثورة أخناتون، فأعاد للبلاد أمنها واستقرارها.',
    )
    expect(STATUE_INFOS.horemheb.reference).toContain('ص 38')

    expect(STATUE_INFOS.hatshepsut.title).toBe('الملكة حتشبسوت')
    expect(STATUE_INFOS.hatshepsut.fact).toBe(
      'قامت الملكة حتشبسوت بنشاط تجاري واسع، حيث أرسلت رحلات تجارية إلى بلاد بونت.',
    )
    expect(STATUE_INFOS.hatshepsut.reference).toContain('ص 37')

    for (const info of Object.values(STATUE_INFOS)) {
      const joined = `${info.title} ${info.subtitle} ${info.location} ${info.fact} ${info.reference}`
      expect(joined).not.toMatch(/[A-Za-z]/)
      expect(joined).not.toContain('أمنحتب الثالث')
    }
  })
})

type Rect2D = { minX: number; maxX: number; minZ: number; maxZ: number }
type Point2D = readonly [number, number]

async function buildTextureStrippedGlbFromBinary(glbUrl: URL): Promise<ArrayBuffer> {
  const fsModuleId: string = 'node:fs'
  const fs = (await import(/* @vite-ignore */ fsModuleId)) as {
    readFileSync(fileUrl: URL): Uint8Array
  }
  const rawBytes = fs.readFileSync(glbUrl)
  const view = new DataView(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength)
  const jsonLen = view.getUint32(12, true)
  const jsonText = new TextDecoder().decode(rawBytes.subarray(20, 20 + jsonLen))
  const gltfJson = JSON.parse(jsonText) as {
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
  }

  delete gltfJson.images
  delete gltfJson.textures
  delete gltfJson.samplers
  for (const mat of gltfJson.materials ?? []) {
    delete mat.normalTexture
    delete mat.occlusionTexture
    delete mat.emissiveTexture
    if (mat.pbrMetallicRoughness) {
      delete mat.pbrMetallicRoughness.baseColorTexture
      delete mat.pbrMetallicRoughness.metallicRoughnessTexture
    }
  }

  const jsonBytes = new TextEncoder().encode(JSON.stringify(gltfJson))
  const jsonPad = (4 - (jsonBytes.length % 4)) % 4
  const jsonChunk = new Uint8Array(jsonBytes.length + jsonPad)
  jsonChunk.fill(0x20)
  jsonChunk.set(jsonBytes, 0)

  const binChunkSlice = rawBytes.subarray(20 + jsonLen)
  const totalLength = 12 + 8 + jsonChunk.length + binChunkSlice.length
  const glb = new Uint8Array(totalLength)
  const outView = new DataView(glb.buffer)
  outView.setUint32(0, 0x46546c67, true)
  outView.setUint32(4, 2, true)
  outView.setUint32(8, totalLength, true)
  outView.setUint32(12, jsonChunk.length, true)
  outView.setUint32(16, 0x4e4f534a, true)
  glb.set(jsonChunk, 20)
  glb.set(binChunkSlice, 20 + jsonChunk.length)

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

describe('Central Hall GLB statue & Narmer Palette geometry integration', () => {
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

  it('normalizes Senusret III and Narmer Palette GLB geometry onto their plinths facing the central hall without paving overlaps', async () => {
    const senusretPlacement = STATUE_PLACEMENTS.find((s) => s.id === 'senusret-iii')!
    const senusretBuffer = await buildTextureStrippedGlbFromBinary(
      new URL('../public/models/senusret-iii/senwosret_iii_seated.glb', import.meta.url),
    )
    const senusretGltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      new GLTFLoader().parse(senusretBuffer, '', resolve, reject)
    })
    const senusretTemplate = normalizeModelTemplate(senusretGltf.scene, {
      name: 'King statue (senusret-iii)',
      targetHeight: senusretPlacement.targetHeight,
      localYawOffset: senusretPlacement.localYawOffset,
      maxFootprintX: senusretPlacement.plinthWidth * 0.84,
      maxFootprintZ: senusretPlacement.plinthDepth * 0.84,
    })

    const senusretLocalBounds = new THREE.Box3().setFromObject(senusretTemplate)
    const senusretCenter = senusretLocalBounds.getCenter(new THREE.Vector3())
    const senusretSize = senusretLocalBounds.getSize(new THREE.Vector3())
    expect(senusretLocalBounds.min.y).toBeCloseTo(0, 5)
    expect(senusretCenter.x).toBeCloseTo(0, 5)
    expect(senusretCenter.z).toBeCloseTo(0, 5)
    expect(senusretSize.y).toBeLessThanOrEqual(senusretPlacement.targetHeight + 1e-4)
    expect(senusretSize.x).toBeLessThanOrEqual(senusretPlacement.plinthWidth * 0.84 + 1e-4)
    expect(senusretSize.z).toBeLessThanOrEqual(senusretPlacement.plinthDepth * 0.84 + 1e-4)

    // Place at world coordinates on Senusret III plinth top
    const senusretTopY = getStatuePlinthTopY(senusretPlacement)
    senusretTemplate.position.set(senusretPlacement.x, senusretTopY, senusretPlacement.z)
    senusretTemplate.rotation.y = senusretPlacement.yaw
    senusretTemplate.updateMatrixWorld(true)

    const senusretWorldBounds = new THREE.Box3().setFromObject(senusretTemplate)
    expect(senusretWorldBounds.min.y).toBeCloseTo(senusretTopY, 4)

    // Verify Senusret III upper facial normal bias points -X (West into the central hall)
    let faceWest = 0
    let faceEast = 0
    const v = new THREE.Vector3()
    const n = new THREE.Vector3()
    const normalMatrix = new THREE.Matrix3()
    senusretTemplate.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh || !mesh.geometry.attributes.normal) return
      const pos = mesh.geometry.attributes.position
      const nrm = mesh.geometry.attributes.normal
      normalMatrix.getNormalMatrix(mesh.matrixWorld)
      for (let i = 0; i < pos.count; i += 4) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
        if (v.y < senusretTopY + senusretSize.y * 0.7 || v.y > senusretTopY + senusretSize.y * 0.94) continue
        n.fromBufferAttribute(nrm, i).applyMatrix3(normalMatrix).normalize()
        if (n.x < -0.5) faceWest += 1
        else if (n.x > 0.5) faceEast += 1
      }
    })
    expect(faceWest).toBeGreaterThan(faceEast)

    // Parse Narmer Palette GLB (which omits normals in source file) and verify vertex normals are synthesized
    const narmerBuffer = await buildTextureStrippedGlbFromBinary(
      new URL('../public/models/narmer-palette/narmer-palette.glb', import.meta.url),
    )
    const narmerGltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      new GLTFLoader().parse(narmerBuffer, '', resolve, reject)
    })
    const narmerTemplate = normalizeModelTemplate(narmerGltf.scene, {
      name: 'Narmer Palette display model',
      targetHeight: NARMER_PALETTE_DISPLAY.targetHeight,
      localYawOffset: NARMER_PALETTE_DISPLAY.localYawOffset,
      maxFootprintX: NARMER_PALETTE_DISPLAY.plinthWidth * 0.8,
      maxFootprintZ: NARMER_PALETTE_DISPLAY.plinthDepth * 0.8,
    })
    let narmerHasNormals = false
    narmerTemplate.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (mesh.isMesh && mesh.geometry.attributes.normal) narmerHasNormals = true
    })
    expect(narmerHasNormals).toBe(true)

    const narmerTopY = getNarmerPlinthTopY()
    narmerTemplate.position.set(NARMER_PALETTE_DISPLAY.x, narmerTopY, NARMER_PALETTE_DISPLAY.z)
    narmerTemplate.rotation.y = NARMER_PALETTE_DISPLAY.yaw
    narmerTemplate.updateMatrixWorld(true)

    const narmerWorldBounds = new THREE.Box3().setFromObject(narmerTemplate)
    expect(narmerWorldBounds.min.y).toBeCloseTo(narmerTopY, 4)

    // Verify ArchiveScene sets up 'Central Hall royal gallery', removes old 'Amenhotep III statues', and models avoid paving strips
    const input = {
      move: { x: 0, y: 0 },
      look: { x: 0, y: 0 },
      held: () => false,
      consume: () => false,
      takeLook: () => ({ x: 0, y: 0 }),
    } as unknown as Input
    const renderer = { shadowMapSize: 512, render: () => {} } as unknown as Renderer
    const archiveScene = new ArchiveScene(renderer, input, { initialCollected: [] })

    expect(archiveScene.scene.getObjectByName('Amenhotep III statues')).toBeUndefined()
    expect(archiveScene.scene.getObjectByName('Central Hall royal gallery')).toBeDefined()
    for (const s of STATUE_PLACEMENTS) {
      expect(archiveScene.scene.getObjectByName(`Statue plinth (${s.id})`)).toBeDefined()
    }
    expect(archiveScene.scene.getObjectByName('Narmer Palette museum plinth')).toBeDefined()

    const narmerTris = collectWorldTriangles(narmerTemplate)
    const containNarmer = countTriangleObbContainmentFailures(
      narmerTris,
      NARMER_PALETTE_DISPLAY.x,
      NARMER_PALETTE_DISPLAY.z,
      NARMER_PALETTE_DISPLAY.yaw,
      NARMER_PALETTE_DISPLAY.plinthWidth * 0.5,
      NARMER_PALETTE_DISPLAY.plinthDepth * 0.5,
    )
    expect(containNarmer.areaFailures).toBe(0)
    expect(containNarmer.edgeFailures).toBe(0)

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
      expect(stripBox.intersectsBox(senusretWorldBounds)).toBe(false)
      expect(narmerTris.some((t) => stripBox.intersectsTriangle(t))).toBe(false)
    }
  })
})
