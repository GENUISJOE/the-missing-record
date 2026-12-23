import * as THREE from 'three'\nimport { afterAll, describe, expect, it } from 'vitest'
import {
  buildStylizedScribe,
  buildStylizedSteward,
  createEconomyVisualResources,
} from '../src/game/worlds/economy-visuals'
import {
  buildKingdomNpc,
  createKingdomVisualResources,
} from '../src/game/worlds/kingdom-visuals'

const economyResources = createEconomyVisualResources(1)
const kingdomResources = createKingdomVisualResources(1)

afterAll(() => {
  economyResources.dispose()
  kingdomResources.dispose()
})

function expectReadableFace(character: { getObjectByName(name: string): { type?: string } | undefined }): void {
  const face = character.getObjectByName('Human face details')
  expect(face).toBeDefined()
  for (const feature of ['Face eyes', 'Face pupils', 'Face upper eyelids', 'Face lower eyelids', 'Face brows', 'Face ears', 'Face nose', 'Face mouth']) {
    expect(character.getObjectByName(feature)).toBeDefined()
  }
  expect((character.getObjectByName('Face eyes') as { isInstancedMesh?: boolean } | undefined)?.isInstancedMesh).toBe(true)
  expect((character.getObjectByName('Face pupils') as { isInstancedMesh?: boolean } | undefined)?.isInstancedMesh).toBe(true)

  const eyes = character.getObjectByName('Face eyes') as THREE.InstancedMesh
  const eyeMatrix = new THREE.Matrix4()
  const eyePosition = new THREE.Vector3()
  const eyeRotation = new THREE.Quaternion()
  const eyeScale = new THREE.Vector3()
  eyes.getMatrixAt(0, eyeMatrix)
  eyeMatrix.decompose(eyePosition, eyeRotation, eyeScale)
  expect(eyeScale.x).toBeLessThan(0.025)
  expect(eyeScale.y).toBeLessThan(0.014)

  const pupils = character.getObjectByName('Face pupils') as THREE.InstancedMesh
  const pupilMatrix = new THREE.Matrix4()
  const pupilPosition = new THREE.Vector3()
  const pupilRotation = new THREE.Quaternion()
  const pupilScale = new THREE.Vector3()
  pupils.getMatrixAt(0, pupilMatrix)
  pupilMatrix.decompose(pupilPosition, pupilRotation, pupilScale)
  expect(pupilScale.x).toBeLessThan(0.007)
  expect(pupilScale.y).toBeLessThan(0.010)
}

describe('shared historical NPC face details', () => {
  it('adds a readable face to the Economy scribe and agriculture steward', () => {
    expectReadableFace(buildStylizedScribe(economyResources))
    expectReadableFace(buildStylizedSteward(economyResources))
  })

  it('adds a readable face to every Kingdom social-role character', () => {
    for (const role of ['pharaoh', 'vizier', 'craftsman', 'worker'] as const) {
      expectReadableFace(buildKingdomNpc(kingdomResources, role).root)
    }
  })
})
