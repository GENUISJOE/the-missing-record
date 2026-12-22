import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Input } from '../src/engine/input'
import type { Renderer } from '../src/engine/renderer'
import type { ArchiveScene } from '../src/game/archive'
import { EVIDENCE } from '../src/game/archive'
import { ARCHIVE_RETURN_SPAWN } from '../src/game/archive/types'
import { ExplorerController } from '../src/game/worlds/explorer-controller'
import { LAND_EVIDENCE, LAND_EVIDENCE_ID, LandWorld } from '../src/game/worlds/land'
import { ECONOMY_EVIDENCE, type EconomyActivityState } from '../src/game/worlds/economy'
import { ECONOMY_ACTIVITY_IDS, type EconomyActivityId } from '../src/game/worlds/economy-types'
import { KINGDOM_EVIDENCE, KINGDOM_PALETTE_EVIDENCE } from '../src/game/worlds/kingdom'
import { KINGDOM_MISSION_IDS, type KingdomMissionId, type KingdomProgressState } from '../src/game/worlds/kingdom-types'
import {
  EMPTY_ARCHIVE_SEQUENCE,
  FINAL_OBJECTS,
  appendFinalObjectDeposit,
  getAccessibleArchiveGates,
  loadArchiveSequence,
  markFinaleCompleted,
  markFinaleStarted,
  saveArchiveSequence,
  unlockWorldForReplay,
} from '../src/game/worlds/archive-sequence'
import { WorldManager, type DiscoveryCategory } from '../src/game/worlds/world-manager'

function createFixture(options: {
  detachThrows?: boolean
  attachThrows?: boolean
  transitionCallback?: (phase: string, world: string) => void
  initialLandCollected?: string[]
  onLandProgress?: (collected: string[]) => void
  initialEconomyCollected?: string[]
  initialEconomyActivities?: EconomyActivityId[]
  initialEconomyState?: Partial<EconomyActivityState>
  initialKingdomMissions?: KingdomMissionId[]
  initialKingdomState?: Partial<KingdomProgressState>
  canReplayWorld?: (world: 'economy' | 'kingdom' | 'land') => boolean
  onCategoryDiscoveriesCleared?: (category: DiscoveryCategory) => void
} = {}) {
  vi.useFakeTimers()
  vi.stubGlobal('window', { setTimeout: globalThis.setTimeout })
  const pressed = new Set<string>()
  const input = {
    move: { x: 0, y: 0 },
    look: { x: 0, y: 0 },
    held: () => false,
    consume: (action: string) => pressed.delete(action),
    takeLook: () => ({ x: 0, y: 0 }),
    unlockPointer: vi.fn(),
  } as unknown as Input
  const renderer = {
    shadowMapSize: 128,
    render: vi.fn(),
    invalidateShadows: vi.fn(),
  } as unknown as Renderer
  const controller = new ExplorerController(renderer, input)
  const archiveScene = new THREE.Scene()
  const collectedArchive = new Set<string>()
  let economyUnlocked = false
  let kingdomUnlocked = false
  let landUnlocked = false
  const archiveStep = vi.fn()
  const archiveAnimationUpdate = vi.fn()
  let inputLocked = false
  const archive = {
    scene: archiveScene,
    getController: () => controller,
    get progressComplete() { return collectedArchive.size === EVIDENCE.length },
    get landGatewayIsOpen() { return landUnlocked || collectedArchive.size === EVIDENCE.length },
    get collectedIds() { return [...collectedArchive] },
    get economyGatewayIsOpen() { return economyUnlocked },
    get kingdomGatewayIsOpen() { return kingdomUnlocked },
    step: archiveStep,
    updateExplorerAnimation: archiveAnimationUpdate,
    render: vi.fn(),
    getHudState: () => ({ world: 'archive', identity: 'Archive', progress: collectedArchive.size, total: EVIDENCE.length, collected: [...collectedArchive], archiveControls: true }),
    consumeWorldInteraction: () => undefined,
    getEvidence: () => undefined,
    isEvidenceCollected: (id: string) => collectedArchive.has(id),
    collectEvidence: (id: string) => {
      if (!EVIDENCE.some(record => record.id === id) || collectedArchive.has(id)) return false
      collectedArchive.add(id)
      if (collectedArchive.size === EVIDENCE.length) landUnlocked = true
      return true
    },
    clearDiscoveries: () => { collectedArchive.clear() },
    resetProgress: () => { collectedArchive.clear(); landUnlocked = false },
    setLandGatewayUnlocked: (unlocked: boolean) => { landUnlocked = unlocked },
    setEconomyGatewayUnlocked: (unlocked: boolean) => { economyUnlocked = unlocked },
    setKingdomGatewayUnlocked: (unlocked: boolean) => { kingdomUnlocked = unlocked },
    setInputLocked: (locked: boolean) => { inputLocked = locked },
    refreshQualitySettings: vi.fn(),
    openLandGateway: vi.fn(),
    resetLandGateway: vi.fn(),
    attachPlayer: () => {
      if (options.attachThrows) throw new Error('injected Archive attachment failure')
      controller.attachTo(archiveScene)
    },
    detachPlayer: () => {
      if (options.detachThrows) throw new Error('injected LAND detachment failure')
      controller.detach()
    },
    getSpawn: () => ({ position: new THREE.Vector3(0, 0, 11.2), yaw: Math.PI }),
  } as unknown as ArchiveScene
  controller.attachTo(archiveScene)
  const phases: Array<[string, string]> = []
  const manager = new WorldManager(renderer, input, archive, (phase, world) => {
    phases.push([phase, world])
    options.transitionCallback?.(phase, world)
  }, {
    initialLandCollected: options.initialLandCollected,
    onLandProgress: options.onLandProgress,
    initialEconomyCollected: options.initialEconomyCollected,
    initialEconomyActivities: options.initialEconomyActivities,
    initialEconomyState: options.initialEconomyState,
    initialKingdomMissions: options.initialKingdomMissions,
    initialKingdomState: options.initialKingdomState,
    canReplayWorld: options.canReplayWorld,
    onCategoryDiscoveriesCleared: options.onCategoryDiscoveriesCleared,
  })
  return { manager, controller, renderer, archive, archiveStep, archiveAnimationUpdate, input, pressed, phases, get inputLocked() { return inputLocked } }
}

