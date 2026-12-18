import { LAND_JUDGMENT_ANSWER_KEYS } from './judgment-answer-keys'
import type { JudgmentAnswers } from './types'

export const JUDGMENT_REQUIRED_CORRECT = 3

export type JudgmentOutcome = 'incomplete' | 'perfect' | 'accepted' | 'failed'

export type JudgmentVerdict = {
  answeredCount: number
  correctCount: number
  incorrectCount: number
  totalQuestions: number
  requiredCorrect: number
  allAnswered: boolean
  passed: boolean
  gateUnlocked: boolean
  outcome: JudgmentOutcome
  stepLabel: string
  headline: string
  verdictMessage: string
  summaryLabel: string
  historicalNote: string
  buttonLabel: string
}

export function evaluateJudgmentVerdict(answers: JudgmentAnswers): JudgmentVerdict {
  const stageEntries = Object.entries(LAND_JUDGMENT_ANSWER_KEYS)
  const totalQuestions = stageEntries.length
  let answeredCount = 0
  let correctCount = 0

  for (const [stageId, keyMap] of stageEntries) {
    const answer = answers[stageId]
    if (!answer || typeof answer.optionId !== 'string') continue
    const expected = (keyMap as Record<string, boolean>)[answer.optionId]
    if (typeof expected !== 'boolean') continue
    answeredCount += 1
    if (expected) correctCount += 1
  }

  const incorrectCount = answeredCount - correctCount
  const allAnswered = answeredCount === totalQuestions
  const passed = allAnswered && correctCount >= JUDGMENT_REQUIRED_CORRECT

  const outcome: JudgmentOutcome = !allAnswered
    ? 'incomplete'
    : correctCount === totalQuestions
      ? 'perfect'
      : passed
        ? 'accepted'
        : 'failed'

  const stepLabel = 'المرحلة 5 من 5 · نتيجة المحاكمة'

  if (outcome === 'perfect') {
    return {
      answeredCount,
      correctCount,
      incorrectCount,
      totalQuestions,
      requiredCorrect: JUDGMENT_REQUIRED_CORRECT,
      allAnswered,
      passed: true,
      gateUnlocked: true,
      outcome,
      stepLabel,
      headline: 'صادق الصوت — اجتياز كامل (4 من 4)',
      verdictMessage: 'اجتاز المتوفّى المحاكمة بنجاح كامل. بوابة حقل القصب مفتوحة الآن.',
      summaryLabel: 'النتيجة: 4 من 4 إجابات صحيحة — اجتياز كامل',
      historicalNote: 'مع اكتمال الحساب واعتدال الميزان، تنزاح البوابات البرونزية شمال القاعة ليدخل المتوفى إلى حقل القصب (يارو) رمز الحياة الأبدية السعيدة.',
      buttonLabel: 'فتح البوابة والدخول إلى حقل القصب ←',
    }
  }

  if (outcome === 'accepted') {
    return {
      answeredCount,
      correctCount,
      incorrectCount,
      totalQuestions,
      requiredCorrect: JUDGMENT_REQUIRED_CORRECT,
      allAnswered,
      passed: true,
      gateUnlocked: true,
      outcome,
      stepLabel,
      headline: 'صادق الصوت — قُبِل المتوفّى (3 من 4)',
      verdictMessage: 'قُبِل المتوفّى في المحاكمة رغم وجود إجابة واحدة غير صحيحة. بوابة حقل القصب مفتوحة الآن.',
      summaryLabel: 'النتيجة: 3 من 4 إجابات صحيحة — مقبول رغم إجابة واحدة غير صحيحة',
      historicalNote: 'تنزاح البوابات البرونزية شمال القاعة ليعبر المتوفى إلى حقل القصب (يارو). قبول ٣ إجابات صحيحة من ٤ هو معيار تفاعلي في اللعبة لتيسير التقدّم، وليس نظام درجات تاريخيًا عند المصريين القدماء.',
      buttonLabel: 'فتح البوابة والدخول إلى حقل القصب ←',
    }
  }

  if (outcome === 'failed') {
    return {
      answeredCount,
      correctCount,
      incorrectCount,
      totalQuestions,
      requiredCorrect: JUDGMENT_REQUIRED_CORRECT,
      allAnswered,
      passed: false,
      gateUnlocked: false,
      outcome,
      stepLabel,
      headline: 'لم يُقبل المتوفّى — بوابة حقل القصب مغلقة',
      verdictMessage: 'لم يُقبل المتوفّى في المحاكمة. بوابة حقل القصب ما زالت مغلقة. يمكنك إعادة المحاكمة.',
      summaryLabel: `النتيجة: ${correctCount} من ${totalQuestions} إجابات صحيحة (المطلوب ${JUDGMENT_REQUIRED_CORRECT} من ${totalQuestions} للقبول)`,
      historicalNote: 'اكتملت القرارات الأربعة، لكن عدد الإجابات الصحيحة لم يبلغ الحد المطلوب لقبول المتوفّى؛ لذلك تظل بوابة حقل القصب مغلقة حتى تُعيد المحاكمة.',
      buttonLabel: 'إغلاق المحاكمة',
    }
  }

  return {
    answeredCount,
    correctCount,
    incorrectCount,
    totalQuestions,
    requiredCorrect: JUDGMENT_REQUIRED_CORRECT,
    allAnswered,
    passed: false,
    gateUnlocked: false,
    outcome,
    stepLabel,
    headline: 'القرارات لم تكتمل بعد — بوابة حقل القصب مغلقة',
    verdictMessage: 'أكمل القرارات الأربعة لمعرفة نتيجة المحاكمة. بوابة حقل القصب ما زالت مغلقة.',
    summaryLabel: `تمت الإجابة عن ${answeredCount} من ${totalQuestions} قرارات`,
    historicalNote: 'لا تُحتسب نتيجة المحاكمة ولا تُفتح بوابة حقل القصب قبل الإجابة عن جميع القرارات الأربعة.',
    buttonLabel: 'إغلاق المحاكمة',
  }
}
