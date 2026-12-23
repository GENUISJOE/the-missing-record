import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { BoxCollider } from '../../archive/types'
import type { LandMaterials } from './materials'
import {
  ASSESSORS_OF_MAAT,
  LAND_CLUES,
  LAND_EVIDENCE_RECORD,
  makeSlopedRampMesh,
  type AssessorIconography,
  type JudgmentFocus,
  type LandBuildContext,
} from './types'

export type ScaleMood = 'idle' | 'tilted' | 'weighing' | 'balanced'

function makeBox(w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
  m.position.set(x, y, z)
  return m
}

function addWall(
  ctx: LandBuildContext,
  parent: THREE.Group,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  minY = 0,
): THREE.Mesh {
  const m = makeBox(w, h, d, x, y, z, mat)
  parent.add(m)
  ctx.addCollider(x, z, w * 0.5, d * 0.5, { minY, maxY: minY + h })
  return m
}

function mergeNonIndexedParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepped: THREE.BufferGeometry[] = []
  for (const g of parts) {
    const clean = g.index ? g.toNonIndexed() : g.clone()
    if (!clean.attributes.normal) clean.computeVertexNormals()
    if (!clean.attributes.uv) {
      const count = clean.attributes.position.count
      clean.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2))
    }
    prepped.push(clean)
    g.dispose()
  }
  const merged = mergeGeometries(prepped, false)
  for (const g of prepped) g.dispose()
  return merged ?? new THREE.BoxGeometry(0.4, 0.4, 0.4)
}

function createExtrudedPart(
  points: Array<[number, number]>,
  depth: number,
  bevelThickness = 0.014,
  bevelSize = 0.012,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape()
  points.forEach(([x, y], idx) => {
    if (idx === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  })
  shape.closePath()
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 8,
  })
  geo.translate(0, 0, -depth * 0.5)
  return geo
}

function buildHeartVesselGeometry(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.11, 0.0),
    new THREE.Vector2(0.19, 0.09),
    new THREE.Vector2(0.24, 0.22),
    new THREE.Vector2(0.21, 0.37),
    new THREE.Vector2(0.11, 0.45),
    new THREE.Vector2(0.16, 0.52),
    new THREE.Vector2(0.08, 0.52),
    new THREE.Vector2(0.075, 0.4),
  ]
  return new THREE.LatheGeometry(pts, 16)
}

function buildCurvedFeatherGeometry(height = 0.72, width = 0.2, depth = 0.04): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape()
  shape.moveTo(0, 0)
  shape.quadraticCurveTo(width * 0.65, height * 0.25, width * 0.75, height * 0.62)
  shape.quadraticCurveTo(width * 0.85, height * 0.94, 0.06, height)
  shape.quadraticCurveTo(-width * 0.35, height * 0.95, -width * 0.28, height * 0.62)
  shape.quadraticCurveTo(-width * 0.2, height * 0.22, -0.02, 0)
  shape.closePath()
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
    curveSegments: 10,
  })
  geo.translate(0, 0, -depth * 0.5)
  return geo
}

function buildScalePanDishGeometry(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.22, 0.01),
    new THREE.Vector2(0.42, 0.055),
    new THREE.Vector2(0.54, 0.13),
    new THREE.Vector2(0.51, 0.155),
    new THREE.Vector2(0.39, 0.085),
    new THREE.Vector2(0.0, 0.03),
  ]
  return new THREE.LatheGeometry(pts, 20)
}

function buildChamberJarGeometry(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.15, 0.0),
    new THREE.Vector2(0.25, 0.22),
    new THREE.Vector2(0.29, 0.49),
    new THREE.Vector2(0.14, 0.7),
    new THREE.Vector2(0.2, 0.8),
    new THREE.Vector2(0.11, 0.8),
  ]
  return new THREE.LatheGeometry(pts, 16)
}

function buildBrazierGeometry(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.26, 0.0),
    new THREE.Vector2(0.2, 0.12),
    new THREE.Vector2(0.11, 0.24),
    new THREE.Vector2(0.09, 0.78),
    new THREE.Vector2(0.16, 0.92),
    new THREE.Vector2(0.32, 1.08),
    new THREE.Vector2(0.34, 1.15),
    new THREE.Vector2(0.27, 1.16),
    new THREE.Vector2(0.18, 1.03),
    new THREE.Vector2(0.0, 1.0),
  ]
  return new THREE.LatheGeometry(pts, 16)
}

function buildWingedSunDisk(mats: LandMaterials, span = 2.6): THREE.Group {
  const g = new THREE.Group()
  const disk = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), mats.gold)
  disk.scale.set(1, 1, 0.45)
  g.add(disk)
  const half = span * 0.5
  const wingShape = createExtrudedPart([
    [0.2, 0.1],
    [half, 0.24],
    [half * 0.92, -0.02],
    [half * 0.55, -0.14],
    [0.18, -0.06],
  ], 0.08)
  const wingR = new THREE.Mesh(wingShape, mats.turquoiseMaat)
  const wingL = new THREE.Mesh(wingShape, mats.turquoiseMaat)
  wingL.scale.x = -1
  g.add(wingR, wingL)
  return g
}

/**
 * Builds shared merged geometries for the 42 physical 3D seated Assessors of Ma'at.
 * Each of the 42 individual judge Groups gets its own head iconography + Ma'at feather.
 */
function createAssessorTemplateLibrary(mats: LandMaterials): Map<AssessorIconography, {
  shroudGeo: THREE.BufferGeometry
  accentGeo: THREE.BufferGeometry
  featherGeo: THREE.BufferGeometry
}> {
  const lib = new Map<AssessorIconography, {
    shroudGeo: THREE.BufferGeometry
    accentGeo: THREE.BufferGeometry
    featherGeo: THREE.BufferGeometry
  }>()

  const variants: AssessorIconography[] = ['human', 'jackal', 'hawk', 'ibis', 'ram', 'uraeus']
  const featherBase = buildCurvedFeatherGeometry(0.42, 0.11, 0.026)
  featherBase.translate(0, 1.28, -0.02)

  for (const variant of variants) {
    const shroudParts: THREE.BufferGeometry[] = []
    const accentParts: THREE.BufferGeometry[] = []

    // Seated lower cube/throne wrap + knees
    const seatWrap = new THREE.BoxGeometry(0.44, 0.48, 0.42)
    seatWrap.translate(0, 0.24, 0.06)
    shroudParts.push(seatWrap)

    // Torso mummiform cloak
    const torso = new THREE.CylinderGeometry(0.16, 0.22, 0.58, 10)
    torso.translate(0, 0.72, -0.04)
    shroudParts.push(torso)

    // Folded arms holding crossed chest
    const arms = new THREE.BoxGeometry(0.36, 0.12, 0.14)
    arms.translate(0, 0.76, 0.11)
    shroudParts.push(arms)

    // Head cranium base
    const head = new THREE.SphereGeometry(0.125, 10, 8)
    head.translate(0, 1.13, 0.0)

    // Iconic tripartite wig lappets on left & right shoulders
    for (const sx of [-1, 1]) {
      const lappet = new THREE.BoxGeometry(0.065, 0.28, 0.1)
      lappet.translate(sx * 0.125, 0.99, 0.04)
      accentParts.push(lappet)
    }
    // Wesekh chest collar
    const collar = new THREE.TorusGeometry(0.155, 0.036, 6, 12)
    collar.rotateX(Math.PI / 2)
    collar.translate(0, 0.98, 0.0)
    accentParts.push(collar)

    // Distinct deity-specific cranial features facing +Z
    if (variant === 'human') {
      shroudParts.push(head)
      const beard = new THREE.CylinderGeometry(0.018, 0.026, 0.16, 6)
      beard.rotateX(-0.2)
      beard.translate(0, 1.0, 0.12)
      accentParts.push(beard)
    } else if (variant === 'jackal') {
      accentParts.push(head)
      const snout = new THREE.BoxGeometry(0.09, 0.08, 0.22)
      snout.translate(0, 1.1, 0.15)
      accentParts.push(snout)
      for (const sx of [-1, 1]) {
        const ear = new THREE.ConeGeometry(0.038, 0.2, 5)
        ear.translate(sx * 0.065, 1.31, -0.02)
        accentParts.push(ear)
      }
    } else if (variant === 'hawk') {
      shroudParts.push(head)
      const beak = new THREE.ConeGeometry(0.045, 0.14, 6)
      beak.rotateX(Math.PI * 0.56)
      beak.translate(0, 1.11, 0.15)
      accentParts.push(beak)
    } else if (variant === 'ibis') {
      shroudParts.push(head)
      const beakCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 1.13, 0.1),
        new THREE.Vector3(0, 1.11, 0.22),
        new THREE.Vector3(0, 1.02, 0.3),
      ])
      const beak = new THREE.TubeGeometry(beakCurve, 6, 0.022, 6, false)
      accentParts.push(beak)
    } else if (variant === 'ram') {
      shroudParts.push(head)
      const muzzle = new THREE.BoxGeometry(0.09, 0.09, 0.16)
      muzzle.translate(0, 1.1, 0.13)
      shroudParts.push(muzzle)
      for (const sx of [-1, 1]) {
        const horn = new THREE.TorusGeometry(0.09, 0.022, 6, 10, Math.PI * 1.25)
        horn.rotateY(sx * 0.35)
        horn.translate(sx * 0.12, 1.19, 0.01)
        accentParts.push(horn)
      }
    } else {
      // Uraeus / cobra-hooded assessor
      shroudParts.push(head)
      const hood = createExtrudedPart([
        [-0.17, 0.0],
        [-0.19, 0.18],
        [0, 0.3],
        [0.19, 0.18],
        [0.17, 0.0],
      ], 0.05)
      hood.translate(0, 1.0, -0.03)
      accentParts.push(hood)
      const snout = new THREE.BoxGeometry(0.08, 0.06, 0.14)
      snout.translate(0, 1.13, 0.13)
      accentParts.push(snout)
    }

    lib.set(variant, {
      shroudGeo: mergeNonIndexedParts(shroudParts),
      accentGeo: mergeNonIndexedParts(accentParts),
      featherGeo: featherBase.clone(),
    })
  }
  featherBase.dispose()
  void mats
  return lib
}

