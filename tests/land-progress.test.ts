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

  it('persists cleared judgment answers after retry across reload while preserving clues, collected evidence, and mission state', async () => {
    const { LAND_CLUE_IDS, LAND_EVIDENCE_ID, LandWorld } = await import('../src/game/worlds/land')
    const { JUDGMENT_CHALLENGE } = await import('../src/game/worlds/land/types')
    const { ExplorerController } = await import('../src/game/worlds/explorer-controller')
    const { vi } = await import('vitest')
    const storage = createStorage()

    const persistFromLand = (next: {
      collected: string[]
      clues: string[]
      judgmentPassed: boolean
      judgmentAnswers: Record<string, { optionId: string; correct: boolean }>
      missionComplete: boolean
    }) => {
      saveLandState(storage, {
        collected: next.collected,
        clues: next.clues,
        judgmentPassed: next.judgmentPassed,
        judgmentAnswers: next.judgmentAnswers,
        archiveRestored: false,
        missionComplete: next.missionComplete,
        economyUnlocked: next.missionComplete,
      })
    }

    const input = { move: { x: 0, y: 0 }, look: { x: 0, y: 0 }, held: () => false, consume: () => false, takeLook: () => ({ x: 0, y: 0 }), unlockPointer: vi.fn() } as never
    const renderer = { shadowMapSize: 256, maxAnisotropy: 2, render: vi.fn(), invalidateShadows: vi.fn() } as never
    const controller = new ExplorerController(renderer, input)

    const land1 = new LandWorld(renderer, controller, input, {
      initialClues: [LAND_CLUE_IDS[0], LAND_CLUE_IDS[1]],
      onStateChange: persistFromLand,
    })

    const questions = JUDGMENT_CHALLENGE.stages.filter(stage => (stage.options?.length ?? 0) > 0)
    // Fail first attempt (2/4)
    for (const q of questions.slice(0, 2)) {
      land1.recordJudgmentAnswer(q.id, q.options!.find(o => !o.correct)!.id)
    }
    for (const q of questions.slice(2)) {
      land1.recordJudgmentAnswer(q.id, q.options!.find(o => o.correct)!.id)
    }
    expect(land1.completeJudgment()).toBe(false)
    expect(Object.keys(loadLandState(storage).judgmentAnswers)).toHaveLength(4)
    expect(loadLandState(storage).judgmentPassed).toBe(false)

    // Retry clears saved answers cleanly while keeping clues untouched
    expect(land1.retryJudgment()).toBe(true)
    const reloaded = loadLandState(storage)
    expect(reloaded.judgmentAnswers).toEqual({})
    expect(reloaded.judgmentPassed).toBe(false)
    expect(reloaded.clues).toEqual([LAND_CLUE_IDS[0], LAND_CLUE_IDS[1]])
    land1.dispose()

    // Reloading into a fresh LandWorld instance must not restore old incorrect answers
    const controller2 = new ExplorerController(renderer, input)
    const land2 = new LandWorld(renderer, controller2, input, {
      initialCollected: reloaded.collected,
      initialClues: reloaded.clues,
      initialJudgmentPassed: reloaded.judgmentPassed,
      initialJudgmentAnswers: reloaded.judgmentAnswers,
      initialMissionComplete: reloaded.missionComplete,
      onStateChange: persistFromLand,
    })
    expect(land2.getJudgmentAnswers()).toEqual({})
    expect(land2.getHudState().clues).toEqual([LAND_CLUE_IDS[0], LAND_CLUE_IDS[1]])
    expect(land2.getEvidence(LAND_EVIDENCE_ID)).toBeDefined()
    // Cannot pass with < 4 answers (even 3/3 right so far)
    for (const q of questions.slice(0, 3)) {
      land2.recordJudgmentAnswer(q.id, q.options!.find(o => o.correct)!.id)
    }
    expect(land2.completeJudgment()).toBe(false)
    expect(loadLandState(storage).judgmentPassed).toBe(false)

    // Answering the 4th question wrong gives 3/4 -> accepted pass and survives reload
    land2.recordJudgmentAnswer(questions[3].id, questions[3].options!.find(o => !o.correct)!.id)
    expect(land2.completeJudgment()).toBe(true)
    const passed3of4Reload = loadLandState(storage)
    expect(passed3of4Reload.judgmentPassed).toBe(true)
    land2.dispose()

    const controller3 = new ExplorerController(renderer, input)
    const land3 = new LandWorld(renderer, controller3, input, {
      initialCollected: passed3of4Reload.collected,
      initialClues: passed3of4Reload.clues,
      initialJudgmentPassed: passed3of4Reload.judgmentPassed,
      initialJudgmentAnswers: passed3of4Reload.judgmentAnswers,
      initialMissionComplete: passed3of4Reload.missionComplete,
    })
    expect(land3.getHudState().judgmentPassed).toBe(true)
    expect(land3.getCollisionContext().colliders.find(c => c.x === 0 && c.z === -225.5)?.active).toBe(false)
    land3.dispose()
  })
})
