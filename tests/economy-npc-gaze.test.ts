import { afterAll, describe, expect, it } from 'vitest'
import {
  buildStylizedScribe,
  buildStylizedSteward,
  createEconomyVisualResources,
  stepScribeRig,
  stepStewardRig,
  type ScribeAnimRig,
  type StewardAnimRig,
} from '../src/game/worlds/economy-visuals'

const resources = createEconomyVisualResources(1)

afterAll(() => resources.dispose())

describe('ECONOMY NPC gaze behavior', () => {
  it('lets the nearby scribe glance occasionally instead of holding eye contact', () => {
    const scribe = buildStylizedScribe(resources).userData.rig as ScribeAnimRig
    scribe.attentiveBlend = 1

    // At this point in the idle cycle the greeting glance is not active.
    stepScribeRig(scribe, 4, 0.1, 2, false, 0.7, false)
    expect(Math.abs(scribe.headPivot.rotation.y)).toBeLessThan(0.25)
  })

  it('restores direct scribe eye contact during a handover', () => {
    const scribe = buildStylizedScribe(resources).userData.rig as ScribeAnimRig
    scribe.attentiveBlend = 1
    scribe.handoverBlend = 1

    stepScribeRig(scribe, 4, 0.1, 2, true, 0.7, false)
    expect(scribe.headPivot.rotation.y).toBeCloseTo(0.7, 2)
  })

  it('lets the nearby agriculture steward glance occasionally instead of staring', () => {
    const steward = buildStylizedSteward(resources).userData.rig as StewardAnimRig
    steward.attentiveBlend = 1

    // At this point in the idle cycle the greeting glance is not active.
    stepStewardRig(steward, 4, 0.1, 2, false, 0.7)
    expect(Math.abs(steward.headPivot.rotation.y)).toBeLessThan(0.25)
  })

  it('restores direct steward eye contact while explaining the map', () => {
    const steward = buildStylizedSteward(resources).userData.rig as StewardAnimRig
    steward.attentiveBlend = 1
    steward.speakBlend = 1

    stepStewardRig(steward, 4, 0.1, 2, true, 0.7)
    expect(steward.headPivot.rotation.y).toBeCloseTo(0.7, 2)
  })
})
