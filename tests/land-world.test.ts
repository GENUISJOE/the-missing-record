import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { resolveCircleBoxCollisions } from '../src/game/archive/collision'
import type { Input } from '../src/engine/input'
import type { Renderer } from '../src/engine/renderer'
import { ExplorerController } from '../src/game/worlds/explorer-controller'
import {
  LAND_CLUES,
  LAND_CLUE_IDS,
  LAND_EVIDENCE,
  LAND_EVIDENCE_ID,
  LandWorld,
} from '../src/game/worlds/land'

function createLandHarness() {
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
    shadowMapSize: 256,
    maxAnisotropy: 2,
    render: vi.fn(),
    invalidateShadows: vi.fn(),
  } as unknown as Renderer
  const controller = new ExplorerController(renderer, input)
  const stateUpdates: Array<{ collected: string[]; clues: string[]; judgmentPassed: boolean }> = []
  const land = new LandWorld(renderer, controller, input, {
    onStateChange: s => stateUpdates.push(s),
  })
  land.attachPlayer()
  return { land, controller, pressed, stateUpdates }
}

describe('LAND World architecture, educational fidelity & progression', () => {
  it('constructs the Small Aten Temple with all 106 instanced offering tables and Northern Annex', () => {
    const { land } = createLandHarness()
    let instancedTables = 0
    land.scene.traverse(obj => {
      if ((obj as THREE.InstancedMesh).isInstancedMesh) {
        const inst = obj as THREE.InstancedMesh
        if (inst.name === 'Aten Temple 106 Offering Tables') {
          instancedTables = inst.count
        }
      }
    })
    expect(instancedTables).toBe(106)

    // Verify player can walk inside Northern Annex (x: 65..82, z: -45..-36) through gateway without blockage
    const ctx = land.getCollisionContext()
    const pos = new THREE.Vector3(73, 0, -37.2)
    resolveCircleBoxCollisions(pos, 0.36, ctx.colliders, ctx.bounds, 0)
    expect(pos.z).toBeCloseTo(-37.2, 2)
    land.dispose()
  })

  it('supports vertical height elevation inside Khufu, Khafre (both north entrances), and Mastaba #1', () => {
    const { land } = createLandHarness()
    const ctx = land.getCollisionContext()
    const getY = ctx.getFloorHeight!

    // Khufu northern entry steps & elevated entrance -> descending -> subterranean -> ascending -> queen -> grand gallery -> king chamber
    expect(getY(-30, -142.5, 1.5)).toBeCloseTo(1.52, 1)
    expect(getY(-30, -135, 0.5)).toBeCloseTo(0.75, 1)
    expect(getY(-30, -112.5, -5.0)).toBeCloseTo(-5.2, 1) // Subterranean Chamber
    expect(getY(-25.8, -124, 2.2)).toBeCloseTo(2.24, 1) // Ascending passage
    expect(getY(-25.8, -115.2, 4.2)).toBeCloseTo(4.2, 1) // Queen's Chamber
    expect(getY(-22.4, -106.5, 8.6)).toBeCloseTo(8.6, 1) // King's Chamber

    // Verify Descending -> Ascending junction gap is open (no blocking wall collider in [-132.6, -129.4] at x = -28.6)
    const junctionPos = new THREE.Vector3(-28.6, 0.5, -131.0)
    resolveCircleBoxCollisions(junctionPos, 0.34, ctx.colliders, ctx.bounds, 0.5)
    expect(Math.abs(junctionPos.x + 28.6)).toBeLessThan(0.2)

    // Khafre BOTH entrances: upper (x=21.2, y: 0->2.4) and lower (x=26.8, y: 0->-2.6) converge into Burial Chamber (y=0.2) + Side Chamber (-2.6)
    expect(getY(21.2, -162, 1.8)).toBeCloseTo(2.0, 1)
    expect(getY(26.8, -161, 0)).toBeCloseTo(-0.47, 1)
    expect(getY(24, -141, 0.2)).toBeCloseTo(0.2, 1)
    expect(getY(29.8, -152, -2.5)).toBeCloseTo(-2.6, 1) // Side Chamber

    // Mastaba #1 sloped shaft -> underground Burial Chamber (-3.8)
    expect(getY(53, -104, 0)).toBeCloseTo(0, 1)
    expect(getY(55, -119, -3.8)).toBeCloseTo(-3.8, 1)
    const mastabaUnderground = new THREE.Vector3(55, -3.8, -119)
    resolveCircleBoxCollisions(mastabaUnderground, 0.36, ctx.colliders, ctx.bounds, -3.8)
    expect(mastabaUnderground.x).toBeCloseTo(55, 2)
    expect(mastabaUnderground.z).toBeCloseTo(-119, 2)

    land.dispose()
  })

  it('requires Judgment Scale completion to unlock Field of Reeds and allows walking in shallow water', () => {
    const { land, controller, pressed } = createLandHarness()
    const doorCollider = land.getCollisionContext().colliders.find(c => c.x === 0 && c.z === -225.5)!
    expect(doorCollider.active).toBe(true)

    // Move to Balance Scale (0, 0.25, -208) -> triggers Judgment interaction
    controller.player.position.set(0, 0.25, -206.0)
    expect(land.getHudState().nearbyGateway).toContain('ميزان ماعت')
    pressed.add('interact')
    expect(land.consumeInteraction()).toEqual({ type: 'judgment' })

    // Pass Judgment -> doors open & collider clears
    land.applyJudgmentResult(true)
    expect(doorCollider.active).toBe(false)
    expect(land.getHudState().judgmentPassed).toBe(true)

    // Verify shallow water depth inside Field of Reeds channels vs bridges
    const getY = land.getCollisionContext().getFloorHeight!
    const marshFloor = getY(8, -260, -0.1)
    expect(marshFloor).toBeCloseTo(-0.22, 2)
    expect(getY(0, -268.5, 0.45)).toBeCloseTo(0.46, 2) // Central stone bridge

    land.dispose()
  })

  it('never auto-examines clues, starts mission on clue examination, reveals Missing Papyrus, and activates Separate Return Route', () => {
    const { land, controller, pressed } = createLandHarness()
    expect(land.getHudState().missionActive).toBe(false)

    // Standing on Clue 1 without pressing E does NOT examine or start mission
    controller.player.position.copy(LAND_CLUES[0].position)
    land.step(0.1)
    expect(land.getHudState().missionActive).toBe(false)
    expect(land.getHudState().notebookEntries).toEqual([])
    expect(land.getHudState().nearbyEvidence?.id).toBe(LAND_CLUE_IDS[0])

    // Pressing E examines Clue 1 and starts the single LAND mission
    pressed.add('interact')
    const clueInteraction = land.consumeInteraction()
    expect(clueInteraction).toEqual({ type: 'evidence', evidenceId: LAND_CLUE_IDS[0] })
    expect(land.collectEvidence(LAND_CLUE_IDS[0])).toBe(true)
    expect(land.getHudState().missionActive).toBe(true)
    expect(land.getHudState().notebookEntries?.map(e => e.id)).toEqual([LAND_CLUE_IDS[0]])

    // Walk into concealed chamber behind reed screen & collect Missing Papyrus
    controller.player.position.copy(LAND_EVIDENCE.position).setY(0.2)
    expect(land.getHudState().nearbyEvidence?.id).toBe(LAND_EVIDENCE_ID)
    pressed.add('interact')
    expect(land.consumeInteraction()).toEqual({ type: 'evidence', evidenceId: LAND_EVIDENCE_ID })
    expect(land.collectEvidence(LAND_EVIDENCE_ID)).toBe(true)
    // Duplicate collection is ignored safely
    expect(land.collectEvidence(LAND_EVIDENCE_ID)).toBe(false)
    expect(land.getHudState().missionComplete).toBe(true)

    // Return route in Field of Reeds transports straight to LAND entrance
    controller.player.position.set(28, 0.18, -296)
    expect(land.getHudState().nearbyGateway).toContain('طريق العودة')
    pressed.add('interact')
    expect(land.consumeInteraction()).toBeUndefined()
    expect(controller.player.position.z).toBeCloseTo(17.2, 1)

    land.dispose()
  })

  it('restores the missing section of the central historical record cleanly and remains idempotent', async () => {
    const fakeCtx = {
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      fillRect: () => {},
      strokeRect: () => {},
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      arc: () => {},
      ellipse: () => {},
      rect: () => {},
      closePath: () => {},
      fill: () => {},
      stroke: () => {},
      createLinearGradient: () => ({ addColorStop: () => {} }),
    }
    vi.stubGlobal('document', {
      createElement: () => ({ width: 128, height: 128, getContext: () => fakeCtx }),
    })
    const { ArchiveScene } = await import('../src/game/archive')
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
      shadowMapSize: 256,
      maxAnisotropy: 2,
      render: vi.fn(),
      invalidateShadows: vi.fn(),
    } as unknown as Renderer
    const archive = new ArchiveScene(renderer, input, {
      initialCollected: ['record-fragment', 'stone-palette-fragment', 'missing-cartouche'],
    })
    expect(archive.isMissingRecordRestored).toBe(false)
    archive.restoreMissingRecord(true)
    expect(archive.isMissingRecordRestored).toBe(true)
    for (let i = 0; i < 40; i += 1) archive.step(0.05)
    expect(archive.isMissingRecordRestored).toBe(true)
    // Calling again is a safe no-op
    archive.restoreMissingRecord(true)
    expect(archive.isMissingRecordRestored).toBe(true)
    vi.unstubAllGlobals()
  })
})