function buildAnubisFigure(mats: LandMaterials): { group: THREE.Group; armRig: THREE.Group } {
  const fig = new THREE.Group()
  fig.name = 'Figure Anubis'

  // Contoured basalt plinth & stepped golden dado rim
  fig.add(makeBox(1.05, 0.16, 1.05, 0, 0.08, 0, mats.basalt))
  fig.add(makeBox(0.92, 0.05, 0.92, 0, 0.18, 0, mats.gold))

  // Striding legs & sculpted sandaled feet (+Z front)
  for (const [sx, sz, rotX] of [[-0.14, 0.12, -0.18], [0.14, -0.1, 0.16]] as Array<[number, number, number]>) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.062, 0.62, 10), mats.blackGranite)
    leg.position.set(sx, 0.45, sz)
    leg.rotation.x = rotX
    fig.add(leg)
    const foot = makeBox(0.11, 0.08, 0.24, sx, 0.24, sz + 0.09, mats.blackGranite)
    fig.add(foot)
  }

  // Pleated shendyt linen kilt + ceremonial gold front apron
  const kilt = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.29, 0.46, 12), mats.casingLimestone)
  kilt.position.set(0, 0.8, 0)
  fig.add(kilt)
  const apron = createExtrudedPart([[-0.1, 0], [0.1, 0], [0.08, 0.42], [-0.08, 0.42]], 0.05)
  const apronMesh = new THREE.Mesh(apron, mats.gold)
  apronMesh.position.set(0, 0.62, 0.23)
  fig.add(apronMesh)

  // Sculpted torso (`LatheGeometry`)
  const torsoPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.18, 0.0),
    new THREE.Vector2(0.2, 0.22),
    new THREE.Vector2(0.26, 0.48),
    new THREE.Vector2(0.23, 0.56),
    new THREE.Vector2(0.11, 0.6),
  ]
  const torso = new THREE.Mesh(new THREE.LatheGeometry(torsoPts, 14), mats.blackGranite)
  torso.position.set(0, 1.0, 0)
  fig.add(torso)

  // Layered Wesekh Collar (Gold & Turquoise)
  const collarOuter = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.05, 8, 16), mats.gold)
  collarOuter.rotation.x = Math.PI / 2
  collarOuter.position.set(0, 1.5, 0)
  const collarInner = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.032, 8, 16), mats.turquoiseMaat)
  collarInner.rotation.x = Math.PI / 2
  collarInner.position.set(0, 1.53, 0)
  fig.add(collarOuter, collarInner)

  // Tripartite Nemes-like Lappets
  for (const sx of [-1, 1]) {
    const lappet = createExtrudedPart([[-0.06, 0], [0.06, 0], [0.05, 0.36], [-0.05, 0.36]], 0.09)
    const lappetMesh = new THREE.Mesh(lappet, mats.lapis)
    lappetMesh.position.set(sx * 0.17, 1.38, 0.08)
    fig.add(lappetMesh)
  }

  // Sculpted Jackal Head + Tapered Muzzle + Tall Swept-Back Ears (+Z front)
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 10), mats.blackGranite)
  cranium.position.set(0, 1.72, 0.01)
  fig.add(cranium)

  const muzzleGeo = createExtrudedPart([
    [0.02, 0.0],
    [0.32, 0.03],
    [0.36, 0.09],
    [0.14, 0.15],
    [0.0, 0.16],
  ], 0.115)
  muzzleGeo.rotateY(-Math.PI / 2)
  const muzzle = new THREE.Mesh(muzzleGeo, mats.blackGranite)
  muzzle.position.set(0, 1.63, 0.08)
  fig.add(muzzle)

  for (const side of [-1, 1]) {
    const earGeo = createExtrudedPart([[-0.055, 0], [0.055, 0], [0.015, 0.35], [-0.02, 0.35]], 0.035)
    const ear = new THREE.Mesh(earGeo, mats.blackGranite)
    ear.position.set(side * 0.095, 1.84, -0.03)
    ear.rotation.z = -side * 0.11
    ear.rotation.x = -0.14
    fig.add(ear)
  }

  // Articulated arm rig tending the scale beam/pan + Ankh in left hand
  const armRig = new THREE.Group()
  armRig.position.set(0, 1.44, 0.04)
  for (const side of [-1, 1]) {
    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.05, 0.34, 8), mats.blackGranite)
    upperArm.position.set(side * 0.25, -0.06, 0.14)
    upperArm.rotation.x = -Math.PI * 0.34
    const foreArm = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.32, 8), mats.blackGranite)
    foreArm.position.set(side * 0.22, -0.12, 0.39)
    foreArm.rotation.x = -Math.PI * 0.45
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.016, 6, 10), mats.gold)
    cuff.position.set(side * 0.22, -0.11, 0.48)
    armRig.add(upperArm, foreArm, cuff)
  }
  const ankhLoop = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.016, 6, 12), mats.gold)
  ankhLoop.position.set(-0.22, -0.1, 0.55)
  const ankhBar = makeBox(0.14, 0.026, 0.026, -0.22, -0.17, 0.55, mats.gold)
  const ankhStem = makeBox(0.026, 0.16, 0.026, -0.22, -0.25, 0.55, mats.gold)
  armRig.add(ankhLoop, ankhBar, ankhStem)
  fig.add(armRig)

  return { group: fig, armRig }
}

function buildMaatFigure(mats: LandMaterials): { group: THREE.Group; crownFeather: THREE.Mesh } {
  const fig = new THREE.Group()
  fig.name = 'Figure Maat'

  fig.add(makeBox(1.15, 0.16, 0.95, 0, 0.08, 0, mats.basalt))
  fig.add(makeBox(0.98, 0.06, 0.82, 0, 0.19, 0, mats.turquoiseMaat))

  // Fitted royal linen sheath gown (`LatheGeometry`)
  const gownPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.24, 0.0),
    new THREE.Vector2(0.21, 0.38),
    new THREE.Vector2(0.17, 0.82),
    new THREE.Vector2(0.21, 1.15),
    new THREE.Vector2(0.17, 1.32),
    new THREE.Vector2(0.09, 1.38),
  ]
  const gown = new THREE.Mesh(new THREE.LatheGeometry(gownPts, 16), mats.casingLimestone)
  gown.position.set(0, 0.22, 0)
  fig.add(gown)

  // Golden girdle sash
  const sash = makeBox(0.22, 0.45, 0.06, 0, 0.8, 0.18, mats.gold)
  fig.add(sash)

  // Layered Wesekh Collar
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.048, 8, 16), mats.gold)
  collar.rotation.x = Math.PI / 2
  collar.position.set(0, 1.5, 0)
  fig.add(collar)

  // Head + Tripartite Wig + Golden Headband + Iconic Tall Ma'at Feather Crown
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.155, 14, 10), mats.bronze)
  head.position.set(0, 1.69, 0.02)
  fig.add(head)
  for (const sx of [-1, 1]) {
    const wig = createExtrudedPart([[-0.06, 0], [0.06, 0], [0.05, 0.38], [-0.05, 0.38]], 0.1)
    const wigMesh = new THREE.Mesh(wig, mats.lapis)
    wigMesh.position.set(sx * 0.15, 1.38, 0.05)
    fig.add(wigMesh)
  }
  const fillet = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 8, 16), mats.gold)
  fillet.rotation.x = Math.PI / 2
  fillet.position.set(0, 1.77, 0.01)
  fig.add(fillet)

  const featherGeo = buildCurvedFeatherGeometry(0.68, 0.18, 0.036)
  const crownFeather = new THREE.Mesh(featherGeo, mats.turquoiseMaat)
  crownFeather.position.set(0, 1.81, 0)
  fig.add(crownFeather)

  // Outstretched Protective Feathered Wings (`ExtrudeGeometry`)
  const wingGeo = createExtrudedPart([
    [0.08, 0.12],
    [1.15, 0.28],
    [1.22, 0.06],
    [0.92, -0.26],
    [0.35, -0.34],
    [0.08, -0.14],
  ], 0.05)
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.038, 0.68, 8), mats.bronze)
    arm.rotation.z = side * Math.PI * 0.44
    arm.position.set(side * 0.46, 1.42, 0.04)
    fig.add(arm)

    const wing = new THREE.Mesh(wingGeo, mats.turquoiseMaat)
    wing.position.set(side * 0.12, 1.34, 0.0)
    if (side < 0) wing.scale.x = -1
    wing.rotation.y = side * 0.18
    fig.add(wing)

    const wingEdge = makeBox(0.96, 0.04, 0.06, side * 0.62, 1.54, 0.04, mats.gold)
    wingEdge.rotation.z = side * 0.11
    wingEdge.rotation.y = side * 0.18
    fig.add(wingEdge)
  }

  return { group: fig, crownFeather }
}

function buildAmmitFigure(mats: LandMaterials): { group: THREE.Group; jawRig: THREE.Group } {
  const fig = new THREE.Group()
  fig.name = 'Figure Ammit'

  fig.add(makeBox(1.2, 0.16, 1.65, 0, 0.08, 0, mats.basalt))
  // Hippo rounded hindquarters & sturdy rear legs
  const rear = new THREE.Mesh(new THREE.SphereGeometry(0.35, 14, 10), mats.sandstoneDark)
  rear.scale.set(0.95, 0.85, 1.18)
  rear.position.set(0, 0.46, -0.34)
  fig.add(rear)
  for (const sx of [-0.21, 0.21]) {
    const rLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.44, 10), mats.sandstoneDark)
    rLeg.position.set(sx, 0.34, -0.4)
    fig.add(rLeg)
  }

  // Muscular lion torso & crouched clawed forelegs
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.29, 0.72, 12), mats.sandstone)
  torso.rotation.x = Math.PI / 2
  torso.position.set(0, 0.54, 0.1)
  fig.add(torso)
  for (const sx of [-0.19, 0.19]) {
    const fLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.56, 10), mats.sandstone)
    fLeg.position.set(sx, 0.42, 0.42)
    fLeg.rotation.x = -0.22
    const paw = makeBox(0.14, 0.09, 0.22, sx, 0.2, 0.52, mats.sandstoneDark)
    fig.add(fLeg, paw)
  }

  // Layered lion ruff mane
  for (let m = 0; m < 2; m += 1) {
    const mane = new THREE.Mesh(new THREE.DodecahedronGeometry(0.31 - m * 0.04, 1), mats.bronze)
    mane.scale.set(0.95, 1.05, 0.8)
    mane.position.set(0, 0.72 + m * 0.05, 0.4 + m * 0.1)
    fig.add(mane)
  }

  // Elongated ridged crocodile upper skull + articulated lower jaw (+Z front)
  const upperSnout = createExtrudedPart([
    [0.0, 0.02],
    [0.52, 0.04],
    [0.56, 0.11],
    [0.24, 0.16],
    [0.0, 0.18],
  ], 0.18)
  upperSnout.rotateY(-Math.PI / 2)
  const snoutMesh = new THREE.Mesh(upperSnout, mats.foliageReed)
  snoutMesh.position.set(0, 0.74, 0.5)
  fig.add(snoutMesh)

  for (const ex of [-0.075, 0.075]) {
    const brow = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), mats.gold)
    brow.position.set(ex, 0.89, 0.62)
    fig.add(brow)
  }

  const jawRig = new THREE.Group()
  jawRig.position.set(0, 0.74, 0.52)
  const lowerJaw = makeBox(0.16, 0.07, 0.48, 0, -0.04, 0.24, mats.foliageReed)
  jawRig.add(lowerJaw)
  fig.add(jawRig)

  return { group: fig, jawRig }
}

