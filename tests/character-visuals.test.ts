import * as THREE from 'three'
import { afterAll, describe, expect, it } from 'vitest'
import {
  buildStylizedScribe,
  buildStylizedSteward,
  createEconomyVisualResources,
  stepScribeRig,
  stepStewardRig,
  type ScribeAnimRig,
  type StewardAnimRig,
} from '../src/game/worlds/economy-visuals'
import {
  buildKingdomNpc,
  createKingdomVisualResources,
  stepKingdomNpcRig,
  type KingdomNpcRole,
} from '../src/game/worlds/kingdom-visuals'
import { buildFirstPersonArms, buildProceduralExplorer } from '../src/game/characters/explorer-model'
import { ExplorerController } from '../src/game/worlds/explorer-controller'
import type { Input } from '../src/engine/input'
import type { Renderer } from '../src/engine/renderer'
import type { WorldCollisionContext } from '../src/game/worlds/types'

const economyResources = createEconomyVisualResources(1)
const kingdomResources = createKingdomVisualResources(1)

afterAll(() => {
  economyResources.dispose()
  kingdomResources.dispose()
})

function expectReadableFace(character: { getObjectByName(name: string): { type?: string } | undefined }): void {
  const face = character.getObjectByName('Human face details')
  expect(face).toBeDefined()
  for (const feature of [
    'Face eyes',
    'Face irises',
    'Face pupils',
    'Face upper eyelids',
    'Face lower eyelids',
    'Face lash lines',
    'Face left brow',
    'Face right brow',
    'Face brows',
    'Face ears',
    'Face nose',
    'Face mouth',
  ]) {
    expect(character.getObjectByName(feature)).toBeDefined()
  }
  expect((character.getObjectByName('Face eyes') as { isInstancedMesh?: boolean } | undefined)?.isInstancedMesh).toBe(true)
  expect((character.getObjectByName('Face pupils') as { isInstancedMesh?: boolean } | undefined)?.isInstancedMesh).toBe(true)

  const eyes = character.getObjectByName('Face eyes') as THREE.InstancedMesh
  const eyeMatrix = new THREE.Matrix4()
  const eyePosition = new THREE.Vector3()
  const eyeRotation = new THREE.Quaternion()
  const eyeScale = new THREE.Vector3()
  eyes.getMatrixAt(0, eyeMatrix)
  eyeMatrix.decompose(eyePosition, eyeRotation, eyeScale)
  expect(eyeScale.x).toBeLessThan(0.025)
  expect(eyeScale.y).toBeLessThan(0.014)

  // Ensure arched eyebrows sit cleanly above eye level (guards against origin-relative scale bugs).
  for (const browName of ['Face left brow', 'Face right brow'] as const) {
    const brow = character.getObjectByName(browName) as THREE.Mesh
    brow.geometry.computeBoundingBox()
    expect(brow.geometry.boundingBox!.min.y).toBeGreaterThan(eyePosition.y + 0.012)
  }

  const pupils = character.getObjectByName('Face pupils') as THREE.InstancedMesh
  const pupilMatrix = new THREE.Matrix4()
  const pupilPosition = new THREE.Vector3()
  const pupilRotation = new THREE.Quaternion()
  const pupilScale = new THREE.Vector3()
  pupils.getMatrixAt(0, pupilMatrix)
  pupilMatrix.decompose(pupilPosition, pupilRotation, pupilScale)
  expect(pupilScale.x).toBeLessThan(0.007)
  expect(pupilScale.y).toBeLessThan(0.010)
}

describe('shared historical NPC face details', () => {
  it('adds a readable face to the Economy scribe and agriculture steward', () => {
    expectReadableFace(buildStylizedScribe(economyResources))
    expectReadableFace(buildStylizedSteward(economyResources))
  })

  it('adds a readable face to every Kingdom social-role character', () => {
    for (const role of ['pharaoh', 'vizier', 'craftsman', 'worker'] as const) {
      expectReadableFace(buildKingdomNpc(kingdomResources, role).root)
    }
  })
})

