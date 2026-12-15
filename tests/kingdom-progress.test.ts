import { describe, expect, it } from 'vitest'
import {
  KINGDOM_LEGACY_SAVE_KEY,
  KINGDOM_SAVE_KEY,
  loadKingdomProgress,
  saveKingdomProgress,
} from '../src/game/worlds/kingdom-progress'

function createStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  return {
    values,
    storage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value) },
    },
  }
}

describe('Kingdom progress compatibility', () => {
  it('migrates legacy ordered activities to current mission/state IDs and preserves the original payload', () => {
    const legacy = JSON.stringify({
      activities: [
        'brief-pharaoh', 'inspect-governor-office', 'recover-governor-record', 'report-pharaoh',
        'brief-vizier', 'inspect-grain-store', 'organize-grain-store', 'report-vizier',
        'brief-craftsman', 'prepare-bricks', 'lay-bricks',
        'brief-industrial-worker', 'set-up-loom', 'weave-cloth', 'finish-cloth',
      ],
      collected: ['kingdom-governor-report', 'kingdom-grain-ledger', 'kingdom-sun-dried-bricks', 'kingdom-woven-cloth'],
    })
    const { values, storage } = createStorage({ [KINGDOM_SAVE_KEY]: legacy })

    const migrated = loadKingdomProgress(storage)

    expect(migrated.missions).toEqual(['pharaoh-governor', 'vizier-grain', 'craftsman-bricks', 'worker-textiles'])
    expect(migrated.state).toMatchObject({
      pharaohBriefed: true,
      officeInspected: true,
      unfinishedRecordCollected: true,
      pharaohReported: true,
      grainStoreVisited: true,
      grainRecordInspected: true,
      grainBinsChecked: 3,
      grainRecordsCorrected: true,
      vizierReported: true,
      craftsmanBriefed: true,
      brickMixPrepared: true,
      bricksPressed: 3,
      buildingRepaired: true,
      craftsmanReported: true,
      workerBriefed: true,
      loomPrepared: true,
      textilePasses: 3,
      clothCompleted: true,
      workerReported: true,
    })
    expect(migrated.state?.palettePieceCollected).toBeUndefined()
    expect(values.get(KINGDOM_LEGACY_SAVE_KEY)).toBe(legacy)
    expect(values.get(KINGDOM_SAVE_KEY)).toBe(legacy)
  })

  it('stops migration at the first incomplete legacy activity and does not infer later missions', () => {
    const { storage } = createStorage({
      [KINGDOM_SAVE_KEY]: JSON.stringify({
        activities: ['brief-pharaoh', 'inspect-governor-office', 'report-pharaoh', 'report-vizier'],
        collected: [],
      }),
    })

    const migrated = loadKingdomProgress(storage)

    expect(migrated.missions).toEqual([])
    expect(migrated.state).toEqual({ pharaohBriefed: true, officeInspected: true })
  })

  it('writes migrated progress in the current format without removing the recoverable legacy snapshot', () => {
    const legacy = JSON.stringify({ activities: ['brief-pharaoh'], collected: [] })
    const { values, storage } = createStorage({ [KINGDOM_SAVE_KEY]: legacy })
    const migrated = loadKingdomProgress(storage)

    saveKingdomProgress(storage, migrated)

    expect(JSON.parse(values.get(KINGDOM_SAVE_KEY) ?? '{}')).toMatchObject({ missions: [], state: { pharaohBriefed: true } })
    expect(values.get(KINGDOM_LEGACY_SAVE_KEY)).toBe(legacy)
    expect(loadKingdomProgress(storage)).toMatchObject({ missions: [], state: { pharaohBriefed: true } })
  })
})
