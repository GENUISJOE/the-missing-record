import * as THREE from 'three'
import type { LandMaterials } from './materials'
import type { LandBuildContext } from './types'

function makeBox(w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
  m.position.set(x, y, z)
  return m
}

/**
 * Builds a hollow 4-sided pyramid shell whose northern (-Z) face can have clean rectangular
 * doorway cutouts without cutting through interior passages.
 */
function buildPyramidShell(
  cx: number,
  cz: number,
  halfBase: number,
  height: number,
  wallMat: THREE.Material,
  capMat?: THREE.Material,
  capRatio = 0,
): THREE.Group {
  const group = new THREE.Group()
  group.position.set(cx, 0, cz)

  // Construct 4 slanted triangular faces via BufferGeometry (single-sided outside so interior chambers stay clear)
  const positions = new Float32Array([
    // South (+Z)
    -halfBase, 0, halfBase,   halfBase, 0, halfBase,   0, height, 0,
    // East (+X)
    halfBase, 0, halfBase,    halfBase, 0, -halfBase,  0, height, 0,
    // West (-X)
    -halfBase, 0, -halfBase,  -halfBase, 0, halfBase,  0, height, 0,
    // North (-Z)
    halfBase, 0, -halfBase,   -halfBase, 0, -halfBase, 0, height, 0,
  ])
  const uvs = new Float32Array([
    0, 0, 1, 0, 0.5, 1,
    0, 0, 1, 0, 0.5, 1,
    0, 0, 1, 0, 0.5, 1,
    0, 0, 1, 0, 0.5, 1,
  ])
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.computeVertexNormals()
  group.add(new THREE.Mesh(geo, wallMat))

  // Inner backing shell disabled; passages use explicit opaque interior walls/ceilings/floors.
  if (capMat && capRatio > 0) {
    const ch = height * capRatio
    const cb = halfBase * capRatio
    const capMesh = new THREE.Mesh(new THREE.ConeGeometry(cb * Math.SQRT2, ch, 4), capMat)
    capMesh.rotation.y = Math.PI / 4
    capMesh.position.y = height - ch * 0.5 + 0.04
    group.add(capMesh)
  }

  return group
}

function addCorridorWall(
  ctx: LandBuildContext,
  parent: THREE.Group,
  x: number,
  yBottom: number,
  z: number,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
): void {
  parent.add(makeBox(w, h, d, x, yBottom + h * 0.5, z, mat))
  ctx.addCollider(x, z, w * 0.5, d * 0.5, { minY: yBottom, maxY: yBottom + h })
}

function addSlopedCorridor(
  ctx: LandBuildContext,
  parent: THREE.Group,
  xCenter: number,
  width: number,
  height: number,
  zStart: number,
  yStart: number,
  zEnd: number,
  yEnd: number,
  mat: THREE.Material,
  stepCount = 10,
  gap?: Array<{ side: 'west' | 'east'; zMin: number; zMax: number }>,
): void {
  const minZ = Math.min(zStart, zEnd)
  const maxZ = Math.max(zStart, zEnd)
  const dz = zEnd - zStart
  const dy = yEnd - yStart
  const len = Math.hypot(dz, dy)
  const angle = Math.atan2(dy, dz)

  // Floor & ceiling planks rotated along slope
  const floor = makeBox(width + 0.8, 0.4, len + 0.4, xCenter, (yStart + yEnd) * 0.5 - 0.2, (zStart + zEnd) * 0.5, mat)
  floor.rotation.x = -angle
  const ceiling = makeBox(width + 0.8, 0.4, len + 0.4, xCenter, (yStart + yEnd) * 0.5 + height + 0.2, (zStart + zEnd) * 0.5, mat)
  ceiling.rotation.x = -angle
  parent.add(floor, ceiling)

  // Segment side walls and colliders so junction doorways open cleanly on the chosen side
  const segLen = Math.abs(dz) / stepCount
  for (let i = 0; i < stepCount; i += 1) {
    const t0 = i / stepCount
    const t1 = (i + 1) / stepCount
    const tMid = (t0 + t1) * 0.5
    const sz = THREE.MathUtils.lerp(zStart, zEnd, tMid)
    const syMid = THREE.MathUtils.lerp(yStart, yEnd, tMid)
    const syMin = Math.min(THREE.MathUtils.lerp(yStart, yEnd, t0), THREE.MathUtils.lerp(yStart, yEnd, t1)) - 0.2
    const syMax = Math.max(THREE.MathUtils.lerp(yStart, yEnd, t0), THREE.MathUtils.lerp(yStart, yEnd, t1)) + height
    const segHyp = Math.hypot(segLen, Math.abs(dy) / stepCount) + 0.12

    const westOpen = gap?.some(g => g.side === 'west' && sz >= g.zMin && sz <= g.zMax) ?? false
    const eastOpen = gap?.some(g => g.side === 'east' && sz >= g.zMin && sz <= g.zMax) ?? false
    if (!westOpen) {
      const wMesh = makeBox(0.55, height + 0.6, segHyp, xCenter - (width * 0.5 + 0.28), syMid + height * 0.5, sz, mat)
      wMesh.rotation.x = -angle
      parent.add(wMesh)
      ctx.addCollider(xCenter - (width * 0.5 + 0.28), sz, 0.28, segLen * 0.5 + 0.05, { minY: syMin, maxY: syMax })
    }
    if (!eastOpen) {
      const eMesh = makeBox(0.55, height + 0.6, segHyp, xCenter + (width * 0.5 + 0.28), syMid + height * 0.5, sz, mat)
      eMesh.rotation.x = -angle
      parent.add(eMesh)
      ctx.addCollider(xCenter + (width * 0.5 + 0.28), sz, 0.28, segLen * 0.5 + 0.05, { minY: syMin, maxY: syMax })
    }
  }

  // Walkable sloped floor region
  ctx.addFloor({
    minX: xCenter - width * 0.5,
    maxX: xCenter + width * 0.5,
    minZ,
    maxZ,
    yStart: zStart < zEnd ? yStart : yEnd,
    yEnd: zStart < zEnd ? yEnd : yStart,
    axis: 'z',
    priority: 4,
  })
}