function buildThothFigure(mats: LandMaterials): { group: THREE.Group; armRig: THREE.Group } {
  const fig = new THREE.Group()
  fig.name = 'Figure Thoth'

  fig.add(makeBox(1.05, 0.16, 1.05, 0, 0.08, 0, mats.basalt))
  fig.add(makeBox(0.9, 0.05, 0.9, 0, 0.18, 0, mats.gold))

  // Striding legs & pleated linen kilt
  for (const [sx, sz] of [[-0.13, 0.08], [0.13, -0.06]] as Array<[number, number]>) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.058, 0.6, 10), mats.sandstoneDark)
    leg.position.set(sx, 0.45, sz)
    fig.add(leg)
  }
  const kilt = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.28, 0.48, 12), mats.casingLimestone)
  kilt.position.set(0, 0.82, 0)
  fig.add(kilt)

  // Torso (`LatheGeometry`)
  const torsoPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.18, 0.0),
    new THREE.Vector2(0.19, 0.22),
    new THREE.Vector2(0.25, 0.48),
    new THREE.Vector2(0.21, 0.57),
    new THREE.Vector2(0.1, 0.6),
  ]
  const torso = new THREE.Mesh(new THREE.LatheGeometry(torsoPts, 14), mats.sandstoneDark)
  torso.position.set(0, 1.02, 0)
  fig.add(torso)

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.048, 8, 16), mats.gold)
  collar.rotation.x = Math.PI / 2
  collar.position.set(0, 1.52, 0)
  fig.add(collar)

  for (const sx of [-1, 1]) {
    const wig = createExtrudedPart([[-0.06, 0], [0.06, 0], [0.05, 0.34], [-0.05, 0.34]], 0.09)
    const wigMesh = new THREE.Mesh(wig, mats.lapis)
    wigMesh.position.set(sx * 0.16, 1.4, 0.06)
    fig.add(wigMesh)
  }

  // Sculpted Ibis head & graceful downward-curved `TubeGeometry` ibis beak (+Z front)
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), mats.casingLimestone)
  cranium.position.set(0, 1.73, 0.01)
  fig.add(cranium)

  const beakCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 1.74, 0.12),
    new THREE.Vector3(0, 1.71, 0.28),
    new THREE.Vector3(0, 1.62, 0.42),
    new THREE.Vector3(0, 1.49, 0.49),
  ])
  const beak = new THREE.Mesh(new THREE.TubeGeometry(beakCurve, 12, 0.032, 8, false), mats.blackGranite)
  fig.add(beak)

  // Crescent & Lunar Disk Crown of Thoth
  const moonDisk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.05, 14), mats.gold)
  moonDisk.rotation.x = Math.PI / 2
  moonDisk.position.set(0, 1.98, 0.02)
  const crescent = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.024, 6, 14, Math.PI * 1.15), mats.gold)
  crescent.rotation.z = Math.PI * 0.92
  crescent.position.set(0, 1.94, 0.02)
  fig.add(moonDisk, crescent)

  // Scribe palette, ink wells, unfurled papyrus scroll & animated stylus arm
  const palette = makeBox(0.36, 0.05, 0.48, -0.06, 1.14, 0.34, mats.wood)
  palette.rotation.x = -0.34
  const inkRed = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 10), mats.carnelian)
  inkRed.position.set(-0.14, 1.21, 0.24)
  const inkBlack = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 10), mats.blackGranite)
  inkBlack.position.set(-0.04, 1.21, 0.24)
  const scroll = makeBox(0.24, 0.02, 0.32, 0.01, 1.17, 0.37, mats.casingLimestone)
  scroll.rotation.x = -0.34
  fig.add(palette, inkRed, inkBlack, scroll)

  const armRig = new THREE.Group()
  armRig.position.set(0.22, 1.44, 0.05)
  const rightArm = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.44, 8), mats.sandstoneDark)
  rightArm.position.set(0, -0.14, 0.18)
  rightArm.rotation.x = -Math.PI * 0.34
  const stylus = makeBox(0.022, 0.022, 0.28, -0.12, -0.22, 0.38, mats.gold)
  stylus.rotation.x = 0.4
  armRig.add(rightArm, stylus)
  fig.add(armRig)

  return { group: fig, armRig }
}

function buildOsirisEnthronedShrine(mats: LandMaterials): {
  group: THREE.Group
  glbMount: THREE.Group
  fallbackFigure: THREE.Group
} {
  const shrine = new THREE.Group()
  shrine.name = 'Osiris Judgment Kiosk'

  // 2-step kiosk podium
  shrine.add(makeBox(3.15, 0.22, 2.95, 0, 0.11, 0, mats.sandstoneDark))
  shrine.add(makeBox(2.55, 0.22, 2.35, 0, 0.33, 0, mats.basalt))
  // Carved front stairway steps (+Z)
  shrine.add(makeBox(1.5, 0.12, 0.45, 0, 0.06, 1.62, mats.sandstoneLight))
  shrine.add(makeBox(1.3, 0.22, 0.38, 0, 0.17, 1.42, mats.sandstone))

  // Canopy Lotus Columns + Cavetto Cornice + Uraeus Roof Frieze
  for (const sx of [-1.05, 1.05]) {
    for (const sz of [-0.95, 0.95]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 2.65, 10), mats.gold)
      col.position.set(sx, 1.76, sz)
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.09, 0.24, 10), mats.turquoiseMaat)
      cap.position.set(sx, 3.06, sz)
      shrine.add(col, cap)
    }
  }
  shrine.add(makeBox(2.72, 0.28, 2.52, 0, 3.3, 0, mats.sandstoneLight))
  shrine.add(makeBox(2.96, 0.16, 2.74, 0, 3.52, 0, mats.gold))
  // Uraeus cornice crest across front (+Z)
  for (let ux = -0.9; ux <= 0.9; ux += 0.3) {
    const uraeus = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.24, 6), mats.gold)
    uraeus.position.set(ux, 3.7, 1.3)
    shrine.add(uraeus)
  }

  // Ornate throne backdrop & seat
  shrine.add(makeBox(1.4, 2.0, 0.18, 0, 1.44, -0.78, mats.sandstoneDark))
  shrine.add(makeBox(1.05, 0.62, 0.92, 0, 0.74, -0.18, mats.sandstone))
  shrine.add(makeBox(1.05, 1.3, 0.16, 0, 1.48, -0.58, mats.sandstoneLight))

  // Real GLB mount positioned cleanly on the kiosk deck facing +Z out toward the court
  const glbMount = new THREE.Group()
  glbMount.name = 'Osiris Judgment GLB Mount'
  glbMount.position.set(0, 0.44, 0.16)
  shrine.add(glbMount)

  // Detailed fallback enthroned Osiris (hidden cleanly if poly.glb attaches in WebGL browser)
  const fallbackFigure = new THREE.Group()
  fallbackFigure.name = 'Osiris Fallback Statue'
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.29, 1.18, 12), mats.casingLimestone)
  body.position.set(0, 1.38, 0.02)
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.055, 8, 16), mats.gold)
  collar.rotation.x = Math.PI / 2
  collar.position.set(0, 1.94, 0.02)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), mats.turquoiseMaat)
  head.position.set(0, 2.16, 0.02)
  const atef = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.58, 12), mats.casingLimestone)
  atef.position.set(0, 2.58, 0.02)
  fallbackFigure.add(body, collar, head, atef)
  for (const sx of [-0.16, 0.16]) {
    const feather = new THREE.Mesh(buildCurvedFeatherGeometry(0.46, 0.12, 0.028), mats.gold)
    feather.position.set(sx, 2.34, 0.02)
    if (sx < 0) feather.scale.x = -1
    fallbackFigure.add(feather)
  }
  const crook = makeBox(0.05, 0.52, 0.05, -0.06, 1.65, 0.26, mats.gold)
  crook.rotation.z = -0.45
  const flail = makeBox(0.05, 0.52, 0.05, 0.06, 1.65, 0.26, mats.gold)
  flail.rotation.z = 0.45
  fallbackFigure.add(crook, flail)
  shrine.add(fallbackFigure)

  return { group: shrine, glbMount, fallbackFigure }
}

export type AfterlifeRig = {
  setJudgmentSolved: (solved: boolean) => void
  setScaleMood: (mood: ScaleMood) => void
  setJudgmentFocus: (focus: JudgmentFocus | null) => void
  attachOsirisGlb: (template: THREE.Object3D) => void
  setClueCollected: (id: string, collected: boolean) => void
  setPapyrusCollected: (collected: boolean, animate?: boolean) => void
  waitForPapyrusCollectionAnimation: () => Promise<void>
  setReturnRouteActive: (active: boolean) => void
  isShallowWater: (x: number, z: number, y: number) => boolean
  getScalePosition: () => THREE.Vector3
  getReturnRoutePosition: () => THREE.Vector3
  getAssessorsCount: () => number
  getFocusPose: (focus: JudgmentFocus) => { pos: THREE.Vector3; target: THREE.Vector3 }
  step: (dt: number, elapsed: number, playerPos?: THREE.Vector3, playerYaw?: number) => void
}

