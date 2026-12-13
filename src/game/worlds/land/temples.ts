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

function buildOfferingVesselGeometry(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.08, 0.0),
    new THREE.Vector2(0.14, 0.14),
    new THREE.Vector2(0.16, 0.28),
    new THREE.Vector2(0.07, 0.4),
    new THREE.Vector2(0.11, 0.46),
    new THREE.Vector2(0.06, 0.46),
  ]
  return new THREE.LatheGeometry(pts, 14)
}

function buildPapyrusCapitalGeometry(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.42, 0.0),
    new THREE.Vector2(0.45, 0.14),
    new THREE.Vector2(0.56, 0.34),
    new THREE.Vector2(0.84, 0.58),
    new THREE.Vector2(0.9, 0.68),
    new THREE.Vector2(0.68, 0.72),
    new THREE.Vector2(0.0, 0.72),
  ]
  return new THREE.LatheGeometry(pts, 16)
}

function buildWingedSunEmblem(mats: LandMaterials, span = 3.2): THREE.Group {
  const g = new THREE.Group()
  const disk = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), mats.gold)
  disk.scale.set(1, 1, 0.42)
  g.add(disk)
  const wingShape = new THREE.Shape()
  const half = span * 0.5
  wingShape.moveTo(0.22, 0.1)
  wingShape.lineTo(half, 0.24)
  wingShape.lineTo(half * 0.9, -0.04)
  wingShape.lineTo(half * 0.52, -0.14)
  wingShape.lineTo(0.2, -0.08)
  wingShape.closePath()
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 2,
  })
  wingGeo.translate(0, 0, -0.04)
  const wR = new THREE.Mesh(wingGeo, mats.turquoiseMaat)
  const wL = new THREE.Mesh(wingGeo, mats.turquoiseMaat)
  wL.scale.x = -1
  g.add(wR, wL)
  return g
}

function addShrineCanopyFrame(
  parent: THREE.Group,
  cx: number,
  cz: number,
  facingAngle: number,
  mats: LandMaterials,
): void {
  const frame = new THREE.Group()
  frame.position.set(cx, 0.2, cz)
  frame.rotation.y = facingAngle
  // Flanking slender lotus colonnettes behind/beside pedestal + cavetto crown cornice (leaves front open for GLB scan)
  for (const sx of [-1.05, 1.05]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 3.6, 10), mats.sandstoneLight)
    col.position.set(sx, 1.8, -0.65)
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.12, 0.26, 10), mats.gold)
    cap.position.set(sx, 3.65, -0.65)
    frame.add(col, cap)
  }
  frame.add(makeBox(2.6, 0.32, 0.9, 0, 3.92, -0.65, mats.sandstone))
  frame.add(makeBox(2.85, 0.16, 1.1, 0, 4.14, -0.62, mats.gold))
  parent.add(frame)
}

