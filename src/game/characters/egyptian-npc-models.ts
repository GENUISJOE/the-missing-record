import * as THREE from 'three'
import { buildHumanFaceDetails } from './human-face'
import type { EconomyVisualResources, ScribeAnimRig, StewardAnimRig } from '../worlds/economy-visuals'

type SliceSpec = {
  y: number
  rx: number
  rz: number
  ox?: number
  oz?: number
  pleatAmp?: number
  pleatCount?: number
  frontFlat?: number
}

function hash2D(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123
  return n - Math.floor(n)
}

function createNpcCanvasTexture(
  res: EconomyVisualResources,
  width: number,
  height: number,
  colorSpace: THREE.ColorSpace,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture | undefined {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return undefined
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (
    !ctx
    || typeof ctx.fillRect !== 'function'
    || typeof ctx.createLinearGradient !== 'function'
    || typeof ctx.createRadialGradient !== 'function'
    || typeof ctx.bezierCurveTo !== 'function'
    || typeof ctx.ellipse !== 'function'
    || typeof ctx.setLineDash !== 'function'
  ) {
    return undefined
  }
  draw(ctx, width, height)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = colorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  tex.anisotropy = 4
  tex.needsUpdate = true
  res.textures.push(tex)
  return tex
}

function trackGeo<T extends THREE.BufferGeometry>(res: EconomyVisualResources, geo: T): T {
  res.geometries.push(geo)
  return geo
}

function trackMat<T extends THREE.Material>(res: EconomyVisualResources, mat: T): T {
  res.materials.push(mat)
  return mat
}

function stdMat(
  res: EconomyVisualResources,
  params: THREE.MeshStandardMaterialParameters,
): THREE.MeshStandardMaterial {
  const clean: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) clean[key] = value
  }
  return trackMat(res, new THREE.MeshStandardMaterial(clean as THREE.MeshStandardMaterialParameters))
}

function enableShadows(mesh: THREE.Mesh, cast = true, receive = true): THREE.Mesh {
  mesh.castShadow = cast
  mesh.receiveShadow = receive
  return mesh
}

/**
 * Smooth anatomical elliptical loft along Y with optional subtle pleating or front flattening.
 * Keeps triangle counts low for school Chromebooks while eliminating blocky/cylindrical silhouettes.
 */