async function enterLand(fixture: ReturnType<typeof createFixture>): Promise<void> {
  for (const record of EVIDENCE) fixture.manager.collectEvidence(record.id)
  const request = fixture.manager.request({ type: 'enter-world', worldId: 'land' })
  await vi.advanceTimersByTimeAsync(1050)
  await request
}

async function enterEconomy(fixture: ReturnType<typeof createFixture>): Promise<void> {
  ;(fixture.archive as unknown as { setEconomyGatewayUnlocked: (unlocked: boolean) => void }).setEconomyGatewayUnlocked(true)
  const request = fixture.manager.request({ type: 'enter-world', worldId: 'economy' })
  await vi.advanceTimersByTimeAsync(1050)
  await request
}

async function enterKingdom(fixture: ReturnType<typeof createFixture>): Promise<void> {
  ;(fixture.archive as unknown as { setKingdomGatewayUnlocked: (unlocked: boolean) => void }).setKingdomGatewayUnlocked(true)
  const request = fixture.manager.request({ type: 'enter-world', worldId: 'kingdom' })
  await vi.advanceTimersByTimeAsync(1050)
  await request
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('WorldManager transition lifecycle', () => {
  it('rejects LAND entry until all three Archive clues are collected', async () => {
    const fixture = createFixture()
    for (const record of EVIDENCE.slice(0, 2)) fixture.manager.collectEvidence(record.id)

    await fixture.manager.request({ type: 'enter-world', worldId: 'land' })

    expect(fixture.manager.activeWorldId).toBe('archive')
    expect(fixture.manager.isTransitioning).toBe(false)
    expect(fixture.archive.openLandGateway).not.toHaveBeenCalled()
    expect(fixture.phases).toEqual([])
  })

  it('allows LAND entry after all three Archive clues are collected', async () => {
    const fixture = createFixture()
    for (const record of EVIDENCE) fixture.manager.collectEvidence(record.id)
    const request = fixture.manager.request({ type: 'enter-world', worldId: 'land' })
    await vi.advanceTimersByTimeAsync(1050)
    await request

    expect(fixture.manager.activeWorldId).toBe('land')
    expect(fixture.archive.openLandGateway).toHaveBeenCalledTimes(1)
    expect(fixture.renderer.invalidateShadows).toHaveBeenCalled()
  })

  it('enters KINGDOM only when its Archive gateway is unlocked and returns through the shared lifecycle', async () => {
    const fixture = createFixture()
    const lockedRequest = fixture.manager.request({ type: 'enter-world', worldId: 'kingdom' })
    await lockedRequest
    expect(fixture.manager.activeWorldId).toBe('archive')
    expect(fixture.phases).toEqual([])

    await enterKingdom(fixture)
    expect(fixture.manager.activeWorldId).toBe('kingdom')
    expect(fixture.controller.player.parent).not.toBe(fixture.archive.scene)
    expect(fixture.manager.getHudState()).toMatchObject({ world: 'kingdom', progress: 0, total: 4 })

    const returnRequest = fixture.manager.request({ type: 'return-to-archive' })
    await returnRequest
    expect(fixture.manager.activeWorldId).toBe('archive')
    expect(fixture.controller.player.parent).toBe(fixture.archive.scene)
    expect(fixture.controller.player.position.x).toBe(ARCHIVE_RETURN_SPAWN.x)
    expect(fixture.controller.player.position.y).toBe(ARCHIVE_RETURN_SPAWN.y)
    expect(fixture.controller.player.position.z).toBe(ARCHIVE_RETURN_SPAWN.z)
    expect(fixture.controller.playerYaw).toBe(ARCHIVE_RETURN_SPAWN.yaw)
    const dir = new THREE.Vector3()
    fixture.controller.camera.getWorldDirection(dir)
    expect(dir.z).toBeGreaterThan(0.9)
    expect(fixture.inputLocked).toBe(false)
  })

  it('provides the LAND evidence fields required by discovery and archive views without changing its identity', () => {
    expect(LAND_EVIDENCE.id).toBe(LAND_EVIDENCE_ID)
    expect(LAND_EVIDENCE.discovery).toMatchObject({ explanation: expect.any(String), terms: expect.any(Array), significance: expect.any(String), reference: expect.any(String), fictionalNote: expect.any(String) })
    expect(LAND_EVIDENCE.archive).toMatchObject({ intro: expect.any(String), sections: expect.any(Array), terms: expect.any(Array), significance: expect.any(String), reference: expect.any(String), textbookFacts: expect.any(String), fictionalElements: expect.any(String) })
    expect(LAND_EVIDENCE.fictionalNote).toContain('ليست أثرًا تاريخيًا حقيقيًا')
  })

  it('updates the shared Archive character animation exactly once while LAND owns movement', async () => {
    const fixture = createFixture()
    await enterLand(fixture)
    fixture.archiveStep.mockClear()
    fixture.archiveAnimationUpdate.mockClear()

    fixture.manager.step(1 / 60)

    expect(fixture.archiveStep).not.toHaveBeenCalled()
    expect(fixture.archiveAnimationUpdate).toHaveBeenCalledTimes(1)
    expect(fixture.archiveAnimationUpdate).toHaveBeenCalledWith(1 / 60)
  })

  it('starts in Archive and completes Archive-to-Land sequencing', async () => {
    const fixture = createFixture()
    expect(fixture.manager.activeWorldId).toBe('archive')
    expect(fixture.controller.player.parent).toBe(fixture.archive.scene)

    await enterLand(fixture)

    expect(fixture.manager.activeWorldId).toBe('land')
    expect(fixture.controller.player.parent).not.toBe(fixture.archive.scene)
    expect(fixture.phases.map(([phase]) => phase)).toEqual(['opening', 'fade-out', 'loading', 'fade-in', 'complete'])
    expect(fixture.input.unlockPointer).toHaveBeenCalled()
    expect(fixture.inputLocked).toBe(false)
  })

  it('preserves LAND evidence through Archive return and re-entry', async () => {
    const saved: string[][] = []
    const fixture = createFixture({ onLandProgress: collected => saved.push(collected) })
    await enterLand(fixture)
    const land = (fixture.manager as unknown as { land: LandWorld }).land
    fixture.controller.player.position.set(18, 0.2, -310.5)
    expect(fixture.manager.getHudState().nearbyEvidence?.id).toBe(LAND_EVIDENCE_ID)
    expect(fixture.manager.collectEvidence(LAND_EVIDENCE_ID)).toBe(true)
    expect((fixture.archive as unknown as { economyGatewayIsOpen: boolean }).economyGatewayIsOpen).toBe(true)
    expect(saved).toEqual([[LAND_EVIDENCE_ID]])

    fixture.controller.player.position.set(0, 0, 18.5)
    land.setInputLocked(false)
    fixture.pressed.add('interact')
    const returnInteraction = land.consumeInteraction()
    const returnRequest = fixture.manager.request(returnInteraction!)
    for (let i = 0; i < 40; i += 1) land.step(0.05)
    await returnRequest
    expect(fixture.manager.activeWorldId).toBe('archive')

    await enterLand(fixture)
    expect(fixture.manager.getHudState()).toMatchObject({ progress: 1, total: 1, collected: [LAND_EVIDENCE_ID] })
    expect(fixture.manager.getHudState().nearbyEvidence).toBeUndefined()
  })

  it('unions Archive, saved LAND, and ECONOMY evidence without duplicates before lazy worlds load', () => {
    const fixture = createFixture({ initialLandCollected: [LAND_EVIDENCE_ID, LAND_EVIDENCE_ID], initialEconomyCollected: ['economy-broken-seal', 'economy-broken-seal'] })
    fixture.manager.collectEvidence(EVIDENCE[0].id)
    expect(fixture.manager.getCollectedEvidenceIds()).toEqual([EVIDENCE[0].id, 'economy-broken-seal', LAND_EVIDENCE_ID])
    expect(fixture.manager.isEvidenceCollected('economy-broken-seal')).toBe(true)
    expect(fixture.manager.getEvidence('economy-broken-seal')?.id).toBe('economy-broken-seal')
  })

  it('resets Archive, LAND, and ECONOMY evidence and cached Economy state on explicit restart', async () => {
    const fixture = createFixture({ initialLandCollected: [LAND_EVIDENCE_ID], initialEconomyCollected: ['economy-broken-seal'], initialEconomyActivities: ['scribe-briefing'], initialEconomyState: { fishingStarted: true, fishCaught: 3 } })
    for (const record of EVIDENCE) fixture.manager.collectEvidence(record.id)
    await enterEconomy(fixture)
    expect(fixture.manager.getHudState().collected).toContain('economy-broken-seal')
    expect(fixture.manager.getCollectedEvidenceIds()).toContain(LAND_EVIDENCE_ID)

    expect(fixture.manager.resetProgress()).toBe(true)
    expect(fixture.manager.activeWorldId).toBe('archive')
    expect(fixture.controller.player.parent).toBe(fixture.archive.scene)
    expect(fixture.manager.getCollectedEvidenceIds()).toEqual([])
    expect(fixture.manager.isEvidenceCollected('economy-broken-seal')).toBe(false)

    await enterEconomy(fixture)
    expect(fixture.manager.getHudState()).toMatchObject({ progress: 0, collected: [] })
    const economy = (fixture.manager as unknown as { economy: { isActivityComplete(id: EconomyActivityId): boolean; getActivityState(): EconomyActivityState } }).economy
    expect(economy.isActivityComplete('scribe-briefing')).toBe(false)
    expect(economy.getActivityState()).toMatchObject({ fishCaught: 0, fishingStarted: false })
  })

  it('clears Kingdom progress and re-seals its Archive gateway on explicit restart', async () => {
    const fixture = createFixture({ initialKingdomMissions: ['pharaoh-governor'], initialKingdomState: { pharaohBriefed: true } })
    await enterKingdom(fixture)
    expect(fixture.manager.getHudState()).toMatchObject({ progress: 1, total: 4 })
    expect(fixture.manager.resetProgress()).toBe(true)
    expect(fixture.manager.activeWorldId).toBe('archive')
    expect((fixture.archive as unknown as { kingdomGatewayIsOpen: boolean }).kingdomGatewayIsOpen).toBe(false)
    await enterKingdom(fixture)
    expect(fixture.manager.getHudState()).toMatchObject({ progress: 0, total: 4 })
  })

  it('clears the full Kingdom world on notebook reset and opens only its gateway', async () => {
    const fixture = createFixture({
      initialEconomyCollected: ['economy-broken-seal'],
      initialKingdomMissions: ['pharaoh-governor'],
      initialKingdomState: { officeInspected: true, unfinishedRecordCollected: true, grainBinsChecked: 2 },
    })
    expect(fixture.manager.clearCategoryDiscoveries('kingdom')).toBe(true)
    expect((fixture.archive as unknown as { kingdomGatewayIsOpen: boolean }).kingdomGatewayIsOpen).toBe(true)
    expect((fixture.archive as unknown as { economyGatewayIsOpen: boolean }).economyGatewayIsOpen).toBe(false)
    expect(fixture.manager.isEvidenceCollected('kingdom-unfinished-record')).toBe(false)
    expect(fixture.manager.isEvidenceCollected('economy-broken-seal')).toBe(true)

    await enterKingdom(fixture)
    expect(fixture.manager.getHudState()).toMatchObject({ progress: 0, total: 4, collected: [] })
  })

  it('invalidates cached LAND progress and returns to Archive when explicitly restarted in LAND', async () => {
    const fixture = createFixture({ initialLandCollected: [LAND_EVIDENCE_ID] })
    await enterLand(fixture)
    expect(fixture.manager.getHudState().collected).toContain(LAND_EVIDENCE_ID)
    expect(fixture.manager.resetProgress()).toBe(true)
    expect(fixture.manager.activeWorldId).toBe('archive')
    expect(fixture.manager.getCollectedEvidenceIds()).toEqual([])

    for (const record of EVIDENCE) fixture.manager.collectEvidence(record.id)
    await enterLand(fixture)
    expect(fixture.manager.getHudState()).toMatchObject({ progress: 0, collected: [] })
  })

  it('keeps the player in LAND until the return-opening interval completes', async () => {
    const fixture = createFixture()
    await enterLand(fixture)
    const land = (fixture.manager as unknown as { land: LandWorld }).land
    fixture.controller.player.position.set(0, 0, 18.5)
    land.setInputLocked(false)
    fixture.pressed.add('interact')
    const interaction = land.consumeInteraction()
    expect(interaction?.type).toBe('return-to-archive')
    const gateway = land.getCollisionContext().colliders.find(collider => collider.x === 0 && collider.z === 21)!

    const request = fixture.manager.request(interaction!)
    land.step(0.05)
    expect(fixture.manager.activeWorldId).toBe('land')
    expect(fixture.controller.player.parent).toBe(land.scene)
    expect(gateway.active).toBe(true)
    expect(fixture.manager.isTransitioning).toBe(true)

    for (let i = 0; i < 40; i += 1) land.step(0.05)
    expect(gateway.active).toBe(false)
    await request
    expect(fixture.manager.activeWorldId).toBe('archive')
    expect(fixture.controller.player.parent).toBe(fixture.archive.scene)
    expect(fixture.manager.isTransitioning).toBe(false)
  })

  it('ignores duplicate requests while a transition is active', async () => {
    const fixture = createFixture()
    for (const record of EVIDENCE) fixture.manager.collectEvidence(record.id)
    const first = fixture.manager.request({ type: 'enter-world', worldId: 'land' })
    const second = fixture.manager.request({ type: 'enter-world', worldId: 'land' })
    await vi.advanceTimersByTimeAsync(1050)
    await Promise.all([first, second])
    expect(fixture.archive.openLandGateway).toHaveBeenCalledTimes(1)
    expect(fixture.manager.activeWorldId).toBe('land')
  })

  it('recovers to LAND when detachment fails during return', async () => {
    const fixture = createFixture()
    await enterLand(fixture)
    const land = (fixture.manager as unknown as { land: LandWorld }).land
    const detachSpy = vi.spyOn(land, 'detachPlayer').mockImplementation(() => { throw new Error('injected LAND detachment failure') })
    fixture.controller.player.position.set(0, 0, 18.5)
    land.setInputLocked(false)
    fixture.pressed.add('interact')
    const interaction = land.consumeInteraction()
    expect(interaction?.type).toBe('return-to-archive')
    const request = fixture.manager.request(interaction!)
    for (let i = 0; i < 40; i += 1) land.step(0.05)
    await request
    expect(detachSpy).toHaveBeenCalled()
    expect(fixture.manager.activeWorldId).toBe('land')
    expect(fixture.controller.player.parent).toBe(land.scene)
    expect(fixture.inputLocked).toBe(false)
    expect(fixture.manager.isTransitioning).toBe(false)
  })

  it('keeps parent and active-world state consistent when Archive attachment fails', async () => {
    const fixture = createFixture({ attachThrows: true })
    await enterLand(fixture)
    const land = (fixture.manager as unknown as { land: LandWorld }).land
    fixture.controller.player.position.set(0, 0, 18.5)
    land.setInputLocked(false)
    fixture.pressed.add('interact')
    const interaction = land.consumeInteraction()
    expect(interaction?.type).toBe('return-to-archive')
    const request = fixture.manager.request(interaction!)
    for (let i = 0; i < 40; i += 1) land.step(0.05)
    await request
    expect(fixture.manager.activeWorldId).toBe('land')
    expect(fixture.controller.player.parent).toBe(land.scene)
    expect(fixture.controller.player.parent).not.toBe(fixture.archive.scene)
  })

  it('reports callback failures without leaving the manager locked or mismatched', async () => {
    const fixture = createFixture({ transitionCallback: () => { throw new Error('injected callback failure') } })
    await enterLand(fixture)
    expect(fixture.manager.activeWorldId).toBe('land')
    expect(fixture.controller.player.parent).not.toBe(fixture.archive.scene)
    expect(fixture.inputLocked).toBe(false)
    expect(fixture.manager.isTransitioning).toBe(false)
  })

  it('retains a valid attached world when pose restoration fails repeatedly', async () => {
    const fixture = createFixture()
    await enterLand(fixture)
    const land = (fixture.manager as unknown as { land: LandWorld }).land
    const poseSpy = vi.spyOn(fixture.controller, 'setPose').mockImplementation(() => {
      throw new Error('injected pose failure')
    })
    fixture.controller.player.position.set(0, 0, 18.5)
    land.setInputLocked(false)
    fixture.pressed.add('interact')
    const interaction = land.consumeInteraction()
    expect(interaction?.type).toBe('return-to-archive')
    const request = fixture.manager.request(interaction!)
    for (let i = 0; i < 40; i += 1) land.step(0.05)
    await request
    expect(poseSpy).toHaveBeenCalled()
    expect(fixture.manager.activeWorldId).toBe('land')
    expect(fixture.controller.player.parent).toBe(land.scene)
    expect(fixture.controller.player.parent).not.toBeNull()
    expect(fixture.inputLocked).toBe(false)
    expect(fixture.manager.isTransitioning).toBe(false)
  })

  it('supports immediate early return from LAND and ECONOMY while saving and resuming player poses', async () => {
    const fixture = createFixture()
    await enterLand(fixture)
    fixture.controller.player.position.set(12, 0.2, -40)
    fixture.controller.setYaw(0.95)

    const landReturn = fixture.manager.request({ type: 'return-to-archive', immediate: true })
    await vi.advanceTimersByTimeAsync(100)
    await landReturn
    expect(fixture.manager.activeWorldId).toBe('archive')
    expect(fixture.controller.player.position.x).toBe(ARCHIVE_RETURN_SPAWN.x)
    expect(fixture.controller.player.position.z).toBe(ARCHIVE_RETURN_SPAWN.z)
    expect(fixture.controller.playerYaw).toBe(ARCHIVE_RETURN_SPAWN.yaw)
    expect(fixture.inputLocked).toBe(false)

    await enterLand(fixture)
    expect(fixture.controller.player.position.x).toBeCloseTo(12, 2)
    expect(fixture.controller.player.position.z).toBeCloseTo(-40, 2)
    expect(fixture.controller.playerYaw).toBeCloseTo(0.95, 2)

    const secondReturn = fixture.manager.request({ type: 'return-to-archive', immediate: true })
    await vi.advanceTimersByTimeAsync(100)
    await secondReturn
    expect(fixture.controller.player.position.x).toBe(ARCHIVE_RETURN_SPAWN.x)
    expect(fixture.controller.player.position.z).toBe(ARCHIVE_RETURN_SPAWN.z)
    expect(fixture.controller.playerYaw).toBe(ARCHIVE_RETURN_SPAWN.yaw)

    await enterEconomy(fixture)
    fixture.controller.player.position.set(-14, 0, 5)
    fixture.controller.setYaw(2.1)
    const ecoReturn = fixture.manager.request({ type: 'return-to-archive', immediate: true })
    await vi.advanceTimersByTimeAsync(100)
    await ecoReturn
    expect(fixture.manager.activeWorldId).toBe('archive')
    expect(fixture.controller.player.position.x).toBe(ARCHIVE_RETURN_SPAWN.x)
    expect(fixture.controller.player.position.z).toBe(ARCHIVE_RETURN_SPAWN.z)
    expect(fixture.controller.playerYaw).toBe(ARCHIVE_RETURN_SPAWN.yaw)
    expect(fixture.inputLocked).toBe(false)

    await enterEconomy(fixture)
    expect(fixture.controller.player.position.x).toBeCloseTo(-14, 2)
    expect(fixture.controller.player.position.z).toBeCloseTo(5, 2)
    expect(fixture.controller.playerYaw).toBeCloseTo(2.1, 2)
  })

  for (const world of ['land', 'economy', 'kingdom'] as const) {
    for (const failure of ['active-world-detach', 'archive-attach'] as const) {
      it(`keeps ${world.toUpperCase()} playable and preserves progress when full reset fails during ${failure}`, async () => {
        const fixture = createFixture({
          initialLandCollected: [LAND_EVIDENCE_ID],
          initialEconomyCollected: [ECONOMY_EVIDENCE[0].id],
          initialEconomyActivities: [ECONOMY_ACTIVITY_IDS[0]],
          initialKingdomMissions: [KINGDOM_MISSION_IDS[0]],
          initialKingdomState: { unfinishedRecordCollected: true },
        })
        for (const record of EVIDENCE) fixture.manager.collectEvidence(record.id)
        if (world === 'land') await enterLand(fixture)
        else if (world === 'economy') await enterEconomy(fixture)
        else await enterKingdom(fixture)

        const worlds = fixture.manager as unknown as Record<
          'land' | 'economy' | 'kingdom',
          { scene: THREE.Scene; detachPlayer(): void }
        >
        const activeWorld = worlds[world]
        const previousEvidence = fixture.manager.getCollectedEvidenceIds()
        expect(previousEvidence.length).toBeGreaterThan(0)
        const detachSpy = vi.spyOn(activeWorld, 'detachPlayer')
        const attachSpy = vi.spyOn(fixture.archive, 'attachPlayer')
        if (failure === 'active-world-detach') {
          detachSpy.mockImplementationOnce(() => { throw new Error(`injected ${world} detachment failure`) })
        } else {
          attachSpy.mockImplementationOnce(() => { throw new Error('injected Archive attachment failure during full reset') })
        }
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
        try {
          expect(fixture.manager.resetProgress()).toBe(false)
          expect(fixture.manager.activeWorldId).toBe(world)
          expect(fixture.controller.player.parent).toBe(activeWorld.scene)
          expect(fixture.inputLocked).toBe(false)
          expect(fixture.manager.getCollectedEvidenceIds()).toEqual(previousEvidence)
          expect(detachSpy).toHaveBeenCalled()
          if (failure === 'archive-attach') expect(attachSpy).toHaveBeenCalled()
        } finally {
          detachSpy.mockRestore()
          attachSpy.mockRestore()
          errorSpy.mockRestore()
        }

        // A failed full reset leaves the original world and progress intact; retry can succeed.
        expect(fixture.manager.resetProgress()).toBe(true)
        expect(fixture.manager.activeWorldId).toBe('archive')
        expect(fixture.controller.player.parent).toBe(fixture.archive.scene)
        expect(fixture.inputLocked).toBe(false)
        expect(fixture.manager.getCollectedEvidenceIds()).toEqual([])
      })
    }
  }

  for (const failure of ['active-world-detach', 'archive-attach'] as const) {
    it(`keeps the active world playable when replay reset fails during ${failure}`, async () => {
      const fixture = createFixture()
      await enterEconomy(fixture)
      const economy = (fixture.manager as unknown as { economy: { scene: THREE.Scene; detachPlayer(): void; attachPlayer(): void } }).economy
      const detachSpy = vi.spyOn(economy, 'detachPlayer')
      const attachSpy = vi.spyOn(fixture.archive, 'attachPlayer')
      if (failure === 'active-world-detach') {
        detachSpy.mockImplementationOnce(() => { throw new Error('injected ECONOMY detachment failure') })
      } else {
        attachSpy.mockImplementationOnce(() => { throw new Error('injected Archive attachment failure during replay reset') })
      }
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      try {
        expect(fixture.manager.resetWorldForReplay('economy')).toBe(false)
        expect(fixture.manager.activeWorldId).toBe('economy')
        expect(fixture.controller.player.parent).toBe(economy.scene)
        expect(fixture.inputLocked).toBe(false)
        expect(fixture.manager.isTransitioning).toBe(false)
        expect(detachSpy).toHaveBeenCalled()
        if (failure === 'archive-attach') expect(attachSpy).toHaveBeenCalled()
      } finally {
        detachSpy.mockRestore()
        attachSpy.mockRestore()
        errorSpy.mockRestore()
      }
      // The failed reset did not dispose the active world; a subsequent retry can succeed.
      expect(fixture.manager.resetWorldForReplay('economy')).toBe(true)
      expect(fixture.manager.activeWorldId).toBe('archive')
      expect(fixture.controller.player.parent).toBe(fixture.archive.scene)
      expect(fixture.inputLocked).toBe(false)
    })
  }

  it('resets each notebook world independently and opens only its matching gateway', async () => {
    const fixture = createFixture({
      initialLandCollected: [LAND_EVIDENCE_ID],
      initialEconomyCollected: ['economy-broken-seal'],
      initialEconomyActivities: ['scribe-briefing', 'irrigation'],
      initialKingdomMissions: ['pharaoh-governor'],
    })
    expect(fixture.manager.getCollectedEvidenceIds()).toEqual(['economy-broken-seal', LAND_EVIDENCE_ID])

    expect(fixture.manager.clearCategoryDiscoveries('economy')).toBe(true)
    expect((fixture.archive as unknown as { economyGatewayIsOpen: boolean }).economyGatewayIsOpen).toBe(true)
    expect((fixture.archive as unknown as { kingdomGatewayIsOpen: boolean }).kingdomGatewayIsOpen).toBe(false)
    expect((fixture.archive as unknown as { landGatewayIsOpen: boolean }).landGatewayIsOpen).toBe(false)
    expect(fixture.manager.isEvidenceCollected('economy-broken-seal')).toBe(false)
    expect(fixture.manager.isEvidenceCollected(LAND_EVIDENCE_ID)).toBe(true)

    expect(fixture.manager.clearCategoryDiscoveries('kingdom')).toBe(true)
    expect((fixture.archive as unknown as { kingdomGatewayIsOpen: boolean }).kingdomGatewayIsOpen).toBe(true)
    expect(fixture.manager.isEvidenceCollected(LAND_EVIDENCE_ID)).toBe(true)

    expect(fixture.manager.clearCategoryDiscoveries('land')).toBe(true)
    expect(fixture.manager.isEvidenceCollected(LAND_EVIDENCE_ID)).toBe(false)
    expect((fixture.archive as unknown as { landGatewayIsOpen: boolean }).landGatewayIsOpen).toBe(true)
    expect((fixture.archive as unknown as { economyGatewayIsOpen: boolean }).economyGatewayIsOpen).toBe(true)
    expect((fixture.archive as unknown as { kingdomGatewayIsOpen: boolean }).kingdomGatewayIsOpen).toBe(true)
  })

  it('includes saved Kingdom administrative evidence in progression order on reload before entering Kingdom', () => {
    const fixture = createFixture({
      initialLandCollected: [LAND_EVIDENCE_ID],
      initialEconomyCollected: ['economy-canal-symbol'],
      initialKingdomState: { unfinishedRecordCollected: true },
    })
    for (const record of EVIDENCE) fixture.manager.collectEvidence(record.id)

    expect(fixture.manager.isEvidenceCollected(KINGDOM_EVIDENCE.id)).toBe(true)
    expect(fixture.manager.getCollectedEvidenceIds()).toEqual([
      ...EVIDENCE.map(item => item.id),
      'economy-canal-symbol',
      KINGDOM_EVIDENCE.id,
      LAND_EVIDENCE_ID,
    ])
    expect(fixture.manager.getHudState().notebookEntries?.map(item => item.id)).toEqual([
      'economy-canal-symbol',
      KINGDOM_EVIDENCE.id,
      LAND_EVIDENCE_ID,
    ])
  })

  it('completes collect -> exit gate open -> leave -> replay reset for ECONOMY, KINGDOM, and LAND without erasing other worlds', async () => {
    const deposited = new Set<'economy' | 'kingdom' | 'land'>()
    const fixture = createFixture({
      canReplayWorld: world => deposited.has(world),
      initialEconomyCollected: ECONOMY_EVIDENCE.slice(0, 4).map(item => item.id),
      initialEconomyActivities: [...ECONOMY_ACTIVITY_IDS],
      initialEconomyState: { chamberOpen: true, chamberEntered: true, missingRecordCollected: false, scribeConfirmed: true },
      initialKingdomMissions: [...KINGDOM_MISSION_IDS],
      initialKingdomState: { officeInspected: true, unfinishedRecordCollected: true, palettePieceCollected: false },
    })
    for (const record of EVIDENCE) fixture.manager.collectEvidence(record.id)

    // 1) ECONOMY: collect last item, verify gate opens, return, deposit, then replay resets ONLY ECONOMY
    await enterEconomy(fixture)
    fixture.controller.player.position.set(8, -3, 8)
    expect(fixture.manager.collectEvidence('economy-missing-register')).toBe(true)
    const ecoWorld = (fixture.manager as unknown as { economy: { step(dt: number): void; isWorldComplete(): boolean } }).economy
    expect(ecoWorld.isWorldComplete()).toBe(true)
    for (let i = 0; i < 40; i += 1) ecoWorld.step(0.05)
    fixture.controller.player.position.set(0, 0, 13)
    fixture.pressed.add('interact')
    const ecoExit = fixture.manager.consumeInteraction()
    expect(ecoExit?.type).toBe('return-to-archive')
    await fixture.manager.request(ecoExit!)
    expect(fixture.manager.activeWorldId).toBe('archive')
    deposited.add('economy')

    // 2) KINGDOM: collect physical palette piece, verify gate opens, return, deposit, then replay resets ONLY KINGDOM
    await enterKingdom(fixture)
    fixture.controller.player.position.set(16.5, 0, -1.0)
    expect(fixture.manager.collectEvidence(KINGDOM_PALETTE_EVIDENCE.id)).toBe(true)
    const kingdomWorld = (fixture.manager as unknown as { kingdom: { step(dt: number): void; isWorldComplete(): boolean } }).kingdom
    expect(kingdomWorld.isWorldComplete()).toBe(true)
    kingdomWorld.step(0.05)
    fixture.controller.player.position.set(0, 0, -27)
    fixture.pressed.add('interact')
    const kingdomExit = fixture.manager.consumeInteraction()
    expect(kingdomExit?.type).toBe('return-to-archive')
    await fixture.manager.request(kingdomExit!)
    expect(fixture.manager.activeWorldId).toBe('archive')
    deposited.add('kingdom')

    // 3) LAND: collect final papyrus, verify gate opens, return, deposit
    await enterLand(fixture)
    fixture.controller.player.position.set(18, 0.2, -310.5)
    expect(fixture.manager.collectEvidence(LAND_EVIDENCE_ID)).toBe(true)
    const landWorld = (fixture.manager as unknown as { land: LandWorld }).land
    for (let i = 0; i < 40; i += 1) landWorld.step(0.05)
    fixture.controller.player.position.set(0, 0, 21.1)
    const landExit = fixture.manager.consumeInteraction()
    expect(landExit?.type).toBe('return-to-archive')
    await fixture.manager.request(landExit!)
    expect(fixture.manager.activeWorldId).toBe('archive')
    deposited.add('land')

    // Replay ECONOMY: resets ECONOMY only; KINGDOM, LAND, and Archive remain intact
    await enterEconomy(fixture)
    expect(fixture.manager.getHudState()).toMatchObject({ world: 'economy', progress: 0, total: ECONOMY_ACTIVITY_IDS.length, collected: [] })
    expect(fixture.manager.isEvidenceCollected(KINGDOM_EVIDENCE.id)).toBe(true)
    expect(fixture.manager.isEvidenceCollected(LAND_EVIDENCE_ID)).toBe(true)
    expect(fixture.archive.collectedIds).toEqual(EVIDENCE.map(item => item.id))

    // Partial exit during ECONOMY replay resumes mid-replay without wiping again
    fixture.controller.player.position.set(12, 0, 8)
    expect(fixture.manager.completeActivity('scribe-briefing')).toBe(true)
    const midEcoReturn = fixture.manager.request({ type: 'return-to-archive', immediate: true })
    await vi.advanceTimersByTimeAsync(100)
    await midEcoReturn
    await enterEconomy(fixture)
    expect(fixture.manager.getHudState().progress).toBe(1)

    const backFromEco = fixture.manager.request({ type: 'return-to-archive', immediate: true })
    await vi.advanceTimersByTimeAsync(100)
    await backFromEco

    // Replay KINGDOM: resets KINGDOM only; LAND and Archive stay intact
    await enterKingdom(fixture)
    expect(fixture.manager.getHudState()).toMatchObject({ world: 'kingdom', progress: 0, total: 4, collected: [] })
    expect(fixture.manager.isEvidenceCollected(LAND_EVIDENCE_ID)).toBe(true)
    expect(fixture.archive.collectedIds).toEqual(EVIDENCE.map(item => item.id))

    const backFromKingdom = fixture.manager.request({ type: 'return-to-archive', immediate: true })
    await vi.advanceTimersByTimeAsync(100)
    await backFromKingdom

    // Replay LAND: resets LAND only; Archive remains intact
    await enterLand(fixture)
    expect(fixture.manager.getHudState()).toMatchObject({ world: 'land', progress: 0, total: 1, collected: [] })
    expect(fixture.archive.collectedIds).toEqual(EVIDENCE.map(item => item.id))
  })

  it('persists post-finale notebook replay resets through WorldManager into only the matching Archive gates', () => {
    const storage = new Map<string, string>()
    const adapter = {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value) },
    }
    let sequence = FINAL_OBJECTS.reduce(
      (state, object) => appendFinalObjectDeposit(state, object.id)!,
      EMPTY_ARCHIVE_SEQUENCE,
    )
    sequence = markFinaleCompleted(markFinaleStarted(sequence)!)!
    let fixture: ReturnType<typeof createFixture>
    const syncReplayGate = () => {
      const gates = getAccessibleArchiveGates(sequence, false)
      fixture.archive.setEconomyGatewayUnlocked(gates.economy)
      fixture.archive.setKingdomGatewayUnlocked(gates.kingdom)
      fixture.archive.setLandGatewayUnlocked(gates.land)
    }
    fixture = createFixture({
      onCategoryDiscoveriesCleared: category => {
        if (category === 'archive') return
        sequence = unlockWorldForReplay(sequence, category)
        saveArchiveSequence(adapter, sequence)
        syncReplayGate()
      },
    })

    syncReplayGate()
    expect(fixture.manager.clearCategoryDiscoveries('economy')).toBe(true)
    expect(fixture.archive).toMatchObject({ economyGatewayIsOpen: true, kingdomGatewayIsOpen: false, landGatewayIsOpen: false })
    const afterEconomyReload = loadArchiveSequence(adapter)
    expect(afterEconomyReload.replayUnlocked).toEqual(['economy'])
    expect(afterEconomyReload.deposited).toEqual(FINAL_OBJECTS.map(object => object.id))
    expect(afterEconomyReload.finaleCompleted).toBe(true)

    expect(fixture.manager.clearCategoryDiscoveries('kingdom')).toBe(true)
    expect(fixture.archive).toMatchObject({ economyGatewayIsOpen: true, kingdomGatewayIsOpen: true, landGatewayIsOpen: false })
    expect(loadArchiveSequence(adapter).replayUnlocked).toEqual(['economy', 'kingdom'])

    expect(fixture.manager.clearCategoryDiscoveries('land')).toBe(true)
    expect(fixture.archive).toMatchObject({ economyGatewayIsOpen: true, kingdomGatewayIsOpen: true, landGatewayIsOpen: true })
    const afterLandReload = loadArchiveSequence(adapter)
    expect(afterLandReload.replayUnlocked).toEqual(['economy', 'kingdom', 'land'])
    expect(afterLandReload.deposited).toEqual(FINAL_OBJECTS.map(object => object.id))
    expect(afterLandReload.finaleCompleted).toBe(true)
  })

  it('retries LAND judgment through WorldManager without clearing Archive, ECONOMY, KINGDOM, or LAND clues', async () => {
    const { JUDGMENT_CHALLENGE } = await import('../src/game/worlds/land/types')
    const { LAND_CLUE_IDS } = await import('../src/game/worlds/land')
    const questions = JUDGMENT_CHALLENGE.stages.filter(stage => (stage.options?.length ?? 0) > 0)

    const fixture = createFixture({
      initialEconomyCollected: [ECONOMY_EVIDENCE[0].id],
      initialEconomyActivities: [ECONOMY_ACTIVITY_IDS[0]],
      initialKingdomMissions: [KINGDOM_MISSION_IDS[0]],
      initialKingdomState: { unfinishedRecordCollected: true },
    })

    await enterLand(fixture)
    expect(fixture.manager.collectEvidence(LAND_CLUE_IDS[0])).toBe(true)

    // Fail first attempt (2/4)
    for (const q of questions.slice(0, 2)) {
      const wrong = q.options!.find(o => !o.correct)!
      expect(fixture.manager.recordJudgmentAnswer(q.id, wrong.id)).toEqual({ optionId: wrong.id, correct: false })
    }
    for (const q of questions.slice(2)) {
      const right = q.options!.find(o => o.correct)!
      expect(fixture.manager.recordJudgmentAnswer(q.id, right.id)).toEqual({ optionId: right.id, correct: true })
    }
    expect(fixture.manager.completeJudgment()).toBe(false)

    // Retry resets judgment answers only; everything else stays intact
    expect(fixture.manager.retryJudgment()).toBe(true)
    expect(fixture.manager.getJudgmentAnswers()).toEqual({})
    expect(fixture.manager.isEvidenceCollected(LAND_CLUE_IDS[0])).toBe(true)
    expect(fixture.manager.isEvidenceCollected(ECONOMY_EVIDENCE[0].id)).toBe(true)
    expect(fixture.manager.isEvidenceCollected(KINGDOM_EVIDENCE.id)).toBe(true)
    expect(fixture.archive.collectedIds).toEqual(EVIDENCE.map(e => e.id))

    // Complete new attempt with 3/4 -> passes and unlocks gate
    const q0Wrong = questions[0].options!.find(o => !o.correct)!
    expect(fixture.manager.recordJudgmentAnswer(questions[0].id, q0Wrong.id)).toEqual({ optionId: q0Wrong.id, correct: false })
    for (const q of questions.slice(1)) {
      const right = q.options!.find(o => o.correct)!
      expect(fixture.manager.recordJudgmentAnswer(q.id, right.id)).toEqual({ optionId: right.id, correct: true })
    }
    expect(fixture.manager.completeJudgment()).toBe(true)
    expect(fixture.manager.getHudState().judgmentPassed).toBe(true)
  })
})
