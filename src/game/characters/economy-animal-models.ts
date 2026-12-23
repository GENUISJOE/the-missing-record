import * as THREE from 'three'
import type {
  BirdAnimRig,
  CattleAnimRig,
  DonkeyAnimRig,
  EconomyVisualResources,
  GoatAnimRig,
} from '../worlds/economy-visuals'

// ---------------------------------------------------------------------------
// Shared procedural textures, materials, and geometry cache per resource pool
// ---------------------------------------------------------------------------

type LoftRing = {
  pos: number
  cx?: number
  cy?: number
  cz?: number
  rx: number
  ry?: number
  rz?: number
  /** Optional asymmetry multipliers for dorsal (top) and ventral (bottom) lobes */
  topMul?: number
  botMul?: number
  /** Pinch factor for subtle shoulder/spine ridge sharpness (0 = smooth ellipse, >0 = slight crest) */
  ridge?: number
}

type AnimalPalette = {
  coatBump: THREE.Texture
  coatRough: THREE.Texture
  darkManeMat: THREE.MeshStandardMaterial
  muzzleMat: THREE.MeshStandardMaterial
  noseWetMat: THREE.MeshStandardMaterial
  innerEarMat: THREE.MeshStandardMaterial
  hoofMat: THREE.MeshStandardMaterial
  goatHornMat: THREE.MeshStandardMaterial
  cattleHornMat: THREE.MeshStandardMaterial
  goatCoatMat: THREE.MeshStandardMaterial
  plumageMat: THREE.MeshStandardMaterial
  plumageShadowMat: THREE.MeshStandardMaterial
  egretBeakMat: THREE.MeshStandardMaterial
  egretLegMat: THREE.MeshStandardMaterial
  eyeDarkMat: THREE.MeshStandardMaterial
  eyeGlintMat: THREE.MeshStandardMaterial
  fishEyeRingMat: THREE.MeshStandardMaterial
  fishFinMat: THREE.MeshStandardMaterial
  fishMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial]
  fishLinerMat: THREE.MeshStandardMaterial
  blanketMat: THREE.MeshStandardMaterial
  blanketTrimMat: THREE.MeshStandardMaterial
  sphereGeo: THREE.SphereGeometry
  coatMatCache: WeakMap<THREE.Material, THREE.MeshStandardMaterial>
  featherGeo: THREE.BufferGeometry
  covertGeo: THREE.BufferGeometry
  tailFeatherGeo: THREE.BufferGeometry
  fishBodyGeo: THREE.BufferGeometry
  fishTailGeo: THREE.BufferGeometry
  fishDorsalGeo: THREE.BufferGeometry
  fishPectoralGeo: THREE.BufferGeometry
  fishLowerFinGeo: THREE.BufferGeometry
  fishAnalFinGeo: THREE.BufferGeometry
  fishGillGeo: THREE.BufferGeometry
}

const paletteCache = new WeakMap<EconomyVisualResources, AnimalPalette>()

function hasCanvas2D(ctx: CanvasRenderingContext2D | null): ctx is CanvasRenderingContext2D {
  return Boolean(
    ctx &&
    typeof ctx.fillRect === 'function' &&
    typeof ctx.beginPath === 'function' &&
    typeof ctx.moveTo === 'function' &&
    typeof ctx.lineTo === 'function' &&
    typeof ctx.stroke === 'function' &&
    typeof ctx.fill === 'function',
  )
}

function makeTexture(
  res: EconomyVisualResources,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  opts?: { srgb?: boolean; repeatX?: number; repeatY?: number; fallback?: [number, number, number, number] },
): THREE.Texture {
  const srgb = opts?.srgb ?? true
  const rx = opts?.repeatX ?? 1
  const ry = opts?.repeatY ?? 1
  let tex: THREE.Texture
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    const fb = opts?.fallback ?? [180, 170, 155, 255]
    tex = new THREE.DataTexture(new Uint8Array(fb), 1, 1)
  } else {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (hasCanvas2D(ctx)) {
      draw(ctx, width, height)
    }
    tex = new THREE.CanvasTexture(canvas)
  }
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(rx, ry)
  tex.anisotropy = 4
  tex.needsUpdate = true
  res.textures.push(tex)
  return tex
}

function stdMat(
  res: EconomyVisualResources,
  params: THREE.MeshStandardMaterialParameters,
): THREE.MeshStandardMaterial {
  const clean: THREE.MeshStandardMaterialParameters = {}
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) (clean as Record<string, unknown>)[k] = v
  }
  const mat = new THREE.MeshStandardMaterial(clean)
  res.materials.push(mat)
  return mat
}

function pseudoNoise(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123
  return x - Math.floor(x)
}

function deriveCoatMat(
  res: EconomyVisualResources,
  palette: AnimalPalette,
  source: THREE.Material,
  bumpScale: number,
  roughness: number,
): THREE.MeshStandardMaterial {
  const cached = palette.coatMatCache.get(source)
  if (cached) return cached
  const srcStd = source as THREE.MeshStandardMaterial
  const baseColor = srcStd.color ? srcStd.color.clone() : new THREE.Color('#a4998b')
  const mat = stdMat(res, {
    color: baseColor,
    map: srcStd.map ?? undefined,
    bumpMap: palette.coatBump,
    bumpScale,
    roughnessMap: palette.coatRough,
    roughness,
    metalness: 0.0,
  })
  palette.coatMatCache.set(source, mat)
  return mat
}

// ---------------------------------------------------------------------------
// Geometry sculpting helpers (verified outward-facing winding)
// ---------------------------------------------------------------------------

function weldSeamNormals(geo: THREE.BufferGeometry, ringCount: number, radialSegs: number): void {
  const normal = geo.attributes.normal
  if (!normal) return
  const stride = radialSegs + 1
  for (let i = 0; i < ringCount; i += 1) {
    const a = i * stride
    const b = a + radialSegs
    const nx = normal.getX(a) + normal.getX(b)
    const ny = normal.getY(a) + normal.getY(b)
    const nz = normal.getZ(a) + normal.getZ(b)
    const len = Math.hypot(nx, ny, nz) || 1
    normal.setXYZ(a, nx / len, ny / len, nz / len)
    normal.setXYZ(b, nx / len, ny / len, nz / len)
  }
  normal.needsUpdate = true
}

