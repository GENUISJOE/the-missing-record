import * as THREE from 'three'
import type { LandMaterials } from './materials'
import type { LandBuildContext } from './types'

function makeBox(w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
  m.position.set(x, y, z)
  return m
}

type PyramidPortalRect = {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

function buildPyramidShell(
  cx: number,
  cz: number,
  halfBase: number,
  height: number,
  wallMat: THREE.Material,
  capMat?: THREE.Material,
  capRatio = 0,
  northPortals: readonly PyramidPortalRect[] = [],
): THREE.Group {
  const group = new THREE.Group()
  group.position.set(cx, 0, cz)

  // +Z (South), +X (East), -X (West) solid faces
  const positions: number[] = [
    -halfBase, 0, halfBase,   halfBase, 0, halfBase,   0, height, 0,
    halfBase, 0, halfBase,    halfBase, 0, -halfBase,  0, height, 0,
    -halfBase, 0, -halfBase,  -halfBase, 0, halfBase,  0, height, 0,
  ]
  const uvs: number[] = [
    0, 0, 1, 0, 0.5, 1,
    0, 0, 1, 0, 0.5, 1,
    0, 0, 1, 0, 0.5, 1,
  ]

  // -Z (North) face: split cleanly around any requested doorway cutouts so no polygon blocks portals
  const localPortals = northPortals.map(p => ({
    minX: p.minX - cx,
    maxX: p.maxX - cx,
    minY: p.minY,
    maxY: p.maxY,
  }))
  const halfAtY = (y: number) => halfBase * Math.max(0, 1 - y / height)
  const zAtY = (y: number) => -halfAtY(y)
  const uvX = (x: number) => (x + halfBase) / (2 * halfBase)
  const uvY = (y: number) => y / height

  const pushNorthQuad = (
    xL0: number, xR0: number, y0: number,
    xL1: number, xR1: number, y1: number,
  ) => {
    if (xR0 - xL0 <= 1e-4 && xR1 - xL1 <= 1e-4) return
    const z0 = zAtY(y0)
    const z1 = zAtY(y1)
    // Winding matches outward normal on -Z sloped face: (xR0,y0) -> (xL0,y0) -> (xL1,y1) -> (xR1,y1)
    positions.push(
      xR0, y0, z0, xL0, y0, z0, xL1, y1, z1,
      xR0, y0, z0, xL1, y1, z1, xR1, y1, z1,
    )
    uvs.push(
      uvX(xR0), uvY(y0), uvX(xL0), uvY(y0), uvX(xL1), uvY(y1),
      uvX(xR0), uvY(y0), uvX(xL1), uvY(y1), uvX(xR1), uvY(y1),
    )
  }

  if (localPortals.length === 0) {
    positions.push(halfBase, 0, -halfBase, -halfBase, 0, -halfBase, 0, height, 0)
    uvs.push(0, 0, 1, 0, 0.5, 1)
  } else {
    const yStops = Array.from(
      new Set<number>([0, height, ...localPortals.flatMap(p => [p.minY, p.maxY])]),
    ).sort((a, b) => a - b)

    for (let i = 0; i < yStops.length - 1; i += 1) {
      const y0 = yStops[i]
      const y1 = yStops[i + 1]
      if (y1 - y0 <= 1e-4) continue
      const yMid = (y0 + y1) * 0.5
      const activePortals = localPortals
        .filter(p => yMid > p.minY && yMid < p.maxY)
        .sort((a, b) => a.minX - b.minX)

      if (Math.abs(y1 - height) < 1e-4 && activePortals.length === 0) {
        const hb0 = halfAtY(y0)
        const z0 = zAtY(y0)
        positions.push(hb0, y0, z0, -hb0, y0, z0, 0, height, 0)
        uvs.push(uvX(hb0), uvY(y0), uvX(-hb0), uvY(y0), 0.5, 1)
        continue
      }

      let curL0 = -halfAtY(y0)
      let curL1 = -halfAtY(y1)
      for (const p of activePortals) {
        pushNorthQuad(curL0, p.minX, y0, curL1, p.minX, y1)
        curL0 = Math.max(curL0, p.maxX)
        curL1 = Math.max(curL1, p.maxX)
      }
      pushNorthQuad(curL0, halfAtY(y0), y0, curL1, halfAtY(y1), y1)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.computeVertexNormals()
  group.add(new THREE.Mesh(geo, wallMat))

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

/**
 * Adds cohesive lower Aswan rose-granite casing courses on the exterior base of Menkaure's Pyramid
 * with a subtle stepped limestone transition band (exterior-only, matching the upper pyramid slope).
 */
function buildMenkaureGraniteBaseCasing(
  cx: number,
  cz: number,
  halfBase: number,
  pyramidHeight: number,
  casingHeight: number,
  baseMat: THREE.Material,
  transitionMat: THREE.Material,
): THREE.Group {
  const casing = new THREE.Group()
  casing.position.set(cx, 0, cz)

  const addFrustumBand = (
    yBottom: number,
    bandH: number,
    mat: THREE.Material,
    inset: number,
    uvScaleU: number,
    uvScaleV: number,
  ) => {
    const b0 = halfBase * Math.max(0.05, 1 - yBottom / pyramidHeight) + inset
    const b1 = halfBase * Math.max(0.05, 1 - (yBottom + bandH) / pyramidHeight) + inset
    const yTop = yBottom + bandH

    // Four separate planar faces (+Z, +X, -Z, -X) so corner vertices are never shared and UVs never collapse.
    const pos: number[] = []
    const uv: number[] = []
    const pushFace = (
      ax: number,
      az: number,
      bx: number,
      bz: number,
      cx0: number,
      cz0: number,
      dx0: number,
      dz0: number,
    ) => {
      pos.push(
        ax, yBottom, az,
        bx, yBottom, bz,
        cx0, yTop, cz0,
        ax, yBottom, az,
        cx0, yTop, cz0,
        dx0, yTop, dz0,
      )
      uv.push(
        -b0 * uvScaleU, yBottom * uvScaleV,
        b0 * uvScaleU, yBottom * uvScaleV,
        b1 * uvScaleU, yTop * uvScaleV,
        -b0 * uvScaleU, yBottom * uvScaleV,
        b1 * uvScaleU, yTop * uvScaleV,
        -b1 * uvScaleU, yTop * uvScaleV,
      )
    }

    pushFace(-b0, b0, b0, b0, b1, b1, -b1, b1) // +Z
    pushFace(b0, b0, b0, -b0, b1, -b1, b1, b1) // +X
    pushFace(b0, -b0, -b0, -b0, -b1, -b1, b1, -b1) // -Z
    pushFace(-b0, -b0, -b0, b0, -b1, b1, -b1, -b1) // -X

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geo.computeVertexNormals()
    casing.add(new THREE.Mesh(geo, mat))
  }

  const lowerH = casingHeight * 0.72
  const upperH = casingHeight * 0.28
  addFrustumBand(0, lowerH, baseMat, 0.055, 0.025, 0.238)
  addFrustumBand(lowerH, upperH, transitionMat, 0.035, 0.083, 0.139)
  return casing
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

  const floor = makeBox(width + 0.8, 0.4, len + 0.4, xCenter, (yStart + yEnd) * 0.5 - 0.2, (zStart + zEnd) * 0.5, mat)
  floor.rotation.x = -angle
  const ceiling = makeBox(width + 0.8, 0.45, len + 0.4, xCenter, (yStart + yEnd) * 0.5 + height + 0.26, (zStart + zEnd) * 0.5, mat)
  ceiling.rotation.x = -angle
  parent.add(floor, ceiling)

  const segLen = Math.abs(dz) / stepCount
  for (let i = 0; i < stepCount; i += 1) {
    const t0 = i / stepCount
    const t1 = (i + 1) / stepCount
    const tMid = (t0 + t1) * 0.5
    const sz = THREE.MathUtils.lerp(zStart, zEnd, tMid)
    const syMid = THREE.MathUtils.lerp(yStart, yEnd, tMid)
    const syMin = Math.min(THREE.MathUtils.lerp(yStart, yEnd, t0), THREE.MathUtils.lerp(yStart, yEnd, t1)) - 0.2
    const syMax = Math.max(THREE.MathUtils.lerp(yStart, yEnd, t0), THREE.MathUtils.lerp(yStart, yEnd, t1)) + height + 0.2
    const segHyp = Math.hypot(segLen, Math.abs(dy) / stepCount) + 0.14

    const westOpen = gap?.some(g => g.side === 'west' && sz >= g.zMin && sz <= g.zMax) ?? false
    const eastOpen = gap?.some(g => g.side === 'east' && sz >= g.zMin && sz <= g.zMax) ?? false
    if (!westOpen) {
      const wMesh = makeBox(0.55, height + 0.7, segHyp, xCenter - (width * 0.5 + 0.28), syMid + height * 0.5, sz, mat)
      wMesh.rotation.x = -angle
      parent.add(wMesh)
      ctx.addCollider(xCenter - (width * 0.5 + 0.28), sz, 0.28, segLen * 0.5 + 0.05, { minY: syMin, maxY: syMax })
    }
    if (!eastOpen) {
      const eMesh = makeBox(0.55, height + 0.7, segHyp, xCenter + (width * 0.5 + 0.28), syMid + height * 0.5, sz, mat)
      eMesh.rotation.x = -angle
      parent.add(eMesh)
      ctx.addCollider(xCenter + (width * 0.5 + 0.28), sz, 0.28, segLen * 0.5 + 0.05, { minY: syMin, maxY: syMax })
    }
  }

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

function buildHollowCoffer(
  parent: THREE.Group,
  cx: number,
  floorY: number,
  cz: number,
  lenX: number,
  height: number,
  widthZ: number,
  mat: THREE.Material,
  innerMat: THREE.Material,
): void {
  const wallT = 0.16
  const baseH = 0.18
  const sideH = height - baseH
  // Carved stepped plinth base skirt
  parent.add(makeBox(lenX + 0.14, 0.09, widthZ + 0.14, cx, floorY + 0.045, cz, innerMat))
  parent.add(makeBox(lenX, baseH, widthZ, cx, floorY + baseH * 0.5, cz, mat))
  parent.add(makeBox(lenX - wallT * 2, 0.04, widthZ - wallT * 2, cx, floorY + baseH + 0.02, cz, innerMat))
  // Four chamfered coffer walls + beveled upper rim lip
  parent.add(makeBox(lenX, sideH, wallT, cx, floorY + baseH + sideH * 0.5, cz - widthZ * 0.5 + wallT * 0.5, mat))
  parent.add(makeBox(lenX, sideH, wallT, cx, floorY + baseH + sideH * 0.5, cz + widthZ * 0.5 - wallT * 0.5, mat))
  parent.add(makeBox(wallT, sideH, widthZ - wallT * 2, cx - lenX * 0.5 + wallT * 0.5, floorY + baseH + sideH * 0.5, cz, mat))
  parent.add(makeBox(wallT, sideH, widthZ - wallT * 2, cx + lenX * 0.5 - wallT * 0.5, floorY + baseH + sideH * 0.5, cz, mat))
  const rimY = floorY + height + 0.025
  parent.add(makeBox(lenX + 0.06, 0.05, wallT + 0.04, cx, rimY, cz - widthZ * 0.5 + wallT * 0.5, mat))
  parent.add(makeBox(lenX + 0.06, 0.05, wallT + 0.04, cx, rimY, cz + widthZ * 0.5 - wallT * 0.5, mat))
}

function buildCanopicJar(
  x: number,
  floorY: number,
  z: number,
  mat: THREE.Material,
  capMat: THREE.Material,
  headVariant: 'human' | 'baboon' | 'jackal' | 'falcon',
): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, floorY, z)
  const pts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.08, 0),
    new THREE.Vector2(0.115, 0.14),
    new THREE.Vector2(0.105, 0.28),
    new THREE.Vector2(0.072, 0.34),
    new THREE.Vector2(0.088, 0.37),
  ]
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 14), mat)
  g.add(body)
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.084, 0.084, 0.04, 12), capMat)
  neck.position.y = 0.38
  g.add(neck)

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), capMat)
  head.position.y = 0.45
  g.add(head)
  if (headVariant === 'jackal') {
    const snout = makeBox(0.04, 0.036, 0.1, 0, 0.44, 0.07, capMat)
    g.add(snout)
    for (const sx of [-0.035, 0.035]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.08, 5), capMat)
      ear.position.set(sx, 0.54, 0)
      g.add(ear)
    }
  } else if (headVariant === 'falcon') {
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.07, 6), capMat)
    beak.rotation.x = Math.PI * 0.55
    beak.position.set(0, 0.44, 0.08)
    g.add(beak)
  } else if (headVariant === 'baboon') {
    const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.04, 0.06, 8), capMat)
    muzzle.rotation.x = Math.PI * 0.45
    muzzle.position.set(0, 0.44, 0.06)
    g.add(muzzle)
  }
  return g
}

