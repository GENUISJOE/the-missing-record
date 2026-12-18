import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { resolveCircleBoxCollisions } from '../src/game/archive/collision'
import { PLAYER_COLLISION_RADIUS } from '../src/game/archive/types'
import type { Input } from '../src/engine/input'
import type { Renderer } from '../src/engine/renderer'
import { ECONOMY_CAMERA_BOUNDS, ECONOMY_EVIDENCE, EconomyWorld } from '../src/game/worlds/economy'
import { loadEconomyProgress, saveEconomyProgress } from '../src/game/worlds/economy-progress'
import { ExplorerController } from '../src/game/worlds/explorer-controller'

function storage() {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) }
}

function createWorld(options: ConstructorParameters<typeof EconomyWorld>[3] = {}) {
  const pressed = new Set<string>()
  const input = { move: { x: 0, y: 0 }, look: { x: 0, y: 0 }, held: () => false, consume: (action: string) => pressed.delete(action), takeLook: () => ({ x: 0, y: 0 }), unlockPointer: vi.fn() } as unknown as Input
  const renderer = { shadowMapSize: 64, render: vi.fn(), invalidateShadows: vi.fn() } as unknown as Renderer
  const controller = new ExplorerController(renderer, input)
  const world = new EconomyWorld(renderer, controller, input, options)
  return { world, controller, pressed, input }
}

function interactAt(controller: ExplorerController, pressed: Set<string>, x: number, z: number) {
  controller.player.position.set(x, 0, z)
  pressed.add('interact')
}

