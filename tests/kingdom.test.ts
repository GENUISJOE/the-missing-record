import { describe, expect, it, vi } from 'vitest'
import type { Input } from '../src/engine/input'
import type { Renderer } from '../src/engine/renderer'
import { ExplorerController } from '../src/game/worlds/explorer-controller'
import { KINGDOM_ACTIVITY_IDS } from '../src/game/worlds/kingdom-types'
import { KINGDOM_BRIEFINGS, KINGDOM_EVIDENCE, KINGDOM_NPCS, KingdomWorld } from '../src/game/worlds/kingdom'
import { resolveCircleBoxCollisions } from '../src/game/archive/collision'

function createWorld(options: ConstructorParameters<typeof KingdomWorld>[3] = {}) {
  const pressed=new Set<string>()
  const input={move:{x:0,y:0},look:{x:0,y:0},held:()=>false,consume:(action:string)=>pressed.delete(action),takeLook:()=>({x:0,y:0}),unlockPointer:vi.fn()} as unknown as Input
  const renderer={shadowMapSize:64,render:vi.fn(),invalidateShadows:vi.fn()} as unknown as Renderer
  const controller=new ExplorerController(renderer,input)
  const world=new KingdomWorld(renderer,controller,input,options)
  return {world,controller,pressed,input,renderer}
}
function interactAt(controller:ExplorerController,pressed:Set<string>,x:number,z:number){controller.player.position.set(x,0,z);pressed.add('interact')}

describe('Kingdom missions',()=>{
  it('exposes Arabic-first class briefings that cover the social hierarchy and distinguish fiction',()=>{
    expect(Object.keys(KINGDOM_BRIEFINGS)).toHaveLength(4)
    for(const briefing of Object.values(KINGDOM_BRIEFINGS)){expect(briefing.text).toMatch(/^مرحبًا|^أنا/);expect(briefing.text).toContain('الفلاحون والعمال');expect(briefing.text).toMatch(/خيالي|خيالية|متخيّلة/)}
  })
  it('gates activities in the authored order, counts missions and collects Kingdom evidence',()=>{
    const {world}=createWorld(); expect(world.completeActivity('inspect-governor-office')).toBe(false)
    for(const id of KINGDOM_ACTIVITY_IDS){expect(world.completeActivity(id)).toBe(true);expect(world.completeActivity(id)).toBe(false)}
    expect(world.getHudState().progress).toBe(4); expect(world.getHudState().total).toBe(4)
    expect(world.getHudState().collected).toEqual(['kingdom-governor-report','kingdom-grain-ledger','kingdom-sun-dried-bricks','kingdom-woven-cloth'])
    expect(world.collectEvidence('kingdom-woven-cloth')).toBe(false)
    expect(world.isEvidenceCollected('kingdom-woven-cloth')).toBe(true)
    expect(KINGDOM_EVIDENCE).toHaveLength(4)
  })
  it('offers the next briefing/activity nearby and reports snapshots on each change',()=>{
    const onProgress=vi.fn(); const {world,controller,pressed}=createWorld({onProgress})
    interactAt(controller,pressed,0,-28)
    expect(world.consumeInteraction()).toEqual({type:'kingdom-briefing',missionId:'neglectful-governor'})
    expect(world.completeActivity('brief-pharaoh')).toBe(true)
    interactAt(controller,pressed,-12,-15)
    expect(world.consumeInteraction()).toEqual({type:'kingdom-activity',activityId:'inspect-governor-office'})
    expect(onProgress).toHaveBeenCalledTimes(1)
    expect(world.getHudState().objective).toContain('مكتب الحاكم')
  })
  it('blocks Kingdom interactions while a briefing or overlay has locked the shared controller',()=>{
    const {world,controller,pressed}=createWorld()
    interactAt(controller,pressed,0,-28)
    world.setInputLocked(true)
    expect(world.consumeInteraction()).toBeUndefined()
    expect(world.isActivityComplete('brief-pharaoh')).toBe(false)
    world.setInputLocked(false)
    pressed.add('interact')
    expect(world.consumeInteraction()).toEqual({type:'kingdom-briefing',missionId:'neglectful-governor'})
  })
  it('places named representative NPCs at each briefing point and leaves usable house door gaps',()=>{
    const {world}=createWorld()
    expect(KINGDOM_NPCS.map(npc=>npc.name)).toEqual(['الفرعون','الوزير','الحرفي الماهر','عامل النسيج'])
    const groups=world.scene.children.filter(object=>object.name.startsWith('kingdom-npc-'))
    expect(groups).toHaveLength(4)
    for(const npc of KINGDOM_NPCS){
      const group=groups.find(item=>item.userData.characterId===npc.characterId)
      expect(group?.userData.name).toBe(npc.name)
      expect(Math.hypot(group!.position.x-npc.position[0],group!.position.z-npc.position[1])).toBeLessThan(5)
    }
    const context=world.getCollisionContext(), {colliders}=context
    // Office +Z doorway is at (-12, -11.5): no wall collider spans its central opening.
    expect(colliders.some(box=>Math.abs(box.x+12)<.8&&Math.abs(box.z+11.5)<.3)).toBe(false)
    expect(colliders.some(box=>box.x < -13.5&&Math.abs(box.z+11.5)<.3)).toBe(true)
    const doorway={x:-12,z:-11.8}
    resolveCircleBoxCollisions(doorway,.32,colliders,context.bounds,0)
    expect(doorway.x).toBeCloseTo(-12)
    expect(doorway.z).toBeCloseTo(-11.8)
    world.dispose()
  })
  it('reuses the supplied controller, attaches/detaches only its player, and bounds movement',async()=>{
    const {world,controller}=createWorld(); await world.ready
    expect(world.camera).toBe(controller.camera); world.attachPlayer(); expect(controller.player.parent).toBe(world.scene)
    controller.player.position.set(100,0,100); world.step(0); expect(controller.player.position.x).toBeLessThanOrEqual(43); expect(controller.player.position.z).toBeLessThanOrEqual(40)
    expect(world.getCollisionContext().colliders.length).toBeGreaterThan(10)
    world.detachPlayer(); expect(controller.player.parent).toBeNull(); world.dispose()
  })
  it('supports the return interaction after mission four',()=>{
    const {world,controller,pressed}=createWorld({initialActivities:[...KINGDOM_ACTIVITY_IDS]})
    interactAt(controller,pressed,0,36)
    expect(world.consumeInteraction()).toEqual({type:'return-to-archive'})
    expect(world.getHudState().kingdomPortalOpen).toBe(true)
  })
})
