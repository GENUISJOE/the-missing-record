import { describe, expect, it } from 'vitest'
import {
  EMPTY_ARCHIVE_SEQUENCE,
  ECONOMY_FINAL_OBJECT_ID,
  FINAL_OBJECTS,
  KINGDOM_FINAL_OBJECT_ID,
  LAND_FINAL_OBJECT_ID,
  appendFinalObjectDeposit,
  getAccessibleArchiveGates,
  getArchiveGates,
  getEligibleFinalObject,
  loadArchiveSequence,
  markFinaleCompleted,
  markFinaleStarted,
  normalizeArchiveSequence,
  normalizeDeposits,
  saveArchiveSequence,
  unlockWorldForReplay,
} from '../src/game/worlds/archive-sequence'

const completeReadiness = {
  archiveEvidenceComplete: true,
  economyActivities: ['scribe-briefing', 'irrigation', 'sowing', 'harvest', 'fishing', 'boat-transport', 'donkey-transport', 'market-trade', 'state-role', 'record-comparison', 'hidden-chamber', 'scribe-confirm'],
  economyEvidence: [ECONOMY_FINAL_OBJECT_ID],
  kingdomMissions: ['pharaoh-governor', 'vizier-grain', 'craftsman-bricks', 'worker-textiles'],
  kingdomPalettePieceCollected: true,
  landMissionComplete: true,
  landPapyrusCollected: true,
} as const

