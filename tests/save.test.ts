import { describe, expect, it } from 'vitest'
import { createResilientStorage, defaultSave, insertScore, LEADERBOARD_SIZE, parseSave, SAVE_KEY, SaveStore } from '../src/engine/save'

describe('save', () => {
  it('falls back to defaults for missing, corrupt or foreign data', () => {
    expect(parseSave(null)).toEqual(defaultSave())
    expect(parseSave('{nope')).toEqual(defaultSave())
    expect(parseSave('[]')).toEqual(defaultSave())
    expect(parseSave(JSON.stringify({ version: 99, musicVolume: 0.1 }))).toEqual(defaultSave())
  })

  it('clamps and validates fields', () => {
    const s = parseSave(JSON.stringify({ version: 1, musicVolume: 5, sfxVolume: -1, locale: 'fr', quality: 'ultra', sensitivity: 9, playerName: '  a very long player name here ' }))
    expect(s.musicVolume).toBe(1)
    expect(s.sfxVolume).toBe(0)
    expect(s.locale).toBe('')
    expect(s.quality).toBe('high')
    expect(s.sensitivity).toBe(1)
    expect(s.playerName).toBe('a very long play')
  })

  it('keeps a bounded, ordered leaderboard', () => {
    let board = [] as ReturnType<typeof defaultSave>['leaderboard']
    for (let i = 0; i < LEADERBOARD_SIZE + 3; i += 1) board = insertScore(board, { name: `p${i}`, score: i * 10, seconds: 60, at: i }).board
    expect(board).toHaveLength(LEADERBOARD_SIZE)
    expect(board[0].score).toBe((LEADERBOARD_SIZE + 2) * 10)
    const tie = insertScore(board, { name: 'fast', score: board[0].score, seconds: 30, at: 999 })
    expect(tie.rank).toBe(0)
    expect(insertScore(board, { name: 'low', score: 0, seconds: 1, at: 1 }).rank).toBe(-1)
  })

  it('survives a throwing localStorage property getter', () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => { throw new Error('storage blocked') } })
    try {
      const store = new SaveStore()
      expect(store.data).toEqual(defaultSave())
      expect(() => store.update({ muted: true })).not.toThrow()
      expect(store.data.muted).toBe(true)
    } finally {
      if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
      else delete (globalThis as { localStorage?: Storage }).localStorage
    }
  })

  it('provides page-lifetime storage when the localStorage property getter is blocked', () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => { throw new Error('storage blocked') } })
    try {
      const storage = createResilientStorage()
      storage.setItem('progress', 'saved')
      expect(storage.getItem('progress')).toBe('saved')
      expect(() => storage.setItem('progress', 'updated')).not.toThrow()
      expect(storage.getItem('progress')).toBe('updated')
    } finally {
      if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
      else delete (globalThis as { localStorage?: Storage }).localStorage
    }
  })

  it('falls back to page memory when localStorage methods throw', () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    const existing = new Map([['existing', 'before failure']])
    const blockedStorage = {
      getItem: (key: string) => existing.get(key) ?? null,
      setItem: () => { throw new Error('quota exceeded') },
    }
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: blockedStorage })
    try {
      const storage = createResilientStorage()
      expect(storage.getItem('existing')).toBe('before failure')
      expect(() => storage.setItem('progress', 'saved')).not.toThrow()
      expect(storage.getItem('existing')).toBe('before failure')
      expect(storage.getItem('progress')).toBe('saved')
    } finally {
      if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
      else delete (globalThis as { localStorage?: Storage }).localStorage
    }
  })

  it('switches to page memory when localStorage reads are denied', () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    const blockedStorage = {
      getItem: () => { throw new Error('storage access denied') },
      setItem: () => { throw new Error('storage access denied') },
    }
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: blockedStorage })
    try {
      const storage = createResilientStorage()
      expect(storage.getItem('progress')).toBeNull()
      expect(() => storage.setItem('progress', 'saved')).not.toThrow()
      expect(storage.getItem('progress')).toBe('saved')
    } finally {
      if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
      else delete (globalThis as { localStorage?: Storage }).localStorage
    }
  })

  it('persists through storage and survives storage errors', () => {
    const mem = new Map<string, string>()
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) }
    new SaveStore(storage).update({ musicVolume: 0.3, locale: 'zh-CN' })
    expect(JSON.parse(mem.get(SAVE_KEY)!).musicVolume).toBe(0.3)
    expect(new SaveStore(storage).data.locale).toBe('zh-CN')
    const broken = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('quota') } }
    const store = new SaveStore(broken)
    expect(() => store.update({ muted: true })).not.toThrow()
    expect(store.data.muted).toBe(true)
  })
})
