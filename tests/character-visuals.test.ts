import * as THREE from 'three'
import { afterAll, describe, expect, it } from 'vitest'
import {
  buildStylizedScribe,
  buildStylizedSteward,
  createEconomyVisualResources,
} from '../src/game/worlds/economy-visuals'
import {
  buildKingdomNpc,
  createKingdomVisualResources,
} from '../src/game/worlds/kingdom-visuals'
import { buildProceduralExplorer } from '../src/game/characters/explorer-model'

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

describe('upgraded procedural explorer character', () => {
  it('preserves every required animation pivot, riderHands, and boot child index contract', () => {
    const visual = new THREE.Group()
    const built = buildProceduralExplorer(visual)
    const { fallbackLimbs, riderHands } = built

    expect(visual.userData.fallbackLimbs).toBe(fallbackLimbs)
    expect(visual.userData.riderHands).toEqual(riderHands)
    expect(riderHands.leftHand).toBe(fallbackLimbs.leftHand)
    expect(riderHands.rightHand).toBe(fallbackLimbs.rightHand)

    for (const key of [
      'torsoPivot',
      'headPivot',
      'leftLeg',
      'rightLeg',
      'leftKnee',
      'rightKnee',
      'leftArm',
      'rightArm',
      'leftElbow',
      'rightElbow',
      'leftHand',
      'rightHand',
    ] as const) {
      expect(fallbackLimbs[key]).toBeDefined()
    }

    // Legacy donkey-riding tests inspect knee.children[2] as the boot anchor.
    expect(fallbackLimbs.leftKnee.children[2]?.name).toBe('explorer field boot')
    expect(fallbackLimbs.rightKnee.children[2]?.name).toBe('explorer field boot')

    // Forward axis (-Z), grounded soles (~0m), and realistic adult height (~1.75m).
    visual.updateMatrixWorld(true)
    const bounds = new THREE.Box3().setFromObject(visual)
    expect(bounds.min.y).toBeCloseTo(0, 2)
    expect(bounds.max.y).toBeGreaterThan(1.70)
    expect(bounds.max.y).toBeLessThan(1.88)

    // Verify upgraded layered parts and Chromebook-friendly triangle budget.
    for (const name of [
      'explorer sculpted head',
      'explorer left ear',
      'explorer right ear',
      'explorer nose',
      'explorer hair',
      'explorer scarf',
      'explorer field vest',
      'explorer backpack',
      'explorer left hand',
      'explorer right hand',
    ]) {
      expect(visual.getObjectByName(name)).toBeDefined()
    }

    let triangleCount = 0
    visual.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh || !mesh.geometry) return
      const index = mesh.geometry.index
      const pos = mesh.geometry.attributes.position
      triangleCount += index ? index.count / 3 : pos ? pos.count / 3 : 0
    })
    expect(triangleCount).toBeGreaterThan(2000)
    expect(triangleCount).toBeLessThan(20000)
  })
})
