import { describe, expect, it, vi } from 'vitest'
import type { Input } from '../src/engine/input'
import type { Renderer } from '../src/engine/renderer'
import { ExplorerController } from '../src/game/worlds/explorer-controller'
import { KINGDOM_EVIDENCE, KingdomWorld } from '../src/game/worlds/kingdom'
import {
  KINGDOM_BOUNDS,
  KINGDOM_NPC_COORDS,
  KINGDOM_SPAWN,
  KINGDOM_STATION_COORDS,
  projectKingdomPoint,
  projectKingdomRect,
  resolveKingdomZone,
} from '../src/game/worlds/kingdom-layout'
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

describe('KINGDOM missions, map projection, and persistence', () => {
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
    expect(world.getHudState().nearbyActivity?.label).toContain('0 / 3')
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

  it('projects KINGDOM coordinates accurately, resolves zones, and publishes live HUD map state', () => {
    expect(projectKingdomPoint(KINGDOM_BOUNDS.minX, KINGDOM_BOUNDS.minZ)).toEqual({ x: 0, z: 0 })
    expect(projectKingdomPoint(KINGDOM_BOUNDS.maxX, KINGDOM_BOUNDS.maxZ)).toEqual({ x: 1, z: 1 })
    expect(projectKingdomPoint(-100, 100)).toEqual({ x: 0, z: 1 })

    const spawnProjected = projectKingdomPoint(KINGDOM_SPAWN.x, KINGDOM_SPAWN.z)
    expect(spawnProjected.x).toBeCloseTo(0.5, 4)
    expect(spawnProjected.z).toBeCloseTo((26 - KINGDOM_BOUNDS.minZ) / (KINGDOM_BOUNDS.maxZ - KINGDOM_BOUNDS.minZ), 4)

    const palaceRect = projectKingdomRect(24.5, -1, 14.8, 14.2)
    expect(palaceRect.width).toBeGreaterThan(15)
    expect(palaceRect.height).toBeGreaterThan(15)

    expect(resolveKingdomZone(18, 13)).toContain('الفرعون')
    expect(resolveKingdomZone(-29, 21)).toContain('البيوت البسيطة')
    expect(resolveKingdomZone(0, -27)).toContain('بوابة العودة')

    const { world, controller } = createWorld()
    controller.player.position.set(KINGDOM_NPC_COORDS.pharaoh.x, 0, KINGDOM_NPC_COORDS.pharaoh.z)
    controller.setYaw(Math.PI * 0.5)
    const hud = world.getHudState()
    expect(hud.map).toBeDefined()
    expect(hud.map?.x).toBeCloseTo(projectKingdomPoint(18, 13).x, 4)
    expect(hud.map?.z).toBeCloseTo(projectKingdomPoint(18, 13).z, 4)
    expect(hud.map?.yaw).toBeCloseTo(Math.PI * 0.5, 4)
    expect(hud.map?.evidencePins?.[0]).toMatchObject({ id: KINGDOM_EVIDENCE.id, collected: false })
    expect(hud.map?.dynamicMarkers?.find(m => m.id === 'kingdom-pharaoh')?.active).toBe(true)
    expect(hud.map?.dynamicMarkers?.find(m => m.id === 'kingdom-vizier')?.active).toBe(false)

    const nextMission = createWorld({ initialMissions: ['pharaoh-governor'], initialState: { grainStoreVisited: true } })
    const nextHud = nextMission.world.getHudState()
    expect(nextHud.map?.dynamicMarkers?.find(m => m.id === 'kingdom-vizier')?.active).toBe(true)
    expect(nextHud.map?.dynamicMarkers?.find(m => m.id === 'kingdom-station-grain')?.active).toBe(true)
  })

  it('keeps spawn, NPC approach plazas, and interactive stations unobstructed by solid colliders', () => {
    const { world } = createWorld()
    const { colliders } = world.getCollisionContext()
    const walkableSpots = [
      { x: KINGDOM_SPAWN.x, z: KINGDOM_SPAWN.z },
      { x: KINGDOM_NPC_COORDS.pharaoh.x - 1.5, z: KINGDOM_NPC_COORDS.pharaoh.z },
      { x: KINGDOM_NPC_COORDS.vizier.x, z: KINGDOM_NPC_COORDS.vizier.z + 1.5 },
      { x: KINGDOM_NPC_COORDS.craftsman.x, z: KINGDOM_NPC_COORDS.craftsman.z - 1.5 },
      { x: KINGDOM_NPC_COORDS.worker.x + 1.5, z: KINGDOM_NPC_COORDS.worker.z },
      KINGDOM_STATION_COORDS.office,
      KINGDOM_STATION_COORDS.grainStore,
      KINGDOM_STATION_COORDS.brickStation,
      KINGDOM_STATION_COORDS.loomStation,
      { x: 0, z: -27 },
    ]
    for (const spot of walkableSpots) {
      const blocking = colliders.some(c => {
        if (c.active === false) return false
        const dx = spot.x - c.x
        const dz = spot.z - c.z
        const localX = dx * c.cos - dz * c.sin
        const localZ = dx * c.sin + dz * c.cos
        return Math.abs(localX) < c.hx && Math.abs(localZ) < c.hz
      })
      expect(blocking).toBe(false)
    }
  })

  it('round-trips sanitized missions, counters, state, and player pose', () => {
    const store = storage()
    saveKingdomProgress(store, { missions: ['vizier-grain', 'vizier-grain', 'invalid'] as never[], state: { grainBinsChecked: 4.8, bricksPressed: -2, textilePasses: 2.9, grainStoreVisited: true }, playerPose: { x: 2, y: 0, z: -4, yaw: 1.2 } })
    expect(loadKingdomProgress(store)).toEqual({ missions: ['vizier-grain'], state: { grainBinsChecked: 4, bricksPressed: 0, textilePasses: 2, grainStoreVisited: true }, playerPose: { x: 2, y: 0, z: -4, yaw: 1.2 } })
    store.setItem('missing-record.kingdom.progress.v1', '{bad json')
    expect(loadKingdomProgress(store)).toEqual({ missions: [] })
  })

  it('keeps return gateway locked until all missions and required Kingdom collectibles are gathered, then opens cleanly', () => {
    const { world, controller, pressed } = createWorld({
      initialMissions: [...KINGDOM_MISSION_IDS],
      initialState: { officeInspected: true, unfinishedRecordCollected: true, palettePieceCollected: false },
    })
    expect(world.isWorldComplete()).toBe(false)
    expect(world.getHudState()).toMatchObject({ progress: 4, total: 4, missionComplete: true, missionActive: false })
    expect(world.getHudState().map?.dynamicMarkers?.find(m => m.id === 'kingdom-return-gate')?.active).toBe(false)
    expect(action(world, controller, pressed, 0, -27)).toBeUndefined()
    expect(world.getHudState().nearbyGateway).toContain('مغلقة')
    expect(world.getCollisionContext().colliders.find(collider => collider.x === 0 && collider.z === -30)?.active).not.toBe(false)

    // Collect the physical Narmer Palette piece from the royal palace chest
    controller.player.position.set(16.5, 0, -1.0)
    expect(world.getHudState().nearbyEvidence?.id).toBe('kingdom-palette-piece')
    expect(world.collectEvidence('kingdom-palette-piece')).toBe(true)
    expect(world.isWorldComplete()).toBe(true)
    expect(world.getHudState().nearbyEvidence).toBeUndefined()
    expect(world.getHudState().map?.dynamicMarkers?.find(m => m.id === 'kingdom-return-gate')?.active).toBe(true)

    world.step(0.016)
    expect(world.getCollisionContext().colliders.find(collider => collider.x === 0 && collider.z === -30)?.active).toBe(false)
    expect(action(world, controller, pressed, 0, -27)).toEqual({ type: 'return-to-archive' })
    controller.player.position.set(0, 0, -29.8)
    expect(world.consumeInteraction()).toEqual({ type: 'return-to-archive' })
  })

  it('mounts Arabic plaques on key buildings only, animates Narmer pedestal pickup, emits non-blocking statusText, and adds detail colliders', async () => {
    const { world, controller, pressed } = createWorld({
      initialMissions: ['pharaoh-governor'],
      initialState: { officeInspected: true, unfinishedRecordCollected: true, grainStoreVisited: true },
    })

    const signNames: string[] = []
    world.scene.traverse(obj => {
      if (obj.name.startsWith('ArabicSign:')) signNames.push(obj.name)
    })
    expect(signNames).toHaveLength(5)
    expect(signNames).toEqual(
      expect.arrayContaining([
        'ArabicSign:القصر الملكي',
        'ArabicSign:مكتب الحاكم الإقليمي',
        'ArabicSign:مخزن الغلال',
        'ArabicSign:ورشة الطوب اللبن',
        'ArabicSign:دار النسيج',
      ]),
    )

    // Non-blocking progress response emits Arabic statusText & live counter
    const progressResult = action(world, controller, pressed, 5, -13)
    expect(progressResult).toMatchObject({ type: 'kingdom-dialogue', stage: 'progress' })
    expect((progressResult as { statusText?: string }).statusText).toBeTruthy()

    // Palace guardian plinth & courtyard pool colliders block contact while pedestal prompt sits clearly in front of the palace
    const colliders = world.getCollisionContext().colliders
    const blocksPoint = (px: number, pz: number) =>
      colliders.some(c => {
        if (c.active === false) return false
        const dx = px - c.x
        const dz = pz - c.z
        const localX = dx * c.cos - dz * c.sin
        const localZ = dx * c.sin + dz * c.cos
        return Math.abs(localX) < c.hx && Math.abs(localZ) < c.hz
      })
    expect(blocksPoint(16.5, -1.0)).toBe(true) // Narmer pedestal plinth
    expect(blocksPoint(24.5 - 8.3, -1 + 4.1)).toBe(true) // Royal Palace north guardian plinth
    expect(blocksPoint(-19.5, 21)).toBe(true) // Wealthy estate courtyard pool

    // Collecting Narmer Palette piece smoothly animates the 3D prop toward the player before hiding
    controller.player.position.set(14.5, 0, -1.0)
    const prop = world.scene.getObjectByName('Physical Narmer Palette fragment from existing model')!
    expect(prop).toBeDefined()
    expect(prop.visible).toBe(true)
    const startX = prop.position.x
    expect(world.collectEvidence('kingdom-palette-piece')).toBe(true)
    expect(prop.visible).toBe(true)
    let animationFinished = false
    const animationComplete = world.waitForPalettePieceCollectionAnimation().then(() => {
      animationFinished = true
    })
    await Promise.resolve()
    expect(animationFinished).toBe(false)
    for (let i = 0; i < 5; i += 1) world.step(0.05)
    expect(prop.position.x).toBeLessThan(startX)
    expect(prop.visible).toBe(true)
    await Promise.resolve()
    expect(animationFinished).toBe(false)
    for (let i = 0; i < 10; i += 1) world.step(0.05)
    await animationComplete
    expect(animationFinished).toBe(true)
    expect(prop.visible).toBe(false)
  })

  it('tracks active nextTarget across Kingdom missions directly to the Return Gate while offering optional non-surrender Pharaoh palette inspection', () => {
    const start = createWorld()
    expect(start.world.getHudState().map?.nextTarget).toMatchObject({ kind: 'npc', label: 'الفرعون' })

    const briefed = createWorld({ initialState: { pharaohBriefed: true } })
    expect(briefed.world.getHudState().map?.nextTarget).toMatchObject({ kind: 'station', label: 'مكتب الحاكم الإقليمي' })

    const vizierStage = createWorld({ initialMissions: ['pharaoh-governor'] })
    expect(vizierStage.world.getHudState().map?.nextTarget).toMatchObject({ kind: 'npc', label: 'الوزير' })

    const grainStage = createWorld({ initialMissions: ['pharaoh-governor'], initialState: { grainStoreVisited: true } })
    expect(grainStage.world.getHudState().map?.nextTarget).toMatchObject({ kind: 'station', label: 'مخزن الغلال' })

    const craftsmanStage = createWorld({ initialMissions: ['pharaoh-governor', 'vizier-grain'], initialState: { craftsmanBriefed: true } })
    expect(craftsmanStage.world.getHudState().map?.nextTarget).toMatchObject({ kind: 'station', label: 'ورشة الطوب اللبن' })

    const workerStage = createWorld({ initialMissions: ['pharaoh-governor', 'vizier-grain', 'craftsman-bricks'], initialState: { workerBriefed: true } })
    expect(workerStage.world.getHudState().map?.nextTarget).toMatchObject({ kind: 'station', label: 'دار النسيج' })

    const paletteStage = createWorld({
      initialMissions: [...KINGDOM_MISSION_IDS],
      initialState: { officeInspected: true, unfinishedRecordCollected: true, palettePieceCollected: false },
    })
    expect(paletteStage.world.getHudState().map?.nextTarget).toMatchObject({ kind: 'evidence', label: 'قطعة صلاية نعرمر' })

    // After collecting the Narmer Palette piece, Kingdom is immediately complete and points directly to the Return Gate without requiring Pharaoh handover
    const inspectionStage = createWorld({
      initialMissions: [...KINGDOM_MISSION_IDS],
      initialState: { officeInspected: true, unfinishedRecordCollected: true, palettePieceCollected: true },
    })
    expect(inspectionStage.world.isWorldComplete()).toBe(true)
    expect(inspectionStage.world.getHudState().map?.nextTarget).toMatchObject({ kind: 'gate', label: 'بوابة العودة للأرشيف' })
    expect(inspectionStage.world.getHudState().objective).toContain('احتفظ بقطعة صلاية نعرمر معك')

    // Optional Pharaoh interaction inspects/discusses the palette while keeping it in player possession
    inspectionStage.controller.player.position.set(18, 0, 13)
    expect(inspectionStage.world.getHudState().nearbyActivity?.label).toContain('تبقى بحوزتك')
    const res = action(inspectionStage.world, inspectionStage.controller, inspectionStage.pressed, 18, 13)
    expect(res).toMatchObject({ type: 'kingdom-dialogue', speaker: 'pharaoh', stage: 'complete', statusText: 'palette-inspection' })
    expect(inspectionStage.world.isEvidenceCollected('kingdom-palette-piece')).toBe(true)
    expect(inspectionStage.world.getActivityState().palettePieceCollected).toBe(true)
    expect(inspectionStage.world.getActivityState().pharaohPaletteInspected).toBe(true)
    expect('pharaohPaletteHandover' in inspectionStage.world.getActivityState()).toBe(false)
    expect(inspectionStage.world.getHudState().collected).toContain('kingdom-palette-piece')
    expect(inspectionStage.world.scene.getObjectByName('Physical Narmer Palette fragment from existing model')?.visible).toBe(false)
    expect(inspectionStage.world.getHudState().objective).toContain('مع احتفاظك الكامل بها')
    expect(inspectionStage.world.getHudState().map?.nextTarget).toMatchObject({ kind: 'gate', label: 'بوابة العودة للأرشيف' })

    // Subsequent discussion stays available and never transfers or removes the piece
    const repeat = action(inspectionStage.world, inspectionStage.controller, inspectionStage.pressed, 18, 13)
    expect(repeat).toMatchObject({ type: 'kingdom-dialogue', speaker: 'pharaoh', stage: 'complete', statusText: 'palette-inspection' })
    expect(inspectionStage.world.isEvidenceCollected('kingdom-palette-piece')).toBe(true)
  })

  it('removes royal-handover and surrender wording from Kingdom runtime code while preserving ECONOMY scribe handover', async () => {
    const fsModuleId: string = 'node:fs'
    const fs = (await import(/* @vite-ignore */ fsModuleId)) as {
      readFileSync(fileUrl: URL, encoding: 'utf8'): string
    }
    const mainSource = fs.readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
    const kingdomSource = fs.readFileSync(new URL('../src/game/worlds/kingdom.ts', import.meta.url), 'utf8')
    const kingdomTypesSource = fs.readFileSync(new URL('../src/game/worlds/kingdom-types.ts', import.meta.url), 'utf8')
    const worldManagerSource = fs.readFileSync(new URL('../src/game/worlds/world-manager.ts', import.meta.url), 'utf8')

    for (const source of [mainSource, kingdomSource, kingdomTypesSource]) {
      expect(source).not.toContain('royal-handover')
      expect(source).not.toContain('pharaohPaletteHandover')
      expect(source).not.toContain('تسليم ملكي موثق')
      expect(source).not.toContain('سلّم الصلاية للفرعون')
    }
    expect(mainSource).toContain("interaction.statusText === 'palette-inspection'")
    expect(mainSource).toContain("interaction.activityId === 'scribe-confirm'")
    expect(mainSource).toContain('اعتماد وتسليم سجل الزراعة المفقود')
    expect(mainSource).toContain('await worlds.waitForKingdomPaletteCollectionAnimation()')
    expect(worldManagerSource).toContain('return this.kingdom?.waitForPalettePieceCollectionAnimation() ?? Promise.resolve()')
    const paletteAnimationWait = mainSource.indexOf('await worlds.waitForKingdomPaletteCollectionAnimation()')
    const discoveryPanelOpen = mainSource.indexOf('ui.showDiscovery(record')
    expect(paletteAnimationWait).toBeGreaterThanOrEqual(0)
    expect(discoveryPanelOpen).toBeGreaterThan(paletteAnimationWait)
  })
})