function buildLoftedAlongZ(
  res: EconomyVisualResources,
  rings: readonly LoftRing[],
  radialSegs: number,
  capStart = true,
  capEnd = true,
): THREE.BufferGeometry {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const ringStride = radialSegs + 1
  const minZ = rings[0].pos
  const spanZ = Math.max(1e-5, rings[rings.length - 1].pos - minZ)

  for (let i = 0; i < rings.length; i += 1) {
    const r = rings[i]
    const cx = r.cx ?? 0
    const cy = r.cy ?? 0
    const ryBase = r.ry ?? r.rx
    const topMul = r.topMul ?? 1
    const botMul = r.botMul ?? 1
    const ridge = r.ridge ?? 0
    const v = (r.pos - minZ) / spanZ
    for (let j = 0; j <= radialSegs; j += 1) {
      const u = j / radialSegs
      // Put UV seam underneath the belly (-PI/2) instead of straight down the side flank!
      const theta = u * Math.PI * 2 - Math.PI * 0.5
      const ct = Math.cos(theta)
      const st = Math.sin(theta)
      const wTop = 0.5 + 0.5 * st
      const lobe = botMul + (topMul - botMul) * wTop
      const ridgeBoost = st > 0 ? Math.pow(st, 3) * ridge : 0
      const x = cx + ct * r.rx * (1 - ridgeBoost * 0.22)
      const y = cy + st * ryBase * lobe + ridgeBoost * ryBase
      positions.push(x, y, r.pos)
      uvs.push(u, v)
    }
  }

  for (let i = 0; i < rings.length - 1; i += 1) {
    for (let j = 0; j < radialSegs; j += 1) {
      const a = i * ringStride + j
      const b = a + 1
      const d = (i + 1) * ringStride + j
      const c = d + 1
      indices.push(a, b, d, b, c, d)
    }
  }

  if (capStart) {
    const first = rings[0]
    const centerIdx = positions.length / 3
    positions.push(first.cx ?? 0, first.cy ?? 0, first.pos)
    uvs.push(0.5, 0)
    for (let j = 0; j < radialSegs; j += 1) {
      indices.push(centerIdx, j + 1, j)
    }
  }

  if (capEnd) {
    const last = rings[rings.length - 1]
    const baseOffset = (rings.length - 1) * ringStride
    const centerIdx = positions.length / 3
    positions.push(last.cx ?? 0, last.cy ?? 0, last.pos)
    uvs.push(0.5, 1)
    for (let j = 0; j < radialSegs; j += 1) {
      indices.push(centerIdx, baseOffset + j, baseOffset + j + 1)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  weldSeamNormals(geo, rings.length, radialSegs)
  res.geometries.push(geo)
  return geo
}

function buildLoftedAlongY(
  res: EconomyVisualResources,
  rings: readonly LoftRing[],
  radialSegs: number,
  capBottom = true,
  capTop = true,
): THREE.BufferGeometry {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const ringStride = radialSegs + 1
  const minY = rings[0].pos
  const spanY = Math.max(1e-5, rings[rings.length - 1].pos - minY)

  for (let i = 0; i < rings.length; i += 1) {
    const r = rings[i]
    const cx = r.cx ?? 0
    const cz = r.cz ?? 0
    const rzBase = r.rz ?? r.rx
    const v = (r.pos - minY) / spanY
    for (let j = 0; j <= radialSegs; j += 1) {
      const u = j / radialSegs
      const theta = u * Math.PI * 2
      const x = cx + Math.cos(theta) * r.rx
      const z = cz + Math.sin(theta) * rzBase
      positions.push(x, r.pos, z)
      uvs.push(u, v)
    }
  }

  for (let i = 0; i < rings.length - 1; i += 1) {
    for (let j = 0; j < radialSegs; j += 1) {
      const a = i * ringStride + j
      const b = a + 1
      const d = (i + 1) * ringStride + j
      const c = d + 1
      indices.push(a, d, b, b, d, c)
    }
  }

  if (capBottom) {
    const first = rings[0]
    const centerIdx = positions.length / 3
    positions.push(first.cx ?? 0, first.pos, first.cz ?? 0)
    uvs.push(0.5, 0)
    for (let j = 0; j < radialSegs; j += 1) {
      indices.push(centerIdx, j, j + 1)
    }
  }

  if (capTop) {
    const last = rings[rings.length - 1]
    const baseOffset = (rings.length - 1) * ringStride
    const centerIdx = positions.length / 3
    positions.push(last.cx ?? 0, last.pos, last.cz ?? 0)
    uvs.push(0.5, 1)
    for (let j = 0; j < radialSegs; j += 1) {
      indices.push(centerIdx, baseOffset + j + 1, baseOffset + j)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  weldSeamNormals(geo, rings.length, radialSegs)
  res.geometries.push(geo)
  return geo
}

function buildTaperedTube(
  res: EconomyVisualResources,
  points: readonly THREE.Vector3[],
  tubularSegs: number,
  radialSegs: number,
  radiusFn: (t: number, theta: number) => number,
  capStart = true,
  capEnd = true,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([...points])
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const ringStride = radialSegs + 1

  const frames = curve.computeFrenetFrames(tubularSegs, false)
  for (let i = 0; i <= tubularSegs; i += 1) {
    const t = i / tubularSegs
    const p = curve.getPointAt(t)
    const n = frames.normals[i]
    const b = frames.binormals[i]
    for (let j = 0; j <= radialSegs; j += 1) {
      const u = j / radialSegs
      const theta = u * Math.PI * 2
      const r = Math.max(0.0005, radiusFn(t, theta))
      const ct = Math.cos(theta)
      const st = Math.sin(theta)
      positions.push(
        p.x + r * (ct * n.x + st * b.x),
        p.y + r * (ct * n.y + st * b.y),
        p.z + r * (ct * n.z + st * b.z),
      )
      uvs.push(u, t)
    }
  }

  for (let i = 0; i < tubularSegs; i += 1) {
    for (let j = 0; j < radialSegs; j += 1) {
      const a = i * ringStride + j
      const b = a + 1
      const d = (i + 1) * ringStride + j
      const c = d + 1
      indices.push(a, b, d, b, c, d)
    }
  }

  if (capStart) {
    const p0 = curve.getPointAt(0)
    const cIdx = positions.length / 3
    positions.push(p0.x, p0.y, p0.z)
    uvs.push(0.5, 0)
    for (let j = 0; j < radialSegs; j += 1) {
      indices.push(cIdx, j + 1, j)
    }
  }
  if (capEnd) {
    const p1 = curve.getPointAt(1)
    const base = tubularSegs * ringStride
    const cIdx = positions.length / 3
    positions.push(p1.x, p1.y, p1.z)
    uvs.push(0.5, 1)
    for (let j = 0; j < radialSegs; j += 1) {
      indices.push(cIdx, base + j, base + j + 1)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  weldSeamNormals(geo, tubularSegs + 1, radialSegs)
  res.geometries.push(geo)
  return geo
}

function buildFeatherBlade(
  res: EconomyVisualResources,
  length: number,
  width: number,
  camber: number,
  tipTaper: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  shape.moveTo(0, 0)
  shape.quadraticCurveTo(length * 0.28, width * 0.56, length * 0.72, width * 0.42 * tipTaper)
  shape.quadraticCurveTo(length * 0.94, width * 0.18 * tipTaper, length, 0)
  shape.quadraticCurveTo(length * 0.92, -width * 0.22 * tipTaper, length * 0.68, -width * 0.46)
  shape.quadraticCurveTo(length * 0.26, -width * 0.52, 0, 0)
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.0045,
    bevelEnabled: false,
    curveSegments: 6,
  })
  geo.rotateX(Math.PI / 2)
  // Subtle natural downward camber toward the trailing edge & feather tip
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const t = Math.max(0, Math.min(1, x / Math.max(1e-4, length)))
    const curveDrop = -camber * t * t - Math.abs(z) * 0.06
    pos.setY(i, y + curveDrop)
  }
  geo.computeVertexNormals()
  res.geometries.push(geo)
  return geo
}

function buildCuppedEarGeo(
  res: EconomyVisualResources,
  width: number,
  length: number,
  thickness: number,
  droopCurve: number,
  pointiness = 0.55,
): THREE.BufferGeometry {
  const uSegs = 6
  const vSegs = 8
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const stride = uSegs + 1

  const addSurface = (side: 1 | -1) => {
    const offset = positions.length / 3
    for (let iv = 0; iv <= vSegs; iv += 1) {
      const v = iv / vSegs
      const wScale = Math.sin(Math.pow(v, 0.72) * Math.PI * (1 - pointiness * 0.04)) * 0.92 + (1 - v) * 0.24
      const y = v * length
      const cupDepth = Math.sin(v * Math.PI) * width * 0.28
      const bendZ = droopCurve * v * v
      for (let iu = 0; iu <= uSegs; iu += 1) {
        const u = iu / uSegs
        const sx = (u - 0.5) * 2
        const x = sx * width * 0.5 * wScale
        const cup = (1 - sx * sx) * cupDepth
        const edgeFade = Math.max(0.15, Math.sqrt(Math.max(0, 1 - sx * sx)))
        const z = -cup + bendZ + (side === 1 ? thickness * 0.5 * edgeFade : -thickness * 0.5 * edgeFade)
        positions.push(x, y, z)
        uvs.push(u, v)
      }
    }
    for (let iv = 0; iv < vSegs; iv += 1) {
      for (let iu = 0; iu < uSegs; iu += 1) {
        const a = offset + iv * stride + iu
        const b = a + 1
        const d = offset + (iv + 1) * stride + iu
        const c = d + 1
        if (side === 1) {
          indices.push(a, b, d, b, c, d)
        } else {
          indices.push(a, d, b, b, d, c)
        }
      }
    }
  }

  addSurface(1)
  addSurface(-1)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  res.geometries.push(geo)
  return geo
}

function buildFishBodyGeo(res: EconomyVisualResources): THREE.BufferGeometry {
  // Normalized unit Nile tilapia body lying on its side in the X-Z plane:
  //   X: [-0.5, +0.5] tail peduncle -> rounded snout
  //   Y: [-0.5, +0.5] laterally compressed body thickness (flat flank upward)
  //   Z: [-0.5, +0.5] arched dorsal spine (-Z) -> rounded belly (+Z)
  const stations: ReadonlyArray<{ x: number; halfH: number; halfT: number; zShift: number }> = [
    { x: -0.50, halfH: 0.125, halfT: 0.14, zShift: 0.00 },
    { x: -0.40, halfH: 0.185, halfT: 0.22, zShift: -0.01 },
    { x: -0.26, halfH: 0.34, halfT: 0.36, zShift: -0.02 },
    { x: -0.10, halfH: 0.45, halfT: 0.46, zShift: -0.015 },
    { x: 0.08, halfH: 0.49, halfT: 0.50, zShift: -0.005 },
    { x: 0.24, halfH: 0.44, halfT: 0.47, zShift: 0.01 },
    { x: 0.38, halfH: 0.31, halfT: 0.36, zShift: 0.025 },
    { x: 0.47, halfH: 0.16, halfT: 0.20, zShift: 0.03 },
    { x: 0.50, halfH: 0.06, halfT: 0.09, zShift: 0.032 },
  ]
  const radialSegs = 14
  const stride = radialSegs + 1
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  for (let i = 0; i < stations.length; i += 1) {
    const s = stations[i]
    const u = s.x + 0.5
    for (let j = 0; j <= radialSegs; j += 1) {
      const v = j / radialSegs
      const theta = v * Math.PI * 2
      const st = Math.sin(theta)
      const ct = Math.cos(theta)
      // Slightly sharper dorsal ridge (-Z) and fuller rounded belly (+Z)
      const dorsalSharp = st < 0 ? Math.pow(Math.abs(st), 1.35) * 0.12 : 0
      const y = ct * s.halfT * (1 - dorsalSharp)
      const z = s.zShift + st * s.halfH
      positions.push(s.x, y, z)
      uvs.push(u, 0.5 - st * 0.48)
    }
  }

  for (let i = 0; i < stations.length - 1; i += 1) {
    for (let j = 0; j < radialSegs; j += 1) {
      const a = i * stride + j
      const b = a + 1
      const d = (i + 1) * stride + j
      const c = d + 1
      indices.push(a, b, d, b, c, d)
    }
  }

  const startIdx = positions.length / 3
  positions.push(stations[0].x, 0, stations[0].zShift)
  uvs.push(0, 0.5)
  for (let j = 0; j < radialSegs; j += 1) indices.push(startIdx, j + 1, j)

  const endIdx = positions.length / 3
  const lastOff = (stations.length - 1) * stride
  positions.push(stations[stations.length - 1].x, 0, stations[stations.length - 1].zShift)
  uvs.push(1, 0.5)
  for (let j = 0; j < radialSegs; j += 1) indices.push(endIdx, lastOff + j, lastOff + j + 1)

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  weldSeamNormals(geo, stations.length, radialSegs)
  res.geometries.push(geo)
  return geo
}

function buildExtrudedFinGeo(
  res: EconomyVisualResources,
  drawShape: (shape: THREE.Shape) => void,
  depth = 0.012,
): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  drawShape(shape)
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 6,
  })
  geo.translate(0, 0, -depth * 0.5)
  // Rotate so the 2D shape lies flat on X-Z plane (thin along Y when resting sideways)
  geo.rotateX(Math.PI / 2)
  geo.computeVertexNormals()
  res.geometries.push(geo)
  return geo
}

// ---------------------------------------------------------------------------
// Palette builder (cached per EconomyVisualResources)
// ---------------------------------------------------------------------------