export function buildGizaAndMastabas(ctx: LandBuildContext, mats: LandMaterials): void {
  const giza = new THREE.Group()
  giza.name = 'Giza Pyramid Complex and Mastaba Cemetery'

  // =========================================================================
  // 1. GREAT PYRAMID OF KHUFU (Center: -30, -116 | 52m x 52m, height 34m)
  // =========================================================================
  const khufuShell = buildPyramidShell(
    -30,
    -116,
    26,
    34,
    mats.gizaLimestone,
    undefined,
    0,
    [{ minX: -30.85, maxX: -29.15, minY: 2.35, maxY: 4.85 }],
  )
  giza.add(khufuShell)

  // Exterior perimeter colliders (full height to block third-person camera from clipping pyramid slopes)
  ctx.addCollider(-30, -90.4, 26, 0.8, { minY: 0, maxY: 36 })
  ctx.addCollider(-55.6, -116, 0.8, 26, { minY: 0, maxY: 36 })
  ctx.addCollider(-4.4, -116, 0.8, 26, { minY: 0, maxY: 36 })
  ctx.addCollider(-43.6, -141.6, 12.5, 0.8, { minY: 0, maxY: 36 })
  ctx.addCollider(-16.4, -141.6, 12.5, 0.8, { minY: 0, maxY: 36 })
  // Solid internal masonry core colliders outside playable corridors/chambers (prevents exterior camera slip-in)
  ctx.addCollider(-43.5, -116.0, 11.2, 23.8, { minY: -6, maxY: 36 })
  ctx.addCollider(-11.4, -116.0, 6.2, 23.8, { minY: -6, maxY: 36 })

  for (let s = 0; s < 6; s += 1) {
    const sy = (s + 1) * 0.4
    const sz = -146.2 + s * 1.0
    giza.add(makeBox(2.8, sy, 1.05, -30, sy * 0.5, sz, mats.gizaLimestone))
  }
  ctx.addFloor({ minX: -31.3, maxX: -28.7, minZ: -146.5, maxZ: -140.2, yStart: 0, yEnd: 2.4, axis: 'z', priority: 3 })
  // Recessed entrance landing & megalithic chevron lintel framing the north doorway cutout
  giza.add(makeBox(2.8, 0.4, 2.2, -30, 2.2, -139.6, mats.gizaLimestone))
  giza.add(makeBox(0.6, 2.7, 2.4, -31.15, 3.65, -140.1, mats.gizaLimestone))
  giza.add(makeBox(0.6, 2.7, 2.4, -28.85, 3.65, -140.1, mats.gizaLimestone))
  const chevronL = makeBox(1.85, 0.55, 2.5, -30.55, 5.25, -140.0, mats.gizaLimestone)
  chevronL.rotation.z = 0.52
  const chevronR = makeBox(1.85, 0.55, 2.5, -29.45, 5.25, -140.0, mats.gizaLimestone)
  chevronR.rotation.z = -0.52
  giza.add(chevronL, chevronR)

  addSlopedCorridor(ctx, giza, -30, 1.45, 2.15, -140.2, 2.4, -116, -5.2, mats.gizaLimestone, 12, [{ side: 'east', zMin: -132.4, zMax: -129.6 }])

  giza.add(makeBox(7.4, 0.4, 7.6, -30, -5.4, -112.5, mats.basalt))
  giza.add(makeBox(7.4, 0.4, 7.6, -30, -1.8, -112.5, mats.sandstoneDark))
  addCorridorWall(ctx, giza, -33.8, -5.4, -112.5, 0.6, 3.6, 7.6, mats.sandstoneDark)
  addCorridorWall(ctx, giza, -26.2, -5.4, -112.5, 0.6, 3.6, 7.6, mats.sandstoneDark)
  addCorridorWall(ctx, giza, -30, -5.4, -108.7, 7.6, 3.6, 0.6, mats.sandstoneDark)
  // Seal Subterranean Chamber north wall around the descending corridor entrance (x = -30)
  addCorridorWall(ctx, giza, -32.45, -5.4, -116.2, 3.3, 3.6, 0.6, mats.sandstoneDark)
  addCorridorWall(ctx, giza, -27.55, -5.4, -116.2, 3.3, 3.6, 0.6, mats.sandstoneDark)
  giza.add(makeBox(2.0, 1.6, 0.6, -30, -2.6, -116.2, mats.sandstoneDark))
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

  giza.add(makeBox(6.4, 0.4, 2.2, -27.9, -0.7, -131.0, mats.gizaLimestone))
  giza.add(makeBox(6.4, 0.4, 2.2, -27.9, 1.9, -131.0, mats.gizaLimestone))
  addCorridorWall(ctx, giza, -27.9, -0.7, -132.15, 6.2, 2.8, 0.45, mats.gizaLimestone)
  addCorridorWall(ctx, giza, -27.9, -0.7, -129.85, 6.2, 2.8, 0.45, mats.gizaLimestone)
  addCorridorWall(ctx, giza, -30.95, -0.7, -131.0, 0.45, 2.8, 2.4, mats.gizaLimestone)
  addCorridorWall(ctx, giza, -24.85, -0.7, -131.0, 0.45, 2.8, 2.4, mats.gizaLimestone)
  ctx.addFloor({ minX: -30.7, maxX: -25.0, minZ: -132.0, maxZ: -130.0, yStart: -0.5, priority: 5 })

  ctx.addPlaque({
    id: 'plaque-khufu-entrance',
    title: 'المدخل الشمالي والممر الهابط والصاعد',
    subtitle: 'الممرات الضيقة الأصلية داخل هرم خوفو',
    location: 'الهرم الأكبر (خوفو) · ملتقى الممرين',
    fact: 'يقع المدخل الشمالي لهرم خوفو مرتفعًا عن سطح الأرض، ويقود إلى الممر الهابط الضيق نحو الحجرة السفلية بينما يتفرع منه الممر الصاعد الضيق نحو البهو العظيم وحجرات الدفن العليا.',
    reference: 'الوحدة الثانية — أهرامات الجيزة واعتقاد البعث والخلود.',
    position: new THREE.Vector3(-27.8, 0.6, -131.0),
  })

  addSlopedCorridor(ctx, giza, -25.8, 1.45, 2.15, -131.0, -0.5, -119.0, 4.2, mats.gizaLimestone, 8, [
    { side: 'west', zMin: -132.4, zMax: -129.6 },
    { side: 'east', zMin: -121.4, zMax: -118.6 },
  ])

  // Queen's Chamber (sealed north wall & upper gables so no void shows outside)
  giza.add(makeBox(5.6, 0.4, 7.0, -25.8, 4.0, -115.2, mats.gizaLimestone))
  const qGableL = makeBox(3.4, 0.45, 7.0, -27.2, 8.75, -115.2, mats.gizaLimestone)
  qGableL.rotation.z = 0.44
  const qGableR = makeBox(3.4, 0.45, 7.0, -24.4, 8.75, -115.2, mats.gizaLimestone)
  qGableR.rotation.z = -0.44
  giza.add(qGableL, qGableR)
  addCorridorWall(ctx, giza, -28.7, 4.0, -115.2, 0.5, 4.3, 7.0, mats.gizaLimestone)
  addCorridorWall(ctx, giza, -22.9, 4.0, -115.2, 0.5, 4.3, 7.0, mats.gizaLimestone)
  addCorridorWall(ctx, giza, -25.8, 4.0, -111.7, 5.6, 5.4, 0.5, mats.gizaLimestone)
  addCorridorWall(ctx, giza, -27.6, 4.0, -118.7, 2.2, 5.4, 0.5, mats.gizaLimestone)
  giza.add(makeBox(5.6, 2.8, 0.5, -25.8, 8.1, -118.7, mats.gizaLimestone))
  giza.add(makeBox(5.6, 2.2, 0.5, -25.8, 8.5, -111.7, mats.gizaLimestone))
  giza.add(makeBox(2.2, 2.7, 0.5, -25.8, 7.9, -118.7, mats.gizaLimestone))
  giza.add(makeBox(0.32, 3.0, 1.35, -23.3, 5.7, -115.2, mats.sandstoneDark))
  giza.add(makeBox(0.45, 1.8, 0.95, -23.35, 6.2, -115.2, mats.basalt))
  ctx.addFloor({ minX: -28.3, maxX: -23.3, minZ: -119.2, maxZ: -112.1, yStart: 4.2, priority: 5 })

  const queenLight = new THREE.PointLight('#ffd294', 2.6, 18, 1.4)
  queenLight.position.set(-25.8, 7.2, -115.2)
  giza.add(queenLight)

  ctx.addPlaque({
    id: 'plaque-khufu-queen',
    title: 'حجرة الملكة — هرم خوفو',
    subtitle: 'غرفة جيرية بسقف جملوني مائل',
    location: 'الهرم الأكبر (خوفو) · حجرة الملكة',
    fact: 'تقع حجرة الملكة في مستوى أوسط من الهرم وتتميز بجدران جيرية ملساء غير مزخرفة وسقف جملوني مائل ومشكاة متدرجة. هذا الاسم تسمية متداولة حديثًا ولا يعني أنها خُصصت لدفن ملكة.',
    reference: 'الوحدة الثانية — أهرامات الجيزة والعمارة الجنائزية.',
    position: new THREE.Vector3(-25.8, 5.4, -114.2),
  })

  // Junction East to Grand Gallery (sealed end walls)
  giza.add(makeBox(6.4, 0.4, 2.3, -23.5, 4.0, -120.0, mats.gizaLimestone))
  giza.add(makeBox(6.4, 0.4, 2.3, -23.5, 6.5, -120.0, mats.gizaLimestone))
  addCorridorWall(ctx, giza, -23.5, 4.0, -121.3, 6.4, 2.7, 0.4, mats.gizaLimestone)
  addCorridorWall(ctx, giza, -22.2, 4.0, -118.7, 3.9, 2.7, 0.4, mats.gizaLimestone)
  addCorridorWall(ctx, giza, -26.7, 4.0, -120.0, 0.45, 2.7, 2.4, mats.gizaLimestone)
  ctx.addFloor({ minX: -26.5, maxX: -20.2, minZ: -121.1, maxZ: -118.9, yStart: 4.2, priority: 6 })

  // Grand Gallery (1.85m width, corbelled limestone side walls + sealed south/north end gables)
  addSlopedCorridor(ctx, giza, -21.2, 1.85, 6.2, -120.0, 4.2, -109.0, 8.6, mats.gizaLimestone, 8, [{ side: 'west', zMin: -121.4, zMax: -118.6 }])
  giza.add(makeBox(2.4, 6.6, 0.5, -21.2, 7.6, -120.3, mats.gizaLimestone))
  giza.add(makeBox(2.4, 3.4, 0.5, -21.2, 13.5, -109.2, mats.gizaLimestone))
  const ggAngle = Math.atan2(8.6 - 4.2, -109.0 - (-120.0))
  const ggLen = Math.hypot(11.0, 4.4)
  for (let tier = 0; tier < 4; tier += 1) {
    const offsetH = 2.35 + tier * 0.92
    const insetX = 0.09 + tier * 0.12
    const corbelW = 0.24 + tier * 0.08
    for (const side of [-1, 1]) {
      const course = makeBox(corbelW, 0.78, ggLen, -21.2 + side * (0.925 - insetX), 6.4 + offsetH, -114.5, mats.sandstoneLight)
      course.rotation.x = -ggAngle
      giza.add(course)
    }
  }
  ctx.addPlaque({
    id: 'plaque-khufu-gallery',
    title: 'البهو العظيم — هرم خوفو',
    subtitle: 'جدران حجرية متدرجة نحو الداخل (التدريج الكابولي)',
    location: 'الهرم الأكبر (خوفو) · البهو العظيم',
    fact: 'يُعد البهو العظيم ممرًا صاعدًا شاهق الارتفاع داخل هرم خوفو، وتتميز جدرانه الحجرية بتدرّجها نحو الداخل بأسلوب البناء الكابولي، ويقود إلى الممرات المؤدية إلى حجرة الملك.',
    reference: 'الوحدة الثانية — الهندسة المعمارية في الهرم الأكبر.',
    position: new THREE.Vector3(-21.2, 6.4, -114.5),
  })

  // King's Chamber (Red Granite walls, granite portcullis groove frame at entrance, shaft frames & beveled coffer!)
  giza.add(makeBox(8.0, 0.4, 5.8, -22.4, 8.4, -106.5, mats.redGranite))
  giza.add(makeBox(8.0, 0.5, 5.8, -22.4, 13.2, -106.5, mats.redGranite))
  addCorridorWall(ctx, giza, -26.4, 8.4, -106.5, 0.5, 4.8, 5.8, mats.redGranite)
  addCorridorWall(ctx, giza, -18.4, 8.4, -106.5, 0.5, 4.8, 5.8, mats.redGranite)
  addCorridorWall(ctx, giza, -22.4, 8.4, -103.6, 8.0, 4.8, 0.5, mats.redGranite)
  addCorridorWall(ctx, giza, -24.45, 8.4, -109.4, 4.4, 4.8, 0.5, mats.redGranite)
  addCorridorWall(ctx, giza, -19.35, 8.4, -109.4, 1.9, 4.8, 0.5, mats.redGranite)
  giza.add(makeBox(2.3, 1.9, 0.5, -21.2, 12.25, -109.4, mats.redGranite))
  // Raised Granite Portcullis Grooves framing Antechamber doorway (x=-21.2, z=-109.4)
  giza.add(makeBox(0.24, 2.8, 0.56, -22.15, 10.0, -109.35, mats.basalt))
  giza.add(makeBox(0.24, 2.8, 0.56, -20.25, 10.0, -109.35, mats.basalt))
  giza.add(makeBox(2.2, 0.65, 0.52, -21.2, 11.4, -109.35, mats.redGranite))
  ctx.addFloor({ minX: -26.0, maxX: -18.8, minZ: -109.2, maxZ: -104.0, yStart: 8.6, priority: 6 })
  // Beveled shaft frames
  for (const sz of [-103.9, -109.1]) {
    giza.add(makeBox(0.46, 0.46, 0.14, -23.4, 9.8, sz, mats.sandstoneDark))
    giza.add(makeBox(0.32, 0.32, 0.18, -23.4, 9.8, sz, mats.basalt))
  }
  buildHollowCoffer(giza, -24.4, 8.6, -106.5, 2.25, 1.0, 1.02, mats.redGranite, mats.basalt)
  ctx.addCollider(-24.4, -106.5, 1.15, 0.55, { minY: 8.4, maxY: 11 })

  const kingLight = new THREE.PointLight('#ffd294', 3.4, 20, 1.4)
  kingLight.position.set(-22.4, 12.2, -106.5)
  giza.add(kingLight)

  ctx.addPlaque({
    id: 'plaque-khufu-king',
    title: 'حجرة الملك — هرم خوفو',
    subtitle: 'جرانيت أحمر · تابوت حجري أجوف وفتحات جانبية',
    location: 'الهرم الأكبر (خوفو) · حجرة الملك',
    fact: 'شُيّدت حجرة الملك بالكامل من كتل الجرانيت الأحمر، وتضم تابوتًا حجريًا فارغًا منحوتًا من الجرانيت، مع فتحات مائلة صغيرة في الجدارين الشمالي والجنوبي خالية من الزخارف.',
    reference: 'الوحدة الثانية — أهرامات الجيزة وحفظ جسد الملك للبعث.',
    position: new THREE.Vector3(-23.0, 9.8, -106.5),
  })

  // =========================================================================
  // 2. PYRAMID OF KHAFRE (Center: +24, -142 | 42m x 42m, height 28.5m)
  // =========================================================================
  const khafreShell = buildPyramidShell(
    24,
    -142,
    21,
    28.5,
    mats.gizaLimestone,
    mats.casingLimestone,
    0.28,
    [
      { minX: 20.42, maxX: 21.98, minY: 2.35, maxY: 4.8 },
      { minX: 26.02, maxX: 27.58, minY: 0.0, maxY: 2.45 },
    ],
  )
  giza.add(khafreShell)

  // Exterior perimeter colliders (full height to prevent camera arm from entering pyramid shell)
  ctx.addCollider(24, -121.4, 21, 0.8, { minY: 0, maxY: 32 })
  ctx.addCollider(3.4, -142, 0.8, 21, { minY: 0, maxY: 32 })
  ctx.addCollider(44.6, -142, 0.8, 21, { minY: 0, maxY: 32 })
  ctx.addCollider(11.5, -162.6, 8.7, 0.8, { minY: 0, maxY: 32 })
  ctx.addCollider(24.0, -162.6, 1.6, 0.8, { minY: 0, maxY: 32 })
  ctx.addCollider(36.5, -162.6, 8.7, 0.8, { minY: 0, maxY: 32 })
  // Solid masonry core colliders in unused side quadrants of Khafre
  ctx.addCollider(11.5, -142.0, 7.6, 19.8, { minY: -5, maxY: 32 })
  ctx.addCollider(38.8, -142.0, 5.6, 19.8, { minY: -5, maxY: 32 })

  for (let s = 0; s < 6; s += 1) {
    const sy = (s + 1) * 0.4
    giza.add(makeBox(2.6, sy, 1.0, 21.2, sy * 0.5, -166.5 + s * 1.0, mats.gizaLimestone))
  }
  ctx.addFloor({ minX: 19.9, maxX: 22.5, minZ: -167.0, maxZ: -161.0, yStart: 0, yEnd: 2.4, axis: 'z', priority: 3 })
  // Khafre Upper North Portal stone surround recessed cleanly into north slope
  giza.add(makeBox(2.4, 0.35, 2.0, 21.2, 2.22, -160.3, mats.gizaLimestone))
  giza.add(makeBox(0.55, 2.5, 1.8, 20.1, 3.6, -160.8, mats.gizaLimestone))
  giza.add(makeBox(0.55, 2.5, 1.8, 22.3, 3.6, -160.8, mats.gizaLimestone))
  giza.add(makeBox(2.75, 0.55, 1.9, 21.2, 4.95, -160.6, mats.gizaLimestone))

  addSlopedCorridor(ctx, giza, 21.2, 1.55, 2.2, -161.0, 2.4, -149.0, 0.2, mats.gizaLimestone, 6)
  addSlopedCorridor(ctx, giza, 21.2, 1.55, 2.2, -149.0, 0.2, -144.0, 0.2, mats.gizaLimestone, 3)

  // Khafre Lower North Portal recessed limestone frame + descending passage (starting flush under slope)
  giza.add(makeBox(0.55, 2.45, 2.4, 25.7, 1.22, -161.4, mats.gizaLimestone))
  giza.add(makeBox(0.55, 2.45, 2.4, 27.9, 1.22, -161.4, mats.gizaLimestone))
  giza.add(makeBox(2.75, 0.5, 1.8, 26.8, 2.52, -161.1, mats.gizaLimestone))
  addSlopedCorridor(ctx, giza, 26.8, 1.55, 2.2, -163.0, 0.0, -152.0, -2.6, mats.gizaLimestone, 6, [{ side: 'east', zMin: -154.0, zMax: -149.4 }])
  addSlopedCorridor(ctx, giza, 26.8, 1.55, 2.2, -152.0, -2.6, -144.0, 0.2, mats.gizaLimestone, 5, [{ side: 'east', zMin: -154.0, zMax: -149.4 }])

  giza.add(makeBox(5.2, 0.4, 4.8, 30.2, -2.8, -151.8, mats.gizaLimestone))
  giza.add(makeBox(5.2, 0.4, 4.8, 30.2, 0.2, -151.8, mats.gizaLimestone))
  addCorridorWall(ctx, giza, 32.8, -2.8, -151.8, 0.4, 3.0, 4.8, mats.gizaLimestone)
  addCorridorWall(ctx, giza, 30.2, -2.8, -154.2, 5.2, 3.0, 0.4, mats.gizaLimestone)
  addCorridorWall(ctx, giza, 30.2, -2.8, -149.4, 5.2, 3.0, 0.4, mats.gizaLimestone)
  ctx.addFloor({ minX: 27.4, maxX: 32.5, minZ: -154.0, maxZ: -149.6, yStart: -2.6, priority: 5 })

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

  // Main Burial Chamber of Khafre (north wall completely sealed around the two incoming passages!)
  giza.add(makeBox(9.2, 0.4, 7.4, 24.0, 0.0, -140.5, mats.gizaLimestone))
  giza.add(makeBox(9.2, 0.4, 7.4, 24.0, 4.4, -140.5, mats.gizaLimestone))
  addCorridorWall(ctx, giza, 19.4, 0.0, -140.5, 0.5, 4.4, 7.4, mats.gizaLimestone)
  addCorridorWall(ctx, giza, 28.6, 0.0, -140.5, 0.5, 4.4, 7.4, mats.gizaLimestone)
  addCorridorWall(ctx, giza, 24.0, 0.0, -136.8, 9.2, 4.4, 0.5, mats.gizaLimestone)
  addCorridorWall(ctx, giza, 19.8, 0.0, -144.2, 1.25, 4.4, 0.5, mats.gizaLimestone)
  addCorridorWall(ctx, giza, 24.0, 0.0, -144.2, 4.05, 4.4, 0.5, mats.gizaLimestone)
  addCorridorWall(ctx, giza, 28.2, 0.0, -144.2, 1.25, 4.4, 0.5, mats.gizaLimestone)
  giza.add(makeBox(2.0, 2.0, 0.5, 21.2, 3.4, -144.2, mats.gizaLimestone))
  giza.add(makeBox(2.0, 2.0, 0.5, 26.8, 3.4, -144.2, mats.gizaLimestone))
  ctx.addFloor({ minX: 19.8, maxX: 28.2, minZ: -144.2, maxZ: -137.1, yStart: 0.2, priority: 5 })

  giza.add(makeBox(2.9, 0.06, 1.5, 22.0, 0.21, -139.2, mats.sandstoneDark))
  buildHollowCoffer(giza, 22.0, 0.2, -139.2, 2.35, 0.85, 1.1, mats.blackGranite, mats.basalt)
  ctx.addCollider(22.0, -139.2, 1.25, 0.6, { minY: 0, maxY: 2.5 })

  const khafreBurialLight = new THREE.PointLight('#ffd294', 2.8, 18, 1.4)
  khafreBurialLight.position.set(24.0, 3.4, -140.5)
  giza.add(khafreBurialLight)

  ctx.addPlaque({
    id: 'plaque-khafre-burial',
    title: 'حجرة الدفن وتابوت الجرانيت الأسود — هرم خفرع',
    subtitle: 'تقاطع المدخلين الشماليين · تابوت الجرانيت الأسود',
    location: 'هرم خفرع · حجرة الدفن الرئيسية',
    fact: 'تلتقي هنا طرق الممرين الشماليين العلوي والسفلي داخل حجرة الدفن المنحوتة جزئيًا في الصخر، ويستقر فيها التابوت الأجوف المصنوع من الجرانيت الأسود لحماية جسد الملك خفرع.',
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
  // 3. PYRAMID OF MENKAURE (Center: -18, -172 | Exterior-only + harmonized lower Aswan granite courses)
  // =========================================================================
  const menkaure = buildPyramidShell(-18, -172, 12, 16, mats.gizaLimestone)
  giza.add(menkaure)
  giza.add(buildMenkaureGraniteBaseCasing(-18, -172, 12, 16, 3.8, mats.menkaureBase, mats.sandstone))
  ctx.addCollider(-18, -172, 12.1, 12.1)

  ctx.addPlaque({
    id: 'plaque-menkaure',
    title: 'هرم الملك منكاورع',
    subtitle: 'أصغر أهرامات الجيزة الثلاثة · كسوة جرانيتية سفلية',
    location: 'هضبة الجيزة · هرم منكاورع',
    fact: 'هرم منكاورع هو أصغر أهرامات الجيزة الثلاثة الكبرى التي شُيّدت في عصر الدولة القديمة، وتميّزت مداميكه السفلية بكسوة من الجرانيت الأحمر القادم من أسوان.',
    reference: 'الوحدة الثانية — عصر الدولة القديمة (بناة الأهرامات).',
    position: new THREE.Vector3(-18, 1.2, -158.5),
  })

  // =========================================================================
  // 4. MASTABA CEMETERY (x = +54, z = -104, -120, -136)
  // =========================================================================
  giza.add(makeBox(18, 0.02, 52, 54, -0.012, -120, mats.sandPath))

  const m1 = new THREE.Group()
  m1.name = 'Mastaba 1 Complex'
  m1.add(makeBox(12.2, 0.35, 12.2, 54, 4.15, -104, mats.gizaLimestone))
  addCorridorWall(ctx, m1, 54, 0, -110.0, 12.2, 4.0, 0.8, mats.gizaLimestone)
  addCorridorWall(ctx, m1, 54, 0, -98.0, 12.2, 4.0, 0.8, mats.gizaLimestone)
  addCorridorWall(ctx, m1, 60.0, 0, -104.0, 0.8, 4.0, 12.2, mats.gizaLimestone)
  addCorridorWall(ctx, m1, 48.0, 0, -108.0, 0.8, 4.0, 4.2, mats.gizaLimestone)
  addCorridorWall(ctx, m1, 48.0, 0, -100.0, 0.8, 4.0, 4.2, mats.gizaLimestone)
  m1.add(makeBox(0.9, 1.1, 3.2, 48.0, 3.45, -104.0, mats.sandstoneDark))

  // Offering Chapel Interior: Recessed Multi-Tiered False Door + Cylindrical Drum + Hetep Offering Table
  m1.add(makeBox(11.4, 0.04, 11.4, 54, -0.02, -104, mats.sandstoneLight))
  m1.add(makeBox(0.32, 3.1, 2.2, 55.25, 1.55, -104.0, mats.sandstoneDark))
  m1.add(makeBox(0.24, 0.28, 2.35, 55.15, 3.16, -104.0, mats.sandstoneLight)) // Cavetto top cornice
  m1.add(makeBox(0.2, 2.45, 1.5, 55.14, 1.32, -104.0, mats.sandstone))
  m1.add(makeBox(0.16, 1.85, 0.82, 55.07, 1.0, -104.0, mats.basalt))
  // Iconic horizontal cylindrical roll drum above niche + upper offering-table stela panel
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.72, 12), mats.sandstoneLight)
  drum.rotation.x = Math.PI / 2
  drum.position.set(54.99, 1.82, -104.0)
  const stelaPanel = makeBox(0.08, 0.45, 0.78, 55.02, 2.28, -104.0, mats.gold)
  m1.add(drum, stelaPanel)
  // Hetep offering altar with libation jar & bread loaves
  m1.add(makeBox(0.85, 0.52, 1.15, 54.45, 0.26, -104.0, mats.gizaLimestone))
  m1.add(makeBox(0.45, 0.08, 0.65, 54.45, 0.56, -104.0, mats.casingLimestone))
  for (const lOff of [-0.14, 0, 0.14]) {
    const loaf = makeBox(0.16, 0.14, 0.08, 54.45, 0.67, -104.0 + lOff, mats.sandstoneLight)
    m1.add(loaf)
  }
  ctx.addCollider(54.8, -104.0, 0.6, 0.9, { minY: 0, maxY: 2.5 })
  addCorridorWall(ctx, m1, 52.2, 0, -106.6, 7.6, 3.9, 0.5, mats.sandstone)

  ctx.addPlaque({
    id: 'plaque-mastaba-chapel',
    title: 'مقصورة القرابين والباب الوهمي — المصطبة',
    subtitle: 'تطور المقبرة المصرية القديمة (المصطبة)',
    location: 'جبانة المصاطب · المصطبة المستكشفة',
    fact: 'كانت المصاطب من أنواع المقابر المستخدمة قبل عصر الأهرامات وخلاله، واستمر استخدامها بعد ذلك أيضًا. وكان البناء العلوي غالبًا مستطيلًا ويضم مقصورة للقرابين وبابًا وهميًا، بينما تقع حجرة الدفن أسفل الأرض.',
    reference: 'Harvard University, Digital Giza — “What is a mastaba tomb?”; The Metropolitan Museum of Art — “Mastaba Tomb of Perneb”.',
    position: new THREE.Vector3(53.4, 1.2, -104.0),
  })

  // Accessible Sloped Burial Shaft
  addSlopedCorridor(ctx, m1, 57.6, 2.2, 2.6, -106.6, 0.0, -116.0, -3.8, mats.sandstoneDark, 6)

  // Underground Burial Chamber #1 + Two-Way Concealed West Wall (x = 50.8) + Hidden Chamber #2
  m1.add(makeBox(15.2, 0.4, 6.4, 51.6, -4.0, -119.0, mats.sandstoneDark))
  m1.add(makeBox(15.2, 0.4, 6.4, 51.6, -0.6, -119.0, mats.sandstoneDark))
  ctx.addFloor({ minX: 44.2, maxX: 58.8, minZ: -121.8, maxZ: -116.0, yStart: -3.8, priority: 5 })

  addCorridorWall(ctx, m1, 59.2, -4.0, -119.0, 0.5, 3.4, 6.4, mats.sandstoneDark)
  addCorridorWall(ctx, m1, 51.6, -4.0, -122.2, 15.2, 3.4, 0.5, mats.sandstoneDark)
  addCorridorWall(ctx, m1, 53.6, -4.0, -115.8, 5.4, 3.4, 0.5, mats.sandstoneDark)
  addCorridorWall(ctx, m1, 47.4, -4.0, -115.8, 7.0, 3.4, 0.5, mats.sandstoneDark)

  addCorridorWall(ctx, m1, 50.8, -4.0, -121.2, 0.5, 3.4, 2.0, mats.sandstoneDark)
  addCorridorWall(ctx, m1, 50.8, -4.0, -116.8, 0.5, 3.4, 2.0, mats.sandstoneDark)
  m1.add(makeBox(0.5, 1.15, 2.4, 50.8, -1.18, -119.0, mats.sandstoneDark))
  const hiddenWallVeil = makeBox(0.18, 2.25, 2.4, 50.8, -2.88, -119.0, mats.sandstoneDark)
  hiddenWallVeil.name = 'Mastaba 1 Concealed Two-Way Wall Veil'
  m1.add(hiddenWallVeil)
  m1.add(makeBox(0.24, 0.06, 2.2, 50.8, -3.77, -119.0, mats.sandstoneLight))

  addCorridorWall(ctx, m1, 43.9, -4.0, -119.0, 0.6, 3.4, 6.4, mats.sandstoneDark)

  // Chamber #1 Beveled Sarcophagus & Wooden Canopic Chest + 4 Deity-Headed Canopic Jars
  buildHollowCoffer(m1, 55.2, -3.8, -120.4, 2.1, 0.85, 1.0, mats.gizaLimestone, mats.sandstoneDark)
  ctx.addCollider(55.2, -120.4, 1.1, 0.55, { minY: -4.0, maxY: -1.5 })
  m1.add(makeBox(2.08, 0.46, 0.72, 52.8, -3.57, -121.2, mats.wood))
  m1.add(makeBox(2.14, 0.06, 0.78, 52.8, -3.33, -121.2, mats.gold))
  const canopicHeads: Array<'human' | 'baboon' | 'jackal' | 'falcon'> = ['human', 'baboon', 'jackal', 'falcon']
  canopicHeads.forEach((hv, c) => {
    m1.add(buildCanopicJar(52.15 + c * 0.43, -3.3, -121.2, mats.casingLimestone, mats.gold, hv))
  })

  // Hidden Chamber #2 Second Alabaster Sarcophagus
  buildHollowCoffer(m1, 46.2, -3.8, -119.0, 2.1, 0.85, 1.05, mats.casingLimestone, mats.basalt)
  ctx.addCollider(46.2, -119.0, 1.1, 0.55, { minY: -4.0, maxY: -1.5 })

  const mastabaLight = new THREE.PointLight('#ffca88', 1.4, 14, 1.5)
  mastabaLight.position.set(55.0, -1.5, -119.0)
  const mastabaSecretLight = new THREE.PointLight('#ffcf91', 1.45, 12, 1.5)
  mastabaSecretLight.position.set(47.4, -1.5, -119.0)
  m1.add(mastabaLight, mastabaSecretLight)

  ctx.addPlaque({
    id: 'plaque-mastaba-burial',
    title: 'حجرة الدفن أسفل المصطبة',
    subtitle: 'تكييف ميسّر لبئر الدفن الرأسي',
    location: 'جبانة المصاطب · حجرة الدفن السفلية',
    fact: 'تحتفظ حجرة الدفن السفلية بتابوت حجري وأوانٍ كانوبية لحفظ الأحشاء داخل صندوق خشبي، كما تُظهر فجوة الجدار الغربي المموّهة كيف كان البناؤون يُخفون غرف الدفن الثانوية خلف جدران حجرية متصلة.',
    reference: 'الوحدة الثانية — المعتقدات الجنائزية وتطور المقابر (المصطبة).',
    position: new THREE.Vector3(54.2, -2.5, -118.4),
  })

  ctx.addPlaque({
    id: 'plaque-mastaba-secret',
    title: 'الحجرة المخفية خلف الجدار الحجري',
    subtitle: 'دفن ثانوي وحماية المقتنيات الجنائزية',
    location: 'جبانة المصاطب · الحجرة السرية',
    fact: 'لجأ المصريون القدماء إلى إخفاء بعض غرف الدفن أو الممرات الجانبية داخل المصاطب لحماية التابوت والقرابين من اللصوص. ويمكنك العودة عبر الجدار ذاته نحو حجرة الدفن الأولى.',
    reference: 'الوحدة الثانية — عمارة المقابر وحماية الجسد للبعث والخلود.',
    position: new THREE.Vector3(48.4, -2.5, -119.0),
  })

  giza.add(m1)

  for (const mz of [-127, -141]) {
    const extM = new THREE.Group()
    extM.position.set(54, 0, mz)
    extM.add(makeBox(11.6, 3.6, 9.6, 0, 1.8, 0, mats.gizaLimestone))
    extM.add(makeBox(10.8, 0.4, 8.8, 0, 3.8, 0, mats.sandstoneDark))
    extM.add(makeBox(0.25, 2.4, 1.5, -5.85, 1.3, 0, mats.sandstoneDark))
    giza.add(extM)
    ctx.addCollider(54, mz, 5.9, 4.9, { minY: 0, maxY: 4.5 })
  }

  ctx.add(giza)
}