describe('Economy Phase 1 agriculture and irrigation', () => {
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

  it('saves every boat journey tick and resumes the exact route, cargo, and player pose after reload', async () => {
    const store = storage()
    let checkpoint: ReturnType<typeof loadEconomyProgress> | undefined
    const onProgress = (progress: Parameters<typeof saveEconomyProgress>[1]) => { saveEconomyProgress(store, progress); checkpoint = loadEconomyProgress(store) }
    const first = createWorld({ initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing'], initialState: { boatCargoLoaded: true, boatCargoProduce: 1, boatCargoFish: 3, boatJourneyProgress: 0.2 }, onProgress })
    await first.world.ready
    first.controller.setYaw(1.1)
    first.world.step(1)
    expect(checkpoint?.state).toMatchObject({ boatCargoLoaded: true, boatCargoProduce: 1, boatCargoFish: 3 })
    expect(checkpoint?.state?.boatJourneyProgress).toBeCloseTo(0.42)
    const resume = loadEconomyProgress(store)
    const second = createWorld({ initialActivities: resume.activities, initialCollected: resume.collected, initialState: resume.state, initialPlayerPose: resume.playerPose })
    await second.world.ready
    expect(second.world.getActivityState()).toMatchObject({ boatCargoLoaded: true, boatCargoProduce: 1, boatCargoFish: 3 })
    expect(second.world.getActivityState().boatJourneyProgress).toBeCloseTo(0.42)
    expect(second.controller.player.position.x).toBeCloseTo(resume.playerPose!.x)
    expect(second.controller.player.position.z).toBeCloseTo(resume.playerPose!.z)
    expect(second.controller.playerYaw).toBeCloseTo(1.1)
    second.world.step(1)
    expect(second.world.getActivityState().boatJourneyProgress).toBeCloseTo(0.64)
    // At t=.64 the boat is on the main-Nile-to-basin segment: (24, -7.5) -> (20.5, -9.2).
    expect(second.controller.player.position.x).toBeCloseTo(24 - 3.5 * 0.56)
    expect(second.controller.player.position.z).toBeCloseTo(-7.5 - 1.7 * 0.56 + 1.2)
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

  it('loads boat cargo, performs a river journey, unloads at market, and cannot duplicate cargo', () => {
    const { world, controller, pressed } = createWorld({ initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing'], initialState: { produce: 3, fishCaught: 3 } })
    interactAt(controller, pressed, 18, 15)
    expect(world.consumeInteraction()).toBeUndefined()
    expect(world.getActivityState()).toMatchObject({ boatCargoLoaded: true, boatCargoProduce: 1, boatCargoFish: 3, produce: 2, fishCaught: 0 })
    interactAt(controller, pressed, 18, 15)
    expect(world.consumeInteraction()).toBeUndefined()
    world.step(10)
    expect(world.getActivityState()).toMatchObject({ boatArrived: true, boatJourneyProgress: 1 })
    interactAt(controller, pressed, 4, -12)
    expect(world.consumeInteraction()).toEqual({ type: 'economy-activity', activityId: 'boat-transport' })
    expect(world.completeActivity('boat-transport')).toBe(true)
    expect(world.getActivityState()).toMatchObject({ boatUnloaded: true, boatCargoLoaded: false, produce: 2 })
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

  it('attaches the player to the boat, exposes its net and wake, and restores control on dismount', () => {
    const { world, controller, pressed } = createWorld({ initialActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing'], initialState: { produce: 1, fishCaught: 1 } })
    const net = world.scene.getObjectByName('boat-mounted fishing net') as THREE.Group | undefined
    expect(net).toBeDefined()
    expect(net!.children.length).toBeGreaterThan(6)
    expect(world.scene.getObjectByName('subtle Nile boat wake')).toBeDefined()
    interactAt(controller, pressed, 18, 15)
    expect(world.consumeInteraction()).toBeUndefined()
    interactAt(controller, pressed, 18, 15)
    expect(world.consumeInteraction()).toBeUndefined()
    expect(controller.player.parent?.name).toBe('traditional wooden Nile transport boat')
    const boatStart = controller.player.getWorldPosition(new THREE.Vector3())
    expect(boatStart.y).toBeGreaterThan(0.45)
    world.step(0.5)
    const boatAfter = controller.player.getWorldPosition(new THREE.Vector3())
    expect(boatAfter.distanceTo(boatStart)).toBeGreaterThan(0.15)
    pressed.add('interact')
    expect(world.consumeInteraction()).toBeUndefined()
    expect(controller.player.parent).toBe(world.scene)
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

  it('keeps boat checkpoints inside the main Nile, basin, and final dock approach', () => {
    const mainNile = createWorld({ initialState: { boatCargoLoaded: true, boatCargoProduce: 1, boatCargoFish: 1, boatJourneyProgress: 0.5 } })
    mainNile.world.step(0)
    expect(mainNile.controller.player.position.x).toBeCloseTo(24)
    expect(mainNile.controller.player.position.z).toBeCloseTo(-6.3)
    const basin = createWorld({ initialState: { boatCargoLoaded: true, boatCargoProduce: 1, boatCargoFish: 1, boatJourneyProgress: 0.9 } })
    basin.world.step(0)
    expect(basin.controller.player.position.x).toBeGreaterThan(5.4)
    expect(basin.controller.player.position.x).toBeLessThan(21)
    expect(basin.controller.player.position.z).toBeGreaterThan(-12.4)
    expect(basin.controller.player.position.z).toBeLessThan(-8.0)
  })

  it('keeps the connected-world collision bounds and initially closed return gate', () => {
    const { world } = createWorld()
    const context = world.getCollisionContext()
    expect(context.bounds).toMatchObject({ minX: -36, maxX: 36 })
    expect(context.colliders.length).toBeGreaterThan(8)
    expect(world.waitForReturnGatewayOpen()).toBeInstanceOf(Promise)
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

  it('requires administration explanation and map examination before completion', () => {
    const { world, controller, pressed } = createWorld({ initialActivities: [...phase2, 'market-trade'] })
    const steward = world.scene.getObjectByName('agriculture map steward NPC')
    expect(steward).toBeDefined()
    expect(steward?.userData.role).toBe('agriculture-map-steward')
    expect(steward?.position.x).toBe(-20)
    expect(steward?.position.z).toBeCloseTo(-16.1)
    world.step(0.16)
    interactAt(controller, pressed, -20, -16)
    expect(world.consumeInteraction()).toBeUndefined()
    expect(world.getActivityState().stateAdminInspected).toBe(true)
    interactAt(controller, pressed, -20, -16)
    expect(world.consumeInteraction()).toEqual({ type: 'economy-activity', activityId: 'state-role' })
    expect(world.completeActivity('state-role')).toBe(true)
    expect(world.getActivityState().stateMapExamined).toBe(true)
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
    controller.player.position.set(12, 0, 8)
    interactAt(controller, pressed, 12, 8)
    expect(world.consumeInteraction()).toBeUndefined()
    const register = controller.player.getObjectByName('missing agricultural register')
    expect(register).toBeDefined()
    expect(register?.parent).toBe(controller.player)
    for (let i = 0; i < 10; i += 1) world.step(0.1)
    expect(register?.parent?.name).toBe('village scribe NPC')
    expect(world.getActivityState().scribeConfirmed).toBe(false)
    for (let i = 0; i < 26; i += 1) world.step(0.1)
    expect(register?.parent).toBe(world.scene)
    expect(world.getActivityState().scribeConfirmed).toBe(false)
    for (let i = 0; i < 10; i += 1) world.step(0.1)
    expect(register?.parent).toBe(controller.player)
    expect(world.getActivityState().scribeConfirmed).toBe(true)
    expect(world.consumeInteraction()).toEqual({ type: 'economy-activity', activityId: 'scribe-confirm' })
    expect(world.completeActivity('scribe-confirm')).toBe(true)
    expect(world.completeActivity('scribe-confirm')).toBe(false)
  })

  it('blocks the scribe handover before collection and restores the held register after reload', async () => {
    const activities = [...phase2, 'market-trade', 'state-role', 'record-comparison', 'hidden-chamber'] as const
    const { world, controller, pressed } = createWorld({ initialActivities: [...activities], initialState: { chamberEntered: true, chamberOpen: true } })
    controller.player.position.set(12, 0, 8)
    interactAt(controller, pressed, 12, 8)
    expect(world.consumeInteraction()).toBeUndefined()

    const restored = createWorld({ initialActivities: [...activities], initialState: { chamberEntered: true, chamberOpen: true, missingRecordCollected: true } })
    await restored.world.ready
    const register = restored.controller.player.getObjectByName('missing agricultural register')
    expect(register).toBeDefined()
    expect(register?.parent).toBe(restored.controller.player)
    interactAt(restored.controller, restored.pressed, 12, 8)
    expect(restored.world.consumeInteraction()).toBeUndefined()
    restored.pressed.add('interact')
    expect(restored.world.consumeInteraction()).toBeUndefined()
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
    controller.player.position.set(11.5, 0, 8)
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
    interactAt(controller, pressed, 0, 13)
    expect(world.consumeInteraction()).toEqual({ type: 'return-to-archive' })
    controller.player.position.set(0, 0, 12.8)
    expect(world.consumeInteraction()).toEqual({ type: 'return-to-archive' })
  })
})
