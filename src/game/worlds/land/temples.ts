import * as THREE from 'three'
import type { LandMaterials } from './materials'
import type { LandBuildContext } from './types'

function makeBox(w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
  m.position.set(x, y, z)
  return m
}

function addWallWithCollider(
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
): void {
  parent.add(makeBox(w, h, d, x, y, z, mat))
  ctx.addCollider(x, z, w * 0.5, d * 0.5, { minY, maxY: minY + h })
}

export function buildTemples(ctx: LandBuildContext, mats: LandMaterials): { atenRayEmblems: THREE.Mesh[] } {
  const atenRayEmblems: THREE.Mesh[] = []

  // =========================================================================
  // 1. TRADITIONAL EGYPTIAN TEMPLE (x: -11..11, z: -6..-54)
  // Sequence: Entrance Pylons -> Open Courtyard -> Large Columned Hall -> Inner Sanctuary
  // =========================================================================
  const trad = new THREE.Group()
  trad.name = 'Traditional Egyptian Temple'

  // Foundation floor platform
  trad.add(makeBox(24.5, 0.24, 51, 0, 0.08, -30, mats.sandstoneLight))
  ctx.addFloor({ minX: -12, maxX: 12, minZ: -55, maxZ: -4.5, yStart: 0.2, priority: 1 })
  // Gentle front approach ramp (z: -4.5 .. -2.5)
  trad.add(makeBox(6.4, 0.16, 2.2, 0, 0.08, -3.5, mats.sandstoneLight))
  ctx.addFloor({ minX: -3.2, maxX: 3.2, minZ: -4.5, maxZ: -2.4, yStart: 0.2, yEnd: 0, axis: 'z', priority: 2 })

  // 1A. Monumental Entrance Pylons (z = -6), doorway x in [-2.3, 2.3]
  for (const side of [-1, 1]) {
    const px = side * 6.9
    // Tapered pylon tower (2 stepped tiers for authentic battered silhouette)
    addWallWithCollider(ctx, trad, px, 4.2, -6, 9.2, 8.4, 2.8, mats.sandstone)
    trad.add(makeBox(8.6, 2.4, 2.3, px, 9.4, -6, mats.sandstoneLight))
    trad.add(makeBox(9.2, 0.45, 2.7, px, 10.75, -6, mats.sandstoneDark))
    // Flagstaff grooves on south face (+Z)
    for (const fx of [-1.8, 1.8]) {
      trad.add(makeBox(0.32, 7.6, 0.22, px + fx, 4.2, -4.55, mats.sandstoneDark))
      trad.add(makeBox(0.16, 9.8, 0.16, px + fx, 5.2, -4.42, mats.wood))
      trad.add(makeBox(0.45, 0.35, 0.22, px + fx, 10.2, -4.42, mats.gold))
    }
  }
  // Lintel bridging pylons (y = 5.6..7.2)
  trad.add(makeBox(5.2, 1.7, 2.5, 0, 6.45, -6, mats.sandstoneLight))
  const sunLintel = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.24, 16), mats.gold)
  sunLintel.rotation.x = Math.PI / 2
  sunLintel.position.set(0, 6.45, -4.68)
  trad.add(sunLintel)

  // 1B. Open Courtyard (z: -7.5 .. -22), East exit opening at z in [-17, -12.5] to main route -> Aten Temple
  // West courtyard wall (solid)
  addWallWithCollider(ctx, trad, -11.4, 3.0, -14.8, 1.2, 6.0, 15.6, mats.sandstone)
  // East courtyard wall split for wide exit doorway (z in [-17.2, -12.4])
  addWallWithCollider(ctx, trad, 11.4, 3.0, -9.6, 1.2, 6.0, 5.6, mats.sandstone)
  addWallWithCollider(ctx, trad, 11.4, 3.0, -19.8, 1.2, 6.0, 5.2, mats.sandstone)
  trad.add(makeBox(1.4, 1.2, 5.4, 11.4, 5.5, -14.8, mats.sandstoneLight))
  // East exit ramp down to desert (x: 12..14.2, z: -17..-12.5)
  trad.add(makeBox(2.2, 0.16, 4.6, 13.0, 0.08, -14.8, mats.sandstoneLight))
  ctx.addFloor({ minX: 12.0, maxX: 14.3, minZ: -17.2, maxZ: -12.4, yStart: 0.2, yEnd: 0, axis: 'x', priority: 2 })

  // Courtyard central offering altar (low, off-axis slightly or walkable around)
  trad.add(makeBox(1.8, 1.0, 1.4, -3.5, 0.7, -15, mats.sandstoneDark))
  ctx.addCollider(-3.5, -15, 0.95, 0.75)

  ctx.addPlaque({
    id: 'plaque-trad-polytheism',
    title: 'معبد الآلهة التقليدي — تعدد الآلهة',
    subtitle: 'الفناء المفتوح · العقيدة المصرية القديمة',
    location: 'المعبد التقليدي · الفناء المفتوح',
    fact: 'تميّزت الديانة المصرية القديمة بتعدد الآلهة؛ فكان لكل إقليم معبوده، واشتهرت معابد الدولة بعبادة آلهة كبرى مثل أوزوريس وإيزيس وحتحور، وقُدّمت فيها القرابين يوميًا على يد الكهنة نيابة عن الملك.',
    reference: 'الكتاب المدرسي للدراسات الاجتماعية — الوحدة الثانية: الحياة الدينية في مصر الفرعونية.',
    position: new THREE.Vector3(-3.5, 1.3, -14.2),
  })

  // North wall between Courtyard and Columned Hall (z = -22.5), doorway x in [-2.3, 2.3]
  addWallWithCollider(ctx, trad, -7.0, 3.3, -22.5, 9.6, 6.6, 1.4, mats.sandstone)
  addWallWithCollider(ctx, trad, 7.0, 3.3, -22.5, 9.6, 6.6, 1.4, mats.sandstone)
  trad.add(makeBox(5.2, 1.8, 1.5, 0, 5.7, -22.5, mats.sandstoneLight))

  // 1C. Large Columned Hall / Hypostyle Hall (z: -23 .. -40)
  // Outer walls
  addWallWithCollider(ctx, trad, -11.4, 3.3, -31.5, 1.2, 6.6, 18.0, mats.sandstone)
  addWallWithCollider(ctx, trad, 11.4, 3.3, -31.5, 1.2, 6.6, 18.0, mats.sandstone)
  // Roofed hypostyle hall with clerestory center gap for sunlight shafts
  trad.add(makeBox(9.2, 0.65, 18.0, -7.2, 6.8, -31.5, mats.sandstoneDark))
  trad.add(makeBox(9.2, 0.65, 18.0, 7.2, 6.8, -31.5, mats.sandstoneDark))
  trad.add(makeBox(6.8, 0.55, 18.0, 0, 7.8, -31.5, mats.sandstoneLight))

  // Instanced Hypostyle & Courtyard Columns
  const colPositions: Array<[number, number]> = []
  // Courtyard peristyle columns
  for (const cz of [-10.5, -19.2]) {
    colPositions.push([-8.5, cz], [8.5, cz])
  }
  // Hypostyle hall columns (2 flanking aisles leaving central aisle x in [-3.4, 3.4] clear)
  for (const cz of [-25.5, -29.5, -33.5, -37.5]) {
    colPositions.push([-4.2, cz], [4.2, cz])
  }
  const colShaftGeo = new THREE.CylinderGeometry(0.46, 0.56, 5.4, 12)
  const colCapGeo = new THREE.CylinderGeometry(0.86, 0.48, 0.68, 12)
  const colShafts = new THREE.InstancedMesh(colShaftGeo, mats.sandstoneLight, colPositions.length)
  const colCaps = new THREE.InstancedMesh(colCapGeo, mats.sandstoneDark, colPositions.length)
  const dummy = new THREE.Object3D()
  colPositions.forEach(([cx, cz], idx) => {
    dummy.position.set(cx, 2.9, cz)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(1, 1, 1)
    dummy.updateMatrix()
    colShafts.setMatrixAt(idx, dummy.matrix)
    dummy.position.set(cx, 5.92, cz)
    dummy.updateMatrix()
    colCaps.setMatrixAt(idx, dummy.matrix)
    ctx.addCollider(cx, cz, 0.6, 0.6)
  })
  colShafts.instanceMatrix.needsUpdate = true
  colCaps.instanceMatrix.needsUpdate = true
  colShafts.computeBoundingSphere()
  colCaps.computeBoundingSphere()
  trad.add(colShafts, colCaps)

  // Dedicated Area for ISIS (West side of Columned Hall: x = -8.6, z = -31.5)
  trad.add(makeBox(2.2, 0.5, 4.4, -9.2, 0.45, -31.5, mats.sandstoneDark))
  const isisMural = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.6), mats.muralIsis)
  isisMural.position.set(-10.75, 2.7, -31.5)
  isisMural.rotation.y = Math.PI / 2
  trad.add(isisMural)
  // Isis Shrine Pedestal & Emblem (no separate temple; dedicated area inside hall)
  trad.add(makeBox(1.1, 1.3, 1.1, -8.8, 1.35, -31.5, mats.lapis))
  const isisSun = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), mats.gold)
  isisSun.position.set(-8.8, 2.35, -31.5)
  trad.add(isisSun)
  ctx.addCollider(-9.2, -31.5, 1.2, 2.2)
  ctx.addPlaque({
    id: 'plaque-isis',
    title: 'مقصورة الإلهة إيزيس',
    subtitle: 'الأمومة والحماية والوفاء · قاعة الأعمدة',
    location: 'المعبد التقليدي · الجناح الغربي لقاعة الأعمدة',
    fact: 'عُبدت إيزيس بوصفها رمزًا للأمومة والحماية والوفاء في الديانة المصرية القديمة، وارتبطت في العقيدة بحماية أوزوريس وابنهما حورس.',
    reference: 'الكتاب المدرسي للدراسات الاجتماعية — الوحدة الثانية: الحياة الدينية وآلهة مصر القديمة.',
    position: new THREE.Vector3(-8.4, 1.4, -31.5),
  })

  // Dedicated Area for HATHOR (East side of Columned Hall: x = +8.6, z = -31.5)
  trad.add(makeBox(2.2, 0.5, 4.4, 9.2, 0.45, -31.5, mats.sandstoneDark))
  const hathorMural = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.6), mats.muralHathor)
  hathorMural.position.set(10.75, 2.7, -31.5)
  hathorMural.rotation.y = -Math.PI / 2
  trad.add(hathorMural)
  trad.add(makeBox(1.1, 1.3, 1.1, 8.8, 1.35, -31.5, mats.gold))
  const hathorDisk = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.06, 8, 16), mats.gold)
  hathorDisk.position.set(8.8, 2.4, -31.5)
  hathorDisk.rotation.y = Math.PI / 2
  trad.add(hathorDisk)
  ctx.addCollider(9.2, -31.5, 1.2, 2.2)
  ctx.addPlaque({
    id: 'plaque-hathor',
    title: 'مقصورة الإلهة حتحور',
    subtitle: 'الفرح والموسيقى والحماية · قاعة الأعمدة',
    location: 'المعبد التقليدي · الجناح الشرقي لقاعة الأعمدة',
    fact: 'كانت حتحور من أبرز معبودات مصر القديمة؛ رُمز لها بقرني البقرة يتوسطهما قرص الشمس، وارتبطت بالموسيقى والاحتفالات الدينية وحماية الموتى.',
    reference: 'الكتاب المدرسي للدراسات الاجتماعية — الحياة الدينية في مصر الفرعونية.',
    position: new THREE.Vector3(8.4, 1.4, -31.5),
  })

  // Wall between Columned Hall & Inner Sanctuary (z = -40.5), doorway x in [-2.0, 2.0]
  addWallWithCollider(ctx, trad, -7.0, 3.2, -40.5, 10.0, 6.4, 1.2, mats.sandstone)
  addWallWithCollider(ctx, trad, 7.0, 3.2, -40.5, 10.0, 6.4, 1.2, mats.sandstone)
  trad.add(makeBox(4.4, 1.6, 1.3, 0, 5.6, -40.5, mats.sandstoneLight))

  // 1D. Inner Sanctuary of OSIRIS (z: -41 .. -54, x: -6 .. 6)
  addWallWithCollider(ctx, trad, -6.2, 2.9, -47.5, 1.2, 5.8, 14.0, mats.sandstoneDark)
  addWallWithCollider(ctx, trad, 6.2, 2.9, -47.5, 1.2, 5.8, 14.0, mats.sandstoneDark)
  addWallWithCollider(ctx, trad, 0, 2.9, -54.5, 13.6, 5.8, 1.2, mats.sandstoneDark)
  trad.add(makeBox(13.6, 0.6, 14.5, 0, 5.9, -47.5, mats.sandstoneDark))

  // Osiris sanctuary raised shrine & focal sculpture
  trad.add(makeBox(4.8, 0.35, 3.6, 0, 0.37, -51.6, mats.sandstoneLight))
  const osirisMural = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 3.2), mats.muralOsiris)
  osirisMural.position.set(0, 2.75, -53.82)
  trad.add(osirisMural)
  // Osiris seated statue composition (throne + body + head + Atef crown + crook/flail)
  const osirisGroup = new THREE.Group()
  osirisGroup.position.set(0, 0.55, -51.8)
  osirisGroup.add(makeBox(1.5, 1.1, 1.4, 0, 0.55, 0, mats.basalt))
  osirisGroup.add(makeBox(1.5, 2.4, 0.45, 0, 1.4, -0.5, mats.basalt))
  osirisGroup.add(makeBox(0.75, 1.55, 0.7, 0, 1.3, 0.1, mats.lapis))
  const oHead = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), mats.gold)
  oHead.position.set(0, 2.32, 0.12)
  const oCrown = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.72, 10), mats.gold)
  oCrown.position.set(0, 2.86, 0.12)
  osirisGroup.add(oHead, oCrown)
  trad.add(osirisGroup)
  ctx.addCollider(0, -51.6, 2.3, 1.7)

  const osirisLight = new THREE.PointLight('#ffbb66', 1.6, 16, 1.6)
  osirisLight.position.set(0, 4.2, -49.5)
  trad.add(osirisLight)

  ctx.addPlaque({
    id: 'plaque-osiris',
    title: 'قدس الأقداس — الإله أوزوريس',
    subtitle: 'إله الموتى والبعث · قدس الأقداس',
    location: 'المعبد التقليدي · قدس الأقداس',
    fact: 'يحتل الإله أوزوريس مكانة محورية في العقيدة المصرية القديمة بوصفه سيد العالم الآخر وإله الموتى والبعث، وفي حضرته تُعقد محاكمة الميت لوزن قلبه أمام ريشة الحق (ماعت).',
    reference: 'الكتاب المدرسي للدراسات الاجتماعية — الوحدة الثانية: الحياة الدينية وعقيدة البعث والخلود.',
    position: new THREE.Vector3(0, 1.3, -49.5),
  })

  ctx.add(trad)

  // =========================================================================
  // 2. SMALL ATEN TEMPLE AT AKHETATEN (x: 30..84, z: -36..-10)
  // Open-air mud-brick enclosure with buttresses, 3 open courts, raised platform,
  // 106 instanced offering tables, Southern house structure, 3rd court & Northern Annex
  // =========================================================================
  const aten = new THREE.Group()
  aten.name = 'Small Aten Temple at Akhetaten'

  // Mud-brick packed floor across the three courts & annex
  aten.add(makeBox(56, 0.16, 26, 57, 0.02, -23, mats.sandPath))

  // Thick Perimeter Walls with Buttressing (North z=-36, South z=-10, West x=30, East x=84)
  // West entrance wall split around gateway z in [-25, -21]
  addWallWithCollider(ctx, aten, 30, 2.8, -15.5, 1.4, 5.6, 11.2, mats.mudbrick)
  addWallWithCollider(ctx, aten, 30, 2.8, -30.5, 1.4, 5.6, 11.2, mats.mudbrick)
  // East exit wall split around gateway z in [-25, -21]
  addWallWithCollider(ctx, aten, 84, 2.8, -15.5, 1.4, 5.6, 11.2, mats.mudbrick)
  addWallWithCollider(ctx, aten, 84, 2.8, -30.5, 1.4, 5.6, 11.2, mats.mudbrick)
  // South wall (solid)
  addWallWithCollider(ctx, aten, 57, 2.4, -10, 55, 4.8, 1.4, mats.mudbrick)
  // North wall (split around Northern Annex doorway x in [71.5, 75.5] at z = -36)
  addWallWithCollider(ctx, aten, 50.8, 2.4, -36, 41.4, 4.8, 1.4, mats.mudbrick)
  addWallWithCollider(ctx, aten, 79.8, 2.4, -36, 8.6, 4.8, 1.4, mats.mudbrick)

  // Exterior Buttresses along South & North perimeter walls (instanced)
  const buttressGeo = new THREE.BoxGeometry(0.9, 4.4, 0.85)
  const buttressPositions: Array<[number, number]> = []
  for (let bx = 33; bx <= 81; bx += 4) {
    buttressPositions.push([bx, -9.0])
    if (bx < 71 || bx > 76) buttressPositions.push([bx, -37.0])
  }
  const buttresses = new THREE.InstancedMesh(buttressGeo, mats.mudbrickDark, buttressPositions.length)
  buttressPositions.forEach(([bx, bz], i) => {
    dummy.position.set(bx, 2.2, bz)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(1, 1, 1)
    dummy.updateMatrix()
    buttresses.setMatrixAt(i, dummy.matrix)
  })
  buttresses.instanceMatrix.needsUpdate = true
  buttresses.computeBoundingSphere()
  aten.add(buttresses)

  // Monumental Mud-Brick Gateways (open-topped, broken-lintel Amarna style!) at x = 30, 49, 64, 84
  for (const gx of [30, 49, 64, 84]) {
    const towerH = gx === 30 || gx === 84 ? 6.4 : 5.4
    addWallWithCollider(ctx, aten, gx, towerH / 2, -19.2, 1.8, towerH, 3.6, mats.mudbrickDark)
    addWallWithCollider(ctx, aten, gx, towerH / 2, -26.8, 1.8, towerH, 3.6, mats.mudbrickDark)
    // Open sky gap above doorway (typical Aten temple open-air broken lintel)
    if (gx === 49 || gx === 64) {
      addWallWithCollider(ctx, aten, gx, 2.4, -13.7, 1.3, 4.8, 7.6, mats.mudbrick)
      addWallWithCollider(ctx, aten, gx, 2.4, -32.3, 1.3, 4.8, 7.6, mats.mudbrick)
    }
  }

  // 2A. FIRST COURT (x: 31..48): Raised Mud-Brick Platform + Steps + 106 Instanced Offering Tables
  aten.add(makeBox(9.0, 0.65, 6.2, 39.5, 0.325, -23, mats.mudbrickDark))
  // Walkable steps on West (x: 33.4..35.0) & East (x: 44.0..45.6)
  for (let s = 0; s < 3; s += 1) {
    aten.add(makeBox(0.6, 0.21 * (s + 1), 4.4, 33.5 + s * 0.55, 0.105 * (s + 1), -23, mats.mudbrick))
    aten.add(makeBox(0.6, 0.21 * (s + 1), 4.4, 45.5 - s * 0.55, 0.105 * (s + 1), -23, mats.mudbrick))
  }
  ctx.addFloor({ minX: 35.0, maxX: 44.0, minZ: -26.1, maxZ: -19.9, yStart: 0.65, priority: 2 })
  ctx.addFloor({ minX: 33.2, maxX: 35.0, minZ: -25.2, maxZ: -20.8, yStart: 0, yEnd: 0.65, axis: 'x', priority: 3 })
  ctx.addFloor({ minX: 44.0, maxX: 45.8, minZ: -25.2, maxZ: -20.8, yStart: 0.65, yEnd: 0, axis: 'x', priority: 3 })

  // Exactly 106 Offering Tables (53 North of central axis + 53 South of central axis) via 2 InstancedMeshes
  const tablePositions: Array<[number, number]> = []
  // North array: 4 rows -> 14 + 13 + 13 + 13 = 53
  const northCounts = [14, 13, 13, 13]
  northCounts.forEach((count, row) => {
    const z = -27.4 - row * 2.0
    for (let c = 0; c < count; c += 1) {
      const x = 32.2 + c * 1.18
      tablePositions.push([x, z])
    }
  })
  // South array: 4 rows -> 14 + 13 + 13 + 13 = 53 (total = 106!)
  const southCounts = [14, 13, 13, 13]
  southCounts.forEach((count, row) => {
    const z = -18.6 + row * 2.0
    for (let c = 0; c < count; c += 1) {
      const x = 32.2 + c * 1.18
      tablePositions.push([x, z])
    }
  })
  const tableBaseGeo = new THREE.BoxGeometry(0.68, 0.62, 0.68)
  const tableTopGeo = new THREE.BoxGeometry(0.84, 0.14, 0.84)
  const tableBases = new THREE.InstancedMesh(tableBaseGeo, mats.mudbrick, tablePositions.length)
  tableBases.name = 'Aten Temple 106 Offering Tables'
  const tableTops = new THREE.InstancedMesh(tableTopGeo, mats.sandstoneLight, tablePositions.length)
  tablePositions.forEach(([tx, tz], idx) => {
    dummy.position.set(tx, 0.31, tz)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(1, 1, 1)
    dummy.updateMatrix()
    tableBases.setMatrixAt(idx, dummy.matrix)
    dummy.position.set(tx, 0.69, tz)
    dummy.updateMatrix()
    tableTops.setMatrixAt(idx, dummy.matrix)
  })
  tableBases.instanceMatrix.needsUpdate = true
  tableTops.instanceMatrix.needsUpdate = true
  tableBases.computeBoundingSphere()
  tableTops.computeBoundingSphere()
  aten.add(tableBases, tableTops)
  // Low broad bounding colliders over the north/south offering-table blocks (keeps center walk-through & platform clear!)
  ctx.addCollider(39.8, -30.4, 8.2, 3.6)
  ctx.addCollider(39.8, -15.6, 8.2, 3.6)

  ctx.addPlaque({
    id: 'plaque-aten-tables',
    title: 'معبد آتون الصغير — الفناء الأول (106 موائد قرابين)',
    subtitle: 'معبد مكشوف للشمس · أخت آتون',
    location: 'معبد آتون الصغير · الفناء الأول',
    fact: 'بنى الملك أمنحتب الرابع (أخناتون) معابد مكشوفة للسماء لعبادة إله واحد هو آتون. ويضم الفناء الأول في معبد آتون الصغير مصطبة طوب لبن مرتفعة تحيط بها 106 موائد قرابين لتلقّي أشعة الشمس مباشرة.',
    reference: 'الكتاب المدرسي للدراسات الاجتماعية — الوحدة الثانية: ثورة أخناتون الدينية.',
    position: new THREE.Vector3(39.5, 1.35, -23),
  })

  // 2B. SECOND COURT (x: 50..63): Small House-like Structure on Southern Side (exterior-only)
  const southHouse = new THREE.Group()
  southHouse.position.set(56.5, 0, -14.2)
  southHouse.add(makeBox(6.4, 3.2, 5.2, 0, 1.6, 0, mats.mudbrick))
  southHouse.add(makeBox(6.8, 0.35, 5.6, 0, 3.35, 0, mats.mudbrickDark))
  southHouse.add(makeBox(1.5, 2.2, 0.2, 0, 1.1, -2.62, mats.wood))
  aten.add(southHouse)
  ctx.addCollider(56.5, -14.2, 3.3, 2.7)

  ctx.addPlaque({
    id: 'plaque-aten-south-house',
    title: 'البناء الجنوبي في الفناء الثاني',
    subtitle: 'منشأة خارجية · وظيفة غير مؤكدة',
    location: 'معبد آتون الصغير · الفناء الثاني (الجانب الجنوبي)',
    fact: 'يوجد في الجانب الجنوبي من الفناء الثاني مبنى صغير شبيه بالمنزل مبني من الطوب اللبن. وبحسب الدراسة الأثرية لمعبد آتون الصغير، فإن الوظيفة الدقيقة لهذا المبنى غير مؤكدة حتى الآن.',
    reference: 'المرجع المعماري: معبد آتون الصغير بتل العمارنة (أخت آتون) — توضيح حدود المعرفة الأثرية.',
    position: new THREE.Vector3(56.5, 1.2, -17.6),
  })

  // 2C. THIRD COURT (x: 65..83): Open-air Sanctuary, Columns, Offering Tables, Surrounding Trees, Aten Sun-Disk Relief
  // Courtyard columns (open to sky)
  const atenCols: Array<[number, number]> = [
    [68, -26.5], [73.5, -26.5], [79, -26.5],
    [68, -19.5], [73.5, -19.5], [79, -19.5],
  ]
  const atenColMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.38, 0.44, 4.2, 10), mats.sandstoneLight, atenCols.length)
  atenCols.forEach(([cx, cz], i) => {
    dummy.position.set(cx, 2.1, cz)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(1, 1, 1)
    dummy.updateMatrix()
    atenColMesh.setMatrixAt(i, dummy.matrix)
    ctx.addCollider(cx, cz, 0.5, 0.5)
  })
  atenColMesh.instanceMatrix.needsUpdate = true
  atenColMesh.computeBoundingSphere()
  aten.add(atenColMesh)

  // Open-air sanctuary offering altars & Aten Sun-Disk Stela (sun disk with rays ending in hands — NO human statue!)
  aten.add(makeBox(1.8, 0.9, 1.8, 73.5, 0.45, -23, mats.sandstoneLight))
  const atenStela = new THREE.Group()
  atenStela.position.set(78.5, 0, -23)
  atenStela.add(makeBox(0.9, 3.6, 2.8, 0, 1.8, 0, mats.sandstoneLight))
  const atenPanel = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 2.5), mats.muralAten)
  atenPanel.position.set(-0.46, 2.1, 0)
  atenPanel.rotation.y = -Math.PI / 2
  atenStela.add(atenPanel)
  // 3D golden solar disk + radiating rays ending in tiny gold hands
  const sunDisk = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 12), mats.gold)
  sunDisk.position.set(-0.55, 2.95, 0)
  sunDisk.scale.set(0.35, 1, 1)
  atenStela.add(sunDisk)
  atenRayEmblems.push(sunDisk)
  for (let r = -2; r <= 2; r += 1) {
    const ray = makeBox(0.05, 1.35, 0.05, -0.52, 2.15, r * 0.34, mats.gold)
    ray.rotation.x = r * 0.24
    atenStela.add(ray)
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), mats.gold)
    hand.position.set(-0.52, 1.48, r * 0.5)
    atenStela.add(hand)
  }
  aten.add(atenStela)
  ctx.addCollider(73.5, -23, 0.95, 0.95)
  ctx.addCollider(78.5, -23, 0.6, 1.5)

  // Courtyard trees around Third Court perimeter
  const atenTreeSpots: Array<[number, number]> = [
    [66.5, -13], [72.5, -12.5], [78.5, -12.5], [81.5, -16.5],
    [66.5, -33], [79.5, -33],
  ]
  const treeTrunkGeo = new THREE.CylinderGeometry(0.18, 0.26, 3.4, 8)
  const treeCrownGeo = new THREE.DodecahedronGeometry(1.45, 1)
  const atenTrunks = new THREE.InstancedMesh(treeTrunkGeo, mats.palmTrunk, atenTreeSpots.length)
  const atenCrowns = new THREE.InstancedMesh(treeCrownGeo, mats.palmFrond, atenTreeSpots.length)
  atenTreeSpots.forEach(([tx, tz], i) => {
    dummy.position.set(tx, 1.7, tz)
    dummy.rotation.set(0, i * 0.7, 0)
    dummy.scale.set(1, 1, 1)
    dummy.updateMatrix()
    atenTrunks.setMatrixAt(i, dummy.matrix)
    dummy.position.set(tx, 3.6, tz)
    dummy.scale.set(1.1, 0.75, 1.1)
    dummy.updateMatrix()
    atenCrowns.setMatrixAt(i, dummy.matrix)
    ctx.addCollider(tx, tz, 0.45, 0.45)
  })
  atenTrunks.instanceMatrix.needsUpdate = true
  atenCrowns.instanceMatrix.needsUpdate = true
  atenTrunks.computeBoundingSphere()
  atenCrowns.computeBoundingSphere()
  aten.add(atenTrunks, atenCrowns)

  ctx.addPlaque({
    id: 'plaque-aten-sanctuary',
    title: 'قدس آتون المكشوف — قرص الشمس والأشعة',
    subtitle: 'تمثيل آتون دون تجسيد بشري',
    location: 'معبد آتون الصغير · الفناء الثالث',
    fact: 'دعا الملك أخناتون إلى عبادة آتون، ورُمز له بقرص الشمس الذي تنبعث منه أشعة تنتهي بأيدٍ آدمية تمنح الحياة. لم تُصنع لآتون تماثيل بشرية، وظل معبده مكشوفًا لضوء الشمس.',
    reference: 'الكتاب المدرسي للدراسات الاجتماعية — الوحدة الثانية: ثورة أخناتون الدينية.',
    position: new THREE.Vector3(77.2, 1.3, -23),
  })

  // 2D. NORTHERN ANNEX (x: 65..82, z: -45..-36): Accessible 4 Suites with Stone Washing Slabs
  aten.add(makeBox(18, 0.16, 9.5, 73.5, 0.02, -40.8, mats.sandPath))
  addWallWithCollider(ctx, aten, 64.5, 2.2, -40.8, 1.0, 4.4, 9.6, mats.mudbrick)
  addWallWithCollider(ctx, aten, 82.5, 2.2, -40.8, 1.0, 4.4, 9.6, mats.mudbrick)
  addWallWithCollider(ctx, aten, 73.5, 2.2, -45.5, 19.0, 4.4, 1.0, mats.mudbrick)

  // Partition walls creating 4 distinct accessible suites along x (open southward to corridor at z=-38..-36.5)
  for (const px of [69.0, 73.5, 78.0]) {
    addWallWithCollider(ctx, aten, px, 2.0, -42.2, 0.45, 4.0, 5.8, mats.mudbrickDark)
  }
  // Stone washing slabs in each of the 4 suites
  const suiteCenters = [66.8, 71.2, 75.8, 80.2]
  suiteCenters.forEach((sx, idx) => {
    const slabGroup = new THREE.Group()
    slabGroup.position.set(sx, 0, -43.0)
    slabGroup.add(makeBox(1.8, 0.22, 1.4, 0, 0.11, 0, mats.gizaLimestone))
    slabGroup.add(makeBox(1.6, 0.1, 0.12, 0, 0.25, 0.62, mats.casingLimestone))
    slabGroup.add(makeBox(1.6, 0.1, 0.12, 0, 0.25, -0.62, mats.casingLimestone))
    slabGroup.add(makeBox(0.12, 0.1, 1.2, -0.78, 0.25, 0, mats.casingLimestone))
    slabGroup.add(makeBox(0.12, 0.1, 1.2, 0.78, 0.25, 0, mats.casingLimestone))
    aten.add(slabGroup)
    ctx.addCollider(sx, -43.0, 0.9, 0.7)
    if (idx === 1) {
      ctx.addPlaque({
        id: 'plaque-aten-annex',
        title: 'الملحق الشمالي وألواح الغسل الحجرية',
        subtitle: 'أربع مجموعات غرف · غرض غير مؤكد',
        location: 'معبد آتون الصغير · الملحق الشمالي',
        fact: 'يضم الملحق الشمالي أربع مجموعات من الغرف تحتوي على ألواح حجرية ذات حواف للغسل أو الطقوس. وتشير الدراسات الأثرية إلى أن الغرض الدقيق لهذه الغرف وألواح الغسل ليس مؤكدًا على نحو قاطع.',
        reference: 'المرجع المعماري: الملحق الشمالي لمعبد آتون الصغير بأخت آتون.',
        position: new THREE.Vector3(sx, 1.1, -41.6),
      })
    }
  })

  ctx.add(aten)
  return { atenRayEmblems }
}