function getAnimalPalette(res: EconomyVisualResources): AnimalPalette {
  const existing = paletteCache.get(res)
  if (existing) return existing

  const coatBump = makeTexture(
    res,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#808080'
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 4200; i += 1) {
        const x = pseudoNoise(i * 1.13) * w
        const y = pseudoNoise(i * 2.71 + 7) * h
        const len = 4 + pseudoNoise(i * 3.91) * 9
        const angle = -0.18 + (pseudoNoise(i * 5.17) - 0.5) * 0.36
        const v = Math.floor(104 + pseudoNoise(i * 7.3) * 52)
        ctx.strokeStyle = `rgb(${v},${v},${v})`
        ctx.lineWidth = 0.9
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len)
        ctx.stroke()
      }
    },
    { srgb: false, repeatX: 2, repeatY: 2, fallback: [128, 128, 128, 255] },
  )

  const coatRough = makeTexture(
    res,
    128,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#d4d4d4'
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 1600; i += 1) {
        const x = pseudoNoise(i * 1.7 + 13) * w
        const y = pseudoNoise(i * 2.9 + 5) * h
        const v = Math.floor(194 + pseudoNoise(i * 4.3) * 44)
        ctx.fillStyle = `rgb(${v},${v},${v})`
        ctx.fillRect(x, y, 2, 1)
      }
    },
    { srgb: false, repeatX: 2, repeatY: 2, fallback: [212, 212, 212, 255] },
  )

  const hornRidges = makeTexture(
    res,
    128,
    256,
    (ctx, w, h) => {
      if (typeof ctx.createLinearGradient === 'function') {
        const grad = ctx.createLinearGradient(0, 0, 0, h)
        grad.addColorStop(0, '#c8b493')
        grad.addColorStop(0.55, '#8d7558')
        grad.addColorStop(0.82, '#4a3d31')
        grad.addColorStop(1, '#26201a')
        ctx.fillStyle = grad
      } else {
        ctx.fillStyle = '#8b7355'
      }
      ctx.fillRect(0, 0, w, h)
      for (let y = 4; y < h; y += 7) {
        ctx.fillStyle = y % 14 === 0 ? 'rgba(20,16,12,0.28)' : 'rgba(235,220,190,0.16)'
        ctx.fillRect(0, y, w, 2)
      }
    },
    { srgb: true, fallback: [130, 108, 82, 255] },
  )

  const hornBump = makeTexture(
    res,
    64,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#808080'
      ctx.fillRect(0, 0, w, h)
      for (let y = 0; y < h; y += 6) {
        ctx.fillStyle = y % 12 === 0 ? '#a8a8a8' : '#585858'
        ctx.fillRect(0, y, w, 3)
      }
    },
    { srgb: false, fallback: [128, 128, 128, 255] },
  )

  const goatCoatTex = makeTexture(
    res,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#dfd0b8'
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 3200; i += 1) {
        const x = pseudoNoise(i * 3.1 + 19) * w
        const y = pseudoNoise(i * 4.7 + 11) * h
        const len = 5 + pseudoNoise(i * 2.3) * 11
        const shade = pseudoNoise(i * 6.1) > 0.45 ? 'rgba(246,238,224,0.38)' : 'rgba(168,143,112,0.26)'
        ctx.strokeStyle = shade
        ctx.lineWidth = 1.0
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x + len * 0.35, y + len)
        ctx.stroke()
      }
    },
    { srgb: true, repeatX: 2, repeatY: 2, fallback: [223, 208, 184, 255] },
  )

  const plumageTex = makeTexture(
    res,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#f2f0ea'
      ctx.fillRect(0, 0, w, h)
      ctx.strokeStyle = 'rgba(205,202,194,0.45)'
      ctx.lineWidth = 1.1
      for (let y = 0; y < h; y += 5) {
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(w, y + 6)
        ctx.stroke()
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'
      for (let y = 2; y < h; y += 7) {
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(w, y - 5)
        ctx.stroke()
      }
    },
    { srgb: true, fallback: [242, 240, 234, 255] },
  )

  const plumageBump = makeTexture(
    res,
    128,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#808080'
      ctx.fillRect(0, 0, w, h)
      for (let y = 0; y < h; y += 4) {
        ctx.strokeStyle = y % 8 === 0 ? '#9c9c9c' : '#646464'
        ctx.lineWidth = 1.2
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(w, y + 3)
        ctx.stroke()
      }
    },
    { srgb: false, fallback: [128, 128, 128, 255] },
  )

  const blanketTex = makeTexture(
    res,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#9c432d'
      ctx.fillRect(0, 0, w, h)
      const bands: ReadonlyArray<[number, number, string]> = [
        [0.08, 0.06, '#e2d2ad'],
        [0.18, 0.07, '#274f63'],
        [0.29, 0.03, '#d4b46c'],
        [0.68, 0.03, '#d4b46c'],
        [0.75, 0.07, '#274f63'],
        [0.86, 0.06, '#e2d2ad'],
      ]
      for (const [start, thick, col] of bands) {
        ctx.fillStyle = col
        ctx.fillRect(0, start * h, w, thick * h)
      }
      ctx.strokeStyle = 'rgba(40,22,12,0.22)'
      ctx.lineWidth = 1
      for (let i = 0; i < w; i += 6) {
        ctx.beginPath()
        ctx.moveTo(i, 0)
        ctx.lineTo(i, h)
        ctx.stroke()
      }
      for (let j = 0; j < h; j += 6) {
        ctx.beginPath()
        ctx.moveTo(0, j)
        ctx.lineTo(w, j)
        ctx.stroke()
      }
    },
    { srgb: true, fallback: [156, 67, 45, 255] },
  )

  const fishScaleMap = makeTexture(
    res,
    256,
    128,
    (ctx, w, h) => {
      // Natural Nile tilapia gradient: darker olive-slate back (top/v=0) -> silver flank -> pale ivory belly (bottom)
      if (typeof ctx.createLinearGradient === 'function') {
        const grad = ctx.createLinearGradient(0, 0, 0, h)
        grad.addColorStop(0.0, '#49524c')
        grad.addColorStop(0.28, '#77837b')
        grad.addColorStop(0.54, '#c2cbca')
        grad.addColorStop(0.82, '#e2e5df')
        grad.addColorStop(1.0, '#cfd2c7')
        ctx.fillStyle = grad
      } else {
        ctx.fillStyle = '#adb7b4'
      }
      ctx.fillRect(0, 0, w, h)

      // Faint vertical tilapia barring along the upper flank
      for (let bx = 30; bx < w * 0.72; bx += 22) {
        ctx.fillStyle = 'rgba(54,60,54,0.16)'
        ctx.fillRect(bx, 0, 10, h * 0.72)
      }

      // Overlapping diamond scales
      const sw = 12
      const sh = 10
      for (let row = 0; row < h / sh + 1; row += 1) {
        const ox = (row % 2) * (sw * 0.5)
        for (let col = -1; col < w * 0.76 / sw + 1; col += 1) {
          const cx = col * sw + ox
          const cy = row * sh
          ctx.strokeStyle = 'rgba(42,48,46,0.34)'
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.moveTo(cx, cy - sh * 0.5)
          ctx.lineTo(cx + sw * 0.5, cy)
          ctx.lineTo(cx, cy + sh * 0.5)
          ctx.lineTo(cx - sw * 0.5, cy)
          ctx.closePath()
          ctx.stroke()
          ctx.fillStyle = 'rgba(255,255,255,0.12)'
          ctx.fillRect(cx - 2, cy - 2, 3, 2)
        }
      }

      // Darker smooth gill operculum plate & edge seam on the head (+X / right side)
      ctx.strokeStyle = 'rgba(38,38,34,0.62)'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(w * 0.73, h * 0.14)
      ctx.quadraticCurveTo(w * 0.67, h * 0.50, w * 0.74, h * 0.86)
      ctx.stroke()
      ctx.fillStyle = 'rgba(220,185,155,0.18)'
      ctx.fillRect(w * 0.73, h * 0.24, w * 0.04, h * 0.44)
    },
    { srgb: true, fallback: [173, 183, 180, 255] },
  )

  const fishScaleBump = makeTexture(
    res,
    256,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#7c7c7c'
      ctx.fillRect(0, 0, w, h)
      const sw = 12
      const sh = 10
      for (let row = 0; row < h / sh + 1; row += 1) {
        const ox = (row % 2) * (sw * 0.5)
        for (let col = -1; col < w * 0.76 / sw + 1; col += 1) {
          const cx = col * sw + ox
          const cy = row * sh
          ctx.strokeStyle = '#383838'
          ctx.lineWidth = 1.2
          ctx.beginPath()
          ctx.moveTo(cx, cy - sh * 0.5)
          ctx.lineTo(cx + sw * 0.5, cy)
          ctx.lineTo(cx, cy + sh * 0.5)
          ctx.stroke()
          ctx.fillStyle = '#a8a8a8'
          ctx.fillRect(cx - 3, cy - 2, 4, 3)
        }
      }
      ctx.strokeStyle = '#202020'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(w * 0.73, h * 0.14)
      ctx.quadraticCurveTo(w * 0.67, h * 0.50, w * 0.74, h * 0.86)
      ctx.stroke()
    },
    { srgb: false, fallback: [124, 124, 124, 255] },
  )

  const fishFinTex = makeTexture(
    res,
    128,
    64,
    (ctx, w, h) => {
      ctx.fillStyle = '#9aa09a'
      ctx.fillRect(0, 0, w, h)
      for (let x = 2; x < w; x += 6) {
        ctx.strokeStyle = 'rgba(48,50,46,0.52)'
        ctx.lineWidth = 1.4
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x + (x - w * 0.5) * 0.18, h)
        ctx.stroke()
      }
    },
    { srgb: true, fallback: [154, 160, 154, 255] },
  )

  const sphereGeo = new THREE.SphereGeometry(1, 12, 10)
  res.geometries.push(sphereGeo)

  const fishBodyGeo = buildFishBodyGeo(res)

  const fishTailGeo = buildExtrudedFinGeo(res, (s) => {
    s.moveTo(0.03, -0.075)
    s.quadraticCurveTo(-0.18, -0.20, -0.28, -0.24)
    s.quadraticCurveTo(-0.20, -0.07, -0.19, 0)
    s.quadraticCurveTo(-0.20, 0.07, -0.28, 0.24)
    s.quadraticCurveTo(-0.18, 0.20, 0.03, 0.075)
    s.closePath()
  }, 0.012)

  const fishDorsalGeo = buildExtrudedFinGeo(res, (s) => {
    s.moveTo(0.24, 0.01)
    s.quadraticCurveTo(0.14, -0.10, 0.02, -0.13)
    s.quadraticCurveTo(-0.14, -0.145, -0.28, -0.10)
    s.quadraticCurveTo(-0.34, -0.05, -0.32, 0.01)
    s.closePath()
  }, 0.011)

  const fishPectoralGeo = buildExtrudedFinGeo(res, (s) => {
    s.moveTo(0.01, 0)
    s.quadraticCurveTo(-0.08, -0.06, -0.18, -0.035)
    s.quadraticCurveTo(-0.15, 0.035, -0.04, 0.055)
    s.closePath()
  }, 0.008)

  const fishLowerFinGeo = buildExtrudedFinGeo(res, (s) => {
    s.moveTo(0.06, -0.01)
    s.quadraticCurveTo(-0.01, 0.09, -0.12, 0.10)
    s.quadraticCurveTo(-0.08, 0.03, -0.04, -0.01)
    s.closePath()
  }, 0.009)

  const fishAnalFinGeo = buildExtrudedFinGeo(res, (s) => {
    s.moveTo(0.04, -0.01)
    s.quadraticCurveTo(-0.04, 0.095, -0.18, 0.075)
    s.quadraticCurveTo(-0.20, 0.03, -0.16, -0.01)
    s.closePath()
  }, 0.009)

  const fishGillGeo = buildTaperedTube(
    res,
    [
      new THREE.Vector3(0.015, 0.005, -0.12),
      new THREE.Vector3(-0.032, 0.026, 0.0),
      new THREE.Vector3(0.015, 0.005, 0.12),
    ],
    8,
    6,
    (t) => 0.004 + Math.sin(t * Math.PI) * 0.0045,
    true,
    true,
  )

  const palette: AnimalPalette = {
    coatBump,
    coatRough,
    darkManeMat: stdMat(res, {
      color: '#342c24',
      bumpMap: coatBump,
      bumpScale: 0.012,
      roughness: 0.92,
      metalness: 0.0,
    }),
    muzzleMat: stdMat(res, {
      color: '#cfc0a9',
      bumpMap: coatBump,
      bumpScale: 0.008,
      roughness: 0.86,
      metalness: 0.0,
    }),
    noseWetMat: stdMat(res, {
      color: '#2c2522',
      roughness: 0.28,
      metalness: 0.04,
    }),
    innerEarMat: stdMat(res, {
      color: '#b89687',
      bumpMap: coatBump,
      bumpScale: 0.005,
      roughness: 0.88,
      metalness: 0.0,
    }),
    hoofMat: stdMat(res, {
      color: '#2f2924',
      bumpMap: hornBump,
      bumpScale: 0.010,
      roughness: 0.62,
      metalness: 0.02,
    }),
    goatHornMat: stdMat(res, {
      color: '#8c7a62',
      map: hornRidges,
      bumpMap: hornBump,
      bumpScale: 0.024,
      roughness: 0.66,
      metalness: 0.02,
    }),
    cattleHornMat: stdMat(res, {
      color: '#e0d2ba',
      map: hornRidges,
      bumpMap: hornBump,
      bumpScale: 0.018,
      roughness: 0.56,
      metalness: 0.02,
    }),
    goatCoatMat: stdMat(res, {
      color: '#efe5d4',
      map: goatCoatTex,
      bumpMap: coatBump,
      bumpScale: 0.012,
      roughnessMap: coatRough,
      roughness: 0.90,
      metalness: 0.0,
    }),
    plumageMat: stdMat(res, {
      color: '#f7f5f0',
      map: plumageTex,
      bumpMap: plumageBump,
      bumpScale: 0.008,
      roughness: 0.78,
      metalness: 0.0,
    }),
    plumageShadowMat: stdMat(res, {
      color: '#e3e0d8',
      map: plumageTex,
      bumpMap: plumageBump,
      bumpScale: 0.008,
      roughness: 0.82,
      metalness: 0.0,
    }),
    egretBeakMat: stdMat(res, {
      color: '#d9a438',
      roughness: 0.38,
      metalness: 0.04,
    }),
    egretLegMat: stdMat(res, {
      color: '#343635',
      roughness: 0.66,
      metalness: 0.02,
    }),
    eyeDarkMat: stdMat(res, {
      color: '#171311',
      roughness: 0.14,
      metalness: 0.05,
    }),
    eyeGlintMat: stdMat(res, {
      color: '#f7f8fa',
      roughness: 0.10,
      metalness: 0.0,
    }),
    fishEyeRingMat: stdMat(res, {
      color: '#9e9073',
      roughness: 0.34,
      metalness: 0.12,
    }),
    fishFinMat: stdMat(res, {
      color: '#8e968f',
      map: fishFinTex,
      roughness: 0.44,
      metalness: 0.08,
      transparent: true,
      opacity: 0.88,
    }),
    fishMats: [
      stdMat(res, {
        color: '#dde3e2',
        map: fishScaleMap,
        bumpMap: fishScaleBump,
        bumpScale: 0.016,
        roughness: 0.28,
        metalness: 0.36,
      }),
      stdMat(res, {
        color: '#cdd6c9',
        map: fishScaleMap,
        bumpMap: fishScaleBump,
        bumpScale: 0.016,
        roughness: 0.30,
        metalness: 0.32,
      }),
      stdMat(res, {
        color: '#dbd6c6',
        map: fishScaleMap,
        bumpMap: fishScaleBump,
        bumpScale: 0.016,
        roughness: 0.29,
        metalness: 0.34,
      }),
    ],
    fishLinerMat: stdMat(res, {
      color: '#544933',
      roughness: 0.96,
      metalness: 0.0,
    }),
    blanketMat: stdMat(res, {
      color: '#ffffff',
      map: blanketTex,
      bumpMap: coatRough,
      bumpScale: 0.012,
      roughness: 0.90,
      metalness: 0.0,
    }),
    blanketTrimMat: stdMat(res, {
      color: '#7c3422',
      roughness: 0.88,
      metalness: 0.0,
    }),
    sphereGeo,
    coatMatCache: new WeakMap(),
    featherGeo: buildFeatherBlade(res, 0.22, 0.048, 0.018, 0.72),
    covertGeo: buildFeatherBlade(res, 0.165, 0.084, 0.010, 0.96),
    tailFeatherGeo: buildFeatherBlade(res, 0.15, 0.044, 0.008, 0.88),
    fishBodyGeo,
    fishTailGeo,
    fishDorsalGeo,
    fishPectoralGeo,
    fishLowerFinGeo,
    fishAnalFinGeo,
    fishGillGeo,
  }

  paletteCache.set(res, palette)
  return palette
}

