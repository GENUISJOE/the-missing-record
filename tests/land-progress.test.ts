import { describe, expect, it } from 'vitest'
import { LAND_STATE_KEY, loadLandState, saveLandState } from '../src/game/worlds/land-progress'

function createStorage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
  }
}

describe('LAND judgment persistence', () => {
  it('restores partial correct and incorrect answers without changing their recorded outcomes', () => {
    const storage = createStorage()
    const judgmentAnswers = {
      meaning: { optionId: 'moral-accountability', correct: true },
      'assessors-42': { optionId: 'deny-blame', correct: false },
    }
    saveLandState(storage, {
      collected: [],
      clues: [],
      judgmentPassed: false,
      judgmentAnswers,
      archiveRestored: false,
      missionComplete: false,
      economyUnlocked: false,
    })
    expect(loadLandState(storage).judgmentAnswers).toEqual(judgmentAnswers)
  })

  it('defaults missing answers for older v2 saves while preserving an existing passed judgment', () => {
    const storage = createStorage()
    storage.setItem(LAND_STATE_KEY, JSON.stringify({
      collected: [],
      clues: [],
      judgmentPassed: true,
      archiveRestored: false,
      missionComplete: false,
      economyUnlocked: false,
    }))
    expect(loadLandState(storage)).toMatchObject({ judgmentPassed: true, judgmentAnswers: {} })
  })

  it('rejects unknown answer IDs and answer correctness that conflicts with the challenge definition', () => {
    const storage = createStorage()
    storage.setItem(LAND_STATE_KEY, JSON.stringify({
      collected: [],
      clues: [],
      judgmentPassed: false,
      archiveRestored: false,
      missionComplete: false,
      economyUnlocked: false,
      judgmentAnswers: {
        meaning: { optionId: 'wealth-test', correct: true },
        'not-a-stage': { optionId: 'anything', correct: true },
      },
    }))
    expect(loadLandState(storage).judgmentAnswers).toEqual({})
  })
})
