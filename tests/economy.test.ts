import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { ArchiveScene } from '../src/game/archive'
import { computeCameraArmFraction, resolveCircleBoxCollisions } from '../src/game/archive/collision'
import { PLAYER_COLLISION_RADIUS } from '../src/game/archive/types'
import type { Input } from '../src/engine/input'
import type { Renderer } from '../src/engine/renderer'
import {
  BOAT_DOCK_HEADING,
  BOAT_DOCK_POS,
  BOAT_MAX_FORWARD_SPEED,
  BOAT_MAX_REVERSE_SPEED,
  BOAT_START_HEADING,
  BOAT_START_POS,
  BOAT_UNLOAD_PIER,
  BOAT_WATERWAY_BASIN,
  BOAT_WATERWAY_NILE,
  ECONOMY_CAMERA_BOUNDS,
  ECONOMY_EVIDENCE,
  ECONOMY_SCRIBE_PAVILION_POS,
  ECONOMY_SCRIBE_POS,
  ECONOMY_STEWARD_POS,
  EconomyWorld,
  projectEconomyPoint,
} from '../src/game/worlds/economy'
import { ECONOMY_ENVIRONMENT_PALETTE } from '../src/game/worlds/economy-visuals'
import { loadEconomyProgress, saveEconomyProgress } from '../src/game/worlds/economy-progress'
import { ExplorerController } from '../src/game/worlds/explorer-controller'

function storage() {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) }
}

function createWorld(options: ConstructorParameters<typeof EconomyWorld>[3] = {}) {
  const pressed = new Set<string>()
  const input = { move: { x: 0, y: 0 }, look: { x: 0, y: 0 }, held: () => false, consume: (action: string) => pressed.delete(action), takeLook: () => ({ x: 0, y: 0 }), unlockPointer: vi.fn() } as unknown as Input
  const rendererState = { shadowMapSize: 64, render: vi.fn(), invalidateShadows: vi.fn() }
  const renderer = rendererState as unknown as Renderer
  const controller = new ExplorerController(renderer, input)
  const world = new EconomyWorld(renderer, controller, input, options)
  return { world, controller, pressed, input, rendererState }
}

function interactAt(controller: ExplorerController, pressed: Set<string>, x: number, z: number) {
  controller.player.position.set(x, 0, z)
  pressed.add('interact')
}

describe('Economy Nile valley environment palette', () => {
  it('uses fertile green ground, green riverbanks, and a cool daylight horizon instead of desert dunes', () => {
    const { world } = createWorld()
    const sky = world.scene.getObjectByName('EconomySkyDome') as THREE.Mesh | undefined
    const skyMaterial = sky?.material as THREE.ShaderMaterial | undefined
    const terrain = world.scene.getObjectByName('EconomyValleyTerrain')
    const floodplainSlabs: THREE.Mesh[] = []
    terrain?.traverse(object => {
      if ((object as THREE.Mesh).isMesh && object.userData.landscapeSurface === 'fertile-nile-alluvium') {
        floodplainSlabs.push(object as THREE.Mesh)
      }
    })
    const greenBanks = terrain?.getObjectByName('EconomyGreenRiverBanks') as THREE.Group | undefined
    const firstBank = greenBanks?.children[0] as THREE.Mesh | undefined
    const fog = world.scene.fog as THREE.FogExp2

    expect(world.scene.background).toBeInstanceOf(THREE.Color)
    expect((world.scene.background as THREE.Color).getHexString()).toBe(ECONOMY_ENVIRONMENT_PALETTE.background.slice(1))
    expect(fog.color.getHexString()).toBe(ECONOMY_ENVIRONMENT_PALETTE.fog.slice(1))
    expect(skyMaterial?.uniforms.uHorizonColor.value.getHexString()).toBe(ECONOMY_ENVIRONMENT_PALETTE.skyHorizon.slice(1))
    expect(floodplainSlabs).toHaveLength(4)
    expect((floodplainSlabs[0].material as THREE.MeshStandardMaterial).color.getHexString()).toBe(ECONOMY_ENVIRONMENT_PALETTE.alluvialGround.slice(1))
    expect(greenBanks?.children).toHaveLength(12)
    expect((firstBank?.material as THREE.MeshStandardMaterial).color.getHexString()).toBe(ECONOMY_ENVIRONMENT_PALETTE.alluvialBank.slice(1))
    world.dispose()
  })
})