function addSphere(
  parent: THREE.Object3D,
  geo: THREE.SphereGeometry,
  name: string,
  mat: THREE.Material,
  pos: readonly [number, number, number],
  scale: readonly [number, number, number],
  castShadow = true,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat)
  m.name = name
  m.position.set(pos[0], pos[1], pos[2])
  m.scale.set(scale[0], scale[1], scale[2])
  m.castShadow = castShadow
  m.receiveShadow = true
  parent.add(m)
  return m
}

function addMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  name: string,
  mat: THREE.Material,
  pos: readonly [number, number, number] = [0, 0, 0],
  castShadow = true,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat)
  m.name = name
  m.position.set(pos[0], pos[1], pos[2])
  m.castShadow = castShadow
  m.receiveShadow = true
  parent.add(m)
  return m
}

// ---------------------------------------------------------------------------
// 1. EGYPTIAN DONKEY (preserves riding tack, reins anchors, exact names)
// ---------------------------------------------------------------------------

export function buildDetailedDonkey(
  res: EconomyVisualResources,
  furMat: THREE.Material,
): THREE.Group {
  const pal = getAnimalPalette(res)
  const coatMat = deriveCoatMat(res, pal, furMat, 0.011, 0.89)

  const g = new THREE.Group()
  g.name = 'Egyptian donkey - detailed procedural model'

  const bodyGroup = new THREE.Group()
  bodyGroup.name = 'Donkey body and tack pivot'
  g.add(bodyGroup)

  // Seamless lofted torso: deep brisket/chest (-Z) -> barrel -> arched croup/rump (+Z)
  const torsoGeo = buildLoftedAlongZ(res, [
    { pos: -0.68, cy: 0.84, rx: 0.09, ry: 0.11 },
    { pos: -0.58, cy: 0.86, rx: 0.21, ry: 0.235, topMul: 1.05 },
    { pos: -0.43, cy: 0.865, rx: 0.268, ry: 0.285, topMul: 1.07, ridge: 0.03 },
    { pos: -0.22, cy: 0.86, rx: 0.285, ry: 0.288, topMul: 1.03, ridge: 0.02 },
    { pos: 0.02, cy: 0.86, rx: 0.292, ry: 0.286, botMul: 1.03 },
    { pos: 0.26, cy: 0.868, rx: 0.284, ry: 0.288, topMul: 1.04 },
    { pos: 0.47, cy: 0.87, rx: 0.272, ry: 0.280, topMul: 1.05, ridge: 0.02 },
    { pos: 0.62, cy: 0.86, rx: 0.20, ry: 0.22 },
    { pos: 0.71, cy: 0.84, rx: 0.08, ry: 0.10 },
  ], 20)
  addMesh(bodyGroup, torsoGeo, 'Donkey barrel', coatMat)

  // Subtle muscular chest & hindquarters blend volumes (preserving legacy feature names)
  addSphere(bodyGroup, pal.sphereGeo, 'Donkey chest', coatMat, [0, 0.84, -0.44], [0.255, 0.27, 0.27])
  addSphere(bodyGroup, pal.sphereGeo, 'Donkey hindquarters', coatMat, [0, 0.865, 0.46], [0.265, 0.275, 0.28])
  addSphere(bodyGroup, pal.sphereGeo, 'Donkey underside', pal.muzzleMat, [0, 0.655, 0.02], [0.20, 0.095, 0.46], false)

  // Dark dorsal stripe (signature wild-ass / Egyptian donkey marking)
  const stripeGeo = buildTaperedTube(res, [
    new THREE.Vector3(0, 1.155, -0.46),
    new THREE.Vector3(0, 1.142, -0.05),
    new THREE.Vector3(0, 1.155, 0.46),
    new THREE.Vector3(0, 1.02, 0.64),
  ], 10, 5, () => 0.018)
  addMesh(bodyGroup, stripeGeo, 'Donkey dorsal stripe', pal.darkManeMat, [0, 0, 0], false)

  // Woven patterned saddle blanket draped tightly over the back (matches riding tack height y ≈ 1.13)
  const blanketGeo = buildLoftedAlongZ(res, [
    { pos: -0.23, cy: 0.86, rx: 0.308, ry: 0.295 },
    { pos: 0.02, cy: 0.86, rx: 0.312, ry: 0.298 },
    { pos: 0.27, cy: 0.865, rx: 0.306, ry: 0.296 },
  ], 14, false, false)
  // Keep only the upper draped saddle arc (-0.28π .. 1.28π? Easier: build curved saddle shell directly!)
  res.geometries.pop()
  blanketGeo.dispose()

  const bSegZ = 6
  const bSegA = 16
  const bPos: number[] = []
  const bUv: number[] = []
  const bIdx: number[] = []
  for (let iz = 0; iz <= bSegZ; iz += 1) {
    const vz = iz / bSegZ
    const z = -0.22 + vz * 0.48
    const endLift = Math.pow(Math.abs(vz - 0.5) * 2, 2) * 0.014
    for (let ia = 0; ia <= bSegA; ia += 1) {
      const va = ia / bSegA
      // Arc draped cleanly above the barrel spine & upper flanks without z-fighting
      const angle = -0.14 + va * (Math.PI + 0.28)
      const x = -Math.cos(angle) * 0.318
      const y = 0.875 + Math.sin(angle) * (0.316 + endLift)
      bPos.push(x, y, z)
      bUv.push(va, vz)
    }
  }
  const bStride = bSegA + 1
  for (let iz = 0; iz < bSegZ; iz += 1) {
    for (let ia = 0; ia < bSegA; ia += 1) {
      const a = iz * bStride + ia
      const b = a + 1
      const d = (iz + 1) * bStride + ia
      const c = d + 1
      bIdx.push(a, d, b, b, d, c)
    }
  }
  const saddleClothGeo = new THREE.BufferGeometry()
  saddleClothGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3))
  saddleClothGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bUv, 2))
  saddleClothGeo.setIndex(bIdx)
  saddleClothGeo.computeVertexNormals()
  res.geometries.push(saddleClothGeo)
  const blanketMesh = addMesh(bodyGroup, saddleClothGeo, 'Donkey woven saddle blanket', pal.blanketMat)
  blanketMesh.material = pal.blanketMat.clone()
  ;(blanketMesh.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide
  res.materials.push(blanketMesh.material)

  // Sculpted front and rear leg geometries (pivot at y = 0.74, hoof bottom at y = -0.74 => world y = 0)
  const frontLegGeo = buildLoftedAlongY(res, [
    { pos: -0.66, rx: 0.044, rz: 0.048, cz: 0.006 }, // pastern
    { pos: -0.61, rx: 0.050, rz: 0.054, cz: 0.004 }, // fetlock
    { pos: -0.50, rx: 0.039, rz: 0.043, cz: 0.00 },  // cannon
    { pos: -0.35, rx: 0.054, rz: 0.056, cz: -0.008 }, // knee
    { pos: -0.18, rx: 0.068, rz: 0.072, cz: 0.00 },  // forearm
    { pos: 0.02, rx: 0.095, rz: 0.115, cz: 0.01 },   // muscular shoulder top
  ], 10)
  const hindLegGeo = buildLoftedAlongY(res, [
    { pos: -0.66, rx: 0.044, rz: 0.048, cz: 0.006 }, // pastern
    { pos: -0.61, rx: 0.050, rz: 0.054, cz: 0.008 }, // fetlock
    { pos: -0.49, rx: 0.040, rz: 0.046, cz: 0.020 }, // cannon
    { pos: -0.33, rx: 0.052, rz: 0.064, cz: 0.038 }, // angled hock
    { pos: -0.15, rx: 0.078, rz: 0.092, cz: 0.005 }, // gaskin
    { pos: 0.03, rx: 0.105, rz: 0.135, cz: -0.015 }, // muscular thigh
  ], 10)
  const hoofGeo = buildLoftedAlongY(res, [
    { pos: -0.74, rx: 0.058, rz: 0.066, cz: -0.012 },
    { pos: -0.68, rx: 0.050, rz: 0.056, cz: -0.004 },
    { pos: -0.645, rx: 0.044, rz: 0.048, cz: 0.004 },
  ], 10)

  const legCoords: ReadonlyArray<readonly [number, number, boolean]> = [
    [-0.165, -0.39, true],
    [0.165, -0.39, true],
    [-0.165, 0.42, false],
    [0.165, 0.42, false],
  ]
  const legs = legCoords.map(([lx, lz, isFront], index) => {
    const legPivot = new THREE.Group()
    legPivot.name = `Donkey leg pivot ${index + 1}`
    legPivot.position.set(lx, 0.74, lz)
    addMesh(legPivot, isFront ? frontLegGeo : hindLegGeo, isFront ? 'Donkey upper leg' : 'Donkey upper hind leg', coatMat)
    const hoof = addMesh(legPivot, hoofGeo, 'Donkey hoof', pal.hoofMat)
    legPivot.userData.hoof = hoof
    g.add(legPivot)
    return legPivot
  }) as [THREE.Group, THREE.Group, THREE.Group, THREE.Group]

  // Sloped muscular neck lofted cleanly into the head
  const neckPivot = new THREE.Group()
  neckPivot.name = 'Donkey neck pivot'
  neckPivot.position.set(0, 0.96, -0.46)
  const neckGeo = buildTaperedTube(res, [
    new THREE.Vector3(0, -0.06, 0.05),
    new THREE.Vector3(0, 0.14, -0.04),
    new THREE.Vector3(0, 0.34, -0.14),
  ], 10, 12, (t, theta) => {
    const base = 0.215 - t * 0.085
    const vertStretch = 1.0 + Math.abs(Math.sin(theta)) * 0.24
    return base * vertStretch
  })
  addMesh(neckPivot, neckGeo, 'Donkey neck', coatMat)

  // Stiff upright bristled mane crest running along top of neck
  const maneGeo = buildTaperedTube(res, [
    new THREE.Vector3(0, 0.12, 0.09),
    new THREE.Vector3(0, 0.27, 0.01),
    new THREE.Vector3(0, 0.40, -0.09),
  ], 8, 6, (t) => 0.026 + Math.sin(t * Math.PI) * 0.018)
  maneGeo.scale(0.55, 1.0, 1.2)
  addMesh(neckPivot, maneGeo, 'Donkey mane crest', pal.darkManeMat)

  // Contoured equine head (compatible with attachDonkeyRidingTack anchors!)
  const headPivot = new THREE.Group()
  headPivot.name = 'Donkey head pivot'
  headPivot.position.set(0, 0.36, -0.15)
  const skullGeo = buildLoftedAlongZ(res, [
    { pos: -0.32, cy: -0.095, rx: 0.068, ry: 0.062 }, // snout tip
    { pos: -0.24, cy: -0.080, rx: 0.086, ry: 0.072 }, // muzzle
    { pos: -0.15, cy: -0.042, rx: 0.104, ry: 0.092 }, // bridge & jaw (matches bridle noseband/rings!)
    { pos: -0.06, cy: 0.008, rx: 0.126, ry: 0.132 },  // cheeks / eye plane
    { pos: 0.03, cy: 0.032, rx: 0.128, ry: 0.138 },   // cranium
    { pos: 0.11, cy: 0.025, rx: 0.092, ry: 0.102 },   // poll
  ], 16)
  addMesh(headPivot, skullGeo, 'Donkey skull', coatMat)
  addSphere(headPivot, pal.sphereGeo, 'Donkey muzzle', pal.muzzleMat, [0, -0.086, -0.256], [0.076, 0.064, 0.088])
  addSphere(headPivot, pal.sphereGeo, 'Donkey lower jaw', coatMat, [0, -0.136, -0.105], [0.080, 0.042, 0.088])

  // Large cupped upright donkey ears with pale hairy inner shell
  const outerEarGeo = buildCuppedEarGeo(res, 0.102, 0.31, 0.022, -0.028, 0.65)
  const innerEarGeo = buildCuppedEarGeo(res, 0.064, 0.23, 0.012, -0.022, 0.62)
  const ears: THREE.Object3D[] = []
  for (const sx of [-1, 1] as const) {
    const earPivot = new THREE.Group()
    earPivot.name = sx < 0 ? 'Donkey left ear pivot' : 'Donkey right ear pivot'
    earPivot.position.set(sx * 0.078, 0.115, 0.018)
    const earOuter = addMesh(earPivot, outerEarGeo, 'Donkey outer ear', coatMat)
    earOuter.rotation.set(-0.08, -sx * 0.32, -sx * 0.20)
    const earInner = addMesh(earPivot, innerEarGeo, 'Donkey inner ear', pal.innerEarMat, [0, 0.022, -0.014], false)
    earInner.rotation.set(-0.08, -sx * 0.32, -sx * 0.20)
    ears.push(earPivot)
    headPivot.add(earPivot)

    // Subtle glossy dark eye seated flush on the cheek plane without diamond bump silhouette
    addSphere(headPivot, pal.sphereGeo, 'Donkey eye ring', pal.darkManeMat, [sx * 0.106, 0.042, -0.102], [0.015, 0.019, 0.016], false)
    addSphere(headPivot, pal.sphereGeo, 'Donkey eye', pal.eyeDarkMat, [sx * 0.111, 0.042, -0.106], [0.0135, 0.0165, 0.0135], false)
    addSphere(headPivot, pal.sphereGeo, 'Donkey eye glint', pal.eyeGlintMat, [sx * 0.117, 0.048, -0.115], [0.0038, 0.0044, 0.0030], false)
    addSphere(headPivot, pal.sphereGeo, 'Donkey nostril', pal.noseWetMat, [sx * 0.040, -0.072, -0.318], [0.012, 0.0085, 0.0085], false)
  }

  const mouthGeo = buildTaperedTube(res, [
    new THREE.Vector3(-0.050, -0.145, -0.255),
    new THREE.Vector3(0, -0.155, -0.278),
    new THREE.Vector3(0.050, -0.145, -0.255),
  ], 6, 5, () => 0.005)
  addMesh(headPivot, mouthGeo, 'Donkey mouth line', pal.darkManeMat, [0, 0, 0], false)

  neckPivot.add(headPivot)
  bodyGroup.add(neckPivot)

  // Tapered tail + switch tuft
  const tailPivot = new THREE.Group()
  tailPivot.name = 'Donkey tail pivot'
  tailPivot.position.set(0, 0.96, 0.65)
  const tailGeo = buildTaperedTube(res, [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.17, 0.042),
    new THREE.Vector3(0, -0.34, 0.068),
  ], 8, 6, (t) => 0.026 - t * 0.014)
  addMesh(tailPivot, tailGeo, 'Donkey tail', coatMat)
  const tailTuftGeo = buildLoftedAlongY(res, [
    { pos: -0.50, rx: 0.010, rz: 0.010, cz: 0.072 },
    { pos: -0.44, rx: 0.036, rz: 0.038, cz: 0.072 },
    { pos: -0.36, rx: 0.028, rz: 0.030, cz: 0.069 },
    { pos: -0.31, rx: 0.014, rz: 0.014, cz: 0.066 },
  ], 8)
  addMesh(tailPivot, tailTuftGeo, 'Donkey tail tuft', pal.darkManeMat)
  bodyGroup.add(tailPivot)

  const rig: DonkeyAnimRig = {
    root: g,
    bodyGroup,
    neckPivot,
    headPivot,
    legs,
    ears: [ears[0], ears[1]],
    tailPivot,
  }
  g.userData.rig = rig
  return g
}

