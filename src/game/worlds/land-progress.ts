import { LAND_JUDGMENT_ANSWER_KEYS } from './land/judgment-answer-keys'
import { evaluateJudgmentVerdict } from './land/judgment-verdict'
import type { JudgmentAnswer, JudgmentAnswers } from './land/types'

export const LAND_SAVE_KEY = 'missing-record.land.progress.v1'
export const LAND_STATE_KEY = 'missing-record.land.state.v2'
export const LAND_EVIDENCE_ID = 'land-seal-fragment'
export const LAND_CLUE_STORAGE_IDS = ['land-clue-bridge', 'land-clue-marsh', 'land-clue-stela'] as const

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

type LandSaveData = { collected: unknown }

export type LandPlayerPose = { x: number; y: number; z: number; yaw: number }

export type LandPersistentState = {
  collected: string[]
  clues: string[]
  judgmentPassed: boolean
  judgmentAnswers: JudgmentAnswers
  archiveRestored: boolean
  missionComplete: boolean
  economyUnlocked: boolean
  playerPose?: LandPlayerPose
}

function validateJudgmentAnswers(value: unknown): JudgmentAnswers {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const source = value as Record<string, unknown>
  const result: JudgmentAnswers = {}
  for (const [stageId, optionCorrectness] of Object.entries(LAND_JUDGMENT_ANSWER_KEYS)) {
    const raw = source[stageId]
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue
    const answer = raw as Partial<JudgmentAnswer>
    if (typeof answer.optionId !== 'string') continue
    const expected = (optionCorrectness as Record<string, boolean>)[answer.optionId]
    if (typeof expected === 'boolean' && typeof answer.correct === 'boolean' && answer.correct === expected) {
      result[stageId] = { optionId: answer.optionId, correct: expected }
    }
  }
  return result
}

function validatePose(value: unknown): LandPlayerPose | undefined {
  if (!value || typeof value !== 'object') return undefined
  const pose = value as Partial<LandPlayerPose>
  if ([pose.x, pose.y, pose.z, pose.yaw].every(v => typeof v === 'number' && Number.isFinite(v))) {
    return { x: pose.x!, y: pose.y!, z: pose.z!, yaw: pose.yaw! }
  }
  return undefined
}

export function loadLandProgress(storage: StorageLike): string[] {
  try {
    const raw = storage.getItem(LAND_SAVE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as LandSaveData
    if (!Array.isArray(parsed.collected)) return []
    return [...new Set(parsed.collected.filter(id => id === LAND_EVIDENCE_ID))]
  } catch {
    return []
  }
}

export function saveLandProgress(storage: StorageLike, collected: string[]): void {
  try {
    storage.setItem(LAND_SAVE_KEY, JSON.stringify({
      collected: [...new Set(collected.filter(id => id === LAND_EVIDENCE_ID))],
      savedAt: new Date().toISOString(),
    }))
  } catch {
    // Local progress is a convenience feature; a blocked storage context should not stop play.
  }
}

export function loadLandState(storage: StorageLike): LandPersistentState {
  const fallbackCollected = loadLandProgress(storage)
  try {
    const raw = storage.getItem(LAND_STATE_KEY)
    if (!raw) {
      const done = fallbackCollected.includes(LAND_EVIDENCE_ID)
      return {
        collected: fallbackCollected,
        clues: [],
        judgmentPassed: false,
        judgmentAnswers: {},
        archiveRestored: false,
        missionComplete: done,
        economyUnlocked: done,
      }
    }
    const parsed = JSON.parse(raw) as Partial<LandPersistentState>
    const collected = Array.isArray(parsed.collected)
      ? [...new Set(parsed.collected.filter((id): id is string => id === LAND_EVIDENCE_ID))]
      : fallbackCollected
    const validClues = new Set<string>(LAND_CLUE_STORAGE_IDS)
    const clues = Array.isArray(parsed.clues)
      ? [...new Set(parsed.clues.filter((id): id is string => validClues.has(id)))]
      : []
    const hasPapyrus = collected.includes(LAND_EVIDENCE_ID)
    const judgmentAnswers = validateJudgmentAnswers(parsed.judgmentAnswers)
    const verdict = evaluateJudgmentVerdict(judgmentAnswers)
    const legacyPassWithoutAnswers = Boolean(parsed.judgmentPassed) && verdict.answeredCount === 0
    const judgmentPassed = Boolean(
      hasPapyrus
      || parsed.missionComplete
      || (verdict.allAnswered ? verdict.passed : legacyPassWithoutAnswers),
    )
    const playerPose = validatePose(parsed.playerPose)
    return {
      collected,
      clues,
      judgmentPassed,
      judgmentAnswers,
      archiveRestored: Boolean(parsed.archiveRestored),
      missionComplete: Boolean(parsed.missionComplete || hasPapyrus),
      economyUnlocked: Boolean(parsed.economyUnlocked || hasPapyrus),
      ...(playerPose ? { playerPose } : {}),
    }
  } catch {
    const done = fallbackCollected.includes(LAND_EVIDENCE_ID)
    return {
      collected: fallbackCollected,
      clues: [],
      judgmentPassed: false,
      judgmentAnswers: {},
      archiveRestored: false,
      missionComplete: done,
      economyUnlocked: done,
    }
  }
}

export function saveLandState(storage: StorageLike, state: LandPersistentState): void {
  const uniqueCollected = [...new Set(state.collected.filter(id => id === LAND_EVIDENCE_ID))]
  saveLandProgress(storage, uniqueCollected)
  try {
    const validClues = new Set<string>(LAND_CLUE_STORAGE_IDS)
    const playerPose = validatePose(state.playerPose)
    const judgmentAnswers = validateJudgmentAnswers(state.judgmentAnswers)
    const verdict = evaluateJudgmentVerdict(judgmentAnswers)
    const hasPapyrus = uniqueCollected.includes(LAND_EVIDENCE_ID)
    const legacyPassWithoutAnswers = Boolean(state.judgmentPassed) && verdict.answeredCount === 0
    const judgmentPassed = Boolean(
      hasPapyrus
      || state.missionComplete
      || (verdict.allAnswered ? verdict.passed : legacyPassWithoutAnswers),
    )
    storage.setItem(LAND_STATE_KEY, JSON.stringify({
      collected: uniqueCollected,
      clues: [...new Set(state.clues.filter(id => validClues.has(id)))],
      judgmentPassed,
      judgmentAnswers,
      archiveRestored: Boolean(state.archiveRestored),
      missionComplete: Boolean(state.missionComplete || hasPapyrus),
      economyUnlocked: Boolean(state.economyUnlocked || hasPapyrus),
      ...(playerPose ? { playerPose } : {}),
      savedAt: new Date().toISOString(),
    }))
  } catch {
    // Blocked storage must not stop play.
  }
}
