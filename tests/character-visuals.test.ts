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

const economyResources = createEconomyVisualResources(1)
const kingdomResources = createKingdomVisualResources(1)

afterAll(() => {
  economyResources.dispose()
  kingdomResources.dispose()
})

function expectReadableFace(character: { getObjectByName(name: string): { type?: string } | undefined }): void {
  const face = character.getObjectByName('Human face details')
  expect(face).toBeDefined()
  for (const feature of ['Face eyes', 'Face pupils', 'Face brows', 'Face ears', 'Face nose', 'Face mouth']) {
    expect(character.getObjectByName(feature)).toBeDefined()
  }
  expect((character.getObjectByName('Face eyes') as { isInstancedMesh?: boolean } | undefined)?.isInstancedMesh).toBe(true)
  expect((character.getObjectByName('Face pupils') as { isInstancedMesh?: boolean } | undefined)?.isInstancedMesh).toBe(true)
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