// ---------------------------------------------------------------------------
// 2. NUBIAN GOAT (Roman nose, pendulous ears, ridged curved horns, hooves)
// ---------------------------------------------------------------------------

export function buildDetailedGoat(res: EconomyVisualResources): THREE.Group {
  const pal = getAnimalPalette(res)
  const coatMat = pal.goatCoatMat

  const g = new THREE.Group()
  g.name = 'Egyptian Nubian goat - detailed procedural model'

  const bodyGroup = new THREE.Group()
  bodyGroup.name = 'Goat body pivot'
  g.add(bodyGroup)

  // Compact agile Nubian torso
  const torsoGeo = buildLoftedAlongZ(res, [
    { pos: -0.38, cy: 0.56, rx: 0.07, ry: 0.09 },
    { pos: -0.26, cy: 0.565, rx: 0.165, ry: 0.185, topMul: 1.05, ridge: 0.025 },
    { pos: -0.08, cy: 0.555, rx: 0.19, ry: 0.202, botMul: 1.04 },
    { pos: 0.12, cy: 0.56, rx: 0.192, ry: 0.198, botMul: 1.03 },
    { pos: 0.27, cy: 0.565, rx: 0.175, ry: 0.188, topMul: 1.04 },
    { pos: 0.39, cy: 0.555, rx: 0.075, ry: 0.085 },
  ], 18)
  addMesh(bodyGroup, torsoGeo, 'Goat barrel', coatMat)
  addSphere(bodyGroup, pal.sphereGeo, 'Goat underside', pal.muzzleMat, [0, 0.415, 0.02], [0.132, 0.062, 0.23], false)

  // Slim sculpted legs with cloven hooves (pivot y = 0.46, hoof bottom y = -0.46 => world y = 0)
  const frontLegGeo = buildLoftedAlongY(res, [
    { pos: -0.415, rx: 0.026, rz: 0.028 },
    { pos: -0.35, rx: 0.029, rz: 0.032 },
    { pos: -0.23, rx: 0.034, rz: 0.036, cz: -0.004 },
    { pos: -0.09, rx: 0.048, rz: 0.056 },
    { pos: 0.06, rx: 0.068, rz: 0.084 },
  ], 10)
  const hindLegGeo = buildLoftedAlongY(res, [
    { pos: -0.415, rx: 0.026, rz: 0.028 },
    { pos: -0.34, rx: 0.028, rz: 0.032, cz: 0.012 },
    { pos: -0.22, rx: 0.034, rz: 0.040, cz: 0.026 },
    { pos: -0.09, rx: 0.055, rz: 0.068, cz: 0.004 },
    { pos: 0.06, rx: 0.078, rz: 0.096, cz: -0.012 },
  ], 10)
  const clovenToeGeo = buildLoftedAlongY(res, [
    { pos: -0.46, rx: 0.017, rz: 0.032, cz: -0.008 },
    { pos: -0.425, rx: 0.015, rz: 0.025, cz: -0.003 },
    { pos: -0.405, rx: 0.013, rz: 0.020, cz: 0.0 },
  ], 7)

  const legCoords: ReadonlyArray<readonly [number, number, boolean]> = [
    [-0.105, -0.22, true],
    [0.105, -0.22, true],
    [-0.105, 0.22, false],
    [0.105, 0.22, false],
  ]
  const legs = legCoords.map(([lx, lz, isFront], index) => {
    const legPivot = new THREE.Group()
    legPivot.name = `Goat leg pivot ${index + 1}`
    legPivot.position.set(lx, 0.46, lz)
    addMesh(legPivot, isFront ? frontLegGeo : hindLegGeo, 'Goat leg', coatMat)
    // Two distinct cloven hoof toes
    const hoofL = addMesh(legPivot, clovenToeGeo, 'Goat hoof', pal.hoofMat, [-0.013, 0, 0])
    const hoofR = addMesh(legPivot, clovenToeGeo, 'Goat hoof right toe', pal.hoofMat, [0.013, 0, 0])
    legPivot.userData.hooves = [hoofL, hoofR]
    g.add(legPivot)
    return legPivot
  }) as [THREE.Group, THREE.Group, THREE.Group, THREE.Group]

  // Slender arched neck
  const neckPivot = new THREE.Group()
  neckPivot.name = 'Goat neck pivot'
  neckPivot.position.set(0, 0.60, -0.25)
  const neckGeo = buildTaperedTube(res, [
    new THREE.Vector3(0, -0.04, 0.03),
    new THREE.Vector3(0, 0.10, -0.04),
    new THREE.Vector3(0, 0.23, -0.12),
  ], 8, 10, (t, theta) => (0.125 - t * 0.042) * (1 + Math.abs(Math.sin(theta)) * 0.2))
  addMesh(neckPivot, neckGeo, 'Goat neck', coatMat)

  // Signature Nubian convex Roman nose head
  const headPivot = new THREE.Group()
  headPivot.name = 'Goat head pivot'
  headPivot.position.set(0, 0.235, -0.14)
  const skullGeo = buildLoftedAlongZ(res, [
    { pos: -0.27, cy: -0.106, rx: 0.054, ry: 0.050 },
    { pos: -0.19, cy: -0.066, rx: 0.070, ry: 0.068, topMul: 1.16 }, // smooth convex bridge
    { pos: -0.10, cy: -0.014, rx: 0.086, ry: 0.094, topMul: 1.12 }, // refined Roman nose arch
    { pos: -0.01, cy: 0.022, rx: 0.104, ry: 0.114 },
    { pos: 0.08, cy: 0.018, rx: 0.082, ry: 0.088 },
  ], 16)
  addMesh(headPivot, skullGeo, 'Goat skull', coatMat)
  addSphere(headPivot, pal.sphereGeo, 'Goat Roman nose', coatMat, [0, -0.036, -0.135], [0.054, 0.052, 0.076])
  addSphere(headPivot, pal.sphereGeo, 'Goat muzzle', pal.muzzleMat, [0, -0.102, -0.246], [0.050, 0.045, 0.060])
  addSphere(headPivot, pal.sphereGeo, 'Goat lower jaw', coatMat, [0, -0.138, -0.155], [0.056, 0.030, 0.072])
  // Subtle chin beard tuft
  const beardGeo = buildTaperedTube(res, [
    new THREE.Vector3(0, -0.148, -0.195),
    new THREE.Vector3(0, -0.198, -0.188),
    new THREE.Vector3(0, -0.232, -0.172),
  ], 5, 5, (t) => 0.020 * (1 - t * 0.65))
  addMesh(headPivot, beardGeo, 'Goat beard tuft', pal.muzzleMat)

  // Long pendulous Nubian ears drooping along cheeks + ridged curved tapered horns
  const earOuterGeo = buildCuppedEarGeo(res, 0.088, 0.255, 0.016, 0.018, 0.32)
  earOuterGeo.rotateX(Math.PI) // hang downward from pivot (0.. -0.255)
  const earInnerGeo = buildCuppedEarGeo(res, 0.056, 0.20, 0.010, 0.014, 0.30)
  earInnerGeo.rotateX(Math.PI)

  const ears: THREE.Object3D[] = []
  for (const sx of [-1, 1] as const) {
    const earPivot = new THREE.Group()
    earPivot.name = sx < 0 ? 'Goat left ear pivot' : 'Goat right ear pivot'
    earPivot.position.set(sx * 0.095, 0.052, 0.006)
    const earOuter = addMesh(earPivot, earOuterGeo, 'Goat outer ear', coatMat)
    earOuter.rotation.y = sx * 0.55
    const earInner = addMesh(earPivot, earInnerGeo, 'Goat inner ear', pal.innerEarMat, [sx * -0.008, -0.022, -0.006], false)
    earInner.rotation.y = sx * 0.55
    ears.push(earPivot)
    headPivot.add(earPivot)

    addSphere(headPivot, pal.sphereGeo, 'Goat eye', pal.eyeDarkMat, [sx * 0.089, 0.046, -0.072], [0.018, 0.020, 0.015], false)
    addSphere(headPivot, pal.sphereGeo, 'Goat eye glint', pal.eyeGlintMat, [sx * 0.094, 0.054, -0.082], [0.004, 0.005, 0.003], false)
    addSphere(headPivot, pal.sphereGeo, 'Goat nostril', pal.noseWetMat, [sx * 0.032, -0.088, -0.285], [0.010, 0.007, 0.007], false)

    // Naturally curved tapered ridged horn sweeping backward
    const hornGeo = buildTaperedTube(res, [
      new THREE.Vector3(sx * 0.055, 0.098, 0.012),
      new THREE.Vector3(sx * 0.095, 0.175, 0.038),
      new THREE.Vector3(sx * 0.118, 0.242, 0.092),
      new THREE.Vector3(sx * 0.102, 0.280, 0.168),
      new THREE.Vector3(sx * 0.072, 0.268, 0.232),
    ], 12, 8, (t) => {
      const base = 0.029 * Math.pow(1 - t * 0.84, 0.85)
      const ridge = 1 + Math.sin(t * Math.PI * 14) * 0.09 * (1 - t * 0.5)
      return base * ridge
    })
    addMesh(headPivot, hornGeo, `Goat horn ${sx < 0 ? 'left' : 'right'}`, pal.goatHornMat)
  }

  neckPivot.add(headPivot)
  bodyGroup.add(neckPivot)

  // Short upright tufted tail
  const tailPivot = new THREE.Group()
  tailPivot.name = 'Goat tail pivot'
  tailPivot.position.set(0, 0.635, 0.345)
  const tailGeo = buildTaperedTube(res, [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.09, 0.042),
    new THREE.Vector3(0, 0.16, 0.072),
  ], 6, 6, (t) => 0.022 - t * 0.010)
  addMesh(tailPivot, tailGeo, 'Goat tail', coatMat)
  addSphere(tailPivot, pal.sphereGeo, 'Goat tail tuft', coatMat, [0, 0.165, 0.072], [0.024, 0.050, 0.030])
  bodyGroup.add(tailPivot)

  const rig: GoatAnimRig = {
    root: g,
    bodyGroup,
    neckPivot,
    facePivot: headPivot,
    legs,
    ears: [ears[0], ears[1]],
    tailPivot,
  }
  g.userData.rig = rig
  return g
}