describe('Archive sequence recovery and legacy migration', () => {
  it('does not treat the legacy administrative record as the physical Palette piece', () => {
    expect(normalizeDeposits(['economy-missing-register', 'kingdom-unfinished-record'])).toEqual([ECONOMY_FINAL_OBJECT_ID])
    expect(normalizeArchiveSequence({ deposited: ['economy-missing-register', 'kingdom-unfinished-record'] })).toMatchObject({
      deposited: [ECONOMY_FINAL_OBJECT_ID],
    })
  })

  it('rejects out-of-order deposits and exposes only the next eligible object', () => {
    expect(appendFinalObjectDeposit(EMPTY_ARCHIVE_SEQUENCE, KINGDOM_FINAL_OBJECT_ID)).toBeUndefined()
    expect(getEligibleFinalObject(EMPTY_ARCHIVE_SEQUENCE, completeReadiness)).toBe(ECONOMY_FINAL_OBJECT_ID)
    const first = appendFinalObjectDeposit(EMPTY_ARCHIVE_SEQUENCE, ECONOMY_FINAL_OBJECT_ID)!
    expect(getEligibleFinalObject(first, completeReadiness)).toBe(KINGDOM_FINAL_OBJECT_ID)
    const second = appendFinalObjectDeposit(first, KINGDOM_FINAL_OBJECT_ID)!
    expect(getEligibleFinalObject(second, completeReadiness)).toBe(LAND_FINAL_OBJECT_ID)
    const third = appendFinalObjectDeposit(second, LAND_FINAL_OBJECT_ID)!
    expect(third.deposited).toEqual(FINAL_OBJECTS.map(object => object.id))
  })

  it('opens only the next world gate and completes the finale exactly once', () => {
    const first = appendFinalObjectDeposit(EMPTY_ARCHIVE_SEQUENCE, ECONOMY_FINAL_OBJECT_ID)!
    expect(getArchiveGates(first, true)).toEqual({ economy: false, kingdom: true, land: false })
    const second = appendFinalObjectDeposit(first, KINGDOM_FINAL_OBJECT_ID)!
    expect(getArchiveGates(second, true)).toEqual({ economy: false, kingdom: false, land: true })
    const complete = appendFinalObjectDeposit(second, LAND_FINAL_OBJECT_ID)!
    const started = markFinaleStarted(complete)!
    expect(markFinaleStarted(started)).toBeUndefined()
    const finished = markFinaleCompleted(started)!
    expect(finished.finaleCompleted).toBe(true)
    expect(markFinaleCompleted(finished)).toBeUndefined()
  })

  it('keeps previously unlocked Archive gates open for replay until the third deposit completes', () => {
    expect(getAccessibleArchiveGates(EMPTY_ARCHIVE_SEQUENCE, false)).toEqual({ economy: false, kingdom: false, land: false })
    expect(getAccessibleArchiveGates(EMPTY_ARCHIVE_SEQUENCE, true)).toEqual({ economy: true, kingdom: false, land: false })
    const first = appendFinalObjectDeposit(EMPTY_ARCHIVE_SEQUENCE, ECONOMY_FINAL_OBJECT_ID)!
    expect(getAccessibleArchiveGates(first, true)).toEqual({ economy: true, kingdom: true, land: false })
    const second = appendFinalObjectDeposit(first, KINGDOM_FINAL_OBJECT_ID)!
    expect(getAccessibleArchiveGates(second, true)).toEqual({ economy: true, kingdom: true, land: true })
    const complete = appendFinalObjectDeposit(second, LAND_FINAL_OBJECT_ID)!
    expect(getAccessibleArchiveGates(complete, true)).toEqual({ economy: false, kingdom: false, land: false })
  })

  it('does not bypass the physical Palette-piece requirement with Kingdom administrative progress', () => {
    const withAdministrativeRecord = { ...completeReadiness, kingdomPalettePieceCollected: false }
    const first = appendFinalObjectDeposit(EMPTY_ARCHIVE_SEQUENCE, ECONOMY_FINAL_OBJECT_ID)!
    expect(getEligibleFinalObject(first, withAdministrativeRecord)).toBeUndefined()
    expect(getArchiveGates(first, true)).toEqual({ economy: false, kingdom: true, land: false })
  })

  it('unlocks ECONOMY after Archive evidence, but never LAND directly', () => {
    expect(getArchiveGates(EMPTY_ARCHIVE_SEQUENCE, true)).toEqual({ economy: true, kingdom: false, land: false })
  })

  it('persists a category replay unlock without changing deposits and clears it after redeposit', () => {
    const replay = unlockWorldForReplay(EMPTY_ARCHIVE_SEQUENCE, 'kingdom')
    expect(replay).toMatchObject({ deposited: [], replayUnlocked: ['kingdom'] })
    expect(getAccessibleArchiveGates(replay, false)).toEqual({ economy: false, kingdom: true, land: false })

    const first = appendFinalObjectDeposit(replay, ECONOMY_FINAL_OBJECT_ID)!
    expect(first.replayUnlocked).toEqual(['kingdom'])
    const second = appendFinalObjectDeposit(first, KINGDOM_FINAL_OBJECT_ID)!
    expect(second.replayUnlocked).toEqual([])
  })

  it('opens only explicitly replay-unlocked gates after all final objects and the finale are complete', () => {
    const deposited = appendFinalObjectDeposit(
      appendFinalObjectDeposit(
        appendFinalObjectDeposit(EMPTY_ARCHIVE_SEQUENCE, ECONOMY_FINAL_OBJECT_ID)!,
        KINGDOM_FINAL_OBJECT_ID,
      )!,
      LAND_FINAL_OBJECT_ID,
    )!
    const complete = markFinaleCompleted(markFinaleStarted(deposited)!)!

    const economyReplay = unlockWorldForReplay(complete, 'economy')
    expect(getArchiveGates(economyReplay, false)).toEqual({ economy: true, kingdom: false, land: false })
    expect(getAccessibleArchiveGates(economyReplay, false)).toEqual({ economy: true, kingdom: false, land: false })

    const kingdomReplay = unlockWorldForReplay(complete, 'kingdom')
    expect(getArchiveGates(kingdomReplay, false)).toEqual({ economy: false, kingdom: true, land: false })
    const landReplay = unlockWorldForReplay(complete, 'land')
    expect(getAccessibleArchiveGates(landReplay, false)).toEqual({ economy: false, kingdom: false, land: true })
    expect(getArchiveGates(complete, true)).toEqual({ economy: false, kingdom: false, land: false })

    const bothReplay = unlockWorldForReplay(economyReplay, 'kingdom')
    expect(getArchiveGates(bothReplay, false)).toEqual({ economy: true, kingdom: true, land: false })
    expect(getAccessibleArchiveGates(bothReplay, false)).toEqual({ economy: true, kingdom: true, land: false })
    expect(bothReplay.deposited).toEqual(FINAL_OBJECTS.map(object => object.id))
    expect(bothReplay.finaleCompleted).toBe(true)
  })

  it('preserves replay unlocks through Archive sequence saving and reloading', () => {
    const storage = new Map<string, string>()
    const adapter = {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value) },
    }
    const state = unlockWorldForReplay(unlockWorldForReplay(EMPTY_ARCHIVE_SEQUENCE, 'economy'), 'land')
    saveArchiveSequence(adapter, state)
    const restored = loadArchiveSequence(adapter)
    expect(restored).toEqual(state)
    expect(getAccessibleArchiveGates(restored, false)).toEqual({ economy: true, kingdom: false, land: true })
  })

})
