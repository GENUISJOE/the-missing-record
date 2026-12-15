import { describe, expect, it } from 'vitest'
import { clearKingdomProgress, KINGDOM_SAVE_KEY, loadKingdomProgress, saveKingdomProgress } from '../src/game/worlds/kingdom-progress'

describe('Kingdom progress storage', () => {
  it('validates and round-trips only known Kingdom activities and evidence', () => {
    const data = new Map<string,string>()
    const storage = { getItem:(key:string)=>data.get(key)??null, setItem:(key:string,value:string)=>data.set(key,value), removeItem:(key:string)=>{data.delete(key)} }
    saveKingdomProgress({ activities:['brief-pharaoh','inspect-governor-office','recover-governor-record','report-pharaoh','bogus'] as never[], collected:['kingdom-governor-report','kingdom-grain-ledger','economy-missing-register'] as never[] },storage)
    expect(loadKingdomProgress(storage)).toEqual({activities:['brief-pharaoh','inspect-governor-office','recover-governor-record','report-pharaoh'],collected:['kingdom-governor-report']})
    expect(data.has(KINGDOM_SAVE_KEY)).toBe(true)
  })
  it('safely defaults malformed data and clears only the Kingdom save key', () => {
    const data = new Map([[KINGDOM_SAVE_KEY,'{bad json'],['missing-record.economy.progress.v1','preserve']])
    const storage = { getItem:(key:string)=>data.get(key)??null, setItem:(key:string,value:string)=>data.set(key,value), removeItem:(key:string)=>{data.delete(key)} }
    expect(loadKingdomProgress(storage)).toEqual({activities:[],collected:[]})
    clearKingdomProgress(storage)
    expect(data.has(KINGDOM_SAVE_KEY)).toBe(false)
    expect(data.get('missing-record.economy.progress.v1')).toBe('preserve')
  })
})