export function buildTemples(
  ctx: LandBuildContext,
  mats: LandMaterials,
): { atenRayEmblems: THREE.Mesh[]; shrinesGroup: THREE.Group } {
  const atenRayEmblems: THREE.Mesh[] = []
  const shrinesGroup = new THREE.Group()
  shrinesGroup.name = 'Traditional Temple God Statues'

  const vesselGeo = buildOfferingVesselGeometry()

  // =========================================================================
  // 1. TRADITIONAL EGYPTIAN TEMPLE (x: -11..11, z: -6..-54)
  // Sequence: Entrance Pylons -> Open Courtyard -> Roofed Columned Hall -> Inner Sanctuary
  //   -> Direct East Processional Portal -> Small Aten Temple (zero backtracking!)
  // =========================================================================
  const trad = new THREE.Group()
  trad.name = 'Traditional Egyptian Temple'

  // Foundation floor platform (top at y = 0.20)
  trad.add(makeBox(24.5, 0.24, 51, 0, 0.08, -30, mats.sandstoneLight))
  ctx.addFloor({ minX: -12, maxX: 12, minZ: -55, maxZ: -4.5, yStart: 0.2, priority: 1 })
  // Front approach ramp (z: -4.5 .. -2.5)
  trad.add(makeBox(6.4, 0.16, 2.2, 0, 0.08, -3.5, mats.sandstoneLight))
  ctx.addFloor({ minX: -3.2, maxX: 3.2, minZ: -4.5, maxZ: -2.4, yStart: 0.2, yEnd: 0, axis: 'z', priority: 2 })

  // 1A. Monumental Entrance Pylons (z = -6), doorway x in [-2.3, 2.3]
  for (const side of [-1, 1]) {
    const px = side * 6.9
    addWallWithCollider(ctx, trad, px, 4.2, -6, 9.2, 8.4, 2.8, mats.sandstone)
    trad.add(makeBox(8.6, 2.4, 2.3, px, 9.4, -6, mats.sandstoneLight))
    trad.add(makeBox(9.3, 0.48, 2.8, px, 10.76, -6, mats.sandstoneDark))
    // Torus vertical corner moldings
    for (const cx of [-4.5, 4.5]) {
      const torus = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 10.5, 8), mats.sandstoneDark)
      torus.position.set(px + cx, 5.25, -4.62)
      trad.add(torus)
    }
    // Flagstaff grooves & bronze-capped cedar staffs
    for (const fx of [-1.8, 1.8]) {
      trad.add(makeBox(0.32, 7.6, 0.22, px + fx, 4.2, -4.55, mats.sandstoneDark))
      trad.add(makeBox(0.16, 9.8, 0.16, px + fx, 5.2, -4.42, mats.wood))
      trad.add(makeBox(0.45, 0.35, 0.22, px + fx, 10.2, -4.42, mats.gold))
    }
    // Open bronze-studded temple gate leaves folded neatly into portal reveals
    const gateLeaf = makeBox(0.22, 4.9, 1.75, side * 2.15, 2.65, -6.9, mats.bronze)
    trad.add(gateLeaf)
  }
  trad.add(makeBox(5.2, 1.7, 2.5, 0, 6.45, -6, mats.sandstoneLight))
  const pylonSun = buildWingedSunEmblem(mats, 3.6)
  pylonSun.position.set(0, 6.45, -4.66)
  trad.add(pylonSun)

  // 1B. Open Courtyard (z: -7.5 .. -22 — STRICTLY OPEN AIR!), East exit at z in [-17, -12.5]
  addWallWithCollider(ctx, trad, -11.4, 3.0, -14.8, 1.2, 6.0, 15.6, mats.sandstone)
  addWallWithCollider(ctx, trad, 11.4, 3.0, -9.6, 1.2, 6.0, 5.6, mats.sandstone)
  addWallWithCollider(ctx, trad, 11.4, 3.0, -19.8, 1.2, 6.0, 5.2, mats.sandstone)
  trad.add(makeBox(1.4, 1.2, 5.4, 11.4, 5.5, -14.8, mats.sandstoneLight))
  trad.add(makeBox(2.2, 0.16, 4.6, 13.0, 0.08, -14.8, mats.sandstoneLight))
  ctx.addFloor({ minX: 12.0, maxX: 14.3, minZ: -17.2, maxZ: -12.4, yStart: 0.2, yEnd: 0, axis: 'x', priority: 2 })

  // Courtyard Sculpted Horned Offering Altar + Libation Jars & Bread Offerings
  trad.add(makeBox(1.85, 0.24, 1.45, -3.5, 0.32, -15, mats.sandstoneDark))
  trad.add(makeBox(1.45, 0.72, 1.15, -3.5, 0.8, -15, mats.sandstone))
  trad.add(makeBox(1.75, 0.16, 1.35, -3.5, 1.24, -15, mats.sandstoneLight))
  for (const [hx, hz] of [[-4.2, -15.55], [-2.8, -15.55], [-4.2, -14.45], [-2.8, -14.45]]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 4), mats.sandstoneLight)
    horn.rotation.y = Math.PI / 4
    horn.position.set(hx, 1.42, hz)
    trad.add(horn)
  }
  const jarCourtyard = new THREE.Mesh(vesselGeo, mats.casingLimestone)
  jarCourtyard.position.set(-3.2, 1.32, -15.0)
  const trayCourtyard = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.06, 12), mats.gold)
  trayCourtyard.position.set(-3.8, 1.35, -15.0)
  trad.add(jarCourtyard, trayCourtyard)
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
  // SEALED ROOF & CLERESTORY TRANSOM GRILLES — ZERO SKY GAPS!
  addWallWithCollider(ctx, trad, -11.4, 3.3, -31.5, 1.2, 6.6, 18.0, mats.sandstone)
  addWallWithCollider(ctx, trad, 11.4, 3.3, -31.5, 1.2, 6.6, 18.0, mats.sandstone)
  // Lateral aisle stone roofs + overhanging soffits overlapping cleanly under clerestory beams
  trad.add(makeBox(8.6, 0.75, 18.6, -7.7, 6.85, -31.5, mats.sandstoneDark))
  trad.add(makeBox(8.6, 0.75, 18.6, 7.7, 6.85, -31.5, mats.sandstoneDark))
  // Raised central nave roof overlapping all the way out to x = ±4.55 so no sky seams appear
  trad.add(makeBox(9.2, 0.7, 18.6, 0, 7.98, -31.5, mats.sandstoneLight))
  // End gables sealing south & north clerestory ends cleanly
  trad.add(makeBox(9.2, 1.5, 1.5, 0, 7.25, -22.5, mats.sandstoneLight))
  trad.add(makeBox(9.2, 1.5, 1.4, 0, 7.25, -40.5, mats.sandstoneLight))
  // Architraves, recessed dark stone clerestory transom grille slabs + projecting cavetto ribs (closes sky seams!)
  for (const side of [-1, 1]) {
    const beamX = side * 4.1
    trad.add(makeBox(1.05, 0.85, 18.2, beamX, 6.45, -31.5, mats.sandstoneLight))
    // Recessed solid stone clerestory transom baffle sealing any slit to open sky
    const transom = makeBox(0.28, 1.18, 18.0, beamX, 7.32, -31.5, mats.sandstoneDark)
    transom.name = 'Hypostyle Clerestory Transom'
    trad.add(transom)
    // Carved projecting stone mullions along the clerestory face
    for (let mz = -23.5; mz >= -39.5; mz -= 1.0) {
      trad.add(makeBox(0.56, 1.16, 0.34, beamX, 7.32, mz, mats.sandstone))
    }
    for (const cz of [-25.5, -29.5, -33.5, -37.5]) {
      trad.add(makeBox(7.2, 0.45, 0.75, side * 7.7, 6.4, cz, mats.sandstoneLight))
      trad.add(makeBox(8.4, 0.48, 0.82, 0, 7.56, cz, mats.sandstone))
    }
  }

  // Instanced Courtyard & Hypostyle Columns with Plinth Bases + Papyrus Umbel Capitals
  const colPositions: Array<[number, number]> = []
  for (const cz of [-10.5, -19.2]) {
    colPositions.push([-8.5, cz], [8.5, cz])
  }
  for (const cz of [-25.5, -29.5, -33.5, -37.5]) {
    colPositions.push([-4.2, cz], [4.2, cz])
  }
  const colPlinthGeo = new THREE.BoxGeometry(1.36, 0.3, 1.36)
  const colShaftGeo = new THREE.CylinderGeometry(0.45, 0.56, 5.2, 14)
  const colCapGeo = buildPapyrusCapitalGeometry()
  const colPlinths = new THREE.InstancedMesh(colPlinthGeo, mats.sandstoneDark, colPositions.length)
  const colShafts = new THREE.InstancedMesh(colShaftGeo, mats.sandstoneLight, colPositions.length)
  const colCaps = new THREE.InstancedMesh(colCapGeo, mats.sandstoneDark, colPositions.length)
  const dummy = new THREE.Object3D()
  colPositions.forEach(([cx, cz], idx) => {
    dummy.position.set(cx, 0.35, cz)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(1, 1, 1)
    dummy.updateMatrix()
    colPlinths.setMatrixAt(idx, dummy.matrix)

    dummy.position.set(cx, 2.95, cz)
    dummy.updateMatrix()
    colShafts.setMatrixAt(idx, dummy.matrix)

    dummy.position.set(cx, 5.54, cz)
    dummy.updateMatrix()
    colCaps.setMatrixAt(idx, dummy.matrix)
    ctx.addCollider(cx, cz, 0.62, 0.62)
  })
  colPlinths.instanceMatrix.needsUpdate = true
  colShafts.instanceMatrix.needsUpdate = true
  colCaps.instanceMatrix.needsUpdate = true
  colPlinths.computeBoundingSphere()
  colShafts.computeBoundingSphere()
  colCaps.computeBoundingSphere()
  trad.add(colPlinths, colShafts, colCaps)

  // Dedicated Shrine Alcove for ISIS (West side: x = -8.8, z = -31.5, pedestal topY = 1.29 preserved!)
  trad.add(makeBox(2.2, 0.25, 4.4, -9.2, 0.325, -31.5, mats.sandstoneDark))
  const isisMural = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.6), mats.muralIsis)
  isisMural.position.set(-10.75, 2.85, -31.5)
  isisMural.rotation.y = Math.PI / 2
  trad.add(isisMural)
  trad.add(makeBox(1.55, 0.16, 1.65, -8.8, 0.52, -31.5, mats.sandstoneDark))
  trad.add(makeBox(1.32, 0.56, 1.42, -8.8, 0.88, -31.5, mats.sandstone))
  trad.add(makeBox(1.42, 0.14, 1.52, -8.8, 1.22, -31.5, mats.basalt))
  addShrineCanopyFrame(trad, -8.8, -31.5, Math.PI / 2, mats)
  const isisAccent = new THREE.PointLight('#ffdca3', 2.2, 9.5, 1.5)
  isisAccent.position.set(-7.1, 3.8, -31.5)
  trad.add(isisAccent)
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

  // Dedicated Shrine Alcove for HATHOR (East side: x = +8.8, z = -31.5, pedestal topY = 1.45 preserved!)
  trad.add(makeBox(2.2, 0.25, 4.4, 9.2, 0.325, -31.5, mats.sandstoneDark))
  const hathorMural = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.6), mats.muralHathor)
  hathorMural.position.set(10.75, 2.85, -31.5)
  hathorMural.rotation.y = -Math.PI / 2
  trad.add(hathorMural)
  trad.add(makeBox(1.55, 0.18, 1.65, 8.8, 0.54, -31.5, mats.sandstoneDark))
  trad.add(makeBox(1.32, 0.68, 1.42, 8.8, 0.97, -31.5, mats.sandstone))
  trad.add(makeBox(1.42, 0.14, 1.52, 8.8, 1.38, -31.5, mats.basalt))
  addShrineCanopyFrame(trad, 8.8, -31.5, -Math.PI / 2, mats)
  const hathorAccent = new THREE.PointLight('#ffdfb0', 2.2, 9.5, 1.5)
  hathorAccent.position.set(7.1, 3.8, -31.5)
  trad.add(hathorAccent)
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
  trad.add(makeBox(4.6, 1.8, 1.35, 0, 5.5, -40.5, mats.sandstoneLight))

  // 1D. Inner Sanctuary of OSIRIS (z: -41 .. -54, x: -6 .. 6)
  // Enclosed ceiling beams + NEW Direct East Processional Portal at z in [-46.2, -42.6]!
  addWallWithCollider(ctx, trad, -6.2, 3.1, -47.5, 1.2, 6.2, 14.4, mats.sandstoneDark)
  // East Sanctuary wall split around Direct Processional Portal (z in [-46.2, -42.6])
  addWallWithCollider(ctx, trad, 6.2, 3.1, -41.45, 1.2, 6.2, 2.3, mats.sandstoneDark)
  addWallWithCollider(ctx, trad, 6.2, 3.1, -50.45, 1.2, 6.2, 8.5, mats.sandstoneDark)
  trad.add(makeBox(1.4, 1.6, 3.8, 6.2, 5.4, -44.4, mats.sandstoneLight))
  const sanctEastSun = buildWingedSunEmblem(mats, 2.2)
  sanctEastSun.rotation.y = Math.PI / 2
  sanctEastSun.position.set(6.92, 5.35, -44.4)
  trad.add(sanctEastSun)
  // Walkable East Processional Portal Ramp out to Aten Causeway (x: 6.4..9.4, z: -46.2..-42.6)
  trad.add(makeBox(3.0, 0.18, 3.8, 7.9, 0.08, -44.4, mats.sandstoneLight))
  ctx.addFloor({ minX: 6.4, maxX: 9.4, minZ: -46.2, maxZ: -42.6, yStart: 0.2, yEnd: 0, axis: 'x', priority: 3 })

  addWallWithCollider(ctx, trad, 0, 3.1, -54.5, 13.6, 6.2, 1.2, mats.sandstoneDark)
  // Complete flush Inner Sanctuary roof slab + cornice trim
  trad.add(makeBox(14.0, 0.72, 15.2, 0, 6.2, -47.5, mats.sandstoneDark))
  for (const bz of [-43.5, -47.5, -51.5]) {
    trad.add(makeBox(11.6, 0.42, 0.65, 0, 5.65, bz, mats.sandstone))
  }

  // Sacred Barque Shrine Stand on West side of Inner Sanctuary (x = -3.4, z = -47.8)
  const barque = new THREE.Group()
  barque.name = 'Sacred Barque Stand'
  barque.position.set(-3.5, 0.2, -47.8)
  barque.add(makeBox(1.3, 0.72, 2.1, 0, 0.36, 0, mats.sandstoneDark))
  barque.add(makeBox(0.55, 0.22, 2.3, 0, 0.86, 0, mats.wood))
  const prow = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.52, 8), mats.gold)
  prow.rotation.x = Math.PI * 0.28
  prow.position.set(0, 1.12, 1.22)
  const stern = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.52, 8), mats.gold)
  stern.rotation.x = -Math.PI * 0.28
  stern.position.set(0, 1.12, -1.22)
  const cabin = makeBox(0.42, 0.64, 0.85, 0, 1.28, 0, mats.gold)
  barque.add(prow, stern, cabin)
  trad.add(barque)
  ctx.addCollider(-3.5, -47.8, 0.8, 1.25)

  // Osiris sanctuary raised dais & stepped basalt-and-sandstone shrine pedestal (topY = 1.15 preserved!)
  trad.add(makeBox(5.2, 0.35, 3.8, 0, 0.375, -51.6, mats.sandstoneLight))
  const osirisMural = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 3.2), mats.muralOsiris)
  osirisMural.position.set(0, 2.85, -53.82)
  trad.add(osirisMural)
  trad.add(makeBox(2.05, 0.16, 1.85, 0, 0.63, -51.8, mats.sandstoneDark))
  trad.add(makeBox(1.85, 0.32, 1.65, 0, 0.87, -51.8, mats.sandstone))
  trad.add(makeBox(1.92, 0.12, 1.72, 0, 1.09, -51.8, mats.basalt))
  addShrineCanopyFrame(trad, 0, -51.8, 0, mats)
  ctx.addCollider(0, -51.6, 2.3, 1.7)

  const osirisLight = new THREE.PointLight('#ffd294', 2.8, 16, 1.4)
  osirisLight.position.set(0, 4.1, -49.2)
  const osirisFrontFill = new THREE.PointLight('#ffdfad', 1.8, 10, 1.5)
  osirisFrontFill.position.set(0, 2.5, -48.6)
  trad.add(osirisLight, osirisFrontFill)

  ctx.addPlaque({
    id: 'plaque-osiris',
    title: 'قدس الأقداس — الإله أوزوريس',
    subtitle: 'إله الموتى والبعث · قدس الأقداس',
    location: 'المعبد التقليدي · قدس الأقداس',
    fact: 'يحتل الإله أوزوريس مكانة محورية في العقيدة المصرية القديمة بوصفه سيد العالم الآخر وإله الموتى والبعث، وفي حضرته تُعقد محاكمة الميت لوزن قلبه أمام ريشة الحق (ماعت). يمكنك المتابعة عبر البوابة الشرقية إلى معبد آتون مباشرة.',
    reference: 'الكتاب المدرسي للدراسات الاجتماعية — الوحدة الثانية: الحياة الدينية وعقيدة البعث والخلود.',
    position: new THREE.Vector3(0, 1.3, -49.5),
  })

  trad.add(shrinesGroup)
  ctx.add(trad)

  // =========================================================================
  // 2. SMALL ATEN TEMPLE AT AKHETATEN (x: 30..84, z: -36..-10)
  // STRICTLY OPEN-AIR (zero roofs!), buttresses, 3 courts, raised platform,
  // 106 instanced offering tables, Southern house, Northern Annex with direct North Processional Exit -> Giza!
  // =========================================================================
  const aten = new THREE.Group()
  aten.name = 'Small Aten Temple at Akhetaten'

  aten.add(makeBox(56, 0.16, 26, 57, 0.02, -23, mats.sandPath))

  // Perimeter Walls
  addWallWithCollider(ctx, aten, 30, 2.8, -15.5, 1.4, 5.6, 11.2, mats.mudbrick)
  addWallWithCollider(ctx, aten, 30, 2.8, -30.5, 1.4, 5.6, 11.2, mats.mudbrick)
  addWallWithCollider(ctx, aten, 84, 2.8, -15.5, 1.4, 5.6, 11.2, mats.mudbrick)
  addWallWithCollider(ctx, aten, 84, 2.8, -30.5, 1.4, 5.6, 11.2, mats.mudbrick)
  addWallWithCollider(ctx, aten, 57, 2.4, -10, 55, 4.8, 1.4, mats.mudbrick)
  addWallWithCollider(ctx, aten, 50.8, 2.4, -36, 41.4, 4.8, 1.4, mats.mudbrick)
  addWallWithCollider(ctx, aten, 79.8, 2.4, -36, 8.6, 4.8, 1.4, mats.mudbrick)

  // Exterior Buttresses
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

  // Monumental Open-Topped Broken-Lintel Gateways
  for (const gx of [30, 49, 64, 84]) {
    const towerH = gx === 30 || gx === 84 ? 6.4 : 5.4
    addWallWithCollider(ctx, aten, gx, towerH / 2, -19.2, 1.8, towerH, 3.6, mats.mudbrickDark)
    addWallWithCollider(ctx, aten, gx, towerH / 2, -26.8, 1.8, towerH, 3.6, mats.mudbrickDark)
    if (gx === 49 || gx === 64) {
      addWallWithCollider(ctx, aten, gx, 2.4, -13.7, 1.3, 4.8, 7.6, mats.mudbrick)
      addWallWithCollider(ctx, aten, gx, 2.4, -32.3, 1.3, 4.8, 7.6, mats.mudbrick)
    }
  }

  // 2A. FIRST COURT: Raised Platform + Balustrade + Royal Vessels + 106 Offering Tables
  aten.add(makeBox(9.0, 0.65, 6.2, 39.5, 0.325, -23, mats.mudbrickDark))
  aten.add(makeBox(2.2, 0.38, 1.5, 39.5, 0.84, -23, mats.sandstoneLight))
  for (const vz of [-23.45, -22.55]) {
    const jar = new THREE.Mesh(vesselGeo, mats.casingLimestone)
    jar.position.set(40.1, 1.03, vz)
    aten.add(jar)
  }
  for (let s = 0; s < 3; s += 1) {
    aten.add(makeBox(0.6, 0.21 * (s + 1), 4.4, 33.5 + s * 0.55, 0.105 * (s + 1), -23, mats.mudbrick))
    aten.add(makeBox(0.6, 0.21 * (s + 1), 4.4, 45.5 - s * 0.55, 0.105 * (s + 1), -23, mats.mudbrick))
  }
  ctx.addFloor({ minX: 35.0, maxX: 44.0, minZ: -26.1, maxZ: -19.9, yStart: 0.65, priority: 2 })
  ctx.addFloor({ minX: 33.2, maxX: 35.0, minZ: -25.2, maxZ: -20.8, yStart: 0, yEnd: 0.65, axis: 'x', priority: 3 })
  ctx.addFloor({ minX: 44.0, maxX: 45.8, minZ: -25.2, maxZ: -20.8, yStart: 0.65, yEnd: 0, axis: 'x', priority: 3 })

  // Exactly 106 Offering Tables (53 North + 53 South) — exact name preserved for Vitest check!
  const tablePositions: Array<[number, number]> = []
  const northCounts = [14, 13, 13, 13]
  northCounts.forEach((count, row) => {
    const z = -27.4 - row * 2.0
    for (let c = 0; c < count; c += 1) {
      tablePositions.push([32.2 + c * 1.18, z])
    }
  })
  const southCounts = [14, 13, 13, 13]
  southCounts.forEach((count, row) => {
    const z = -18.6 + row * 2.0
    for (let c = 0; c < count; c += 1) {
      tablePositions.push([32.2 + c * 1.18, z])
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

  // 2B. SECOND COURT: Small House-like Structure on Southern Side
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

  // 2C. THIRD COURT: Open-air Sanctuary, Columns, Sun-Disk Stela (NO human statues!)
  const atenCols: Array<[number, number]> = [
    [68, -26.5], [73.5, -26.5], [79, -26.5],
    [68, -19.5], [73.5, -19.5], [79, -19.5],
  ]
  const atenColMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.38, 0.44, 4.2, 12), mats.sandstoneLight, atenCols.length)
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

  // Open-air Sanctuary Altar & Detailed 3D Sun-Disk Stela with radiating rays & hands
  aten.add(makeBox(2.0, 0.9, 2.0, 73.5, 0.45, -23, mats.sandstoneLight))
  const sanctuaryJar = new THREE.Mesh(vesselGeo, mats.casingLimestone)
  sanctuaryJar.position.set(73.5, 0.9, -23)
  aten.add(sanctuaryJar)

  const atenStela = new THREE.Group()
  atenStela.position.set(78.5, 0, -23)
  atenStela.add(makeBox(1.3, 0.28, 3.2, 0, 0.14, 0, mats.sandstoneDark))
  atenStela.add(makeBox(0.9, 3.6, 2.8, 0, 1.94, 0, mats.sandstoneLight))
  atenStela.add(makeBox(1.05, 0.24, 3.0, 0, 3.84, 0, mats.sandstoneDark))
  const atenPanel = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 2.5), mats.muralAten)
  atenPanel.position.set(-0.46, 2.15, 0)
  atenPanel.rotation.y = -Math.PI / 2
  atenStela.add(atenPanel)
  const sunDisk = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), mats.gold)
  sunDisk.position.set(-0.56, 2.95, 0)
  sunDisk.scale.set(0.38, 1, 1)
  atenStela.add(sunDisk)
  atenRayEmblems.push(sunDisk)
  for (let r = -3; r <= 3; r += 1) {
    const ray = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 1.45, 6), mats.gold)
    ray.position.set(-0.53, 2.18, r * 0.28)
    ray.rotation.x = r * 0.22
    atenStela.add(ray)
    const hand = makeBox(0.06, 0.07, 0.11, -0.53, 1.48, r * 0.43, mats.gold)
    atenStela.add(hand)
  }
  aten.add(atenStela)
  ctx.addCollider(73.5, -23, 1.0, 1.0)
  ctx.addCollider(78.5, -23, 0.65, 1.6)

  // Courtyard trees
  const atenTreeSpots: Array<[number, number]> = [
    [66.5, -13], [72.5, -12.5], [78.5, -12.5], [81.5, -16.5],
    [66.5, -33], [79.5, -33],
  ]
  const planterRingGeo = new THREE.CylinderGeometry(0.85, 0.92, 0.22, 12)
  const branchGeo = new THREE.CylinderGeometry(0.08, 0.13, 1.35, 7)
  const canopyLeafGeo = new THREE.IcosahedronGeometry(0.95, 1)
  atenTreeSpots.forEach(([tx, tz], i) => {
    const tree = new THREE.Group()
    tree.name = `Aten Courtyard Tree ${i + 1}`
    tree.position.set(tx, 0, tz)
    tree.rotation.y = i * 1.15
    const planter = new THREE.Mesh(planterRingGeo, mats.mudbrickDark)
    planter.position.y = 0.11
    tree.add(planter)
    const trunkLower = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 2.1, 8), mats.palmTrunk)
    trunkLower.position.set(0, 1.05, 0)
    trunkLower.rotation.z = 0.05
    tree.add(trunkLower)
    const trunkUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 1.3, 8), mats.palmTrunk)
    trunkUpper.position.set(-0.08, 2.55, 0.04)
    trunkUpper.rotation.z = -0.07
    tree.add(trunkUpper)
    for (const [bx, by, bz, rz, rx] of [
      [0.36, 2.75, 0.12, -0.55, 0.25],
      [-0.34, 2.85, -0.14, 0.58, -0.32],
      [0.05, 2.95, -0.35, 0.15, 0.55],
    ] as Array<[number, number, number, number, number]>) {
      const br = new THREE.Mesh(branchGeo, mats.palmTrunk)
      br.position.set(bx, by, bz)
      br.rotation.set(rx, 0, rz)
      tree.add(br)
    }
    for (const [cx, cy, cz, sx, sy, sz] of [
      [0, 3.85, 0, 1.25, 0.78, 1.25],
      [0.72, 3.45, 0.28, 0.92, 0.68, 0.92],
      [-0.68, 3.52, -0.24, 0.96, 0.7, 0.96],
      [0.12, 3.55, -0.68, 0.88, 0.66, 0.88],
      [-0.22, 3.35, 0.64, 0.84, 0.62, 0.84],
    ] as Array<[number, number, number, number, number, number]>) {
      const lobe = new THREE.Mesh(canopyLeafGeo, mats.palmFrond)
      lobe.position.set(cx, cy, cz)
      lobe.scale.set(sx, sy, sz)
      tree.add(lobe)
    }
    aten.add(tree)
    ctx.addCollider(tx, tz, 0.45, 0.45)
  })

  ctx.addPlaque({
    id: 'plaque-aten-sanctuary',
    title: 'قدس آتون المكشوف — قرص الشمس والأشعة',
    subtitle: 'تمثيل آتون دون تجسيد بشري',
    location: 'معبد آتون الصغير · الفناء الثالث',
    fact: 'دعا الملك أخناتون إلى عبادة آتون، ورُمز له بقرص الشمس الذي تنبعث منه أشعة تنتهي بأيدٍ آدمية تمنح الحياة. لم تُصنع لآتون تماثيل بشرية، وظل معبده مكشوفًا لضوء الشمس.',
    reference: 'الكتاب المدرسي للدراسات الاجتماعية — الوحدة الثانية: ثورة أخناتون الدينية.',
    position: new THREE.Vector3(77.2, 1.3, -23),
  })

  // 2D. NORTHERN ANNEX (x: 65..82, z: -45.5..-36):
  // Open-air 4 suites (2 West, 2 East) framing the Central North Processional Gate (x in [71.6, 75.4]) straight toward Giza!
  aten.add(makeBox(18, 0.16, 9.5, 73.5, 0.02, -40.8, mats.sandPath))
  addWallWithCollider(ctx, aten, 64.5, 2.2, -40.8, 1.0, 4.4, 9.6, mats.mudbrick)
  addWallWithCollider(ctx, aten, 82.5, 2.2, -40.8, 1.0, 4.4, 9.6, mats.mudbrick)
  // North Annex wall split around Direct North Processional Gate x in [71.6, 75.4] at z = -45.5
  addWallWithCollider(ctx, aten, 67.8, 2.2, -45.5, 7.6, 4.4, 1.0, mats.mudbrick)
  addWallWithCollider(ctx, aten, 79.2, 2.2, -45.5, 7.6, 4.4, 1.0, mats.mudbrick)
  // Open-sky broken-lintel gateway pylons framing the north exit
  addWallWithCollider(ctx, aten, 71.1, 2.6, -45.5, 1.0, 5.2, 1.4, mats.mudbrickDark)
  addWallWithCollider(ctx, aten, 75.9, 2.6, -45.5, 1.0, 5.2, 1.4, mats.mudbrickDark)

  // Partition walls creating 4 distinct suites (66.4, 69.9, 77.1, 80.6) while leaving x in [71.6, 75.4] direct walk-through!
  for (const px of [68.2, 71.5, 75.5, 78.8]) {
    addWallWithCollider(ctx, aten, px, 2.0, -42.4, 0.42, 4.0, 5.4, mats.mudbrickDark)
  }

  // Carved stone washing slabs + drain troughs + purification jars in all 4 suites
  const suiteCenters = [66.4, 69.9, 77.1, 80.6]
  suiteCenters.forEach((sx, idx) => {
    const slabGroup = new THREE.Group()
    slabGroup.position.set(sx, 0, -43.2)
    slabGroup.add(makeBox(1.5, 0.22, 1.35, 0, 0.11, 0, mats.gizaLimestone))
    slabGroup.add(makeBox(1.36, 0.1, 0.1, 0, 0.25, 0.6, mats.casingLimestone))
    slabGroup.add(makeBox(1.36, 0.1, 0.1, 0, 0.25, -0.6, mats.casingLimestone))
    slabGroup.add(makeBox(0.1, 0.1, 1.1, -0.65, 0.25, 0, mats.casingLimestone))
    slabGroup.add(makeBox(0.1, 0.1, 1.1, 0.65, 0.25, 0, mats.casingLimestone))
    slabGroup.add(makeBox(0.34, 0.08, 0.36, 0, 0.22, 0.72, mats.sandstoneDark)) // carved drain spout
    const jar = new THREE.Mesh(vesselGeo, mats.casingLimestone)
    jar.position.set(0.45, 0.22, -0.45)
    slabGroup.add(jar)
    aten.add(slabGroup)
    ctx.addCollider(sx, -43.2, 0.8, 0.7)
    if (idx === 1) {
      ctx.addPlaque({
        id: 'plaque-aten-annex',
        title: 'الملحق الشمالي وألواح الغسل الحجرية',
        subtitle: 'أربع مجموعات غرف · ممر مباشر إلى الجيزة',
        location: 'معبد آتون الصغير · الملحق الشمالي',
        fact: 'يضم الملحق الشمالي أربع مجموعات من الغرف تحتوي على ألواح حجرية ذات حواف وقنوات للغسل أو الطقوس، وتشير الدراسات الأثرية إلى أن الغرض الدقيق لهذه الغرف ليس مؤكدًا على نحو قاطع. يواصل الممر الشمالي طريقه مباشرة نحو أهرامات الجيزة.',
        reference: 'المرجع المعماري: الملحق الشمالي لمعبد آتون الصغير بأخت آتون.',
        position: new THREE.Vector3(73.5, 1.1, -41.6),
      })
    }
  })

  ctx.add(aten)
  return { atenRayEmblems, shrinesGroup }
}
