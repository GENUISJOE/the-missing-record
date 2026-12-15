import { describe, expect, it } from 'vitest'
import { ARCHIVE_GATEWAY_COLORS, splitPavingStripAtCrossings } from '../src/game/archive'

describe('Archive gate visual specification', () => {
  it('uses distinct approved colours for the three world gates', () => {
    expect(ARCHIVE_GATEWAY_COLORS).toEqual({
      land: '#1b8a8f',
      economy: '#174c91',
      kingdom: '#842c3e',
    })
  })

  it('splits vertical paving strips at horizontal intersections without overlapping them', () => {
    const start = -13.5
    const end = 13.5
    const crossings = [-12, -8, -4, 0, 4, 8, 12]
    const width = 0.035
    const segments = splitPavingStripAtCrossings(start, end, crossings, width)

    expect(segments).toHaveLength(crossings.length + 1)
    for (const crossing of crossings) {
      for (const segment of segments) {
        expect(
          segment.end <= crossing - width / 2 + 1e-6 ||
          segment.start >= crossing + width / 2 - 1e-6,
        ).toBe(true)
      }
    }

    const totalLength = segments.reduce((sum, segment) => sum + segment.end - segment.start, 0)
    expect(totalLength).toBeCloseTo(end - start - crossings.length * width, 6)
  })

  it('preserves the intentional opening at the omitted z = -8 cross-course', () => {
    const segments = splitPavingStripAtCrossings(-13.5, -7.7, [-12, -4, 0, 4, 8, 12], 0.035)
    expect(segments.some(segment => segment.start < -8 && segment.end > -8)).toBe(true)
  })
})