function buildLoftedForm(
  slices: readonly SliceSpec[],
  radialSegments = 16,
  capBottom = true,
  capTop = true,
): THREE.BufferGeometry {
  const ringCount = slices.length
  const cols = radialSegments + 1
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  const minY = slices[0].y
  const maxY = slices[ringCount - 1].y
  const spanY = Math.max(0.001, maxY - minY)

  for (let i = 0; i < ringCount; i += 1) {
    const s = slices[i]
    const v = (s.y - minY) / spanY
    const ox = s.ox ?? 0
    const oz = s.oz ?? 0
    const pleatAmp = s.pleatAmp ?? 0
    const pleatCount = s.pleatCount ?? 0
    const frontFlat = s.frontFlat ?? 0

    for (let j = 0; j < cols; j += 1) {
      const u = j / radialSegments
      const theta = u * Math.PI * 2
      const cosT = Math.cos(theta)
      const sinT = Math.sin(theta)
      const pleat = pleatAmp > 0 && pleatCount > 0 ? Math.sin(theta * pleatCount) * pleatAmp : 0
      const rx = s.rx + pleat
      let rz = s.rz + pleat
      if (frontFlat > 0 && sinT > 0) {
        rz *= 1 - frontFlat * sinT
      }
      positions.push(ox + cosT * rx, s.y, oz + sinT * rz)
      uvs.push(u, v)
    }
  }

  for (let i = 0; i < ringCount - 1; i += 1) {
    for (let j = 0; j < radialSegments; j += 1) {
      const a = i * cols + j
      const b = a + 1
      const c = (i + 1) * cols + j
      const d = c + 1
      indices.push(a, c, b)
      indices.push(b, c, d)
    }
  }

  if (capBottom) {
    const s = slices[0]
    const centerIdx = positions.length / 3
    positions.push(s.ox ?? 0, s.y, s.oz ?? 0)
    uvs.push(0.5, 0)
    for (let j = 0; j < radialSegments; j += 1) {
      indices.push(centerIdx, j, j + 1)
    }
  }

  if (capTop) {
    const s = slices[ringCount - 1]
    const base = (ringCount - 1) * cols
    const centerIdx = positions.length / 3
    positions.push(s.ox ?? 0, s.y, s.oz ?? 0)
    uvs.push(0.5, 1)
    for (let j = 0; j < radialSegments; j += 1) {
      indices.push(centerIdx, base + j + 1, base + j)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/**
 * Curved draped cloth strip along a vertical Y spine with subtle convex wrap around the body.
 */
function buildCurvedClothPanel(
  widthTop: number,
  widthBottom: number,
  height: number,
  curveDepth: number,
  thickness: number,
  pleatCount: number,
  pleatDepth: number,
  xSegs = 12,
  ySegs = 8,
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(1, height, thickness, xSegs, ySegs, 1)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i += 1) {
    const nx = pos.getX(i) // -0.5..0.5
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const t = 1 - (y + height * 0.5) / height // 0 top -> 1 bottom
    const w = THREE.MathUtils.lerp(widthTop, widthBottom, t)
    const x = nx * w
    const arch = Math.cos(nx * Math.PI) * curveDepth
    const pleat = pleatCount > 0 ? Math.sin(nx * Math.PI * 2 * pleatCount) * pleatDepth * (0.25 + 0.75 * t) : 0
    const flare = t * t * curveDepth * 0.25
    pos.setXYZ(i, x, y, z + arch + pleat + flare)
  }
  geo.computeVertexNormals()
  return geo
}

/**
 * Sculpted ancient Egyptian broad usekh collar draped around neck/shoulders/chest/back.
 * Uses polar UVs so concentric beaded arcs wrap evenly without pinching.
 */
function buildUsekhCollarGeometry(
  innerRx: number,
  innerRz: number,
  outerRx: number,
  outerRz: number,
  innerY: number,
  outerY: number,
  radialSegs = 28,
  ringSegs = 5,
): THREE.BufferGeometry {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const cols = radialSegs + 1

  for (let r = 0; r <= ringSegs; r += 1) {
    const v = r / ringSegs // 0 inner neck -> 1 outer beaded edge
    const rx = THREE.MathUtils.lerp(innerRx, outerRx, v)
    const rz = THREE.MathUtils.lerp(innerRz, outerRz, v)
    const baseSlope = THREE.MathUtils.lerp(innerY, outerY, v * v * 0.45 + v * 0.55)
    for (let j = 0; j <= radialSegs; j += 1) {
      const u = j / radialSegs
      const theta = u * Math.PI * 2
      const cosT = Math.cos(theta)
      const sinT = Math.sin(theta)
      // Dip subtly deeper across chest (+Z) and slightly shallower over shoulders (±X).
      const shoulderLift = Math.pow(Math.abs(cosT), 2.2) * 0.022 * v
      const chestDip = Math.max(0, sinT) * 0.030 * v
      const y = baseSlope + shoulderLift - chestDip
      const x = cosT * rx
      const z = sinT * rz
      positions.push(x, y, z)
      uvs.push(u * 4, v)
    }
  }

  for (let r = 0; r < ringSegs; r += 1) {
    for (let j = 0; j < radialSegs; j += 1) {
      const a = r * cols + j
      const b = a + 1
      const c = (r + 1) * cols + j
      const d = c + 1
      indices.push(a, c, b)
      indices.push(b, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

type EgyptianNpcPalette = {
  scribeSkin: THREE.MeshStandardMaterial
  stewardSkin: THREE.MeshStandardMaterial
  linenPleat: THREE.MeshStandardMaterial
  linenPlain: THREE.MeshStandardMaterial
  lapisFabric: THREE.MeshStandardMaterial
  tealFabric: THREE.MeshStandardMaterial
  crimsonTrim: THREE.MeshStandardMaterial
  wigMat: THREE.MeshStandardMaterial
  usekhScribe: THREE.MeshStandardMaterial
  usekhSteward: THREE.MeshStandardMaterial
  goldMat: THREE.MeshStandardMaterial
  bronzeMat: THREE.MeshStandardMaterial
  leatherMat: THREE.MeshStandardMaterial
  paletteWood: THREE.MeshStandardMaterial
  inkRed: THREE.MeshStandardMaterial
  inkBlack: THREE.MeshStandardMaterial
  reedMat: THREE.MeshStandardMaterial
  eyeWhite: THREE.MeshStandardMaterial
  lipMat: THREE.MeshStandardMaterial
  staffWood: THREE.MeshStandardMaterial
  matReed: THREE.MeshStandardMaterial
  scrollGeo: THREE.BufferGeometry
  limbShared: {
    fingerSeg: THREE.BufferGeometry
    toeGeo: THREE.BufferGeometry
    nostrilGeo: THREE.BufferGeometry
    earRimGeo: THREE.BufferGeometry
    sandalSoleGeo: THREE.BufferGeometry
  }
}

const paletteCache = new WeakMap<EconomyVisualResources, EgyptianNpcPalette>()

function getEgyptianNpcPalette(res: EconomyVisualResources): EgyptianNpcPalette {
  const existing = paletteCache.get(res)
  if (existing) return existing

  const makeSkinPair = (baseHex: string, warmRgb: string, lightRgb: string, seed: number) => {
    const map = createNpcCanvasTexture(res, 256, 256, THREE.SRGBColorSpace, (ctx, w, h) => {
      ctx.fillStyle = baseHex
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 420; i += 1) {
        const x = hash2D(i, 1, seed) * w
        const y = hash2D(i, 2, seed) * h
        const r = 4 + hash2D(i, 3, seed) * 18
        ctx.fillStyle = hash2D(i, 4, seed) > 0.45 ? warmRgb : lightRgb
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fill()
      }
      for (let i = 0; i < 1600; i += 1) {
        const x = hash2D(i, 5, seed + 4) * w
        const y = hash2D(i, 6, seed + 4) * h
        ctx.fillStyle = hash2D(i, 7, seed + 4) > 0.5 ? 'rgba(92,48,28,0.10)' : 'rgba(232,188,148,0.08)'
        ctx.fillRect(x, y, 1.5, 1.5)
      }
    })
    return map
  }

  const skinBump = createNpcCanvasTexture(res, 256, 256, THREE.NoColorSpace, (ctx, w, h) => {
    ctx.fillStyle = '#808080'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 2000; i += 1) {
      const x = hash2D(i, 1, 14) * w
      const y = hash2D(i, 2, 14) * h
      const v = Math.floor(110 + hash2D(i, 3, 14) * 38)
      ctx.fillStyle = `rgb(${v},${v},${v})`
      ctx.fillRect(x, y, 2, 2)
    }
  })

  const skinRoughness = createNpcCanvasTexture(res, 256, 256, THREE.NoColorSpace, (ctx, w, h) => {
    ctx.fillStyle = '#a8a8a8'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 420; i += 1) {
      const x = hash2D(i, 1, 19) * w
      const y = hash2D(i, 2, 19) * h
      const r = 4 + hash2D(i, 3, 19) * 14
      const v = Math.floor(148 + hash2D(i, 4, 19) * 42)
      ctx.fillStyle = `rgba(${v},${v},${v},0.35)`
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
  })

  const makeFabric = (
    baseHex: string,
    lightStripe: string,
    darkStripe: string,
    pleatDensity: number,
    seed: number,
    borderColor?: string,
    goldStitch?: string,
  ) => {
    const map = createNpcCanvasTexture(res, 256, 256, THREE.SRGBColorSpace, (ctx, w, h) => {
      ctx.fillStyle = baseHex
      ctx.fillRect(0, 0, w, h)
      // Fine flax warp & weft weave
      for (let y = 0; y < h; y += 4) {
        ctx.fillStyle = (y / 4) % 2 === 0 ? lightStripe : darkStripe
        ctx.fillRect(0, y, w, 1.5)
      }
      for (let x = 0; x < w; x += 4) {
        ctx.fillStyle = (x / 4) % 2 === 0 ? darkStripe : lightStripe
        ctx.fillRect(x, 0, 1.5, h)
      }
      // Vertical accordion pleat shading
      if (pleatDensity > 0) {
        const pw = w / pleatDensity
        for (let i = 0; i < pleatDensity; i += 1) {
          const x0 = i * pw
          const g = ctx.createLinearGradient(x0, 0, x0 + pw, 0)
          g.addColorStop(0, 'rgba(30,22,14,0.18)')
          g.addColorStop(0.28, 'rgba(255,248,236,0.14)')
          g.addColorStop(0.62, 'rgba(255,248,236,0.03)')
          g.addColorStop(1, 'rgba(28,20,12,0.20)')
          ctx.fillStyle = g
          ctx.fillRect(x0, 0, pw + 0.5, h)
        }
      }
      // Natural cloth wear variation
      for (let i = 0; i < 45; i += 1) {
        const px = hash2D(i, 1, seed) * w
        const py = hash2D(i, 2, seed) * h
        ctx.fillStyle = hash2D(i, 3, seed) > 0.5 ? 'rgba(255,246,228,0.04)' : 'rgba(20,14,10,0.05)'
        ctx.beginPath()
        ctx.ellipse(px, py, 12 + hash2D(i, 4, seed) * 24, 18 + hash2D(i, 5, seed) * 32, 0, 0, Math.PI * 2)
        ctx.fill()
      }
      if (borderColor) {
        ctx.fillStyle = borderColor
        ctx.fillRect(0, h - 22, w, 22)
      }
      if (goldStitch) {
        ctx.strokeStyle = goldStitch
        ctx.lineWidth = 2
        ctx.setLineDash([6, 4])
        ctx.beginPath()
        ctx.moveTo(0, h - 26)
        ctx.lineTo(w, h - 26)
        ctx.stroke()
        ctx.setLineDash([])
      }
    })

    const bump = createNpcCanvasTexture(res, 256, 256, THREE.NoColorSpace, (ctx, w, h) => {
      ctx.fillStyle = '#808080'
      ctx.fillRect(0, 0, w, h)
      if (pleatDensity > 0) {
        const pw = w / pleatDensity
        for (let i = 0; i < pleatDensity; i += 1) {
          const x0 = i * pw
          const g = ctx.createLinearGradient(x0, 0, x0 + pw, 0)
          g.addColorStop(0, '#5a5a5a')
          g.addColorStop(0.45, '#b2b2b2')
          g.addColorStop(1, '#5a5a5a')
          ctx.fillStyle = g
          ctx.fillRect(x0, 0, pw + 0.5, h)
        }
      }
      for (let y = 0; y < h; y += 4) {
        ctx.fillStyle = (y / 4) % 2 === 0 ? 'rgba(165,165,165,0.28)' : 'rgba(95,95,95,0.28)'
        ctx.fillRect(0, y, w, 1.5)
      }
    })
    return { map, bump }
  }

  // Braided ancient Egyptian ceremonial wig texture (horizontal echeloned rows + vertical strands)
  const wigMap = createNpcCanvasTexture(res, 256, 256, THREE.SRGBColorSpace, (ctx, w, h) => {
    ctx.fillStyle = '#17120f'
    ctx.fillRect(0, 0, w, h)
    const braidCols = 32
    const bw = w / braidCols
    for (let c = 0; c < braidCols; c += 1) {
      const bx = c * bw
      const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0)
      grad.addColorStop(0, '#0b0908')
      grad.addColorStop(0.45, '#2a221d')
      grad.addColorStop(0.75, '#1b1512')
      grad.addColorStop(1, '#090706')
      ctx.fillStyle = grad
      ctx.fillRect(bx, 0, bw + 0.5, h)
      // Fine twist notches down each braid
      const rowStep = 10
      for (let y = (c % 2) * 5; y < h; y += rowStep) {
        ctx.fillStyle = 'rgba(0,0,0,0.52)'
        ctx.fillRect(bx, y, bw, 2)
        ctx.fillStyle = 'rgba(95,78,62,0.26)'
        ctx.fillRect(bx + 1, y + 2, bw - 2, 2.5)
      }
    }
    // Horizontal echeloned tier shadows typical of Middle/New Kingdom wigs
    for (let t = 1; t < 7; t += 1) {
      const ty = (t / 7) * h
      ctx.fillStyle = 'rgba(8,6,5,0.45)'
      ctx.fillRect(0, ty, w, 4)
    }
  }, 1.5, 1)

  const wigBump = createNpcCanvasTexture(res, 256, 256, THREE.NoColorSpace, (ctx, w, h) => {
    ctx.fillStyle = '#707070'
    ctx.fillRect(0, 0, w, h)
    const braidCols = 32
    const bw = w / braidCols
    for (let c = 0; c < braidCols; c += 1) {
      const bx = c * bw
      const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0)
      grad.addColorStop(0, '#303030')
      grad.addColorStop(0.5, '#d6d6d6')
      grad.addColorStop(1, '#303030')
      ctx.fillStyle = grad
      ctx.fillRect(bx, 0, bw + 0.5, h)
      for (let y = (c % 2) * 5; y < h; y += 10) {
        ctx.fillStyle = '#252525'
        ctx.fillRect(bx, y, bw, 2)
      }
    }
  }, 1.5, 1)

  const makeUsekhTex = (bands: readonly string[]) => {
    return createNpcCanvasTexture(res, 256, 128, THREE.SRGBColorSpace, (ctx, w, h) => {
      ctx.fillStyle = '#c89b3c'
      ctx.fillRect(0, 0, w, h)
      const bandH = h / bands.length
      bands.forEach((col, i) => {
        const y0 = i * bandH
        ctx.fillStyle = col
        ctx.fillRect(0, y0, w, bandH - 2)
        // Gold bead divider lines
        ctx.fillStyle = '#3b2410'
        ctx.fillRect(0, y0 + bandH - 2, w, 2)
        const beadCount = i === bands.length - 1 ? 18 : 26
        const bw = w / beadCount
        for (let b = 0; b < beadCount; b += 1) {
          const bx = b * bw
          ctx.fillStyle = 'rgba(255,244,200,0.22)'
          ctx.fillRect(bx + 2, y0 + 2, bw * 0.45, bandH - 6)
          ctx.fillStyle = 'rgba(20,12,6,0.48)'
          ctx.fillRect(bx, y0, 1.5, bandH)
        }
      })
      // Outer teardrop lotus pendants along bottom rim
      const dropW = w / 16
      for (let d = 0; d < 16; d += 1) {
        const cx = d * dropW + dropW * 0.5
        ctx.fillStyle = d % 2 === 0 ? '#1d4c86' : '#a83422'
        ctx.beginPath()
        ctx.ellipse(cx, h - 7, dropW * 0.28, 7, 0, 0, Math.PI * 2)
        ctx.fill()
      }
    })
  }

  const usekhBump = createNpcCanvasTexture(res, 256, 128, THREE.NoColorSpace, (ctx, w, h) => {
    ctx.fillStyle = '#686868'
    ctx.fillRect(0, 0, w, h)
    const rows = 6
    const bandH = h / rows
    for (let i = 0; i < rows; i += 1) {
      const y0 = i * bandH
      ctx.fillStyle = '#d4d4d4'
      ctx.fillRect(0, y0 + 2, w, bandH - 5)
      ctx.fillStyle = '#282828'
      ctx.fillRect(0, y0 + bandH - 2, w, 2)
      const beadCount = 26
      const bw = w / beadCount
      for (let b = 0; b < beadCount; b += 1) {
        ctx.fillStyle = '#383838'
        ctx.fillRect(b * bw, y0, 2, bandH)
      }
    }
  })

  const leatherMap = createNpcCanvasTexture(res, 128, 128, THREE.SRGBColorSpace, (ctx, w, h) => {
    ctx.fillStyle = '#4a2f1e'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 320; i += 1) {
      const x = hash2D(i, 1, 77) * w
      const y = hash2D(i, 2, 77) * h
      ctx.fillStyle = hash2D(i, 3, 77) > 0.45 ? 'rgba(98,64,40,0.22)' : 'rgba(26,14,8,0.24)'
      ctx.beginPath()
      ctx.arc(x, y, 1.5 + hash2D(i, 4, 77) * 3.5, 0, Math.PI * 2)
      ctx.fill()
    }
  })

  const leatherBump = createNpcCanvasTexture(res, 128, 128, THREE.NoColorSpace, (ctx, w, h) => {
    ctx.fillStyle = '#7c7c7c'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 360; i += 1) {
      const x = hash2D(i, 1, 79) * w
      const y = hash2D(i, 2, 79) * h
      const v = Math.floor(88 + hash2D(i, 3, 79) * 80)
      ctx.fillStyle = `rgb(${v},${v},${v})`
      ctx.beginPath()
      ctx.arc(x, y, 1.4 + hash2D(i, 4, 79) * 3.2, 0, Math.PI * 2)
      ctx.fill()
    }
  })

  const scribeSkinTex = makeSkinPair('#bc7e54', 'rgba(165,92,58,0.08)', 'rgba(232,188,148,0.065)', 11)
  const stewardSkinTex = makeSkinPair('#ab6e45', 'rgba(142,76,44,0.09)', 'rgba(218,168,128,0.06)', 27)
  const linenPleatPair = makeFabric('#f1ead9', 'rgba(255,252,244,0.12)', 'rgba(142,126,102,0.10)', 18, 33)
  const linenPlainPair = makeFabric('#efe6d2', 'rgba(255,250,238,0.09)', 'rgba(138,122,96,0.09)', 6, 37)
  const lapisPair = makeFabric('#1f4587', 'rgba(72,118,196,0.11)', 'rgba(12,26,58,0.16)', 8, 41, '#d3a241', 'rgba(244,210,126,0.65)')
  const tealPair = makeFabric('#165462', 'rgba(54,132,148,0.11)', 'rgba(10,40,48,0.16)', 10, 49)
  const crimsonPair = makeFabric('#8a3324', 'rgba(182,84,58,0.12)', 'rgba(52,16,10,0.16)', 0, 53, '#c8963e', 'rgba(238,200,118,0.60)')

  const usekhScribeTex = makeUsekhTex(['#d9ab4c', '#1e4a8c', '#3d9996', '#d9ab4c', '#efe4c8', '#1e4a8c'])
  const usekhStewardTex = makeUsekhTex(['#d9ab4c', '#923523', '#1c6d7a', '#d9ab4c', '#e6d8b6', '#923523'])

  const palette: EgyptianNpcPalette = {
    scribeSkin: stdMat(res, {
      color: '#f7efe6',
      map: scribeSkinTex,
      bumpMap: skinBump,
      bumpScale: 0.0025,
      roughnessMap: skinRoughness,
      roughness: 0.64,
      metalness: 0.02,
    }),
    stewardSkin: stdMat(res, {
      color: '#f4e8db',
      map: stewardSkinTex,
      bumpMap: skinBump,
      bumpScale: 0.003,
      roughnessMap: skinRoughness,
      roughness: 0.68,
      metalness: 0.02,
    }),
    linenPleat: stdMat(res, {
      color: '#faf6ec',
      map: linenPleatPair.map,
      bumpMap: linenPleatPair.bump,
      bumpScale: 0.008,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
    linenPlain: stdMat(res, {
      color: '#f6efe0',
      map: linenPlainPair.map,
      bumpMap: linenPlainPair.bump,
      bumpScale: 0.005,
      roughness: 0.86,
      metalness: 0.0,
    }),
    lapisFabric: stdMat(res, {
      color: '#ffffff',
      map: lapisPair.map,
      bumpMap: lapisPair.bump,
      bumpScale: 0.007,
      roughness: 0.78,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
    tealFabric: stdMat(res, {
      color: '#ffffff',
      map: tealPair.map,
      bumpMap: tealPair.bump,
      bumpScale: 0.008,
      roughness: 0.80,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
    crimsonTrim: stdMat(res, {
      color: '#ffffff',
      map: crimsonPair.map,
      bumpMap: crimsonPair.bump,
      bumpScale: 0.006,
      roughness: 0.76,
      metalness: 0.06,
      side: THREE.DoubleSide,
    }),
    wigMat: stdMat(res, {
      color: '#ffffff',
      map: wigMap,
      bumpMap: wigBump,
      bumpScale: 0.012,
      roughness: 0.56,
      metalness: 0.06,
    }),
    usekhScribe: stdMat(res, {
      color: '#ffffff',
      map: usekhScribeTex,
      bumpMap: usekhBump,
      bumpScale: 0.010,
      roughness: 0.36,
      metalness: 0.38,
      side: THREE.DoubleSide,
    }),
    usekhSteward: stdMat(res, {
      color: '#ffffff',
      map: usekhStewardTex,
      bumpMap: usekhBump,
      bumpScale: 0.010,
      roughness: 0.36,
      metalness: 0.38,
      side: THREE.DoubleSide,
    }),
    goldMat: stdMat(res, {
      color: '#e5b858',
      roughness: 0.28,
      metalness: 0.88,
    }),
    bronzeMat: stdMat(res, {
      color: '#a3723b',
      roughness: 0.38,
      metalness: 0.78,
    }),
    leatherMat: stdMat(res, {
      color: '#ffffff',
      map: leatherMap,
      bumpMap: leatherBump,
      bumpScale: 0.006,
      roughness: 0.72,
      metalness: 0.04,
    }),
    paletteWood: res.mats.wood,
    inkRed: stdMat(res, { color: '#9c2c1e', roughness: 0.65, metalness: 0.0 }),
    inkBlack: stdMat(res, { color: '#1b1816', roughness: 0.65, metalness: 0.0 }),
    reedMat: stdMat(res, { color: '#d9b560', roughness: 0.74, metalness: 0.0 }),
    eyeWhite: stdMat(res, { color: '#f1ece2', roughness: 0.22, metalness: 0.0 }),
    lipMat: stdMat(res, { color: '#935241', roughness: 0.56, metalness: 0.0 }),
    staffWood: res.mats.woodDark,
    matReed: res.mats.thatch,
    scrollGeo: trackGeo(res, new THREE.CylinderGeometry(0.018, 0.018, 0.22, 10)),
    limbShared: {
      fingerSeg: trackGeo(res, new THREE.CapsuleGeometry(0.0072, 0.024, 2, 5)),
      toeGeo: trackGeo(res, new THREE.CapsuleGeometry(0.0082, 0.018, 2, 5)),
      nostrilGeo: trackGeo(res, new THREE.SphereGeometry(0.0055, 6, 5)),
      earRimGeo: trackGeo(res, new THREE.TorusGeometry(0.016, 0.0045, 5, 10, Math.PI * 1.45)),
      sandalSoleGeo: trackGeo(res, buildLoftedForm([
        { y: 0, rx: 0.044, rz: 0.118, oz: 0.018 },
        { y: 0.018, rx: 0.048, rz: 0.124, oz: 0.018 },
      ], 14, true, true)),
    },
  }

  paletteCache.set(res, palette)
  return palette
}

/**
 * Sculpted ancient Egyptian head precisely calibrated to `buildHumanFaceDetails()` local coordinates
 * so eyes, pupils, lids, brows, nose, ears, and lips remain aligned and readable.
 */
function buildSculptedEgyptianHead(
  res: EconomyVisualResources,
  pal: EgyptianNpcPalette,
  skinMat: THREE.MeshStandardMaterial,
  variant: 'scribe' | 'steward',
): THREE.Group {
  const headGroup = new THREE.Group()
  headGroup.name = `${variant} sculpted head`

  const jawWidth = variant === 'steward' ? 0.094 : 0.088
  const headGeo = trackGeo(res, buildLoftedForm([
    { y: 0.002, rx: 0.046, rz: 0.066, oz: 0.058 },
    { y: 0.028, rx: jawWidth, rz: 0.104, oz: 0.036 },
    { y: 0.056, rx: 0.108, rz: 0.124, oz: 0.018 },
    { y: 0.092, rx: 0.122, rz: 0.130, oz: 0.008 },
    { y: 0.135, rx: 0.124, rz: 0.126, oz: 0.008, frontFlat: 0.04 },
    { y: 0.172, rx: 0.125, rz: 0.131, oz: 0.009 },
    { y: 0.214, rx: 0.124, rz: 0.134, oz: -0.002 },
    { y: 0.248, rx: 0.098, rz: 0.112, oz: -0.008 },
    { y: 0.272, rx: 0.046, rz: 0.054, oz: -0.010 },
  ], 18, true, true))
  const cranium = enableShadows(new THREE.Mesh(headGeo, skinMat), true, true)
  cranium.name = `${variant} cranium and jaw`
  headGroup.add(cranium)

  // Subtle cheekbone fullness blended softly inside the skull plane (no protruding cheek bumps)
  const cheekGeo = trackGeo(res, new THREE.SphereGeometry(0.032, 8, 6))
  for (const sx of [-1, 1]) {
    const cheek = enableShadows(new THREE.Mesh(cheekGeo, skinMat), false, true)
    cheek.position.set(sx * 0.068, 0.098, 0.080)
    cheek.scale.set(1.25, 0.85, 0.58)
    headGroup.add(cheek)
  }

  // Sculpted nasal bridge blending brow down to Face nose
  const bridgeGeo = trackGeo(res, buildLoftedForm([
    { y: 0.092, rx: 0.014, rz: 0.022, oz: 0.004 },
    { y: 0.124, rx: 0.011, rz: 0.017, oz: 0.000 },
    { y: 0.156, rx: 0.016, rz: 0.015, oz: -0.006 },
  ], 8, true, true))
  const bridge = enableShadows(new THREE.Mesh(bridgeGeo, skinMat), false, true)
  bridge.name = `${variant} nasal bridge`
  bridge.position.set(0, 0, 0.136)
  headGroup.add(bridge)

  for (const sx of [-1, 1]) {
    const nostril = enableShadows(new THREE.Mesh(pal.limbShared.nostrilGeo, skinMat), false, true)
    nostril.position.set(sx * 0.011, 0.084, 0.145)
    nostril.scale.set(1.0, 0.75, 1.15)
    headGroup.add(nostril)

    // Outer helix ear rim framing Face ears
    const earRim = enableShadows(new THREE.Mesh(pal.limbShared.earRimGeo, skinMat), false, true)
    earRim.position.set(sx * 0.133, 0.078, 0.002)
    earRim.rotation.set(0, sx * (Math.PI * 0.44), sx * -0.45)
    headGroup.add(earRim)
  }

  // Neck muscle base with sternocleidomastoid fullness sitting smoothly inside the collar
  const neckGeo = trackGeo(res, buildLoftedForm([
    { y: -0.078, rx: 0.068, rz: 0.070, oz: -0.006 },
    { y: -0.032, rx: 0.056, rz: 0.058, oz: -0.002 },
    { y: 0.012, rx: 0.053, rz: 0.056, oz: 0.004 },
    { y: 0.044, rx: 0.058, rz: 0.062, oz: 0.010 },
  ], 12, false, true))
  const neck = enableShadows(new THREE.Mesh(neckGeo, skinMat), true, true)
  neck.name = `${variant} neck`
  headGroup.add(neck)

  // Preserve the shared instanced face feature rig required by character-visuals tests
  const face = buildHumanFaceDetails({
    skin: skinMat,
    eyeWhite: pal.eyeWhite,
    dark: res.mats.hairDark,
    lip: pal.lipMat,
  })
  headGroup.add(face)

  // Subtle sculpted Egyptian braided wig
  const wigGroup = buildEgyptianWig(res, pal, variant)
  headGroup.add(wigGroup)

  return headGroup
}

function buildEgyptianWig(
  res: EconomyVisualResources,
  pal: EgyptianNpcPalette,
  variant: 'scribe' | 'steward',
): THREE.Group {
  const wig = new THREE.Group()
  wig.name = `${variant} braided Egyptian wig`

  // Fitted dome cap seated cleanly over the upper cranium & forehead (above brow line)
  const capGeo = trackGeo(res, new THREE.SphereGeometry(0.146, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.43))
  const cap = enableShadows(new THREE.Mesh(capGeo, pal.wigMat), true, true)
  cap.position.set(0, 0.145, -0.004)
  cap.scale.set(0.99, 1.04, 1.06)
  wig.add(cap)

  const sideLen = variant === 'steward' ? 0.31 : 0.25
  const sideBottomFlare = variant === 'steward' ? 0.095 : 0.088
  const sidePanelGeo = trackGeo(res, buildLoftedForm([
    { y: -sideLen * 0.52, rx: 0.046, rz: sideBottomFlare, ox: 0, oz: -0.016 },
    { y: -sideLen * 0.18, rx: 0.044, rz: sideBottomFlare * 0.94, ox: 0, oz: -0.012 },
    { y: sideLen * 0.18, rx: 0.040, rz: sideBottomFlare * 0.88, ox: 0, oz: -0.008 },
    { y: sideLen * 0.48, rx: 0.032, rz: sideBottomFlare * 0.78, ox: 0, oz: -0.004 },
  ], 10, true, true))

  for (const sx of [-1, 1]) {
    const lappet = enableShadows(new THREE.Mesh(sidePanelGeo, pal.wigMat), true, true)
    lappet.position.set(sx * 0.118, variant === 'steward' ? 0.01 : 0.048, -0.016)
    lappet.rotation.z = sx * -0.14
    wig.add(lappet)

    // Delicate front braided strand framing the temples for realism
    const strandCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * 0.092, 0.180, 0.082),
      new THREE.Vector3(sx * 0.112, 0.115, 0.072),
      new THREE.Vector3(sx * 0.122, variant === 'steward' ? -0.05 : 0.01, 0.054),
      new THREE.Vector3(sx * 0.116, variant === 'steward' ? -0.125 : -0.045, 0.044),
    ])
    const strand = enableShadows(
      new THREE.Mesh(trackGeo(res, new THREE.TubeGeometry(strandCurve, 8, 0.014, 6, false)), pal.wigMat),
      false,
      true,
    )
    wig.add(strand)
  }

  // Contoured back curtain tapering down the neck/upper back
  const backH = variant === 'steward' ? 0.30 : 0.24
  const backGeo = trackGeo(res, buildLoftedForm([
    { y: -backH * 0.5, rx: 0.132, rz: 0.046, oz: -0.010 },
    { y: 0, rx: 0.134, rz: 0.056, oz: -0.006 },
    { y: backH * 0.48, rx: 0.116, rz: 0.058, oz: 0.004 },
  ], 14, true, true))
  const backCurtain = enableShadows(new THREE.Mesh(backGeo, pal.wigMat), true, true)
  backCurtain.position.set(0, variant === 'steward' ? 0.025 : 0.06, -0.096)
  wig.add(backCurtain)

  // Subtle gold fillet headband with non-royal central rosette clasp
  const filletGeo = trackGeo(res, new THREE.TorusGeometry(0.138, 0.0105, 8, 28))
  const fillet = enableShadows(new THREE.Mesh(filletGeo, pal.goldMat), false, true)
  fillet.rotation.set(Math.PI / 2 - 0.10, 0, 0)
  fillet.position.set(0, 0.194, 0.004)
  fillet.scale.set(0.95, 1.03, 1.0)
  wig.add(fillet)

  const claspGeo = trackGeo(res, new THREE.CylinderGeometry(0.015, 0.016, 0.012, 8))
  const clasp = enableShadows(new THREE.Mesh(claspGeo, pal.goldMat), false, true)
  clasp.rotation.x = Math.PI / 2
  clasp.position.set(0, 0.184, 0.146)
  wig.add(clasp)

  const jewelMat = variant === 'scribe' ? res.mats.lapis : pal.crimsonTrim
  const jewel = new THREE.Mesh(trackGeo(res, new THREE.SphereGeometry(0.0075, 8, 6)), jewelMat)
  jewel.position.set(0, 0.184, 0.152)
  wig.add(jewel)

  return wig
}

/**
 * Sculpted bare Egyptian foot + ankle + oiled-leather strapped sandal flush at y = 0.04 (mat top).
 */
function buildLegAndSandal(
  res: EconomyVisualResources,
  pal: EgyptianNpcPalette,
  skinMat: THREE.MeshStandardMaterial,
  side: -1 | 1,
  label: string,
): THREE.Group {
  const leg = new THREE.Group()
  leg.name = `${label} leg ${side < 0 ? 'left' : 'right'}`

  // Anatomical calf tapering to knee and ankle (seated on top of sandal sole at y = 0.06)
  const legGeo = trackGeo(res, buildLoftedForm([
    { y: 0.065, rx: 0.036, rz: 0.040, oz: -0.006 },
    { y: 0.13, rx: 0.040, rz: 0.044, oz: -0.004 },
    { y: 0.25, rx: 0.056, rz: 0.060, oz: -0.012 },
    { y: 0.36, rx: 0.058, rz: 0.062, oz: -0.008 },
    { y: 0.46, rx: 0.053, rz: 0.056, oz: 0.002 },
    { y: 0.54, rx: 0.062, rz: 0.064, oz: 0.002 },
  ], 12, false, true))
  const calf = enableShadows(new THREE.Mesh(legGeo, skinMat), true, true)
  leg.add(calf)

  // Sandal sole sitting flush on top of reed mat (y = 0.04)
  const sole = enableShadows(new THREE.Mesh(pal.limbShared.sandalSoleGeo, pal.leatherMat), true, true)
  sole.position.set(0, 0.04, 0.022)
  leg.add(sole)

  // Sculpted bare foot arch + heel
  const footGeo = trackGeo(res, buildLoftedForm([
    { y: 0.056, rx: 0.038, rz: 0.104, oz: 0.028 },
    { y: 0.082, rx: 0.034, rz: 0.086, oz: 0.014 },
    { y: 0.104, rx: 0.032, rz: 0.046, oz: -0.004 },
  ], 12, true, true))
  const foot = enableShadows(new THREE.Mesh(footGeo, skinMat), true, true)
  foot.position.set(0, 0, 0.012)
  leg.add(foot)

  // Five subtle toes aligned along the rounded forefoot edge
  const toeOffsets = [
    [-0.026 * side, 0.006, 0.128, 1.15],
    [-0.011 * side, 0.004, 0.132, 1.00],
    [0.003 * side, 0.003, 0.128, 0.92],
    [0.016 * side, 0.002, 0.121, 0.84],
    [0.027 * side, 0.000, 0.111, 0.72],
  ] as const
  for (const [tx, ty, tz, sc] of toeOffsets) {
    const toe = enableShadows(new THREE.Mesh(pal.limbShared.toeGeo, skinMat), false, true)
    toe.position.set(tx, 0.066 + ty, tz)
    toe.rotation.x = Math.PI / 2 - 0.12
    toe.scale.set(sc, sc * 0.85, sc)
    leg.add(toe)
  }

  // Leather sandal Y-strap, instep strap, and heel wrap
  const strapCurveL = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.042, 0.056, -0.012),
    new THREE.Vector3(-0.036, 0.106, 0.036),
    new THREE.Vector3(0, 0.092, 0.092),
    new THREE.Vector3(-0.004 * side, 0.058, 0.122),
  ])
  const strapCurveR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.042, 0.056, -0.012),
    new THREE.Vector3(0.036, 0.106, 0.036),
    new THREE.Vector3(0, 0.092, 0.092),
  ])
  const strapGeoL = trackGeo(res, new THREE.TubeGeometry(strapCurveL, 8, 0.0055, 5, false))
  const strapGeoR = trackGeo(res, new THREE.TubeGeometry(strapCurveR, 6, 0.0055, 5, false))
  leg.add(
    enableShadows(new THREE.Mesh(strapGeoL, pal.leatherMat), false, true),
    enableShadows(new THREE.Mesh(strapGeoR, pal.leatherMat), false, true),
  )

  const ankleStrap = enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.042, 0.0055, 5, 14)), pal.leatherMat),
    false,
    true,
  )
  ankleStrap.rotation.x = Math.PI / 2 + 0.12
  ankleStrap.position.set(0, 0.102, -0.004)
  leg.add(ankleStrap)

  leg.position.set(side * 0.115, 0, 0)
  return leg
}