// ---------------------------------------------------------------------------
// 3. EGYPTIAN LONGHORN CATTLE (heavy shoulders, dewlap, lyre horns, split hooves)
// ---------------------------------------------------------------------------

export function buildDetailedCattle(
  res: EconomyVisualResources,
  coatMatInput: THREE.Material,
): THREE.Group {
  const pal = getAnimalPalette(res)
  const coatMat = deriveCoatMat(res, pal, coatMatInput, 0.012, 0.87)

  const g = new THREE.Group()
  g.name = 'Ancient Egyptian longhorn cattle - detailed procedural model'

  const bodyGroup = new THREE.Group()
  bodyGroup.name = 'Cattle body pivot'
  g.add(bodyGroup)

  // Heavy bovine torso with proud muscular shoulder hump, deep barrel, and wide rump
  const torsoGeo = buildLoftedAlongZ(res, [
    { pos: -0.92, cy: 0.90, rx: 0.13, ry: 0.16 },
    { pos: -0.76, cy: 0.94, rx: 0.30, ry: 0.33, topMul: 1.09 },
    { pos: -0.54, cy: 0.955, rx: 0.372, ry: 0.382, topMul: 1.15, ridge: 0.03 }, // smooth muscular withers
    { pos: -0.36, cy: 0.952, rx: 0.384, ry: 0.386, topMul: 1.09, botMul: 1.03 },
    { pos: -0.14, cy: 0.948, rx: 0.392, ry: 0.388, botMul: 1.06 },
    { pos: 0.12, cy: 0.945, rx: 0.398, ry: 0.392, botMul: 1.07 },
    { pos: 0.38, cy: 0.952, rx: 0.385, ry: 0.378, topMul: 1.05 },
    { pos: 0.62, cy: 0.948, rx: 0.362, ry: 0.362, topMul: 1.04, ridge: 0.02 },
    { pos: 0.82, cy: 0.92, rx: 0.25, ry: 0.26 },
    { pos: 0.94, cy: 0.89, rx: 0.10, ry: 0.12 },
  ], 22)
  addMesh(bodyGroup, torsoGeo, 'Cattle barrel', coatMat)
  addSphere(bodyGroup, pal.sphereGeo, 'Cattle shoulder', coatMat, [0, 0.95, -0.52], [0.352, 0.365, 0.33])

  // Naturally blended bovine skin dewlap & brisket flap
  const dewlapGeo = buildLoftedAlongZ(res, [
    { pos: -0.88, cy: 0.76, rx: 0.068, ry: 0.135, botMul: 1.18 },
    { pos: -0.74, cy: 0.72, rx: 0.102, ry: 0.175, botMul: 1.20 },
    { pos: -0.56, cy: 0.71, rx: 0.095, ry: 0.140, botMul: 1.12 },
    { pos: -0.42, cy: 0.72, rx: 0.055, ry: 0.085 },
  ], 14)
  addMesh(bodyGroup, dewlapGeo, 'Cattle dewlap', coatMat)

  // Heavy articulated bovine legs with knees/hocks/fetlocks/split hooves (pivot y = 0.76, bottom y = -0.76)
  const frontLegGeo = buildLoftedAlongY(res, [
    { pos: -0.685, rx: 0.056, rz: 0.060, cz: 0.008 },
    { pos: -0.63, rx: 0.065, rz: 0.068, cz: 0.006 },
    { pos: -0.51, rx: 0.053, rz: 0.058 },
    { pos: -0.36, rx: 0.072, rz: 0.074, cz: -0.010 }, // knee
    { pos: -0.17, rx: 0.088, rz: 0.098 },
    { pos: 0.04, rx: 0.125, rz: 0.145, cz: 0.01 },
  ], 10)
  const hindLegGeo = buildLoftedAlongY(res, [
    { pos: -0.685, rx: 0.056, rz: 0.060, cz: 0.008 },
    { pos: -0.63, rx: 0.065, rz: 0.068, cz: 0.010 },
    { pos: -0.50, rx: 0.054, rz: 0.062, cz: 0.024 },
    { pos: -0.34, rx: 0.072, rz: 0.084, cz: 0.046 }, // hock
    { pos: -0.14, rx: 0.105, rz: 0.122, cz: 0.006 },
    { pos: 0.05, rx: 0.142, rz: 0.175, cz: -0.02 },
  ], 10)
  const splitHoofGeo = buildLoftedAlongY(res, [
    { pos: -0.76, rx: 0.036, rz: 0.062, cz: -0.012 },
    { pos: -0.70, rx: 0.030, rz: 0.050, cz: -0.004 },
    { pos: -0.665, rx: 0.025, rz: 0.040, cz: 0.002 },
  ], 8)

  const legCoords: ReadonlyArray<readonly [number, number, boolean]> = [
    [-0.225, -0.53, true],
    [0.225, -0.53, true],
    [-0.225, 0.55, false],
    [0.225, 0.55, false],
  ]
  const legs = legCoords.map(([lx, lz, isFront], index) => {
    const legPivot = new THREE.Group()
    legPivot.name = `Cattle leg pivot ${index + 1}`
    legPivot.position.set(lx, 0.76, lz)
    addMesh(legPivot, isFront ? frontLegGeo : hindLegGeo, 'Cattle upper leg', coatMat)
    // Named knee marker for rigging/test compatibility
    addSphere(legPivot, pal.sphereGeo, 'Cattle knee', coatMat, [0, -0.36, isFront ? -0.006 : 0.024], [0.064, 0.068, 0.064], false)
    addMesh(legPivot, splitHoofGeo, 'Cattle hoof', pal.hoofMat, [-0.030, 0, 0])
    addMesh(legPivot, splitHoofGeo, 'Cattle hoof outer toe', pal.hoofMat, [0.030, 0, 0])
    g.add(legPivot)
    return legPivot
  }) as [THREE.Group, THREE.Group, THREE.Group, THREE.Group]

  // Broad muscular neck
  const neckPivot = new THREE.Group()
  neckPivot.name = 'Cattle neck pivot'
  neckPivot.position.set(0, 1.0, -0.64)
  const neckGeo = buildTaperedTube(res, [
    new THREE.Vector3(0, -0.02, 0.06),
    new THREE.Vector3(0, 0.12, -0.16),
    new THREE.Vector3(0, 0.24, -0.38),
  ], 10, 12, (t, theta) => (0.29 - t * 0.085) * (1 + Math.abs(Math.sin(theta)) * 0.18))
  addMesh(neckPivot, neckGeo, 'Cattle neck', coatMat)
  addSphere(neckPivot, pal.sphereGeo, 'Cattle brisket', coatMat, [0, -0.04, -0.15], [0.155, 0.165, 0.145], false)

  // Sculpted bovine skull, broad damp muzzle, horizontal cupped ears, sweeping lyre longhorns
  const headPivot = new THREE.Group()
  headPivot.name = 'Cattle head pivot'
  headPivot.position.set(0, 0.25, -0.39)
  const skullGeo = buildLoftedAlongZ(res, [
    { pos: -0.36, cy: -0.095, rx: 0.118, ry: 0.095 },
    { pos: -0.25, cy: -0.075, rx: 0.145, ry: 0.118 },
    { pos: -0.12, cy: -0.015, rx: 0.172, ry: 0.152 },
    { pos: 0.02, cy: 0.032, rx: 0.188, ry: 0.172 },
    { pos: 0.13, cy: 0.024, rx: 0.142, ry: 0.145 },
  ], 16)
  addMesh(headPivot, skullGeo, 'Cattle skull', coatMat)
  addSphere(headPivot, pal.sphereGeo, 'Cattle muzzle', pal.muzzleMat, [0, -0.094, -0.312], [0.118, 0.086, 0.094])
  addSphere(headPivot, pal.sphereGeo, 'Cattle lower jaw', coatMat, [0, -0.165, -0.15], [0.112, 0.052, 0.098])

  const outerEarGeo = buildCuppedEarGeo(res, 0.115, 0.24, 0.022, -0.015, 0.45)
  const innerEarGeo = buildCuppedEarGeo(res, 0.076, 0.185, 0.012, -0.010, 0.42)

  const ears: THREE.Object3D[] = []
  for (const sx of [-1, 1] as const) {
    const earPivot = new THREE.Group()
    earPivot.name = sx < 0 ? 'Cattle left ear pivot' : 'Cattle right ear pivot'
    earPivot.position.set(sx * 0.165, 0.042, 0.015)
    const earOuter = addMesh(earPivot, outerEarGeo, 'Cattle outer ear', coatMat)
    earOuter.rotation.set(0.18, -sx * 0.42, -sx * 1.38)
    const earInner = addMesh(earPivot, innerEarGeo, 'Cattle inner ear', pal.innerEarMat, [sx * 0.022, -0.008, -0.014], false)
    earInner.rotation.set(0.18, -sx * 0.42, -sx * 1.38)
    ears.push(earPivot)
    headPivot.add(earPivot)

    addSphere(headPivot, pal.sphereGeo, 'Cattle eye', pal.eyeDarkMat, [sx * 0.156, 0.068, -0.128], [0.025, 0.027, 0.019], false)
    addSphere(headPivot, pal.sphereGeo, 'Cattle eye glint', pal.eyeGlintMat, [sx * 0.162, 0.078, -0.144], [0.0055, 0.0065, 0.004], false)
    addSphere(headPivot, pal.sphereGeo, 'Cattle nostril', pal.noseWetMat, [sx * 0.068, -0.078, -0.376], [0.019, 0.014, 0.011], false)

    // Sweeping Ancient Egyptian lyre-shaped tapered longhorn (pale ivory base -> dark tip via hornRidges texture)
    const hornGeo = buildTaperedTube(res, [
      new THREE.Vector3(sx * 0.115, 0.125, 0.020),
      new THREE.Vector3(sx * 0.24, 0.185, 0.028),
      new THREE.Vector3(sx * 0.36, 0.315, -0.010),
      new THREE.Vector3(sx * 0.38, 0.475, -0.068),
      new THREE.Vector3(sx * 0.30, 0.565, -0.125),
    ], 14, 9, (t) => 0.044 * Math.pow(1 - t * 0.87, 0.82))
    addMesh(headPivot, hornGeo, `Cattle horn ${sx < 0 ? 'left' : 'right'}`, pal.cattleHornMat)
  }

  const mouthGeo = buildTaperedTube(res, [
    new THREE.Vector3(-0.072, -0.162, -0.352),
    new THREE.Vector3(0, -0.172, -0.372),
    new THREE.Vector3(0.072, -0.162, -0.352),
  ], 6, 5, () => 0.006)
  addMesh(headPivot, mouthGeo, 'Cattle mouth line', pal.darkManeMat, [0, 0, 0], false)

  neckPivot.add(headPivot)
  bodyGroup.add(neckPivot)

  // Long hanging tapered tail + dark switch tuft
  const tailPivot = new THREE.Group()
  tailPivot.name = 'Cattle tail pivot'
  tailPivot.position.set(0, 1.07, 0.89)
  const tailGeo = buildTaperedTube(res, [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.19, 0.032),
    new THREE.Vector3(0, -0.39, 0.056),
    new THREE.Vector3(0, -0.56, 0.072),
  ], 10, 7, (t) => 0.028 - t * 0.015)
  addMesh(tailPivot, tailGeo, 'Cattle tail', coatMat)
  const tailTuftGeo = buildLoftedAlongY(res, [
    { pos: -0.73, rx: 0.012, rz: 0.012, cz: 0.076 },
    { pos: -0.65, rx: 0.040, rz: 0.042, cz: 0.076 },
    { pos: -0.57, rx: 0.032, rz: 0.032, cz: 0.074 },
    { pos: -0.53, rx: 0.015, rz: 0.015, cz: 0.072 },
  ], 8)
  addMesh(tailPivot, tailTuftGeo, 'Cattle tail tuft', pal.darkManeMat)
  bodyGroup.add(tailPivot)

  const rig: CattleAnimRig = {
    root: g,
    bodyGroup,
    neckPivot,
    headPivot,
    legs,
    ears: [ears[0], ears[1]],
    tailPivot,
  }
  g.userData.rig = rig
  return g
}

