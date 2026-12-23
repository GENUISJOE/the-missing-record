import { afterAll, describe, expect, it } from 'vitest'
import {
  buildStylizedBird,
  buildStylizedCattle,
  buildStylizedDonkey,
  buildStylizedGoat,
  createEconomyVisualResources,
  stepBirdRig,
  stepCattleRig,
  stepDonkeyRig,
  stepGoatRig,
} from '../src/game/worlds/economy-visuals'

const resources = createEconomyVisualResources(1)

afterAll(() => resources.dispose())

function expectNamedFeatures(group: { getObjectByName(name: string): unknown }, names: string[]): void {
  for (const name of names) expect(group.getObjectByName(name), name).toBeDefined()
}

describe('ECONOMY animal visual quality', () => {
  it('builds a donkey with natural anatomy, facial details, ears, hooves, and a working rig', () => {
    const donkey = buildStylizedDonkey(resources, resources.mats.donkeyGrey)
    expectNamedFeatures(donkey, [
      'Donkey barrel',
      'Donkey chest',
      'Donkey hindquarters',
      'Donkey skull',
      'Donkey muzzle',
      'Donkey left ear pivot',
      'Donkey right ear pivot',
      'Donkey eye',
      'Donkey nostril',
      'Donkey hoof',
      'Donkey tail tuft',
    ])
    const rig = donkey.userData.rig
    expect(rig).toBeDefined()
    stepDonkeyRig(rig, 1.2, 0, true, 1)
    expect(rig.headPivot.rotation.x).not.toBe(0)
  })

  it('builds a Nubian-style goat with long ears, curved horns, a muzzle, and articulated head', () => {
    const goat = buildStylizedGoat(resources)
    expectNamedFeatures(goat, [
      'Goat barrel',
      'Goat skull',
      'Goat Roman nose',
      'Goat muzzle',
      'Goat left ear pivot',
      'Goat right ear pivot',
      'Goat horn left',
      'Goat horn right',
      'Goat eye',
      'Goat hoof',
      'Goat tail tuft',
    ])
    const rig = goat.userData.rig
    expect(rig?.headPivot).toBeDefined()
    stepGoatRig(rig, 1.2, 0, 0.5, 0.2)
    expect(rig.headPivot.rotation.x).toBeGreaterThan(0)
  })

  it('builds longhorn cattle with curved horns, eyes, muzzle, ears, joints, and hooves', () => {
    const cattle = buildStylizedCattle(resources, resources.mats.donkeyTan)
    expectNamedFeatures(cattle, [
      'Cattle barrel',
      'Cattle shoulder',
      'Cattle head pivot',
      'Cattle muzzle',
      'Cattle horn left',
      'Cattle horn right',
      'Cattle eye',
      'Cattle inner ear',
      'Cattle knee',
      'Cattle hoof',
      'Cattle tail tuft',
    ])
    const rig = cattle.userData.rig
    expect(rig).toBeDefined()
    stepCattleRig(rig, 1.2, 0, 0.5, 0.2)
    expect(rig.headPivot.rotation.x).toBeGreaterThan(0)
  })

  it('builds a recognizable flying egret with a head, beak, legs, tail, and feathered wings', () => {
    const bird = buildStylizedBird(resources)
    expectNamedFeatures(bird, [
      'Bird body',
      'Bird neck',
      'Bird head',
      'Bird beak',
      'Bird eye',
      'Bird leg left',
      'Bird left wing',
      'Bird right wing',
      'Bird left primary 1',
      'Bird right primary 1',
    ])
    const rig = bird.userData.rig
    expect(rig).toBeDefined()
    stepBirdRig(rig, 1.2, 0)
    expect(Math.abs(rig.leftWing.rotation.z)).toBeGreaterThan(0)
  })
})