/**
 * Articulated hand with sculpted palm, thenar pad, 4 curled fingers, and opposed thumb.
 */
function buildArticulatedHand(
  res: EconomyVisualResources,
  pal: EgyptianNpcPalette,
  skinMat: THREE.MeshStandardMaterial,
  side: -1 | 1,
  curl: number,
  name: string,
): THREE.Group {
  const hand = new THREE.Group()
  hand.name = name

  const palmGeo = trackGeo(res, buildLoftedForm([
    { y: -0.010, rx: 0.028, rz: 0.014, oz: 0 },
    { y: 0.024, rx: 0.035, rz: 0.015, oz: 0.002 },
    { y: 0.056, rx: 0.032, rz: 0.012, oz: 0.001 },
  ], 10, true, true))
  const palm = enableShadows(new THREE.Mesh(palmGeo, skinMat), false, true)
  hand.add(palm)

  const fingerXs = [-0.024, -0.008, 0.008, 0.023]
  const fingerLens = [0.88, 1.0, 0.94, 0.78]
  fingerXs.forEach((fx, idx) => {
    const fGroup = new THREE.Group()
    fGroup.position.set(fx * side, 0.055, 0)
    fGroup.rotation.x = curl + idx * 0.05
    const seg1 = enableShadows(new THREE.Mesh(pal.limbShared.fingerSeg, skinMat), false, true)
    seg1.scale.set(0.95, fingerLens[idx], 0.9)
    seg1.position.y = 0.016 * fingerLens[idx]
    fGroup.add(seg1)

    const seg2 = enableShadows(new THREE.Mesh(pal.limbShared.fingerSeg, skinMat), false, true)
    seg2.scale.set(0.84, fingerLens[idx] * 0.8, 0.82)
    seg2.position.set(0, 0.034 * fingerLens[idx], 0.010)
    seg2.rotation.x = 0.65 + curl * 0.6
    fGroup.add(seg2)

    hand.add(fGroup)
  })

  // Opposed thumb
  const thumb = new THREE.Group()
  thumb.position.set(-0.031 * side, 0.020, 0.011)
  thumb.rotation.set(0.45 + curl * 0.4, 0, side * 0.62)
  const thumbMesh = enableShadows(new THREE.Mesh(pal.limbShared.fingerSeg, skinMat), false, true)
  thumbMesh.scale.set(1.12, 0.92, 1.05)
  thumbMesh.position.y = 0.016
  thumb.add(thumbMesh)
  hand.add(thumb)

  return hand
}