export function buildAfterlifeSection(ctx: LandBuildContext, mats: LandMaterials): AfterlifeRig {
  const group = new THREE.Group()
  group.name = 'Judgment Hall and Field of Reeds'

  // =========================================================================
  // 1. JUDGMENT HALL (x: -13.5..13.5, z: -190..-226)
  // Educational reconstruction with 42 distinct seated 3D Judges, Ma'at, Anubis,
  // Thoth, Ammit, Osiris GLB kiosk, animated weighing scale & sealed bronze doors.
  // =========================================================================
  const hall = new THREE.Group()
  hall.name = 'Judgment Hall'

  // Raised limestone hall floor + South/North sloped ramps matching FloorRegions exactly
  hall.add(makeBox(27, 0.27, 36, 0, 0.115, -208, mats.sandstoneLight))
  ctx.addFloor({ minX: -13.5, maxX: 13.5, minZ: -226, maxZ: -190, yStart: 0.25, priority: 2 })
  const hallSouthRamp = { minX: -3.6, maxX: 3.6, minZ: -190.1, maxZ: -187.7, yStart: 0.25, yEnd: 0, axis: 'z' as const, priority: 4 }
  hall.add(makeSlopedRampMesh(hallSouthRamp, mats.sandstoneLight, -0.02))
  ctx.addFloor(hallSouthRamp)
  const hallNorthRamp = { minX: -4.2, maxX: 4.2, minZ: -228.5, maxZ: -226.0, yStart: 0.20, yEnd: 0.25, axis: 'z' as const, priority: 4 }
  hall.add(makeSlopedRampMesh(hallNorthRamp, mats.sandstoneLight, -0.02))
  ctx.addFloor(hallNorthRamp)

  // Entrance facade z = -190 (doorway x in [-3.2, 3.2]) + Winged Sun Disk Lintel
  addWall(ctx, hall, -8.5, 4.2, -190, 10, 8.4, 1.8, mats.sandstone)
  addWall(ctx, hall, 8.5, 4.2, -190, 10, 8.4, 1.8, mats.sandstone)
  hall.add(makeBox(6.8, 2.2, 1.9, 0, 7.3, -190, mats.sandstoneLight))
  hall.add(makeBox(27.8, 0.55, 2.3, 0, 8.65, -190, mats.sandstoneDark))
  const entrySun = buildWingedSunDisk(mats, 3.2)
  entrySun.position.set(0, 7.25, -188.98)
  hall.add(entrySun)

  // Side walls (x = +/-13.5)
  addWall(ctx, hall, -13.5, 3.8, -208, 1.2, 7.6, 36, mats.sandstone)
  addWall(ctx, hall, 13.5, 3.8, -208, 1.2, 7.6, 36, mats.sandstone)

  // North exit wall z = -225.5 (doorway x in [-3.4, 3.4] seamlessly closed by bronze gates)
  addWall(ctx, hall, -8.6, 4.0, -225.5, 10.4, 8.0, 1.6, mats.sandstone)
  addWall(ctx, hall, 8.6, 4.0, -225.5, 10.4, 8.0, 1.6, mats.sandstone)
  hall.add(makeBox(7.4, 2.2, 1.75, 0, 6.9, -225.5, mats.sandstoneLight))
  const exitSun = buildWingedSunDisk(mats, 3.0)
  exitSun.position.set(0, 6.85, -224.55)
  hall.add(exitSun)

  // Roof structure framing high central skylight opening over the scale & aisles (completely flush along edges)
  hall.add(makeBox(27.4, 0.65, 10.5, 0, 8.0, -195.0, mats.sandstoneDark))
  hall.add(makeBox(27.4, 0.65, 10.5, 0, 8.0, -221.0, mats.sandstoneDark))
  hall.add(makeBox(5.2, 0.65, 16.0, -11.1, 8.0, -208.0, mats.sandstoneDark))
  hall.add(makeBox(5.2, 0.65, 16.0, 11.1, 8.0, -208.0, mats.sandstoneDark))
  for (const rz of [-202, -214]) {
    hall.add(makeBox(27.0, 0.52, 1.4, 0, 7.85, rz, mats.sandstone))
  }

  // Interior columns shifted OUTWARD to x = ±10.6 so all 42 seated judges & murals remain completely unobstructed!
  const colPositions: Array<[number, number]> = [
    [-10.6, -195], [10.6, -195],
    [-10.6, -203], [10.6, -203],
    [-10.6, -213], [10.6, -213],
    [-10.6, -220], [10.6, -220],
  ]
  const colPlinthGeo = new THREE.BoxGeometry(1.5, 0.35, 1.5)
  const colGeo = new THREE.CylinderGeometry(0.56, 0.66, 6.7, 14)
  const colCapGeo = new THREE.CylinderGeometry(0.95, 0.56, 0.72, 14)
  const colPlinthInst = new THREE.InstancedMesh(colPlinthGeo, mats.sandstoneDark, colPositions.length)
  const colInst = new THREE.InstancedMesh(colGeo, mats.sandstoneLight, colPositions.length)
  const colCapInst = new THREE.InstancedMesh(colCapGeo, mats.sandstoneDark, colPositions.length)
  const dummy = new THREE.Object3D()
  colPositions.forEach(([cx, cz], idx) => {
    dummy.position.set(cx, 0.425, cz)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(1, 1, 1)
    dummy.updateMatrix()
    colPlinthInst.setMatrixAt(idx, dummy.matrix)

    dummy.position.set(cx, 3.95, cz)
    dummy.updateMatrix()
    colInst.setMatrixAt(idx, dummy.matrix)

    dummy.position.set(cx, 7.45, cz)
    dummy.updateMatrix()
    colCapInst.setMatrixAt(idx, dummy.matrix)

    ctx.addCollider(cx, cz, 0.72, 0.72)
  })
  colPlinthInst.instanceMatrix.needsUpdate = true
  colInst.instanceMatrix.needsUpdate = true
  colCapInst.instanceMatrix.needsUpdate = true
  colPlinthInst.computeBoundingSphere()
  colInst.computeBoundingSphere()
  colCapInst.computeBoundingSphere()
  hall.add(colPlinthInst, colInst, colCapInst)

  // Weighing of the Heart decorative side wall reliefs high above the judge dais
  hall.add(makeBox(0.18, 3.4, 7.8, -12.75, 4.9, -208, mats.muralJudgment))
  hall.add(makeBox(0.18, 3.4, 7.8, 12.75, 4.9, -208, mats.muralJudgment))

  // =========================================================================
  // 42 PHYSICAL 3D SEATED ASSESSORS OF MA'AT (Assessor_01 .. Assessor_42)
  // West Tribunal Tier: 21 seated Judges (11 lower + 10 upper, facing +X)
  // East Tribunal Tier: 21 seated Judges (11 lower + 10 upper, facing -X)
  // =========================================================================
  const judgesRoot = new THREE.Group()
  judgesRoot.name = '42 Assessors of Maat Tribunal'

  // Stepped Stone Tribunal Benches on West & East flanks (leaving x in [-6.0, +6.0] wide open!)
  for (const side of [-1, 1]) {
    judgesRoot.add(makeBox(2.9, 0.25, 28.4, side * 7.85, 0.375, -207.6, mats.sandstoneDark))
    judgesRoot.add(makeBox(1.5, 0.42, 27.6, side * 8.55, 0.71, -207.6, mats.sandstone))
    ctx.addCollider(side * 7.85, -207.6, 1.5, 14.3, { minY: 0, maxY: 3.5 })
  }

  const templateLib = createAssessorTemplateLibrary(mats)
  const assessorGroups: THREE.Group[] = []

  ASSESSORS_OF_MAAT.forEach((record, i) => {
    const isEast = i >= 21
    const localIdx = isEast ? i - 21 : i // 0..20
    const isUpperRow = localIdx >= 11
    const rowIdx = isUpperRow ? localIdx - 11 : localIdx // 0..10 (bottom) or 0..9 (top)
    const rowCount = isUpperRow ? 10 : 11

    const zSpan = isUpperRow ? 24.0 : 25.8
    const zStep = zSpan / Math.max(1, rowCount - 1)
    const zPos = -194.8 - (isUpperRow ? 0.9 : 0) - rowIdx * zStep
    const xPos = (isEast ? 1 : -1) * (isUpperRow ? 8.55 : 7.15)
    const yBase = isUpperRow ? 0.92 : 0.50

    const tpl = templateLib.get(record.iconography)!
    const judge = new THREE.Group()
    judge.name = record.id
    judge.userData = { assessor: record }
    judge.position.set(xPos, yBase, zPos)
    judge.rotation.y = isEast ? -Math.PI / 2 : Math.PI / 2

    const bodyMesh = new THREE.Mesh(
      tpl.shroudGeo,
      record.index % 2 === 0 ? mats.casingLimestone : mats.sandstoneLight,
    )
    const accentMat =
      record.iconography === 'jackal'
        ? mats.blackGranite
        : record.iconography === 'hawk' || record.iconography === 'uraeus'
          ? mats.lapis
          : record.iconography === 'ibis'
            ? mats.sandstoneDark
            : mats.gold
    const accentMesh = new THREE.Mesh(tpl.accentGeo, accentMat)
    const featherMesh = new THREE.Mesh(tpl.featherGeo, mats.turquoiseMaat)

    judge.add(bodyMesh, accentMesh, featherMesh)
    judgesRoot.add(judge)
    assessorGroups.push(judge)
  })
  hall.add(judgesRoot)

  // =========================================================================
  // UPGRADED 3D HERO FIGURES (Anubis, Goddess Ma'at, Ammit, Thoth, Osiris GLB)
  // =========================================================================
  const anubisBuild = buildAnubisFigure(mats)
  anubisBuild.group.position.set(-2.55, 0.25, -208)
  anubisBuild.group.rotation.y = Math.PI / 2
  hall.add(anubisBuild.group)
  ctx.addCollider(-2.55, -208, 0.6, 0.6)

  const maatBuild = buildMaatFigure(mats)
  maatBuild.group.position.set(0, 0.25, -209.85)
  maatBuild.group.rotation.y = 0
  hall.add(maatBuild.group)
  ctx.addCollider(0, -209.85, 0.85, 0.55)

  const ammitBuild = buildAmmitFigure(mats)
  ammitBuild.group.position.set(-4.1, 0.25, -209.8)
  ammitBuild.group.rotation.y = Math.PI * 0.36
  hall.add(ammitBuild.group)
  ctx.addCollider(-4.1, -209.8, 0.85, 0.85)

  const thothBuild = buildThothFigure(mats)
  thothBuild.group.position.set(2.55, 0.25, -208)
  thothBuild.group.rotation.y = -Math.PI / 2
  hall.add(thothBuild.group)
  ctx.addCollider(2.55, -208, 0.6, 0.6)

  const osirisKioskBuild = buildOsirisEnthronedShrine(mats)
  osirisKioskBuild.group.position.set(4.65, 0.25, -219.5)
  osirisKioskBuild.group.rotation.y = -Math.PI * 0.72
  hall.add(osirisKioskBuild.group)
  ctx.addCollider(4.65, -219.5, 1.55, 1.55)

  // 4 Ceremonial Lotus Incense Braziers flanking the scale aisle
  const brazierGeo = buildBrazierGeometry()
  const brazierSpots: Array<[number, number]> = [
    [-4.0, -204.2], [4.0, -204.2],
    [-4.0, -212.2], [4.0, -212.2],
  ]
  for (const [bx, bz] of brazierSpots) {
    const brazier = new THREE.Mesh(brazierGeo, mats.bronze)
    brazier.position.set(bx, 0.25, bz)
    const ember = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), mats.carnelian)
    ember.scale.set(1, 0.55, 1)
    ember.position.set(bx, 1.38, bz)
    hall.add(brazier, ember)
    ctx.addCollider(bx, bz, 0.36, 0.36)
  }

  // Judgment Educational Plaque at entrance
  ctx.addPlaque({
    id: 'plaque-judgment-hall',
    title: 'قاعة الحساب — محاكمة الميت',
    subtitle: 'إعادة بناء تعليمية',
    location: 'قاعة الحساب وميزان ماعت',
    fact: 'اعتقد المصري القديم أن المتوفى يقف أمام محكمة إلهية تضم ٤٢ قاضيًا يترأسهم أوزوريس وتحت رعاية ماعت؛ يُوزن قلبه على الميزان بإشراف أنوبيس أمام ريشة ماعت، بينما يدوّن تحوت النتيجة وبجواره المخلوق الأسطوري عمّيت. هذه القاعة إعادة بناء تعليمية لتوضيح الفكرة الدينية وليست بناءً أثريًا مفردًا بهذا الاسم.',
    reference: 'الكتاب المدرسي للدراسات الاجتماعية — الحياة الدينية (الاعتقاد في الحساب بعد الموت).',
    position: new THREE.Vector3(4.2, 0.25, -193.5),
    radius: 3.4,
  })
  hall.add(makeBox(0.55, 1.1, 0.45, 4.2, 0.8, -193.5, mats.sandstoneDark))
  hall.add(makeBox(0.7, 0.4, 0.16, 4.2, 1.45, -193.5, mats.gold))
  ctx.addCollider(4.2, -193.5, 0.4, 0.35)

  // =========================================================================
  // CENTRAL ORNATE ANIMATED BALANCE SCALE AT (0, 0.25, -208)
  // =========================================================================
  const scaleGroup = new THREE.Group()
  scaleGroup.name = 'Maat Balance Scale'
  scaleGroup.position.set(0, 0.25, -208)
  scaleGroup.add(makeBox(3.55, 0.28, 2.7, 0, 0.14, 0, mats.sandstoneDark))
  scaleGroup.add(makeBox(2.55, 0.38, 1.9, 0, 0.47, 0, mats.basalt))

  // Fluted lotus pillar + Baboon (Aani) finial + plumb indicator needle
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 2.95, 14), mats.gold)
  post.position.set(0, 2.1, 0)
  const lotusCap = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.14, 0.32, 14), mats.gold)
  lotusCap.position.set(0, 3.5, 0)
  const aaniBase = makeBox(0.38, 0.12, 0.38, 0, 3.76, 0, mats.basalt)
  const aaniBody = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), mats.gold)
  aaniBody.scale.set(0.95, 1.25, 0.9)
  aaniBody.position.set(0, 3.96, 0)
  const plumbNeedle = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.5, 8), mats.turquoiseMaat)
  plumbNeedle.rotation.x = Math.PI
  plumbNeedle.position.set(0, 3.22, 0.2)
  scaleGroup.add(post, lotusCap, aaniBase, aaniBody, plumbNeedle)

  const fulcrumRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.05, 8, 18), mats.gold)
  fulcrumRing.position.set(0, 3.64, 0)
  scaleGroup.add(fulcrumRing)

  // Carved Beveled Balance Beam
  const scaleBeam = new THREE.Group()
  scaleBeam.position.set(0, 3.64, 0)
  const beamGeo = createExtrudedPart([
    [-1.65, 0.04],
    [-0.4, 0.08],
    [0, 0.12],
    [0.4, 0.08],
    [1.65, 0.04],
    [1.65, -0.05],
    [0.35, -0.08],
    [-0.35, -0.08],
    [-1.65, -0.05],
  ], 0.14)
  scaleBeam.add(new THREE.Mesh(beamGeo, mats.gold))
  for (const sx of [-1.66, 1.66]) {
    const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.08, 0.24, 12), mats.turquoiseMaat)
    finial.rotation.z = sx > 0 ? -Math.PI / 2 : Math.PI / 2
    finial.position.set(sx, 0, 0)
    scaleBeam.add(finial)
  }

  const heartVesselGeo = buildHeartVesselGeometry()
  const panDishGeo = buildScalePanDishGeometry()
  const scaleFeatherGeo = buildCurvedFeatherGeometry(0.76, 0.2, 0.036)

  const makePan = (xOffset: number, isFeather: boolean): THREE.Group => {
    const pan = new THREE.Group()
    pan.position.set(xOffset, -0.05, 0)
    const chainOffsets: Array<[number, number]> = [[0, 0.3], [-0.26, -0.2], [0.26, -0.2]]
    for (const [cx, cz] of chainOffsets) {
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 1.15, 6), mats.bronze)
      chain.position.set(cx * 0.5, -0.57, cz * 0.5)
      chain.rotation.z = cx * 0.26
      chain.rotation.x = -cz * 0.26
      pan.add(chain)
    }
    const dish = new THREE.Mesh(panDishGeo, mats.gold)
    dish.position.set(0, -1.16, 0)
    pan.add(dish)
    if (isFeather) {
      const featherMesh = new THREE.Mesh(scaleFeatherGeo, mats.turquoiseMaat)
      featherMesh.position.set(0, -1.08, 0)
      featherMesh.rotation.z = -0.1
      const rachis = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.72, 8), mats.gold)
      rachis.position.set(0.01, -0.74, 0.02)
      rachis.rotation.z = -0.1
      pan.add(featherMesh, rachis)
    } else {
      const heart = new THREE.Mesh(heartVesselGeo, mats.carnelian)
      heart.position.set(0, -1.1, 0)
      for (const lx of [-0.2, 0.2]) {
        const ear = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.14, 0.065), mats.carnelian)
        ear.position.set(lx, -0.78, 0)
        pan.add(ear)
      }
      pan.add(heart)
    }
    return pan
  }

  const leftPan = makePan(-1.42, false)
  const rightPan = makePan(1.42, true)
  scaleBeam.add(leftPan, rightPan)
  scaleGroup.add(scaleBeam)
  hall.add(scaleGroup)
  ctx.addCollider(0, -208, 1.8, 1.45)

  // Judgment Exit Doors at (0, -225.5) — Flush Seamless Bronze Panels + Central Ma'at Seal Lock
  const doorLeft = makeBox(3.55, 5.9, 0.58, -1.78, 3.18, -225.5, mats.bronze)
  const doorRight = makeBox(3.55, 5.9, 0.58, 1.78, 3.18, -225.5, mats.bronze)
  doorLeft.add(makeBox(2.2, 4.4, 0.65, 0, 0, 0, mats.gold))
  doorRight.add(makeBox(2.2, 4.4, 0.65, 0, 0, 0, mats.gold))
  const sealLockBar = makeBox(1.5, 0.42, 0.72, 0, 2.85, -225.5, mats.turquoiseMaat)
  hall.add(doorLeft, doorRight, sealLockBar)
  const judgmentDoorCollider: BoxCollider = ctx.addCollider(0, -225.5, 3.6, 0.7)

  group.add(hall)

  // =========================================================================
  // 2. MONUMENTAL GATEWAY & NON-BYPASSABLE VALLEY ESCARPMENT AT z = -236
  // Seals both outer valley flanks (x = -88..-13.5 and +13.5..+112) so Field of Reeds
  // is ONLY reachable through the Judgment Hall and its unlocked exit doors!
  // =========================================================================
  // North exit walkway flush at y = 0.20 connecting Judgment Hall north ramp (-228.5) to South Terrace (-236.0)
  hall.add(makeBox(8.6, 0.24, 8.2, 0, 0.08, -232.3, mats.sandstoneLight))
  ctx.addFloor({ minX: -4.3, maxX: 4.3, minZ: -236.2, maxZ: -228.4, yStart: 0.20, priority: 3 })
  addWall(ctx, group, -7.2, 3.6, -236, 7.6, 7.2, 1.8, mats.sandstone)
  addWall(ctx, group, 7.2, 3.6, -236, 7.6, 7.2, 1.8, mats.sandstone)
  // Connect Hall exit flank corners (z = -225.5..-236) at x = ±11.2 so zero side leaks exist
  addWall(ctx, group, -11.2, 3.6, -230.75, 2.2, 7.2, 11.5, mats.sandstone)
  addWall(ctx, group, 11.2, 3.6, -230.75, 2.2, 7.2, 11.5, mats.sandstone)
  group.add(makeBox(7.2, 1.6, 1.9, 0, 6.4, -236, mats.sandstoneLight))

  // Tall desert escarpment ridge sealing West (-88..-13.5) and East (13.5..112) at z = -236
  addWall(ctx, group, -50.75, 5.2, -236, 74.5, 11.5, 4.4, mats.sandstoneDark)
  addWall(ctx, group, 62.75, 5.2, -236, 98.5, 11.5, 4.4, mats.sandstoneDark)

  // =========================================================================
  // 3. FIELD OF REEDS (حقل القصب, x: -46..46, z: -236..-322)
  // Clean water plane (y = +0.02) trimmed strictly inside basin banks,
  // flat-top islands (y = +0.26) with sloped sand wading ramps (-0.22 -> +0.26),
  // connected island bridges, and boulders with full colliders.
  // =========================================================================
  const reeds = new THREE.Group()
  reeds.name = 'Field of Reeds'

  // Canal bed + thin segmented non-clipping turquoise-teal water plane at y = +0.02
  reeds.add(makeBox(74, 0.1, 74, 0, -0.27, -277, mats.mudbrickDark))
  const waterGeo = new THREE.PlaneGeometry(68, 70, 34, 34)
  waterGeo.rotateX(-Math.PI / 2)
  const waterMesh = new THREE.Mesh(waterGeo, mats.waterMaterial)
  waterMesh.name = 'Field of Reeds Water Surface'
  waterMesh.position.set(0, 0.02, -276.5)
  reeds.add(waterMesh)

  // Shallow water floor over canal basin (priority 2, y = -0.22)
  ctx.addFloor({ minX: -35.5, maxX: 35.5, minZ: -313.5, maxZ: -241.5, yStart: -0.22, priority: 2 })

  const islandBaseGeo = new THREE.CylinderGeometry(0.98, 1.36, 0.48, 20)
  const islandTurfGeo = new THREE.CylinderGeometry(0.95, 1.0, 0.24, 20)
  const addIsland = (x: number, z: number, w: number, d: number, y = 0.26, organic = true) => {
    if (organic) {
      // Flared sandy shoreline bank sloping cleanly down to canal bed y = -0.26 (below water y = +0.02)
      const bank = new THREE.Mesh(islandBaseGeo, mats.sandPath)
      bank.scale.set(w * 0.51, 1, d * 0.51)
      bank.position.set(x, (y - 0.08 + -0.26) * 0.5, z)
      reeds.add(bank)
      // Flat walkable green turf plateau sitting cleanly at y = +0.26 above water!
      const turf = new THREE.Mesh(islandTurfGeo, mats.foliageGrass)
      turf.scale.set(w * 0.5, 1, d * 0.5)
      turf.position.set(x, y - 0.12, z)
      reeds.add(turf)

      // Match sloped wading FloorRegions around all 4 island shorelines so player walks UP onto islands without clipping!
      const rampW = 1.35
      ctx.addFloor({ minX: x - w * 0.5 - rampW, maxX: x - w * 0.5, minZ: z - d * 0.5, maxZ: z + d * 0.5, yStart: -0.22, yEnd: y, axis: 'x', priority: 5 })
      ctx.addFloor({ minX: x + w * 0.5, maxX: x + w * 0.5 + rampW, minZ: z - d * 0.5, maxZ: z + d * 0.5, yStart: y, yEnd: -0.22, axis: 'x', priority: 5 })
      ctx.addFloor({ minX: x - w * 0.5, maxX: x + w * 0.5, minZ: z - d * 0.5 - rampW, maxZ: z - d * 0.5, yStart: -0.22, yEnd: y, axis: 'z', priority: 5 })
      ctx.addFloor({ minX: x - w * 0.5, maxX: x + w * 0.5, minZ: z + d * 0.5, maxZ: z + d * 0.5 + rampW, yStart: y, yEnd: -0.22, axis: 'z', priority: 5 })
    } else {
      reeds.add(makeBox(w, y + 0.34, d, x, (y - 0.34) * 0.5, z, mats.foliageGrass))
    }
    ctx.addFloor({ minX: x - w * 0.5, maxX: x + w * 0.5, minZ: z - d * 0.5, maxZ: z + d * 0.5, yStart: y, priority: 4 })
  }

  // Dry Raised Outer Perimeter Terraces outside water boundaries (zero water slicing!)
  addIsland(-40, -278, 12, 86, 0.24, false)
  addIsland(40, -278, 12, 86, 0.24, false)
  addIsland(0, -317, 92, 12, 0.24, false)
  addIsland(0, -238.8, 92, 5.6, 0.20, false)

  // Canal inner shoreline ramps along the outer banks so wading out of water onto West/East/North banks is smooth
  ctx.addFloor({ minX: -35.5, maxX: -34.0, minZ: -312, maxZ: -242, yStart: 0.24, yEnd: -0.22, axis: 'x', priority: 4 })
  ctx.addFloor({ minX: 34.0, maxX: 35.5, minZ: -312, maxZ: -242, yStart: -0.22, yEnd: 0.24, axis: 'x', priority: 4 })
  ctx.addFloor({ minX: -34.5, maxX: 34.5, minZ: -312.5, maxZ: -311.0, yStart: 0.24, yEnd: -0.22, axis: 'z', priority: 4 })

  // Interior Contoured Islands at crisp +0.26 elevation (preserving exact test water channel at (8, -260)!)
  addIsland(0, -245, 11.5, 7.6, 0.26)        // Entry Island (z: -248.8..-241.2)
  const reedsEntryThreshold = { minX: -4.2, maxX: 4.2, minZ: -241.5, maxZ: -239.9, yStart: 0.26, yEnd: 0.20, axis: 'z' as const, priority: 6 }
  reeds.add(makeSlopedRampMesh(reedsEntryThreshold, mats.sandstoneLight, 0.0))
  ctx.addFloor(reedsEntryThreshold)
  addIsland(-15, -249, 11, 9, 0.26)         // West Clue 1 Island (x: -20.5..-9.5)
  addIsland(0, -259, 10, 9, 0.26)           // Mid Central Island (x: -5..5, z: -263.5..-254.5)
  addIsland(16, -267, 10, 9, 0.26)          // East Clue 2 Island (x: 11..21, z: -271.5..-262.5)
  addIsland(0, -278, 12, 9, 0.26)           // Hub Island (x: -6..6, z: -282.5..-273.5)
  addIsland(-15, -285, 11, 9, 0.26)         // Northwest Clue 3 Island (x: -20.5..-9.5)
  addIsland(16, -281, 9, 7.2, 0.26)         // East Stepping Island linking Hub -> Clue 2 -> Return Island
  addIsland(18, -296, 17, 10, 0.26)         // Concealed Chamber South Approach Island
  addIsland(28, -296, 9, 10, 0.26)          // Return Arch Island (overlaps smoothly at +0.26)

  // Stone Bridges spanning shallow waterways cleanly from Island Deck to Island Deck
  const buildBridge = (cx: number, cz: number, lenX: number, lenZ: number, along: 'x' | 'z', deckY = 0.46) => {
    const deck = makeBox(lenX, 0.22, lenZ, cx, deckY - 0.11, cz, mats.sandstoneLight)
    reeds.add(deck)
    ctx.addFloor({ minX: cx - lenX * 0.5, maxX: cx + lenX * 0.5, minZ: cz - lenZ * 0.5, maxZ: cz + lenZ * 0.5, yStart: deckY, priority: 6 })
    if (along === 'x') {
      reeds.add(makeBox(lenX, 0.42, 0.24, cx, deckY + 0.14, cz - lenZ * 0.5 + 0.12, mats.sandstoneDark))
      reeds.add(makeBox(lenX, 0.42, 0.24, cx, deckY + 0.14, cz + lenZ * 0.5 - 0.12, mats.sandstoneDark))
      ctx.addCollider(cx, cz - lenZ * 0.5 + 0.12, lenX * 0.5, 0.16)
      ctx.addCollider(cx, cz + lenZ * 0.5 - 0.12, lenX * 0.5, 0.16)
      // Sloped stone abutments landing flush between +0.26 island turf and +0.46 bridge deck
      const westRamp = { minX: cx - lenX * 0.5 - 1.45, maxX: cx - lenX * 0.5, minZ: cz - lenZ * 0.43, maxZ: cz + lenZ * 0.43, yStart: 0.26, yEnd: deckY, axis: 'x' as const, priority: 6 }
      const eastRamp = { minX: cx + lenX * 0.5, maxX: cx + lenX * 0.5 + 1.45, minZ: cz - lenZ * 0.43, maxZ: cz + lenZ * 0.43, yStart: deckY, yEnd: 0.26, axis: 'x' as const, priority: 6 }
      reeds.add(makeSlopedRampMesh(westRamp, mats.sandstone, 0.14))
      reeds.add(makeSlopedRampMesh(eastRamp, mats.sandstone, 0.14))
      ctx.addFloor(westRamp)
      ctx.addFloor(eastRamp)
    } else {
      reeds.add(makeBox(0.24, 0.42, lenZ, cx - lenX * 0.5 + 0.12, deckY + 0.14, cz, mats.sandstoneDark))
      reeds.add(makeBox(0.24, 0.42, lenZ, cx + lenX * 0.5 - 0.12, deckY + 0.14, cz, mats.sandstoneDark))
      ctx.addCollider(cx - lenX * 0.5 + 0.12, cz, 0.16, lenZ * 0.5)
      ctx.addCollider(cx + lenX * 0.5 - 0.12, cz, 0.16, lenZ * 0.5)
      const southRamp = { minX: cx - lenX * 0.43, maxX: cx + lenX * 0.43, minZ: cz + lenZ * 0.5, maxZ: cz + lenZ * 0.5 + 1.45, yStart: deckY, yEnd: 0.26, axis: 'z' as const, priority: 6 }
      const northRamp = { minX: cx - lenX * 0.43, maxX: cx + lenX * 0.43, minZ: cz - lenZ * 0.5 - 1.45, maxZ: cz - lenZ * 0.5, yStart: 0.26, yEnd: deckY, axis: 'z' as const, priority: 6 }
      reeds.add(makeSlopedRampMesh(southRamp, mats.sandstone, 0.14))
      reeds.add(makeSlopedRampMesh(northRamp, mats.sandstone, 0.14))
      ctx.addFloor(southRamp)
      ctx.addFloor(northRamp)
    }
  }

  // Every bridge now connects adjacent islands cleanly end-to-end!
  buildBridge(-7.6, -247.5, 3.0, 3.2, 'x')   // Entry Island -> West Clue 1 Island
  buildBridge(0, -251.8, 3.4, 3.8, 'z')      // Entry Island -> Mid Island
  buildBridge(0, -268.5, 3.6, 8.2, 'z')      // Mid Island -> Hub Island (preserves y=0.46 at 0,-268.5)
  buildBridge(-7.8, -281.5, 3.2, 3.2, 'x')   // Hub Island -> Northwest Clue 3 Island
  buildBridge(8.8, -280.0, 4.4, 3.2, 'x')    // Hub Island -> East Stepping Island
  buildBridge(16.0, -274.2, 3.2, 3.8, 'z')   // East Stepping Island -> East Clue 2 Island
  buildBridge(16.0, -288.0, 3.2, 4.2, 'z')   // East Stepping Island -> Concealed Chamber Approach Island

  // Natural Riverbank Boulders along outer canal perimeters WITH FULL COLLIDERS (no rock/camera clipping)
  const reedBoulders: Array<[number, number, number]> = [
    [-36.5, -246, 1.4], [-37.2, -262, 1.7], [-36.0, -282, 1.5], [-37.5, -304, 1.8],
    [36.5, -248, 1.5], [37.0, -268, 1.6], [36.4, -288, 1.4], [37.4, -306, 1.7],
    [-22, -315, 1.6], [0, -315.5, 1.7], [30, -314, 1.5],
  ]
  const reedRockGeo = new THREE.DodecahedronGeometry(1.0, 1)
  const reedRockInst = new THREE.InstancedMesh(reedRockGeo, mats.sandstoneDark, reedBoulders.length)
  reedBoulders.forEach(([bx, bz, s], idx) => {
    dummy.position.set(bx, s * 0.45, bz)
    dummy.rotation.set(idx * 0.4, idx * 0.9, 0)
    dummy.scale.set(s * 1.15, s * 0.72, s)
    dummy.updateMatrix()
    reedRockInst.setMatrixAt(idx, dummy.matrix)
    ctx.addCollider(bx, bz, s * 1.12, s * 0.98, { minY: -0.5, maxY: 4.5 })
  })
  reedRockInst.instanceMatrix.needsUpdate = true
  reedRockInst.computeBoundingSphere()
  reeds.add(reedRockInst)

  // Low natural perimeter earthen berms with solid boundary colliders
  reeds.add(makeBox(4.5, 2.2, 88, -45, 1.0, -280, mats.foliageGrass))
  ctx.addCollider(-45, -280, 2.35, 44, { minY: -1, maxY: 11 })
  reeds.add(makeBox(4.5, 2.2, 88, 45, 1.0, -280, mats.foliageGrass))
  ctx.addCollider(45, -280, 2.35, 44, { minY: -1, maxY: 11 })
  reeds.add(makeBox(92, 2.2, 4.5, 0, 1.0, -322, mats.foliageGrass))
  ctx.addCollider(0, -322, 46, 2.35, { minY: -1, maxY: 11 })

  // Field of Reeds Educational Plaque
  ctx.addPlaque({
    id: 'plaque-field-of-reeds',
    title: 'حقل القصب (يارو)',
    subtitle: 'تصوّر الحياة الأبدية',
    location: 'مدخل حقل القصب',
    fact: 'تخيّل المصري القديم الجنة أو العالم الآخر السعيد على هيئة حقل أخضر خصب غني بالمياه والنباتات والخيرات يُدعى حقل القصب، ينعم فيه من ثبت صدقه وعدله عند الميزان.',
    reference: 'الكتاب المدرسي للدراسات الاجتماعية — الحياة الدينية (البعث والخلود وحقل القصب).',
    position: new THREE.Vector3(-4.2, 0.26, -242.2),
    radius: 3.4,
  })
  reeds.add(makeBox(0.55, 1.0, 0.42, -4.2, 0.76, -242.2, mats.sandstoneDark))
  reeds.add(makeBox(0.68, 0.36, 0.14, -4.2, 1.35, -242.2, mats.gold))
  ctx.addCollider(-4.2, -242.2, 0.38, 0.32)

  // =========================================================================
  // 4. CONCEALED STONE CHAMBER (x: 13..23, z: -302..-315), doorway x: 16.4..19.6
  // =========================================================================
  const chamber = new THREE.Group()
  chamber.name = 'Concealed Stone Chamber'
  chamber.add(makeBox(10.5, 0.42, 13.5, 18, 0.05, -308.5, mats.sandstoneLight))
  ctx.addFloor({ minX: 13, maxX: 23, minZ: -315, maxZ: -302, yStart: 0.26, priority: 7 })
  chamber.add(makeBox(4.2, 0.2, 2.2, 18, 0.16, -301.2, mats.sandstone))
  ctx.addFloor({ minX: 16, maxX: 20, minZ: -302.3, maxZ: -300.1, yStart: 0.26, priority: 7 })

  addWall(ctx, chamber, 13.2, 2.5, -308.5, 1.1, 5.0, 13.4, mats.sandstoneDark)
  addWall(ctx, chamber, 22.8, 2.5, -308.5, 1.1, 5.0, 13.4, mats.sandstoneDark)
  addWall(ctx, chamber, 18, 2.5, -314.8, 10.6, 5.0, 1.2, mats.sandstoneDark)
  addWall(ctx, chamber, 14.8, 2.5, -302, 3.2, 5.0, 1.1, mats.sandstoneDark)
  addWall(ctx, chamber, 21.2, 2.5, -302, 3.2, 5.0, 1.1, mats.sandstoneDark)
  chamber.add(makeBox(3.4, 1.2, 1.1, 18, 4.4, -302, mats.sandstoneDark))
  chamber.add(makeBox(10.6, 0.55, 13.6, 18, 5.15, -308.5, mats.sandstoneDark))

  // Interior Afterlife Mural + Lathe Alabaster Amphora Jars
  chamber.add(makeBox(5.8, 2.6, 0.16, 18, 2.5, -314.1, mats.muralReeds))
  const chamberJarGeo = buildChamberJarGeometry()
  for (const vx of [15.1, 20.9]) {
    const jar = new THREE.Mesh(chamberJarGeo, mats.casingLimestone)
    jar.position.set(vx, 0.26, -312.8)
    chamber.add(jar)
    ctx.addCollider(vx, -312.8, 0.34, 0.34)
  }

  // Central Lectern holding The Missing Papyrus
  chamber.add(makeBox(1.5, 0.9, 1.2, 18, 0.71, -311, mats.sandstoneDark))
  chamber.add(makeBox(1.7, 0.14, 1.4, 18, 1.2, -311, mats.bronze))
  ctx.addCollider(18, -311, 0.9, 0.75)

  const papyrusGroup = new THREE.Group()
  papyrusGroup.name = 'LAND Missing Papyrus'
  papyrusGroup.position.copy(LAND_EVIDENCE_RECORD.position)
  const scrollBody = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.92, 16), mats.sandstoneLight)
  scrollBody.rotation.z = Math.PI / 2
  const scrollBand = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.14, 16), mats.gold)
  scrollBand.rotation.z = Math.PI / 2
  const scrollSeal = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12), mats.lapis)
  scrollSeal.position.set(0, 0.17, 0.05)
  papyrusGroup.add(scrollBody, scrollBand, scrollSeal)
  chamber.add(papyrusGroup)

  const papyrusLight = new THREE.PointLight('#ffd47a', 1.6, 9, 2)
  papyrusLight.position.set(18, 2.3, -311)
  chamber.add(papyrusLight)

  reeds.add(chamber)

  // =========================================================================
  // 5. PAPYRUS CLUMPS, ARCHED DATE PALMS, LOTUS LILY PADS & GLIDING BIRDS
  // =========================================================================
  const reedPositions: Array<[number, number, number]> = []
  // Walk-through reed screen concealing chamber entrance (ZERO collider)
  for (let rx = 15.3; rx <= 20.7; rx += 0.42) {
    for (const rz of [-299.45, -300.15, -300.85]) {
      const jitter = Math.sin(rx * 5.3 + rz * 3.1) * 0.15
      reedPositions.push([rx + jitter, rz + Math.cos(rx * 3.7) * 0.14, 2.55 + Math.abs(jitter)])
    }
  }
  for (let i = 0; i < 290; i += 1) {
    const rx = Math.sin(i * 12.9898) * 34
    const rz = -243 - ((i * 37.7) % 66)
    if (Math.abs(rx) < 3.5 && rz > -276 && rz < -244) continue
    if (Math.abs(rx - 18) < 5 && rz < -301.5) continue
    if (Math.hypot(rx - 28, rz + 296) < 4.5) continue
    reedPositions.push([rx, rz, 1.45 + (i % 5) * 0.28])
  }

  const stemGeo = new THREE.CylinderGeometry(0.028, 0.048, 1, 6)
  const umbelGeo = new THREE.DodecahedronGeometry(0.18, 0)
  const reedStems = new THREE.InstancedMesh(stemGeo, mats.foliageReed, reedPositions.length)
  const reedPlumes = new THREE.InstancedMesh(umbelGeo, mats.reedPlume, reedPositions.length)
  reedPositions.forEach(([rx, rz, h], idx) => {
    const tiltX = Math.sin(idx * 1.7) * 0.11
    const tiltZ = Math.cos(idx * 2.1) * 0.11
    dummy.position.set(rx, -0.2 + h * 0.5, rz)
    dummy.rotation.set(tiltX, idx * 0.7, tiltZ)
    dummy.scale.set(1, h, 1)
    dummy.updateMatrix()
    reedStems.setMatrixAt(idx, dummy.matrix)

    dummy.position.set(rx + Math.sin(tiltZ) * 0.15, -0.2 + h + 0.06, rz + Math.sin(tiltX) * 0.15)
    dummy.scale.set(1.25, 0.68, 1.25)
    dummy.updateMatrix()
    reedPlumes.setMatrixAt(idx, dummy.matrix)
  })
  reedStems.instanceMatrix.needsUpdate = true
  reedPlumes.instanceMatrix.needsUpdate = true
  reedStems.computeBoundingSphere()
  reedPlumes.computeBoundingSphere()
  reeds.add(reedStems, reedPlumes)

  // Curved Arched Date Palms (grounded flush on dry banks/islands)
  const palmSpots: Array<[number, number, number]> = [
    [-22, -245, 7.2], [-28, -258, 8.0], [-25, -274, 7.5], [-29, -293, 8.2], [-20, -305, 7.6],
    [24, -246, 7.8], [30, -262, 8.4], [27, -278, 7.4], [33, -290, 8.1], [8, -304, 7.9],
    [-8, -298, 7.3], [-4.5, -243, 6.8],
  ]
  const curvedTrunkGeo = new THREE.CylinderGeometry(0.14, 0.27, 1, 10, 10)
  curvedTrunkGeo.translate(0, 0.5, 0)
  const trunkPosAttr = curvedTrunkGeo.attributes.position
  const bendAmount = 0.36
  for (let i = 0; i < trunkPosAttr.count; i += 1) {
    const t = trunkPosAttr.getY(i)
    trunkPosAttr.setX(i, trunkPosAttr.getX(i) + t * t * bendAmount)
  }
  curvedTrunkGeo.computeVertexNormals()

  const frondInnerGeo = new THREE.BoxGeometry(0.26, 0.05, 1.75)
  const frondOuterGeo = new THREE.BoxGeometry(0.2, 0.04, 1.45)
  const dateClusterGeo = new THREE.DodecahedronGeometry(0.28, 0)

  palmSpots.forEach(([px, pz, h], idx) => {
    const palm = new THREE.Group()
    palm.name = `Field Date Palm ${idx + 1}`
    palm.position.set(px, 0.08, pz)
    const leanAngle = idx * 1.35

    const trunk = new THREE.Mesh(curvedTrunkGeo, mats.palmTrunk)
    trunk.scale.set(1, h, 1)
    trunk.rotation.y = leanAngle
    palm.add(trunk)

    const crown = new THREE.Group()
    crown.position.set(Math.cos(leanAngle) * bendAmount, h, -Math.sin(leanAngle) * bendAmount)
    for (let dc = 0; dc < 3; dc += 1) {
      const ca = (dc / 3) * Math.PI * 2
      const cluster = new THREE.Mesh(dateClusterGeo, mats.gold)
      cluster.position.set(Math.cos(ca) * 0.34, -0.35, Math.sin(ca) * 0.34)
      cluster.scale.set(0.8, 1.3, 0.8)
      crown.add(cluster)
    }
    const frondCount = 10
    for (let f = 0; f < frondCount; f += 1) {
      const fa = (f / frondCount) * Math.PI * 2 + (idx % 3) * 0.2
      const frondArm = new THREE.Group()
      frondArm.rotation.y = fa
      const inner = new THREE.Mesh(frondInnerGeo, mats.palmFrond)
      inner.position.set(0, 0.32, 0.86)
      inner.rotation.x = -0.36
      const outer = new THREE.Mesh(frondOuterGeo, mats.palmFrond)
      outer.position.set(0, 0.14, 2.15)
      outer.rotation.x = 0.42
      frondArm.add(inner, outer)
      crown.add(frondArm)
    }
    palm.add(crown)
    reeds.add(palm)
    ctx.addCollider(px, pz, 0.36, 0.36)
  })

  // Floating Lotus Lily Pads & Blossoms cleanly resting at water surface y = +0.04
  const lotusSpots: Array<[number, number]> = []
  for (let i = 0; i < 54; i += 1) {
    const lx = ((i * 17.3) % 60) - 30
    const lz = -244 - ((i * 29.1) % 60)
    if (Math.abs(lx) < 3.2 && lz > -276 && lz < -261) continue
    if (Math.abs(lx - 18) < 7 && lz < -301) continue
    lotusSpots.push([lx, lz])
  }
  const padInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.46, 0.46, 0.03, 12), mats.waterLilyPad, lotusSpots.length)
  const lotusWhiteInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.18, 0), mats.lotusWhite, Math.ceil(lotusSpots.length / 2))
  const lotusPinkInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.18, 0), mats.lotusPink, Math.floor(lotusSpots.length / 2))
  let whiteIdx = 0
  let pinkIdx = 0
  lotusSpots.forEach(([lx, lz], idx) => {
    dummy.position.set(lx, 0.04, lz)
    dummy.rotation.set(0, idx * 0.9, 0)
    const pScale = 0.78 + (idx % 3) * 0.22
    dummy.scale.set(pScale, 1, pScale)
    dummy.updateMatrix()
    padInst.setMatrixAt(idx, dummy.matrix)

    dummy.position.set(lx, 0.11, lz)
    dummy.scale.set(1, 0.75, 1)
    dummy.updateMatrix()
    if (idx % 2 === 0 && whiteIdx < lotusWhiteInst.count) {
      lotusWhiteInst.setMatrixAt(whiteIdx++, dummy.matrix)
    } else if (pinkIdx < lotusPinkInst.count) {
      lotusPinkInst.setMatrixAt(pinkIdx++, dummy.matrix)
    }
  })
  padInst.instanceMatrix.needsUpdate = true
  lotusWhiteInst.instanceMatrix.needsUpdate = true
  lotusPinkInst.instanceMatrix.needsUpdate = true
  padInst.computeBoundingSphere()
  lotusWhiteInst.computeBoundingSphere()
  lotusPinkInst.computeBoundingSphere()
  reeds.add(padInst, lotusWhiteInst, lotusPinkInst)

  // Golden wildflowers on islands
  const flowerSpots: Array<[number, number]> = []
  for (let i = 0; i < 64; i += 1) {
    const fx = Math.cos(i * 19.3) * 20
    const fz = -244 - ((i * 23.1) % 58)
    flowerSpots.push([fx, fz])
  }
  const flowerInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.14, 0), mats.flowerGold, flowerSpots.length)
  flowerSpots.forEach(([fx, fz], idx) => {
    dummy.position.set(fx, 0.28, fz)
    dummy.rotation.set(0, idx, 0)
    dummy.scale.set(1, 0.7, 1)
    dummy.updateMatrix()
    flowerInst.setMatrixAt(idx, dummy.matrix)
  })
  flowerInst.instanceMatrix.needsUpdate = true
  flowerInst.computeBoundingSphere()
  reeds.add(flowerInst)

  // Gliding white ibis/heron birds
  const birds: Array<{ group: THREE.Group; wingL: THREE.Mesh; wingR: THREE.Mesh; cx: number; cz: number; radius: number; speed: number; phase: number; y: number }> = []
  const wingGeo = new THREE.BoxGeometry(0.65, 0.04, 0.22)
  for (let b = 0; b < 5; b += 1) {
    const bg = new THREE.Group()
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.46), mats.casingLimestone)
    const wingL = new THREE.Mesh(wingGeo, mats.casingLimestone)
    wingL.position.set(-0.34, 0, 0)
    const wingR = new THREE.Mesh(wingGeo, mats.casingLimestone)
    wingR.position.set(0.34, 0, 0)
    bg.add(body, wingL, wingR)
    reeds.add(bg)
    birds.push({
      group: bg,
      wingL,
      wingR,
      cx: (b - 2) * 8,
      cz: -265 - b * 8,
      radius: 9 + b * 2.5,
      speed: 0.38 + b * 0.06,
      phase: b * 1.4,
      y: 8.5 + b * 1.1,
    })
  }

  // =========================================================================
  // 6. THREE INTERACTIVE CLUE MARKERS (placed cleanly on +0.26 islands)
  // =========================================================================
  const clueMeshes = new Map<string, { group: THREE.Group; cap: THREE.Mesh }>()
  for (const clue of LAND_CLUES) {
    const cg = new THREE.Group()
    cg.position.set(clue.position.x, 0.26, clue.position.z)
    cg.add(makeBox(0.75, 0.95, 0.34, 0, 0.48, 0, mats.sandstone))
    const cap = makeBox(0.84, 0.22, 0.4, 0, 1.02, 0, mats.gold)
    cg.add(cap)
    cg.add(makeBox(0.45, 0.45, 0.06, 0, 0.62, 0.18, mats.lapis))
    reeds.add(cg)
    ctx.addCollider(clue.position.x, clue.position.z, 0.45, 0.32)
    clueMeshes.set(clue.id, { group: cg, cap })
  }

  // =========================================================================
  // 7. SEPARATE RETURN ROUTE ARCHWAY (28, 0.26, -296)
  // =========================================================================
  const returnArch = new THREE.Group()
  returnArch.position.set(28, 0.26, -296)
  returnArch.add(makeBox(0.85, 4.4, 1.1, -1.9, 2.2, 0, mats.sandstone))
  returnArch.add(makeBox(0.85, 4.4, 1.1, 1.9, 2.2, 0, mats.sandstone))
  returnArch.add(makeBox(4.8, 0.9, 1.25, 0, 4.75, 0, mats.sandstoneLight))
  const returnVeilMat = new THREE.MeshBasicMaterial({
    color: '#efc572',
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
  })
  const returnVeil = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 4.1), returnVeilMat)
  returnVeil.position.set(0, 2.1, 0)
  returnArch.add(returnVeil)
  reeds.add(returnArch)
  ctx.addCollider(26.1, -296, 0.45, 0.55)
  ctx.addCollider(29.9, -296, 0.45, 0.55)

  group.add(reeds)
  ctx.add(group, true, true)

  // State tracked for ceremonial & environmental animations
  let judgmentSolved = false
  let scaleMood: ScaleMood = 'idle'
  let activeFocus: JudgmentFocus | null = null
  let doorOpen = 0
  let targetDoorOpen = 0
  let beamAngle = 0.22
  let targetBeamAngle = 0.22
  let papyrusCollected = false
  let collectAnim = 0
  let returnRouteActive = false
  const collectDuration = 0.65
  const collectStartPos = LAND_EVIDENCE_RECORD.position.clone()
  const collectHandTarget = new THREE.Vector3()
  let papyrusCollectionPromise: Promise<void> = Promise.resolve()
  let resolvePapyrusCollectionAnimation: (() => void) | undefined
  const finishPapyrusCollectionAnimation = () => {
    resolvePapyrusCollectionAnimation?.()
    resolvePapyrusCollectionAnimation = undefined
    papyrusCollectionPromise = Promise.resolve()
  }

  const scalePos = new THREE.Vector3(0, 0.25, -208)
  const returnRoutePos = new THREE.Vector3(28, 0.26, -296)

  const applyTargetBeamAngle = () => {
    if (judgmentSolved || scaleMood === 'balanced') {
      targetBeamAngle = 0
    } else if (scaleMood === 'tilted') {
      targetBeamAngle = -0.28
    } else if (scaleMood === 'weighing') {
      targetBeamAngle = 0.09
    } else {
      targetBeamAngle = 0.22
    }
  }

  return {
    setJudgmentSolved(solved: boolean): void {
      judgmentSolved = solved
      targetDoorOpen = solved ? 1 : 0
      if (solved) scaleMood = 'balanced'
      sealLockBar.visible = !solved
      applyTargetBeamAngle()
      judgmentDoorCollider.active = !solved
    },
    setScaleMood(mood: ScaleMood): void {
      scaleMood = judgmentSolved ? 'balanced' : mood
      applyTargetBeamAngle()
    },
    setJudgmentFocus(focus: JudgmentFocus | null): void {
      activeFocus = focus
    },
    attachOsirisGlb(template: THREE.Object3D): void {
      osirisKioskBuild.glbMount.clear()
      osirisKioskBuild.glbMount.add(template)
      osirisKioskBuild.fallbackFigure.visible = false
    },
    setClueCollected(id: string, collected: boolean): void {
      const entry = clueMeshes.get(id)
      if (!entry) return
      entry.cap.material = collected ? mats.bronze : mats.gold
    },
    setPapyrusCollected(collected: boolean, animate = false): void {
      papyrusCollected = collected
      if (!collected) {
        finishPapyrusCollectionAnimation()
        collectAnim = 0
        papyrusGroup.visible = true
        papyrusGroup.position.copy(LAND_EVIDENCE_RECORD.position)
        papyrusGroup.scale.setScalar(1)
        papyrusLight.intensity = 1.6
      } else if (animate) {
        finishPapyrusCollectionAnimation()
        collectStartPos.copy(papyrusGroup.position)
        collectAnim = 0.01
        papyrusCollectionPromise = new Promise<void>(resolve => {
          resolvePapyrusCollectionAnimation = resolve
        })
      } else {
        finishPapyrusCollectionAnimation()
        papyrusGroup.visible = false
        papyrusLight.intensity = 0.3
      }
    },
    waitForPapyrusCollectionAnimation: () => papyrusCollectionPromise,
    setReturnRouteActive(active: boolean): void {
      returnRouteActive = active
    },
    isShallowWater(x: number, z: number, y: number): boolean {
      return z <= -241 && z >= -313.5 && Math.abs(x) <= 35 && y < -0.04
    },
    getScalePosition: () => scalePos,
    getReturnRoutePosition: () => returnRoutePos,
    getAssessorsCount: () => assessorGroups.length,
    getFocusPose(focus: JudgmentFocus): { pos: THREE.Vector3; target: THREE.Vector3 } {
      if (focus === 'assessors') {
        return {
          pos: new THREE.Vector3(-1.2, 2.35, -196.5),
          target: new THREE.Vector3(-4.2, 1.45, -208.5),
        }
      }
      if (focus === 'scale') {
        return {
          pos: new THREE.Vector3(0.4, 2.35, -202.2),
          target: new THREE.Vector3(-0.6, 2.15, -208.5),
        }
      }
      if (focus === 'thoth') {
        return {
          pos: new THREE.Vector3(0.2, 2.4, -205.5),
          target: new THREE.Vector3(3.4, 1.75, -214.0),
        }
      }
      if (focus === 'door') {
        return {
          pos: new THREE.Vector3(0.0, 2.6, -214.5),
          target: new THREE.Vector3(0.0, 2.7, -225.5),
        }
      }
      return {
        pos: new THREE.Vector3(0.0, 3.05, -197.8),
        target: new THREE.Vector3(0.0, 2.15, -210.5),
      }
    },
    step(dt: number, elapsed: number, playerPos?: THREE.Vector3, playerYaw?: number): void {
      const sway = scaleMood === 'weighing'
        ? Math.sin(elapsed * 3.8) * 0.09
        : judgmentSolved || scaleMood === 'balanced'
          ? 0
          : Math.sin(elapsed * 1.4) * 0.025
      beamAngle = THREE.MathUtils.lerp(beamAngle, targetBeamAngle, Math.min(1, dt * 4.5))
      scaleBeam.rotation.z = beamAngle + sway
      leftPan.rotation.z = -scaleBeam.rotation.z
      rightPan.rotation.z = -scaleBeam.rotation.z

      // Expressive god/creature animations during guided trial
      anubisBuild.armRig.rotation.x = scaleMood === 'weighing'
        ? Math.sin(elapsed * 2.6) * 0.14 - 0.12
        : 0
      ammitBuild.jawRig.rotation.x = scaleMood === 'tilted'
        ? 0.24 + Math.abs(Math.sin(elapsed * 7.5)) * 0.18
        : 0.03 + Math.sin(elapsed * 1.6) * 0.02
      thothBuild.armRig.rotation.y = activeFocus === 'thoth'
        ? Math.sin(elapsed * 5.2) * 0.18
        : Math.sin(elapsed * 1.2) * 0.04
      maatBuild.crownFeather.rotation.z = Math.sin(elapsed * 1.5) * 0.03

      doorOpen = THREE.MathUtils.lerp(doorOpen, targetDoorOpen, Math.min(1, dt * 2.4))
      doorLeft.position.x = -1.78 - doorOpen * 2.65
      doorRight.position.x = 1.78 + doorOpen * 2.65

      if (!papyrusCollected) {
        papyrusGroup.position.y = LAND_EVIDENCE_RECORD.position.y + Math.sin(elapsed * 2.2) * 0.06
        papyrusGroup.rotation.y = elapsed * 0.7
      } else if (collectAnim > 0 && collectAnim < collectDuration) {
        collectAnim = Math.min(collectDuration, collectAnim + dt)
        const p = collectAnim / collectDuration
        const ease = 1 - Math.pow(1 - p, 3)
        if (playerPos) {
          const yaw = playerYaw ?? 0
          collectHandTarget.set(
            playerPos.x + Math.sin(yaw) * 0.45 + Math.cos(yaw) * 0.24,
            playerPos.y + 1.18,
            playerPos.z + Math.cos(yaw) * 0.45 - Math.sin(yaw) * 0.24,
          )
          papyrusGroup.position.lerpVectors(collectStartPos, collectHandTarget, ease)
          papyrusGroup.position.y += Math.sin(p * Math.PI) * 0.35
          papyrusGroup.rotation.y += dt * 6.5
          papyrusGroup.scale.setScalar(THREE.MathUtils.lerp(1, 0.28, ease))
        } else {
          papyrusGroup.position.y = LAND_EVIDENCE_RECORD.position.y + p * 1.15
          papyrusGroup.rotation.y += dt * 6
          papyrusGroup.scale.setScalar(Math.max(0.01, 1 - p))
        }
        papyrusLight.intensity = 2.6 * (1 - p)
        if (collectAnim >= collectDuration) {
          papyrusGroup.visible = false
          papyrusLight.intensity = 0.3
          finishPapyrusCollectionAnimation()
        }
      }

      returnVeilMat.opacity = returnRouteActive ? 0.34 + Math.sin(elapsed * 3.1) * 0.09 : 0

      for (const b of birds) {
        const a = elapsed * b.speed + b.phase
        const nx = b.cx + Math.cos(a) * b.radius
        const nz = b.cz + Math.sin(a) * b.radius
        b.group.position.set(nx, b.y + Math.sin(elapsed * 1.6 + b.phase) * 0.35, nz)
        b.group.rotation.y = -a
        const flap = Math.sin(elapsed * 6.5 + b.phase) * 0.28
        b.wingL.rotation.z = flap
        b.wingR.rotation.z = -flap
      }
    },
  }
}
