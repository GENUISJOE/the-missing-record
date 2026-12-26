import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { resolveCircleBoxCollisions } from '../src/game/archive/collision'
import { PLAYER_COLLISION_RADIUS } from '../src/game/archive/types'
import type { Input } from '../src/engine/input'
import type { Renderer } from '../src/engine/renderer'
import { ExplorerController } from '../src/game/worlds/explorer-controller'
import {
  LAND_CLUES,
  LAND_CLUE_IDS,
  LAND_EVIDENCE,
  LAND_EVIDENCE_ID,
  LandWorld,
} from '../src/game/worlds/land'
import { GOD_STATUE_PLACEMENTS } from '../src/game/worlds/land/god-statues'
import {
  ASSESSORS_OF_MAAT,
  ASSESSORS_OF_MAAT_SOURCE,
  JUDGMENT_CHALLENGE,
  type AssessorIconography,
} from '../src/game/worlds/land/types'

function answerAllJudgmentStages(land: LandWorld): boolean {
  for (const stage of JUDGMENT_CHALLENGE.stages.filter(item => (item.options?.length ?? 0) > 0)) {
    const correct = stage.options?.find(option => option.correct)
    if (!correct || !land.recordJudgmentAnswer(stage.id, correct.id)) return false
  }
  return land.completeJudgment()
}

function createLandHarness() {
  const pressed = new Set<string>()
  const input = {
    move: { x: 0, y: 0 },
    look: { x: 0, y: 0 },
    held: () => false,
    consume: (action: string) => pressed.delete(action),
    takeLook: () => ({ x: 0, y: 0 }),
    unlockPointer: vi.fn(),
  } as unknown as Input
  const renderer = {
    shadowMapSize: 256,
    maxAnisotropy: 2,
    render: vi.fn(),
    invalidateShadows: vi.fn(),
  } as unknown as Renderer
  const controller = new ExplorerController(renderer, input)
  const stateUpdates: Array<{ collected: string[]; clues: string[]; judgmentPassed: boolean }> = []
  const land = new LandWorld(renderer, controller, input, {
    onStateChange: s => stateUpdates.push(s),
  })
  land.attachPlayer()
  return { land, controller, pressed, stateUpdates }
}