/**
 * Curved forearm connecting elbow to wrist without abrupt sphere gaps.
 */
function buildSculptedArmSegment(
  res: EconomyVisualResources,
  material: THREE.Material,
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  rTop: number,
  rBot: number,
  name: string,
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(p1, p0)
  const len = dir.length()
  const geo = trackGeo(res, new THREE.CylinderGeometry(rTop, rBot, len, 10, 2))
  // Slight muscular swelling in the middle third
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i += 1) {
    const y = pos.getY(i)
    const u = (y + len * 0.5) / len
    const swell = 1 + Math.sin(u * Math.PI) * 0.14
    pos.setX(i, pos.getX(i) * swell)
    pos.setZ(i, pos.getZ(i) * swell)
  }
  geo.computeVertexNormals()
  const mesh = enableShadows(new THREE.Mesh(geo, material), true, true)
  mesh.name = name
  mesh.position.copy(p0).addScaledVector(dir, 0.5)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.clone().normalize())
  return mesh
}

export function buildDetailedScribe(res: EconomyVisualResources): THREE.Group {
  const pal = getEgyptianNpcPalette(res)
  const g = new THREE.Group()
  g.name = 'village scribe NPC'

  // Woven reed standing mat anchored flush at NPC origin
  const matMesh = enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.62, 0.64, 0.04, 18)), pal.matReed),
    false,
    true,
  )
  matMesh.position.y = 0.02
  g.add(matMesh)

  // Bare sculpted legs & leather sandals
  g.add(
    buildLegAndSandal(res, pal, pal.scribeSkin, -1, 'scribe'),
    buildLegAndSandal(res, pal, pal.scribeSkin, 1, 'scribe'),
  )

  // Pleated white Egyptian shendyt kilt with wrap flare
  const kiltGeo = trackGeo(res, buildLoftedForm([
    { y: 0.49, rx: 0.246, rz: 0.194, pleatAmp: 0.0085, pleatCount: 16 },
    { y: 0.64, rx: 0.228, rz: 0.178, pleatAmp: 0.007, pleatCount: 16 },
    { y: 0.80, rx: 0.208, rz: 0.160, pleatAmp: 0.0055, pleatCount: 16 },
    { y: 0.96, rx: 0.196, rz: 0.148, pleatAmp: 0.004, pleatCount: 16 },
    { y: 1.04, rx: 0.184, rz: 0.138 },
  ], 24, false, true))
  const kilt = enableShadows(new THREE.Mesh(kiltGeo, pal.linenPleat), true, true)
  kilt.name = 'scribe pleated shendyt kilt'
  g.add(kilt)

  // Lapis-blue girdle waist sash with gold edge trim & side tie tails
  const beltGeo = trackGeo(res, buildLoftedForm([
    { y: 0.975, rx: 0.198, rz: 0.151 },
    { y: 1.015, rx: 0.196, rz: 0.149 },
    { y: 1.055, rx: 0.191, rz: 0.144 },
  ], 22, false, false))
  const belt = enableShadows(new THREE.Mesh(beltGeo, pal.lapisFabric), true, true)
  belt.name = 'scribe lapis waist sash'
  g.add(belt)

  const goldBeltRim = enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.168, 0.008, 6, 24)), pal.goldMat),
    false,
    true,
  )
  goldBeltRim.rotation.x = Math.PI / 2
  goldBeltRim.scale.set(1.15, 0.87, 1)
  goldBeltRim.position.y = 1.015
  g.add(goldBeltRim)

  // Layered royal-blue pleated central apron panel framed in gold trim
  const apronGeo = trackGeo(res, buildCurvedClothPanel(0.145, 0.185, 0.50, 0.022, 0.014, 5, 0.007))
  const apron = enableShadows(new THREE.Mesh(apronGeo, pal.lapisFabric), true, true)
  apron.name = 'scribe lapis kilt apron'
  apron.position.set(0, 0.745, 0.172)
  apron.rotation.x = -0.095
  g.add(apron)

  // Side gold border piping along apron
  for (const sx of [-1, 1]) {
    const trimCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * 0.072, 0.985, 0.162),
      new THREE.Vector3(sx * 0.084, 0.745, 0.184),
      new THREE.Vector3(sx * 0.094, 0.50, 0.205),
    ])
    g.add(enableShadows(
      new THREE.Mesh(trackGeo(res, new THREE.TubeGeometry(trimCurve, 8, 0.006, 5, false)), pal.goldMat),
      false,
      true,
    ))
  }

  // Waist knot clasp in front
  const knot = enableShadows(new THREE.Mesh(trackGeo(res, new THREE.SphereGeometry(0.032, 10, 8)), pal.lapisFabric), false, true)
  knot.scale.set(1.35, 0.82, 0.72)
  knot.position.set(0, 1.012, 0.156)
  g.add(knot)

  // Articulated torso pivot at y = 1.02 (contract preserved)
  const torsoPivot = new THREE.Group()
  torsoPivot.name = 'scribe torso pivot'
  torsoPivot.position.set(0, 1.02, 0)

  // Crisp pleated white Egyptian short-sleeved tunic over anatomical chest & shoulders
  const tunicGeo = trackGeo(res, buildLoftedForm([
    { y: 0.00, rx: 0.182, rz: 0.136, pleatAmp: 0.003, pleatCount: 14 },
    { y: 0.14, rx: 0.194, rz: 0.142, pleatAmp: 0.004, pleatCount: 14 },
    { y: 0.30, rx: 0.214, rz: 0.150, pleatAmp: 0.004, pleatCount: 14 },
    { y: 0.44, rx: 0.232, rz: 0.142, ox: 0, oz: -0.002 },
    { y: 0.53, rx: 0.186, rz: 0.114, oz: -0.004 },
    { y: 0.56, rx: 0.105, rz: 0.092, oz: -0.004 },
  ], 22, false, true))
  const tunic = enableShadows(new THREE.Mesh(tunicGeo, pal.linenPleat), true, true)
  tunic.name = 'scribe pleated linen tunic'
  torsoPivot.add(tunic)

  // Sculpted diagonal royal lapis-blue sash wrapping continuously over left shoulder to right hip
  const sashCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.150, 0.515, -0.01),
    new THREE.Vector3(-0.120, 0.425, 0.125),
    new THREE.Vector3(-0.025, 0.255, 0.156),
    new THREE.Vector3(0.095, 0.085, 0.145),
    new THREE.Vector3(0.188, 0.015, 0.025),
    new THREE.Vector3(0.095, 0.085, -0.140),
    new THREE.Vector3(-0.025, 0.265, -0.154),
    new THREE.Vector3(-0.120, 0.435, -0.120),
    new THREE.Vector3(-0.150, 0.515, -0.01),
  ], true)
  const sashTube = enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.TubeGeometry(sashCurve, 28, 0.042, 6, true)), pal.lapisFabric),
    true,
    true,
  )
  sashTube.scale.set(1, 1, 0.94)
  sashTube.name = 'scribe diagonal lapis sash'
  torsoPivot.add(sashTube)

  // Fine gold selvedge accent piping along front diagonal sash edge
  const sashTrimCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.118, 0.505, 0.022),
    new THREE.Vector3(-0.088, 0.412, 0.142),
    new THREE.Vector3(0.008, 0.242, 0.171),
    new THREE.Vector3(0.126, 0.072, 0.156),
  ])
  torsoPivot.add(enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.TubeGeometry(sashTrimCurve, 12, 0.0055, 5, false)), pal.goldMat),
    false,
    true,
  ))

  // Broad lapis-blue, turquoise, ivory & gold beaded usekh collar draped across chest/shoulders
  const collarGeo = trackGeo(res, buildUsekhCollarGeometry(0.092, 0.082, 0.236, 0.176, 0.548, 0.415, 28, 5))
  const collar = enableShadows(new THREE.Mesh(collarGeo, pal.usekhScribe), true, true)
  collar.name = 'scribe usekh beaded collar'
  torsoPivot.add(collar)

  const innerRim = enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.090, 0.0075, 6, 22)), pal.goldMat),
    false,
    true,
  )
  innerRim.rotation.x = Math.PI / 2
  innerRim.scale.set(1.02, 0.90, 1)
  innerRim.position.set(0, 0.548, 0)
  torsoPivot.add(innerRim)

  // Articulated head pivot at y = 0.65 (contract preserved)
  const headPivot = new THREE.Group()
  headPivot.name = 'scribe head pivot'
  headPivot.position.set(0, 0.65, 0)
  headPivot.add(buildSculptedEgyptianHead(res, pal, pal.scribeSkin, 'scribe'))
  torsoPivot.add(headPivot)

  // Left arm pivot (-0.25, 0.46, 0.02) holding wooden scribe palette & unrolled scroll
  const leftArmPivot = new THREE.Group()
  leftArmPivot.name = 'scribe left arm pivot'
  leftArmPivot.position.set(-0.25, 0.46, 0.02)

  const lShoulderCap = enableShadows(new THREE.Mesh(trackGeo(res, new THREE.SphereGeometry(0.068, 12, 8)), pal.linenPleat), true, true)
  lShoulderCap.scale.set(1.08, 0.92, 1.02)
  leftArmPivot.add(lShoulderCap)

  const lSleeve = buildSculptedArmSegment(
    res,
    pal.linenPleat,
    new THREE.Vector3(0.0, 0.0, 0.0),
    new THREE.Vector3(-0.042, -0.145, 0.032),
    0.072,
    0.064,
    'scribe left linen sleeve',
  )
  const lUpperBare = buildSculptedArmSegment(
    res,
    pal.scribeSkin,
    new THREE.Vector3(-0.040, -0.138, 0.030),
    new THREE.Vector3(-0.050, -0.232, 0.065),
    0.050,
    0.043,
    'scribe left upper arm',
  )
  const lElbow = enableShadows(new THREE.Mesh(trackGeo(res, new THREE.SphereGeometry(0.042, 8, 6)), pal.scribeSkin), false, true)
  lElbow.position.set(-0.050, -0.232, 0.065)
  const lFore = buildSculptedArmSegment(
    res,
    pal.scribeSkin,
    new THREE.Vector3(-0.050, -0.232, 0.065),
    new THREE.Vector3(0.088, -0.268, 0.285),
    0.043,
    0.032,
    'scribe left forearm',
  )
  const lWristCuff = enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.035, 0.008, 6, 14)), pal.goldMat),
    false,
    true,
  )
  lWristCuff.position.set(0.068, -0.263, 0.254)
  lWristCuff.rotation.set(0.15, 0.55, 0)

  const lHand = buildArticulatedHand(res, pal, pal.scribeSkin, -1, 0.45, 'scribe left hand')
  lHand.position.set(0.095, -0.270, 0.292)
  lHand.rotation.set(Math.PI * 0.48, 0.22, -0.22)

  // Carved wooden Egyptian scribe's palette with ink cakes and unrolled papyrus scroll
  const paletteGroup = new THREE.Group()
  paletteGroup.name = 'scribe wooden palette'
  paletteGroup.position.set(0.21, -0.255, 0.32)
  paletteGroup.rotation.set(0.32, 0.08, -0.05)

  const boardGeo = trackGeo(res, new THREE.BoxGeometry(0.32, 0.022, 0.21))
  const board = enableShadows(new THREE.Mesh(boardGeo, pal.paletteWood), true, true)
  paletteGroup.add(board)

  // Recessed ink cake wells (red iron oxide + black carbon soot)
  const inkGeo = trackGeo(res, new THREE.CylinderGeometry(0.017, 0.017, 0.008, 10))
  const redInk = new THREE.Mesh(inkGeo, pal.inkRed)
  redInk.position.set(-0.115, 0.013, 0.042)
  const blackInk = new THREE.Mesh(inkGeo, pal.inkBlack)
  blackInk.position.set(-0.115, 0.013, -0.002)
  paletteGroup.add(redInk, blackInk)

  // Unrolled aged papyrus scroll sheet resting on palette
  const scrollSheetGeo = trackGeo(res, new THREE.BoxGeometry(0.23, 0.012, 0.175))
  const scrollSheet = enableShadows(new THREE.Mesh(scrollSheetGeo, res.mats.oldScroll), false, true)
  scrollSheet.position.set(0.025, 0.016, 0.0)
  paletteGroup.add(scrollSheet)

  // Twin curled papyrus roll ends
  for (const rz of [-0.085, 0.085]) {
    const roll = enableShadows(new THREE.Mesh(pal.scrollGeo, res.mats.linen), true, true)
    roll.rotation.z = Math.PI / 2
    roll.position.set(0.025, 0.026, rz)
    paletteGroup.add(roll)
  }

  leftArmPivot.add(lSleeve, lUpperBare, lElbow, lFore, lWristCuff, lHand, paletteGroup)
  torsoPivot.add(leftArmPivot)

  // Right arm pivot (0.25, 0.46, 0.02) holding tapered reed stylus over scroll
  const rightArmPivot = new THREE.Group()
  rightArmPivot.name = 'scribe right arm pivot'
  rightArmPivot.position.set(0.25, 0.46, 0.02)

  const rShoulderCap = enableShadows(new THREE.Mesh(trackGeo(res, new THREE.SphereGeometry(0.068, 12, 8)), pal.linenPleat), true, true)
  rShoulderCap.scale.set(1.08, 0.92, 1.02)
  rightArmPivot.add(rShoulderCap)

  const rSleeve = buildSculptedArmSegment(
    res,
    pal.linenPleat,
    new THREE.Vector3(0.0, 0.0, 0.0),
    new THREE.Vector3(0.042, -0.145, 0.032),
    0.072,
    0.064,
    'scribe right linen sleeve',
  )
  const rUpperBare = buildSculptedArmSegment(
    res,
    pal.scribeSkin,
    new THREE.Vector3(0.040, -0.138, 0.030),
    new THREE.Vector3(0.048, -0.232, 0.068),
    0.050,
    0.043,
    'scribe right upper arm',
  )
  const rArmlet = enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.049, 0.008, 6, 14)), pal.goldMat),
    false,
    true,
  )
  rArmlet.position.set(0.044, -0.168, 0.042)
  rArmlet.rotation.x = Math.PI / 2 - 0.35

  const rElbow = enableShadows(new THREE.Mesh(trackGeo(res, new THREE.SphereGeometry(0.042, 8, 6)), pal.scribeSkin), false, true)
  rElbow.position.set(0.048, -0.232, 0.068)
  const rFore = buildSculptedArmSegment(
    res,
    pal.scribeSkin,
    new THREE.Vector3(0.048, -0.232, 0.068),
    new THREE.Vector3(-0.125, -0.205, 0.275),
    0.043,
    0.032,
    'scribe right forearm',
  )
  const rWristCuff = enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.035, 0.008, 6, 14)), pal.goldMat),
    false,
    true,
  )
  rWristCuff.position.set(-0.100, -0.209, 0.246)
  rWristCuff.rotation.set(0.12, -0.58, 0)

  const rHand = buildArticulatedHand(res, pal, pal.scribeSkin, 1, 0.68, 'scribe right hand')
  rHand.position.set(-0.132, -0.203, 0.282)
  rHand.rotation.set(Math.PI * 0.45, -0.35, 0.35)

  // Tapered reed stylus with darkened ink-dipped tip
  const penGroup = new THREE.Group()
  penGroup.name = 'scribe reed stylus'
  penGroup.position.set(-0.165, -0.180, 0.305)
  penGroup.rotation.set(0.42, 0.06, 0.62)
  const penShaft = enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.0055, 0.0085, 0.24, 8)), pal.reedMat),
    false,
    true,
  )
  const penTip = new THREE.Mesh(
    trackGeo(res, new THREE.ConeGeometry(0.006, 0.024, 6)),
    pal.inkBlack,
  )
  penTip.rotation.x = Math.PI
  penTip.position.y = -0.128
  penGroup.add(penShaft, penTip)

  rightArmPivot.add(rSleeve, rUpperBare, rArmlet, rElbow, rFore, rWristCuff, rHand, penGroup)
  torsoPivot.add(rightArmPivot)

  g.add(torsoPivot)

  const rig: ScribeAnimRig = {
    root: g,
    torsoPivot,
    headPivot,
    leftArmPivot,
    rightArmPivot,
    attentiveBlend: 0,
    handoverBlend: 0,
    examineBlend: 0,
  }
  g.userData.rig = rig
  return g
}