// ---------------------------------------------------------------------------
// 4. NILE EGRET (curved S-neck, golden beak, layered wings & flight feathers)
// ---------------------------------------------------------------------------

export function buildDetailedBird(res: EconomyVisualResources): THREE.Group {
  const pal = getAnimalPalette(res)

  const g = new THREE.Group()
  g.name = 'Nile egret - detailed flying bird'

  // Streamlined teardrop wading bird body lofted along Z
  const bodyGeo = buildLoftedAlongZ(res, [
    { pos: -0.22, cy: -0.005, rx: 0.030, ry: 0.028 },
    { pos: -0.14, cy: -0.005, rx: 0.074, ry: 0.072 },
    { pos: -0.02, cy: 0.0, rx: 0.088, ry: 0.076 },
    { pos: 0.11, cy: 0.006, rx: 0.066, ry: 0.054 },
    { pos: 0.175, cy: 0.009, rx: 0.042, ry: 0.032 },
    { pos: 0.225, cy: 0.012, rx: 0.014, ry: 0.011 },
  ], 16)
  addMesh(g, bodyGeo, 'Bird body', pal.plumageMat)
  addSphere(g, pal.sphereGeo, 'Bird breast', pal.plumageMat, [0, -0.006, -0.105], [0.070, 0.068, 0.11])

  // Graceful curved S-neck tapering toward the head
  const neckGeo = buildTaperedTube(res, [
    new THREE.Vector3(0, 0.008, -0.16),
    new THREE.Vector3(0, 0.052, -0.24),
    new THREE.Vector3(0, 0.098, -0.28),
    new THREE.Vector3(0, 0.128, -0.325),
  ], 12, 8, (t) => 0.030 - t * 0.009)
  addMesh(g, neckGeo, 'Bird neck', pal.plumageMat)

  // Sleek head + subtle egret crest plumes
  addSphere(g, pal.sphereGeo, 'Bird head', pal.plumageMat, [0, 0.132, -0.345], [0.044, 0.042, 0.058])
  const crestGeo = buildTaperedTube(res, [
    new THREE.Vector3(0, 0.162, -0.315),
    new THREE.Vector3(0, 0.172, -0.255),
    new THREE.Vector3(0, 0.166, -0.205),
  ], 6, 4, (t) => 0.008 * (1 - t * 0.8))
  addMesh(g, crestGeo, 'Bird crest plume', pal.plumageMat, [0, 0, 0], false)

  // Tapered pointed golden wading beak
  const beakGeo = buildTaperedTube(res, [
    new THREE.Vector3(0, 0.126, -0.388),
    new THREE.Vector3(0, 0.122, -0.455),
    new THREE.Vector3(0, 0.118, -0.525),
  ], 6, 6, (t) => 0.017 * (1 - t * 0.88))
  addMesh(g, beakGeo, 'Bird beak', pal.egretBeakMat)

  for (const sx of [-1, 1] as const) {
    addSphere(g, pal.sphereGeo, sx > 0 ? 'Bird eye' : 'Bird eye far side', pal.eyeDarkMat, [sx * 0.036, 0.144, -0.365], [0.008, 0.009, 0.008], false)
    addSphere(g, pal.sphereGeo, 'Bird eye glint', pal.eyeGlintMat, [sx * 0.040, 0.148, -0.371], [0.0022, 0.0025, 0.002], false)
  }

  // Trailing dark wading legs with splayed toes
  for (const sx of [-1, 1] as const) {
    const legGeo = buildTaperedTube(res, [
      new THREE.Vector3(sx * 0.032, -0.042, 0.11),
      new THREE.Vector3(sx * 0.034, -0.118, 0.23),
      new THREE.Vector3(sx * 0.034, -0.155, 0.365),
    ], 8, 5, (t) => 0.0085 - t * 0.003)
    addMesh(g, legGeo, `Bird leg ${sx < 0 ? 'left' : 'right'}`, pal.egretLegMat)
    for (const spreadX of [-0.022, 0, 0.024] as const) {
      const toeGeo = buildTaperedTube(res, [
        new THREE.Vector3(sx * 0.034, -0.155, 0.365),
        new THREE.Vector3(sx * 0.034 + spreadX, -0.158, 0.415),
      ], 3, 4, () => 0.0035)
      addMesh(g, toeGeo, 'Bird toe', pal.egretLegMat, [0, 0, 0], false)
    }
  }

  // Layered fan tail feathers
  for (let i = 0; i < 5; i += 1) {
    const norm = (i - 2) / 2
    const tf = addMesh(g, pal.tailFeatherGeo, `Bird tail feather ${i + 1}`, i === 2 ? pal.plumageMat : pal.plumageShadowMat, [norm * 0.024, 0.010, 0.195])
    tf.rotation.set(0.06, -Math.PI / 2 - norm * 0.26, 0)
  }

  // Layered arched wings: shoulder covert mantle + 5 coverts + 5 separated tapered flight primaries
  const leftWing = new THREE.Group()
  leftWing.name = 'Bird left wing'
  leftWing.position.set(-0.052, 0.024, -0.01)

  const rightWing = new THREE.Group()
  rightWing.name = 'Bird right wing'
  rightWing.position.set(0.052, 0.024, -0.01)

  for (const side of [-1, 1] as const) {
    const wing = side < 0 ? leftWing : rightWing
    const label = side < 0 ? 'left' : 'right'

    // Subtle arched leading-edge wing arm
    const wingArmGeo = buildTaperedTube(res, [
      new THREE.Vector3(0, 0.006, -0.03),
      new THREE.Vector3(side * 0.14, 0.020, -0.05),
      new THREE.Vector3(side * 0.30, 0.008, -0.01),
    ], 6, 5, (t) => 0.018 * (1 - t * 0.6))
    addMesh(wing, wingArmGeo, `Bird ${label} wing arm`, pal.plumageMat)

    for (let i = 0; i < 5; i += 1) {
      const spread = i / 4
      const covert = addMesh(
        wing,
        pal.covertGeo,
        `Bird ${label} covert ${i + 1}`,
        pal.plumageShadowMat,
        [side * (0.042 + spread * 0.148), 0.010 + Math.sin(spread * Math.PI) * 0.010, -0.038 + spread * 0.018],
      )
      covert.rotation.y = side < 0 ? Math.PI + 0.15 + spread * 0.10 : -(0.15 + spread * 0.10)
      covert.rotation.z = side * (0.04 - spread * 0.06)

      // Individually visible tapered primary flight feathers fanned near the wingtip
      const fanAngle = 0.08 + spread * 0.42
      const primary = addMesh(
        wing,
        pal.featherGeo,
        `Bird ${label} primary ${i + 1}`,
        pal.plumageMat,
        [side * (0.14 + spread * 0.165), 0.004 - spread * 0.008, -0.015 + spread * 0.042],
      )
      primary.rotation.y = side < 0 ? Math.PI + fanAngle : -fanAngle
      primary.rotation.z = side * (0.02 - spread * 0.08)
    }
  }

  g.add(leftWing, rightWing)

  const rig: BirdAnimRig = { root: g, leftWing, rightWing }
  g.userData.rig = rig
  return g
}