describe('upgraded procedural explorer character', () => {
  it('preserves every required animation pivot, riderHands, and boot child index contract', () => {
    const visual = new THREE.Group()
    const built = buildProceduralExplorer(visual)
    const { fallbackLimbs, riderHands } = built

    expect(visual.userData.fallbackLimbs).toBe(fallbackLimbs)
    expect(visual.userData.riderHands).toEqual(riderHands)
    expect(riderHands.leftHand).toBe(fallbackLimbs.leftHand)
    expect(riderHands.rightHand).toBe(fallbackLimbs.rightHand)

    for (const key of [
      'torsoPivot',
      'headPivot',
      'leftLeg',
      'rightLeg',
      'leftKnee',
      'rightKnee',
      'leftArm',
      'rightArm',
      'leftElbow',
      'rightElbow',
      'leftHand',
      'rightHand',
    ] as const) {
      expect(fallbackLimbs[key]).toBeDefined()
    }

    // Legacy donkey-riding tests inspect knee.children[2] as the boot anchor.
    expect(fallbackLimbs.leftKnee.children[2]?.name).toBe('explorer field boot')
    expect(fallbackLimbs.rightKnee.children[2]?.name).toBe('explorer field boot')

    // Forward axis (-Z), grounded soles (~0m), and realistic adult height (~1.75m).
    visual.updateMatrixWorld(true)
    const bounds = new THREE.Box3().setFromObject(visual)
    expect(bounds.min.y).toBeCloseTo(0, 2)
    expect(bounds.max.y).toBeGreaterThan(1.70)
    expect(bounds.max.y).toBeLessThan(1.88)

    // Verify upgraded layered parts and Chromebook-friendly triangle budget.
    for (const name of [
      'explorer sculpted head',
      'explorer left ear',
      'explorer right ear',
      'explorer nose',
      'explorer hair',
      'explorer scarf',
      'explorer field vest',
      'explorer backpack',
      'explorer left hand',
      'explorer right hand',
    ]) {
      expect(visual.getObjectByName(name)).toBeDefined()
    }

    let triangleCount = 0
    visual.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh || !mesh.geometry) return
      const index = mesh.geometry.index
      const pos = mesh.geometry.attributes.position
      triangleCount += index ? index.count / 3 : pos ? pos.count / 3 : 0
    })
    expect(triangleCount).toBeGreaterThan(2000)
    expect(triangleCount).toBeLessThan(20000)
  })
})

