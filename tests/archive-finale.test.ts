import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { Input } from '../src/engine/input'
import type { Renderer } from '../src/engine/renderer'
import { getArchiveCollapseIntensity } from '../src/game/archive'
import { ExplorerController } from '../src/game/worlds/explorer-controller'
import type { WorldCollisionContext } from '../src/game/worlds/types'

describe('Anubis finale collapse choreography', () => {
  it('builds a sustained archive rumble and peaks sharply at the finger snap', () => {
    const opening = getArchiveCollapseIntensity(0)
    const sustained = getArchiveCollapseIntensity(4.5)
    const snap = getArchiveCollapseIntensity(9.48)
    const aftershock = getArchiveCollapseIntensity(12.4)

    expect(opening).toBeGreaterThan(0)
    expect(sustained).toBeGreaterThan(opening)
    expect(snap).toBe(1)
    expect(aftershock).toBeGreaterThan(0.35)
    expect(aftershock).toBeLessThan(snap)
    expect(getArchiveCollapseIntensity(Number.NaN)).toBe(opening)
  })

  it('applies camera tremor during scripted cinematic shots', () => {
    const input = {
      move: { x: 0, y: 0 },
      takeLook: () => ({ x: 0, y: 0 }),
      held: () => false,
      consume: () => false,
    } as unknown as Input
    const renderer = { invalidateShadows: () => {} } as unknown as Renderer
    const controller = new ExplorerController(renderer, input)
    const context: WorldCollisionContext = {
      colliders: [],
      bounds: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 },
      cameraBounds: { minX: -20, maxX: 20, minZ: -20, maxZ: 20, minY: -2, maxY: 20 },
    }

    controller.setPose(new THREE.Vector3(0, 0, 0), 0)
    controller.setInputLocked(true)
    controller.setScriptedCamera(
      new THREE.Vector3(0, 2, 5),
      new THREE.Vector3(0, 1, 0),
      { lerpSpeed: 1000, roll: 0.02 },
    )
    controller.setCameraTremor(0.12, 0.08, -0.06, 0.03)
    controller.step(1 / 60, context)

    expect(controller.camera.position.x).toBeGreaterThan(0.1)
    expect(controller.camera.position.y).toBeGreaterThan(2.05)
    expect(controller.camera.position.z).toBeLessThan(4.95)
  })
})
