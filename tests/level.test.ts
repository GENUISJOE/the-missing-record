import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CONFIG } from '../src/game/config'
import { ArchiveScene, PLAYER_COLLISION_RADIUS, resolveCircleBoxCollisions, type BoxCollider } from '../src/game/archive'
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

    // 3. Statue A (-12.2, 1.4, rot 0.28)
    player.position.x = -9.0; player.position.z = 1.4
    walkSteps(-1, 0, 90)
    expect(player.position.x).toBeGreaterThan(-10.5)

    // 4. Statue B (-12.2, -7.2, rot -0.15)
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

    // 8. Torch stand (20.6, 8.1)
    player.position.x = 19.0; player.position.z = 8.1
    walkSteps(1, 0, 90)
    expect(player.position.x).toBeLessThanOrEqual(20.6 - 0.37 - PLAYER_COLLISION_RADIUS + 0.01)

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

    // Camera switching remains intact
    expect(scene.toggleCameraMode()).toBe('third')
    expect(scene.toggleCameraMode()).toBe('first')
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