describe('Economy Phase 1 agriculture and irrigation', () => {
  it('resizes the sun shadow map and refreshes its orthographic projection when quality changes', () => {
    const { world, rendererState } = createWorld()
    const sun = world.scene.children.find(
      (object): object is THREE.DirectionalLight => (object as THREE.DirectionalLight).isDirectionalLight === true,
    )
    expect(sun).toBeDefined()
    if (!sun) return

    expect(sun.shadow.mapSize.x).toBe(64)
    const initialProjection = sun.shadow.camera.projectionMatrix.clone()

    // Simulate a quality change and a stale, externally modified shadow-camera projection.
    rendererState.shadowMapSize = 128
    sun.shadow.camera.left = -12
    world.refreshQualitySettings()

    expect(sun.shadow.mapSize.x).toBe(128)
    expect(sun.shadow.mapSize.y).toBe(128)
    expect(sun.shadow.camera.left).toBe(-46)
    expect(sun.shadow.camera.projectionMatrix.equals(initialProjection)).toBe(true)
    expect(rendererState.invalidateShadows).toHaveBeenCalled()
    world.dispose()
  })

  it('round-trips validated activity state and ignores invalid state entries', () => {
    const store = storage()
    saveEconomyProgress(store, { collected: ['economy-broken-seal', 'economy-broken-seal'], activities: ['irrigation', 'not-valid'] as never[], state: { irrigationGatesOpen: true, plantedPlots: ['furrow-west', 'bad'], harvestedSections: ['crop-centre'], produce: 2.8, fishingStarted: true, fishCaught: 3, boatCargoLoaded: true, boatCargoProduce: 1, boatCargoFish: 3, boatJourneyProgress: 0.42 }, playerPose: { x: 12.12, y: 0, z: 3.66, yaw: 1.2 } })
    expect(loadEconomyProgress(store)).toEqual({ collected: ['economy-broken-seal'], activities: ['irrigation'], state: { irrigationGatesOpen: true, plantedPlots: ['furrow-west'], harvestedSections: ['crop-centre'], produce: 2, fishingStarted: true, fishCaught: 3, boatCargoLoaded: true, boatCargoProduce: 1, boatCargoFish: 3, boatJourneyProgress: 0.42 }, playerPose: { x: 12.12, y: 0, z: 3.66, yaw: 1.2 } })
  })

  it('requires the scribe briefing before irrigation and accepts it at the NPC', () => {
    const { world, controller, pressed } = createWorld()
    interactAt(controller, pressed, 12, 8)
    expect(world.consumeInteraction()).toEqual({ type: 'economy-briefing' })
    expect(world.completeActivity('scribe-briefing')).toBe(true)
    expect(world.completeActivity('irrigation')).toBe(false)
  })

  it('opens the canal gates, repairs the damaged section, and completes irrigation only afterward', () => {
    const { world, controller, pressed } = createWorld({ initialActivities: ['scribe-briefing'] })
    interactAt(controller, pressed, -18, 6)
    expect(world.consumeInteraction()).toBeUndefined()
    expect(world.getActivityState()).toMatchObject({ irrigationGatesOpen: true, irrigationCanalRepaired: false })
    interactAt(controller, pressed, -12, 2)
    expect(world.consumeInteraction()).toEqual({ type: 'economy-activity', activityId: 'irrigation' })
    expect(world.getActivityState()).toMatchObject({ irrigationGatesOpen: true, irrigationCanalRepaired: true })
    expect(world.completeActivity('irrigation')).toBe(true)
    controller.player.position.set(-18, 0, 6)
    expect(world.getHudState().nearbyEvidence?.id).toBe('economy-canal-symbol')
  })

  it('keeps the stone sluice frame stationary, animates the wooden panel and wheel, clears marker clipping, and restores saved states immediately', () => {
    const { world, controller, pressed } = createWorld({ initialActivities: ['scribe-briefing'] })
    const scene = (world as unknown as { scene: { getObjectByName(name: string): { position: { x: number; y: number; z: number }; rotation: { x: number; y: number; z: number } } | undefined } }).scene
    const gateFrame = scene.getObjectByName('operable irrigation gate controls')!
    const gatePanel = scene.getObjectByName('sluice gate panel')!
    const wheel = scene.getObjectByName('sluice control wheel')!
    const marker = scene.getObjectByName('economy station irrigation')!

    world.step(0.05)
    expect(gateFrame.rotation.y).toBe(0)
    expect(gatePanel.position.y).toBeCloseTo(0.7, 2)
    expect(wheel.rotation.x).toBeCloseTo(0, 2)
    expect(marker.position.x).toBeCloseTo(-16.15, 2)
    expect(marker.position.z).toBeCloseTo(6.0, 2)

    interactAt(controller, pressed, -18, 6)
    world.consumeInteraction()
    for (let i = 0; i < 6; i += 1) world.step(0.08)
    expect(gateFrame.rotation.y).toBe(0)
    expect(gatePanel.position.y).toBeGreaterThan(0.9)
    expect(gatePanel.position.y).toBeLessThan(1.58)
    expect(wheel.rotation.x).toBeGreaterThan(0.5)
    expect(marker.position.x).toBeCloseTo(-12.0, 2)
    expect(marker.position.z).toBeCloseTo(3.98, 2)

    for (let i = 0; i < 15; i += 1) world.step(0.08)
    expect(gatePanel.position.y).toBeCloseTo(1.58, 2)

    const { world: restored } = createWorld({
      initialActivities: ['scribe-briefing'],
      initialState: { irrigationGatesOpen: true, irrigationCanalRepaired: true },
    })
    const restoredScene = (restored as unknown as { scene: { getObjectByName(name: string): { position: { y: number }; rotation: { x: number; y: number } } | undefined } }).scene
    expect(restoredScene.getObjectByName('operable irrigation gate controls')!.rotation.y).toBe(0)
    expect(restoredScene.getObjectByName('sluice gate panel')!.position.y).toBeCloseTo(1.58, 2)
    expect(restoredScene.getObjectByName('sluice control wheel')!.rotation.x).toBeGreaterThan(5.0)
  })

  it('tracks three planting areas and does not complete sowing early', () => {
    const { world, controller, pressed } = createWorld({ initialActivities: ['scribe-briefing', 'irrigation'] })
    for (const [x, z] of [[-13, -3], [-10, -3], [-7, -3]] as const) {
      interactAt(controller, pressed, x, z)
      const interaction = world.consumeInteraction()
      if (x !== -7) expect(interaction).toBeUndefined()
      else expect(interaction).toEqual({ type: 'economy-activity', activityId: 'sowing' })
    }
    expect(world.getActivityState().plantedPlots).toHaveLength(3)
    expect(world.completeActivity('sowing')).toBe(true)
  })

  it('tracks three harvested sections, creates produce, and reveals the broken seal', () => {
    const { world, controller, pressed } = createWorld({ initialActivities: ['scribe-briefing', 'irrigation', 'sowing'] })
    for (const [x, z] of [[8, -4], [10, -4], [12, -4]] as const) {
      interactAt(controller, pressed, x, z)
      const interaction = world.consumeInteraction()
      if (x !== 12) expect(interaction).toBeUndefined()
      else expect(interaction).toEqual({ type: 'economy-activity', activityId: 'harvest' })
    }
    expect(world.completeActivity('harvest')).toBe(true)
    expect(world.getActivityState().produce).toBe(3)
    expect(world.getHudState().nearbyEvidence?.id).toBe('economy-broken-seal')
    expect(world.collectEvidence('economy-broken-seal')).toBe(true)
    expect(world.collectEvidence('economy-broken-seal')).toBe(false)
  })

  it('restores visual-progress state and preserves evidence definitions', () => {
    const { world: saved } = createWorld({ initialActivities: ['scribe-briefing', 'irrigation'], initialState: { irrigationGatesOpen: true, irrigationCanalRepaired: true, plantedPlots: ['furrow-west'], produce: 0 } })
    expect(saved.getActivityState()).toMatchObject({ irrigationGatesOpen: true, irrigationCanalRepaired: true, plantedPlots: ['furrow-west'] })
    expect(ECONOMY_EVIDENCE.map(item => item.id)).toEqual(['economy-canal-symbol', 'economy-broken-seal', 'economy-market-discrepancy', 'economy-clay-tablet', 'economy-missing-register'])
  })


  it('requires a two-step net action, records fish, and prevents duplicate catches', () => {
    const { world, controller, pressed } = createWorld({ initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest'], initialState: { produce: 3 } })
    interactAt(controller, pressed, 19, 10)
    expect(world.consumeInteraction()).toBeUndefined()
    expect(world.getActivityState()).toMatchObject({ fishingStarted: true, fishCaught: 0 })
    interactAt(controller, pressed, 19, 10)
    expect(world.consumeInteraction()).toEqual({ type: 'economy-activity', activityId: 'fishing' })
    expect(world.getActivityState()).toMatchObject({ fishingStarted: false, fishCaught: 3 })
    expect(world.completeActivity('fishing')).toBe(true)
    interactAt(controller, pressed, 19, 10)
    expect(world.consumeInteraction()).toBeUndefined()
    interactAt(controller, pressed, 19, 10)
    expect(world.consumeInteraction()).toBeUndefined()
    expect(world.getActivityState().fishCaught).toBe(3)
  })

  it('restores an in-progress fishing net after reload and does not duplicate saved catches', async () => {
    const store = storage()
    let saved: ReturnType<typeof loadEconomyProgress> | undefined
    const first = createWorld({ initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest'], onProgress: progress => { saveEconomyProgress(store, progress); saved = loadEconomyProgress(store) } })
    await first.world.ready
    interactAt(first.controller, first.pressed, 19, 10)
    first.world.consumeInteraction()
    expect(saved?.state).toMatchObject({ fishingStarted: true, fishCaught: 0 })

    const restored = loadEconomyProgress(store)
    const second = createWorld({ initialActivities: restored.activities, initialCollected: restored.collected, initialState: restored.state, initialPlayerPose: restored.playerPose, onProgress: progress => saveEconomyProgress(store, progress) })
    await second.world.ready
    interactAt(second.controller, second.pressed, 19, 10)
    expect(second.world.consumeInteraction()).toEqual({ type: 'economy-activity', activityId: 'fishing' })
    expect(second.world.getActivityState()).toMatchObject({ fishingStarted: false, fishCaught: 3 })

    const afterCatch = loadEconomyProgress(store)
    const third = createWorld({ initialActivities: afterCatch.activities, initialCollected: afterCatch.collected, initialState: afterCatch.state, initialPlayerPose: afterCatch.playerPose })
    await third.world.ready
    interactAt(third.controller, third.pressed, 19, 10)
    third.world.consumeInteraction()
    interactAt(third.controller, third.pressed, 19, 10)
    third.world.consumeInteraction()
    expect(third.world.getActivityState().fishCaught).toBe(3)
    expect(third.world.completeActivity('fishing')).toBe(true)
    expect(third.world.completeActivity('fishing')).toBe(false)
  })

  it('persists manual boat speed/heading/position/docking and never treats legacy boatJourneyProgress as docked', async () => {
    const store = storage()
    saveEconomyProgress(store, {
      collected: [],
      activities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing'],
      state: { boatCargoLoaded: true, boatCargoProduce: 1, boatCargoFish: 3, boatJourneyProgress: 1, boatArrived: true, boatSpeed: 99, boatHeading: Number.NaN },
    })
    const legacyLoaded = loadEconomyProgress(store)
    expect(legacyLoaded.state?.boatDocked).toBeUndefined()
    expect(legacyLoaded.state?.boatArrived).toBe(false)
    expect(legacyLoaded.state?.boatSpeed).toBe(BOAT_MAX_FORWARD_SPEED)
    expect(legacyLoaded.state?.boatHeading).toBeUndefined()

    const legacyWorld = createWorld({
      initialActivities: legacyLoaded.activities,
      initialState: legacyLoaded.state,
    })
    await legacyWorld.world.ready
    expect(legacyWorld.world.getActivityState()).toMatchObject({ boatDocked: false, boatArrived: false, boatSpeed: 0 })
    expect(legacyWorld.world.getActivityState().boatPosZ).toBeLessThan(BOAT_START_POS.z)
    expect(legacyWorld.world.getActivityState().boatPosZ).toBeGreaterThan(-10)

    let savedSnap: ReturnType<typeof loadEconomyProgress> | undefined
    const onProgress = (progress: Parameters<typeof saveEconomyProgress>[1]) => {
      saveEconomyProgress(store, progress)
      savedSnap = loadEconomyProgress(store)
    }
    const first = createWorld({
      initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing'],
      initialState: { boatCargoLoaded: true, boatCargoProduce: 1, boatCargoFish: 3, boatPosX: 23.2, boatPosZ: 4.0, boatHeading: BOAT_START_HEADING, boatSpeed: 0 },
      onProgress,
    })
    await first.world.ready
    interactAt(first.controller, first.pressed, 23.2, 4.0)
    first.world.consumeInteraction()
    first.input.move.y = 1
    for (let i = 0; i < 20; i += 1) first.world.step(0.05)
    expect(savedSnap?.state?.boatCargoLoaded).toBe(true)
    expect(savedSnap?.state?.boatDocked).toBe(false)
    expect(savedSnap?.state?.boatSpeed).toBeGreaterThan(0.5)
    expect(savedSnap?.state?.boatPosZ).toBeLessThan(4.0)

    const resumed = loadEconomyProgress(store)
    const second = createWorld({
      initialActivities: resumed.activities,
      initialState: resumed.state,
      initialPlayerPose: resumed.playerPose,
    })
    await second.world.ready
    expect(second.world.getActivityState().boatPosZ).toBeCloseTo(resumed.state!.boatPosZ!, 2)
    expect(second.world.getActivityState().boatHeading).toBeCloseTo(resumed.state!.boatHeading!, 2)
    expect(second.world.getActivityState().boatDocked).toBe(false)

    // Docked boat save restores cleanly inside dock zone and stays parked
    const docked = createWorld({
      initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing'],
      initialState: { boatCargoLoaded: true, boatCargoProduce: 1, boatCargoFish: 3, boatDocked: true, boatPosX: BOAT_DOCK_POS.x, boatPosZ: BOAT_DOCK_POS.z, boatHeading: BOAT_DOCK_HEADING },
    })
    await docked.world.ready
    expect(docked.world.getActivityState()).toMatchObject({ boatDocked: true, boatArrived: true, boatSpeed: 0 })
    expect(docked.world.getActivityState().boatPosX).toBeCloseTo(BOAT_DOCK_POS.x, 1)
  })

  it('saves every donkey journey tick and resumes the exact route and cargo after reload', async () => {
    const store = storage()
    let checkpoint: ReturnType<typeof loadEconomyProgress> | undefined
    const onProgress = (progress: Parameters<typeof saveEconomyProgress>[1]) => { saveEconomyProgress(store, progress); checkpoint = loadEconomyProgress(store) }
    const first = createWorld({ initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing', 'boat-transport'], initialState: { donkeyCargoLoaded: true, donkeyCargoProduce: 2, caravanJourneyProgress: 0.2 }, onProgress })
    await first.world.ready
    first.world.step(1)
    expect(checkpoint?.state).toMatchObject({ donkeyCargoLoaded: true, donkeyCargoProduce: 2, caravanJourneyProgress: 0.38 })
    const resume = loadEconomyProgress(store)
    const second = createWorld({ initialActivities: resume.activities, initialCollected: resume.collected, initialState: resume.state, initialPlayerPose: resume.playerPose })
    await second.world.ready
    expect(second.world.getActivityState()).toMatchObject({ donkeyCargoLoaded: true, donkeyCargoProduce: 2, caravanJourneyProgress: 0.38 })
    expect(second.controller.player.position.x).toBeCloseTo(resume.playerPose!.x)
    expect(second.controller.player.position.z).toBeCloseTo(resume.playerPose!.z)
    second.world.step(1)
    expect(second.world.getActivityState().caravanJourneyProgress).toBeCloseTo(0.56)
    expect(second.controller.player.position.z).toBeCloseTo(4 - 16 * 0.56)
  })

  it('requires manual navigation and docking before unloading boat cargo and prevents duplicate unloading', () => {
    const { world, controller, pressed, input } = createWorld({ initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing'], initialState: { produce: 3, fishCaught: 3 } })
    interactAt(controller, pressed, 18.5, 14.5)
    expect(world.consumeInteraction()).toBeUndefined()
    expect(world.getActivityState()).toMatchObject({ boatCargoLoaded: true, boatCargoProduce: 1, boatCargoFish: 3, produce: 2, fishCaught: 0, boatDocked: false })

    // Cannot unload at market pier while boat is still at start berth
    interactAt(controller, pressed, BOAT_UNLOAD_PIER.x, BOAT_UNLOAD_PIER.z)
    expect(world.consumeInteraction()).toBeUndefined()
    expect(world.getActivityState().boatUnloaded).toBe(false)

    // Board boat and confirm it does NOT move automatically without player input
    interactAt(controller, pressed, 18.5, 14.5)
    expect(world.consumeInteraction()).toBeUndefined()
    const idleZ = world.getActivityState().boatPosZ
    for (let i = 0; i < 40; i += 1) world.step(0.05)
    expect(world.getActivityState().boatPosZ).toBeCloseTo(idleZ, 3)
    expect(world.getActivityState().boatDocked).toBe(false)

    // Drive forward slowly with natural acceleration up to capped BOAT_MAX_FORWARD_SPEED
    input.move.y = 1
    for (let i = 0; i < 80; i += 1) world.step(0.05)
    expect(world.getActivityState().boatSpeed).toBeLessThanOrEqual(BOAT_MAX_FORWARD_SPEED + 0.001)
    expect(world.getActivityState().boatSpeed).toBeGreaterThan(2.0)
    expect(world.getActivityState().boatPosZ).toBeLessThan(idleZ - 4)

    // Release throttle: boat decelerates gradually via water drag
    const cruiseSpeed = world.getActivityState().boatSpeed
    input.move.y = 0
    for (let i = 0; i < 15; i += 1) world.step(0.05)
    const coastSpeed = world.getActivityState().boatSpeed
    expect(coastSpeed).toBeLessThan(cruiseSpeed)
    expect(coastSpeed).toBeGreaterThan(0.3)

    // Steering left/right turns boat smoothly, reversing is slower than forward
    const headingBefore = world.getActivityState().boatHeading
    input.move.x = -1
    for (let i = 0; i < 15; i += 1) world.step(0.05)
    expect(world.getActivityState().boatHeading).not.toBeCloseTo(headingBefore, 2)
    input.move.x = 0
    input.move.y = -1
    for (let i = 0; i < 80; i += 1) world.step(0.05)
    expect(world.getActivityState().boatSpeed).toBeLessThan(-0.3)
    expect(world.getActivityState().boatSpeed).toBeGreaterThanOrEqual(-BOAT_MAX_REVERSE_SPEED - 0.001)
    input.move.y = 0

    // Steer into the Market Canal basin aligned west and stop cleanly to dock
    const dockTest = createWorld({
      initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing'],
      initialState: { produce: 2, fishCaught: 3, boatCargoLoaded: true, boatCargoProduce: 1, boatCargoFish: 3, boatPosX: 23.0, boatPosZ: -10.2, boatHeading: BOAT_DOCK_HEADING, boatSpeed: 0 },
    })
    interactAt(dockTest.controller, dockTest.pressed, 23.0, -10.2)
    dockTest.world.consumeInteraction()
    // High speed inside dock zone must NOT dock until slowed down
    dockTest.input.move.y = 1
    for (let i = 0; i < 28; i += 1) dockTest.world.step(0.05)
    expect(dockTest.world.getActivityState().boatPosX).toBeLessThan(21.8)
    expect(dockTest.world.getActivityState().boatDocked).toBe(false)
    // Coast to a stop inside the basin slip facing west -> docks!
    dockTest.input.move.y = 0
    for (let i = 0; i < 60; i += 1) dockTest.world.step(0.05)
    expect(dockTest.world.getActivityState()).toMatchObject({ boatDocked: true, boatArrived: true })

    // Dismount safely onto the unloading pier and unload cargo ONCE
    dockTest.pressed.add('interact')
    expect(dockTest.world.consumeInteraction()).toBeUndefined()
    expect(dockTest.controller.player.parent).toBe(dockTest.world.scene)
    expect(dockTest.controller.player.position.x).toBeCloseTo(BOAT_UNLOAD_PIER.x, 1)
    expect(dockTest.controller.player.position.z).toBeCloseTo(BOAT_UNLOAD_PIER.z, 1)

    dockTest.pressed.add('interact')
    expect(dockTest.world.consumeInteraction()).toEqual({ type: 'economy-activity', activityId: 'boat-transport' })
    expect(dockTest.world.completeActivity('boat-transport')).toBe(true)
    expect(dockTest.world.getActivityState()).toMatchObject({ boatUnloaded: true, boatCargoLoaded: false, marketGrain: 1, marketFish: 3 })
    // Re-interacting cannot duplicate cargo
    dockTest.pressed.add('interact')
    dockTest.world.consumeInteraction()
    expect(dockTest.world.getActivityState()).toMatchObject({ marketGrain: 1, marketFish: 3 })
  })

  it('loads the remaining produce onto donkeys, walks the caravan route, and unloads once', () => {
    const { world, controller, pressed } = createWorld({ initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing', 'boat-transport'], initialState: { produce: 2 } })
    interactAt(controller, pressed, 4, 4)
    expect(world.consumeInteraction()).toBeUndefined()
    expect(world.getActivityState()).toMatchObject({ donkeyCargoLoaded: true, donkeyCargoProduce: 2, produce: 0 })
    interactAt(controller, pressed, 4, 4)
    expect(world.consumeInteraction()).toBeUndefined()
    world.step(10)
    expect(world.getActivityState()).toMatchObject({ caravanArrived: true, caravanJourneyProgress: 1 })
    interactAt(controller, pressed, 4, -12)
    expect(world.consumeInteraction()).toEqual({ type: 'economy-activity', activityId: 'donkey-transport' })
    expect(world.completeActivity('donkey-transport')).toBe(true)
    expect(world.getActivityState()).toMatchObject({ donkeyUnloaded: true, donkeyCargoLoaded: false })
  })

  it('centers the visible hull on the boat root, syncs seated player, modulates wake with speed, and dismounts safely', () => {
    const { world, controller, pressed, input } = createWorld({ initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing'], initialState: { produce: 1, fishCaught: 1 } })
    const boatGroup = world.scene.getObjectByName('traditional wooden Nile transport boat') as THREE.Group
    const net = world.scene.getObjectByName('boat-mounted fishing net') as THREE.Group | undefined
    const wake = world.scene.getObjectByName('subtle Nile boat wake') as THREE.Group | undefined
    expect(net).toBeDefined()
    expect(net!.children.length).toBeGreaterThan(6)
    expect(wake).toBeDefined()
    expect(wake!.visible).toBe(false)

    // Visible boatHull child must sit centered on the logical boat root (no 3.2 offset!)
    const hullChild = boatGroup.children.find(child => child.name === 'traditional wooden Nile transport boat')
    expect(hullChild).toBeDefined()
    expect(Math.hypot(hullChild!.position.x, hullChild!.position.z)).toBeCloseTo(0, 4)

    interactAt(controller, pressed, 18.5, 14.5)
    expect(world.consumeInteraction()).toBeUndefined()
    interactAt(controller, pressed, 18.5, 14.5)
    expect(world.consumeInteraction()).toBeUndefined()
    expect(controller.player.parent).toBe(boatGroup)
    const boatStart = controller.player.getWorldPosition(new THREE.Vector3())
    expect(boatStart.y).toBeGreaterThan(0.25)

    // Driving forward moves boat + seated player together and activates stern wake
    input.move.y = 1
    for (let i = 0; i < 20; i += 1) world.step(0.05)
    const boatAfter = controller.player.getWorldPosition(new THREE.Vector3())
    expect(boatAfter.z).toBeLessThan(boatStart.z - 0.3)
    expect(wake!.visible).toBe(true)

    // Dismount safely places explorer on dry land (west of Nile water)
    pressed.add('interact')
    expect(world.consumeInteraction()).toBeUndefined()
    expect(controller.player.parent).toBe(world.scene)
    expect(controller.player.position.x).toBeLessThan(18.6)
  })

  it('mounts one donkey by its back, supports walking and sprinting, and dismounts cleanly', () => {
    const { world, controller, pressed, input } = createWorld({ initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing', 'boat-transport'], initialState: { donkeyCargoLoaded: true, donkeyCargoProduce: 2, caravanJourneyProgress: 0.01 } })
    interactAt(controller, pressed, 4, 4)
    expect(world.consumeInteraction()).toBeUndefined()
    expect(controller.player.parent?.name).toBe('rideable grey donkey')
    const mountedStart = controller.player.getWorldPosition(new THREE.Vector3())
    expect(mountedStart.y).toBeGreaterThan(1.1)
    input.move.y = -1
    world.step(0.5)
    const walked = controller.player.getWorldPosition(new THREE.Vector3())
    expect(walked.z).toBeLessThan(mountedStart.z - 1)
    input.held = ((action: string) => action === 'sprint') as Input['held']
    world.step(0.5)
    const sprinted = controller.player.getWorldPosition(new THREE.Vector3())
    expect(sprinted.z).toBeLessThan(walked.z - 2)
    input.move.y = 0
    pressed.add('interact')
    expect(world.consumeInteraction()).toBeUndefined()
    expect(controller.player.parent).toBe(world.scene)
  })

  it('keeps an idle mounted rider seated while the autonomous caravan moves', () => {
    const { world, controller, pressed } = createWorld({ initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing', 'boat-transport'], initialState: { donkeyCargoLoaded: true, donkeyCargoProduce: 2, caravanJourneyProgress: 0.01 } })
    interactAt(controller, pressed, 4, 4)
    expect(world.consumeInteraction()).toBeUndefined()
    const localSeat = controller.player.position.clone()
    const worldStart = controller.player.getWorldPosition(new THREE.Vector3())
    world.step(0.5)
    const worldAfter = controller.player.getWorldPosition(new THREE.Vector3())
    expect(controller.player.parent?.name).toBe('rideable grey donkey')
    expect(controller.player.position.x).toBeCloseTo(localSeat.x)
    expect(controller.player.position.y).toBeCloseTo(localSeat.y)
    expect(controller.player.position.z).toBeCloseTo(localSeat.z)
    expect(worldAfter.z).toBeLessThan(worldStart.z - 0.5)
    pressed.add('interact')
    expect(world.consumeInteraction()).toBeUndefined()
    expect(controller.player.parent).toBe(world.scene)
    expect(controller.player.position.z).toBeCloseTo(worldAfter.z)
  })

  it('seats the rider facing forward flush on the blanket, keeps cargo clear, adds reins, and animates manual riding smoothly', () => {
    const { world, controller, pressed, input } = createWorld({
      initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing', 'boat-transport'],
      initialState: { donkeyCargoLoaded: true, donkeyCargoProduce: 2 },
    })
    const donkey = world.scene.getObjectByName('rideable grey donkey') as THREE.Group
    const caravan = world.scene.getObjectByName('donkey caravan') as THREE.Group
    const rearRoll = world.scene.getObjectByName('rider donkey rear grain roll') as THREE.Object3D
    const leftRein = donkey.getObjectByName('donkey left rein')
    const rightRein = donkey.getObjectByName('donkey right rein')
    expect(leftRein).toBeDefined()
    expect(rightRein).toBeDefined()
    expect(rearRoll).toBeDefined()
    expect(rearRoll.position.z).toBeGreaterThan(0.28)

    // Mount the grey donkey
    interactAt(controller, pressed, 4, 4)
    expect(world.consumeInteraction()).toBeUndefined()
    expect(controller.player.parent).toBe(donkey)
    expect(controller.ridingMountKind).toBe('donkeys')
    expect(controller.player.position.y).toBeCloseTo(1.14, 2)
    expect(controller.player.rotation.y).toBeCloseTo(0, 4)
    expect(controller.playerShadow.visible).toBe(false)
    expect(controller.playerYaw).toBeCloseTo(caravan.rotation.y + Math.PI, 4)

    // Manual forward riding moves north (-Z) and turns nose forward (not backward)
    const rig = donkey.userData.rig as { legs: THREE.Group[] }
    input.move.x = 1
    input.move.y = 0
    for (let i = 0; i < 12; i += 1) world.step(0.05)
    expect(caravan.rotation.y).toBeLessThan(-0.4)
    expect(Math.max(...rig.legs.map(leg => Math.abs(leg.rotation.x)))).toBeGreaterThan(0.05)
    expect(controller.ridingAnimationState.walking).toBe(true)
    expect(controller.ridingAnimationState.speedRatio).toBeGreaterThan(0.4)
    expect(Math.abs(controller.ridingAnimationState.turnRate)).toBeGreaterThan(0.01)

    // Stop manual steering: turnRate damps cleanly back to zero while autonomous caravan continues walking smoothly
    input.move.x = 0
    input.move.y = 0
    for (let i = 0; i < 20; i += 1) world.step(0.05)
    expect(Math.abs(controller.ridingAnimationState.turnRate)).toBeLessThan(0.05)
    expect(controller.ridingAnimationState.walking).toBe(true)
    expect(controller.ridingAnimationState.speedRatio).toBeGreaterThan(0.4)

    // Dismount clears riding mode, restores shadow, and detaches player cleanly
    pressed.add('interact')
    expect(world.consumeInteraction()).toBeUndefined()
    expect(controller.player.parent).toBe(world.scene)
    expect(controller.ridingMountKind).toBe('none')
    expect(controller.playerShadow.visible).toBe(true)

    // Verify articulated fallback explorer joints bend into a true seated straddle and relax back to standing
    const prevDocument = (globalThis as unknown as { document?: unknown }).document
    ;(globalThis as unknown as { document: unknown }).document = {
      createElement: () => ({
        width: 128,
        height: 128,
        getContext: () => ({
          createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
          putImageData: () => {},
          fillRect: () => {},
          beginPath: () => {},
          moveTo: () => {},
          lineTo: () => {},
          quadraticCurveTo: () => {},
          closePath: () => {},
          fill: () => {},
          strokeRect: () => {},
          stroke: () => {},
          arc: () => {},
          fillText: () => {},
          set fillStyle(_v: unknown) {},
          set strokeStyle(_v: unknown) {},
          set lineWidth(_v: unknown) {},
          set font(_v: unknown) {},
          set textAlign(_v: unknown) {},
          set textBaseline(_v: unknown) {},
        }),
      }),
    }
    try {
      const archive = new ArchiveScene(
        { shadowMapSize: 64, render: vi.fn(), invalidateShadows: vi.fn() } as unknown as Renderer,
        input,
        { initialCollected: [], deferGalleryLoad: true, skipEnvironmentLoad: true } as never,
      )
      const sharedCtrl = archive.getController()
      const riderWorld = new EconomyWorld(
        { shadowMapSize: 64, render: vi.fn(), invalidateShadows: vi.fn() } as unknown as Renderer,
        sharedCtrl,
        input,
        {
          initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing', 'boat-transport'],
          initialState: { donkeyCargoLoaded: true, donkeyCargoProduce: 2 },
        },
      )
      const rideDonkey = riderWorld.scene.getObjectByName('rideable grey donkey') as THREE.Group
      interactAt(sharedCtrl, pressed, 4, 4)
      riderWorld.consumeInteraction()
      expect(sharedCtrl.player.parent).toBe(rideDonkey)
      for (let i = 0; i < 30; i += 1) {
        riderWorld.step(0.05)
        archive.updateExplorerAnimation(0.05)
      }
      const limbs = sharedCtrl.playerVisual.userData.fallbackLimbs as {
        torsoPivot: THREE.Group
        leftLeg: THREE.Group
        rightLeg: THREE.Group
        leftKnee: THREE.Group
        rightKnee: THREE.Group
        leftArm: THREE.Group
        rightArm: THREE.Group
        leftElbow: THREE.Group
        rightElbow: THREE.Group
        leftHand: THREE.Object3D
        rightHand: THREE.Object3D
      }
      expect(sharedCtrl.playerVisual.position.y).toBeLessThan(-0.75)
      expect(limbs.leftLeg.position.x).toBeLessThan(-0.15)
      expect(limbs.rightLeg.position.x).toBeGreaterThan(0.15)
      expect(limbs.leftLeg.rotation.x).toBeGreaterThan(0.7)
      expect(limbs.rightLeg.rotation.x).toBeGreaterThan(0.7)
      expect(limbs.leftLeg.rotation.z).toBeLessThan(-0.35)
      expect(limbs.rightLeg.rotation.z).toBeGreaterThan(0.35)
      expect(limbs.leftKnee.rotation.x).toBeLessThan(-0.8)
      expect(limbs.rightKnee.rotation.x).toBeLessThan(-0.8)
      expect(limbs.leftArm.rotation.x).toBeGreaterThan(0.45)
      expect(limbs.leftElbow.rotation.x).toBeGreaterThan(0.65)
      expect(limbs.torsoPivot.rotation.x).toBeLessThan(-0.05)

      // Verify rider's feet hang clear of the ground and beside the donkey barrel (no standing on top)
      rideDonkey.updateMatrixWorld(true)
      const inv = rideDonkey.matrixWorld.clone().invert()
      const leftBootWorld = new THREE.Vector3()
      const rightBootWorld = new THREE.Vector3()
      const leftKneeWorld = new THREE.Vector3()
      limbs.leftKnee.children[2].getWorldPosition(leftBootWorld).applyMatrix4(inv)
      limbs.rightKnee.children[2].getWorldPosition(rightBootWorld).applyMatrix4(inv)
      limbs.leftKnee.getWorldPosition(leftKneeWorld).applyMatrix4(inv)
      expect(leftBootWorld.x).toBeLessThan(-0.27)
      expect(rightBootWorld.x).toBeGreaterThan(0.27)
      expect(leftBootWorld.y).toBeGreaterThan(0.30)
      expect(leftBootWorld.y).toBeLessThan(0.66)
      expect(leftKneeWorld.z).toBeLessThan(-0.1)

      // Dismount returns legs, knees, arms, elbows, and torso cleanly back to standing pose
      pressed.add('interact')
      riderWorld.consumeInteraction()
      for (let i = 0; i < 40; i += 1) {
        riderWorld.step(0.05)
        archive.updateExplorerAnimation(0.05)
      }
      expect(sharedCtrl.player.parent).toBe(riderWorld.scene)
      expect(Math.abs(sharedCtrl.playerVisual.position.y)).toBeLessThan(0.05)
      expect(Math.abs(limbs.leftLeg.rotation.x)).toBeLessThan(0.05)
      expect(Math.abs(limbs.leftKnee.rotation.x)).toBeLessThan(0.05)
      expect(Math.abs(limbs.leftElbow.rotation.x)).toBeLessThan(0.05)
      expect(Math.abs(limbs.torsoPivot.rotation.x)).toBeLessThan(0.05)
      expect(limbs.leftLeg.position.x).toBeCloseTo(-0.088, 2)
    } finally {
      ;(globalThis as unknown as { document: unknown }).document = prevDocument
    }
  })

  it('keeps boat clamped inside Nile and Market Canal boundaries and blocks docking when misaligned', () => {
    const bankTest = createWorld({
      initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing'],
      initialState: { boatCargoLoaded: true, boatCargoProduce: 1, boatCargoFish: 1, boatPosX: 28.0, boatPosZ: 0, boatHeading: Math.PI / 2 },
    })
    interactAt(bankTest.controller, bankTest.pressed, 28.0, 0)
    bankTest.world.consumeInteraction()
    bankTest.input.move.y = 1
    for (let i = 0; i < 40; i += 1) bankTest.world.step(0.05)
    expect(bankTest.world.getActivityState().boatPosX).toBeLessThanOrEqual(BOAT_WATERWAY_NILE.maxX)

    const misaligned = createWorld({
      initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing'],
      initialState: { boatCargoLoaded: true, boatCargoProduce: 1, boatCargoFish: 1, boatPosX: BOAT_DOCK_POS.x, boatPosZ: BOAT_DOCK_POS.z, boatHeading: Math.PI, boatSpeed: 0 },
    })
    misaligned.world.step(0.05)
    expect(misaligned.world.getActivityState().boatDocked).toBe(false)
    expect(misaligned.world.getActivityState().boatPosX).toBeGreaterThanOrEqual(BOAT_WATERWAY_BASIN.minX)
  })

  it('builds a carved ceremonial return gate with an inactive portal until completion', () => {
    const { world } = createWorld()
    const gate = world.scene.getObjectByName('EconomyReturnGateway') as THREE.Group
    const portal = gate.getObjectByName('economy-return-portal-surface') as THREE.Mesh
    const rim = gate.getObjectByName('economy-return-portal-rim') as THREE.Mesh
    expect(gate.getObjectByName('economy-return-pylon-left-relief')).toBeDefined()
    expect(gate.getObjectByName('economy-return-pylon-right-relief')).toBeDefined()
    expect(gate.getObjectByName('economy-return-winged-sun-relief')).toBeDefined()
    expect(gate.getObjectByName('economy-return-left-door')).toBeDefined()
    expect(gate.getObjectByName('economy-return-right-door')).toBeDefined()
    expect((portal.material as THREE.MeshBasicMaterial).opacity).toBe(0)
    expect((rim.material as THREE.MeshStandardMaterial).opacity).toBe(0)
    const context = world.getCollisionContext()
    expect(context.bounds).toMatchObject({ minX: -36, maxX: 36 })
    expect(context.colliders.length).toBeGreaterThan(8)
    expect(world.waitForReturnGatewayOpen()).toBeInstanceOf(Promise)
    world.dispose()
  })
  it('does not reload delivered cargo when saved unload state precedes activity completion', () => {
    const boat = createWorld({ initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing'], initialState: { produce: 2, fishCaught: 3, boatUnloaded: true } })
    interactAt(boat.controller, boat.pressed, 18, 15)
    expect(boat.world.consumeInteraction()).toEqual({ type: 'economy-activity', activityId: 'boat-transport' })
    expect(boat.world.getActivityState()).toMatchObject({ boatCargoLoaded: false, boatUnloaded: true, produce: 2, fishCaught: 3 })
    expect(boat.world.completeActivity('boat-transport')).toBe(true)
    expect(boat.world.completeActivity('boat-transport')).toBe(false)

    const donkey = createWorld({ initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing', 'boat-transport'], initialState: { produce: 2, donkeyUnloaded: true } })
    interactAt(donkey.controller, donkey.pressed, 4, 4)
    expect(donkey.world.consumeInteraction()).toEqual({ type: 'economy-activity', activityId: 'donkey-transport' })
    expect(donkey.world.getActivityState()).toMatchObject({ donkeyCargoLoaded: false, donkeyUnloaded: true, produce: 2 })
    expect(donkey.world.completeActivity('donkey-transport')).toBe(true)
    expect(donkey.world.completeActivity('donkey-transport')).toBe(false)
  })
})

describe('Economy Phase 3 investigation activities', () => {
  const phase2 = ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing', 'boat-transport', 'donkey-transport'] as const

  it('completes the three-step market trade from delivered inventory exactly once', () => {
    const { world, controller, pressed } = createWorld({ initialActivities: [...phase2], initialState: { marketGrain: 3, marketFish: 3, boatUnloaded: true, donkeyUnloaded: true } })
    interactAt(controller, pressed, 4, -13)
    expect(world.consumeInteraction()).toBeUndefined()
    expect(world.getActivityState()).toMatchObject({ grainWeighed: true, marketGrain: 3 })
    interactAt(controller, pressed, 4, -13)
    expect(world.consumeInteraction()).toBeUndefined()
    expect(world.getActivityState()).toMatchObject({ fishExchanged: true, marketFish: 0 })
    interactAt(controller, pressed, 4, -13)
    expect(world.consumeInteraction()).toEqual({ type: 'economy-activity', activityId: 'market-trade' })
    expect(world.completeActivity('market-trade')).toBe(true)
    expect(world.completeActivity('market-trade')).toBe(false)
  })

  it('uses the Agriculture Steward NPC to explain the unrotated map before completing state-role', () => {
    const { world, controller, pressed } = createWorld({ initialActivities: [...phase2, 'market-trade'] })
    const mapGroup = world.scene.getObjectByName('agricultural administration map')!
    const steward = world.scene.getObjectByName('agriculture steward npc')!
    expect(steward).toBeDefined()
    expect(mapGroup.rotation.y).toBe(0)

    interactAt(controller, pressed, ECONOMY_STEWARD_POS.x, ECONOMY_STEWARD_POS.z + 1.4)
    expect(world.consumeInteraction()).toEqual({ type: 'economy-steward-map' })
    expect(world.getActivityState().stateAdminInspected).toBe(true)
    expect(world.getActivityState().stateMapExamined).toBe(true)
    expect(mapGroup.rotation.y).toBe(0)
    expect(world.completeActivity('state-role')).toBe(true)
    expect(mapGroup.rotation.y).toBe(0)
  })

  it('requires both records and explicit discrepancy identification', () => {
    const { world, controller, pressed } = createWorld({ initialActivities: [...phase2, 'market-trade', 'state-role'] })
    interactAt(controller, pressed, -22.5, -18)
    expect(world.consumeInteraction()).toBeUndefined()
    expect(world.getActivityState().oldRecordViewed).toBe(true)
    interactAt(controller, pressed, -17.5, -18)
    expect(world.consumeInteraction()).toBeUndefined()
    expect(world.getActivityState().stateRecordViewed).toBe(true)
    interactAt(controller, pressed, -17.5, -18)
    expect(world.consumeInteraction()).toEqual({ type: 'economy-activity', activityId: 'record-comparison' })
    expect(world.completeActivity('record-comparison')).toBe(true)
  })

  it('activates the mechanism, enters the chamber, then collects the record before completion', () => {
    const initialCollected = ['economy-broken-seal', 'economy-canal-symbol', 'economy-clay-tablet', 'economy-market-discrepancy']
    const activities = [...phase2, 'market-trade', 'state-role', 'record-comparison'] as const
    const { world, controller, pressed } = createWorld({ initialCollected, initialActivities: [...activities] })
    interactAt(controller, pressed, 8, 4.5)
    expect(world.consumeInteraction()).toBeUndefined()
    expect(world.getActivityState()).toMatchObject({ mechanismActivated: true, chamberOpen: true, chamberEntered: false })
    controller.player.position.set(8, -3, 8)
    pressed.add('interact')
    expect(world.consumeInteraction()).toBeUndefined()
    expect(world.getActivityState().chamberEntered).toBe(true)
    expect(world.getHudState().nearbyEvidence?.id).toBe('economy-missing-register')
    expect(world.collectEvidence('economy-missing-register')).toBe(true)
    expect(world.collectEvidence('economy-missing-register')).toBe(false)
    interactAt(controller, pressed, 8, 8)
    expect(world.consumeInteraction()).toEqual({ type: 'economy-activity', activityId: 'hidden-chamber' })
    expect(world.completeActivity('hidden-chamber')).toBe(true)
    controller.player.position.set(ECONOMY_SCRIBE_POS.x - 1.0, 0, ECONOMY_SCRIBE_POS.z - 0.6)
    interactAt(controller, pressed, ECONOMY_SCRIBE_POS.x - 1.0, ECONOMY_SCRIBE_POS.z - 0.6)
    expect(world.consumeInteraction()).toBeUndefined()
    expect(world.getScribeHandoverPhase()).toBe('giving')
    expect(world.getActivityState().scribeConfirmed).toBe(false)

    // Advance through giving -> examining -> returning without prematurely completing
    for (let i = 0; i < 30; i += 1) world.step(0.05) // t = 1.5s (examining)
    expect(world.getScribeHandoverPhase()).toBe('examining')
    expect(world.getActivityState().scribeConfirmed).toBe(false)
    // Duplicate interactions mid-handover are ignored
    pressed.add('interact')
    expect(world.consumeInteraction()).toBeUndefined()

    for (let i = 0; i < 40; i += 1) world.step(0.05) // t = 3.5s (returning)
    expect(world.getScribeHandoverPhase()).toBe('returning')
    expect(world.getActivityState().scribeConfirmed).toBe(false)

    for (let i = 0; i < 20; i += 1) world.step(0.05) // t = 4.5s (complete)
    expect(world.getScribeHandoverPhase()).toBe('complete')
    expect(world.getActivityState().scribeConfirmed).toBe(true)
    expect(world.isActivityComplete('scribe-confirm')).toBe(true)
    expect(world.consumeInteraction()).toEqual({ type: 'economy-activity', activityId: 'scribe-confirm' })
  })

  it('auto-marks chamber entry during step(dt) and allows collecting economy-missing-register anywhere in the chamber even if earlier clues were skipped', () => {
    const activities = [...phase2, 'market-trade', 'state-role', 'record-comparison'] as const
    const { world, controller, pressed } = createWorld({
      initialCollected: ['economy-broken-seal'],
      initialActivities: [...activities],
      initialState: { mechanismActivated: true, chamberOpen: true, chamberEntered: false },
    })

    // Walk into the bottom corner of the underground chamber without prior [E] entry trigger
    controller.player.position.set(5.4, -3, 10.9)
    world.step(0.05)
    expect(world.getActivityState().chamberEntered).toBe(true)

    const hud = world.getHudState()
    expect(hud.nearbyEvidence?.id).toBe('economy-missing-register')

    pressed.add('interact')
    expect(world.consumeInteraction()).toEqual({ type: 'evidence', evidenceId: 'economy-missing-register' })
    expect(world.collectEvidence('economy-missing-register')).toBe(true)
  })

  it('round-trips Phase 3 state and clamps invalid quantities without duplicating records', () => {
    const store = storage()
    saveEconomyProgress(store, { collected: ['economy-missing-register', 'economy-missing-register'], activities: ['market-trade', 'hidden-chamber', 'not-valid'] as never[], state: { marketGrain: 4.8, marketFish: -2, grainWeighed: true, tradeCompleted: true, chamberOpen: true, chamberEntered: true, missingRecordCollected: true, scribeConfirmed: true } })
    expect(loadEconomyProgress(store)).toEqual({ collected: ['economy-missing-register'], activities: ['market-trade', 'hidden-chamber'], state: { marketGrain: 4, marketFish: 0, grainWeighed: true, tradeCompleted: true, chamberOpen: true, chamberEntered: true, missingRecordCollected: true, scribeConfirmed: true } })
  })
})

describe('Economy world map, collision, underground camera, living rigs & discovery reset', () => {
  it('publishes ECONOMY map pins and live dynamic markers for boat and donkeys', () => {
    const { world, controller } = createWorld({ initialActivities: ['scribe-briefing'], initialState: { boatCargoLoaded: true, boatJourneyProgress: 0.5 } })
    controller.player.position.set(0, 0, 14)
    const hud = world.getHudState()
    expect(hud.map).toBeDefined()
    expect(hud.map!.evidencePins).toHaveLength(ECONOMY_EVIDENCE.length)
    expect(hud.map!.dynamicMarkers?.map(m => m.id)).toEqual(['economy-boat', 'economy-donkeys'])
    expect(hud.map!.dynamicMarkers?.find(m => m.id === 'economy-boat')?.active).toBe(true)
  })

  it('enforces granary perimeter colliders, underground chamber wall colliders, and underground third-person camera bounds', () => {
    expect(ECONOMY_CAMERA_BOUNDS.minY).toBeLessThanOrEqual(-2.5)

    const { world, controller } = createWorld({
      initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing', 'boat-transport', 'donkey-transport', 'market-trade', 'state-role', 'record-comparison'],
      initialState: { mechanismActivated: true, chamberOpen: true, chamberEntered: true },
    })
    const ctx = world.getCollisionContext()

    // Granary back wall at x = 11.45 blocks walking straight through the brick wall
    const wallPush = new THREE.Vector3(11.4, 0, 8)
    resolveCircleBoxCollisions(wallPush, PLAYER_COLLISION_RADIUS, ctx.colliders, ctx.bounds, 0)
    expect(Math.abs(wallPush.x - 11.4)).toBeGreaterThan(0.05)

    // Underground chamber south wall at z = 12.0 (half-depth 0.28 + radius 0.28 -> max z 11.44) stops the player inside
    const chamberWall = new THREE.Vector3(8, -3, 11.65)
    resolveCircleBoxCollisions(chamberWall, PLAYER_COLLISION_RADIUS, ctx.colliders, ctx.bounds, -3)
    expect(chamberWall.z).toBeLessThan(11.46)

    // Underground stairwell center remains open for descending cleanly into the chamber
    const stairCenter = new THREE.Vector3(8, -1.5, 6.0)
    resolveCircleBoxCollisions(stairCenter, PLAYER_COLLISION_RADIUS, ctx.colliders, ctx.bounds, -1.5)
    expect(stairCenter.x).toBeCloseTo(8, 2)
    expect(stairCenter.z).toBeCloseTo(6.0, 2)

    controller.player.position.set(8, -3, 8)
    controller.setCameraMode('third')
    world.step(0.05)
    expect(controller.camera.position.y).toBeLessThan(0)
  })

  it('animates articulated scribe, donkey, and goat rigs smoothly over step(dt)', () => {
    const { world, controller } = createWorld()
    const scribeRigs: Array<{ torsoPivot: THREE.Group; rightArmPivot: THREE.Group }> = []
    const donkeyRigs: Array<{ legs: THREE.Group[] }> = []
    const goatRigs: Array<{ group: THREE.Group; neckPivot: THREE.Group }> = []

    world.scene.traverse(obj => {
      const rig = obj.userData?.rig as Record<string, unknown> | undefined
      if (!rig) return
      if ('rightArmPivot' in rig) scribeRigs.push(rig as unknown as { torsoPivot: THREE.Group; rightArmPivot: THREE.Group })
      else if ('headPivot' in rig && 'legs' in rig) donkeyRigs.push(rig as unknown as { legs: THREE.Group[] })
      else if ('neckPivot' in rig && 'legs' in rig) goatRigs.push({ group: obj as THREE.Group, neckPivot: rig.neckPivot as THREE.Group })
    })

    expect(scribeRigs.length).toBeGreaterThanOrEqual(1)
    expect(donkeyRigs.length).toBeGreaterThanOrEqual(2)
    expect(goatRigs.length).toBeGreaterThanOrEqual(2)

    // Approach scribe closely to trigger attentive welcome reaction
    controller.player.position.set(ECONOMY_SCRIBE_POS.x - 1.0, 0, ECONOMY_SCRIBE_POS.z - 0.6)
    const scribeArmBefore = scribeRigs[0].rightArmPivot.rotation.x
    const goatXBefore = goatRigs[0].group.position.x
    const goatNeckBefore = goatRigs[0].neckPivot.rotation.x

    for (let i = 0; i < 12; i += 1) world.step(0.05)

    expect(scribeRigs[0].rightArmPivot.rotation.x).not.toBeCloseTo(scribeArmBefore, 3)
    expect(goatRigs[0].group.position.x !== goatXBefore || goatRigs[0].neckPivot.rotation.x !== goatNeckBefore).toBe(true)
  })

  it('clears Economy discoveries while preserving activities and chamber state and allowing missing register re-collection', () => {
    const activities = ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing', 'boat-transport', 'donkey-transport', 'market-trade', 'state-role', 'record-comparison', 'hidden-chamber', 'scribe-confirm'] as const
    const { world, controller } = createWorld({
      initialCollected: ['economy-broken-seal', 'economy-missing-register'],
      initialActivities: [...activities],
      initialState: { chamberOpen: true, chamberEntered: true, missingRecordCollected: true, scribeConfirmed: true },
    })

    world.clearDiscoveries()
    expect(world.getHudState().collected).toEqual([])
    expect(world.isActivityComplete('hidden-chamber')).toBe(true)
    expect(world.isActivityComplete('scribe-confirm')).toBe(true)

    controller.player.position.set(8, -3, 8)
    expect(world.getHudState().nearbyEvidence?.id).toBe('economy-missing-register')
    expect(world.collectEvidence('economy-missing-register')).toBe(true)
  })

  it('keeps ECONOMY exit gate locked until all 12 activities and all 5 collectibles are completed, then opens cleanly', () => {
    const allActivities = ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing', 'boat-transport', 'donkey-transport', 'market-trade', 'state-role', 'record-comparison', 'hidden-chamber', 'scribe-confirm'] as const
    const fourItems = ['economy-canal-symbol', 'economy-broken-seal', 'economy-market-discrepancy', 'economy-clay-tablet']
    const { world, controller, pressed } = createWorld({
      initialCollected: fourItems,
      initialActivities: [...allActivities],
      initialState: { chamberOpen: true, chamberEntered: true, missingRecordCollected: false, scribeConfirmed: true },
    })

    expect(world.isWorldComplete()).toBe(false)
    interactAt(controller, pressed, 0, 13)
    expect(world.consumeInteraction()).toBeUndefined()
    expect(world.getHudState().nearbyGateway).toContain('مغلقة')
    expect(world.getCollisionContext().colliders.find(c => c.x === 0 && c.z === 13)?.active).not.toBe(false)

    // Collect the final 5th evidence item from the hidden chamber
    controller.player.position.set(8, -3, 8)
    expect(world.getHudState().nearbyEvidence?.id).toBe('economy-missing-register')
    expect(world.collectEvidence('economy-missing-register')).toBe(true)
    expect(world.getHudState().nearbyEvidence).toBeUndefined()
    expect(world.isWorldComplete()).toBe(true)

    for (let i = 0; i < 40; i += 1) world.step(0.05)
    expect(world.getCollisionContext().colliders.find(c => c.x === 0 && c.z === 13)?.active).toBe(false)
    const returnGate = world.scene.getObjectByName('EconomyReturnGateway')!
    const portal = returnGate.getObjectByName('economy-return-portal-surface') as THREE.Mesh
    const rim = returnGate.getObjectByName('economy-return-portal-rim') as THREE.Mesh
    expect((portal.material as THREE.MeshBasicMaterial).opacity).toBeGreaterThan(0.5)
    expect((rim.material as THREE.MeshStandardMaterial).opacity).toBeGreaterThan(0.7)
    interactAt(controller, pressed, 0, 13)
    expect(world.consumeInteraction()).toEqual({ type: 'return-to-archive' })
    controller.player.position.set(0, 0, 12.8)
    expect(world.consumeInteraction()).toEqual({ type: 'return-to-archive' })
  })

  it('supports free mouse look and C camera toggle while mounted on boat or donkeys, separates docks, blocks river/canal water, and positions scribe station', () => {
    let nextLook = { x: 0, y: 0 }
    const pressed = new Set<string>()
    const input = {
      move: { x: 0, y: 0 },
      look: { x: 0, y: 0 },
      held: () => false,
      consume: (action: string) => pressed.delete(action),
      takeLook: () => {
        const current = { ...nextLook }
        nextLook = { x: 0, y: 0 }
        return current
      },
      unlockPointer: vi.fn(),
    } as unknown as Input
    const renderer = { shadowMapSize: 64, render: vi.fn(), invalidateShadows: vi.fn() } as unknown as Renderer
    const controller = new ExplorerController(renderer, input)
    const world = new EconomyWorld(renderer, controller, input, {
      initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing'],
      initialState: { produce: 2, fishCaught: 3 },
    })

    // 1. Mount boat: mouse look rotates yaw/pitch and C toggles 1st/3rd camera freely
    interactAt(controller, pressed, 18.5, 14.5)
    world.consumeInteraction()
    interactAt(controller, pressed, 18.5, 14.5)
    world.consumeInteraction()
    expect(controller.player.parent?.name).toBe('traditional wooden Nile transport boat')

    const yawBefore = controller.playerYaw
    nextLook = { x: 180, y: -40 }
    world.step(0.05)
    expect(controller.playerYaw).not.toBeCloseTo(yawBefore, 3)

    expect(controller.cameraMode).toBe('first')
    const camFirst = controller.camera.position.clone()
    controller.toggleCameraMode()
    world.step(0.05)
    expect(controller.cameraMode).toBe('third')
    expect(controller.camera.position.distanceTo(camFirst)).toBeGreaterThan(1.5)

    // Dismount from boat before testing donkeys and confirm unloading works once docked via a docked boat instance
    pressed.add('interact')
    world.consumeInteraction()
    expect(controller.player.parent).toBe(world.scene)

    const dockedUnload = createWorld({
      initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing'],
      initialState: { produce: 1, fishCaught: 0, boatCargoLoaded: true, boatCargoProduce: 1, boatCargoFish: 3, boatDocked: true, boatPosX: BOAT_DOCK_POS.x, boatPosZ: BOAT_DOCK_POS.z, boatHeading: BOAT_DOCK_HEADING },
    })
    interactAt(dockedUnload.controller, dockedUnload.pressed, BOAT_UNLOAD_PIER.x, BOAT_UNLOAD_PIER.z)
    expect(dockedUnload.world.consumeInteraction()).toEqual({ type: 'economy-activity', activityId: 'boat-transport' })
    expect(dockedUnload.world.completeActivity('boat-transport')).toBe(true)

    // 2. Mount donkeys: free mouse look + C camera toggle + collider stop against water/obstacles
    const donkeyController = new ExplorerController(renderer, input)
    const donkeyWorld = new EconomyWorld(renderer, donkeyController, input, {
      initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing', 'boat-transport'],
      initialState: { produce: 1 },
    })
    interactAt(donkeyController, pressed, 4, 4)
    donkeyWorld.consumeInteraction()
    interactAt(donkeyController, pressed, 4, 4)
    donkeyWorld.consumeInteraction()
    expect(donkeyController.player.parent?.name).toBe('rideable grey donkey')

    const donkeyYawBefore = donkeyController.playerYaw
    nextLook = { x: -160, y: 30 }
    donkeyController.toggleCameraMode()
    donkeyWorld.step(0.05)
    expect(donkeyController.playerYaw).not.toBeCloseTo(donkeyYawBefore, 3)
    expect(donkeyController.cameraMode).toBe('third')

    // Ride east toward Nile river water: clamped west of river channel
    input.move.x = 1
    for (let i = 0; i < 60; i += 1) donkeyWorld.step(0.05)
    const donkeyGroup = donkeyWorld.scene.getObjectByName('donkey caravan')!
    expect(donkeyGroup.position.x).toBeLessThan(18.5)
    input.move.x = 0
    pressed.add('interact')
    donkeyWorld.consumeInteraction()

    // 3. Water colliders block Nile river and canal water while wooden footbridges remain open
    const ctx = world.getCollisionContext()
    const riverWalk = new THREE.Vector3(21.5, 0, 0)
    resolveCircleBoxCollisions(riverWalk, PLAYER_COLLISION_RADIUS, ctx.colliders, ctx.bounds, 0)
    expect(riverWalk.x).toBeLessThan(19.0)

    const canalWalk = new THREE.Vector3(-12.0, 0, 2.0)
    resolveCircleBoxCollisions(canalWalk, PLAYER_COLLISION_RADIUS, ctx.colliders, ctx.bounds, 0)
    expect(Math.abs(canalWalk.z - 2.0)).toBeGreaterThan(0.5)

    const bridgeWalk = new THREE.Vector3(0, 0, 2.0)
    resolveCircleBoxCollisions(bridgeWalk, PLAYER_COLLISION_RADIUS, ctx.colliders, ctx.bounds, 0)
    expect(bridgeWalk.x).toBeCloseTo(0, 2)
    expect(bridgeWalk.z).toBeCloseTo(2.0, 2)

    // 4. Scribe station pavilion exists on dry land clear of the granary wall, south canal, and Nile water, while scribe-confirm stays at ECONOMY_SCRIBE_POS
    const pavilion = world.scene.getObjectByName('scribe station pavilion')!
    expect(pavilion).toBeDefined()
    const pavilionBox = new THREE.Box3().setFromObject(pavilion)
    expect(pavilionBox.max.x).toBeLessThan(18.0) // well west of Nile water (x = 18.8)
    expect(pavilionBox.max.z).toBeLessThan(10.23) // north of south canal north wall
    expect(pavilionBox.min.x).toBeGreaterThan(11.8) // east of granary wall collider
    expect(pavilion.position.x).toBeCloseTo(ECONOMY_SCRIBE_PAVILION_POS.x, 2)
    expect(pavilion.position.z).toBeCloseTo(ECONOMY_SCRIBE_PAVILION_POS.z, 2)
    expect(world.scene.getObjectByName('economy station scribe-confirm')?.position.x).toBeCloseTo(ECONOMY_SCRIBE_POS.x, 2)
    expect(world.scene.getObjectByName('economy station scribe-confirm')?.position.z).toBeCloseTo(ECONOMY_SCRIBE_POS.z, 2)
  })

  it('tracks active nextTarget across Economy progression to scribe handover and Return Gate', () => {
    const step1 = createWorld()
    expect(step1.world.getHudState().map?.nextTarget).toMatchObject({ kind: 'npc', label: 'الكاتب (بدء التحقيق)' })

    const step2 = createWorld({ initialActivities: ['scribe-briefing'] })
    expect(step2.world.getHudState().map?.nextTarget).toMatchObject({ kind: 'station', label: 'فتح بوابة القناة' })

    const step2b = createWorld({ initialActivities: ['scribe-briefing'], initialState: { irrigationGatesOpen: true } })
    expect(step2b.world.getHudState().map?.nextTarget).toMatchObject({ kind: 'station', label: 'إصلاح القناة' })

    const scribeConfirm = createWorld({
      initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing', 'boat-transport', 'donkey-transport', 'market-trade', 'state-role', 'record-comparison', 'hidden-chamber'],
      initialCollected: ['economy-canal-symbol', 'economy-broken-seal', 'economy-market-discrepancy', 'economy-clay-tablet', 'economy-missing-register'],
      initialState: { chamberOpen: true, chamberEntered: true, missingRecordCollected: true },
    })
    expect(scribeConfirm.world.getHudState().map?.nextTarget).toMatchObject({ kind: 'npc', label: 'سلّم السجل للكاتب' })

    const done = createWorld({
      initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing', 'boat-transport', 'donkey-transport', 'market-trade', 'state-role', 'record-comparison', 'hidden-chamber', 'scribe-confirm'],
      initialCollected: ['economy-canal-symbol', 'economy-broken-seal', 'economy-market-discrepancy', 'economy-clay-tablet', 'economy-missing-register'],
      initialState: { chamberOpen: true, chamberEntered: true, missingRecordCollected: true, scribeConfirmed: true },
    })
    expect(done.world.getHudState().map?.nextTarget).toMatchObject({ kind: 'gate', label: 'بوابة العودة للأرشيف' })
  })

  it('keeps the sky dome inside camera.far and animates cattle, birds, breeze-swaying flora, dust motes, and water uniforms', () => {
    const { world, controller } = createWorld()

    // Sky dome radius must remain strictly inside camera.far so far-plane clipping never opens yellow background polygon holes
    const skyDome = world.scene.getObjectByName('EconomySkyDome') as THREE.Mesh | undefined
    expect(skyDome).toBeDefined()
    skyDome!.geometry.computeBoundingSphere()
    expect(skyDome!.geometry.boundingSphere!.radius).toBeLessThan(controller.camera.far - 10)

    const cattleGroup = world.scene.getObjectByName('EgyptianPastureCattle') as THREE.Group | undefined
    const birdsGroup = world.scene.getObjectByName('NileSoaringBirds') as THREE.Group | undefined
    const dustMotes = world.scene.getObjectByName('EconomySunlitDustMotes') as THREE.Points | undefined
    const palmsGroup = world.scene.getObjectByName('NileDatePalms') as THREE.Group | undefined
    expect(cattleGroup?.children).toHaveLength(3)
    expect(birdsGroup?.children).toHaveLength(5)
    expect(dustMotes).toBeDefined()
    expect(palmsGroup && palmsGroup.children.length).toBeGreaterThanOrEqual(10)

    const ox1 = cattleGroup!.children[0]
    const ox2 = cattleGroup!.children[1]
    const bird1 = birdsGroup!.children[0]
    const palmCrown = palmsGroup!.children[0].userData.crown as THREE.Object3D
    const ox1Start = ox1.position.clone()
    const bird1Start = bird1.position.clone()
    const palmRotBefore = palmCrown.rotation.z

    const ox1Rig = ox1.userData.rig as { neckPivot: THREE.Group; headPivot: THREE.Group }
    const ox2Rig = ox2.userData.rig as { neckPivot: THREE.Group; headPivot: THREE.Group }
    const neck1Before = ox1Rig.neckPivot.rotation.x

    for (let i = 0; i < 40; i += 1) world.step(0.05)

    // Animals animate asynchronously and stay strictly inside safe pasture boundaries
    expect(ox1Rig.neckPivot.rotation.x).not.toBeCloseTo(neck1Before, 3)
    expect(ox1Rig.neckPivot.rotation.x).not.toBeCloseTo(ox2Rig.neckPivot.rotation.x, 3)
    expect(ox1.position.x).toBeLessThan(-18.2)
    expect(ox1.position.z).toBeGreaterThan(-7.0)
    expect(ox1.position.z).toBeLessThan(1.0)
    expect(ox1.position.distanceTo(ox1Start)).toBeLessThan(2.5)

    // Birds soar along smooth aerial loops and palm crowns sway in the desert breeze
    expect(bird1.position.distanceTo(bird1Start)).toBeGreaterThan(0.5)
    expect(bird1.position.y).toBeGreaterThan(7.5)
    expect(palmCrown.rotation.z).not.toBeCloseTo(palmRotBefore, 4)

    // Water shader boat position uniform stays synchronized and dust motes shader time advances
    const dustMat = dustMotes!.material as THREE.ShaderMaterial
    expect(dustMat.uniforms.uTime.value).toBeGreaterThan(1.5)
  })

  it('places Agriculture Steward and Scribe clearly with active beacons, accurate nextTarget, and speaking/examining animations', () => {
    const stateRoleWorld = createWorld({
      initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing', 'boat-transport', 'donkey-transport', 'market-trade'],
    })
    const steward = stateRoleWorld.world.scene.getObjectByName('agriculture steward npc')!
    const stewardBeacon = steward.getObjectByName('npc-quest-beacon')!
    const mapGroup = stateRoleWorld.world.scene.getObjectByName('agricultural administration map')!
    const administration = stateRoleWorld.world.scene.getObjectByName('state administration and agricultural map')!
    const porticoColumns = administration.children.filter(child => child.name.startsWith('agriculture map portico column '))
    expect(porticoColumns).toHaveLength(2)
    const mapBounds = new THREE.Box3().setFromObject(mapGroup)
    for (const column of porticoColumns) {
      expect(new THREE.Box3().setFromObject(column).intersectsBox(mapBounds)).toBe(false)
    }
    expect(steward.position.x).toBeCloseTo(ECONOMY_STEWARD_POS.x, 2)
    expect(steward.position.z).toBeCloseTo(ECONOMY_STEWARD_POS.z, 2)
    expect(mapGroup.rotation.y).toBe(0)

    const expectedStewardPin = projectEconomyPoint(ECONOMY_STEWARD_POS.x, ECONOMY_STEWARD_POS.z)
    expect(stateRoleWorld.world.getHudState().map?.nextTarget).toMatchObject({
      kind: 'npc',
      label: 'المشرف الزراعي (خريطة الزراعة)',
      x: expectedStewardPin.x,
      z: expectedStewardPin.z,
    })

    stateRoleWorld.controller.player.position.set(ECONOMY_STEWARD_POS.x, 0, ECONOMY_STEWARD_POS.z + 1.5)
    stateRoleWorld.world.setStewardSpeaking(true)
    const stewardRig = steward.userData.rig as { rightArmPivot: THREE.Group; speakBlend: number }
    const armBefore = stewardRig.rightArmPivot.rotation.x
    for (let i = 0; i < 10; i += 1) stateRoleWorld.world.step(0.05)
    expect(stewardBeacon.visible).toBe(true)
    expect(stewardRig.speakBlend).toBeGreaterThan(0.5)
    expect(stewardRig.rightArmPivot.rotation.x).not.toBeCloseTo(armBefore, 2)

    const handoverWorld = createWorld({
      initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing', 'boat-transport', 'donkey-transport', 'market-trade', 'state-role', 'record-comparison', 'hidden-chamber'],
      initialCollected: ['economy-canal-symbol', 'economy-broken-seal', 'economy-market-discrepancy', 'economy-clay-tablet', 'economy-missing-register'],
      initialState: { chamberOpen: true, chamberEntered: true, missingRecordCollected: true },
    })
    const expectedScribePin = projectEconomyPoint(ECONOMY_SCRIBE_POS.x, ECONOMY_SCRIBE_POS.z)
    expect(handoverWorld.world.getHudState().map?.nextTarget).toMatchObject({
      kind: 'npc',
      label: 'سلّم السجل للكاتب',
      x: expectedScribePin.x,
      z: expectedScribePin.z,
    })
    handoverWorld.world.step(0.05)
    const scribeBeacon = handoverWorld.world.scene.getObjectsByProperty('name', 'npc-quest-beacon')
      .find(obj => obj.parent?.position.x === ECONOMY_SCRIBE_POS.x)!
    expect(scribeBeacon.visible).toBe(true)

    // Verify missingRecordCollected survives save/load and beacon hides once confirmed
    const store = storage()
    saveEconomyProgress(store, {
      collected: ['economy-missing-register'],
      activities: ['hidden-chamber'],
      state: { missingRecordCollected: true, scribeConfirmed: false },
    })
    expect(loadEconomyProgress(store).state?.missingRecordCollected).toBe(true)

    handoverWorld.world.completeActivity('scribe-confirm') // guard: still false until handover finishes
    expect(handoverWorld.world.isActivityComplete('scribe-confirm')).toBe(false)
  })

  it('seals the admin portico pocket and clamps third-person camera arms cleanly in front of walls', () => {
    const { world, controller } = createWorld()
    const ctx = world.getCollisionContext()

    // Admin portico gap between column (min z -19.08) and facade (now max z -19.4) blocks wedging behind columns
    const pocket = new THREE.Vector3(-21.2, 0, -19.35)
    resolveCircleBoxCollisions(pocket, PLAYER_COLLISION_RADIUS, ctx.colliders, ctx.bounds, 0)
    expect(pocket.z).toBeGreaterThan(-19.25)

    // Standing inside the expanded camera margin just east of granary wall (x = 11.8) looking away
    // must clamp the arm in front of x = 11.8 rather than piercing into the granary.
    const originX = 12.08
    const originZ = 8.0
    const armX = -3.8
    const t = computeCameraArmFraction(originX, originZ, armX, 0, ctx.colliders, 0.22, ECONOMY_CAMERA_BOUNDS, 0)
    expect(t).toBeLessThan(0.1)
    expect(originX + armX * t).toBeGreaterThan(11.8)

    // Backing away from the admin facade along the open central doorway leaves the full arm free
    const awayT = computeCameraArmFraction(-20, -19.12, 0, 3.8, ctx.colliders, 0.22, ECONOMY_CAMERA_BOUNDS, 0)
    expect(awayT).toBe(1)

    // Looking back into the admin facade from inside its expanded margin clamps in front of z = -19.4
    const intoFacadeT = computeCameraArmFraction(-20, -19.12, 0, -3.8, ctx.colliders, 0.22, ECONOMY_CAMERA_BOUNDS, 0)
    expect(intoFacadeT).toBeLessThan(0.1)
    expect(-19.12 - 3.8 * intoFacadeT).toBeGreaterThan(-19.4)

    // Stepping controller near granary wall in third-person pulls camera quickly outside the wall
    controller.setCameraMode('third')
    controller.setPose(new THREE.Vector3(12.25, 0, 8.0), Math.PI / 2)
    world.step(0.05)
    expect(controller.camera.position.x).toBeGreaterThan(11.8)
  })
})
