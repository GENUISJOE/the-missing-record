import * as THREE from 'three'
import { afterAll, describe, expect, it } from 'vitest'
import {
  attachDonkeyRidingTack,
  buildStylizedBird,
  buildStylizedCattle,
  buildStylizedDonkey,
  buildStylizedGoat,
  createEconomyVisualResources,
  stepBirdRig,
  stepCattleRig,
  stepDonkeyRig,
  stepGoatRig,
  updateDonkeyReins,
} from '../src/game/worlds/economy-visuals'

const resources = createEconomyVisualResources(1)

afterAll(() => resources.dispose())

function expectNamedFeatures(group: { getObjectByName(name: string): unknown }, names: string[]): void {
  for (const name of names) expect(group.getObjectByName(name), name).toBeDefined()
}

function countTriangles(root: THREE.Object3D): number {
  let tris = 0
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const geo = obj.geometry
      const idx = geo.getIndex()
      if (idx) {
        tris += idx.count / 3
      } else {
        const pos = geo.getAttribute('position')
        if (pos) tris += pos.count / 3
      }
    }
  })
  return tris
}

function computeBounds(root: THREE.Object3D): THREE.Box3 {
  root.updateMatrixWorld(true)
  return new THREE.Box3().setFromObject(root)
}

describe('ECONOMY animal visual quality', () => {
  it('builds a donkey with natural anatomy, facial details, ears, hooves, tack support, and a working rig', () => {
    const donkey = buildStylizedDonkey(resources, resources.mats.donkeyGrey)
    expectNamedFeatures(donkey, [
      'Donkey barrel',
      'Donkey chest',
      'Donkey hindquarters',
      'Donkey dorsal stripe',
      'Donkey woven saddle blanket',
      'Donkey mane crest',
      'Donkey skull',
      'Donkey muzzle',
      'Donkey left ear pivot',
      'Donkey right ear pivot',
      'Donkey eye',
      'Donkey nostril',
      'Donkey hoof',
      'Donkey tail tuft',
    ])

    const bounds = computeBounds(donkey)
    expect(bounds.min.y).toBeGreaterThanOrEqual(-0.02)
    expect(bounds.min.y).toBeLessThanOrEqual(0.02)
    expect(bounds.max.y).toBeGreaterThan(1.4)
    expect(bounds.max.y).toBeLessThan(2.0)
    expect(countTriangles(donkey)).toBeLessThan(12000)

    const rig = donkey.userData.rig
    expect(rig).toBeDefined()
    stepDonkeyRig(rig, 1.2, 0, true, 1)
    expect(rig.headPivot.rotation.x).not.toBe(0)

    // Ensure riding tack and reins continue to attach and update cleanly
    attachDonkeyRidingTack(resources, donkey)
    expect(rig.reinsLeft).toBeDefined()
    expect(rig.reinsRight).toBeDefined()
    updateDonkeyReins(rig, true, new THREE.Vector3(-0.2, 1.25, -0.3), new THREE.Vector3(0.2, 1.25, -0.3))
    expect(rig.reinsLeft!.scale.z).toBeGreaterThan(0.05)

    // Repeated donkeys with the same coat share the derived coat material
    const donkey2 = buildStylizedDonkey(resources, resources.mats.donkeyGrey)
    const barrel1 = donkey.getObjectByName('Donkey barrel') as THREE.Mesh
    const barrel2 = donkey2.getObjectByName('Donkey barrel') as THREE.Mesh
    expect(barrel1.material).toBe(barrel2.material)
  })

  it('builds a Nubian-style goat with long drooping ears, ridged curved horns, beard, cloven hooves, and articulated head', () => {
    const goat = buildStylizedGoat(resources)
    expectNamedFeatures(goat, [
      'Goat barrel',
      'Goat skull',
      'Goat Roman nose',
      'Goat muzzle',
      'Goat beard tuft',
      'Goat left ear pivot',
      'Goat right ear pivot',
      'Goat horn left',
      'Goat horn right',
      'Goat eye',
      'Goat hoof',
      'Goat hoof right toe',
      'Goat tail tuft',
    ])

    const bounds = computeBounds(goat)
    expect(bounds.min.y).toBeGreaterThanOrEqual(-0.02)
    expect(bounds.min.y).toBeLessThanOrEqual(0.02)
    expect(bounds.max.y).toBeGreaterThan(0.85)
    expect(bounds.max.y).toBeLessThan(1.45)
    expect(countTriangles(goat)).toBeLessThan(12000)

    const rig = goat.userData.rig
    expect(rig?.facePivot).toBeDefined()
    stepGoatRig(rig, 1.2, 0, 0.5, 0.2)
    expect(rig.facePivot.rotation.x).toBeGreaterThan(0)
  })

  it('builds longhorn cattle with heavy shoulders, dewlap, lyre horns, eyes, muzzle, ears, joints, and split hooves', () => {
    const cattle = buildStylizedCattle(resources, resources.mats.donkeyTan)
    expectNamedFeatures(cattle, [
      'Cattle barrel',
      'Cattle shoulder',
      'Cattle dewlap',
      'Cattle head pivot',
      'Cattle muzzle',
      'Cattle horn left',
      'Cattle horn right',
      'Cattle eye',
      'Cattle inner ear',
      'Cattle knee',
      'Cattle hoof',
      'Cattle hoof outer toe',
      'Cattle tail tuft',
    ])

    const bounds = computeBounds(cattle)
    expect(bounds.min.y).toBeGreaterThanOrEqual(-0.02)
    expect(bounds.min.y).toBeLessThanOrEqual(0.02)
    expect(bounds.max.y).toBeGreaterThan(1.5)
    expect(bounds.max.y).toBeLessThan(2.3)
    expect(countTriangles(cattle)).toBeLessThan(12000)

    const rig = cattle.userData.rig
    expect(rig).toBeDefined()
    stepCattleRig(rig, 1.2, 0, 0.5, 0.2)
    expect(rig.headPivot.rotation.x).toBeGreaterThan(0)

    const cattle2 = buildStylizedCattle(resources, resources.mats.donkeyTan)
    const barrel1 = cattle.getObjectByName('Cattle barrel') as THREE.Mesh
    const barrel2 = cattle2.getObjectByName('Cattle barrel') as THREE.Mesh
    expect(barrel1.material).toBe(barrel2.material)
  })

  it('builds a recognizable flying egret with S-neck, golden beak, crest, splayed toes, tail fan, and layered feathered wings', () => {
    const bird = buildStylizedBird(resources)
    expectNamedFeatures(bird, [
      'Bird body',
      'Bird neck',
      'Bird head',
      'Bird crest plume',
      'Bird beak',
      'Bird eye',
      'Bird leg left',
      'Bird toe',
      'Bird tail feather 1',
      'Bird tail feather 5',
      'Bird left wing',
      'Bird right wing',
      'Bird left covert 1',
      'Bird left primary 1',
      'Bird right primary 1',
    ])
    expect(countTriangles(bird)).toBeLessThan(12000)

    const rig = bird.userData.rig
    expect(rig).toBeDefined()
    stepBirdRig(rig, 1.2, 0)
    expect(Math.abs(rig.leftWing.rotation.z)).toBeGreaterThan(0)
  })
})