// ---------------------------------------------------------------------------
// 5. MARKET BASKET NILE TILAPIA (3 distinct sculpted fish above basket rim)
// ---------------------------------------------------------------------------

export function buildDetailedFishBasket(
  res: EconomyVisualResources,
  buildWickerBasket: (mat: THREE.Material, fillMat?: THREE.Material, radius?: number, height?: number) => THREE.Group,
  radius = 0.36,
  height = 0.34,
): THREE.Group {
  const pal = getAnimalPalette(res)
  const basket = buildWickerBasket(res.mats.wicker, undefined, radius, height)
  basket.name = 'fish-filled wicker basket'

  // Shaded recessed woven liner bed so fish sit visually cradled and elevated above the wicker rim
  const liner = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.89, radius * 0.72, height * 0.10, 12),
    pal.fishLinerMat,
  )
  liner.name = 'basket inner lining'
  liner.position.y = height * 0.66
  liner.receiveShadow = true
  res.geometries.push(liner.geometry)
  basket.add(liner)

  const fishLayout: ReadonlyArray<{
    x: number
    z: number
    yMul: number
    yaw: number
    roll: number
    pitch: number
    size: number
  }> = [
    { x: -0.08, z: -0.19, yMul: 0.90, yaw: -0.14, roll: 0.05, pitch: 0.04, size: 1.00 },
    { x: 0.06, z: 0.00, yMul: 0.96, yaw: 0.56, roll: -0.07, pitch: -0.03, size: 0.95 },
    { x: -0.03, z: 0.18, yMul: 1.02, yaw: -0.58, roll: 0.06, pitch: -0.04, size: 0.92 },
  ]

  fishLayout.forEach((layout, index) => {
    const number = index + 1
    const s = radius * layout.size
    const fishMat = pal.fishMats[index % pal.fishMats.length]

    const fish = new THREE.Group()
    fish.name = `basket fish ${number}`
    fish.position.set(layout.x * radius, height * layout.yMul, layout.z * radius)
    fish.rotation.set(layout.roll, layout.yaw, layout.pitch)

    // Sculpted lateral Nile tilapia body; keeps scale.x > scale.z * 1.5 strictly!
    const body = new THREE.Mesh(pal.fishBodyGeo, fishMat)
    body.name = `basket fish ${number} body`
    body.scale.set(s * 1.56, s * 0.34, s * 0.64)
    body.castShadow = true
    body.receiveShadow = true

    // Snout/mouth detail cleanly tucked at nose tip (+X)
    const snout = new THREE.Mesh(pal.sphereGeo, fishMat)
    snout.name = `basket fish ${number} snout`
    snout.scale.set(s * 0.056, s * 0.052, s * 0.072)
    snout.position.set(s * 0.73, 0, s * 0.018)
    snout.castShadow = true

    // Gill operculum ridge flush along the curved cheek of the head
    const gill = new THREE.Mesh(pal.fishGillGeo, pal.noseWetMat)
    gill.name = `basket fish ${number} gill ridge`
    gill.scale.set(s * 0.94, s * 0.72, s * 0.94)
    gill.position.set(s * 0.36, s * 0.128, s * 0.008)

    // Forked rayed tail fin (-X)
    const tail = new THREE.Mesh(pal.fishTailGeo, pal.fishFinMat)
    tail.name = `basket fish ${number} tail`
    tail.scale.setScalar(s * 0.98)
    tail.position.set(-s * 0.74, 0, 0)
    tail.castShadow = true

    // Spiny dorsal fin tucked along the curved back (-Z)
    const dorsal = new THREE.Mesh(pal.fishDorsalGeo, pal.fishFinMat)
    dorsal.name = `basket fish ${number} dorsal fin`
    dorsal.scale.setScalar(s * 1.12)
    dorsal.position.set(-s * 0.02, 0, -s * 0.25)
    dorsal.castShadow = true

    // Pectoral fin lying flush across the upper flank (+Y)
    const pectoral = new THREE.Mesh(pal.fishPectoralGeo, pal.fishFinMat)
    pectoral.name = `basket fish ${number} pectoral fin`
    pectoral.scale.setScalar(s * 0.82)
    pectoral.position.set(s * 0.24, s * 0.148, s * 0.065)
    pectoral.rotation.y = -0.18
    pectoral.rotation.z = 0.06

    // Pelvic/lower fin & anal fin along belly edge (+Z)
    const lowerFin = new THREE.Mesh(pal.fishLowerFinGeo, pal.fishFinMat)
    lowerFin.name = `basket fish ${number} lower fin`
    lowerFin.scale.setScalar(s * 0.82)
    lowerFin.position.set(s * 0.16, 0, s * 0.26)

    const analFin = new THREE.Mesh(pal.fishAnalFinGeo, pal.fishFinMat)
    analFin.name = `basket fish ${number} anal fin`
    analFin.scale.setScalar(s * 0.80)
    analFin.position.set(-s * 0.27, 0, s * 0.21)

    // Realistic tilapia bronze-ringed dark eyes seated snugly on both flanks
    const eyeRing = new THREE.Mesh(pal.sphereGeo, pal.fishEyeRingMat)
    eyeRing.name = `basket fish ${number} eye ring`
    eyeRing.scale.set(s * 0.038, s * 0.022, s * 0.038)
    eyeRing.position.set(s * 0.495, s * 0.118, -s * 0.042)

    const eye = new THREE.Mesh(pal.sphereGeo, pal.eyeDarkMat)
    eye.name = `basket fish ${number} eye`
    eye.scale.set(s * 0.025, s * 0.024, s * 0.025)
    eye.position.set(s * 0.498, s * 0.125, -s * 0.042)

    const eyeFar = new THREE.Mesh(pal.sphereGeo, pal.eyeDarkMat)
    eyeFar.name = `basket fish ${number} eye far`
    eyeFar.scale.set(s * 0.025, s * 0.024, s * 0.025)
    eyeFar.position.set(s * 0.498, -s * 0.125, -s * 0.042)

    fish.add(body, snout, gill, tail, dorsal, pectoral, lowerFin, analFin, eyeRing, eye, eyeFar)
    basket.add(fish)
  })

  return basket
}
