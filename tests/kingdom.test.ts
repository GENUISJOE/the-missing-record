import { describe, expect, it, vi } from 'vitest'
import type { Input } from '../src/engine/input'
import type { Renderer } from '../src/engine/renderer'
import { ExplorerController } from '../src/game/worlds/explorer-controller'
import { KINGDOM_EVIDENCE, KingdomWorld } from '../src/game/worlds/kingdom'
import { loadKingdomProgress, saveKingdomProgress } from '../src/game/worlds/kingdom-progress'
import { KINGDOM_MISSION_IDS } from '../src/game/worlds/kingdom-types'

function storage() {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) }
}

function createWorld(options: ConstructorParameters<typeof KingdomWorld>[3] = {}) {
  const pressed = new Set<string>()
  const input = { move: { x: 0, y: 0 }, look: { x: 0, y: 0 }, held: () => false, consume: (action: string) => pressed.delete(action), takeLook: () => ({ x: 0, y: 0 }), unlockPointer: vi.fn() } as unknown as Input
  const renderer = { shadowMapSize: 64, render: vi.fn(), invalidateShadows: vi.fn() } as unknown as Renderer
  const controller = new ExplorerController(renderer, input)
  const world = new KingdomWorld(renderer, controller, input, options)
  return { world, controller, pressed }
}

function interact(controller: ExplorerController, pressed: Set<string>, x: number, z: number) {
  controller.player.position.set(x, 0, z)
  pressed.add('interact')
  return controller
}

function action(world: KingdomWorld, controller: ExplorerController, pressed: Set<string>, x: number, z: number) {
  interact(controller, pressed, x, z)
  return world.consumeInteraction()
}

describe('KINGDOM missions and persistence', () => {
  it('enforces Pharaoh evidence order, collects one record, and prevents duplicates', () => {
    const { world, controller, pressed } = createWorld()
    expect(action(world, controller, pressed, -18, -12)).toBeUndefined()
    expect(action(world, controller, pressed, 18, 13)).toMatchObject({ type: 'kingdom-dialogue', stage: 'briefing' })
    expect(action(world, controller, pressed, -18, -12)).toMatchObject({ type: 'kingdom-dialogue', stage: 'progress' })
    expect(action(world, controller, pressed, -18, -12)).toMatchObject({ type: 'evidence', evidenceId: KINGDOM_EVIDENCE.id })
    expect(world.collectEvidence(KINGDOM_EVIDENCE.id)).toBe(true)
    expect(world.collectEvidence(KINGDOM_EVIDENCE.id)).toBe(false)
    expect(action(world, controller, pressed, 18, 13)).toMatchObject({ type: 'kingdom-dialogue', stage: 'complete' })
    expect(world.getHudState()).toMatchObject({ progress: 1, total: 4, collected: [KINGDOM_EVIDENCE.id] })
  })

  it('requires all three grain checks, brick presses, and textile passes before reporting', () => {
    const { world, controller, pressed } = createWorld({ initialMissions: ['pharaoh-governor'] })
    expect(action(world, controller, pressed, 5, -3)).toMatchObject({ missionId: 'vizier-grain', stage: 'briefing' })
    expect(action(world, controller, pressed, 5, -13)).toMatchObject({ stage: 'progress' })
    for (let i = 0; i < 2; i += 1) expect(action(world, controller, pressed, 5, -13)).toMatchObject({ stage: 'progress' })
    expect(world.getActivityState().grainBinsChecked).toBe(2)
    expect(action(world, controller, pressed, 5, -3)).toBeUndefined()
    expect(action(world, controller, pressed, 5, -13)).toMatchObject({ stage: 'progress' })
    expect(action(world, controller, pressed, 5, -13)).toMatchObject({ stage: 'progress' })
    expect(world.getActivityState()).toMatchObject({ grainBinsChecked: 3, grainRecordsCorrected: true })
    expect(action(world, controller, pressed, 5, -3)).toMatchObject({ missionId: 'vizier-grain', stage: 'complete' })

    const craftsman = createWorld({ initialMissions: ['pharaoh-governor', 'vizier-grain'] })
    expect(action(craftsman.world, craftsman.controller, craftsman.pressed, -13, 8)).toMatchObject({ missionId: 'craftsman-bricks', stage: 'briefing' })
    expect(action(craftsman.world, craftsman.controller, craftsman.pressed, -13, 2)).toMatchObject({ stage: 'progress' })
    for (let i = 0; i < 3; i += 1) expect(action(craftsman.world, craftsman.controller, craftsman.pressed, -13, 2)).toMatchObject({ stage: 'progress' })
    expect(action(craftsman.world, craftsman.controller, craftsman.pressed, -13, 2)).toMatchObject({ stage: 'progress' })
    expect(craftsman.world.getActivityState()).toMatchObject({ bricksPressed: 3, buildingRepaired: true })
    expect(action(craftsman.world, craftsman.controller, craftsman.pressed, -13, 8)).toMatchObject({ missionId: 'craftsman-bricks', stage: 'complete' })

    const worker = createWorld({ initialMissions: ['pharaoh-governor', 'vizier-grain', 'craftsman-bricks'] })
    expect(action(worker.world, worker.controller, worker.pressed, -22, -5)).toMatchObject({ missionId: 'worker-textiles', stage: 'briefing' })
    expect(action(worker.world, worker.controller, worker.pressed, -22, -13)).toMatchObject({ stage: 'progress' })
    for (let i = 0; i < 3; i += 1) expect(action(worker.world, worker.controller, worker.pressed, -22, -13)).toMatchObject({ stage: 'progress' })
    expect(action(worker.world, worker.controller, worker.pressed, -22, -13)).toMatchObject({ stage: 'progress' })
    expect(worker.world.getActivityState()).toMatchObject({ textilePasses: 3, clothCompleted: true })
    expect(action(worker.world, worker.controller, worker.pressed, -22, -5)).toMatchObject({ missionId: 'worker-textiles', stage: 'complete' })
  })

  it('round-trips sanitized missions, counters, state, and player pose', () => {
    const store = storage()
    saveKingdomProgress(store, { missions: ['vizier-grain', 'vizier-grain', 'invalid'] as never[], state: { grainBinsChecked: 4.8, bricksPressed: -2, textilePasses: 2.9, grainStoreVisited: true }, playerPose: { x: 2, y: 0, z: -4, yaw: 1.2 } })
    expect(loadKingdomProgress(store)).toEqual({ missions: ['vizier-grain'], state: { grainBinsChecked: 4, bricksPressed: 0, textilePasses: 2, grainStoreVisited: true }, playerPose: { x: 2, y: 0, z: -4, yaw: 1.2 } })
    store.setItem('missing-record.kingdom.progress.v1', '{bad json')
    expect(loadKingdomProgress(store)).toEqual({ missions: [] })
  })

  it('reports completed HUD progress, opens return gateway, and emits the return request', () => {
    const { world, controller, pressed } = createWorld({ initialMissions: [...KINGDOM_MISSION_IDS] })
    expect(world.getHudState()).toMatchObject({ progress: 4, total: 4, missionComplete: true, missionActive: false })
    expect(world.getCollisionContext().colliders.find(collider => collider.x === 0 && collider.z === -30)?.active).not.toBe(false)
    world.step(0.016)
    expect(world.getCollisionContext().colliders.find(collider => collider.x === 0 && collider.z === -30)?.active).toBe(false)
    expect(action(world, controller, pressed, 0, -27)).toEqual({ type: 'return-to-archive' })
    expect(action(world, controller, pressed, 0, -27)).toEqual({ type: 'return-to-archive' })
  })
})