export function buildDetailedSteward(res: EconomyVisualResources): THREE.Group {
  const pal = getEgyptianNpcPalette(res)
  const g = new THREE.Group()
  g.name = 'agriculture steward NPC'

  // Woven reed standing mat anchored flush at NPC origin
  const matMesh = enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.60, 0.62, 0.04, 18)), pal.matReed),
    false,
    true,
  )
  matMesh.position.y = 0.02
  g.add(matMesh)

  // Bare sculpted ankles & leather sandals anchored flush on mat
  g.add(
    buildLegAndSandal(res, pal, pal.stewardSkin, -1, 'steward'),
    buildLegAndSandal(res, pal, pal.stewardSkin, 1, 'steward'),
  )

  // Full-length finely pleated ivory linen under-robe revealing ankles & strapped sandals
  const underRobeGeo = trackGeo(res, buildLoftedForm([
    { y: 0.24, rx: 0.256, rz: 0.214, pleatAmp: 0.010, pleatCount: 20 },
    { y: 0.44, rx: 0.242, rz: 0.198, pleatAmp: 0.009, pleatCount: 20 },
    { y: 0.68, rx: 0.222, rz: 0.178, pleatAmp: 0.007, pleatCount: 20 },
    { y: 0.90, rx: 0.205, rz: 0.160, pleatAmp: 0.005, pleatCount: 20 },
    { y: 1.04, rx: 0.192, rz: 0.148 },
  ], 26, false, true))
  const underRobe = enableShadows(new THREE.Mesh(underRobeGeo, pal.linenPleat), true, true)
  underRobe.name = 'steward pleated under-robe'
  g.add(underRobe)

  // Rich crimson-and-gold woven hem band around lower under-robe
  const hemBandGeo = trackGeo(res, buildLoftedForm([
    { y: 0.238, rx: 0.260, rz: 0.218, pleatAmp: 0.009, pleatCount: 20 },
    { y: 0.305, rx: 0.256, rz: 0.214, pleatAmp: 0.009, pleatCount: 20 },
  ], 24, false, false))
  const hemBand = enableShadows(new THREE.Mesh(hemBandGeo, pal.crimsonTrim), true, true)
  hemBand.name = 'steward crimson robe hem'
  g.add(hemBand)

  // Open Nile-teal lower over-robe skirt panels framing the pleated ivory front
  const sideSkirtGeo = trackGeo(res, buildCurvedClothPanel(0.18, 0.22, 0.46, 0.028, 0.014, 4, 0.006))
  for (const sx of [-1, 1]) {
    const skirtPanel = enableShadows(new THREE.Mesh(sideSkirtGeo, pal.tealFabric), true, true)
    skirtPanel.position.set(sx * 0.175, 0.785, 0.055)
    skirtPanel.rotation.y = sx * (Math.PI * 0.34)
    skirtPanel.rotation.z = sx * -0.09
    g.add(skirtPanel)

    const borderStrip = enableShadows(
      new THREE.Mesh(trackGeo(res, new THREE.BoxGeometry(0.028, 0.45, 0.016)), pal.crimsonTrim),
      false,
      true,
    )
    borderStrip.position.set(sx * 0.118, 0.785, 0.174)
    borderStrip.rotation.z = sx * -0.08
    borderStrip.rotation.y = sx * 0.38
    g.add(borderStrip)
  }

  // Hanging central pleated Nile-teal tabard framed in gold trim
  const tabardGeo = trackGeo(res, buildCurvedClothPanel(0.115, 0.140, 0.56, 0.018, 0.014, 4, 0.006))
  const tabard = enableShadows(new THREE.Mesh(tabardGeo, pal.tealFabric), true, true)
  tabard.name = 'steward front teal tabard'
  tabard.position.set(0, 0.735, 0.188)
  tabard.rotation.x = -0.06
  g.add(tabard)

  for (const sx of [-1, 1]) {
    const tabardTrim = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * 0.058, 1.01, 0.178),
      new THREE.Vector3(sx * 0.065, 0.73, 0.198),
      new THREE.Vector3(sx * 0.070, 0.455, 0.214),
    ])
    g.add(enableShadows(
      new THREE.Mesh(trackGeo(res, new THREE.TubeGeometry(tabardTrim, 6, 0.0055, 5, false)), pal.goldMat),
      false,
      true,
    ))
  }

  // Broad administrator waist belt with crimson piping & oval hammered gold buckle clasp
  const beltGeo = trackGeo(res, buildLoftedForm([
    { y: 0.985, rx: 0.205, rz: 0.158 },
    { y: 1.032, rx: 0.203, rz: 0.156 },
    { y: 1.068, rx: 0.198, rz: 0.152 },
  ], 22, false, false))
  const belt = enableShadows(new THREE.Mesh(beltGeo, pal.tealFabric), true, true)
  g.add(belt)

  const beltTrimTop = enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.174, 0.008, 6, 24)), pal.crimsonTrim),
    false,
    true,
  )
  beltTrimTop.rotation.x = Math.PI / 2
  beltTrimTop.scale.set(1.15, 0.90, 1)
  beltTrimTop.position.y = 1.060
  g.add(beltTrimTop)

  const buckle = enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.036, 0.038, 0.022, 14)), pal.goldMat),
    false,
    true,
  )
  buckle.rotation.x = Math.PI / 2
  buckle.scale.set(1.25, 1.0, 0.85)
  buckle.position.set(0, 1.028, 0.165)
  g.add(buckle)

  // Articulated waist/torso pivot at y = 1.02 (contract preserved)
  const torsoPivot = new THREE.Group()
  torsoPivot.name = 'steward torso pivot'
  torsoPivot.position.set(0, 1.02, 0)

  // Upper deep Nile-teal administrator tunic with subtle natural vertical folds
  const upperTunicGeo = trackGeo(res, buildLoftedForm([
    { y: 0.00, rx: 0.196, rz: 0.148, pleatAmp: 0.004, pleatCount: 14 },
    { y: 0.14, rx: 0.208, rz: 0.154, pleatAmp: 0.005, pleatCount: 14 },
    { y: 0.30, rx: 0.228, rz: 0.160, pleatAmp: 0.005, pleatCount: 14 },
    { y: 0.44, rx: 0.242, rz: 0.148, ox: 0, oz: -0.002 },
    { y: 0.54, rx: 0.190, rz: 0.118, oz: -0.004 },
    { y: 0.57, rx: 0.108, rz: 0.095, oz: -0.004 },
  ], 22, false, true))
  const upperTunic = enableShadows(new THREE.Mesh(upperTunicGeo, pal.tealFabric), true, true)
  upperTunic.name = 'steward Nile-teal over-tunic'
  torsoPivot.add(upperTunic)

  // Crimson & gold diagonal ceremonial band accenting the administrator's chest
  const chestBandCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.152, 0.515, -0.01),
    new THREE.Vector3(0.118, 0.415, 0.132),
    new THREE.Vector3(0.015, 0.240, 0.162),
    new THREE.Vector3(-0.108, 0.080, 0.148),
    new THREE.Vector3(-0.192, 0.025, 0.02),
  ])
  torsoPivot.add(enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.TubeGeometry(chestBandCurve, 14, 0.022, 6, false)), pal.crimsonTrim),
    false,
    true,
  ))

  // Usekh collar in gold, crimson, teal & ivory beads
  const collarGeo = trackGeo(res, buildUsekhCollarGeometry(0.094, 0.084, 0.242, 0.180, 0.556, 0.422, 28, 5))
  const collar = enableShadows(new THREE.Mesh(collarGeo, pal.usekhSteward), true, true)
  collar.name = 'steward usekh beaded collar'
  torsoPivot.add(collar)

  const collarRim = enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.092, 0.008, 6, 22)), pal.goldMat),
    false,
    true,
  )
  collarRim.rotation.x = Math.PI / 2
  collarRim.scale.set(1.02, 0.90, 1)
  collarRim.position.set(0, 0.556, 0)
  torsoPivot.add(collarRim)

  // Articulated head pivot at y = 0.66 (contract preserved)
  const headPivot = new THREE.Group()
  headPivot.name = 'steward head pivot'
  headPivot.position.set(0, 0.66, 0)
  headPivot.add(buildSculptedEgyptianHead(res, pal, pal.stewardSkin, 'steward'))
  torsoPivot.add(headPivot)

  // Left arm pivot (-0.25, 0.46, 0.02) holding rolled cadastral agriculture map
  const leftArmPivot = new THREE.Group()
  leftArmPivot.name = 'steward left arm pivot'
  leftArmPivot.position.set(-0.25, 0.46, 0.02)

  const lShoulder = enableShadows(new THREE.Mesh(trackGeo(res, new THREE.SphereGeometry(0.072, 12, 8)), pal.tealFabric), true, true)
  lShoulder.scale.set(1.08, 0.94, 1.04)
  leftArmPivot.add(lShoulder)

  const lSleeve = buildSculptedArmSegment(
    res,
    pal.tealFabric,
    new THREE.Vector3(0.0, 0.0, 0.0),
    new THREE.Vector3(-0.042, -0.162, 0.036),
    0.076,
    0.068,
    'steward left teal sleeve',
  )
  const lInnerSleeve = buildSculptedArmSegment(
    res,
    pal.linenPlain,
    new THREE.Vector3(-0.040, -0.155, 0.034),
    new THREE.Vector3(-0.048, -0.228, 0.068),
    0.056,
    0.050,
    'steward left inner linen sleeve',
  )
  const lCuffTrim = enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.050, 0.0085, 6, 14)), pal.crimsonTrim),
    false,
    true,
  )
  lCuffTrim.position.set(-0.047, -0.225, 0.066)
  lCuffTrim.rotation.x = Math.PI / 2 - 0.36

  const lFore = buildSculptedArmSegment(
    res,
    pal.stewardSkin,
    new THREE.Vector3(-0.048, -0.228, 0.068),
    new THREE.Vector3(0.048, -0.242, 0.256),
    0.043,
    0.033,
    'steward left forearm',
  )
  const lBracelet = enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.036, 0.0085, 6, 14)), pal.goldMat),
    false,
    true,
  )
  lBracelet.position.set(0.032, -0.239, 0.226)
  lBracelet.rotation.set(0.12, 0.48, 0)

  const lHand = buildArticulatedHand(res, pal, pal.stewardSkin, -1, 0.78, 'steward left hand')
  lHand.position.set(0.056, -0.244, 0.264)
  lHand.rotation.set(Math.PI * 0.48, 0.16, -0.15)

  // Rolled cadastral map scroll with hollow layered spiral ends and crimson leather tie
  const mapGroup = new THREE.Group()
  mapGroup.name = 'steward rolled agriculture map'
  mapGroup.position.set(0.08, -0.23, 0.28)
  mapGroup.rotation.z = Math.PI * 0.36
  const mapRoll = enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.038, 0.038, 0.38, 14)), res.mats.adminMap),
    true,
    true,
  )
  const rollBand = enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.042, 0.042, 0.046, 14)), pal.crimsonTrim),
    false,
    true,
  )
  const goldSeal = enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.015, 0.015, 0.010, 10)), pal.goldMat),
    false,
    true,
  )
  goldSeal.rotation.z = Math.PI / 2
  goldSeal.position.set(0.044, 0, 0)
  for (const ry of [-0.188, 0.188]) {
    const endCap = new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.025, 0.008, 6, 14)), res.mats.oldScroll)
    endCap.rotation.x = Math.PI / 2
    endCap.position.y = ry
    mapGroup.add(endCap)
  }
  mapGroup.add(mapRoll, rollBand, goldSeal)

  leftArmPivot.add(lSleeve, lInnerSleeve, lCuffTrim, lFore, lBracelet, lHand, mapGroup)
  torsoPivot.add(leftArmPivot)

  // Right arm pivot (0.25, 0.46, 0.02) holding bronze-tipped administrator's measuring staff
  const rightArmPivot = new THREE.Group()
  rightArmPivot.name = 'steward right arm pivot'
  rightArmPivot.position.set(0.25, 0.46, 0.02)

  const rShoulder = enableShadows(new THREE.Mesh(trackGeo(res, new THREE.SphereGeometry(0.072, 12, 8)), pal.tealFabric), true, true)
  rShoulder.scale.set(1.08, 0.94, 1.04)
  rightArmPivot.add(rShoulder)

  const rSleeve = buildSculptedArmSegment(
    res,
    pal.tealFabric,
    new THREE.Vector3(0.0, 0.0, 0.0),
    new THREE.Vector3(0.042, -0.162, 0.036),
    0.076,
    0.068,
    'steward right teal sleeve',
  )
  const rInnerSleeve = buildSculptedArmSegment(
    res,
    pal.linenPlain,
    new THREE.Vector3(0.040, -0.155, 0.034),
    new THREE.Vector3(0.046, -0.228, 0.068),
    0.056,
    0.050,
    'steward right inner linen sleeve',
  )
  const rCuffTrim = enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.050, 0.0085, 6, 14)), pal.crimsonTrim),
    false,
    true,
  )
  rCuffTrim.position.set(0.045, -0.225, 0.066)
  rCuffTrim.rotation.x = Math.PI / 2 - 0.36

  const rFore = buildSculptedArmSegment(
    res,
    pal.stewardSkin,
    new THREE.Vector3(0.046, -0.228, 0.068),
    new THREE.Vector3(-0.044, -0.236, 0.262),
    0.043,
    0.033,
    'steward right forearm',
  )
  const rHand = buildArticulatedHand(res, pal, pal.stewardSkin, 1, 0.92, 'steward right hand')
  rHand.position.set(-0.050, -0.236, 0.270)
  rHand.rotation.set(Math.PI * 0.48, -0.24, 0.16)

  // Tall bronze-tipped administrator's measuring staff with brass collars & lotus finial
  const staffGroup = new THREE.Group()
  staffGroup.name = 'steward bronze-tipped measuring staff'
  staffGroup.position.set(-0.05, -0.34, 0.28)
  const shaft = enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.017, 0.021, 1.38, 10)), pal.staffWood),
    true,
    true,
  )
  const footFerrule = enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.021, 0.017, 0.14, 10)), pal.bronzeMat),
    false,
    true,
  )
  footFerrule.position.y = -0.64
  for (const ry of [-0.14, 0.30, 0.56]) {
    const ring = enableShadows(
      new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.023, 0.023, 0.028, 10)), pal.goldMat),
      false,
      true,
    )
    ring.position.y = ry
    staffGroup.add(ring)
  }
  const lotusBase = enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.042, 0.022, 0.068, 12)), pal.bronzeMat),
    true,
    true,
  )
  lotusBase.position.y = 0.70
  const finialCap = enableShadows(
    new THREE.Mesh(trackGeo(res, new THREE.OctahedronGeometry(0.036, 0)), pal.goldMat),
    true,
    true,
  )
  finialCap.position.y = 0.755
  staffGroup.add(shaft, footFerrule, lotusBase, finialCap)

  rightArmPivot.add(rSleeve, rInnerSleeve, rCuffTrim, rFore, rHand, staffGroup)
  torsoPivot.add(rightArmPivot)

  g.add(torsoPivot)

  const rig: StewardAnimRig = {
    root: g,
    torsoPivot,
    headPivot,
    leftArmPivot,
    rightArmPivot,
    attentiveBlend: 0,
    speakBlend: 0,
  }
  g.userData.rig = rig
  return g
}