describe('LAND World architecture, educational fidelity & progression', () => {
  it('constructs the Small Aten Temple with all 106 instanced offering tables (53+53), Horned Offering Altar, and preserved ritual vessels', () => {
    const { land } = createLandHarness()
    let instancedTables = 0
    let instancedTops = 0
    let northCount = 0
    let southCount = 0
    const tableCoords: Array<[number, number]> = []
    let hornedAltarFound = false
    const vesselPositions: Array<[number, number, number]> = []
    const mat4 = new THREE.Matrix4()
    const posVec = new THREE.Vector3()

    land.scene.traverse(obj => {
      if (obj.name === 'Traditional Courtyard Horned Offering Altar') {
        hornedAltarFound = true
        expect(obj.children.length).toBeGreaterThanOrEqual(4)
      }
      if ((obj as THREE.InstancedMesh).isInstancedMesh) {
        const inst = obj as THREE.InstancedMesh
        if (inst.name === 'Aten Temple 106 Offering Tables') {
          instancedTables = inst.count
          for (let i = 0; i < inst.count; i += 1) {
            inst.getMatrixAt(i, mat4)
            posVec.setFromMatrixPosition(mat4)
            tableCoords.push([posVec.x, posVec.z])
            if (posVec.z < -23) northCount += 1
            else if (posVec.z > -23) southCount += 1
          }
        } else if (inst.name === 'Aten Temple Offering Table Surfaces') {
          instancedTops = inst.count
        }
      } else if ((obj as THREE.Mesh).isMesh && (obj as THREE.Mesh).geometry instanceof THREE.LatheGeometry) {
        const wp = new THREE.Vector3()
        obj.getWorldPosition(wp)
        vesselPositions.push([wp.x, wp.y, wp.z])
      }
    })
    expect(instancedTables).toBe(106)
    expect(instancedTops).toBe(106)
    expect(northCount).toBe(53)
    expect(southCount).toBe(53)
    expect(hornedAltarFound).toBe(true)

    // Verify all 106 offering tables maintain minimum clear spacing and never overlap each other
    for (let i = 0; i < tableCoords.length; i += 1) {
      for (let j = i + 1; j < tableCoords.length; j += 1) {
        const dist = Math.hypot(tableCoords[i][0] - tableCoords[j][0], tableCoords[i][1] - tableCoords[j][1])
        expect(dist).toBeGreaterThanOrEqual(1.17)
      }
    }

    // Verify player can walk freely along central Aten aisle and approach the Horned Offering Altar
    const ctx = land.getCollisionContext()
    for (const ax of [32, 39.5, 46]) {
      const aislePos = new THREE.Vector3(ax, 0.65, -23)
      resolveCircleBoxCollisions(aislePos, PLAYER_COLLISION_RADIUS, ctx.colliders, ctx.bounds, 0.65)
      expect(aislePos.x).toBeCloseTo(ax, 2)
      expect(aislePos.z).toBeCloseTo(-23, 2)
    }

    // Verify existing jars/vessels remain in place (courtyard altar jar, 2 Aten platform jars, sanctuary jar, 4 annex jars = 8)
    expect(vesselPositions.some(([x, y, z]) => Math.hypot(x + 3.2, z + 15.0) < 0.05 && Math.abs(y - 1.32) < 0.05)).toBe(true)
    expect(vesselPositions.some(([x, y, z]) => Math.hypot(x - 40.1, z + 23.45) < 0.05 && Math.abs(y - 1.03) < 0.05)).toBe(true)
    expect(vesselPositions.some(([x, y, z]) => Math.hypot(x - 40.1, z + 22.55) < 0.05 && Math.abs(y - 1.03) < 0.05)).toBe(true)
    expect(vesselPositions.some(([x, y, z]) => Math.hypot(x - 73.5, z + 23.0) < 0.05 && Math.abs(y - 0.9) < 0.05)).toBe(true)
    const annexJars = vesselPositions.filter(([x, , z]) => x > 65 && x < 82 && z < -42 && z > -45)
    expect(annexJars).toHaveLength(4)

    // Verify player can walk inside Northern Annex (x: 65..82, z: -45..-36) through gateway without blockage
    const pos = new THREE.Vector3(73, 0, -37.2)
    resolveCircleBoxCollisions(pos, 0.36, ctx.colliders, ctx.bounds, 0)
    expect(pos.z).toBeCloseTo(-37.2, 2)
    land.dispose()
  })

  it('supports vertical height elevation inside Khufu, Khafre (both north entrances), and Mastaba #1', () => {
    const { land } = createLandHarness()
    const ctx = land.getCollisionContext()
    const getY = ctx.getFloorHeight!

    // Khufu northern entry steps & elevated entrance -> descending -> subterranean -> ascending -> queen -> grand gallery -> king chamber
    expect(getY(-30, -142.5, 1.5)).toBeCloseTo(1.52, 1)
    expect(getY(-30, -135, 0.5)).toBeCloseTo(0.75, 1)
    expect(getY(-30, -112.5, -5.0)).toBeCloseTo(-5.2, 1) // Subterranean Chamber
    expect(getY(-25.8, -124, 2.2)).toBeCloseTo(2.24, 1) // Ascending passage
    expect(getY(-25.8, -115.2, 4.2)).toBeCloseTo(4.2, 1) // Queen's Chamber
    expect(getY(-22.4, -106.5, 8.6)).toBeCloseTo(8.6, 1) // King's Chamber

    // Verify Descending -> Ascending junction gap is open (no blocking wall collider in [-132.6, -129.4] at x = -28.6)
    const junctionPos = new THREE.Vector3(-28.6, 0.5, -131.0)
    resolveCircleBoxCollisions(junctionPos, PLAYER_COLLISION_RADIUS, ctx.colliders, ctx.bounds, 0.5)
    expect(Math.abs(junctionPos.x + 28.6)).toBeLessThan(0.2)

    // Verify narrowed Khufu descending, ascending, and Grand Gallery passages remain smoothly navigable at PLAYER_COLLISION_RADIUS
    const khufuWalkPoints: Array<[number, number, number]> = [
      [-30, 0.75, -135],
      [-25.8, 2.24, -124],
      [-22.4, 5.2, -124],
      [-22.4, 8.6, -106.5],
    ]
    for (const [kx, ky, kz] of khufuWalkPoints) {
      const kp = new THREE.Vector3(kx, ky, kz)
      resolveCircleBoxCollisions(kp, PLAYER_COLLISION_RADIUS, ctx.colliders, ctx.bounds, ky)
      expect(kp.x).toBeCloseTo(kx, 2)
      expect(kp.z).toBeCloseTo(kz, 2)
    }

    // Khafre BOTH entrances converge into Burial Chamber (y=0.2) + Side Chamber (-2.6)
    expect(getY(21.2, -162, 1.8)).toBeCloseTo(2.0, 1)
    expect(getY(26.8, -161, 0)).toBeCloseTo(-0.47, 1)
    expect(getY(24, -141, 0.2)).toBeCloseTo(0.2, 1)
    expect(getY(29.8, -152, -2.5)).toBeCloseTo(-2.6, 1) // Side Chamber

    // Mastaba #1 sloped shaft -> underground Burial Chamber #1 (-3.8) -> two-way concealed wall passage (x=50.8) -> Hidden Chamber #2
    expect(getY(53, -104, 0)).toBeCloseTo(0, 1)
    expect(getY(55, -119, -3.8)).toBeCloseTo(-3.8, 1)
    expect(getY(47.2, -119, -3.8)).toBeCloseTo(-3.8, 1)

    // Walk West from Burial Chamber #1 across concealed wall threshold x = 50.8 -> Hidden Chamber #2
    const walkWest = new THREE.Vector3(53.4, -3.8, -119)
    for (let s = 0; s < 24; s += 1) {
      walkWest.x -= 0.25
      resolveCircleBoxCollisions(walkWest, PLAYER_COLLISION_RADIUS, ctx.colliders, ctx.bounds, -3.8)
    }
    expect(walkWest.x).toBeLessThan(48.5)

    // Walk back East from Hidden Chamber #2 across concealed wall threshold x = 50.8 -> Burial Chamber #1
    const walkEast = new THREE.Vector3(47.6, -3.8, -119)
    for (let s = 0; s < 24; s += 1) {
      walkEast.x += 0.25
      resolveCircleBoxCollisions(walkEast, PLAYER_COLLISION_RADIUS, ctx.colliders, ctx.bounds, -3.8)
    }
    expect(walkEast.x).toBeGreaterThan(52.5)

    // Outer West/North/South walls of Hidden Chamber #2 hold boundary solidly
    const outerWestStop = new THREE.Vector3(44.2, -3.8, -119)
    resolveCircleBoxCollisions(outerWestStop, PLAYER_COLLISION_RADIUS, ctx.colliders, ctx.bounds, -3.8)
    expect(outerWestStop.x).toBeGreaterThanOrEqual(44.45)

    land.dispose()
  })

  it('connects Aten East exit cleanly to Giza & Mastaba and configures Isis, Hathor & Osiris GLB placements', () => {
    const { land } = createLandHarness()
    const ctx = land.getCollisionContext()

    const routeWaypoints: Array<[number, number]> = [
      [84, -23],
      [88.5, -23],
      [88.5, -58],
      [54, -64],
      [54, -95],
      [26, -71],
      [0, -76],
    ]
    for (const [rx, rz] of routeWaypoints) {
      const p = new THREE.Vector3(rx, 0, rz)
      resolveCircleBoxCollisions(p, PLAYER_COLLISION_RADIUS, ctx.colliders, ctx.bounds, 0)
      expect(p.x).toBeCloseTo(rx, 2)
      expect(p.z).toBeCloseTo(rz, 2)
    }

    expect(GOD_STATUE_PLACEMENTS.map(g => g.id)).toEqual(['isis', 'hathor', 'osiris'])
    expect(GOD_STATUE_PLACEMENTS[0].localYawOffset).toBeCloseTo(Math.PI / 2, 4)
    expect(GOD_STATUE_PLACEMENTS[1].localYawOffset).toBeCloseTo(-Math.PI / 2, 4)
    expect(GOD_STATUE_PLACEMENTS[2].localYawOffset).toBeCloseTo(Math.PI, 4)
    expect(JUDGMENT_CHALLENGE.stages).toHaveLength(5)

    // Verify direct Sanctuary East Portal -> Aten West Gate and Aten Annex North Gate -> Giza avenue are clear
    const directWaypoints: Array<[number, number]> = [
      [6.2, -44.4],
      [9.2, -44.4],
      [29, -23],
      [73.5, -37.2],
      [73.5, -45.5],
      [62, -62],
      [54, -74],
      [0, -76],
    ]
    for (const [dx, dz] of directWaypoints) {
      const dp = new THREE.Vector3(dx, 0, dz)
      resolveCircleBoxCollisions(dp, PLAYER_COLLISION_RADIUS, ctx.colliders, ctx.bounds, 0)
      expect(dp.x).toBeCloseTo(dx, 2)
      expect(dp.z).toBeCloseTo(dz, 2)
    }

    // Verify Traditional Hypostyle clerestory transoms seal sky gaps while Aten remains open-air
    const hallCeilingBoxes: THREE.Box3[] = []
    const atenHighMeshes: THREE.Mesh[] = []
    land.scene.traverse(obj => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh
        if (mesh.name.includes('Hypostyle') && mesh.name.includes('Transom')) {
          hallCeilingBoxes.push(new THREE.Box3().setFromObject(mesh))
        }
        const wp = new THREE.Vector3()
        mesh.getWorldPosition(wp)
        if (wp.x > 33 && wp.x < 81 && wp.z < -12 && wp.z > -35 && wp.y > 4.6) {
          atenHighMeshes.push(mesh)
        }
      }
    })
    expect(hallCeilingBoxes.length).toBeGreaterThanOrEqual(2)
    expect(atenHighMeshes).toHaveLength(0)

    land.setJudgmentScaleMood('weighing')
    land.setJudgmentScaleMood('tilted')
    land.setJudgmentScaleMood('balanced')
    land.setJudgmentFocus('assessors')
    land.setJudgmentFocus('door')
    land.setJudgmentFocus(null)
    land.dispose()
  })

  it('requires Judgment Scale completion to unlock Field of Reeds, seals perimeter bypass, builds 42 3D judges, and smooths shoreline ramps', () => {
    const { land, controller, pressed } = createLandHarness()
    expect(land.getAssessorsCount()).toBe(42)

    const assessorsFound = new Set<string>()
    land.scene.traverse(obj => {
      if (obj.name.startsWith('Assessor_')) assessorsFound.add(obj.name)
    })
    expect(assessorsFound.size).toBe(42)

    // Verify historical witness metadata, schema, sequence, IDs, iconography, and associatedPlace
    const validIconography = new Set<AssessorIconography>(['human', 'jackal', 'hawk', 'ibis', 'ram', 'uraeus'])
    expect(ASSESSORS_OF_MAAT).toHaveLength(42)
    expect(ASSESSORS_OF_MAAT_SOURCE.manuscript).toBe('Papyrus of Maiherperi')
    expect(ASSESSORS_OF_MAAT_SOURCE.text).toBe('Book of the Dead, Chapter 125B')
    expect(ASSESSORS_OF_MAAT_SOURCE.url).toBe('https://www.ucl.ac.uk/museums-static/digitalegypt/literature/religious/bd125b.html')

    const seenIds = new Set<string>()
    ASSESSORS_OF_MAAT.forEach((assessor, i) => {
      expect(assessor.index).toBe(i + 1)
      expect(seenIds.has(assessor.id)).toBe(false)
      seenIds.add(assessor.id)
      expect(assessor.id).toBe(`Assessor_${String(i + 1).padStart(2, '0')}`)
      expect(validIconography.has(assessor.iconography)).toBe(true)
      expect(assessor.associatedPlace.trim().length).toBeGreaterThan(0)
      expect('nome' in assessor).toBe(false)
      expect(assessor.name.trim().length).toBeGreaterThan(0)
      expect(assessor.sourceTransliteration.trim().length).toBeGreaterThan(0)
      expect(assessor.englishGloss.trim().length).toBeGreaterThan(0)
      expect(assessor.manuscript).toBe('Papyrus of Maiherperi')
    })
    expect(seenIds.size).toBe(42)

    // Verify specifically corrected entries (#10, #17, #19, #20, #21, #37) match the Maiherperi witness
    expect(ASSESSORS_OF_MAAT[9].sourceTransliteration).toBe('i.wd-nsr pr m Hwt-kA-ptH')
    expect(ASSESSORS_OF_MAAT[16].name).toBe('الشاحب')
    expect(ASSESSORS_OF_MAAT[16].sourceTransliteration).toBe('i.aAdy pr m iwnw')
    expect(ASSESSORS_OF_MAAT[18].sourceTransliteration).toBe('i.wAmmty pr m xbt')
    expect(ASSESSORS_OF_MAAT[19].sourceTransliteration).toBe('i.mAA-int.f pr m pr-mnw')
    expect(ASSESSORS_OF_MAAT[20].sourceTransliteration).toBe('i.Hry wrw pr m iAmt')
    expect(ASSESSORS_OF_MAAT[36].sourceTransliteration).toBe('i.ihy pr m nw')

    const doorCollider = land.getCollisionContext().colliders.find(c => c.x === 0 && c.z === -225.5)!
    expect(doorCollider.active).toBe(true)

    // Locked bronze doors inspectable when approached directly
    controller.player.position.set(0, 0.25, -223.8)
    expect(land.getHudState().nearbyGateway).toContain('مغلقة')

    // Valley perimeter at z = -236 blocks any exterior bypass into Field of Reeds
    const ctx = land.getCollisionContext()
    for (const bypassX of [-45, -20, 20, 50]) {
      const bp = new THREE.Vector3(bypassX, 0, -236)
      resolveCircleBoxCollisions(bp, PLAYER_COLLISION_RADIUS, ctx.colliders, ctx.bounds, 0)
      expect(bp.z).not.toBeCloseTo(-236, 1)
    }

    // Move to Balance Scale (0, 0.25, -208) -> triggers Judgment interaction
    controller.player.position.set(0, 0.25, -206.0)
    expect(land.getHudState().nearbyGateway).toContain('ميزان ماعت')
    pressed.add('interact')
    expect(land.consumeInteraction()).toEqual({ type: 'judgment' })

    // Pass Judgment -> doors open & collider clears
    expect(answerAllJudgmentStages(land)).toBe(true)
    expect(doorCollider.active).toBe(false)
    expect(land.getHudState().judgmentPassed).toBe(true)

    // Verify shallow water depth, flat island tops (+0.26), shoreline wading ramps, and central bridge (+0.46)
    const getY = land.getCollisionContext().getFloorHeight!
    const marshFloor = getY(8, -260, -0.1)
    expect(marshFloor).toBeCloseTo(-0.22, 2)
    expect(getY(-10, -249, 0.25)).toBeCloseTo(0.26, 2) // West island top
    const rampY = getY(-3.3, -249, 0.0)
    expect(rampY).toBeGreaterThan(-0.22)
    expect(rampY).toBeLessThan(0.26)
    expect(getY(0, -268.5, 0.45)).toBeCloseTo(0.46, 2) // Central stone bridge

    land.dispose()
  })


  it('evaluates 4/4 and 3/4 as passing (unlocking Field of Reeds), keeps 0–2/4 and incomplete sets locked, and records each decision once', () => {
    const questions = JUDGMENT_CHALLENGE.stages.filter(stage => (stage.options?.length ?? 0) > 0)

    // Case 1: 3/4 (1 wrong + 3 right) passes, unlocks gate, and aligns HUD/map/prompts
    {
      const { land, controller } = createLandHarness()
      const door = land.getCollisionContext().colliders.find(collider => collider.x === 0 && collider.z === -225.5)!
      const first = questions[0]
      const wrong = first.options!.find(option => !option.correct)!
      const right = first.options!.find(option => option.correct)!

      // Out-of-order answering rejected; answer locked once recorded
      expect(land.recordJudgmentAnswer(questions[1].id, questions[1].options!.find(option => option.correct)!.id)).toBeUndefined()
      expect(land.recordJudgmentAnswer(first.id, wrong.id)).toEqual({ optionId: wrong.id, correct: false })
      expect(land.recordJudgmentAnswer(first.id, right.id)).toBeUndefined()

      // First 3 answered (2 right, 1 wrong) -> incomplete: cannot pass early
      for (const stage of questions.slice(1, 3)) {
        const correct = stage.options!.find(option => option.correct)!
        expect(land.recordJudgmentAnswer(stage.id, correct.id)).toEqual({ optionId: correct.id, correct: true })
      }
      expect(land.getJudgmentVerdict().outcome).toBe('incomplete')
      expect(land.completeJudgment()).toBe(false)
      expect(door.active).toBe(true)
      expect(land.getHudState().judgmentPassed).toBe(false)
      expect(land.getHudState().objective).toContain('أكمل القرارات الأربعة')

      // 4th answered right -> 3/4 accepted!
      const q3Right = questions[3].options!.find(option => option.correct)!
      expect(land.recordJudgmentAnswer(questions[3].id, q3Right.id)).toEqual({ optionId: q3Right.id, correct: true })
      const verdict3of4 = land.getJudgmentVerdict()
      expect(verdict3of4.outcome).toBe('accepted')
      expect(verdict3of4.passed).toBe(true)
      expect(verdict3of4.verdictMessage).toBe('قُبِل المتوفّى في المحاكمة رغم وجود إجابة واحدة غير صحيحة. بوابة حقل القصب مفتوحة الآن.')

      expect(land.completeJudgment()).toBe(true)
      expect(land.getHudState().judgmentPassed).toBe(true)
      expect(door.active).toBe(false)
      controller.player.position.set(0, 0.25, -223.8)
      expect(land.getHudState().nearbyGateway).toBeUndefined()
      expect(land.getHudState().objective).toContain('بوابة حقل القصب مفتوحة الآن')
      expect(land.getHudState().map?.nextTarget?.kind).toBe('evidence')
      land.dispose()
    }

    // Case 2: 3/3 right so far (<4 answered) still cannot unlock early before Q4 is answered
    {
      const { land } = createLandHarness()
      const door = land.getCollisionContext().colliders.find(collider => collider.x === 0 && collider.z === -225.5)!
      for (const stage of questions.slice(0, 3)) {
        const correct = stage.options!.find(option => option.correct)!
        expect(land.recordJudgmentAnswer(stage.id, correct.id)).toEqual({ optionId: correct.id, correct: true })
      }
      expect(land.getJudgmentVerdict().outcome).toBe('incomplete')
      expect(land.completeJudgment()).toBe(false)
      expect(land.getHudState().judgmentPassed).toBe(false)
      expect(door.active).toBe(true)
      land.dispose()
    }

    // Case 3: 2/4, 1/4, and 0/4 all fail and keep the gate, HUD, map, and prompt locked consistently
    for (const correctCount of [2, 1, 0] as const) {
      const { land, controller } = createLandHarness()
      const door = land.getCollisionContext().colliders.find(collider => collider.x === 0 && collider.z === -225.5)!
      questions.forEach((stage, idx) => {
        const option = idx < correctCount
          ? stage.options!.find(o => o.correct)!
          : stage.options!.find(o => !o.correct)!
        expect(land.recordJudgmentAnswer(stage.id, option.id)).toEqual({ optionId: option.id, correct: option.correct })
      })
      const verdict = land.getJudgmentVerdict()
      expect(verdict.outcome).toBe('failed')
      expect(verdict.correctCount).toBe(correctCount)
      expect(verdict.passed).toBe(false)
      expect(verdict.verdictMessage).toBe('لم يُقبل المتوفّى في المحاكمة. بوابة حقل القصب ما زالت مغلقة. يمكنك إعادة المحاكمة.')
      expect(land.completeJudgment()).toBe(false)
      expect(land.getHudState().judgmentPassed).toBe(false)
      expect(door.active).toBe(true)
      expect(land.getHudState().objective).toContain('لم يُقبل المتوفّى في المحاكمة')
      expect(land.getHudState().map?.nextTarget).toMatchObject({ kind: 'station', label: 'ميزان ماعت · قاعة الحساب' })
      controller.player.position.set(0, 0.25, -223.8)
      expect(land.getHudState().nearbyGateway).toContain('ما زالت مغلقة')
      land.dispose()
    }
  })

  it('opens Field of Reeds on 4/4 perfect verdict with exact perfect copy', () => {
    const { land } = createLandHarness()
    const door = land.getCollisionContext().colliders.find(collider => collider.x === 0 && collider.z === -225.5)!
    expect(answerAllJudgmentStages(land)).toBe(true)
    expect(land.getJudgmentVerdict().outcome).toBe('perfect')
    expect(land.getJudgmentVerdict().verdictMessage).toBe('اجتاز المتوفّى المحاكمة بنجاح كامل. بوابة حقل القصب مفتوحة الآن.')
    expect(land.getHudState().judgmentPassed).toBe(true)
    expect(door.active).toBe(false)
    expect(land.completeJudgment()).toBe(true)
    land.dispose()
  })

  it('clears all four judgment answers on retry, blocks reusing earlier answers, preserves clues/evidence, and unlocks Field of Reeds after a passing retry', () => {
    const { land, pressed } = createLandHarness()
    const questions = JUDGMENT_CHALLENGE.stages.filter(stage => (stage.options?.length ?? 0) > 0)
    const door = land.getCollisionContext().colliders.find(collider => collider.x === 0 && collider.z === -225.5)!

    // Pre-existing LAND clue collected before failing Judgment Hall
    expect(land.collectEvidence(LAND_CLUE_IDS[0])).toBe(true)

    // Attempt 1: 2 wrong, 2 right (2/4) -> failed verdict
    for (const stage of questions.slice(0, 2)) {
      const wrong = stage.options!.find(opt => !opt.correct)!
      expect(land.recordJudgmentAnswer(stage.id, wrong.id)).toEqual({ optionId: wrong.id, correct: false })
    }
    for (const stage of questions.slice(2)) {
      const right = stage.options!.find(opt => opt.correct)!
      expect(land.recordJudgmentAnswer(stage.id, right.id)).toEqual({ optionId: right.id, correct: true })
    }
    expect(land.completeJudgment()).toBe(false)
    expect(door.active).toBe(true)

    // Retry clears all 4 saved answers while preserving LAND clue & mission progress
    expect(land.retryJudgment()).toBe(true)
    expect(land.getJudgmentAnswers()).toEqual({})
    expect(land.getHudState().judgmentPassed).toBe(false)
    expect(land.getHudState().clues).toEqual([LAND_CLUE_IDS[0]])
    expect(land.getHudState().missionActive).toBe(true)
    expect(door.active).toBe(true)

    // Cannot skip to stage 2 or pass using previous attempt's answers
    expect(land.recordJudgmentAnswer(questions[1].id, questions[1].options!.find(o => o.correct)!.id)).toBeUndefined()
    const q0Right = questions[0].options!.find(opt => opt.correct)!
    expect(land.recordJudgmentAnswer(questions[0].id, q0Right.id)).toEqual({ optionId: q0Right.id, correct: true })
    expect(land.completeJudgment()).toBe(false)

    // Fail Attempt 2 (1/4), then retry a second time
    for (const stage of questions.slice(1)) {
      const wrong = stage.options!.find(opt => !opt.correct)!
      expect(land.recordJudgmentAnswer(stage.id, wrong.id)).toEqual({ optionId: wrong.id, correct: false })
    }
    expect(land.completeJudgment()).toBe(false)
    expect(land.retryJudgment()).toBe(true)
    expect(land.getJudgmentAnswers()).toEqual({})

    // Attempt 3: pass with 3/4 -> unlocks Field of Reeds gate & prevents further retry
    expect(land.recordJudgmentAnswer(questions[0].id, questions[0].options!.find(o => !o.correct)!.id)).toEqual({
      optionId: questions[0].options!.find(o => !o.correct)!.id,
      correct: false,
    })
    for (const stage of questions.slice(1)) {
      const right = stage.options!.find(opt => opt.correct)!
      expect(land.recordJudgmentAnswer(stage.id, right.id)).toEqual({ optionId: right.id, correct: true })
    }
    expect(land.completeJudgment()).toBe(true)
    expect(land.getHudState().judgmentPassed).toBe(true)
    expect(door.active).toBe(false)
    expect(land.getHudState().clues).toEqual([LAND_CLUE_IDS[0]])
    expect(land.retryJudgment()).toBe(false)
    expect(pressed.size).toBe(0)

    land.dispose()
  })

  it('never auto-examines clues, starts mission on clue examination, reveals Missing Papyrus, and activates Separate Return Route', () => {
    const { land, controller, pressed } = createLandHarness()
    expect(land.getHudState().missionActive).toBe(false)

    // Standing on Clue 1 without pressing E does NOT examine or start mission
    controller.player.position.copy(LAND_CLUES[0].position)
    land.step(0.1)
    expect(land.getHudState().missionActive).toBe(false)
    expect(land.getHudState().notebookEntries).toEqual([])
    expect(land.getHudState().nearbyEvidence?.id).toBe(LAND_CLUE_IDS[0])

    // Pressing E examines Clue 1 and starts the single LAND mission
    pressed.add('interact')
    const clueInteraction = land.consumeInteraction()
    expect(clueInteraction).toEqual({ type: 'evidence', evidenceId: LAND_CLUE_IDS[0] })
    expect(land.collectEvidence(LAND_CLUE_IDS[0])).toBe(true)
    expect(land.getHudState().missionActive).toBe(true)
    expect(land.getHudState().notebookEntries?.map(e => e.id)).toEqual([LAND_CLUE_IDS[0]])

    // Walk into concealed chamber behind reed screen & collect Missing Papyrus
    controller.player.position.copy(LAND_EVIDENCE.position).setY(0.2)
    expect(land.getHudState().nearbyEvidence?.id).toBe(LAND_EVIDENCE_ID)
    pressed.add('interact')
    expect(land.consumeInteraction()).toEqual({ type: 'land-search', evidenceId: LAND_EVIDENCE_ID })
    expect(land.collectEvidence(LAND_EVIDENCE_ID)).toBe(true)
    // Duplicate collection is ignored safely
    expect(land.collectEvidence(LAND_EVIDENCE_ID)).toBe(false)
    expect(land.getHudState().missionComplete).toBe(true)

    // Return route in Field of Reeds transports straight to LAND entrance
    controller.player.position.set(28, 0.18, -296)
    expect(land.getHudState().nearbyGateway).toContain('طريق العودة')
    pressed.add('interact')
    expect(land.consumeInteraction()).toBeUndefined()
    expect(controller.player.position.z).toBeCloseTo(17.2, 1)

    land.dispose()
  })

  it('restores the missing section of the central historical record cleanly and remains idempotent', async () => {
    const fakeCtx = {
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      fillRect: () => {},
      strokeRect: () => {},
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      arc: () => {},
      ellipse: () => {},
      rect: () => {},
      closePath: () => {},
      fill: () => {},
      stroke: () => {},
      createLinearGradient: () => ({ addColorStop: () => {} }),
    }
    vi.stubGlobal('document', {
      createElement: () => ({ width: 128, height: 128, getContext: () => fakeCtx }),
    })
    const { ArchiveScene } = await import('../src/game/archive')
    const pressed = new Set<string>()
    const input = {
      move: { x: 0, y: 0 },
      look: { x: 0, y: 0 },
      held: () => false,
      consume: (action: string) => pressed.delete(action),
      takeLook: () => ({ x: 0, y: 0 }),
      unlockPointer: vi.fn(),
    } as unknown as Input
    const renderer = {
      shadowMapSize: 256,
      maxAnisotropy: 2,
      render: vi.fn(),
      invalidateShadows: vi.fn(),
    } as unknown as Renderer
    const archive = new ArchiveScene(renderer, input, {
      initialCollected: ['record-fragment', 'stone-palette-fragment', 'missing-cartouche'],
    })
    expect(archive.isMissingRecordRestored).toBe(false)
    archive.restoreMissingRecord(true)
    expect(archive.isMissingRecordRestored).toBe(true)
    for (let i = 0; i < 40; i += 1) archive.step(0.05)
    expect(archive.isMissingRecordRestored).toBe(true)
    // Calling again is a safe no-op
    archive.restoreMissingRecord(true)
    expect(archive.isMissingRecordRestored).toBe(true)
    vi.unstubAllGlobals()
  })

  it('aligns walkable floor regions across LAND, opens Return Gateway on papyrus collection for walk-through, and removes mismatched Menkaure cap', () => {
    const { land, controller } = createLandHarness()
    const ctx = land.getCollisionContext()
    const getY = ctx.getFloorHeight!

    // 1. Floor heights across Return Entrance, Temples, Aten Court/Platform, Judgment Hall & Exit, Field of Reeds
    expect(getY(0, 14, 0)).toBeCloseTo(0, 2)
    expect(getY(0, 21, 0)).toBeCloseTo(0, 2)
    expect(getY(0, -15, 0.2)).toBeCloseTo(0.2, 2)
    expect(getY(0, -3.45, 0.1)).toBeCloseTo(0.1, 2)
    expect(getY(32, -23, 0.0)).toBeCloseTo(0.1, 2)
    expect(getY(73.5, -40, 0.0)).toBeCloseTo(0.1, 2)
    expect(getY(34.1, -23, 0.1)).toBeCloseTo(0.375, 2) // Aten west ramp beats 0.10 court priority
    expect(getY(39.5, -23, 0.1)).toBeCloseTo(0.65, 2)  // Aten raised platform beats 0.10 court priority
    expect(getY(0, -188.9, 0.1)).toBeCloseTo(0.125, 2)
    expect(getY(0, -208, 0.25)).toBeCloseTo(0.25, 2)
    expect(getY(0, -227.25, 0.2)).toBeCloseTo(0.225, 2)
    expect(getY(0, -232.3, 0.2)).toBeCloseTo(0.2, 2)   // Judgment North Exit walkway
    expect(getY(0, -240.7, 0.2)).toBeCloseTo(0.23, 2)  // Field of Reeds entry threshold
    expect(getY(0, -268.5, 0.26)).toBeCloseTo(0.46, 2) // Bridge deck beats water priority

    // 2. Return Gateway stays closed before papyrus, opens visibly and clears collider on collection, and supports direct walk-through
    const returnCollider = ctx.colliders.find(c => c.x === 0 && c.z === 21)!
    const doorLeft = land.scene.getObjectByName('ReturnGatewayDoorLeft') as THREE.Mesh
    const doorRight = land.scene.getObjectByName('ReturnGatewayDoorRight') as THREE.Mesh
    expect(returnCollider.active).toBe(true)
    expect(doorLeft.position.x).toBeCloseTo(-0.98, 2)
    expect(doorRight.position.x).toBeCloseTo(0.98, 2)

    // Walk into closed gateway before papyrus -> blocked and does NOT trigger return-to-archive
    controller.player.position.set(0, 0, 21.1)
    expect(land.consumeInteraction()).toBeUndefined()

    // Collect Missing Papyrus -> gateway animates open & clears doorway collider
    expect(land.collectEvidence(LAND_EVIDENCE_ID)).toBe(true)
    for (let i = 0; i < 20; i += 1) land.step(0.05)
    expect(returnCollider.active).toBe(false)
    expect(doorLeft.position.x).toBeLessThanOrEqual(-2.7)
    expect(doorRight.position.x).toBeGreaterThanOrEqual(2.7)

    // Walking straight through the open gateway triggers return-to-archive without pressing E
    controller.player.position.set(0, 0, 21.1)
    expect(land.consumeInteraction()).toEqual({ type: 'return-to-archive' })

    // 3. Menkaure pyramid around (-18, 0, -172) has no mismatched apex cone cap
    const apexConesNearMenkaure: THREE.Mesh[] = []
    land.scene.traverse(obj => {
      if ((obj as THREE.Mesh).isMesh && (obj as THREE.Mesh).geometry instanceof THREE.ConeGeometry) {
        const wp = new THREE.Vector3()
        obj.getWorldPosition(wp)
        if (Math.hypot(wp.x + 18, wp.z + 172) < 2 && wp.y > 10) {
          apexConesNearMenkaure.push(obj as THREE.Mesh)
        }
      }
    })
    expect(apexConesNearMenkaure).toHaveLength(0)

    land.dispose()
  })

  it('publishes accurate LAND top-down map state and clears discoveries without reverting judgment or completion', () => {
    const { land, controller } = createLandHarness()
    controller.player.position.set(0, 0, -208)
    const mapInitial = land.getHudState().map
    expect(mapInitial).toBeDefined()
    expect(mapInitial!.x).toBeCloseTo(0.442, 2)
    expect(mapInitial!.z).toBeCloseTo(0.33, 2)
    expect(mapInitial!.evidencePins?.map(p => p.id)).toEqual([...LAND_CLUE_IDS, LAND_EVIDENCE_ID])

    expect(answerAllJudgmentStages(land)).toBe(true)
    land.collectEvidence(LAND_CLUE_IDS[0])
    land.collectEvidence(LAND_EVIDENCE_ID)
    expect(land.getHudState().map?.evidencePins?.find(p => p.id === LAND_EVIDENCE_ID)?.collected).toBe(true)

    land.clearDiscoveries()
    expect(land.getHudState().collected).toEqual([])
    expect(land.getHudState().clues).toEqual([])
    expect(land.getHudState().judgmentPassed).toBe(true)
    expect(land.getHudState().missionComplete).toBe(true)
    expect(land.isEvidenceCollected(LAND_EVIDENCE_ID)).toBe(false)
    expect(land.collectEvidence(LAND_EVIDENCE_ID)).toBe(true)

    land.dispose()
  })

  it('detects and collects the LAND missing papyrus anywhere inside the concealed chamber while rejecting exterior pickup', () => {
    const { land, controller, pressed } = createLandHarness()
    expect(answerAllJudgmentStages(land)).toBe(true)

    // Standing outside south wall (z = -301) must NOT collect through the stone wall
    controller.player.position.set(18, 0.26, -301.2)
    expect(land.getHudState().nearbyEvidence).toBeUndefined()

    // Standing inside the concealed stone chamber doorway/south half (z = -306.5) detects & collects on E
    controller.player.position.set(18, 0.26, -306.5)
    expect(land.getHudState().nearbyEvidence?.id).toBe(LAND_EVIDENCE_ID)
    pressed.add('interact')
    expect(land.consumeInteraction()).toEqual({ type: 'land-search', evidenceId: LAND_EVIDENCE_ID })
    expect(land.collectEvidence(LAND_EVIDENCE_ID)).toBe(true)
    expect(land.isMissionComplete()).toBe(true)

    land.dispose()
  })

  it('dispatches the final search only in range, respects input locks, and updates the next objective once', () => {
    const { land, controller, pressed, stateUpdates } = createLandHarness()
    expect(answerAllJudgmentStages(land)).toBe(true)
    for (const clue of LAND_CLUES) land.collectEvidence(clue.id)

    controller.player.position.set(18, 0.26, -301.2)
    pressed.add('interact')
    expect(land.consumeInteraction()).toBeUndefined()
    expect(land.isMissionComplete()).toBe(false)

    controller.player.position.set(18, 0.26, -306.5)
    land.setInputLocked(true)
    pressed.add('interact')
    expect(land.consumeInteraction()).toBeUndefined()
    land.setInputLocked(false)
    pressed.add('interact')
    expect(land.consumeInteraction()).toEqual({ type: 'land-search', evidenceId: LAND_EVIDENCE_ID })
    expect(land.collectEvidence(LAND_EVIDENCE_ID)).toBe(true)
    expect(land.collectEvidence(LAND_EVIDENCE_ID)).toBe(false)
    expect(land.getHudState().objective).toContain('عُثر على البردية المفقودة')
    expect(stateUpdates.filter(state => state.collected.includes(LAND_EVIDENCE_ID))).toHaveLength(1)

    land.dispose()
  })

  it('tracks active nextTarget from Maat scale through clues, concealed Papyrus, direct return route, and Archive Return Gateway', () => {
    const { land, controller } = createLandHarness()
    expect(land.getHudState().map?.nextTarget).toMatchObject({ kind: 'station', label: 'ميزان ماعت · قاعة الحساب' })

    expect(answerAllJudgmentStages(land)).toBe(true)
    expect(land.getHudState().map?.nextTarget).toMatchObject({ kind: 'evidence', label: 'الدليل 1 · حقل القصب' })

    land.collectEvidence(LAND_CLUE_IDS[0])
    expect(land.getHudState().map?.nextTarget).toMatchObject({ kind: 'evidence', label: 'الدليل 2 · حقل القصب' })

    land.collectEvidence(LAND_CLUE_IDS[1])
    expect(land.getHudState().map?.nextTarget).toMatchObject({ kind: 'evidence', label: 'الدليل 3 · حقل القصب' })

    land.collectEvidence(LAND_CLUE_IDS[2])
    expect(land.getHudState().map?.nextTarget).toMatchObject({ kind: 'evidence', label: 'مخبأ البردية المفقودة' })

    land.collectEvidence(LAND_EVIDENCE_ID)
    controller.player.position.set(18, 0.2, -305)
    expect(land.getHudState().map?.nextTarget).toMatchObject({ kind: 'gate', label: 'طريق العودة المباشر' })

    controller.player.position.set(0, 0, 17.2)
    expect(land.getHudState().map?.nextTarget).toMatchObject({ kind: 'gate', label: 'بوابة العودة للأرشيف' })

    land.dispose()
  })

  it('keeps LAND papyrus in player possession across reload, waits for its hand-flight animation, and preserves return progression', async () => {
    const { land, controller, stateUpdates } = createLandHarness()
    expect(answerAllJudgmentStages(land)).toBe(true)
    for (const clue of LAND_CLUES) land.collectEvidence(clue.id)

    const papyrus = land.scene.getObjectByName('LAND Missing Papyrus')
    expect(papyrus).toBeDefined()
    const startPos = papyrus!.position.clone()

    // Position player slightly offset from the pedestal so horizontal flight toward the hand is measurable
    controller.setPose(new THREE.Vector3(16.8, 0.26, -307.2), Math.PI * 0.25)
    const handTarget = new THREE.Vector3(
      controller.player.position.x + Math.sin(controller.playerYaw) * 0.45 + Math.cos(controller.playerYaw) * 0.24,
      controller.player.position.y + 1.18,
      controller.player.position.z + Math.cos(controller.playerYaw) * 0.45 - Math.sin(controller.playerYaw) * 0.24,
    )

    expect(land.collectEvidence(LAND_EVIDENCE_ID)).toBe(true)
    let animationFinished = false
    const animationComplete = land.waitForPapyrusCollectionAnimation().then(() => {
      animationFinished = true
    })
    expect(land.isEvidenceCollected(LAND_EVIDENCE_ID)).toBe(true)
    expect(land.isMissionComplete()).toBe(true)
    expect(land.getHudState().objective).toContain('عُثر على البردية المفقودة')
    expect(land.getHudState().objective).toContain('قاعة الأرشيف')
    expect(LAND_EVIDENCE.clue).toContain('في حوزتك')
    expect(LAND_EVIDENCE.clue).toContain('دون تسليمها لأي شخصية')

    // Mid-animation (~0.30s): papyrus moves horizontally toward the player hand instead of only rising vertically
    for (let i = 0; i < 6; i += 1) land.step(0.05)
    const midPos = papyrus!.position.clone()
    const startHorizDist = Math.hypot(startPos.x - handTarget.x, startPos.z - handTarget.z)
    const midHorizDist = Math.hypot(midPos.x - handTarget.x, midPos.z - handTarget.z)
    expect(midHorizDist).toBeLessThan(startHorizDist)
    expect(papyrus!.visible).toBe(true)
    expect(papyrus!.scale.x).toBeLessThan(1)
    expect(papyrus!.scale.x).toBeGreaterThan(0.28)
    await Promise.resolve()
    expect(animationFinished).toBe(false)

    // The information-panel gate remains pending until the papyrus reaches the player's hand.
    for (let i = 0; i < 8; i += 1) land.step(0.05)
    await animationComplete
    expect(animationFinished).toBe(true)
    expect(papyrus!.visible).toBe(false)

    // Simulate reload from saved snapshot
    const snapshot = stateUpdates[stateUpdates.length - 1]
    expect(snapshot.collected).toEqual([LAND_EVIDENCE_ID])
    land.dispose()

    const reloadedRenderer = {
      shadowMapSize: 256,
      maxAnisotropy: 2,
      render: vi.fn(),
      invalidateShadows: vi.fn(),
    } as unknown as Renderer
    const reloadedInput = {
      move: { x: 0, y: 0 },
      look: { x: 0, y: 0 },
      held: () => false,
      consume: () => false,
      takeLook: () => ({ x: 0, y: 0 }),
      unlockPointer: vi.fn(),
    } as unknown as Input
    const reloadedController = new ExplorerController(reloadedRenderer, reloadedInput)
    const reloaded = new LandWorld(reloadedRenderer, reloadedController, reloadedInput, {
      initialCollected: snapshot.collected,
      initialClues: snapshot.clues,
      initialJudgmentPassed: snapshot.judgmentPassed,
      initialMissionComplete: true,
    })
    reloaded.attachPlayer()
    expect(reloaded.isEvidenceCollected(LAND_EVIDENCE_ID)).toBe(true)
    expect(reloaded.isMissionComplete()).toBe(true)
    expect(reloaded.scene.getObjectByName('LAND Missing Papyrus')?.visible).toBe(false)
    reloadedController.player.position.set(18, 0.2, -305)
    expect(reloaded.getHudState().map?.nextTarget).toMatchObject({ kind: 'gate', label: 'طريق العودة المباشر' })
    reloadedController.player.position.set(0, 0, 17.2)
    expect(reloaded.getHudState().map?.nextTarget).toMatchObject({ kind: 'gate', label: 'بوابة العودة للأرشيف' })
    reloaded.dispose()
  })

  it('does not trigger a handover modal for land-seal-fragment in main.ts while preserving ECONOMY scribe-confirm handover', async () => {
    const fsModuleId: string = 'node:fs'
    const fs = (await import(/* @vite-ignore */ fsModuleId)) as {
      readFileSync(fileUrl: URL, encoding: 'utf8'): string
    }
    const mainSource = fs.readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
    expect(mainSource).not.toContain('pendingFollowupHandover')
    expect(mainSource).not.toContain('تسليم البردية المفقودة')
    expect(mainSource).not.toContain("record.id as string) === 'land-seal-fragment'")
    expect(mainSource).toContain("interaction.activityId === 'scribe-confirm'")
    expect(mainSource).toContain('اعتماد وتسليم سجل الزراعة المفقود')
    expect(mainSource).toContain('showHandoverModal(')
    expect(mainSource).toContain('await worlds.waitForPapyrusCollectionAnimation()')
    expect(mainSource.indexOf('await worlds.waitForPapyrusCollectionAnimation()'))
      .toBeLessThan(mainSource.indexOf('ui.showDiscovery(record,'))
  })
})
