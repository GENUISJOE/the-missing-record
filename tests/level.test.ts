import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CONFIG } from '../src/game/config'
import { ArchiveScene, computeCameraArmFraction, EVIDENCE, NARMER_PALETTE_DISPLAY, PLAYER_COLLISION_RADIUS, STATUE_INFOS, STATUE_PLACEMENTS, VESSEL_STAND_POSITIONS, normalizeModelTemplate, resolveCircleBoxCollisions, type BoxCollider } from '../src/game/archive'
import { ARCHIVE_RETURN_SPAWN, ARCHIVE_ROOM_BOUNDS } from '../src/game/archive/types'
import { applyNarmerMissingSectionFracture, cloneHoremhebOriginalMaterial, getNarmerPlinthTopY, getStatuePlinthTopY } from '../src/game/archive/statues'
import type { Input } from '../src/engine/input'
import type { Renderer } from '../src/engine/renderer'
import { ISLANDS, planStones, rng } from '../src/game/world'
import { ExplorerController } from '../src/game/worlds/explorer-controller'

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

  it('ignores only explicitly inactive colliders in player resolution', () => {
    const inactive: BoxCollider = { x: 0, z: 0, hx: 0.5, hz: 0.5, cos: 1, sin: 0, active: false }
    const active: BoxCollider = { ...inactive, active: true }
    const inactivePos = { x: 0, z: 0 }
    const activePos = { x: 0, z: 0 }

    resolveCircleBoxCollisions(inactivePos, PLAYER_COLLISION_RADIUS, [inactive])
    resolveCircleBoxCollisions(activePos, PLAYER_COLLISION_RADIUS, [active])

    expect(inactivePos).toEqual({ x: 0, z: 0 })
    expect(activePos).not.toEqual({ x: 0, z: 0 })
  })

  it('ignores inactive camera obstructions and applies explicit bounds independently of Archive limits', () => {
    const obstruction: BoxCollider = { x: 2, z: 0, hx: 0.3, hz: 0.5, cos: 1, sin: 0 }
    const inactiveObstruction: BoxCollider = { ...obstruction, active: false }

    expect(computeCameraArmFraction(0, 0, 4, 0, [obstruction])).toBeLessThan(1)
    expect(computeCameraArmFraction(0, 0, 4, 0, [inactiveObstruction])).toBe(1)
    expect(computeCameraArmFraction(0, 0, 0, 10, [], 0.24, { minX: -100, maxX: 100, minZ: -100, maxZ: 5 })).toBeCloseTo(0.5)
  })

  it('preserves position-dependent Archive camera depth limits when explicit bounds are omitted', () => {
    const central = computeCameraArmFraction(0, 14, 0, 2, [])
    const side = computeCameraArmFraction(6, 14, 0, 2, [])

    expect(central).toBeCloseTo((14.55 - 14) / 2)
    expect(side).toBe(0.22)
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

  function createTestScene(initialCollected: typeof EVIDENCE[number]['id'][] = [], options: { initialLandUnlocked?: boolean } = {}) {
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
    const controller = new ExplorerController(renderer, input)
    const scene = new ArchiveScene(renderer, input, { initialCollected, ...options }, controller)
    const player = scene.player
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
    const press = (action: string) => pressed.add(action)
    return { scene, player, controller, walkSteps, press }
  }

  it('uses the injected controller objects once and keeps locking and character animation on the shared player', () => {
    const { scene, player, controller, walkSteps } = createTestScene()

    expect(scene.getController()).toBe(controller)
    expect(scene.player).toBe(controller.player)
    expect(scene.playerVisual).toBe(controller.playerVisual)
    expect(scene.playerShadow).toBe(controller.playerShadow)
    expect(scene.camera).toBe(controller.camera)
    expect(player.children.filter(child => child === controller.playerVisual)).toHaveLength(1)
    expect(player.children.filter(child => child === controller.playerShadow)).toHaveLength(1)
    expect(scene.playerVisual.children.length).toBeGreaterThan(0)

    const start = player.position.clone()
    scene.setInputLocked(true)
    walkSteps(1, 0, 12)
    expect(player.position.x).toBe(start.x)
    expect(player.position.z).toBe(start.z)

    scene.setInputLocked(false)
    walkSteps(1, 0, 20)
    expect(player.position.x).toBeGreaterThan(start.x)
    expect(controller.moving).toBe(true)
    expect(scene.playerVisual.position.y).not.toBe(0)
  })

  it('unlocks and opens the LAND gateway through the sequence controller and names the destination', () => {
    const { scene } = createTestScene()
    const collider = scene.getCollisionContext().colliders.find(box => box.x === 15.3 && box.z === -13.65)!
    const leftDoor = scene.scene.getObjectByName('LAND gateway left door hinge') as THREE.Group
    const rightDoor = scene.scene.getObjectByName('LAND gateway right door hinge') as THREE.Group

    expect(scene.landGatewayIsOpen).toBe(false)
    expect(collider.active).toBe(true)

    scene.setLandGatewayUnlocked(true)
    expect(scene.landGatewayIsOpen).toBe(true)
    expect(scene.getObjective()).toBe('اتجه إلى بوابة الأرض.')

    scene.step(0.05)
    expect(Math.abs(leftDoor.rotation.y)).toBeGreaterThan(0)
    expect(rightDoor.rotation.y).toBeGreaterThan(0)
    for (let i = 0; i < 40; i += 1) scene.step(0.05)
    expect(collider.active).toBe(false)

    scene.setLandGatewayUnlocked(false)
    expect(scene.landGatewayIsOpen).toBe(false)
    expect(collider.active).toBe(true)
    expect(leftDoor.rotation.y).toBe(0)
    expect(rightDoor.rotation.y).toBe(0)
  })

  it('opens only the LAND double doors after all clues and keeps the collider until fully open, then resets it', () => {
    const locked = createTestScene()
    for (const record of EVIDENCE) locked.scene.collectEvidence(record.id)
    expect(locked.scene.landGatewayIsOpen).toBe(false)

    const { scene } = createTestScene([], { initialLandUnlocked: true })
    const collider = scene.getCollisionContext().colliders.find(box => box.x === 15.3 && box.z === -13.65)!
    const leftDoor = scene.scene.getObjectByName('LAND gateway left door hinge') as THREE.Group
    const rightDoor = scene.scene.getObjectByName('LAND gateway right door hinge') as THREE.Group
    expect(collider).toBeDefined()
    expect(leftDoor).toBeDefined()
    expect(rightDoor).toBeDefined()

    scene.openLandGateway()
    scene.step(0.05)
    expect(collider.active).not.toBe(false)
    expect(Math.abs(leftDoor.rotation.y)).toBeGreaterThan(0)

    for (const record of EVIDENCE.slice(0, 2)) scene.collectEvidence(record.id)
    expect(scene.getObjective()).not.toBe('اتجه إلى البوابة.')
    expect(collider.active).not.toBe(false)

    scene.collectEvidence(EVIDENCE[2].id)
    expect(scene.getObjective()).toBe('اتجه إلى بوابة الأرض.')
    scene.step(0.05)
    expect(Math.abs(leftDoor.rotation.y)).toBeGreaterThan(0)
    expect(rightDoor.rotation.y).toBeGreaterThan(0)
    expect(collider.active).not.toBe(false)

    const openingAngle = leftDoor.rotation.y
    scene.openLandGateway()
    scene.step(0.05)
    expect(Math.abs(leftDoor.rotation.y)).toBeGreaterThan(Math.abs(openingAngle))

    for (let i = 0; i < 40; i += 1) scene.step(0.05)
    expect(leftDoor.rotation.y).toBeCloseTo(-1.35)
    expect(rightDoor.rotation.y).toBeCloseTo(1.35)
    expect(collider.active).toBe(false)

    scene.resetLandGateway()
    expect(leftDoor.rotation.y).toBe(0)
    expect(rightDoor.rotation.y).toBe(0)
    expect(collider.active).toBe(true)
  })

  it('opens the LAND gate and exposes the gate objective when a completed save is loaded', () => {
    const { scene, player } = createTestScene(EVIDENCE.map(record => record.id), { initialLandUnlocked: true })
    const collider = scene.getCollisionContext().colliders.find(box => box.x === 15.3 && box.z === -13.65)!
    const leftDoor = scene.scene.getObjectByName('LAND gateway left door hinge') as THREE.Group

    expect(scene.getObjective()).toBe('اتجه إلى بوابة الأرض.')
    expect(collider.active).not.toBe(false)
    scene.step(0.05)
    expect(leftDoor.rotation.y).toBeLessThan(0)

    player.position.set(15.3, 0, -13.65)
    expect(scene.getHudState().objective).toBe('اتجه إلى بوابة الأرض.')
  })

  it('shows all three dormant portal surfaces through the north wall while locked', () => {
    const { scene, player, walkSteps } = createTestScene()
    scene.scene.updateMatrixWorld(true)
    scene.step(1 / 60)

    const portals = [
      { name: 'الاقتصاد gateway portal', x: -15.3 },
      { name: 'المملكة gateway portal', x: 0 },
      { name: 'LAND gateway portal', x: 15.3 },
    ]
    const room = scene.scene.getObjectByName('Monumental sandstone archive chamber')!
    for (const portal of portals) {
      const group = scene.scene.getObjectByName(portal.name) as THREE.Group
      const surface = scene.scene.getObjectByName(`${portal.name} surface`) as THREE.Mesh
      const material = surface.material as THREE.ShaderMaterial
      expect(group.visible).toBe(true)
      expect(surface.visible).toBe(true)
      expect(material.uniforms.uActivation.value).toBeGreaterThan(0)

      const ray = new THREE.Raycaster(new THREE.Vector3(portal.x, 2.5, -12), new THREE.Vector3(0, 0, -1))
      expect(ray.intersectObject(room, true)).toHaveLength(0)

      player.position.set(portal.x, 0, -11.5)
      walkSteps(0, 1, 60)
      expect(player.position.z).toBe(-12.6)
    }
  })

  it('keeps all three portal sightlines clear from the normal Archive viewing position', () => {
    const { scene } = createTestScene()
    scene.scene.updateMatrixWorld(true)
    const eye = new THREE.Vector3(0, 1.58, 11.2)
    const mechanism = scene.scene.getObjectByName('Central floating three-position Egyptian mechanism')!
    const targets = [
      { name: 'الاقتصاد gateway portal surface', x: -15.3 },
      { name: 'المملكة gateway portal surface', x: 0 },
      { name: 'LAND gateway portal surface', x: 15.3 },
    ]

    for (const target of targets) {
      const surface = scene.scene.getObjectByName(target.name) as THREE.Mesh
      const destination = new THREE.Vector3()
      surface.getWorldPosition(destination)
      const direction = destination.clone().sub(eye)
      const targetDistance = direction.length()
      direction.normalize()
      const ray = new THREE.Raycaster(eye, direction)
      const mechanismHits = ray.intersectObject(mechanism, true).filter(hit => hit.distance < targetDistance - 0.05)
      expect(mechanismHits, `${target.name} is blocked by the central mechanism`).toHaveLength(0)
    }
  })

  it('carves a genuine opening behind the LAND gate, activates the portal, and transitions only when walking through the open doorway', () => {
    const { scene, player, walkSteps, press } = createTestScene([], { initialLandUnlocked: true })
    scene.scene.updateMatrixWorld(true)

    // All three portals remain visible inside carved north-wall openings (subdued when sealed, bright when unlocked).
    const portal = scene.scene.getObjectByName('LAND gateway portal') as THREE.Group
    const economyPortal = scene.scene.getObjectByName('الاقتصاد gateway portal') as THREE.Group
    const kingdomPortal = scene.scene.getObjectByName('المملكة gateway portal') as THREE.Group
    const portalSurface = scene.scene.getObjectByName('LAND gateway portal surface') as THREE.Mesh
    const portalMat = portalSurface.material as THREE.ShaderMaterial
    expect(portal).toBeDefined()
    expect(economyPortal).toBeDefined()
    expect(kingdomPortal).toBeDefined()
    expect(portal.visible).toBe(true)
    expect(economyPortal.visible).toBe(true)
    expect(kingdomPortal.visible).toBe(true)
    expect(portalMat.uniforms.uActivation.value).toBeGreaterThan(0)

    const room = scene.scene.getObjectByName('Monumental sandstone archive chamber')!
    const economyRay = new THREE.Raycaster(new THREE.Vector3(-15.3, 2.5, -12.0), new THREE.Vector3(0, 0, -1))
    const kingdomRay = new THREE.Raycaster(new THREE.Vector3(0, 2.5, -12.0), new THREE.Vector3(0, 0, -1))
    const doorwayRay = new THREE.Raycaster(new THREE.Vector3(15.3, 2.5, -12.0), new THREE.Vector3(0, 0, -1))
    const pierRay = new THREE.Raycaster(new THREE.Vector3(7.65, 2.5, -12.0), new THREE.Vector3(0, 0, -1))
    expect(doorwayRay.intersectObject(room, true)).toHaveLength(0)
    expect(economyRay.intersectObject(room, true)).toHaveLength(0)
    expect(kingdomRay.intersectObject(room, true)).toHaveLength(0)
    expect(pierRay.intersectObject(room, true).length).toBeGreaterThan(0)

    // At 2/3, gate remains sealed and pressing E near LAND does not enter LAND or allow passing -12.6
    for (const record of EVIDENCE.slice(0, 2)) scene.collectEvidence(record.id)
    player.position.set(15.3, 0, -11.5)
    walkSteps(0, 1, 60)
    expect(player.position.z).toBe(-12.6)
    press('interact')
    expect(scene.consumeWorldInteraction()).toBeUndefined()

    // Completing 3/3 opens doors and activates portal; pressing E near LAND still does NOT enter LAND
    scene.collectEvidence(EVIDENCE[2].id)
    for (let i = 0; i < 30; i += 1) scene.step(0.05)
    expect(scene.isLandPortalTraversable()).toBe(true)
    expect(portal.visible).toBe(true)
    expect(portalMat.uniforms.uActivation.value).toBeGreaterThan(0.95)
    expect(scene.getHudState().landPortalOpen).toBe(true)

    // Standing near the gate (z = -12.6 .. -13.5) or pressing E must NOT trigger entry
    player.position.set(15.3, 0, -12.6)
    press('interact')
    expect(scene.consumeWorldInteraction()).toBeUndefined()
    player.position.set(15.3, 0, -13.5)
    expect(scene.consumeWorldInteraction()).toBeUndefined()

    // Walking physically forward across the doorway threshold triggers LAND automatically without E, once only
    walkSteps(0, 1, 25)
    expect(player.position.z).toBeLessThanOrEqual(-13.85)
    expect(scene.consumeWorldInteraction()).toEqual({ type: 'enter-world', worldId: 'land' })
    expect(scene.consumeWorldInteraction()).toBeUndefined()

    // Returning from LAND (attachPlayer) places player at the safe hall spawn facing +Z away from all portals
    scene.attachPlayer()
    scene.getController().setPose(new THREE.Vector3(ARCHIVE_RETURN_SPAWN.x, ARCHIVE_RETURN_SPAWN.y, ARCHIVE_RETURN_SPAWN.z), ARCHIVE_RETURN_SPAWN.yaw)
    expect(scene.consumeWorldInteraction()).toBeUndefined()
    expect(scene.getNearbyGateway()).toBeUndefined()
    expect(scene.getNearbyEvidence()).toBeUndefined()
    expect(scene.getNearbyDeposit()).toBeUndefined()
    expect(scene.getNearbyStatue()).toBeUndefined()
    expect(scene.getZoneLabel()).toBe('القاعة المركزية ومنصة السجل')
    expect(player.position.x).toBeGreaterThan(ARCHIVE_ROOM_BOUNDS.minX + 1)
    expect(player.position.x).toBeLessThan(ARCHIVE_ROOM_BOUNDS.maxX - 1)
    expect(player.position.z).toBeGreaterThan(ARCHIVE_ROOM_BOUNDS.minZ + 1)
    expect(player.position.z).toBeLessThan(ARCHIVE_ROOM_BOUNDS.maxZ - 1)
    const colliders = scene.getCollisionContext().colliders
    const overlapsAnyCollider = colliders.some(c => {
      if (c.active === false) return false
      const dx = player.position.x - c.x
      const dz = player.position.z - c.z
      const localX = dx * c.cos - dz * c.sin
      const localZ = dx * c.sin + dz * c.cos
      return Math.abs(localX) < c.hx + PLAYER_COLLISION_RADIUS && Math.abs(localZ) < c.hz + PLAYER_COLLISION_RADIUS
    })
    expect(overlapsAnyCollider).toBe(false)
    const lookDir = new THREE.Vector3()
    scene.getController().camera.getWorldDirection(lookDir)
    expect(lookDir.z).toBeGreaterThan(0.9)
    // Walking forward moves further into the Archive Hall away from the north portals
    walkSteps(0, 1, 20)
    expect(player.position.z).toBeGreaterThan(ARCHIVE_RETURN_SPAWN.z + 1)
    expect(scene.consumeWorldInteraction()).toBeUndefined()

    // Locked Economy and Kingdom gates, plus the rest of the north wall, remain impassable even while LAND is open.
    scene.getController().setYaw(Math.PI)
    for (const testX of [-15.3, 0, -19.5]) {
      player.position.set(testX, 0, -11.5)
      walkSteps(0, 1, 60)
      expect(player.position.z).toBe(-12.6)
    }
    player.position.set(-15.3, 0, -12.5)
    press('interact')
    expect(scene.consumeWorldInteraction()).toEqual({ type: 'sealed-gateway', worldId: 'economy' })
    player.position.set(0, 0, -12.5)
    press('interact')
    expect(scene.consumeWorldInteraction()).toEqual({ type: 'sealed-gateway', worldId: 'kingdom' })
  })

  it('orders the Archive Hub gates left-to-right as ECONOMY -> KINGDOM -> LAND and routes each unlocked portal to its destination', () => {
    const { scene, player, walkSteps } = createTestScene()

    const economyGate = scene.scene.getObjectByName('بوابة مستقبلية مختومة: الاقتصاد')!
    const kingdomGate = scene.scene.getObjectByName('بوابة مستقبلية مختومة: المملكة')!
    const landGate = scene.scene.getObjectByName('بوابة مستقبلية مختومة: الأرض')!
    expect(economyGate.position.x).toBe(-15.3)
    expect(kingdomGate.position.x).toBe(0)
    expect(landGate.position.x).toBe(15.3)

    player.position.set(-15.3, 0, -12.5)
    expect(scene.getNearbyGateway()).toBe('الاقتصاد')
    player.position.set(0, 0, -12.5)
    expect(scene.getNearbyGateway()).toBe('المملكة')
    player.position.set(15.3, 0, -12.5)
    expect(scene.getNearbyGateway()).toBe('الأرض')

    scene.setEconomyGatewayUnlocked(true)
    scene.setKingdomGatewayUnlocked(true)
    for (let i = 0; i < 30; i += 1) scene.step(0.05)

    const kingdomLeftDoor = scene.scene.getObjectByName('المملكة gateway left door hinge') as THREE.Group
    expect(kingdomLeftDoor.rotation.y).toBeCloseTo(-1.35)

    player.position.set(-15.3, 0, -12.5)
    walkSteps(0, 1, 35)
    expect(scene.consumeWorldInteraction()).toEqual({ type: 'enter-world', worldId: 'economy' })

    player.position.set(0, 0, -12.5)
    walkSteps(0, 1, 35)
    expect(scene.consumeWorldInteraction()).toEqual({ type: 'enter-world', worldId: 'kingdom' })
  })

  it('tracks Archive Hub nextTarget across initial clues, mechanism deposit, and unlocked world gateways', () => {
    const { scene } = createTestScene([], { initialLandUnlocked: true })
    expect(scene.getMapState().nextTarget).toMatchObject({ kind: 'evidence', label: 'السجل الناقص' })

    scene.collectEvidence('record-fragment')
    expect(scene.getMapState().nextTarget).toMatchObject({ kind: 'evidence', label: 'صلاية نعرمر' })

    scene.collectEvidence('stone-palette-fragment')
    expect(scene.getMapState().nextTarget).toMatchObject({ kind: 'evidence', label: 'جدار الخرطوش' })

    scene.collectEvidence('missing-cartouche')
    expect(scene.getMapState().nextTarget).toMatchObject({ kind: 'gate', label: 'بوابة الأرض' })

    scene.setEconomyGatewayUnlocked(true)
    expect(scene.getMapState().nextTarget).toMatchObject({ kind: 'gate', label: 'بوابة الاقتصاد' })

    scene.setAvailableDeposit('economy-missing-register')
    expect(scene.getMapState().nextTarget).toMatchObject({ kind: 'mechanism', label: 'أودِع القرينة بالآلية' })
  })

  it('leaves interaction available to the existing statue-inspection path', () => {
    const { scene, player, press } = createTestScene()
    const placement = STATUE_PLACEMENTS.find(item => item.id === 'thutmose-iii')!
    player.position.set(placement.x, 0, placement.z)
    press('interact')

    expect(scene.getNearbyInteractable()?.kind).toBe('statue')
    expect(scene.consumeWorldInteraction()).toBeUndefined()
    expect(scene.consumeInteractable()).toEqual({ kind: 'statue', statue: STATUE_INFOS['thutmose-iii'] })
  })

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

    // 4. Right-side Senusret III plinth (10.2, 2.2) & Horemheb plinth (10.2, -6.8), open (10.2, -2.3) East walkway, & solid West Narmer Palette plinth (-10.8, -0.45)
    player.position.x = 7.8; player.position.z = 2.2
    walkSteps(1, 0, 90)
    expect(player.position.x).toBeLessThanOrEqual(10.2 - 1.375 - PLAYER_COLLISION_RADIUS + 0.01)

    player.position.x = 8.4; player.position.z = -2.3
    walkSteps(1, 0, 90)
    expect(player.position.x).toBeGreaterThan(10.6)

    player.position.x = -9.0; player.position.z = -0.45
    walkSteps(-1, 0, 90)
    expect(player.position.x).toBeGreaterThanOrEqual(-10.8 + NARMER_PALETTE_DISPLAY.plinthDepth * 0.5 + PLAYER_COLLISION_RADIUS - 0.01)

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

  it('displays a single West-side Narmer Palette museum plinth with bronze cradle at (-10.8, -0.45) and removes old East stele & generic fragment', () => {
    const { scene, player } = createTestScene()
    scene.scene.updateMatrixWorld(true)

    expect(scene.scene.getObjectByName('Stone palette fragment plinth')).toBeUndefined()
    expect(scene.scene.getObjectByName('Stone palette fragment display')).toBeUndefined()
    expect(scene.scene.getObjectByName('Narmer Palette restoration anchor')).toBeUndefined()

    const plinth = scene.scene.getObjectByName('Narmer Palette museum plinth')
    expect(plinth).toBeDefined()

    const plinthBounds = new THREE.Box3().setFromObject(plinth!)
    expect(plinthBounds.min.y).toBeCloseTo(-0.05, 2)
    expect(plinthBounds.max.y).toBeGreaterThan(getNarmerPlinthTopY() + 0.15)
    expect(plinthBounds.max.y).toBeLessThan(getNarmerPlinthTopY() + 0.35)

    const plinthCenter = plinthBounds.getCenter(new THREE.Vector3())
    expect(plinthCenter.x).toBeCloseTo(-10.8, 1)
    expect(plinthCenter.z).toBeCloseTo(-0.45, 1)

    // Keep clean breathing room beneath the floating stone-palette-fragment indicator at y = 1.92
    const marker = scene.scene.getObjectByName('Evidence marker: دليل صلاية نعرمر')
    expect(marker).toBeDefined()
    expect(getNarmerPlinthTopY() + NARMER_PALETTE_DISPLAY.targetHeight).toBeLessThan(marker!.position.y - 0.1)

    player.position.x = -9.5; player.position.z = -0.45
    expect(scene.getZoneLabel()).toContain('صلاية نعرمر')
    player.position.x = 9.5; player.position.z = -2.3
    expect(scene.getZoneLabel()).not.toContain('صلاية نعرمر')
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

  it('adds shadowless, short-range Horemheb fill SpotLights without altering global lights or spilling to neighbors', () => {
    const { scene } = createTestScene()
    const horemheb = STATUE_PLACEMENTS.find((s) => s.id === 'horemheb')!
    const senusret = STATUE_PLACEMENTS.find((s) => s.id === 'senusret-iii')!

    // Global HemisphereLight and sun/bounce DirectionalLights remain untouched
    const dirLights = scene.scene.children.filter((obj) => (obj as THREE.DirectionalLight).isDirectionalLight)
    const hemiLights = scene.scene.children.filter((obj) => (obj as THREE.HemisphereLight).isHemisphereLight)
    expect(dirLights).toHaveLength(2)
    expect(hemiLights).toHaveLength(1)

    const horemhebFills = scene.scene.children.filter(
      (obj): obj is THREE.SpotLight =>
        (obj as THREE.SpotLight).isSpotLight && obj.name.startsWith('Horemheb statue'),
    )
    expect(horemhebFills).toHaveLength(5)

    const neighborTargets = [
      new THREE.Vector3(NARMER_PALETTE_DISPLAY.x, 1.8, NARMER_PALETTE_DISPLAY.z),
      new THREE.Vector3(senusret.x, 1.8, senusret.z),
    ]
    const coneDir = new THREE.Vector3()
    const toNeighbor = new THREE.Vector3()

    for (const light of horemhebFills) {
      expect(light.castShadow).toBe(false)
      expect(light.decay).toBe(2)
      expect(light.distance).toBeGreaterThanOrEqual(2)
      expect(light.distance).toBeLessThanOrEqual(4.5)
      expect(light.target.position.distanceTo(new THREE.Vector3(horemheb.x, 2, horemheb.z))).toBeLessThan(1.2)

      coneDir.copy(light.target.position).sub(light.position).normalize()
      for (const neighborPos of neighborTargets) {
        const dist = light.position.distanceTo(neighborPos)
        toNeighbor.copy(neighborPos).sub(light.position).normalize()
        const outsideDistance = dist >= light.distance
        const outsideCone = coneDir.dot(toNeighbor) < Math.cos(light.angle)
        expect(outsideDistance || outsideCone).toBe(true)
      }
    }
  })

  it('presents Anubis as a towering ~10m god behind the central mechanism in strict first-person POV and resets cleanly', () => {
    const { scene } = createTestScene(EVIDENCE.map(record => record.id))
    scene.setCameraMode('third')
    expect(scene.playerVisual.visible).toBe(true)

    const events: string[] = []
    const subtitles: Array<string | null> = []
    const fades: number[] = []
    scene.setAnubisSpeechEnvelope(Array.from({ length: 170 }, (_, i) => (i % 6 < 3 ? 0.85 : 0.15)))
    scene.startAnubisFinale(
      () => events.push('speech'),
      () => events.push('complete'),
      {
        onSnap: () => events.push('snap'),
        onSubtitle: (text: string | null) => subtitles.push(text),
        onFadeChange: (opacity: number) => fades.push(opacity),
      },
    )

    // Strict first-person camera invariant immediately upon starting finale
    expect(scene.isFinaleActive).toBe(true)
    expect(scene.controller.cameraMode).toBe('first')
    expect(scene.playerVisual.visible).toBe(false)

    const anubis = scene.scene.getObjectByName('Anubis supernatural jackal-headed deity') as THREE.Group
    expect(anubis).toBeDefined()
    expect(anubis.position.z).toBeLessThan(-4.2) // behind central pedestal (-1.2) and central mechanism (3.35)
    anubis.visible = true
    anubis.updateMatrixWorld(true)
    const size = new THREE.Box3().setFromObject(anubis).getSize(new THREE.Vector3())
    expect(size.y).toBeGreaterThan(9.2)
    anubis.visible = false

    // Step through surge (0..1.25s) and manifest (1.25..2.35s)
    for (let i = 0; i < 47; i += 1) scene.step(0.05) // t = 2.35s
    expect(anubis.visible).toBe(true)
    expect(events).toEqual(['speech'])
    expect(subtitles).toContain('«ما كان ينبغي لك أن تكون هنا.»')
    expect(scene.controller.cameraMode).toBe('first')
    expect(scene.playerVisual.visible).toBe(false)
    expect(scene.camera.position.y).toBeCloseTo(1.58, 1)

    // Check eye contact pitch & jaw motion while speaking
    const headPivot = scene.scene.getObjectByName('Anubis head pivot') as THREE.Group
    const jawPivot = scene.scene.getObjectByName('Anubis jaw pivot') as THREE.Group
    for (let i = 0; i < 20; i += 1) scene.step(0.05) // t = 3.35s
    expect(headPivot.rotation.x).toBeGreaterThan(0.15) // looking down toward player
    expect(jawPivot.rotation.x).toBeGreaterThan(0.02)

    // Step through full 5.6s speech -> smooth pre-snap switch to 3rd-person (t = 8.4s)
    for (let i = 0; i < 101; i += 1) scene.step(0.05) // t = 8.40s
    expect(scene.controller.cameraMode).toBe('third')
    expect(scene.playerVisual.visible).toBe(true)

    // Arm raise -> finger snap (t ~ 9.45s)
    for (let i = 0; i < 21; i += 1) scene.step(0.05) // t = 9.45s
    expect(events).toEqual(['speech', 'snap'])
    expect(subtitles[subtitles.length - 1]).toBeNull()
    const rightShoulder = scene.scene.getObjectByName('Anubis right shoulder') as THREE.Group
    expect(rightShoulder.rotation.x).toBeLessThan(-1.2) // arm raised forward toward player

    // Step through 3rd-person explorer dust disintegration, Anubis disappearance, and black fade -> complete
    for (let i = 0; i < 102; i += 1) scene.step(0.05) // t = 14.55s
    expect(anubis.visible).toBe(false)
    expect(events).toEqual(['speech', 'snap', 'complete'])
    expect(fades[fades.length - 1]).toBe(1)
    expect(scene.isFinaleActive).toBe(false)
    expect(scene.playerVisual.visible).toBe(false)

    // Complete reset restores Archive Hub & clears finale state cleanly
    scene.resetProgress()
    expect(scene.scene.getObjectByName('Anubis supernatural jackal-headed deity')).toBeUndefined()
    expect(scene.archiveSequenceState).toEqual({ deposited: [], finaleStarted: false, finaleCompleted: false, replayUnlocked: [] })
    expect(scene.camera.fov).toBe(54)
    expect(scene.collectedIds).toHaveLength(0)
  })

  it('routes Anubis finale audio through stone-chamber reverb/delay and schedules stoppable hall tremor', async () => {
    const connectedConvolver = { buffer: null as unknown, connect: () => {} }
    const connectedDelay = { delayTime: { value: 0 }, connect: () => {} }
    let convolverCreated = 0
    let delayCreated = 0
    let oscStarted = 0

    class MockGain {
      gain = { value: 1, setValueAtTime: () => {}, setTargetAtTime: () => {}, linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {}, cancelScheduledValues: () => {} }
      connect(dest: unknown) { return dest }
    }
    class MockFilter {
      type = 'lowpass'
      frequency = { value: 1000, setTargetAtTime: () => {} }
      Q = { value: 1, setTargetAtTime: () => {} }
      connect(dest: unknown) { return dest }
    }
    class MockAudioContext {
      state = 'running'
      sampleRate = 44100
      currentTime = 0
      destination = {}
      createGain() { return new MockGain() }
      createBiquadFilter() { return new MockFilter() }
      createBuffer(_ch: number, len: number) {
        return { getChannelData: () => new Float32Array(len) }
      }
      createBufferSource() {
        return { buffer: null, loop: false, connect: (d: unknown) => d, start: () => {}, stop: () => {} }
      }
      createConvolver() {
        convolverCreated += 1
        return connectedConvolver
      }
      createDelay() {
        delayCreated += 1
        return connectedDelay
      }
      createOscillator() {
        return {
          type: 'sine',
          frequency: { value: 40, setValueAtTime: () => {}, linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
          detune: { value: 0 },
          connect: (d: unknown) => d,
          start: () => { oscStarted += 1 },
          stop: () => {},
        }
      }
    }

    const prevCtx = (globalThis as { AudioContext?: unknown }).AudioContext
    ;(globalThis as { AudioContext: unknown }).AudioContext = MockAudioContext
    try {
      const { Audio } = await import('../src/engine/audio')
      const audio = new Audio()
      const fakeBuffer = { getChannelData: () => new Float32Array(1024), sampleRate: 44100 } as unknown as AudioBuffer
      audio.playBuffer(fakeBuffer, 'sfx', false, { chamberEcho: true })
      expect(convolverCreated).toBe(1)
      expect(delayCreated).toBe(1)
      expect(connectedConvolver.buffer).toBeTruthy()
      audio.playStoneTremor(12)
      expect(oscStarted).toBeGreaterThanOrEqual(2)
      audio.stopStoneTremor()
    } finally {
      ;(globalThis as { AudioContext?: unknown }).AudioContext = prevCtx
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
    expect(scene.getObjective()).toContain('الجناح الغربي')
    expect(scene.getObjective()).toContain('صلاية نعرمر غير المكتملة')
    expect(scene.getObjective()).not.toContain('الختم الملكي المنقول')
    expect(scene.collectEvidence('stone-palette-fragment')).toBe(true)
    expect(scene.getObjective()).toContain('النقوش الهيروغليفية')
    expect(scene.collectEvidence('missing-cartouche')).toBe(true)
    expect(scene.getObjective()).toBe('اكتملت أدلة الأرشيف. تابع استعادة السجل عبر العوالم الثلاثة.')

    const paletteRecord = scene.getEvidence('stone-palette-fragment')
    expect(paletteRecord?.title).toBe('دليل صلاية نعرمر')
    expect(paletteRecord?.description).toContain('صلاية الملك نعرمر')
    expect(paletteRecord?.fictionalNote).toBe(
      'الجزء المفقود المتخيّل في اللعبة لا يعني أن صلاية نعرمر الحقيقية مفقودة.',
    )
    expect(paletteRecord?.clue).toBe(
      'يكشف فحص صلاية نعرمر غير المكتملة عن أثر جزء مفقود، وتساعد نقوشها الرمزية على ربط هذا الدليل بالسجل الناقص والخرطوش المفقود.',
    )
    expect(scene.getEvidence('royal-seal' as never)).toBeUndefined()
  })

  it('renders RTL Arabic UI templates with LTR isolation on keycaps and no leaked English copy', async () => {
    const { ArchiveUi } = await import('../src/ui/archive-ui')

    const tpl = (ArchiveUi.prototype as unknown as { template(): string }).template()
    expect(tpl).toContain('السجل المفقود')
    expect(tpl).toContain('جارٍ تجهيز قاعة الأرشيف')
    expect(tpl).toContain('class="gallery-load-status"')
    expect(tpl).toContain('data-action="enter" disabled')
    expect(tpl).toContain('دفتر التحقيق')
    expect(tpl).toContain('دليل صلاية نعرمر')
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
      'الجزء المفقود المتخيّل في اللعبة لا يعني أن صلاية نعرمر الحقيقية مفقودة.',
    )
    expect(palette.archive.sections).toHaveLength(3)
    expect(palette.archive.sections[1].body).toContain('وبنى مدينة منف المعروفة بالقلعة البيضاء')
    expect(palette.archive.sections[1].body).not.toContain('أصبحت مركزًا سياسيًا مهمًا')
    expect(palette.archive.textbookFacts).toContain('وبنى مدينة منف المعروفة بالقلعة البيضاء')
    expect(palette.archive.fictionalElements).toContain(
      'الجزء الحجري المفقود المتخيّل الذي يُكتشف لاحقًا داخل قصر الملك في عالم المملكة',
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

    // Verify the single Narmer Palette display sits in the West gallery matching stone-palette-fragment and faces East (+X)
    expect(NARMER_PALETTE_DISPLAY.x).toBe(-10.8)
    expect(NARMER_PALETTE_DISPLAY.z).toBe(-0.45)
    expect(NARMER_PALETTE_DISPLAY.yaw).toBeCloseTo(-Math.PI / 2, 5)
    const paletteEvidence = EVIDENCE.find((e) => e.id === 'stone-palette-fragment')!
    expect(NARMER_PALETTE_DISPLAY.x).toBe(paletteEvidence.position.x)
    expect(NARMER_PALETTE_DISPLAY.z).toBe(paletteEvidence.position.z)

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

    // Old East stele spot (10.2, -2.3) has no exhibit or collectible
    player.position.set(10.2 - 1.2, 0, -2.3)
    expect(scene.getNearbyEvidence()).toBeUndefined()
    expect(scene.progressCount).toBe(0)

    // Near West Narmer Palette pedestal (-10.0, -0.45) -> stone-palette-fragment collectible triggers cleanly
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

    // Parse Narmer Palette GLB, apply non-destructive missing-section fracture + cross-section stone wall, and ground on West plinth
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
    applyNarmerMissingSectionFracture(narmerTemplate, NARMER_PALETTE_DISPLAY.targetHeight)

    let narmerHasNormals = false
    let intactLeftHornVerts = 0
    let removedUpperRightVerts = 0
    const pCheck = new THREE.Vector3()
    narmerTemplate.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      if (mesh.geometry.attributes.normal) narmerHasNormals = true
      if (mesh.name === 'Narmer Palette fracture wall') return
      const pos = mesh.geometry.attributes.position
      for (let i = 0; i < pos.count; i += 1) {
        pCheck.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
        if (pCheck.x < -0.1 && pCheck.y > NARMER_PALETTE_DISPLAY.targetHeight * 0.82) intactLeftHornVerts += 1
        if (pCheck.x > 0.15 && pCheck.y > NARMER_PALETTE_DISPLAY.targetHeight * 0.78) removedUpperRightVerts += 1
      }
    })
    expect(narmerHasNormals).toBe(true)
    expect(intactLeftHornVerts).toBeGreaterThan(200)
    expect(removedUpperRightVerts).toBe(0)

    const fractureWall = narmerTemplate.getObjectByName('Narmer Palette fracture wall') as THREE.Mesh | undefined
    expect(fractureWall).toBeDefined()
    expect(fractureWall!.geometry.attributes.position.count).toBeGreaterThan(150)

    const narmerTopY = getNarmerPlinthTopY()
    narmerTemplate.position.set(NARMER_PALETTE_DISPLAY.x, narmerTopY, NARMER_PALETTE_DISPLAY.z)
    narmerTemplate.rotation.y = NARMER_PALETTE_DISPLAY.yaw
    narmerTemplate.updateMatrixWorld(true)

    const narmerWorldBounds = new THREE.Box3().setFromObject(narmerTemplate)
    expect(narmerWorldBounds.min.y).toBeCloseTo(narmerTopY, 4)

    // Verify ArchiveScene sets up 'Central Hall royal gallery', removes old 'Amenhotep III statues', and models/plinth avoid paving strips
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
    const narmerPlinthObj = archiveScene.scene.getObjectByName('Narmer Palette museum plinth')
    expect(narmerPlinthObj).toBeDefined()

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

    const narmerPlinthBox = new THREE.Box3().setFromObject(narmerPlinthObj!)
    const stripBoxes: THREE.Box3[] = []
    pavingGroup?.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (mesh.isMesh) stripBoxes.push(new THREE.Box3().setFromObject(mesh))
    })
    expect(stripBoxes.length).toBeGreaterThan(21)

    for (const stripBox of stripBoxes) {
      expect(stripBox.intersectsBox(senusretWorldBounds)).toBe(false)
      expect(stripBox.intersectsBox(narmerPlinthBox)).toBe(false)
      expect(narmerTris.some((t) => stripBox.intersectsTriangle(t))).toBe(false)
    }
  })

  it('normalizes Horemheb with opt-in precise vertex bounds, -X orientation, min.y = 0 grounding, 3.2m height, and pedestal containment without altering other statues', () => {
    const horemheb = STATUE_PLACEMENTS.find((s) => s.id === 'horemheb')!
    expect(horemheb.yaw).toBeCloseTo(Math.PI / 2, 5)
    expect(horemheb.localYawOffset).toBeCloseTo(Math.PI / 2, 5)
    expect(horemheb.usePreciseVertexBounds).toBe(true)
    expect(horemheb.targetHeight).toBe(3.2)
    expect(horemheb.plinthHeight).toBe(0.55)
    expect(horemheb.plinthWidth).toBe(2.15)
    expect(horemheb.plinthDepth).toBe(2.55)

    // Other statues preserve their existing normalization configuration
    const hatshepsut = STATUE_PLACEMENTS.find((s) => s.id === 'hatshepsut')!
    const thutmose = STATUE_PLACEMENTS.find((s) => s.id === 'thutmose-iii')!
    const senusret = STATUE_PLACEMENTS.find((s) => s.id === 'senusret-iii')!
    expect(hatshepsut.localYawOffset).toBeCloseTo(0, 5)
    expect(thutmose.localYawOffset).toBeCloseTo(Math.PI - (23 * Math.PI) / 180, 5)
    expect(senusret.localYawOffset).toBeCloseTo(Math.PI, 5)
    for (const other of STATUE_PLACEMENTS.filter((s) => s.id !== 'horemheb')) {
      expect(other.usePreciseVertexBounds).toBeUndefined()
    }

    // Build an unbaked-quaternion sculpture matching Horemheb's coordinate layout:
    // after node transform, raw vertices span [-4.1..4.5] in X (kneeling front at +X, tall Amun back at -X),
    // [0..16.45] in Y, and [-2.9..2.9] in Z, while the unbaked node quaternion inflates Box3.setFromObject().
    const qNode = new THREE.Quaternion(0.0757, -0.8143, 0.5650, 0.1091).normalize()
    const qInv = qNode.clone().invert()
    const rawTranslation = new THREE.Vector3(-1.338, 7.495, -0.399)

    const targetPoints: Array<[number, number, number]> = [
      // Base corners (height 0..2) spanning X: [-4.1..4.5], Z: [-2.9..2.9]
      [-4.1, 0, -2.9], [-4.1, 0, 2.9], [4.5, 0, -2.9], [4.5, 0, 2.9],
      [-4.1, 2, -2.9], [-4.1, 2, 2.9], [4.5, 2, -2.9], [4.5, 2, 2.9],
      // Tall rear figure (Amun crown at -X, height 16.45)
      [-3.5, 16.45, -1.2], [-3.5, 16.45, 1.2], [-1.8, 16.45, 0],
      // Kneeling front figure (Horemheb facing +X in raw world, lower height ~8.5)
      [4.5, 8.5, -1.0], [4.5, 8.5, 1.0], [2.5, 8.5, 0],
    ]
    const localPositions = new Float32Array(targetPoints.length * 3)
    const localColors = new Float32Array(targetPoints.length * 3)
    const localUvs = new Float32Array(targetPoints.length * 2)
    const p = new THREE.Vector3()
    targetPoints.forEach(([tx, ty, tz], idx) => {
      p.set(tx, ty, tz).sub(rawTranslation).applyQuaternion(qInv)
      localPositions[idx * 3] = p.x
      localPositions[idx * 3 + 1] = p.y
      localPositions[idx * 3 + 2] = p.z
      localColors[idx * 3] = 0.42
      localColors[idx * 3 + 1] = 0.34
      localColors[idx * 3 + 2] = 0.28
      localUvs[idx * 2] = idx / targetPoints.length
      localUvs[idx * 2 + 1] = 0.5
    })

    const makeSculpture = () => {
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(localPositions.slice(), 3))
      geo.setAttribute('color', new THREE.BufferAttribute(localColors.slice(), 3))
      geo.setAttribute('uv', new THREE.BufferAttribute(localUvs.slice(), 2))
      geo.computeVertexNormals()
      const mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 1, metalness: 0 })
      const mesh = new THREE.Mesh(geo, mat)
      mesh.name = 'horemheb3'
      mesh.position.copy(rawTranslation)
      mesh.quaternion.copy(qNode)
      const root = new THREE.Group()
      root.add(mesh)
      return { root, mesh }
    }

    const measureTightVertexBounds = (root: THREE.Object3D) => {
      root.updateMatrixWorld(true)
      const box = new THREE.Box3()
      const v = new THREE.Vector3()
      root.traverse((obj) => {
        const m = obj as THREE.Mesh
        if (!m.isMesh) return
        const pos = m.geometry.attributes.position
        for (let i = 0; i < pos.count; i += 1) {
          v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld)
          box.expandByPoint(v)
        }
      })
      return box
    }

    // 1. Default normalization (usePreciseVertexBounds omitted) stays unchanged and reflects Box3.setFromObject behavior
    const legacyModel = makeSculpture()
    const legacyTemplate = normalizeModelTemplate(legacyModel.root, {
      name: 'King statue (legacy)',
      targetHeight: horemheb.targetHeight,
      localYawOffset: horemheb.localYawOffset,
      maxFootprintX: horemheb.plinthWidth * 0.84,
      maxFootprintZ: horemheb.plinthDepth * 0.84,
    })
    const legacyTightBounds = measureTightVertexBounds(legacyTemplate)
    expect(legacyTightBounds.min.y).toBeGreaterThan(0.1)
    expect(legacyTightBounds.max.y - legacyTightBounds.min.y).toBeLessThan(2.5)

    // 2. Opt-in precise vertex bounds normalization grounds min.y at 0, preserves original geometry/node transforms, and hits 3.2m height
    const preciseModel = makeSculpture()
    const preciseTemplate = normalizeModelTemplate(preciseModel.root, {
      name: 'King statue (horemheb)',
      targetHeight: horemheb.targetHeight,
      localYawOffset: horemheb.localYawOffset,
      maxFootprintX: horemheb.plinthWidth * 0.84,
      maxFootprintZ: horemheb.plinthDepth * 0.84,
      usePreciseVertexBounds: horemheb.usePreciseVertexBounds,
    })

    // Original node transform & vertex attributes were NOT baked or altered
    expect(preciseModel.mesh.position.distanceTo(rawTranslation)).toBeLessThan(1e-6)
    expect(preciseModel.mesh.quaternion.angleTo(qNode)).toBeLessThan(1e-6)
    expect(Array.from(preciseModel.mesh.geometry.attributes.position.array)).toEqual(Array.from(localPositions))
    expect(Array.from(preciseModel.mesh.geometry.attributes.color.array)).toEqual(Array.from(localColors))
    expect(Array.from(preciseModel.mesh.geometry.attributes.uv.array)).toEqual(Array.from(localUvs))

    const prePlaceBounds = measureTightVertexBounds(preciseTemplate)
    const prePlaceCenter = prePlaceBounds.getCenter(new THREE.Vector3())
    const prePlaceSize = prePlaceBounds.getSize(new THREE.Vector3())
    expect(prePlaceBounds.min.y).toBeCloseTo(0, 5)
    expect(prePlaceCenter.x).toBeCloseTo(0, 5)
    expect(prePlaceCenter.z).toBeCloseTo(0, 5)
    expect(prePlaceSize.y).toBeCloseTo(horemheb.targetHeight, 4)

    // 3. Place at Horemheb's plinth world coordinates and verify orientation toward -X and footprint containment
    const topY = getStatuePlinthTopY(horemheb)
    preciseTemplate.position.set(horemheb.x, topY, horemheb.z)
    preciseTemplate.rotation.y = horemheb.yaw
    preciseTemplate.updateMatrixWorld(true)

    const worldBounds = measureTightVertexBounds(preciseTemplate)
    const worldCenter = worldBounds.getCenter(new THREE.Vector3())
    expect(worldBounds.min.y).toBeCloseTo(topY, 5)
    expect(worldCenter.x).toBeCloseTo(horemheb.x, 5)
    expect(worldCenter.z).toBeCloseTo(horemheb.z, 5)
    expect(worldBounds.max.y - worldBounds.min.y).toBeCloseTo(horemheb.targetHeight, 4)

    // Tall rear Amun vertices (indices 8..10) must sit on the +X (east) side, and kneeling Horemheb front vertices (11..13) on -X (west, facing the central hall)
    const vTmp = new THREE.Vector3()
    const posAttr = preciseModel.mesh.geometry.attributes.position
    const amunWorldX = vTmp.fromBufferAttribute(posAttr, 10).applyMatrix4(preciseModel.mesh.matrixWorld).x
    const kneelingWorldX = vTmp.fromBufferAttribute(posAttr, 13).applyMatrix4(preciseModel.mesh.matrixWorld).x
    expect(kneelingWorldX).toBeLessThan(horemheb.x)
    expect(amunWorldX).toBeGreaterThan(horemheb.x)

    // Footprint stays strictly within Horemheb's plinth boundaries (plinthWidth rotated PI/2 aligns along world Z; plinthDepth along world X)
    const halfPlinthWorldX = horemheb.plinthDepth * 0.5
    const halfPlinthWorldZ = horemheb.plinthWidth * 0.5
    expect(worldBounds.min.x).toBeGreaterThan(horemheb.x - halfPlinthWorldX)
    expect(worldBounds.max.x).toBeLessThan(horemheb.x + halfPlinthWorldX)
    expect(worldBounds.min.z).toBeGreaterThan(horemheb.z - halfPlinthWorldZ)
    expect(worldBounds.max.z).toBeLessThan(horemheb.z + halfPlinthWorldZ)
  })

  it('clones Horemheb GLTF MeshPhysicalMaterial without artificial recoloring while preserving texture, UVs, COLOR_0 data, and PBR stone properties', () => {
    const baseTexture = new THREE.Texture()
    const originalMat = new THREE.MeshPhysicalMaterial({
      name: 'horemheb3',
      color: '#ffffff',
      map: baseTexture,
      roughness: 1,
      metalness: 0,
      specularIntensity: 0,
      ior: 1.45,
      vertexColors: true,
    })

    const uvValues = new Float32Array([0, 0, 1, 0, 0.5, 1])
    const colorValues = new Float32Array([0.1, 0.05, 0.02, 0.2, 0.1, 0.04, 0.15, 0.07, 0.03])
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3))
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvValues, 2))
    geometry.setAttribute('color', new THREE.BufferAttribute(colorValues, 3))

    const horemhebGroup = new THREE.Group()
    const horemhebMesh = new THREE.Mesh(geometry, originalMat)
    horemhebGroup.add(horemhebMesh)

    const otherMesh = new THREE.Mesh(geometry, originalMat)

    cloneHoremhebOriginalMaterial(horemhebGroup)

    const clonedMat = horemhebMesh.material as THREE.MeshPhysicalMaterial
    expect(clonedMat).not.toBe(originalMat)
    expect(otherMesh.material).toBe(originalMat)
    expect(otherMesh.material.vertexColors).toBe(true)
    expect(clonedMat.map).toBe(baseTexture)
    expect(clonedMat.color.getHexString()).toBe('ffffff')
    expect(clonedMat.roughness).toBe(1)
    expect(clonedMat.metalness).toBe(0)
    expect(clonedMat.specularIntensity).toBe(0)
    expect(clonedMat.ior).toBeCloseTo(1.45, 5)
    expect(clonedMat.vertexColors).toBe(false)
    expect(Array.from(horemhebMesh.geometry.attributes.uv.array)).toEqual(Array.from(uvValues))
    expect(Array.from(horemhebMesh.geometry.attributes.color.array)).toEqual(Array.from(colorValues))

    const mockShader = {
      uniforms: {},
      vertexShader: '',
      fragmentShader: '#include <map_fragment>\n#include <color_fragment>\n#include <opaque_fragment>',
    }
    clonedMat.onBeforeCompile(mockShader as never, {} as never)
    expect(mockShader.fragmentShader).toBe('#include <map_fragment>\n#include <color_fragment>\n#include <opaque_fragment>')
  })

  it('orients all four gallery statues inward toward the central hall (West wing East +X, East wing West -X)', async () => {
    const byId = new Map(STATUE_PLACEMENTS.map((s) => [s.id, s]))
    const thutmose = byId.get('thutmose-iii')!
    const horemheb = byId.get('horemheb')!
    const hatshepsut = byId.get('hatshepsut')!
    const senusret = byId.get('senusret-iii')!

    // Top-left (1): Thutmose III, Top-right (2): Horemheb, Bottom-left (3): Hatshepsut, Bottom-right (4): Senusret III
    expect(thutmose.x).toBeLessThan(0)
    expect(thutmose.z).toBeLessThan(0)
    expect(horemheb.x).toBeGreaterThan(0)
    expect(horemheb.z).toBeLessThan(0)
    expect(hatshepsut.x).toBeLessThan(0)
    expect(hatshepsut.z).toBeGreaterThan(0)
    expect(senusret.x).toBeGreaterThan(0)
    expect(senusret.z).toBeGreaterThan(0)

    const measureUpperFacing = (root: THREE.Object3D, centerX: number, minY: number, height: number) => {
      let eastNormals = 0
      let westNormals = 0
      let upperSumX = 0
      let upperCount = 0
      const v = new THREE.Vector3()
      const n = new THREE.Vector3()
      const normalMatrix = new THREE.Matrix3()
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (!mesh.isMesh || !mesh.geometry.attributes.position) return
        const pos = mesh.geometry.attributes.position
        const nrm = mesh.geometry.attributes.normal
        normalMatrix.getNormalMatrix(mesh.matrixWorld)
        for (let i = 0; i < pos.count; i += 4) {
          v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
          if (v.y < minY + height * 0.7 || v.y > minY + height * 0.94) continue
          upperSumX += v.x - centerX
          upperCount += 1
          if (nrm) {
            n.fromBufferAttribute(nrm, i).applyMatrix3(normalMatrix).normalize()
            if (n.x > 0.5) eastNormals += 1
            else if (n.x < -0.5) westNormals += 1
          }
        }
      })
      return {
        eastNormals,
        westNormals,
        upperCentroidOffsetX: upperCount > 0 ? upperSumX / upperCount : 0,
      }
    }

    // 1. Thutmose III (Top-left): real local GLB must face East (+X)
    const thutmoseBuffer = await buildTextureStrippedGlbFromBinary(
      new URL('../public/models/thutmose-iii/thutmose_iii_statue_from_karnak_temple_egypt.glb', import.meta.url),
    )
    const thutmoseGltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      new GLTFLoader().parse(thutmoseBuffer, '', resolve, reject)
    })
    const thutmoseTemplate = normalizeModelTemplate(thutmoseGltf.scene, {
      name: 'King statue (thutmose-iii)',
      targetHeight: thutmose.targetHeight,
      localYawOffset: thutmose.localYawOffset,
      maxFootprintX: thutmose.plinthWidth * 0.84,
      maxFootprintZ: thutmose.plinthDepth * 0.84,
    })
    const thutmoseTopY = getStatuePlinthTopY(thutmose)
    thutmoseTemplate.position.set(thutmose.x, thutmoseTopY, thutmose.z)
    thutmoseTemplate.rotation.y = thutmose.yaw
    thutmoseTemplate.updateMatrixWorld(true)
    const thutmoseBounds = new THREE.Box3().setFromObject(thutmoseTemplate)
    const thutmoseFacing = measureUpperFacing(
      thutmoseTemplate,
      thutmose.x,
      thutmoseTopY,
      thutmoseBounds.max.y - thutmoseBounds.min.y,
    )
    expect(thutmoseFacing.upperCentroidOffsetX).toBeLessThan(-0.3) // Throne/head sits West (-X); knees/face project East (+X)
    // Verify front half of the upper head (East of upper centroid) has facial normals pointing East (+X),
    // the upper body is centered on Z (no residual scan twist), and the flat back pillar points due West (-X).
    let thutmoseFaceEast = 0
    let thutmoseFaceWest = 0
    let bodyOffsetZSum = 0
    let bodyOffsetZCount = 0
    let backNormalXSum = 0
    let backNormalZSum = 0
    let backNormalCount = 0
    const tv = new THREE.Vector3()
    const tn = new THREE.Vector3()
    const tNormalMat = new THREE.Matrix3()
    const tHeight = thutmoseBounds.max.y - thutmoseBounds.min.y
    const upperCentroidWorldX = thutmose.x + thutmoseFacing.upperCentroidOffsetX
    thutmoseTemplate.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh || !mesh.geometry.attributes.normal) return
      const pos = mesh.geometry.attributes.position
      const nrm = mesh.geometry.attributes.normal
      tNormalMat.getNormalMatrix(mesh.matrixWorld)
      for (let i = 0; i < pos.count; i += 4) {
        tv.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
        const relY = (tv.y - thutmoseTopY) / tHeight
        if (relY >= 0.2 && relY <= 0.95) {
          bodyOffsetZSum += tv.z - thutmose.z
          bodyOffsetZCount += 1
        }
        tn.fromBufferAttribute(nrm, i).applyMatrix3(tNormalMat).normalize()
        if (relY >= 0.55 && relY <= 0.85 && Math.abs(tn.y) < 0.2 && tn.x < -0.85) {
          backNormalXSum += tn.x
          backNormalZSum += tn.z
          backNormalCount += 1
        }
        if (relY < 0.7 || relY > 0.94 || tv.x <= upperCentroidWorldX) continue
        if (tn.x > 0.5) thutmoseFaceEast += 1
        else if (tn.x < -0.5) thutmoseFaceWest += 1
      }
    })
    expect(thutmoseFaceEast).toBeGreaterThan(thutmoseFaceWest)
    expect(Math.abs(bodyOffsetZSum / bodyOffsetZCount)).toBeLessThan(0.02)
    expect(backNormalCount).toBeGreaterThan(100)
    const backMeanAngleDeg = Math.abs((Math.atan2(backNormalZSum, backNormalXSum) * 180) / Math.PI)
    expect(backMeanAngleDeg).toBeGreaterThan(178) // Due West (180°), so statue faces due East (0°)

    // 4. Senusret III (Bottom-right): real local GLB must face West (-X)
    const senusretBuffer = await buildTextureStrippedGlbFromBinary(
      new URL('../public/models/senusret-iii/senwosret_iii_seated.glb', import.meta.url),
    )
    const senusretGltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      new GLTFLoader().parse(senusretBuffer, '', resolve, reject)
    })
    const senusretTemplate = normalizeModelTemplate(senusretGltf.scene, {
      name: 'King statue (senusret-iii)',
      targetHeight: senusret.targetHeight,
      localYawOffset: senusret.localYawOffset,
      maxFootprintX: senusret.plinthWidth * 0.84,
      maxFootprintZ: senusret.plinthDepth * 0.84,
    })
    const senusretTopY = getStatuePlinthTopY(senusret)
    senusretTemplate.position.set(senusret.x, senusretTopY, senusret.z)
    senusretTemplate.rotation.y = senusret.yaw
    senusretTemplate.updateMatrixWorld(true)
    const senusretBounds = new THREE.Box3().setFromObject(senusretTemplate)
    const senusretFacing = measureUpperFacing(
      senusretTemplate,
      senusret.x,
      senusretTopY,
      senusretBounds.max.y - senusretBounds.min.y,
    )
    expect(senusretFacing.westNormals).toBeGreaterThan(senusretFacing.eastNormals)
    expect(senusretFacing.upperCentroidOffsetX).toBeGreaterThan(0) // Throne/back pillar sits East (+X)

    // 3. Hatshepsut (Bottom-left): remote GLB has baked Sketchfab root rotation.x = -PI so raw +Z maps to upright -Z front;
    // with yaw = -PI/2 and localYawOffset = 0, front (-Z local) must face East (+X) and back pillar (+Z local) West (-X).
    const hatshepsutGeo = new THREE.BufferGeometry()
    // Pre-root-rotation vertices: Y is inverted (-Y is up) and front is +Z before rx = -PI
    hatshepsutGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(
        new Float32Array([
          // Front knees/fists at +Z (post-rx = -Z)
          -0.3, -0.4, 0.7,
          0.3, -0.4, 0.7,
          0.0, 0.0, 0.5,
          // Tall back pillar at -Z (post-rx = +Z)
          -0.25, -2.5, -0.5,
          0.25, -2.5, -0.5,
          0.0, -2.2, -0.4,
        ]),
        3,
      ),
    )
    const hatshepsutMesh = new THREE.Mesh(hatshepsutGeo, new THREE.MeshStandardMaterial())
    const sketchfabRoot = new THREE.Group()
    sketchfabRoot.rotation.x = -Math.PI
    sketchfabRoot.add(hatshepsutMesh)
    const hatshepsutRoot = new THREE.Group()
    hatshepsutRoot.add(sketchfabRoot)

    const hatshepsutTemplate = normalizeModelTemplate(hatshepsutRoot, {
      name: 'King statue (hatshepsut)',
      targetHeight: hatshepsut.targetHeight,
      localYawOffset: hatshepsut.localYawOffset,
      maxFootprintX: hatshepsut.plinthWidth * 0.84,
      maxFootprintZ: hatshepsut.plinthDepth * 0.84,
    })
    const hatshepsutTopY = getStatuePlinthTopY(hatshepsut)
    hatshepsutTemplate.position.set(hatshepsut.x, hatshepsutTopY, hatshepsut.z)
    hatshepsutTemplate.rotation.y = hatshepsut.yaw
    hatshepsutTemplate.updateMatrixWorld(true)

    const hv = new THREE.Vector3()
    const hPos = hatshepsutMesh.geometry.attributes.position
    const hatshepsutFrontWorldX = hv.fromBufferAttribute(hPos, 0).applyMatrix4(hatshepsutMesh.matrixWorld).x
    const hatshepsutBackWorldX = hv.fromBufferAttribute(hPos, 3).applyMatrix4(hatshepsutMesh.matrixWorld).x
    expect(hatshepsutFrontWorldX).toBeGreaterThan(hatshepsut.x) // Front faces East (+X)
    expect(hatshepsutBackWorldX).toBeLessThan(hatshepsut.x) // Back pillar sits West (-X)

    // 2. Horemheb (Top-right): combined world rotation (yaw + localYawOffset = PI) faces West (-X)
    const combinedAngle = (vec: THREE.Vector3, placement: typeof horemheb) =>
      vec.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), placement.yaw + placement.localYawOffset)
    // Horemheb raw GLB has kneeling figure front on +X; after PI Y-rotation it faces West (-X)
    expect(combinedAngle(new THREE.Vector3(1, 0, 0), horemheb).x).toBeCloseTo(-1, 5)
  })
})