describe('first-person explorer arms and hands', () => {
  function makeController(overrides?: {
    move?: { x: number; y: number }
    sprint?: boolean
    jump?: boolean
    look?: { x: number; y: number }
  }) {
    const state = {
      move: overrides?.move ?? { x: 0, y: 0 },
      sprint: overrides?.sprint ?? false,
      jump: overrides?.jump ?? false,
      look: overrides?.look ?? { x: 0, y: 0 },
    }
    const input = {
      get move() { return state.move },
      takeLook: () => {
        const out = { ...state.look }
        state.look = { x: 0, y: 0 }
        return out
      },
      held: (action: string) => action === 'sprint' && state.sprint,
      consume: (action: string) => {
        if (action === 'jump' && state.jump) {
          state.jump = false
          return true
        }
        return false
      },
    } as unknown as Input
    const renderer = { invalidateShadows: () => {} } as unknown as Renderer
    const controller = new ExplorerController(renderer, input)
    const context: WorldCollisionContext = {
      colliders: [],
      bounds: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 },
      cameraBounds: { minX: -20, maxX: 20, minZ: -20, maxZ: 20, minY: -2, maxY: 20 },
    }
    return { controller, context, state }
  }

  it('creates both arms and hands attached to the camera and shares explorer materials', () => {
    const { controller } = makeController()
    const visual = new THREE.Group()
    const built = buildProceduralExplorer(visual)
    controller.applyExplorerMaterials(built.materials)

    expect(controller.firstPersonView.parent).toBe(controller.camera)
    for (const name of [
      'fp left arm',
      'fp right arm',
      'fp left sleeve',
      'fp right sleeve',
      'fp left rolled cuff',
      'fp right rolled cuff',
      'fp left forearm',
      'fp right forearm',
      'fp left hand',
      'fp right hand',
      'fp left thumb',
      'fp right thumb',
      'fp wrist watch strap',
    ]) {
      expect(controller.firstPersonView.getObjectByName(name)).toBeDefined()
    }
    for (const side of ['fp left', 'fp right']) {
      for (let i = 1; i <= 4; i += 1) {
        expect(controller.firstPersonView.getObjectByName(`${side} finger ${i}`)).toBeDefined()
      }
    }

    const leftForearm = controller.firstPersonView.getObjectByName('fp left forearm') as THREE.Mesh
    const rightSleeve = controller.firstPersonView.getObjectByName('fp right sleeve') as THREE.Mesh
    expect(leftForearm.material).toBe(built.materials.skinMat)
    expect(rightSleeve.material).toBe(built.materials.shirtMat)

    // Attach/detach keeps the camera in the active scene so camera-space arms render everywhere.
    const scene = new THREE.Scene()
    controller.attachTo(scene)
    expect(controller.camera.parent).toBe(scene)
    controller.detach()
    expect(controller.camera.parent).toBeNull()

    // Ensure geometry stays strictly clear of camera.near (0.1) in camera space.
    controller.camera.updateMatrixWorld(true)
    const camInv = controller.camera.matrixWorld.clone().invert()
    const bounds = new THREE.Box3().setFromObject(controller.firstPersonView).applyMatrix4(camInv)
    expect(bounds.max.z).toBeLessThan(-controller.camera.near)

    // Standalone default pose separates left and right arms cleanly along X.
    const standalone = buildFirstPersonArms(built.materials)
    expect(standalone.leftArm.position.x).toBeLessThan(-0.1)
    expect(standalone.rightArm.position.x).toBeGreaterThan(0.1)
  })

  it('controls visibility cleanly across camera mode, mounting, dismounting, and suppression', () => {
    const { controller } = makeController()
    expect(controller.cameraMode).toBe('first')
    expect(controller.firstPersonView.visible).toBe(true)

    controller.setCameraMode('third')
    expect(controller.firstPersonView.visible).toBe(false)

    controller.setCameraMode('first')
    expect(controller.firstPersonView.visible).toBe(true)

    controller.setMountedMode(true, 'boat')
    expect(controller.firstPersonView.visible).toBe(false)

    controller.setMountedMode(false)
    expect(controller.firstPersonView.visible).toBe(true)

    controller.setMountedMode(true, 'donkeys')
    expect(controller.firstPersonView.visible).toBe(false)

    // Dismounting while in third-person must keep first-person arms hidden.
    controller.setCameraMode('third')
    controller.setMountedMode(false)
    expect(controller.firstPersonView.visible).toBe(false)

    controller.setCameraMode('first')
    controller.setFirstPersonArmsSuppressed(true)
    expect(controller.firstPersonView.visible).toBe(false)
    controller.setFirstPersonArmsSuppressed(false)
    expect(controller.firstPersonView.visible).toBe(true)
  })

  it('animates breathing, walking, sprinting, jumping, landing, and adapts to aspect ratio', () => {
    const { controller, context, state } = makeController()
    controller.camera.aspect = 1.6
    controller.step(0.016, context)
    const idleZ0 = controller.firstPersonArms.leftArm.position.z
    const wideX = Math.abs(controller.firstPersonArms.rightArm.position.x)

    // Narrower portrait aspect pulls arms inward proportionally.
    controller.camera.aspect = 0.75
    controller.step(0.016, context)
    const narrowX = Math.abs(controller.firstPersonArms.rightArm.position.x)
    expect(narrowX).toBeLessThan(wideX)

    controller.camera.aspect = 1.6
    // Idle breathing produces gentle vertical motion without snapping.
    const idleY0 = controller.firstPersonArms.leftArm.position.y
    for (let i = 0; i < 30; i += 1) controller.step(0.03, context)
    expect(Math.abs(controller.firstPersonArms.leftArm.position.y - idleY0)).toBeGreaterThan(0.0005)
    expect(Math.abs(controller.firstPersonArms.leftArm.position.y - idleY0)).toBeLessThan(0.02)

    // Walking moves arms smoothly along Z opposite each other.
    state.move = { x: 0, y: 1 }
    let maxWalkDeltaZ = 0
    for (let i = 0; i < 20; i += 1) {
      controller.step(0.03, context)
      maxWalkDeltaZ = Math.max(maxWalkDeltaZ, Math.abs(controller.firstPersonArms.leftArm.position.z - idleZ0))
    }
    expect(maxWalkDeltaZ).toBeGreaterThan(0.004)

    // Sprinting increases controlled arm swing relative to walking.
    state.sprint = true
    let maxSprintDeltaZ = 0
    for (let i = 0; i < 20; i += 1) {
      controller.step(0.03, context)
      maxSprintDeltaZ = Math.max(maxSprintDeltaZ, Math.abs(controller.firstPersonArms.leftArm.position.z - idleZ0))
    }
    expect(maxSprintDeltaZ).toBeGreaterThan(maxWalkDeltaZ)

    // Jumping lifts/pitches arms and landing triggers a smooth bounded downward dip.
    state.move = { x: 0, y: 0 }
    state.sprint = false
    state.jump = true
    controller.step(0.03, context)
    expect(controller.groundedState).toBe(false)
    for (let i = 0; i < 35 && !controller.groundedState; i += 1) {
      controller.step(0.03, context)
    }
    expect(controller.groundedState).toBe(true)
    const afterLandY = controller.firstPersonArms.leftArm.position.y
    controller.step(0.04, context)
    expect(Math.abs(controller.firstPersonArms.leftArm.position.y - afterLandY)).toBeLessThan(0.04)
  })
})