export function buildGizaAndMastabas(ctx: LandBuildContext, mats: LandMaterials): void {
  const giza = new THREE.Group()
  giza.name = 'Giza Pyramid Complex and Mastaba Cemetery'

  // =========================================================================
  // 1. GREAT PYRAMID OF KHUFU (Center: -30, -116 | 52m x 52m, height 34m)
  // =========================================================================
  const khufuShell = buildPyramidShell(-30, -116, 26, 34, mats.gizaLimestone)
  giza.add(khufuShell)

  // Exterior perimeter blockers EXCEPT the elevated northern entrance stairs at x in [-31.4, -28.6]
  ctx.addCollider(-30, -90.4, 26, 0.8, { minY: 0, maxY: 6 }) // South edge
  ctx.addCollider(-55.6, -116, 0.8, 26, { minY: 0, maxY: 6 }) // West edge
  ctx.addCollider(-4.4, -116, 0.8, 26, { minY: 0, maxY: 6 }) // East edge
  // North face edge split cleanly around Northern entrance (x = -30)
  ctx.addCollider(-43.7, -141.6, 12.3, 0.8, { minY: 0, maxY: 6 })
  ctx.addCollider(-16.3, -141.6, 12.3, 0.8, { minY: 0, maxY: 6 })

  // Elevated Northern Entrance Stairs & Limestone Portal at x=-30, z=-146 -> -140.2, y=0 -> +2.4
  for (let s = 0; s < 6; s += 1) {
    const sy = (s + 1) * 0.4
    const sz = -146.2 + s * 1.0
    giza.add(makeBox(3.4, sy, 1.05, -30, sy * 0.5, sz, mats.gizaLimestone))
  }
  ctx.addFloor({ minX: -31.6, maxX: -28.4, minZ: -146.5, maxZ: -140.2, yStart: 0, yEnd: 2.4, axis: 'z', priority: 3 })
  // Portal stone chevron lintel framing the elevated northern entrance
  giza.add(makeBox(0.7, 3.0, 2.2, -31.6, 3.8, -140.4, mats.gizaLimestone))
  giza.add(makeBox(0.7, 3.0, 2.2, -28.4, 3.8, -140.4, mats.gizaLimestone))
  giza.add(makeBox(4.0, 0.9, 2.4, -30, 5.4, -140.4, mats.gizaLimestone))

  // Khufu Descending Passage (x=-30, z: -140.2 -> -116, y: +2.4 -> -5.2) with East junction opening at z in [-132.5, -129.5]
  addSlopedCorridor(ctx, giza, -30, 2.4, 2.6, -140.2, 2.4, -116, -5.2, mats.gizaLimestone, 12, [{ side: 'east', zMin: -132.6, zMax: -129.4 }])

  // Khufu Subterranean Chamber (x: -33.5..-26.5, z: -116..-109, y: -5.2)
  giza.add(makeBox(7.4, 0.4, 7.6, -30, -5.4, -112.5, mats.basalt))
  giza.add(makeBox(7.4, 0.4, 7.6, -30, -1.8, -112.5, mats.sandstoneDark))
  addCorridorWall(ctx, giza, -33.8, -5.4, -112.5, 0.6, 3.6, 7.6, mats.sandstoneDark)
  addCorridorWall(ctx, giza, -26.2, -5.4, -112.5, 0.6, 3.6, 7.6, mats.sandstoneDark)
  addCorridorWall(ctx, giza, -30, -5.4, -108.7, 7.6, 3.6, 0.6, mats.sandstoneDark)
  // Unfinished rock pit depression centerpiece (non-blocking rim)
  giza.add(makeBox(2.2, 0.25, 2.2, -30, -5.1, -111.5, mats.basalt))
  ctx.addFloor({ minX: -33.4, maxX: -26.6, minZ: -116.2, maxZ: -109.0, yStart: -5.2, priority: 5 })

  const subLight = new THREE.PointLight('#ffca88', 2.6, 18, 1.4)
  subLight.position.set(-30, -2.5, -112.5)
  giza.add(subLight)

  ctx.addPlaque({
    id: 'plaque-khufu-subterranean',
    title: 'الحجرة السفلية غير المكتملة — هرم خوفو',
    subtitle: 'نحت في الصخر أسفل القاعدة · غير مزخرفة',
    location: 'الهرم الأكبر (خوفو) · الحجرة السفلية',
    fact: 'تقع الحجرة السفلية في نهاية الممر الهابط محفورة في الصخر الطبيعي أسفل الهرم، وتبدو جدرانها خشنة وغير مكتملة مقارنة ببقية الحجرات الداخلية الخالية بدورها من النقوش.',
    reference: 'الوحدة الثانية — عمارة الأهرامات والاعتقاد في البعث والخلود (الكتاب المدرسي).',
    position: new THREE.Vector3(-30, -4.0, -111),
  })

  // Junction bypass from Descending Passage (x=-30, z=-131, y=-0.5) east to Ascending Passage (x=-25.8)
  giza.add(makeBox(6.8, 0.4, 3.0, -27.9, -0.7, -131.0, mats.gizaLimestone))
  giza.add(makeBox(6.8, 0.4, 3.0, -27.9, 2.2, -131.0, mats.gizaLimestone))
  addCorridorWall(ctx, giza, -27.5, -0.7, -132.6, 6.2, 3.0, 0.45, mats.gizaLimestone)
  addCorridorWall(ctx, giza, -27.5, -0.7, -129.4, 6.2, 3.0, 0.45, mats.gizaLimestone)
  ctx.addFloor({ minX: -31.0, maxX: -24.6, minZ: -132.3, maxZ: -129.7, yStart: -0.5, priority: 5 })

  ctx.addPlaque({
    id: 'plaque-khufu-entrance',
    title: 'المدخل الشمالي والممر الهابط والصاعد',
    subtitle: 'التصميم الهندسي الأصلي لهرم خوفو',
    location: 'الهرم الأكبر (خوفو) · ملتقى الممرين',
    fact: 'يقع المدخل الشمالي لهرم خوفو مرتفعًا عن سطح الأرض، ويقود إلى الممر الهابط نحو الحجرة السفلية بينما يتفرع منه الممر الصاعد نحو حجرات الدفن العليا.',
    reference: 'الوحدة الثانية — أهرامات الجيزة واعتقاد البعث والخلود.',
    position: new THREE.Vector3(-27.8, 0.7, -131.0),
  })

  // Khufu Ascending Passage (x=-25.8, z: -131 -> -119, y: -0.5 -> +4.2) with West opening at bypass and East opening at Grand Gallery landing
  addSlopedCorridor(ctx, giza, -25.8, 2.4, 2.6, -131.0, -0.5, -119.0, 4.2, mats.gizaLimestone, 8, [
    { side: 'west', zMin: -132.6, zMax: -129.4 },
    { side: 'east', zMin: -121.6, zMax: -118.6 },
  ])

  // Queen's Chamber (x: -28.4..-23.2, z: -118.5..-112.0, y: +4.2)
  giza.add(makeBox(5.6, 0.4, 7.0, -25.8, 4.0, -115.2, mats.gizaLimestone))
  giza.add(makeBox(5.6, 0.4, 7.0, -25.8, 8.2, -115.2, mats.gizaLimestone))
  addCorridorWall(ctx, giza, -28.7, 4.0, -115.2, 0.5, 4.2, 7.0, mats.gizaLimestone)
  addCorridorWall(ctx, giza, -22.9, 4.0, -115.2, 0.5, 4.2, 7.0, mats.gizaLimestone)
  addCorridorWall(ctx, giza, -25.8, 4.0, -111.7, 5.6, 4.2, 0.5, mats.gizaLimestone)
  // Corbeled niche in East wall of Queen's chamber (characteristic feature)
  giza.add(makeBox(0.35, 2.6, 1.2, -23.3, 5.5, -115.2, mats.sandstoneDark))
  ctx.addFloor({ minX: -28.3, maxX: -23.3, minZ: -119.2, maxZ: -112.1, yStart: 4.2, priority: 5 })

  const queenLight = new THREE.PointLight('#ffd294', 2.6, 18, 1.4)
  queenLight.position.set(-25.8, 7.0, -115.2)
  giza.add(queenLight)

  ctx.addPlaque({
    id: 'plaque-khufu-queen',
    title: 'حجرة الملكة — هرم خوفو',
    subtitle: 'غرفة حجرية خالية من النقوش',
    location: 'الهرم الأكبر (خوفو) · حجرة الملكة',
    fact: 'تقع حجرة الملكة في مستوى أوسط من الهرم وتتميز بجدران جيرية ملساء غير مزخرفة وسقف مائل ومشكاة متدرجة. هذا الاسم تسمية متداولة حديثًا ولا يعني أنها خُصصت لدفن ملكة.',
    reference: 'الوحدة الثانية — أهرامات الجيزة والعمارة الجنائزية.',
    position: new THREE.Vector3(-25.8, 5.4, -114.2),
  })

  // Junction East from Ascending landing (z=-120, x: -25.8 -> -21.2, y=+4.2) to Grand Gallery
  giza.add(makeBox(6.8, 0.4, 2.8, -23.5, 4.0, -120.0, mats.gizaLimestone))
  giza.add(makeBox(6.8, 0.4, 2.8, -23.5, 6.8, -120.0, mats.gizaLimestone))
  addCorridorWall(ctx, giza, -23.5, 4.0, -121.5, 6.8, 2.8, 0.4, mats.gizaLimestone)
  addCorridorWall(ctx, giza, -22.2, 4.0, -118.5, 4.2, 2.8, 0.4, mats.gizaLimestone)
  ctx.addFloor({ minX: -26.8, maxX: -20.0, minZ: -121.2, maxZ: -118.8, yStart: 4.2, priority: 6 })

  // Grand Gallery (x=-21.2, width=2.4, tall corbeled height=6.0m, z: -120 -> -109, y: +4.2 -> +8.6) with West opening at bottom landing
  addSlopedCorridor(ctx, giza, -21.2, 2.4, 6.0, -120.0, 4.2, -109.0, 8.6, mats.gizaLimestone, 8, [{ side: 'west', zMin: -121.6, zMax: -118.6 }])
  ctx.addPlaque({
    id: 'plaque-khufu-gallery',
    title: 'البهو العظيم — هرم خوفو',
    subtitle: 'سقف حجري متدرج بارتفاع مهيب',
    location: 'الهرم الأكبر (خوفو) · البهو العظيم',
    fact: 'يُعد البهو العظيم ممرًا صاعدًا شاهق الارتفاع ذا جدران حجرية متدرجة نحو الداخل (التدريج الكابولي) لتوزيع ثقل الكتل الحجرية الهائلة أعلى حجرة الملك.',
    reference: 'الوحدة الثانية — الهندسة المعمارية في الهرم الأكبر.',
    position: new THREE.Vector3(-21.2, 6.4, -114.5),
  })

  // King's Chamber (x: -26.2..-18.6, z: -109..-104, y: +8.6, red granite walls!)
  giza.add(makeBox(8.0, 0.4, 5.8, -22.4, 8.4, -106.5, mats.redGranite))
  giza.add(makeBox(8.0, 0.5, 5.8, -22.4, 13.2, -106.5, mats.redGranite))
  addCorridorWall(ctx, giza, -26.4, 8.4, -106.5, 0.5, 4.8, 5.8, mats.redGranite)
  addCorridorWall(ctx, giza, -18.4, 8.4, -106.5, 0.5, 4.8, 5.8, mats.redGranite)
  addCorridorWall(ctx, giza, -22.4, 8.4, -103.6, 8.0, 4.8, 0.5, mats.redGranite)
  addCorridorWall(ctx, giza, -24.5, 8.4, -109.4, 4.2, 4.8, 0.5, mats.redGranite)
  ctx.addFloor({ minX: -26.0, maxX: -18.8, minZ: -109.2, maxZ: -104.0, yStart: 8.6, priority: 6 })
  // Small shaft openings on North & South walls
  giza.add(makeBox(0.35, 0.35, 0.15, -23.4, 9.8, -103.9, mats.basalt))
  giza.add(makeBox(0.35, 0.35, 0.15, -23.4, 9.8, -109.1, mats.basalt))
  // Empty Red Granite Sarcophagus Coffer
  giza.add(makeBox(2.2, 1.0, 1.0, -24.4, 9.1, -106.5, mats.redGranite))
  giza.add(makeBox(1.8, 0.25, 0.72, -24.4, 9.52, -106.5, mats.basalt))
  ctx.addCollider(-24.4, -106.5, 1.15, 0.55, { minY: 8.4, maxY: 11 })

  const kingLight = new THREE.PointLight('#ffd294', 3.4, 20, 1.4)
  kingLight.position.set(-22.4, 12.2, -106.5)
  giza.add(kingLight)

  ctx.addPlaque({
    id: 'plaque-khufu-king',
    title: 'حجرة الملك — هرم خوفو',
    subtitle: 'جرانيت أحمر · تابوت حجري وفتحات جانبية',
    location: 'الهرم الأكبر (خوفو) · حجرة الملك',
    fact: 'شُيّدت حجرة الملك بالكامل من كتل الجرانيت الأحمر، وتضم تابوتًا حجريًا فارغًا من الجرانيت، مع فتحات مائلة صغيرة في الجدارين الشمالي والجنوبي خالية من الزخارف.',
    reference: 'الوحدة الثانية — أهرامات الجيزة وحفظ جسد الملك للبعث.',
    position: new THREE.Vector3(-23.0, 9.8, -106.5),
  })

  // =========================================================================
  // 2. PYRAMID OF KHAFRE (Center: +24, -142 | 42m x 42m, height 28.5m)
  // Both documented northern entrances (upper & lower) leading to main burial chamber + side chamber
  // =========================================================================
  const khafreShell = buildPyramidShell(24, -142, 21, 28.5, mats.gizaLimestone, mats.casingLimestone, 0.28)
  giza.add(khafreShell)

  ctx.addCollider(24, -121.4, 21, 0.8, { minY: 0, maxY: 6 }) // South
  ctx.addCollider(3.4, -142, 0.8, 21, { minY: 0, maxY: 6 }) // West
  ctx.addCollider(44.6, -142, 0.8, 21, { minY: 0, maxY: 6 }) // East
  // North face split cleanly for BOTH northern entrances (Upper at x=21.2, Lower at x=26.8)
  ctx.addCollider(11.3, -162.6, 8.3, 0.8, { minY: 0, maxY: 6 })
  ctx.addCollider(24.0, -162.6, 1.3, 0.8, { minY: 0, maxY: 6 })
  ctx.addCollider(36.7, -162.6, 8.3, 0.8, { minY: 0, maxY: 6 })

  // Upper Northern Entrance (x = 21.2, z: -167 -> -161, y: 0 -> +2.4)
  for (let s = 0; s < 6; s += 1) {
    const sy = (s + 1) * 0.4
    giza.add(makeBox(3.0, sy, 1.0, 21.2, sy * 0.5, -166.5 + s * 1.0, mats.gizaLimestone))
  }
  ctx.addFloor({ minX: 19.7, maxX: 22.7, minZ: -167.0, maxZ: -161.0, yStart: 0, yEnd: 2.4, axis: 'z', priority: 3 })
  // Upper descending & horizontal passage (x=21.2, z: -161 -> -150 -> -144, y: 2.4 -> 0.2)
  addSlopedCorridor(ctx, giza, 21.2, 2.2, 2.5, -161.0, 2.4, -149.0, 0.2, mats.gizaLimestone, 6)
  addSlopedCorridor(ctx, giza, 21.2, 2.2, 2.5, -149.0, 0.2, -144.0, 0.2, mats.gizaLimestone, 3)

  // Lower Northern Entrance (x = 26.8, z = -163, y = 0) with East opening to Side Chamber
  addSlopedCorridor(ctx, giza, 26.8, 2.2, 2.5, -163.0, 0.0, -152.0, -2.6, mats.gizaLimestone, 6, [{ side: 'east', zMin: -154.0, zMax: -149.4 }])
  // Lower horizontal + ascending ramp converging into Main Burial Chamber (x=26.8, z: -152 -> -144, y: -2.6 -> +0.2)
  addSlopedCorridor(ctx, giza, 26.8, 2.2, 2.5, -152.0, -2.6, -144.0, 0.2, mats.gizaLimestone, 5, [{ side: 'east', zMin: -154.0, zMax: -149.4 }])

  // Side Chamber off the lower passage (x: 28.0..32.6, z: -154.0..-149.5, y: -2.6)
  giza.add(makeBox(4.8, 0.4, 4.8, 30.4, -2.8, -151.8, mats.gizaLimestone))
  giza.add(makeBox(4.8, 0.4, 4.8, 30.4, 0.2, -151.8, mats.gizaLimestone))
  addCorridorWall(ctx, giza, 32.8, -2.8, -151.8, 0.4, 3.0, 4.8, mats.gizaLimestone)
  addCorridorWall(ctx, giza, 30.4, -2.8, -154.2, 4.8, 3.0, 0.4, mats.gizaLimestone)
  addCorridorWall(ctx, giza, 30.4, -2.8, -149.4, 4.8, 3.0, 0.4, mats.gizaLimestone)
  ctx.addFloor({ minX: 27.6, maxX: 32.5, minZ: -154.0, maxZ: -149.6, yStart: -2.6, priority: 5 })

  const khafreSideLight = new THREE.PointLight('#ffd294', 2.4, 16, 1.4)
  khafreSideLight.position.set(30.2, -0.6, -151.8)
  giza.add(khafreSideLight)

  ctx.addPlaque({
    id: 'plaque-khafre-side',
    title: 'الحجرة الجانبية بالممر السفلي — هرم خفرع',
    subtitle: 'ممر سفلي · وظيفة غير مؤكدة',
    location: 'هرم خفرع · الحجرة الجانبية',
    fact: 'يمتاز هرم خفرع بمدخلين شماليين يتصلان في النهاية بحجرة الدفن. وعلى امتداد الممر السفلي تقع هذه الحجرة الجانبية التي لا تزال وظيفتها الدقيقة غير مؤكدة لدى الباحثين.',
    reference: 'الوحدة الثانية — أهرامات الجيزة وعمارة هرم خفرع.',
    position: new THREE.Vector3(30.2, -1.5, -151.8),
  })

  // Main Burial Chamber of Khafre (x: 19.6..28.4, z: -144.0..-137.0, y: +0.2)
  giza.add(makeBox(9.2, 0.4, 7.4, 24.0, 0.0, -140.5, mats.gizaLimestone))
  giza.add(makeBox(9.2, 0.4, 7.4, 24.0, 4.4, -140.5, mats.gizaLimestone))
  addCorridorWall(ctx, giza, 19.4, 0.0, -140.5, 0.5, 4.4, 7.4, mats.gizaLimestone)
  addCorridorWall(ctx, giza, 28.6, 0.0, -140.5, 0.5, 4.4, 7.4, mats.gizaLimestone)
  addCorridorWall(ctx, giza, 24.0, 0.0, -136.8, 9.2, 4.4, 0.5, mats.gizaLimestone)
  addCorridorWall(ctx, giza, 24.0, 0.0, -144.2, 2.8, 4.4, 0.5, mats.gizaLimestone)
  ctx.addFloor({ minX: 19.8, maxX: 28.2, minZ: -144.2, maxZ: -137.1, yStart: 0.2, priority: 5 })

  // Black Granite Sarcophagus
  giza.add(makeBox(2.4, 0.9, 1.15, 22.0, 0.65, -139.2, mats.blackGranite))
  ctx.addCollider(22.0, -139.2, 1.25, 0.6, { minY: 0, maxY: 2.5 })

  const khafreBurialLight = new THREE.PointLight('#ffd294', 2.8, 18, 1.4)
  khafreBurialLight.position.set(24.0, 3.4, -140.5)
  giza.add(khafreBurialLight)

  ctx.addPlaque({
    id: 'plaque-khafre-burial',
    title: 'حجرة الدفن وتابوت الجرانيت الأسود — هرم خفرع',
    subtitle: 'تقاطع المدخلين الشماليين · تابوت الجرانيت الأسود',
    location: 'هرم خفرع · حجرة الدفن الرئيسية',
    fact: 'تلتقي هنا طرق الممرين الشماليين العلوي والسفلي داخل حجرة الدفن المنحوتة جزئيًا في الصخر، ويستقر فيها التابوت المصنوع من الجرانيت الأسود لحماية جسد الملك خفرع.',
    reference: 'الوحدة الثانية — أهرامات الجيزة وحفظ الجسد للخلود.',
    position: new THREE.Vector3(24.2, 1.4, -139.2),
  })

  ctx.addPlaque({
    id: 'plaque-khafre-entrances',
    title: 'المدخلان الشماليان لهرم خفرع',
    subtitle: 'مساران مستكشفان نحو حجرة الدفن',
    location: 'هرم خفرع · الواجهة الشمالية',
    fact: 'على خلاف هرم خوفو ذي المدخل الواحد المرتفع، يضم هرم خفرع مدخلين في واجهته الشمالية: مدخلًا علويًا مرتفعًا ومدخلًا سفليًا عند مستوى الأرض، وكلاهما قابل للاستكشاف حتى حجرة الدفن.',
    reference: 'الوحدة الثانية — أهرامات الجيزة.',
    position: new THREE.Vector3(24.0, 1.2, -166.5),
  })

  // =========================================================================
  // 3. PYRAMID OF MENKAURE (Center: -18, -172 | 24m x 24m, height 16m)
  // Exterior-only landmark — NO interior, NO subsidiary pyramids, NO separate mortuary temple
  // =========================================================================
  const menkaure = buildPyramidShell(-18, -172, 12, 16, mats.gizaLimestone, mats.redGranite, 0.16)
  giza.add(menkaure)
  ctx.addCollider(-18, -172, 12.1, 12.1)

  ctx.addPlaque({
    id: 'plaque-menkaure',
    title: 'هرم الملك منكاورع',
    subtitle: 'أصغر أهرامات الجيزة الثلاثة · معلم خارجي',
    location: 'هضبة الجيزة · هرم منكاورع',
    fact: 'هرم منكاورع هو أصغر أهرامات الجيزة الثلاثة الكبرى التي شُيّدت في عصر الدولة القديمة (عصر بناة الأهرام) لتعبر عن عقيدة الخلود والبعث بعد الموت.',
    reference: 'الوحدة الثانية — عصر الدولة القديمة (بناة الأهرامات).',
    position: new THREE.Vector3(-18, 1.2, -158.5),
  })

  // =========================================================================
  // 4. MASTABA CEMETERY (Organized row east of Pyramids: x = +54, z = -104, -120, -136)
  // Exactly 3 Mastabas: 1 Explorable (Offering Chapel + Accessible Stepped Shaft + Burial Chamber), 2 Exterior-Only
  // =========================================================================
  // Limestone Cemetery Street Pavement
  giza.add(makeBox(18, 0.1, 52, 54, 0.02, -120, mats.sandPath))

  // Mastaba 1 (EXPLORABLE): x in [48..60], z in [-110..-98]
  const m1 = new THREE.Group()
  m1.position.set(0, 0, 0)
  // Exterior battered mudbrick/limestone shell with Offering Chapel entrance on West (facing pyramid street: x=48)
  m1.add(makeBox(12.2, 0.35, 12.2, 54, 4.15, -104, mats.gizaLimestone)) // Roof
  // North, South, East solid outer walls
  addCorridorWall(ctx, m1, 54, 0, -110.0, 12.2, 4.0, 0.8, mats.gizaLimestone)
  addCorridorWall(ctx, m1, 54, 0, -98.0, 12.2, 4.0, 0.8, mats.gizaLimestone)
  addCorridorWall(ctx, m1, 60.0, 0, -104.0, 0.8, 4.0, 12.2, mats.gizaLimestone)
  // West wall split for Chapel Entrance at z in [-105.5, -102.5]
  addCorridorWall(ctx, m1, 48.0, 0, -108.0, 0.8, 4.0, 4.2, mats.gizaLimestone)
  addCorridorWall(ctx, m1, 48.0, 0, -100.0, 0.8, 4.0, 4.2, mats.gizaLimestone)
  m1.add(makeBox(0.9, 1.1, 3.2, 48.0, 3.45, -104.0, mats.sandstoneDark))

  // Offering Chapel Interior (x: 48.5..56.0, z: -106.5..-101.5, y: 0)
  m1.add(makeBox(11.4, 0.15, 11.4, 54, 0.04, -104, mats.sandstoneLight))
  // False Door on West/Inner wall + Offering Table
  m1.add(makeBox(0.3, 2.8, 1.8, 55.2, 1.4, -104.0, mats.sandstoneDark))
  m1.add(makeBox(0.8, 0.65, 1.1, 54.4, 0.35, -104.0, mats.gizaLimestone))
  ctx.addCollider(54.8, -104.0, 0.6, 0.9, { minY: 0, maxY: 2.5 })
  // Inner partition separating Offering Chapel from Shaft Corridor entrance at z=-106.5 (x in [56.2, 59.0] open!)
  addCorridorWall(ctx, m1, 52.2, 0, -106.6, 7.6, 3.9, 0.5, mats.sandstone)

  ctx.addPlaque({
    id: 'plaque-mastaba-chapel',
    title: 'مقصورة القرابين والباب الوهمي — المصطبة',
    subtitle: 'تطور المقبرة المصرية القديمة (المصطبة)',
    location: 'جبانة المصاطب · المصطبة المستكشفة',
    fact: 'كانت المصطبة المرحلة التي سبقت بناء الأهرامات، وتتكون من بناء مستطيل فوق سطح الأرض يضم مقصورة للقرابين وبابًا وهميًا منقوشًا، تعلو حجرة دفن تحت الأرض.',
    reference: 'الوحدة الثانية — تطور المقابر المصرية القديمة من الحفرة إلى المصطبة فالهرم.',
    position: new THREE.Vector3(53.4, 1.2, -104.0),
  })

  // Accessible Sloped Burial Shaft Adaptation (x=57.6, z: -106.6 -> -116.6, y: 0 -> -3.8)
  addSlopedCorridor(ctx, m1, 57.6, 2.2, 2.6, -106.6, 0.0, -116.0, -3.8, mats.sandstoneDark, 6)
  // Underground Burial Chamber (x: 51.0..59.0, z: -122.0..-116.0, y: -3.8)
  m1.add(makeBox(8.4, 0.4, 6.4, 55.0, -4.0, -119.0, mats.sandstoneDark))
  m1.add(makeBox(8.4, 0.4, 6.4, 55.0, -0.6, -119.0, mats.sandstoneDark))
  addCorridorWall(ctx, m1, 50.8, -4.0, -119.0, 0.5, 3.4, 6.4, mats.sandstoneDark)
  addCorridorWall(ctx, m1, 59.2, -4.0, -119.0, 0.5, 3.4, 6.4, mats.sandstoneDark)
  addCorridorWall(ctx, m1, 55.0, -4.0, -122.2, 8.4, 3.4, 0.5, mats.sandstoneDark)
  addCorridorWall(ctx, m1, 53.5, -4.0, -115.8, 5.4, 3.4, 0.5, mats.sandstoneDark)
  ctx.addFloor({ minX: 51.2, maxX: 58.8, minZ: -121.8, maxZ: -116.0, yStart: -3.8, priority: 5 })

  // Limestone Sarcophagus & 4 Canopic Jars (no puzzles/mechanisms)
  m1.add(makeBox(2.2, 0.9, 1.1, 52.8, -3.35, -119.0, mats.gizaLimestone))
  ctx.addCollider(52.8, -119.0, 1.15, 0.6, { minY: -4.0, maxY: -1.5 })
  for (let c = 0; c < 4; c += 1) {
    const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.42, 8), mats.casingLimestone)
    jar.position.set(54.8 + c * 0.4, -3.55, -120.8)
    m1.add(jar)
  }

  const mastabaLight = new THREE.PointLight('#ffca88', 1.3, 14, 1.5)
  mastabaLight.position.set(55.0, -1.6, -119.0)
  m1.add(mastabaLight)

  ctx.addPlaque({
    id: 'plaque-mastaba-burial',
    title: 'حجرة الدفن أسفل المصطبة',
    subtitle: 'تكييف ميسّر لبئر الدفن الرأسي',
    location: 'جبانة المصاطب · حجرة الدفن السفلية',
    fact: 'تحتفظ حجرة الدفن السفلية بتابوت حجري وأوانٍ لحفظ الأحشاء. في الواقع التاريخي يربط بئر رأسي عميق بين السطح وحجرة الدفن، وقد جُعل هنا ممرًا مائلًا لسهولة النزول والاستكشاف.',
    reference: 'الوحدة الثانية — المعتقدات الجنائزية وتطور المقابر (المصطبة).',
    position: new THREE.Vector3(54.2, -2.5, -118.4),
  })

  giza.add(m1)

  // Mastaba 2 & Mastaba 3 (Exterior-only aligned row)
  for (const mz of [-127, -141]) {
    const extM = new THREE.Group()
    extM.position.set(54, 0, mz)
    extM.add(makeBox(11.6, 3.6, 9.6, 0, 1.8, 0, mats.gizaLimestone))
    extM.add(makeBox(10.8, 0.4, 8.8, 0, 3.8, 0, mats.sandstoneDark))
    // False door recess on west face
    extM.add(makeBox(0.25, 2.4, 1.5, -5.85, 1.3, 0, mats.sandstoneDark))
    giza.add(extM)
    ctx.addCollider(54, mz, 5.9, 4.9, { minY: 0, maxY: 4.5 })
  }

  ctx.add(giza)
}
