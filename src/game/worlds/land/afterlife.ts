import * as THREE from 'three'
import type { BoxCollider } from '../../archive/types'
import type { LandMaterials } from './materials'
import {
  LAND_CLUES,
  LAND_EVIDENCE_RECORD,
  type LandBuildContext,
} from './types'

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

export type AfterlifeRig = {
  setJudgmentSolved: (solved: boolean) => void
  setClueCollected: (id: string, collected: boolean) => void
  setPapyrusCollected: (collected: boolean, animate?: boolean) => void
  setReturnRouteActive: (active: boolean) => void
  isShallowWater: (x: number, z: number, y: number) => boolean
  getScalePosition: () => THREE.Vector3
  getReturnRoutePosition: () => THREE.Vector3
  step: (dt: number, elapsed: number) => void
}

export function buildAfterlifeSection(ctx: LandBuildContext, mats: LandMaterials): AfterlifeRig {
  const group = new THREE.Group()
  group.name = 'Judgment Hall and Field of Reeds'

  // =========================================================================
  // 1. JUDGMENT HALL (x: -13.5..13.5, z: -190..-226)
  // Educational reconstruction: Monumental entrance, Weighing mural, animated balance scale
  // =========================================================================
  const hall = new THREE.Group()
  hall.name = 'Judgment Hall'

  // Hall raised floor + entry/exit ramps
  hall.add(makeBox(27, 0.25, 36, 0, 0.125, -208, mats.sandstoneLight))
  ctx.addFloor({ minX: -13.5, maxX: 13.5, minZ: -226, maxZ: -190, yStart: 0.25, priority: 2 })
  hall.add(makeBox(7.2, 0.16, 2.4, 0, 0.08, -188.9, mats.sandstoneLight))
  ctx.addFloor({ minX: -3.6, maxX: 3.6, minZ: -190.1, maxZ: -187.7, yStart: 0.25, yEnd: 0, axis: 'z', priority: 3 })
  hall.add(makeBox(7.2, 0.16, 2.4, 0, 0.08, -227.1, mats.sandstoneLight))
  ctx.addFloor({ minX: -3.6, maxX: 3.6, minZ: -228.4, maxZ: -225.9, yStart: 0, yEnd: 0.25, axis: 'z', priority: 3 })

  // Entrance facade z = -190 (doorway x in [-3.2, 3.2])
  addWall(ctx, hall, -8.5, 4.2, -190, 10, 8.4, 1.8, mats.sandstone)
  addWall(ctx, hall, 8.5, 4.2, -190, 10, 8.4, 1.8, mats.sandstone)
  hall.add(makeBox(6.8, 2.2, 1.9, 0, 7.3, -190, mats.sandstoneLight))
  hall.add(makeBox(27.8, 0.55, 2.3, 0, 8.65, -190, mats.sandstoneDark))

  // Side walls (x = +/-13.5)
  addWall(ctx, hall, -13.5, 3.8, -208, 1.2, 7.6, 36, mats.sandstone)
  addWall(ctx, hall, 13.5, 3.8, -208, 1.2, 7.6, 36, mats.sandstone)

  // North exit wall z = -225.5 (doorway x in [-3.2, 3.2])
  addWall(ctx, hall, -8.5, 4.0, -225.5, 10, 8.0, 1.6, mats.sandstone)
  addWall(ctx, hall, 8.5, 4.0, -225.5, 10, 8.0, 1.6, mats.sandstone)
  hall.add(makeBox(6.8, 2.2, 1.7, 0, 6.9, -225.5, mats.sandstoneLight))

  // Roof beams & partial open clerestory bays
  hall.add(makeBox(27, 0.6, 8.5, 0, 8.0, -208, mats.sandstoneDark))
  for (const rz of [-196, -218]) {
    hall.add(makeBox(27, 0.5, 1.6, 0, 7.9, rz, mats.sandstoneDark))
  }

  // Instanced interior columns (8 columns flanking aisle)
  const colPositions: Array<[number, number]> = [
    [-5.6, -195], [5.6, -195],
    [-5.6, -203], [5.6, -203],
    [-5.6, -213], [5.6, -213],
    [-5.6, -220], [5.6, -220],
  ]
  const colGeo = new THREE.CylinderGeometry(0.62, 0.72, 7.4, 14)
  const colInst = new THREE.InstancedMesh(colGeo, mats.sandstoneLight, colPositions.length)
  const dummy = new THREE.Object3D()
  colPositions.forEach(([cx, cz], idx) => {
    dummy.position.set(cx, 3.95, cz)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(1, 1, 1)
    dummy.updateMatrix()
    colInst.setMatrixAt(idx, dummy.matrix)
    ctx.addCollider(cx, cz, 0.72, 0.72)
  })
  colInst.instanceMatrix.needsUpdate = true
  hall.add(colInst)

  // Weighing of the Heart Mural (mounted on west and east walls + main north-west focal panel)
  const muralWest = makeBox(0.18, 4.2, 8.6, -12.75, 3.4, -208, mats.muralJudgment)
  hall.add(muralWest)
  const muralEast = makeBox(0.18, 4.2, 8.6, 12.75, 3.4, -208, mats.muralJudgment)
  hall.add(muralEast)

  // Judgment Educational Plaque at entrance
  ctx.addPlaque({
    id: 'plaque-judgment-hall',
    title: 'قاعة الحساب — محاكمة الميت',
    subtitle: 'إعادة بناء تعليمية',
    location: 'قاعة الحساب وميزان ماعت',
    fact: 'اعتقد المصري القديم أن المتوفى يقف أمام محكمة إلهية يُوزن فيها قلبه في كفّة مقابل ريشة الإلهة ماعت (إلهة الحق والصدق والعدل) في الكفّة الأخرى، فإذا رجحت أعماله الصالحة دخل حياة النعيم في حقل القصب. هذه القاعة إعادة بناء تعليمية لتوضيح الفكرة الدينية وليست بناءً أثريًا مفردًا بهذا الاسم.',
    reference: 'الكتاب المدرسي للدراسات الاجتماعية — الحياة الدينية (الاعتقاد في الحساب بعد الموت).',
    position: new THREE.Vector3(4.2, 0.25, -193.5),
    radius: 3.4,
  })
  hall.add(makeBox(0.55, 1.1, 0.45, 4.2, 0.8, -193.5, mats.sandstoneDark))
  hall.add(makeBox(0.7, 0.4, 0.16, 4.2, 1.45, -193.5, mats.gold))
  ctx.addCollider(4.2, -193.5, 0.4, 0.35)

  // Central Animated Balance Scale at (0, 0.25, -208)
  const scaleGroup = new THREE.Group()
  scaleGroup.position.set(0, 0.25, -208)
  scaleGroup.add(makeBox(3.4, 0.36, 2.8, 0, 0.18, 0, mats.sandstoneDark))
  scaleGroup.add(makeBox(2.4, 0.42, 1.9, 0, 0.56, 0, mats.basalt))
  // Post
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 2.9, 12), mats.gold)
  post.position.set(0, 2.1, 0)
  scaleGroup.add(post)
  const fulcrumRing = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 8, 16), mats.gold)
  fulcrumRing.position.set(0, 3.48, 0)
  scaleGroup.add(fulcrumRing)

  // Pivoting beam
  const scaleBeam = new THREE.Group()
  scaleBeam.position.set(0, 3.48, 0)
  scaleBeam.add(makeBox(3.1, 0.12, 0.14, 0, 0, 0, mats.gold))

  const makePan = (xOffset: number, emblemColorMat: THREE.Material, isFeather: boolean): THREE.Group => {
    const pan = new THREE.Group()
    pan.position.set(xOffset, -0.04, 0)
    // Suspension rods
    for (const zOff of [-0.22, 0.22]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.05, 6), mats.bronze)
      rod.position.set(0, -0.54, zOff)
      pan.add(rod)
    }
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.36, 0.08, 16), mats.gold)
    dish.position.set(0, -1.08, 0)
    pan.add(dish)
    if (isFeather) {
      const feather = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 0.06), emblemColorMat)
      feather.position.set(0, -0.74, 0)
      feather.rotation.z = -0.15
      pan.add(feather)
    } else {
      const heart = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), emblemColorMat)
      heart.scale.set(0.9, 1.15, 0.85)
      heart.position.set(0, -0.82, 0)
      pan.add(heart)
    }
    return pan
  }

  const leftPan = makePan(-1.35, mats.redGranite, false) // Heart vessel
  const rightPan = makePan(1.35, mats.lapis, true) // Feather of Ma'at
  scaleBeam.add(leftPan, rightPan)
  scaleGroup.add(scaleBeam)
  hall.add(scaleGroup)
  ctx.addCollider(0, -208, 1.75, 1.45)

  // Judgment Exit Doors at (0, -225.5)
  const doorLeft = makeBox(3.2, 5.8, 0.55, -1.62, 3.15, -225.5, mats.bronze)
  const doorRight = makeBox(3.2, 5.8, 0.55, 1.62, 3.15, -225.5, mats.bronze)
  doorLeft.add(makeBox(1.8, 4.2, 0.62, 0, 0, 0, mats.gold))
  doorRight.add(makeBox(1.8, 4.2, 0.62, 0, 0, 0, mats.gold))
  hall.add(doorLeft, doorRight)
  const judgmentDoorCollider: BoxCollider = ctx.addCollider(0, -225.5, 3.25, 0.45)

  group.add(hall)

  // =========================================================================
  // 2. MONUMENTAL GATEWAY & TRANSITION TO FIELD OF REEDS (z: -226 .. -238)
  // =========================================================================
  hall.add(makeBox(8.6, 0.16, 11.5, 0, 0.04, -232.5, mats.sandstoneLight))
  // Stone gateway framing at z = -236
  addWall(ctx, group, -7.2, 3.6, -236, 7.6, 7.2, 1.8, mats.sandstone)
  addWall(ctx, group, 7.2, 3.6, -236, 7.6, 7.2, 1.8, mats.sandstone)
  group.add(makeBox(7.2, 1.6, 1.9, 0, 6.4, -236, mats.sandstoneLight))

  // =========================================================================
  // 3. FIELD OF REEDS (حقل القصب, x: -46..46, z: -236..-322)
  // =========================================================================
  const reeds = new THREE.Group()
  reeds.name = 'Field of Reeds'

  // Lush meadow perimeter terraces framing the sunken waterways
  reeds.add(makeBox(92, 0.12, 88, 0, -0.26, -279, mats.mudbrickDark)) // underwater canal bed
  reeds.add(makeBox(86, 0.08, 72, 0, 0.04, -277, mats.waterMaterial)) // animated shallow water surface

  // Dry grassy shores & raised islands (above water at y = +0.12)
  const addIsland = (x: number, z: number, w: number, d: number, y = 0.12) => {
    reeds.add(makeBox(w, 0.48, d, x, y - 0.24, z, mats.foliageGrass))
    ctx.addFloor({ minX: x - w * 0.5, maxX: x + w * 0.5, minZ: z - d * 0.5, maxZ: z + d * 0.5, yStart: y, priority: 4 })
  }

  // Shallow water floor over entire marsh basin (priority 2, y = -0.22 so wading works seamlessly!)
  ctx.addFloor({ minX: -36, maxX: 36, minZ: -315, maxZ: -241, yStart: -0.22, priority: 2 })

  // Outer banks
  addIsland(-40, -278, 12, 86, 0.18)
  addIsland(40, -278, 12, 86, 0.18)
  addIsland(0, -317, 92, 12, 0.18)
  addIsland(0, -239, 92, 6, 0.14)

  // Interior raised earthen walkways & lush islands
  addIsland(0, -245, 12, 8, 0.14)      // south arrival meadow
  addIsland(-16, -249, 10, 9, 0.15)    // Clue 1 western shore
  addIsland(0, -259, 10, 9, 0.14)      // central island south of main bridge
  addIsland(16, -267, 10, 9, 0.15)     // Clue 2 eastern channel bank
  addIsland(0, -278, 12, 9, 0.14)      // northern crossroads island
  addIsland(-15, -285, 10, 9, 0.15)    // Clue 3 northwest bank
  addIsland(18, -296, 18, 10, 0.16)    // northeastern chamber approach & return bank
  addIsland(28, -296, 8, 10, 0.18)     // return route pad

  // Stone Bridges spanning shallow waterways (floorY = +0.46 with ramps on approaches)
  const buildBridge = (cx: number, cz: number, lenX: number, lenZ: number, along: 'x' | 'z') => {
    const deck = makeBox(lenX, 0.24, lenZ, cx, 0.34, cz, mats.sandstoneLight)
    reeds.add(deck)
    ctx.addFloor({ minX: cx - lenX * 0.5, maxX: cx + lenX * 0.5, minZ: cz - lenZ * 0.5, maxZ: cz + lenZ * 0.5, yStart: 0.46, priority: 6 })
    if (along === 'x') {
      // Side parapets (low curbs) & west/east ramps
      reeds.add(makeBox(lenX, 0.42, 0.25, cx, 0.62, cz - lenZ * 0.5 + 0.12, mats.sandstoneDark))
      reeds.add(makeBox(lenX, 0.42, 0.25, cx, 0.62, cz + lenZ * 0.5 - 0.12, mats.sandstoneDark))
      ctx.addCollider(cx, cz - lenZ * 0.5 + 0.12, lenX * 0.5, 0.16)
      ctx.addCollider(cx, cz + lenZ * 0.5 - 0.12, lenX * 0.5, 0.16)
      // End ramps
      reeds.add(makeBox(1.8, 0.22, lenZ * 0.85, cx - lenX * 0.5 - 0.8, 0.2, cz, mats.sandstone))
      reeds.add(makeBox(1.8, 0.22, lenZ * 0.85, cx + lenX * 0.5 + 0.8, 0.2, cz, mats.sandstone))
      ctx.addFloor({ minX: cx - lenX * 0.5 - 1.7, maxX: cx - lenX * 0.5, minZ: cz - lenZ * 0.45, maxZ: cz + lenZ * 0.45, yStart: 0.12, yEnd: 0.46, axis: 'x', priority: 6 })
      ctx.addFloor({ minX: cx + lenX * 0.5, maxX: cx + lenX * 0.5 + 1.7, minZ: cz - lenZ * 0.45, maxZ: cz + lenZ * 0.45, yStart: 0.46, yEnd: 0.12, axis: 'x', priority: 6 })
    } else {
      reeds.add(makeBox(0.25, 0.42, lenZ, cx - lenX * 0.5 + 0.12, 0.62, cz, mats.sandstoneDark))
      reeds.add(makeBox(0.25, 0.42, lenZ, cx + lenX * 0.5 - 0.12, 0.62, cz, mats.sandstoneDark))
      ctx.addCollider(cx - lenX * 0.5 + 0.12, cz, 0.16, lenZ * 0.5)
      ctx.addCollider(cx + lenX * 0.5 - 0.12, cz, 0.16, lenZ * 0.5)
      reeds.add(makeBox(lenX * 0.85, 0.22, 1.8, cx, 0.2, cz + lenZ * 0.5 + 0.8, mats.sandstone))
      reeds.add(makeBox(lenX * 0.85, 0.22, 1.8, cx, 0.2, cz - lenZ * 0.5 - 0.8, mats.sandstone))
      ctx.addFloor({ minX: cx - lenX * 0.45, maxX: cx + lenX * 0.45, minZ: cz + lenZ * 0.5, maxZ: cz + lenZ * 0.5 + 1.7, yStart: 0.46, yEnd: 0.12, axis: 'z', priority: 6 })
      ctx.addFloor({ minX: cx - lenX * 0.45, maxX: cx + lenX * 0.45, minZ: cz - lenZ * 0.5 - 1.7, maxZ: cz - lenZ * 0.5, yStart: 0.12, yEnd: 0.46, axis: 'z', priority: 6 })
    }
  }

  buildBridge(-8, -249, 6.2, 3.4, 'x') // Western bridge leading toward Clue 1
  buildBridge(0, -268.5, 3.6, 8.2, 'z') // Central north-south bridge
  buildBridge(10.5, -281, 6.8, 3.4, 'x') // Northeast bridge

  // Cliff outcrops enclosing the Field of Reeds north & sides
  addWall(ctx, reeds, -45, 5.5, -280, 4.5, 11, 88, mats.sandstoneDark)
  addWall(ctx, reeds, 45, 5.5, -280, 4.5, 11, 88, mats.sandstoneDark)
  addWall(ctx, reeds, 0, 5.5, -322, 92, 11, 4.5, mats.sandstoneDark)

  // Field of Reeds Educational Plaque
  ctx.addPlaque({
    id: 'plaque-field-of-reeds',
    title: 'حقل القصب (يارو)',
    subtitle: 'تصوّر الحياة الأبدية',
    location: 'مدخل حقل القصب',
    fact: 'تخيّل المصري القديم الجنة أو العالم الآخر السعيد على هيئة حقل أخضر خصب غني بالمياه والنباتات والخيرات يُدعى حقل القصب، ينعم فيه من ثبت صدقه وعدله عند الميزان.',
    reference: 'الكتاب المدرسي للدراسات الاجتماعية — الحياة الدينية (البعث والخلود وحقل القصب).',
    position: new THREE.Vector3(-4.2, 0.15, -242),
    radius: 3.4,
  })
  reeds.add(makeBox(0.55, 1.0, 0.42, -4.2, 0.65, -242, mats.sandstoneDark))
  reeds.add(makeBox(0.68, 0.36, 0.14, -4.2, 1.24, -242, mats.gold))
  ctx.addCollider(-4.2, -242, 0.38, 0.32)

  // =========================================================================
  // 4. CONCEALED STONE CHAMBER (x: 13..23, z: -302..-315), doorway x: 16.4..19.6
  // Screened externally by dense walk-through papyrus reeds (zero collider on entrance reeds!)
  // =========================================================================
  const chamber = new THREE.Group()
  chamber.name = 'Concealed Stone Chamber'
  chamber.add(makeBox(10.5, 0.4, 13.5, 18, 0, -308.5, mats.sandstoneLight))
  ctx.addFloor({ minX: 13, maxX: 23, minZ: -315, maxZ: -302, yStart: 0.2, priority: 7 })
  // Approach ramp through reed screen
  chamber.add(makeBox(4.2, 0.16, 2.2, 18, 0.1, -301.2, mats.sandstone))
  ctx.addFloor({ minX: 16, maxX: 20, minZ: -302.3, maxZ: -300.1, yStart: 0.2, yEnd: 0.16, axis: 'z', priority: 7 })

  // Walls (south doorway x in [16.4, 19.6] stays open!)
  addWall(ctx, chamber, 13.2, 2.5, -308.5, 1.1, 5.0, 13.4, mats.sandstoneDark)
  addWall(ctx, chamber, 22.8, 2.5, -308.5, 1.1, 5.0, 13.4, mats.sandstoneDark)
  addWall(ctx, chamber, 18, 2.5, -314.8, 10.6, 5.0, 1.2, mats.sandstoneDark)
  addWall(ctx, chamber, 14.8, 2.5, -302, 3.2, 5.0, 1.1, mats.sandstoneDark)
  addWall(ctx, chamber, 21.2, 2.5, -302, 3.2, 5.0, 1.1, mats.sandstoneDark)
  chamber.add(makeBox(3.4, 1.2, 1.1, 18, 4.4, -302, mats.sandstoneDark)) // doorway lintel
  chamber.add(makeBox(10.6, 0.55, 13.6, 18, 5.15, -308.5, mats.sandstoneDark)) // roof

  // Interior Afterlife Mural + Vessels + Plaque
  chamber.add(makeBox(5.8, 2.6, 0.16, 18, 2.5, -314.1, mats.muralReeds))
  for (const vx of [15.1, 20.9]) {
    const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.72, 12), mats.sandstoneLight)
    jar.position.set(vx, 0.56, -312.8)
    chamber.add(jar)
    ctx.addCollider(vx, -312.8, 0.3, 0.3)
  }

  // Central Lectern holding The Missing Papyrus
  chamber.add(makeBox(1.5, 0.9, 1.2, 18, 0.65, -311, mats.sandstoneDark))
  chamber.add(makeBox(1.7, 0.14, 1.4, 18, 1.14, -311, mats.bronze))
  ctx.addCollider(18, -311, 0.9, 0.75)

  const papyrusGroup = new THREE.Group()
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
  // 5. INSTANCED PAPYRUS REEDS, PALMS, GRASS, FLOWERS & GLIDING BIRDS
  // =========================================================================
  const reedPositions: Array<[number, number, number]> = []
  // Reed screen densely concealing chamber entrance (x: 15.2..20.8, z: -299.6..-301.2) — NO COLLIDER!
  for (let rx = 15.4; rx <= 20.6; rx += 0.52) {
    for (const rz of [-299.5, -300.2, -300.8]) {
      const jitter = Math.sin(rx * 5.3 + rz * 3.1) * 0.18
      reedPositions.push([rx + jitter, rz + Math.cos(rx * 3.7) * 0.15, 2.55 + Math.abs(jitter)])
    }
  }
  // Marsh-wide natural papyrus clusters along channels
  for (let i = 0; i < 240; i += 1) {
    const rx = Math.sin(i * 12.9898) * 34
    const rz = -243 - ((i * 37.7) % 66)
    // Keep main bridges & Clue immediate spots readable
    if (Math.abs(rx) < 3.5 && rz > -276 && rz < -244) continue
    if (Math.abs(rx - 18) < 5 && rz < -301.5) continue
    if (Math.hypot(rx - 28, rz + 296) < 4.5) continue
    reedPositions.push([rx, rz, 1.45 + (i % 5) * 0.28])
  }

  const stemGeo = new THREE.CylinderGeometry(0.035, 0.055, 1, 6)
  const plumeGeo = new THREE.ConeGeometry(0.14, 0.42, 6)
  const reedStems = new THREE.InstancedMesh(stemGeo, mats.foliageReed, reedPositions.length)
  const reedPlumes = new THREE.InstancedMesh(plumeGeo, mats.reedPlume, reedPositions.length)
  reedPositions.forEach(([rx, rz, h], idx) => {
    dummy.position.set(rx, -0.2 + h * 0.5, rz)
    dummy.rotation.set(Math.sin(idx) * 0.08, idx * 0.7, Math.cos(idx) * 0.08)
    dummy.scale.set(1, h, 1)
    dummy.updateMatrix()
    reedStems.setMatrixAt(idx, dummy.matrix)

    dummy.position.set(rx, -0.2 + h + 0.15, rz)
    dummy.scale.set(1, 1, 1)
    dummy.updateMatrix()
    reedPlumes.setMatrixAt(idx, dummy.matrix)
  })
  reedStems.instanceMatrix.needsUpdate = true
  reedPlumes.instanceMatrix.needsUpdate = true
  reeds.add(reedStems, reedPlumes)

  // Date Palms (Instanced trunks + crowns)
  const palmSpots: Array<[number, number, number]> = [
    [-22, -245, 7.2], [-28, -258, 8.0], [-25, -274, 7.5], [-29, -293, 8.2], [-20, -305, 7.6],
    [24, -246, 7.8], [30, -262, 8.4], [27, -278, 7.4], [33, -290, 8.1], [8, -304, 7.9],
    [-8, -298, 7.3], [-3, -243, 6.8],
  ]
  const trunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.34, 1, 8), mats.palmTrunk, palmSpots.length)
  const crownInst = new THREE.InstancedMesh(new THREE.ConeGeometry(2.3, 1.8, 7), mats.palmFrond, palmSpots.length)
  palmSpots.forEach(([px, pz, h], idx) => {
    dummy.position.set(px, h * 0.5, pz)
    dummy.rotation.set(0.05, idx, -0.04)
    dummy.scale.set(1, h, 1)
    dummy.updateMatrix()
    trunkInst.setMatrixAt(idx, dummy.matrix)

    dummy.position.set(px, h + 0.4, pz)
    dummy.rotation.set(0, idx * 0.9, 0)
    dummy.scale.set(1, 1, 1)
    dummy.updateMatrix()
    crownInst.setMatrixAt(idx, dummy.matrix)
    ctx.addCollider(px, pz, 0.35, 0.35)
  })
  trunkInst.instanceMatrix.needsUpdate = true
  crownInst.instanceMatrix.needsUpdate = true
  reeds.add(trunkInst, crownInst)

  // Flowers along islands (Instanced)
  const flowerSpots: Array<[number, number]> = []
  for (let i = 0; i < 60; i += 1) {
    const fx = Math.cos(i * 19.3) * 20
    const fz = -244 - ((i * 23.1) % 58)
    flowerSpots.push([fx, fz])
  }
  const flowerInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.14, 0), mats.flowerGold, flowerSpots.length)
  flowerSpots.forEach(([fx, fz], idx) => {
    dummy.position.set(fx, 0.22, fz)
    dummy.rotation.set(0, idx, 0)
    dummy.scale.set(1, 0.7, 1)
    dummy.updateMatrix()
    flowerInst.setMatrixAt(idx, dummy.matrix)
  })
  flowerInst.instanceMatrix.needsUpdate = true
  reeds.add(flowerInst)

  // Gliding birds high above the Field of Reeds (atmospheric motion)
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
  // 6. THREE INTERACTIVE CLUE MARKERS (NEVER auto-examined)
  // =========================================================================
  const clueMeshes = new Map<string, { group: THREE.Group; cap: THREE.Mesh }>()
  for (const clue of LAND_CLUES) {
    const cg = new THREE.Group()
    cg.position.copy(clue.position)
    cg.add(makeBox(0.75, 0.95, 0.34, 0, 0.48, 0, mats.sandstone))
    const cap = makeBox(0.84, 0.22, 0.4, 0, 1.02, 0, mats.gold)
    cg.add(cap)
    cg.add(makeBox(0.45, 0.45, 0.06, 0, 0.62, 0.18, mats.lapis))
    reeds.add(cg)
    ctx.addCollider(clue.position.x, clue.position.z, 0.45, 0.32)
    clueMeshes.set(clue.id, { group: cg, cap })
  }

  // =========================================================================
  // 7. SEPARATE RETURN ROUTE ARCHWAY (28, 0.18, -296)
  // Active once Missing Papyrus is collected -> transports straight back to LAND entrance
  // =========================================================================
  const returnArch = new THREE.Group()
  returnArch.position.set(28, 0.18, -296)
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

  // State tracked for animations
  let judgmentSolved = false
  let doorOpen = 0
  let targetDoorOpen = 0
  let beamAngle = 0.22
  let targetBeamAngle = 0.22
  let papyrusCollected = false
  let collectAnim = 0
  let returnRouteActive = false

  const scalePos = new THREE.Vector3(0, 0.25, -208)
  const returnRoutePos = new THREE.Vector3(28, 0.18, -296)

  return {
    setJudgmentSolved(solved: boolean): void {
      judgmentSolved = solved
      targetDoorOpen = solved ? 1 : 0
      targetBeamAngle = solved ? 0 : 0.22
      judgmentDoorCollider.active = !solved
    },
    setClueCollected(id: string, collected: boolean): void {
      const entry = clueMeshes.get(id)
      if (!entry) return
      entry.cap.material = collected ? mats.bronze : mats.gold
    },
    setPapyrusCollected(collected: boolean, animate = false): void {
      papyrusCollected = collected
      if (!collected) {
        collectAnim = 0
        papyrusGroup.visible = true
        papyrusGroup.position.copy(LAND_EVIDENCE_RECORD.position)
        papyrusGroup.scale.setScalar(1)
        papyrusLight.intensity = 1.6
      } else if (animate) {
        collectAnim = 0.01
      } else {
        papyrusGroup.visible = false
        papyrusLight.intensity = 0.3
      }
    },
    setReturnRouteActive(active: boolean): void {
      returnRouteActive = active
    },
    isShallowWater(x: number, z: number, y: number): boolean {
      return z <= -241 && z >= -315 && Math.abs(x) <= 35 && y < -0.04
    },
    getScalePosition: () => scalePos,
    getReturnRoutePosition: () => returnRoutePos,
    step(dt: number, elapsed: number): void {
      // Smooth balance beam & doors
      beamAngle = THREE.MathUtils.lerp(beamAngle, targetBeamAngle, Math.min(1, dt * 4.5))
      scaleBeam.rotation.z = beamAngle + (judgmentSolved ? 0 : Math.sin(elapsed * 1.4) * 0.025)

      doorOpen = THREE.MathUtils.lerp(doorOpen, targetDoorOpen, Math.min(1, dt * 2.4))
      doorLeft.position.x = -1.62 - doorOpen * 2.4
      doorRight.position.x = 1.62 + doorOpen * 2.4

      // Papyrus hover & collection rise animation
      if (!papyrusCollected) {
        papyrusGroup.position.y = LAND_EVIDENCE_RECORD.position.y + Math.sin(elapsed * 2.2) * 0.06
        papyrusGroup.rotation.y = elapsed * 0.7
      } else if (collectAnim > 0 && collectAnim < 1.2) {
        collectAnim = Math.min(1.2, collectAnim + dt)
        const p = collectAnim / 1.2
        papyrusGroup.position.y = LAND_EVIDENCE_RECORD.position.y + p * 1.15
        papyrusGroup.rotation.y += dt * 6
        papyrusGroup.scale.setScalar(Math.max(0.01, 1 - p))
        papyrusLight.intensity = 2.6 * (1 - p)
        if (collectAnim >= 1.2) {
          papyrusGroup.visible = false
          papyrusLight.intensity = 0.3
        }
      }

      // Return archway veil
      returnVeilMat.opacity = returnRouteActive ? 0.34 + Math.sin(elapsed * 3.1) * 0.09 : 0

      // Gliding birds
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