describe('upgraded Economy ancient Egyptian NPCs', () => {
  function countTriangles(root: THREE.Object3D): number {
    let total = 0
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh || !mesh.geometry) return
      const index = mesh.geometry.index
      const pos = mesh.geometry.attributes.position
      total += index ? index.count / 3 : pos ? pos.count / 3 : 0
    })
    return total
  }

  it('builds a detailed Village Scribe with preserved rig pivots, props, grounding, and writing/examining/handover motion', () => {
    const scribe = buildStylizedScribe(economyResources)
    const scribeAgain = buildStylizedScribe(economyResources)
    const rig = scribe.userData.rig as ScribeAnimRig

    expect(rig).toBeDefined()
    expect(rig.root).toBe(scribe)
    expect(rig.torsoPivot.position.y).toBeCloseTo(1.02, 3)
    expect(rig.headPivot.position.y).toBeCloseTo(0.65, 3)
    expect(rig.leftArmPivot.position.y).toBeCloseTo(0.46, 3)
    expect(rig.rightArmPivot.position.y).toBeCloseTo(0.46, 3)
    expect(rig.leftArmPivot.position.x).toBeCloseTo(-0.25, 3)
    expect(rig.rightArmPivot.position.x).toBeCloseTo(0.25, 3)

    expectReadableFace(scribe)
    for (const part of [
      'scribe sculpted head',
      'scribe braided Egyptian wig',
      'scribe pleated shendyt kilt',
      'scribe lapis waist sash',
      'scribe lapis kilt apron',
      'scribe pleated linen tunic',
      'scribe diagonal lapis sash',
      'scribe usekh beaded collar',
      'scribe left hand',
      'scribe right hand',
      'scribe wooden palette',
      'scribe reed stylus',
    ]) {
      expect(scribe.getObjectByName(part)).toBeDefined()
    }

    // Shared palette materials keep draw overhead minimal across instances.
    const tunicA = scribe.getObjectByName('scribe pleated linen tunic') as THREE.Mesh
    const tunicB = scribeAgain.getObjectByName('scribe pleated linen tunic') as THREE.Mesh
    expect(tunicA.material).toBe(tunicB.material)

    // Grounded reed mat base and believable adult height within Chromebook polygon budget.
    scribe.updateMatrixWorld(true)
    const bounds = new THREE.Box3().setFromObject(scribe)
    expect(bounds.min.y).toBeCloseTo(0, 2)
    expect(bounds.max.y).toBeGreaterThan(1.85)
    expect(bounds.max.y).toBeLessThan(2.08)

    const tris = countTriangles(scribe)
    expect(tris).toBeGreaterThan(2000)
    expect(tris).toBeLessThan(18000)

    // Idle writing, examining, and handover poses remain responsive on preserved pivots.
    stepScribeRig(rig, 1.2, 0.08, 10, false, 0.5, false)
    const idleRightX = rig.rightArmPivot.rotation.x
    stepScribeRig(rig, 1.6, 0.08, 10, false, 0.5, false)
    expect(rig.rightArmPivot.rotation.x).not.toBeCloseTo(idleRightX, 3)

    for (let i = 0; i < 25; i += 1) stepScribeRig(rig, 2 + i * 0.05, 0.05, 2, false, 0.5, true)
    expect(rig.examineBlend).toBeGreaterThan(0.8)
    expect(rig.leftArmPivot.rotation.x).toBeLessThan(-0.2)

    for (let i = 0; i < 25; i += 1) stepScribeRig(rig, 4 + i * 0.05, 0.05, 2, true, 0.6, false)
    expect(rig.handoverBlend).toBeGreaterThan(0.8)
    expect(rig.headPivot.rotation.y).toBeCloseTo(0.6, 1)
  })

  it('builds a detailed Agricultural Steward with preserved rig pivots, map, staff, and speaking gestures', () => {
    const steward = buildStylizedSteward(economyResources)
    const rig = steward.userData.rig as StewardAnimRig

    expect(rig).toBeDefined()
    expect(rig.root).toBe(steward)
    expect(rig.torsoPivot.position.y).toBeCloseTo(1.02, 3)
    expect(rig.headPivot.position.y).toBeCloseTo(0.66, 3)
    expect(rig.leftArmPivot.position.x).toBeCloseTo(-0.25, 3)
    expect(rig.rightArmPivot.position.x).toBeCloseTo(0.25, 3)

    expectReadableFace(steward)
    for (const part of [
      'steward sculpted head',
      'steward braided Egyptian wig',
      'steward pleated under-robe',
      'steward crimson robe hem',
      'steward front teal tabard',
      'steward Nile-teal over-tunic',
      'steward usekh beaded collar',
      'steward left inner linen sleeve',
      'steward right inner linen sleeve',
      'steward left hand',
      'steward right hand',
      'steward rolled agriculture map',
      'steward bronze-tipped measuring staff',
    ]) {
      expect(steward.getObjectByName(part)).toBeDefined()
    }

    // Rolled map stays inside leftArmPivot and measuring staff stays inside rightArmPivot.
    expect(steward.getObjectByName('steward rolled agriculture map')?.parent).toBe(rig.leftArmPivot)
    expect(steward.getObjectByName('steward bronze-tipped measuring staff')?.parent).toBe(rig.rightArmPivot)

    steward.updateMatrixWorld(true)
    const bounds = new THREE.Box3().setFromObject(steward)
    expect(bounds.min.y).toBeCloseTo(0, 2)
    expect(bounds.max.y).toBeGreaterThan(1.85)
    expect(bounds.max.y).toBeLessThan(2.12)

    const tris = countTriangles(steward)
    expect(tris).toBeGreaterThan(2000)
    expect(tris).toBeLessThan(18000)

    // Speaking lifts map slightly and raises staff arm in explanation gesture.
    stepStewardRig(rig, 1.0, 0.05, 10, false, 0.65)
    const idleLeftX = rig.leftArmPivot.rotation.x
    const idleRightX = rig.rightArmPivot.rotation.x
    for (let i = 0; i < 30; i += 1) stepStewardRig(rig, 2 + i * 0.05, 0.05, 2, true, 0.65)
    expect(rig.speakBlend).toBeGreaterThan(0.8)
    expect(rig.leftArmPivot.rotation.x).toBeLessThan(idleLeftX - 0.1)
    expect(rig.rightArmPivot.rotation.x).toBeLessThan(idleRightX - 0.15)
    expect(rig.headPivot.rotation.y).toBeCloseTo(0.65, 1)
  })
})

describe('upgraded KINGDOM ancient Egyptian NPCs', () => {
  function countTriangles(root: THREE.Object3D): number {
    let total = 0
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh || !mesh.geometry) return
      const index = mesh.geometry.index
      const pos = mesh.geometry.attributes.position
      total += index ? index.count / 3 : pos ? pos.count / 3 : 0
    })
    return total
  }

  const roleSpecs: ReadonlyArray<{
    role: KingdomNpcRole
    parts: readonly string[]
    leftProp: string
    rightProp: string
    minHeight: number
    maxHeight: number
  }> = [
    {
      role: 'pharaoh',
      parts: [
        'pharaoh sculpted head',
        'pharaoh nemes headdress',
        'pharaoh uraeus',
        'pharaoh ceremonial beard',
        'pharaoh royal shendyt kilt',
        'pharaoh royal apron',
        'pharaoh usekh collar',
        'pharaoh left hand',
        'pharaoh right hand',
      ],
      leftProp: 'pharaoh left hand',
      rightProp: 'pharaoh royal crook',
      minHeight: 1.92,
      maxHeight: 2.22,
    },
    {
      role: 'vizier',
      parts: [
        'vizier sculpted head',
        'vizier official cap',
        'vizier pleated robe',
        'vizier official collar',
        'vizier badge of office',
        'vizier left hand',
        'vizier right hand',
      ],
      leftProp: 'vizier official staff',
      rightProp: 'vizier papyrus register',
      minHeight: 1.88,
      maxHeight: 2.15,
    },
    {
      role: 'craftsman',
      parts: [
        'craftsman sculpted head',
        'craftsman workman hair',
        'craftsman linen kilt',
        'craftsman leather apron',
        'craftsman muscular torso',
        'craftsman left hand',
        'craftsman right hand',
      ],
      leftProp: 'craftsman bronze trowel',
      rightProp: 'craftsman wooden mallet',
      minHeight: 1.86,
      maxHeight: 2.10,
    },
    {
      role: 'worker',
      parts: [
        'worker sculpted head',
        'worker cropped hair',
        'worker linen wrap',
        'worker work sash',
        'worker lean torso',
        'worker left hand',
        'worker right hand',
      ],
      leftProp: 'worker weaving shuttle',
      rightProp: 'worker yarn spool',
      minHeight: 1.86,
      maxHeight: 2.10,
    },
  ]

  it('builds all four roles with sculpted anatomy, readable faces, garments, grounded bounds, attached props, and efficient budgets', () => {
    for (const spec of roleSpecs) {
      const rig = buildKingdomNpc(kingdomResources, spec.role)
      expect(rig.role).toBe(spec.role)
      expect(rig.root.name).toBe(`Kingdom NPC — ${spec.role}`)
      expect(rig.torsoPivot.position.y).toBeCloseTo(1.02, 3)
      expect(rig.headPivot.position.y).toBeCloseTo(0.65, 3)
      expect(rig.leftArmPivot.position.x).toBeCloseTo(-0.200, 3)
      expect(rig.rightArmPivot.position.x).toBeCloseTo(0.200, 3)

      expectReadableFace(rig.root)
      for (const name of spec.parts) {
        expect(rig.root.getObjectByName(name), `${spec.role} missing ${name}`).toBeDefined()
      }
      expect(rig.root.getObjectByName(spec.leftProp)?.parent).toBe(rig.leftArmPivot)
      expect(rig.root.getObjectByName(spec.rightProp)?.parent).toBe(rig.rightArmPivot)

      rig.root.updateMatrixWorld(true)
      const bounds = new THREE.Box3().setFromObject(rig.root)
      expect(bounds.min.y).toBeCloseTo(0, 2)
      expect(bounds.max.y).toBeGreaterThan(spec.minHeight)
      expect(bounds.max.y).toBeLessThan(spec.maxHeight)

      const tris = countTriangles(rig.root)
      expect(tris).toBeGreaterThan(2000)
      expect(tris).toBeLessThan(18000)
    }

    // Repeated calls share cached materials on the same KingdomVisualResources instance.
    const pharaohA = buildKingdomNpc(kingdomResources, 'pharaoh')
    const pharaohB = buildKingdomNpc(kingdomResources, 'pharaoh')
    const nemesA = pharaohA.root.getObjectByName('pharaoh nemes crown') as THREE.Mesh
    const nemesB = pharaohB.root.getObjectByName('pharaoh nemes crown') as THREE.Mesh
    expect(nemesA.material).toBe(nemesB.material)
  })

  it('preserves smooth idle, attentive, and role-specific animations across all four roles', () => {
    const far = new THREE.Vector3(0, 0, 12)
    const near = new THREE.Vector3(0, 0, 2.2)

    const vizier = buildKingdomNpc(kingdomResources, 'vizier')
    stepKingdomNpcRig(vizier, 1.0, 0.05, far)
    const vizierIdleHeadX = vizier.headPivot.rotation.x
    for (let i = 0; i < 30; i += 1) stepKingdomNpcRig(vizier, 2 + i * 0.05, 0.05, near)
    expect(vizier.attentiveBlend).toBeGreaterThan(0.8)
    expect(vizier.headPivot.rotation.x).toBeLessThan(vizierIdleHeadX - 0.08)

    const craftsman = buildKingdomNpc(kingdomResources, 'craftsman')
    stepKingdomNpcRig(craftsman, 0.2, 0.05, far)
    const craftRightA = craftsman.rightArmPivot.rotation.x
    stepKingdomNpcRig(craftsman, 0.8, 0.05, far)
    expect(craftsman.rightArmPivot.rotation.x).not.toBeCloseTo(craftRightA, 3)

    const worker = buildKingdomNpc(kingdomResources, 'worker')
    stepKingdomNpcRig(worker, 0.4, 0.05, far)
    const workerLeftA = worker.leftArmPivot.rotation.x
    stepKingdomNpcRig(worker, 1.1, 0.05, far)
    expect(worker.leftArmPivot.rotation.x).not.toBeCloseTo(workerLeftA, 3)

    const pharaoh = buildKingdomNpc(kingdomResources, 'pharaoh')
    stepKingdomNpcRig(pharaoh, 1.0, 0.05, far)
    const pharaohIdleTorsoY = pharaoh.torsoPivot.position.y
    stepKingdomNpcRig(pharaoh, 2.4, 0.05, far)
    expect(pharaoh.torsoPivot.position.y).not.toBeCloseTo(pharaohIdleTorsoY, 4)
  })
})


