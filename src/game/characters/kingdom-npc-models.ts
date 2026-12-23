import * as THREE from 'three'
import { buildHumanFaceDetails } from './human-face'
import type { KingdomNpcRig, KingdomNpcRole, KingdomVisualResources } from '../worlds/kingdom-visuals'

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

function createCanvasTex(
  res: KingdomVisualResources,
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

function trackGeo<T extends THREE.BufferGeometry>(res: KingdomVisualResources, geo: T): T {
  res.geometries.push(geo)
  return geo
}

function trackMat<T extends THREE.Material>(res: KingdomVisualResources, mat: T): T {
  res.materials.push(mat)
  return mat
}

function stdMat(
  res: KingdomVisualResources,
  params: THREE.MeshStandardMaterialParameters,
): THREE.MeshStandardMaterial {
  const clean: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) clean[k] = v
  }
  return trackMat(res, new THREE.MeshStandardMaterial(clean as THREE.MeshStandardMaterialParameters))
}

function shadow(mesh: THREE.Mesh, cast = true, receive = true): THREE.Mesh {
  mesh.castShadow = cast
  mesh.receiveShadow = receive
  return mesh
}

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

function buildCurvedClothPanel(
  widthTop: number,
  widthBottom: number,
  height: number,
  curveDepth: number,
  thickness: number,
  pleatCount: number,
  pleatDepth: number,
  xSegs = 10,
  ySegs = 7,
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(1, height, thickness, xSegs, ySegs, 1)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i += 1) {
    const nx = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const t = 1 - (y + height * 0.5) / height
    const w = THREE.MathUtils.lerp(widthTop, widthBottom, t)
    const x = nx * w
    const arch = Math.cos(nx * Math.PI) * curveDepth
    const pleat = pleatCount > 0 ? Math.sin(nx * Math.PI * 2 * pleatCount) * pleatDepth * (0.25 + 0.75 * t) : 0
    const flare = t * t * curveDepth * 0.22
    pos.setXYZ(i, x, y, z + arch + pleat + flare)
  }
  geo.computeVertexNormals()
  return geo
}

function buildUsekhCollarGeometry(
  innerRx: number,
  innerRz: number,
  outerRx: number,
  outerRz: number,
  innerY: number,
  outerY: number,
  radialSegs = 26,
  ringSegs = 5,
): THREE.BufferGeometry {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const cols = radialSegs + 1

  for (let r = 0; r <= ringSegs; r += 1) {
    const v = r / ringSegs
    const rx = THREE.MathUtils.lerp(innerRx, outerRx, v)
    const rz = THREE.MathUtils.lerp(innerRz, outerRz, v)
    const baseSlope = THREE.MathUtils.lerp(innerY, outerY, v * v * 0.45 + v * 0.55)
    for (let j = 0; j <= radialSegs; j += 1) {
      const u = j / radialSegs
      const theta = u * Math.PI * 2
      const cosT = Math.cos(theta)
      const sinT = Math.sin(theta)
      const shoulderLift = Math.pow(Math.abs(cosT), 2.2) * 0.022 * v
      const chestDip = Math.max(0, sinT) * 0.032 * v
      const y = baseSlope + shoulderLift - chestDip
      positions.push(cosT * rx, y, sinT * rz)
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

type KingdomNpcPalette = {
  skinPharaoh: THREE.MeshStandardMaterial
  skinVizier: THREE.MeshStandardMaterial
  skinCraftsman: THREE.MeshStandardMaterial
  skinWorker: THREE.MeshStandardMaterial
  linenRoyal: THREE.MeshStandardMaterial
  linenFine: THREE.MeshStandardMaterial
  linenRaw: THREE.MeshStandardMaterial
  nemesMat: THREE.MeshStandardMaterial
  usekhRoyal: THREE.MeshStandardMaterial
  usekhVizier: THREE.MeshStandardMaterial
  lapisFabric: THREE.MeshStandardMaterial
  leatherApron: THREE.MeshStandardMaterial
  leatherStrap: THREE.MeshStandardMaterial
  strawMat: THREE.MeshStandardMaterial
  hairMat: THREE.MeshStandardMaterial
  hairShortMat: THREE.MeshStandardMaterial
  headbandClay: THREE.MeshStandardMaterial
  goldMat: THREE.MeshStandardMaterial
  bronzeMat: THREE.MeshStandardMaterial
  woodDark: THREE.MeshStandardMaterial
  woodMallet: THREE.MeshStandardMaterial
  yarnMat: THREE.MeshStandardMaterial
  eyeWhite: THREE.MeshStandardMaterial
  lipMat: THREE.MeshStandardMaterial
  shared: {
    fingerSeg: THREE.BufferGeometry
    toeGeo: THREE.BufferGeometry
    nostrilGeo: THREE.BufferGeometry
    earRimGeo: THREE.BufferGeometry
    sandalSoleGeo: THREE.BufferGeometry
    cheekGeo: THREE.BufferGeometry
    elbowGeo: THREE.BufferGeometry
  }
}

const kingdomPaletteCache = new WeakMap<KingdomVisualResources, KingdomNpcPalette>()

function getKingdomNpcPalette(res: KingdomVisualResources): KingdomNpcPalette {
  const cached = kingdomPaletteCache.get(res)
  if (cached) return cached

  const makeSkinTex = (baseHex: string, warmRgb: string, lightRgb: string, seed: number) =>
    createCanvasTex(res, 256, 256, THREE.SRGBColorSpace, (ctx, w, h) => {
      ctx.fillStyle = baseHex
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 400; i += 1) {
        const x = hash2D(i, 1, seed) * w
        const y = hash2D(i, 2, seed) * h
        const r = 4 + hash2D(i, 3, seed) * 16
        ctx.fillStyle = hash2D(i, 4, seed) > 0.45 ? warmRgb : lightRgb
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fill()
      }
      for (let i = 0; i < 1400; i += 1) {
        const x = hash2D(i, 5, seed + 3) * w
        const y = hash2D(i, 6, seed + 3) * h
        ctx.fillStyle = hash2D(i, 7, seed + 3) > 0.5 ? 'rgba(90,48,28,0.10)' : 'rgba(232,188,148,0.08)'
        ctx.fillRect(x, y, 1.5, 1.5)
      }
    })

  const skinBump = createCanvasTex(res, 256, 256, THREE.NoColorSpace, (ctx, w, h) => {
    ctx.fillStyle = '#808080'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 1800; i += 1) {
      const x = hash2D(i, 1, 13) * w
      const y = hash2D(i, 2, 13) * h
      const v = Math.floor(110 + hash2D(i, 3, 13) * 38)
      ctx.fillStyle = `rgb(${v},${v},${v})`
      ctx.fillRect(x, y, 2, 2)
    }
  })

  const skinRough = createCanvasTex(res, 256, 256, THREE.NoColorSpace, (ctx, w, h) => {
    ctx.fillStyle = '#b0b0b0'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 380; i += 1) {
      const x = hash2D(i, 1, 17) * w
      const y = hash2D(i, 2, 17) * h
      const v = Math.floor(156 + hash2D(i, 3, 17) * 44)
      ctx.fillStyle = `rgba(${v},${v},${v},0.35)`
      ctx.beginPath()
      ctx.arc(x, y, 4 + hash2D(i, 4, 17) * 14, 0, Math.PI * 2)
      ctx.fill()
    }
  })

  const makeFabricPair = (
    baseHex: string,
    lightStripe: string,
    darkStripe: string,
    pleatDensity: number,
    seed: number,
    wearAlpha = 0.05,
    goldEdge?: string,
  ) => {
    const map = createCanvasTex(res, 256, 256, THREE.SRGBColorSpace, (ctx, w, h) => {
      ctx.fillStyle = baseHex
      ctx.fillRect(0, 0, w, h)
      for (let y = 0; y < h; y += 4) {
        ctx.fillStyle = (y / 4) % 2 === 0 ? lightStripe : darkStripe
        ctx.fillRect(0, y, w, 1.5)
      }
      for (let x = 0; x < w; x += 4) {
        ctx.fillStyle = (x / 4) % 2 === 0 ? darkStripe : lightStripe
        ctx.fillRect(x, 0, 1.5, h)
      }
      if (pleatDensity > 0) {
        const pw = w / pleatDensity
        for (let i = 0; i < pleatDensity; i += 1) {
          const x0 = i * pw
          const g = ctx.createLinearGradient(x0, 0, x0 + pw, 0)
          g.addColorStop(0, 'rgba(30,22,14,0.18)')
          g.addColorStop(0.3, 'rgba(255,248,236,0.14)')
          g.addColorStop(0.65, 'rgba(255,248,236,0.03)')
          g.addColorStop(1, 'rgba(28,20,12,0.20)')
          ctx.fillStyle = g
          ctx.fillRect(x0, 0, pw + 0.5, h)
        }
      }
      for (let i = 0; i < 55; i += 1) {
        const px = hash2D(i, 1, seed) * w
        const py = hash2D(i, 2, seed) * h
        ctx.fillStyle = hash2D(i, 3, seed) > 0.5 ? `rgba(255,246,228,${wearAlpha})` : `rgba(38,26,14,${wearAlpha * 1.35})`
        ctx.beginPath()
        ctx.ellipse(px, py, 12 + hash2D(i, 4, seed) * 26, 16 + hash2D(i, 5, seed) * 32, 0, 0, Math.PI * 2)
        ctx.fill()
      }
      if (goldEdge) {
        ctx.fillStyle = goldEdge
        ctx.fillRect(0, h - 18, w, 18)
      }
    })
    const bump = createCanvasTex(res, 256, 256, THREE.NoColorSpace, (ctx, w, h) => {
      ctx.fillStyle = '#808080'
      ctx.fillRect(0, 0, w, h)
      if (pleatDensity > 0) {
        const pw = w / pleatDensity
        for (let i = 0; i < pleatDensity; i += 1) {
          const x0 = i * pw
          const g = ctx.createLinearGradient(x0, 0, x0 + pw, 0)
          g.addColorStop(0, '#5a5a5a')
          g.addColorStop(0.45, '#b6b6b6')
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

  // Authentic royal nemes headdress stripes (alternating royal lapis blue and burnished gold)
  const nemesMap = createCanvasTex(res, 256, 256, THREE.SRGBColorSpace, (ctx, w, h) => {
    const stripes = 18
    const sh = h / stripes
    for (let i = 0; i < stripes; i += 1) {
      const y0 = i * sh
      if (i % 2 === 0) {
        ctx.fillStyle = '#1b3f7a'
        ctx.fillRect(0, y0, w, sh)
        ctx.fillStyle = 'rgba(72,118,196,0.22)'
        ctx.fillRect(0, y0 + 2, w, sh * 0.35)
      } else {
        ctx.fillStyle = '#d4a644'
        ctx.fillRect(0, y0, w, sh)
        ctx.fillStyle = 'rgba(255,240,185,0.28)'
        ctx.fillRect(0, y0 + 2, w, sh * 0.35)
      }
      ctx.fillStyle = 'rgba(18,12,8,0.26)'
      ctx.fillRect(0, y0 + sh - 1.5, w, 1.5)
    }
    // Fine woven linen threads across stripes
    for (let x = 0; x < w; x += 6) {
      ctx.fillStyle = 'rgba(255,248,224,0.06)'
      ctx.fillRect(x, 0, 1.5, h)
    }
  }, 1, 1)

  const nemesBump = createCanvasTex(res, 256, 256, THREE.NoColorSpace, (ctx, w, h) => {
    const stripes = 18
    const sh = h / stripes
    for (let i = 0; i < stripes; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#747474' : '#c0c0c0'
      ctx.fillRect(0, i * sh, w, sh)
      ctx.fillStyle = '#383838'
      ctx.fillRect(0, i * sh + sh - 2, w, 2)
    }
  }, 1, 1)

  const makeUsekh = (bands: readonly string[], dropA: string, dropB: string) =>
    createCanvasTex(res, 256, 128, THREE.SRGBColorSpace, (ctx, w, h) => {
      ctx.fillStyle = '#cfa042'
      ctx.fillRect(0, 0, w, h)
      const bh = h / bands.length
      bands.forEach((col, i) => {
        const y0 = i * bh
        ctx.fillStyle = col
        ctx.fillRect(0, y0, w, bh - 2)
        ctx.fillStyle = '#38220e'
        ctx.fillRect(0, y0 + bh - 2, w, 2)
        const n = i === bands.length - 1 ? 18 : 26
        const bw = w / n
        for (let b = 0; b < n; b += 1) {
          ctx.fillStyle = 'rgba(255,244,200,0.22)'
          ctx.fillRect(b * bw + 2, y0 + 2, bw * 0.44, bh - 6)
          ctx.fillStyle = 'rgba(18,10,5,0.48)'
          ctx.fillRect(b * bw, y0, 1.5, bh)
        }
      })
      const dw = w / 16
      for (let d = 0; d < 16; d += 1) {
        ctx.fillStyle = d % 2 === 0 ? dropA : dropB
        ctx.beginPath()
        ctx.ellipse(d * dw + dw * 0.5, h - 7, dw * 0.28, 7, 0, 0, Math.PI * 2)
        ctx.fill()
      }
    })

  const usekhBump = createCanvasTex(res, 256, 128, THREE.NoColorSpace, (ctx, w, h) => {
    ctx.fillStyle = '#686868'
    ctx.fillRect(0, 0, w, h)
    const rows = 6
    const bh = h / rows
    for (let i = 0; i < rows; i += 1) {
      const y0 = i * bh
      ctx.fillStyle = '#d4d4d4'
      ctx.fillRect(0, y0 + 2, w, bh - 5)
      ctx.fillStyle = '#282828'
      ctx.fillRect(0, y0 + bh - 2, w, 2)
      const bw = w / 26
      for (let b = 0; b < 26; b += 1) {
        ctx.fillStyle = '#383838'
        ctx.fillRect(b * bw, y0, 2, bh)
      }
    }
  })

  const leatherApronMap = createCanvasTex(res, 256, 256, THREE.SRGBColorSpace, (ctx, w, h) => {
    ctx.fillStyle = '#6d4429'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 650; i += 1) {
      const x = hash2D(i, 1, 61) * w
      const y = hash2D(i, 2, 61) * h
      ctx.fillStyle = hash2D(i, 3, 61) > 0.45 ? 'rgba(138,94,58,0.20)' : 'rgba(38,20,10,0.22)'
      ctx.beginPath()
      ctx.arc(x, y, 2 + hash2D(i, 4, 61) * 5, 0, Math.PI * 2)
      ctx.fill()
    }
    // Stitched border seam
    ctx.strokeStyle = 'rgba(218,188,142,0.55)'
    ctx.lineWidth = 2
    ctx.setLineDash([6, 5])
    ctx.strokeRect(10, 10, w - 20, h - 20)
    ctx.setLineDash([])
    // Dust & workshop scuffs along bottom edge
    const dustGrad = ctx.createLinearGradient(0, h * 0.65, 0, h)
    dustGrad.addColorStop(0, 'rgba(198,166,118,0)')
    dustGrad.addColorStop(1, 'rgba(198,166,118,0.26)')
    ctx.fillStyle = dustGrad
    ctx.fillRect(0, h * 0.65, w, h * 0.35)
  })

  const leatherBump = createCanvasTex(res, 256, 256, THREE.NoColorSpace, (ctx, w, h) => {
    ctx.fillStyle = '#7c7c7c'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 720; i += 1) {
      const x = hash2D(i, 1, 63) * w
      const y = hash2D(i, 2, 63) * h
      const v = Math.floor(88 + hash2D(i, 3, 63) * 80)
      ctx.fillStyle = `rgb(${v},${v},${v})`
      ctx.beginPath()
      ctx.arc(x, y, 1.5 + hash2D(i, 4, 63) * 3.8, 0, Math.PI * 2)
      ctx.fill()
    }
  })

  const hairMap = createCanvasTex(res, 256, 256, THREE.SRGBColorSpace, (ctx, w, h) => {
    ctx.fillStyle = '#181310'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 560; i += 1) {
      const x = hash2D(i, 1, 71) * w
      const lum = Math.floor(20 + hash2D(i, 2, 71) * 32)
      ctx.strokeStyle = `rgb(${lum + 10},${lum + 4},${lum})`
      ctx.lineWidth = 0.9 + hash2D(i, 3, 71) * 1.4
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.bezierCurveTo(x + (hash2D(i, 4, 71) - 0.5) * 8, h * 0.35, x - 3, h * 0.7, x, h)
      ctx.stroke()
    }
  })

  const hairBump = createCanvasTex(res, 256, 256, THREE.NoColorSpace, (ctx, w, h) => {
    ctx.fillStyle = '#707070'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 560; i += 1) {
      const x = hash2D(i, 1, 73) * w
      const v = Math.floor(80 + hash2D(i, 2, 73) * 110)
      ctx.strokeStyle = `rgb(${v},${v},${v})`
      ctx.lineWidth = 1 + hash2D(i, 3, 73) * 1.2
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x + (hash2D(i, 4, 73) - 0.5) * 6, h)
      ctx.stroke()
    }
  })

  const strawMap = createCanvasTex(res, 128, 128, THREE.SRGBColorSpace, (ctx, w, h) => {
    ctx.fillStyle = '#c8a866'
    ctx.fillRect(0, 0, w, h)
    for (let y = 0; y < h; y += 8) {
      for (let x = 0; x < w; x += 12) {
        const shift = ((y / 8) % 2) * 6
        ctx.fillStyle = (x / 12) % 2 === 0 ? 'rgba(96,68,28,0.28)' : 'rgba(248,226,166,0.22)'
        ctx.fillRect((x + shift) % w, y, 8, 6)
      }
    }
  }, 2, 1)

  const royalLinen = makeFabricPair('#f4eee0', 'rgba(255,252,246,0.12)', 'rgba(150,136,112,0.08)', 20, 31, 0.035)
  const fineLinen = makeFabricPair('#ebe1cb', 'rgba(255,248,234,0.11)', 'rgba(136,118,92,0.10)', 14, 37, 0.05)
  const rawLinen = makeFabricPair('#cfc0a2', 'rgba(232,216,184,0.12)', 'rgba(104,84,56,0.16)', 8, 43, 0.09)
  const lapisCloth = makeFabricPair('#1d4486', 'rgba(72,118,196,0.12)', 'rgba(12,26,56,0.16)', 8, 47, 0.04, '#d6a642')

  const palette: KingdomNpcPalette = {
    skinPharaoh: stdMat(res, {
      color: '#f7eee4',
      map: makeSkinTex('#be8156', 'rgba(170,96,62,0.08)', 'rgba(236,192,150,0.065)', 11),
      bumpMap: skinBump,
      bumpScale: 0.0025,
      roughnessMap: skinRough,
      roughness: 0.64,
      metalness: 0.02,
    }),
    skinVizier: stdMat(res, {
      color: '#f5ece1',
      map: makeSkinTex('#b87950', 'rgba(154,84,52,0.08)', 'rgba(226,182,140,0.06)', 19),
      bumpMap: skinBump,
      bumpScale: 0.003,
      roughnessMap: skinRough,
      roughness: 0.68,
      metalness: 0.02,
    }),
    skinCraftsman: stdMat(res, {
      color: '#f2e5d7',
      map: makeSkinTex('#ab6b42', 'rgba(138,70,38,0.10)', 'rgba(216,162,118,0.06)', 29),
      bumpMap: skinBump,
      bumpScale: 0.0034,
      roughnessMap: skinRough,
      roughness: 0.72,
      metalness: 0.02,
    }),
    skinWorker: stdMat(res, {
      color: '#efe0cf',
      map: makeSkinTex('#9f623c', 'rgba(124,62,32,0.11)', 'rgba(202,150,108,0.06)', 37),
      bumpMap: skinBump,
      bumpScale: 0.0038,
      roughnessMap: skinRough,
      roughness: 0.75,
      metalness: 0.02,
    }),
    linenRoyal: stdMat(res, {
      color: '#fcf8ef',
      map: royalLinen.map,
      bumpMap: royalLinen.bump,
      bumpScale: 0.008,
      roughness: 0.85,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
    linenFine: stdMat(res, {
      color: '#f6efe0',
      map: fineLinen.map,
      bumpMap: fineLinen.bump,
      bumpScale: 0.007,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
    linenRaw: stdMat(res, {
      color: '#eee2cb',
      map: rawLinen.map,
      bumpMap: rawLinen.bump,
      bumpScale: 0.009,
      roughness: 0.94,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
    nemesMat: stdMat(res, {
      color: '#ffffff',
      map: nemesMap,
      bumpMap: nemesBump,
      bumpScale: 0.011,
      roughness: 0.62,
      metalness: 0.16,
      side: THREE.DoubleSide,
    }),
    usekhRoyal: stdMat(res, {
      color: '#ffffff',
      map: makeUsekh(['#dca946', '#1c4a8e', '#3aa09e', '#9a2f22', '#efe4c8', '#dca946'], '#1c4a8e', '#9a2f22'),
      bumpMap: usekhBump,
      bumpScale: 0.012,
      roughness: 0.34,
      metalness: 0.44,
      side: THREE.DoubleSide,
    }),
    usekhVizier: stdMat(res, {
      color: '#ffffff',
      map: makeUsekh(['#cfa042', '#1d4a82', '#ebe2cb', '#1d4a82', '#cfa042'], '#1d4a82', '#cfa042'),
      bumpMap: usekhBump,
      bumpScale: 0.009,
      roughness: 0.42,
      metalness: 0.30,
      side: THREE.DoubleSide,
    }),
    lapisFabric: stdMat(res, {
      color: '#ffffff',
      map: lapisCloth.map,
      bumpMap: lapisCloth.bump,
      bumpScale: 0.007,
      roughness: 0.76,
      metalness: 0.05,
      side: THREE.DoubleSide,
    }),
    leatherApron: stdMat(res, {
      color: '#ffffff',
      map: leatherApronMap,
      bumpMap: leatherBump,
      bumpScale: 0.009,
      roughness: 0.80,
      metalness: 0.03,
      side: THREE.DoubleSide,
    }),
    leatherStrap: stdMat(res, {
      color: '#462c1c',
      bumpMap: leatherBump,
      bumpScale: 0.006,
      roughness: 0.74,
      metalness: 0.04,
    }),
    strawMat: stdMat(res, {
      color: '#ffffff',
      map: strawMap,
      roughness: 0.92,
      metalness: 0.0,
    }),
    hairMat: stdMat(res, {
      color: '#ffffff',
      map: hairMap,
      bumpMap: hairBump,
      bumpScale: 0.011,
      roughness: 0.62,
      metalness: 0.04,
    }),
    hairShortMat: stdMat(res, {
      color: '#2c221d',
      bumpMap: skinBump,
      bumpScale: 0.004,
      roughness: 0.86,
      metalness: 0.0,
    }),
    headbandClay: stdMat(res, {
      color: '#9e4b34',
      roughness: 0.86,
      metalness: 0.0,
    }),
    goldMat: stdMat(res, { color: '#e6b852', roughness: 0.28, metalness: 0.86 }),
    bronzeMat: stdMat(res, { color: '#a5743c', roughness: 0.38, metalness: 0.78 }),
    woodDark: res.mats.woodDark,
    woodMallet: stdMat(res, {
      color: '#9a6b3e',
      roughness: 0.78,
      metalness: 0.0,
    }),
    yarnMat: stdMat(res, { color: '#ebe0c8', map: strawMap, roughness: 0.92, metalness: 0.0 }),
    eyeWhite: stdMat(res, { color: '#f1ece2', roughness: 0.22, metalness: 0.0 }),
    lipMat: stdMat(res, { color: '#945242', roughness: 0.56, metalness: 0.0 }),
    shared: {
      fingerSeg: trackGeo(res, new THREE.CapsuleGeometry(0.0072, 0.024, 2, 5)),
      toeGeo: trackGeo(res, new THREE.CapsuleGeometry(0.0082, 0.018, 2, 5)),
      nostrilGeo: trackGeo(res, new THREE.SphereGeometry(0.0055, 6, 5)),
      earRimGeo: trackGeo(res, new THREE.TorusGeometry(0.016, 0.0045, 5, 10, Math.PI * 1.45)),
      sandalSoleGeo: trackGeo(res, buildLoftedForm([
        { y: 0, rx: 0.044, rz: 0.118, oz: 0.018 },
        { y: 0.018, rx: 0.048, rz: 0.124, oz: 0.018 },
      ], 14, true, true)),
      cheekGeo: trackGeo(res, new THREE.SphereGeometry(0.034, 8, 6)),
      elbowGeo: trackGeo(res, new THREE.SphereGeometry(0.042, 8, 6)),
    },
  }

  kingdomPaletteCache.set(res, palette)
  return palette
}

function buildSculptedHead(
  res: KingdomVisualResources,
  pal: KingdomNpcPalette,
  skinMat: THREE.MeshStandardMaterial,
  role: KingdomNpcRole,
): THREE.Group {
  const head = new THREE.Group()
  head.name = `${role} sculpted head`

  const jawWidth = role === 'pharaoh' ? 0.092 : role === 'vizier' ? 0.095 : role === 'craftsman' ? 0.096 : 0.088
  const browZ = role === 'craftsman' ? 0.134 : 0.131
  const craniumGeo = trackGeo(res, buildLoftedForm([
    { y: 0.002, rx: 0.046, rz: 0.066, oz: 0.058 },
    { y: 0.028, rx: jawWidth, rz: 0.104, oz: 0.036 },
    { y: 0.056, rx: 0.108, rz: 0.124, oz: 0.018 },
    { y: 0.092, rx: 0.122, rz: 0.130, oz: 0.008 },
    { y: 0.135, rx: 0.124, rz: 0.126, oz: 0.008, frontFlat: 0.04 },
    { y: 0.172, rx: 0.125, rz: browZ, oz: 0.009 },
    { y: 0.214, rx: 0.124, rz: 0.134, oz: -0.002 },
    { y: 0.248, rx: 0.098, rz: 0.112, oz: -0.008 },
    { y: 0.272, rx: 0.046, rz: 0.054, oz: -0.010 },
  ], 18, true, true))
  head.add(shadow(new THREE.Mesh(craniumGeo, skinMat), true, true))

  for (const sx of [-1, 1]) {
    const cheek = shadow(new THREE.Mesh(pal.shared.cheekGeo, skinMat), false, true)
    cheek.position.set(sx * 0.068, 0.098, 0.080)
    cheek.scale.set(1.25, 0.85, 0.58)
    head.add(cheek)

    const nostril = shadow(new THREE.Mesh(pal.shared.nostrilGeo, skinMat), false, true)
    nostril.position.set(sx * 0.011, 0.084, 0.145)
    nostril.scale.set(1, 0.75, 1.15)
    head.add(nostril)

    const earRim = shadow(new THREE.Mesh(pal.shared.earRimGeo, skinMat), false, true)
    earRim.position.set(sx * 0.133, 0.078, 0.002)
    earRim.rotation.set(0, sx * (Math.PI * 0.44), sx * -0.45)
    head.add(earRim)
  }

  const bridgeGeo = trackGeo(res, buildLoftedForm([
    { y: 0.092, rx: 0.014, rz: 0.022, oz: 0.004 },
    { y: 0.124, rx: 0.011, rz: 0.017, oz: 0.0 },
    { y: 0.156, rx: 0.016, rz: 0.015, oz: -0.006 },
  ], 8, true, true))
  const bridge = shadow(new THREE.Mesh(bridgeGeo, skinMat), false, true)
  bridge.position.set(0, 0, 0.136)
  head.add(bridge)

  // Sculpted neck tapering cleanly into collar/clavicle
  const neckGeo = trackGeo(res, buildLoftedForm([
    { y: -0.078, rx: 0.068, rz: 0.070, oz: -0.006 },
    { y: -0.032, rx: 0.056, rz: 0.058, oz: -0.002 },
    { y: 0.012, rx: 0.053, rz: 0.056, oz: 0.004 },
    { y: 0.044, rx: 0.058, rz: 0.062, oz: 0.010 },
  ], 12, false, true))
  head.add(shadow(new THREE.Mesh(neckGeo, skinMat), true, true))

  // Preserved shared instanced face features required by character-visuals tests
  head.add(buildHumanFaceDetails({
    skin: skinMat,
    eyeWhite: pal.eyeWhite,
    dark: res.mats.hairDark,
    lip: pal.lipMat,
  }))

  // Role-specific headdress / wig / hair
  if (role === 'pharaoh') {
    head.add(buildNemesHeaddress(res, pal))
  } else if (role === 'vizier') {
    head.add(buildVizierHeadwear(res, pal))
  } else if (role === 'craftsman') {
    head.add(buildCraftsmanHair(res, pal))
  } else {
    head.add(buildWorkerHair(res, pal))
  }

  return head
}

function buildNemesHeaddress(res: KingdomVisualResources, pal: KingdomNpcPalette): THREE.Group {
  const nemes = new THREE.Group()
  nemes.name = 'pharaoh nemes headdress'

  // Swept arched crown cloth tapering gracefully into wide winged brow fan
  const crownGeo = trackGeo(res, buildLoftedForm([
    { y: 0.172, rx: 0.165, rz: 0.148, oz: -0.005 },
    { y: 0.215, rx: 0.185, rz: 0.168, oz: -0.016 },
    { y: 0.268, rx: 0.168, rz: 0.156, oz: -0.032 },
    { y: 0.305, rx: 0.095, rz: 0.105, oz: -0.042 },
  ], 18, true, true))
  const crown = shadow(new THREE.Mesh(crownGeo, pal.nemesMat), true, true)
  crown.name = 'pharaoh nemes crown'
  nemes.add(crown)

  // Sculpted flaring side wings framing the cheeks and chest lappets
  const wingGeo = trackGeo(res, buildLoftedForm([
    { y: -0.18, rx: 0.048, rz: 0.068, oz: 0.025 },
    { y: -0.06, rx: 0.056, rz: 0.072, oz: 0.016 },
    { y: 0.06, rx: 0.068, rz: 0.088, oz: 0.002 },
    { y: 0.16, rx: 0.072, rz: 0.092, oz: -0.014 },
  ], 12, true, true))
  for (const sx of [-1, 1]) {
    const wing = shadow(new THREE.Mesh(wingGeo, pal.nemesMat), true, true)
    wing.position.set(sx * 0.148, 0.028, -0.012)
    wing.rotation.z = sx * -0.18
    wing.rotation.y = sx * 0.12
    nemes.add(wing)

    // Gold decorative lappet cuff bands on bottom of nemes wings
    const band = shadow(
      new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.052, 0.049, 0.036, 10)), pal.goldMat),
      false,
      true,
    )
    band.position.set(sx * 0.122, -0.12, 0.012)
    band.rotation.z = sx * -0.18
    nemes.add(band)
  }

  // Pleated back cloth taper & queue pigtail
  const backGeo = trackGeo(res, buildLoftedForm([
    { y: -0.22, rx: 0.032, rz: 0.028, oz: -0.014 },
    { y: -0.08, rx: 0.044, rz: 0.036, oz: -0.012 },
    { y: 0.06, rx: 0.132, rz: 0.064, oz: -0.010 },
    { y: 0.18, rx: 0.156, rz: 0.066, oz: 0.002 },
  ], 14, true, true))
  const back = shadow(new THREE.Mesh(backGeo, pal.nemesMat), true, true)
  back.position.set(0, 0.035, -0.118)
  nemes.add(back)

  // Horizontal burnished gold brow fillet band
  const browBand = shadow(
    new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.142, 0.0115, 8, 28)), pal.goldMat),
    false,
    true,
  )
  browBand.rotation.set(Math.PI / 2 - 0.10, 0, 0)
  browBand.position.set(0, 0.194, 0.006)
  browBand.scale.set(0.95, 1.03, 1.0)
  nemes.add(browBand)

  // Sculpted rearing royal uraeus cobra
  const uraeus = new THREE.Group()
  uraeus.name = 'pharaoh uraeus'
  const cobraCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.192, 0.148),
    new THREE.Vector3(0, 0.220, 0.168),
    new THREE.Vector3(0, 0.262, 0.166),
    new THREE.Vector3(0, 0.282, 0.182),
  ])
  uraeus.add(shadow(
    new THREE.Mesh(trackGeo(res, new THREE.TubeGeometry(cobraCurve, 10, 0.013, 6, false)), pal.goldMat),
    false,
    true,
  ))
  const hood = shadow(new THREE.Mesh(trackGeo(res, new THREE.SphereGeometry(0.024, 8, 6)), pal.goldMat), false, true)
  hood.scale.set(1.25, 1.4, 0.42)
  hood.position.set(0, 0.256, 0.168)
  uraeus.add(hood)
  const jewel = new THREE.Mesh(trackGeo(res, new THREE.SphereGeometry(0.008, 6, 5)), res.mats.lapis)
  jewel.position.set(0, 0.256, 0.178)
  uraeus.add(jewel)
  nemes.add(uraeus)

  // Royal plaited ceremonial beard anchored beneath chin with thin gold straps
  const beard = new THREE.Group()
  beard.name = 'pharaoh ceremonial beard'
  const beardGeo = trackGeo(res, buildLoftedForm([
    { y: -0.155, rx: 0.026, rz: 0.022, oz: 0.012 },
    { y: -0.085, rx: 0.022, rz: 0.020, oz: 0.002 },
    { y: 0.006, rx: 0.020, rz: 0.019, oz: -0.002 },
  ], 10, true, true))
  const beardMesh = shadow(new THREE.Mesh(beardGeo, pal.lapisFabric), true, true)
  beardMesh.position.set(0, 0.0, 0.114)
  beard.add(beardMesh)

  for (const by of [-0.145, -0.095, -0.045]) {
    const band = shadow(
      new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.022, 0.0045, 5, 10)), pal.goldMat),
      false,
      true,
    )
    band.rotation.x = Math.PI / 2
    band.position.set(0, by, 0.114 + (by < -0.1 ? 0.010 : 0.001))
    beard.add(band)
  }
  for (const sx of [-1, 1]) {
    const strap = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * 0.018, 0.006, 0.114),
      new THREE.Vector3(sx * 0.094, 0.036, 0.072),
      new THREE.Vector3(sx * 0.128, 0.095, 0.010),
    ])
    beard.add(new THREE.Mesh(trackGeo(res, new THREE.TubeGeometry(strap, 8, 0.0038, 4, false)), pal.goldMat))
  }
  nemes.add(beard)

  return nemes
}

function buildVizierHeadwear(res: KingdomVisualResources, pal: KingdomNpcPalette): THREE.Group {
  const headwear = new THREE.Group()
  headwear.name = 'vizier official cap'

  // Dignified close-cropped matte scalp/official cap (clear above brow line)
  const capGeo = trackGeo(res, new THREE.SphereGeometry(0.140, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.43))
  const cap = shadow(new THREE.Mesh(capGeo, pal.hairShortMat), true, true)
  cap.position.set(0, 0.145, -0.003)
  cap.scale.set(0.99, 1.04, 1.06)
  headwear.add(cap)

  // Slender restrained lapis-and-gold brow band with tiny oval official clasp
  const band = shadow(
    new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.141, 0.010, 6, 28)), pal.goldMat),
    false,
    true,
  )
  band.rotation.set(Math.PI / 2 - 0.10, 0, 0)
  band.position.set(0, 0.194, 0.004)
  band.scale.set(0.95, 1.02, 1.0)
  headwear.add(band)

  const lapisInset = new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.011, 0.011, 0.008, 10)), res.mats.lapis)
  lapisInset.rotation.x = Math.PI / 2
  lapisInset.position.set(0, 0.184, 0.141)
  headwear.add(lapisInset)

  return headwear
}

function buildCraftsmanHair(res: KingdomVisualResources, pal: KingdomNpcPalette): THREE.Group {
  const hair = new THREE.Group()
  hair.name = 'craftsman workman hair'

  const capGeo = trackGeo(res, new THREE.SphereGeometry(0.144, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.43))
  const cap = shadow(new THREE.Mesh(capGeo, pal.hairMat), true, true)
  cap.position.set(0, 0.145, -0.004)
  cap.scale.set(0.99, 1.04, 1.06)
  hair.add(cap)

  // Shorter flared artisan sides framing jaw/ears (matches 4th character in reference sheet)
  const sideGeo = trackGeo(res, buildLoftedForm([
    { y: -0.09, rx: 0.036, rz: 0.072, oz: -0.014 },
    { y: 0.0, rx: 0.038, rz: 0.078, oz: -0.008 },
    { y: 0.08, rx: 0.030, rz: 0.068, oz: -0.002 },
  ], 10, true, true))
  for (const sx of [-1, 1]) {
    const side = shadow(new THREE.Mesh(sideGeo, pal.hairMat), true, true)
    side.position.set(sx * 0.118, 0.08, -0.018)
    side.rotation.z = sx * -0.10
    hair.add(side)
  }

  const backGeo = trackGeo(res, buildLoftedForm([
    { y: -0.08, rx: 0.122, rz: 0.044, oz: -0.008 },
    { y: 0.04, rx: 0.126, rz: 0.052, oz: 0.0 },
  ], 12, true, true))
  const back = shadow(new THREE.Mesh(backGeo, pal.hairMat), true, true)
  back.position.set(0, 0.09, -0.094)
  hair.add(back)

  // Terracotta woven cloth headband tied tightly around forehead
  const fillet = shadow(
    new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.138, 0.013, 6, 24)), pal.headbandClay),
    false,
    true,
  )
  fillet.rotation.set(Math.PI / 2 - 0.10, 0, 0)
  fillet.position.set(0, 0.190, 0.005)
  fillet.scale.set(0.95, 1.03, 1.0)
  hair.add(fillet)

  return hair
}

function buildWorkerHair(res: KingdomVisualResources, pal: KingdomNpcPalette): THREE.Group {
  const hair = new THREE.Group()
  hair.name = 'worker cropped hair'

  // Simple weathered close-cropped dark hair with knotted straw sweatband (clear above brow line)
  const capGeo = trackGeo(res, new THREE.SphereGeometry(0.139, 20, 11, 0, Math.PI * 2, 0, Math.PI * 0.43))
  const cap = shadow(new THREE.Mesh(capGeo, pal.hairShortMat), true, true)
  cap.position.set(0, 0.146, -0.003)
  cap.scale.set(0.99, 1.04, 1.06)
  hair.add(cap)

  const band = shadow(
    new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.141, 0.011, 5, 24)), pal.strawMat),
    false,
    true,
  )
  band.rotation.set(Math.PI / 2 - 0.10, 0, 0)
  band.position.set(0, 0.188, 0.004)
  band.scale.set(0.95, 1.02, 1.0)
  hair.add(band)

  return hair
}

function buildLegAndSandal(
  res: KingdomVisualResources,
  pal: KingdomNpcPalette,
  skinMat: THREE.MeshStandardMaterial,
  soleMat: THREE.Material,
  strapMat: THREE.Material,
  side: -1 | 1,
  role: KingdomNpcRole,
  floorY: number,
): THREE.Group {
  const leg = new THREE.Group()
  leg.name = `${role} leg ${side < 0 ? 'left' : 'right'}`

  const calfTop = 0.55
  const legGeo = trackGeo(res, buildLoftedForm([
    { y: floorY + 0.025, rx: 0.036, rz: 0.040, oz: -0.006 },
    { y: floorY + 0.10, rx: 0.041, rz: 0.045, oz: -0.004 },
    { y: Math.min(0.28, calfTop - 0.18), rx: 0.056, rz: 0.060, oz: -0.012 },
    { y: Math.min(0.39, calfTop - 0.10), rx: 0.058, rz: 0.062, oz: -0.008 },
    { y: Math.min(0.48, calfTop - 0.04), rx: 0.053, rz: 0.056, oz: 0.002 },
    { y: calfTop, rx: 0.062, rz: 0.064, oz: 0.002 },
  ], 12, false, true))
  leg.add(shadow(new THREE.Mesh(legGeo, skinMat), true, true))

  const sole = shadow(new THREE.Mesh(pal.shared.sandalSoleGeo, soleMat), true, true)
  sole.position.set(0, floorY, 0.022)
  leg.add(sole)

  const footGeo = trackGeo(res, buildLoftedForm([
    { y: floorY + 0.016, rx: 0.038, rz: 0.104, oz: 0.028 },
    { y: floorY + 0.042, rx: 0.034, rz: 0.086, oz: 0.014 },
    { y: floorY + 0.064, rx: 0.032, rz: 0.046, oz: -0.004 },
  ], 12, true, true))
  const foot = shadow(new THREE.Mesh(footGeo, skinMat), true, true)
  foot.position.set(0, 0, 0.012)
  leg.add(foot)

  const toes = [
    [-0.026 * side, 0.006, 0.128, 1.15],
    [-0.011 * side, 0.004, 0.132, 1.00],
    [0.003 * side, 0.003, 0.128, 0.92],
    [0.016 * side, 0.002, 0.121, 0.84],
    [0.027 * side, 0.000, 0.111, 0.72],
  ] as const
  for (const [tx, ty, tz, sc] of toes) {
    const toe = shadow(new THREE.Mesh(pal.shared.toeGeo, skinMat), false, true)
    toe.position.set(tx, floorY + 0.026 + ty, tz)
    toe.rotation.x = Math.PI / 2 - 0.12
    toe.scale.set(sc, sc * 0.85, sc)
    leg.add(toe)
  }

  const strapL = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.042, floorY + 0.016, -0.012),
    new THREE.Vector3(-0.036, floorY + 0.066, 0.036),
    new THREE.Vector3(0, floorY + 0.052, 0.092),
    new THREE.Vector3(-0.004 * side, floorY + 0.018, 0.122),
  ])
  const strapR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.042, floorY + 0.016, -0.012),
    new THREE.Vector3(0.036, floorY + 0.066, 0.036),
    new THREE.Vector3(0, floorY + 0.052, 0.092),
  ])
  leg.add(
    shadow(new THREE.Mesh(trackGeo(res, new THREE.TubeGeometry(strapL, 8, 0.0055, 5, false)), strapMat), false, true),
    shadow(new THREE.Mesh(trackGeo(res, new THREE.TubeGeometry(strapR, 6, 0.0055, 5, false)), strapMat), false, true),
  )

  const ankleStrap = shadow(
    new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.042, 0.0055, 5, 14)), strapMat),
    false,
    true,
  )
  ankleStrap.rotation.x = Math.PI / 2 + 0.12
  ankleStrap.position.set(0, floorY + 0.062, -0.004)
  leg.add(ankleStrap)

  leg.position.set(side * 0.115, 0, 0)
  return leg
}

function buildHand(
  res: KingdomVisualResources,
  pal: KingdomNpcPalette,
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
  hand.add(shadow(new THREE.Mesh(palmGeo, skinMat), false, true))

  const fingerXs = [-0.024, -0.008, 0.008, 0.023]
  const fingerLens = [0.88, 1.0, 0.94, 0.78]
  fingerXs.forEach((fx, idx) => {
    const f = new THREE.Group()
    f.position.set(fx * side, 0.055, 0)
    f.rotation.x = curl + idx * 0.05
    const seg1 = shadow(new THREE.Mesh(pal.shared.fingerSeg, skinMat), false, true)
    seg1.scale.set(0.95, fingerLens[idx], 0.9)
    seg1.position.y = 0.016 * fingerLens[idx]
    f.add(seg1)
    const seg2 = shadow(new THREE.Mesh(pal.shared.fingerSeg, skinMat), false, true)
    seg2.scale.set(0.84, fingerLens[idx] * 0.8, 0.82)
    seg2.position.set(0, 0.034 * fingerLens[idx], 0.010)
    seg2.rotation.x = 0.65 + curl * 0.6
    f.add(seg2)
    hand.add(f)
  })

  const thumb = new THREE.Group()
  thumb.position.set(-0.031 * side, 0.020, 0.011)
  thumb.rotation.set(0.45 + curl * 0.4, 0, side * 0.62)
  const thumbMesh = shadow(new THREE.Mesh(pal.shared.fingerSeg, skinMat), false, true)
  thumbMesh.scale.set(1.12, 0.92, 1.05)
  thumbMesh.position.y = 0.016
  thumb.add(thumbMesh)
  hand.add(thumb)

  return hand
}

function buildArmSeg(
  res: KingdomVisualResources,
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
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i += 1) {
    const u = (pos.getY(i) + len * 0.5) / len
    const swell = 1 + Math.sin(u * Math.PI) * 0.14
    pos.setX(i, pos.getX(i) * swell)
    pos.setZ(i, pos.getZ(i) * swell)
  }
  geo.computeVertexNormals()
  const mesh = shadow(new THREE.Mesh(geo, material), true, true)
  mesh.name = name
  mesh.position.copy(p0).addScaledVector(dir, 0.5)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.clone().normalize())
  return mesh
}

function buildAthleticTorso(
  res: KingdomVisualResources,
  skinMat: THREE.Material,
  rxTop: number,
  rzTop: number,
  name: string,
): THREE.Mesh {
  const geo = trackGeo(res, buildLoftedForm([
    { y: 0.00, rx: 0.172, rz: 0.128 },
    { y: 0.14, rx: 0.184, rz: 0.135 },
    { y: 0.30, rx: 0.210, rz: 0.146, frontFlat: 0.05 },
    { y: 0.44, rx: rxTop, rz: rzTop, oz: -0.002 },
    { y: 0.52, rx: 0.165, rz: 0.106, oz: -0.004 },
    { y: 0.56, rx: 0.092, rz: 0.082, oz: -0.004 },
    { y: 0.59, rx: 0.064, rz: 0.064, oz: -0.004 },
  ], 20, false, false))
  const mesh = shadow(new THREE.Mesh(geo, skinMat), true, true)
  mesh.name = name
  return mesh
}

export function buildDetailedKingdomNpc(res: KingdomVisualResources, role: KingdomNpcRole): KingdomNpcRig {
  const pal = getKingdomNpcPalette(res)
  const root = new THREE.Group()
  root.name = `Kingdom NPC — ${role}`

  const skin = role === 'pharaoh'
    ? pal.skinPharaoh
    : role === 'vizier'
      ? pal.skinVizier
      : role === 'craftsman'
        ? pal.skinCraftsman
        : pal.skinWorker

  // Standing mat / plinth / dais (preserved ground footprints)
  if (role === 'vizier') {
    const dais = shadow(
      new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.68, 0.74, 0.12, 18)), res.mats.limestoneTrim),
      false,
      true,
    )
    dais.position.y = 0.06
    root.add(dais)
  } else {
    const plinthMat = role === 'pharaoh' ? res.mats.limestone : res.mats.thatch
    const plinth = shadow(
      new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.62, 0.65, 0.05, 18)), plinthMat),
      false,
      true,
    )
    plinth.position.y = 0.025
    root.add(plinth)
  }

  const floorY = role === 'vizier' ? 0.12 : 0.05
  const soleMat = role === 'pharaoh' ? pal.goldMat : role === 'worker' ? pal.strawMat : pal.leatherStrap
  const strapMat = role === 'pharaoh' ? pal.goldMat : role === 'worker' ? pal.strawMat : pal.leatherStrap

  // Sculpted anatomical bare legs & strapped sandals flush on plinth/dais
  root.add(
    buildLegAndSandal(res, pal, skin, soleMat, strapMat, -1, role, floorY),
    buildLegAndSandal(res, pal, skin, soleMat, strapMat, 1, role, floorY),
  )

  // Role-specific lower garments & waist accessories
  if (role === 'pharaoh') {
    const kiltGeo = trackGeo(res, buildLoftedForm([
      { y: 0.49, rx: 0.252, rz: 0.198, pleatAmp: 0.009, pleatCount: 18 },
      { y: 0.65, rx: 0.232, rz: 0.182, pleatAmp: 0.0075, pleatCount: 18 },
      { y: 0.82, rx: 0.210, rz: 0.162, pleatAmp: 0.006, pleatCount: 18 },
      { y: 0.98, rx: 0.196, rz: 0.148, pleatAmp: 0.004, pleatCount: 18 },
      { y: 1.06, rx: 0.186, rz: 0.140 },
    ], 24, false, true))
    const kilt = shadow(new THREE.Mesh(kiltGeo, pal.linenRoyal), true, true)
    kilt.name = 'pharaoh royal shendyt kilt'
    root.add(kilt)

    // Broad hammered gold royal belt + front inlaid buckle plate
    const beltGeo = trackGeo(res, buildLoftedForm([
      { y: 0.99, rx: 0.199, rz: 0.152 },
      { y: 1.035, rx: 0.197, rz: 0.150 },
      { y: 1.078, rx: 0.192, rz: 0.146 },
    ], 22, false, false))
    root.add(shadow(new THREE.Mesh(beltGeo, pal.goldMat), true, true))

    const buckle = shadow(new THREE.Mesh(trackGeo(res, new THREE.BoxGeometry(0.11, 0.095, 0.032)), pal.goldMat), false, true)
    buckle.position.set(0, 1.032, 0.160)
    const buckleInset = new THREE.Mesh(trackGeo(res, new THREE.BoxGeometry(0.068, 0.056, 0.018)), res.mats.lapis)
    buckleInset.position.set(0, 1.032, 0.172)
    root.add(buckle, buckleInset)

    // Layered gold-and-lapis pleated royal apron
    const apronOuterGeo = trackGeo(res, buildCurvedClothPanel(0.145, 0.188, 0.52, 0.022, 0.014, 5, 0.006))
    const apronOuter = shadow(new THREE.Mesh(apronOuterGeo, pal.goldMat), true, true)
    apronOuter.name = 'pharaoh royal apron'
    apronOuter.position.set(0, 0.745, 0.175)
    apronOuter.rotation.x = -0.09
    root.add(apronOuter)

    const apronInnerGeo = trackGeo(res, buildCurvedClothPanel(0.092, 0.122, 0.45, 0.024, 0.014, 4, 0.005))
    const apronInner = shadow(new THREE.Mesh(apronInnerGeo, pal.lapisFabric), true, true)
    apronInner.position.set(0, 0.75, 0.188)
    apronInner.rotation.x = -0.09
    root.add(apronInner)
  } else if (role === 'vizier') {
    // High-waisted long finely pleated white royal linen robe extending smoothly above the waist
    const robeGeo = trackGeo(res, buildLoftedForm([
      { y: 0.24, rx: 0.256, rz: 0.214, pleatAmp: 0.009, pleatCount: 22 },
      { y: 0.48, rx: 0.238, rz: 0.194, pleatAmp: 0.008, pleatCount: 22 },
      { y: 0.74, rx: 0.218, rz: 0.172, pleatAmp: 0.007, pleatCount: 22 },
      { y: 1.00, rx: 0.205, rz: 0.158, pleatAmp: 0.005, pleatCount: 22 },
      { y: 1.24, rx: 0.208, rz: 0.154, pleatAmp: 0.004, pleatCount: 20 },
    ], 26, false, true))
    const robe = shadow(new THREE.Mesh(robeGeo, pal.linenRoyal), true, true)
    robe.name = 'vizier pleated robe'
    root.add(robe)

    // Restrained gold & lapis chest band along upper hem of high-waisted robe
    const bandGeo = trackGeo(res, buildLoftedForm([
      { y: 1.205, rx: 0.212, rz: 0.158 },
      { y: 1.262, rx: 0.214, rz: 0.159 },
    ], 24, false, false))
    root.add(shadow(new THREE.Mesh(bandGeo, pal.goldMat), false, true))
    const lapisHem = shadow(
      new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.184, 0.008, 6, 26)), res.mats.lapis),
      false,
      true,
    )
    lapisHem.rotation.x = Math.PI / 2
    lapisHem.scale.set(1.16, 0.87, 1)
    lapisHem.position.y = 1.235
    root.add(lapisHem)
  } else if (role === 'craftsman') {
    // Practical pleated linen work kilt
    const kiltGeo = trackGeo(res, buildLoftedForm([
      { y: 0.52, rx: 0.238, rz: 0.186, pleatAmp: 0.007, pleatCount: 14 },
      { y: 0.72, rx: 0.216, rz: 0.168, pleatAmp: 0.006, pleatCount: 14 },
      { y: 0.94, rx: 0.198, rz: 0.150, pleatAmp: 0.004, pleatCount: 14 },
      { y: 1.03, rx: 0.188, rz: 0.142 },
    ], 22, false, true))
    const kilt = shadow(new THREE.Mesh(kiltGeo, pal.linenFine), true, true)
    kilt.name = 'craftsman linen kilt'
    root.add(kilt)

    // Detailed oiled-leather artisan apron with stitched front pocket
    const apronGeo = trackGeo(res, buildCurvedClothPanel(0.24, 0.30, 0.50, 0.036, 0.015, 0, 0))
    const apron = shadow(new THREE.Mesh(apronGeo, pal.leatherApron), true, true)
    apron.name = 'craftsman leather apron'
    apron.position.set(0, 0.76, 0.172)
    apron.rotation.x = -0.06
    root.add(apron)

    const pocket = shadow(new THREE.Mesh(trackGeo(res, new THREE.BoxGeometry(0.145, 0.115, 0.018)), pal.leatherApron), false, true)
    pocket.position.set(0, 0.78, 0.208)
    root.add(pocket)

    // Tool belt with bronze buckle + tucked bronze chisel & carpenter plumb square
    const beltGeo = trackGeo(res, buildLoftedForm([
      { y: 0.975, rx: 0.204, rz: 0.158 },
      { y: 1.045, rx: 0.200, rz: 0.154 },
    ], 22, false, false))
    root.add(shadow(new THREE.Mesh(beltGeo, pal.leatherStrap), true, true))

    const buckle = shadow(new THREE.Mesh(trackGeo(res, new THREE.BoxGeometry(0.056, 0.048, 0.022)), pal.bronzeMat), false, true)
    buckle.position.set(0, 1.01, 0.162)
    root.add(buckle)

    const chisel = shadow(new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.010, 0.014, 0.24, 8)), pal.bronzeMat), false, true)
    chisel.position.set(-0.168, 0.92, 0.12)
    chisel.rotation.z = -0.14
    const chiselHandle = shadow(new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.016, 0.012, 0.09, 8)), pal.woodDark), false, true)
    chiselHandle.position.set(-0.184, 1.03, 0.12)
    chiselHandle.rotation.z = -0.14
    const square = shadow(new THREE.Mesh(trackGeo(res, new THREE.BoxGeometry(0.088, 0.13, 0.022)), res.mats.terracotta), false, true)
    square.position.set(0.168, 0.93, 0.12)
    square.rotation.z = 0.16
    root.add(chisel, chiselHandle, square)
  } else {
    // Worker: simple coarse raw-linen wrap kilt + knotted woven straw sash + flax skein
    const wrapGeo = trackGeo(res, buildLoftedForm([
      { y: 0.56, rx: 0.218, rz: 0.172, pleatAmp: 0.008, pleatCount: 10 },
      { y: 0.76, rx: 0.200, rz: 0.156, pleatAmp: 0.006, pleatCount: 10 },
      { y: 0.96, rx: 0.186, rz: 0.142, pleatAmp: 0.004, pleatCount: 10 },
      { y: 1.02, rx: 0.180, rz: 0.138 },
    ], 20, false, true))
    const wrap = shadow(new THREE.Mesh(wrapGeo, pal.linenRaw), true, true)
    wrap.name = 'worker linen wrap'
    root.add(wrap)

    // Braided straw/hemp work sash with knotted front tails
    const sashGeo = trackGeo(res, buildLoftedForm([
      { y: 0.935, rx: 0.194, rz: 0.150 },
      { y: 1.005, rx: 0.192, rz: 0.148 },
    ], 20, false, false))
    const sash = shadow(new THREE.Mesh(sashGeo, pal.strawMat), true, true)
    sash.name = 'worker work sash'
    root.add(sash)

    const knot = shadow(new THREE.Mesh(trackGeo(res, new THREE.SphereGeometry(0.032, 8, 6)), pal.strawMat), false, true)
    knot.scale.set(1.25, 0.85, 0.85)
    knot.position.set(0.02, 0.968, 0.155)
    root.add(knot)
    for (const dx of [-0.025, 0.035]) {
      const tail = shadow(new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.015, 0.020, 0.22, 6)), pal.strawMat), false, true)
      tail.position.set(0.02 + dx, 0.85, 0.168)
      tail.rotation.z = dx * -2.2
      root.add(tail)
    }

    // Raw flax skein hanging from left hip
    const skein = shadow(new THREE.Mesh(trackGeo(res, new THREE.CapsuleGeometry(0.038, 0.18, 3, 8)), pal.linenRaw), false, true)
    skein.position.set(-0.182, 0.83, 0.075)
    skein.rotation.z = 0.24
    root.add(skein)
  }

  // Articulated waist/torso pivot at y = 1.02 (contract preserved)
  const torsoPivot = new THREE.Group()
  torsoPivot.name = `${role} torso pivot`
  torsoPivot.position.set(0, 1.02, 0)

  if (role === 'pharaoh') {
    torsoPivot.add(buildAthleticTorso(res, skin, 0.232, 0.144, 'pharaoh athletic torso'))
    const collarGeo = trackGeo(res, buildUsekhCollarGeometry(0.092, 0.082, 0.242, 0.178, 0.548, 0.410, 28, 5))
    const collar = shadow(new THREE.Mesh(collarGeo, pal.usekhRoyal), true, true)
    collar.name = 'pharaoh usekh collar'
    torsoPivot.add(collar)
    const rim = shadow(new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.090, 0.0085, 6, 22)), pal.goldMat), false, true)
    rim.rotation.x = Math.PI / 2
    rim.scale.set(1.02, 0.90, 1)
    rim.position.y = 0.548
    torsoPivot.add(rim)
  } else if (role === 'vizier') {
    // Crisp linen under-shirt + dual suspenders + restrained lapis/gold collar + vizier badge of office
    torsoPivot.add(buildAthleticTorso(res, pal.linenFine, 0.228, 0.142, 'vizier linen torso'))
    for (const sx of [-1, 1]) {
      const susp = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.088, 0.22, 0.156),
        new THREE.Vector3(sx * 0.110, 0.48, 0.105),
        new THREE.Vector3(sx * 0.120, 0.52, 0.0),
        new THREE.Vector3(sx * 0.110, 0.48, -0.105),
        new THREE.Vector3(sx * 0.088, 0.22, -0.152),
      ])
      torsoPivot.add(shadow(
        new THREE.Mesh(trackGeo(res, new THREE.TubeGeometry(susp, 16, 0.024, 6, false)), pal.linenRoyal),
        false,
        true,
      ))
    }
    const collarGeo = trackGeo(res, buildUsekhCollarGeometry(0.092, 0.082, 0.228, 0.168, 0.548, 0.422, 26, 5))
    const collar = shadow(new THREE.Mesh(collarGeo, pal.usekhVizier), true, true)
    collar.name = 'vizier official collar'
    torsoPivot.add(collar)

    // Gold Vizier badge of office suspended on a slender chain at chest
    const cord = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.045, 0.50, 0.12),
      new THREE.Vector3(0, 0.36, 0.168),
      new THREE.Vector3(0.045, 0.50, 0.12),
    ])
    torsoPivot.add(new THREE.Mesh(trackGeo(res, new THREE.TubeGeometry(cord, 10, 0.004, 4, false)), pal.goldMat))
    const badge = shadow(new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.040, 0.040, 0.018, 12)), pal.goldMat), false, true)
    badge.name = 'vizier badge of office'
    badge.rotation.x = Math.PI / 2
    badge.position.set(0, 0.355, 0.172)
    torsoPivot.add(badge)
  } else if (role === 'craftsman') {
    torsoPivot.add(buildAthleticTorso(res, skin, 0.232, 0.144, 'craftsman muscular torso'))
    // Leather apron chest bib + twin shoulder harness straps
    const bibGeo = trackGeo(res, buildCurvedClothPanel(0.18, 0.22, 0.32, 0.028, 0.012, 0, 0))
    const bib = shadow(new THREE.Mesh(bibGeo, pal.leatherApron), true, true)
    bib.position.set(0, 0.18, 0.145)
    bib.rotation.x = 0.04
    torsoPivot.add(bib)
    for (const sx of [-1, 1]) {
      const strapCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.072, 0.33, 0.148),
        new THREE.Vector3(sx * 0.105, 0.49, 0.088),
        new THREE.Vector3(sx * 0.112, 0.525, -0.01),
        new THREE.Vector3(sx * 0.092, 0.38, -0.142),
        new THREE.Vector3(sx * 0.068, 0.06, -0.145),
      ])
      torsoPivot.add(shadow(
        new THREE.Mesh(trackGeo(res, new THREE.TubeGeometry(strapCurve, 14, 0.015, 5, false)), pal.leatherStrap),
        false,
        true,
      ))
    }
    // Simple bronze pendant cord necklace
    const pendant = shadow(new THREE.Mesh(trackGeo(res, new THREE.SphereGeometry(0.018, 8, 6)), pal.bronzeMat), false, true)
    pendant.scale.set(1.0, 1.2, 0.45)
    pendant.position.set(0, 0.42, 0.146)
    torsoPivot.add(pendant)
  } else {
    torsoPivot.add(buildAthleticTorso(res, skin, 0.214, 0.136, 'worker lean torso'))
    // Simple folded raw-linen diagonal work shoulder band
    const bandCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.148, 0.50, -0.01),
      new THREE.Vector3(0.108, 0.41, 0.120),
      new THREE.Vector3(0.012, 0.24, 0.150),
      new THREE.Vector3(-0.098, 0.08, 0.136),
      new THREE.Vector3(-0.180, 0.01, 0.015),
      new THREE.Vector3(-0.098, 0.08, -0.132),
      new THREE.Vector3(0.012, 0.25, -0.146),
      new THREE.Vector3(0.108, 0.42, -0.115),
      new THREE.Vector3(0.148, 0.50, -0.01),
    ], true)
    torsoPivot.add(shadow(
      new THREE.Mesh(trackGeo(res, new THREE.TubeGeometry(bandCurve, 26, 0.028, 6, true)), pal.linenRaw),
      true,
      true,
    ))
  }

  // Head pivot at y = 0.65 (contract preserved)
  const headPivot = new THREE.Group()
  headPivot.name = `${role} head pivot`
  headPivot.position.set(0, 0.65, 0)
  headPivot.add(buildSculptedHead(res, pal, skin, role))
  torsoPivot.add(headPivot)

  // Left arm pivot (-0.200, 0.445, 0.012) blended smoothly into torso deltoid
  const leftArmPivot = new THREE.Group()
  leftArmPivot.name = `${role} left arm pivot`
  leftArmPivot.position.set(-0.200, 0.445, 0.012)

  const lShoulder = shadow(new THREE.Mesh(trackGeo(res, new THREE.SphereGeometry(0.056, 12, 10)), skin), true, true)
  lShoulder.scale.set(0.95, 0.88, 0.96)
  leftArmPivot.add(lShoulder)
  leftArmPivot.add(buildArmSeg(res, skin, new THREE.Vector3(0, 0, 0), new THREE.Vector3(-0.02, -0.24, 0.045), 0.052, 0.043, `${role} left upper arm`))
  const lElbow = shadow(new THREE.Mesh(pal.shared.elbowGeo, skin), false, true)
  lElbow.position.set(-0.02, -0.24, 0.045)
  leftArmPivot.add(lElbow)
  leftArmPivot.add(buildArmSeg(res, skin, new THREE.Vector3(-0.02, -0.24, 0.045), new THREE.Vector3(0.036, -0.35, 0.19), 0.043, 0.033, `${role} left forearm`))

  const lHand = buildHand(res, pal, skin, -1, role === 'pharaoh' ? 0.35 : 0.78, `${role} left hand`)
  lHand.position.set(0.040, -0.356, 0.20)
  lHand.rotation.set(Math.PI * 0.46, 0.18, -0.14)
  leftArmPivot.add(lHand)

  // Right arm pivot (0.200, 0.445, 0.012) blended smoothly into torso deltoid
  const rightArmPivot = new THREE.Group()
  rightArmPivot.name = `${role} right arm pivot`
  rightArmPivot.position.set(0.200, 0.445, 0.012)

  const rShoulder = shadow(new THREE.Mesh(trackGeo(res, new THREE.SphereGeometry(0.056, 12, 10)), skin), true, true)
  rShoulder.scale.set(0.95, 0.88, 0.96)
  rightArmPivot.add(rShoulder)
  rightArmPivot.add(buildArmSeg(res, skin, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.02, -0.23, 0.055), 0.052, 0.043, `${role} right upper arm`))
  const rElbow = shadow(new THREE.Mesh(pal.shared.elbowGeo, skin), false, true)
  rElbow.position.set(0.02, -0.23, 0.055)
  rightArmPivot.add(rElbow)
  rightArmPivot.add(buildArmSeg(res, skin, new THREE.Vector3(0.02, -0.23, 0.055), new THREE.Vector3(-0.038, -0.255, 0.268), 0.043, 0.033, `${role} right forearm`))

  const rHand = buildHand(res, pal, skin, 1, 0.88, `${role} right hand`)
  rHand.position.set(-0.042, -0.255, 0.278)
  rHand.rotation.set(Math.PI * 0.46, -0.22, 0.18)
  rightArmPivot.add(rHand)

  // Role-specific arm ornaments & gripped props anchored at hand coordinates
  if (role === 'pharaoh') {
    for (const [arm, x, y, z] of [
      [leftArmPivot, -0.012, -0.14, 0.026],
      [rightArmPivot, 0.012, -0.14, 0.032],
    ] as const) {
      const armlet = shadow(new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.050, 0.0085, 6, 14)), pal.goldMat), false, true)
      armlet.rotation.x = Math.PI / 2 - 0.18
      armlet.position.set(x, y, z)
      arm.add(armlet)
    }
    const lCuff = shadow(new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.037, 0.010, 6, 14)), pal.goldMat), false, true)
    lCuff.position.set(0.028, -0.332, 0.168)
    lCuff.rotation.set(0.45, 0.2, 0)
    leftArmPivot.add(lCuff)

    const rCuff = shadow(new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.037, 0.010, 6, 14)), pal.goldMat), false, true)
    rCuff.position.set(-0.026, -0.250, 0.238)
    rCuff.rotation.set(0.12, -0.35, 0)
    rightArmPivot.add(rCuff)

    // Royal heka crook scepter gripped in right hand
    const crook = new THREE.Group()
    crook.name = 'pharaoh royal crook'
    crook.position.set(-0.042, -0.16, 0.28)
    const shaft = shadow(new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.020, 0.023, 0.72, 10)), pal.goldMat), true, true)
    crook.add(shaft)
    for (const sy of [-0.22, -0.06, 0.10, 0.26]) {
      const band = shadow(new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.024, 0.024, 0.038, 10)), pal.lapisFabric), false, true)
      band.position.y = sy
      crook.add(band)
    }
    const hook = shadow(new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.09, 0.020, 8, 16, Math.PI * 1.32)), pal.goldMat), true, true)
    hook.position.set(0.0, 0.40, 0.0)
    hook.rotation.z = -0.12
    crook.add(hook)
    rightArmPivot.add(crook)
  } else if (role === 'vizier') {
    // Tall Vizier staff of office gripped cleanly in left hand
    const staff = new THREE.Group()
    staff.name = 'vizier official staff'
    staff.position.set(0.040, -0.25, 0.20)
    const shaft = shadow(new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.019, 0.021, 1.38, 10)), pal.woodDark), true, true)
    const ferrule = shadow(new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.021, 0.017, 0.12, 10)), pal.bronzeMat), false, true)
    ferrule.position.y = -0.64
    const collar = shadow(new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.025, 0.025, 0.03, 10)), pal.goldMat), false, true)
    collar.position.y = 0.28
    const headCap = shadow(new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.038, 0.022, 0.14, 12)), pal.goldMat), true, true)
    headCap.position.y = 0.72
    staff.add(shaft, ferrule, collar, headCap)
    leftArmPivot.add(staff)

    // Sealed papyrus register held in right hand
    const reg = new THREE.Group()
    reg.name = 'vizier papyrus register'
    reg.position.set(-0.042, -0.255, 0.278)
    const roll = shadow(new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.038, 0.038, 0.38, 12)), res.mats.scroll), true, true)
    roll.rotation.z = Math.PI / 2
    const tie = shadow(new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.042, 0.042, 0.036, 12)), pal.lapisFabric), false, true)
    tie.rotation.z = Math.PI / 2
    const seal = new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.014, 0.014, 0.010, 10)), pal.goldMat)
    seal.rotation.x = Math.PI / 2
    seal.position.set(0, 0, 0.042)
    for (const rx of [-0.188, 0.188]) {
      const cap = new THREE.Mesh(trackGeo(res, new THREE.TorusGeometry(0.024, 0.008, 6, 12)), res.mats.linenFine)
      cap.rotation.y = Math.PI / 2
      cap.position.x = rx
      reg.add(cap)
    }
    reg.add(roll, tie, seal)
    rightArmPivot.add(reg)
  } else if (role === 'craftsman') {
    // Bronze mason's trowel in left hand
    const trowel = new THREE.Group()
    trowel.name = 'craftsman bronze trowel'
    trowel.position.set(0.040, -0.356, 0.20)
    trowel.rotation.x = 0.22
    const tHandle = shadow(new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.016, 0.018, 0.14, 8)), pal.woodDark), false, true)
    tHandle.position.y = -0.02
    const tFerrule = shadow(new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.017, 0.014, 0.032, 8)), pal.bronzeMat), false, true)
    tFerrule.position.y = 0.06
    const bladeShape = new THREE.Shape()
    bladeShape.moveTo(0, 0.18)
    bladeShape.lineTo(0.056, 0.02)
    bladeShape.lineTo(0, 0)
    bladeShape.lineTo(-0.056, 0.02)
    bladeShape.closePath()
    const bladeGeo = trackGeo(res, new THREE.ExtrudeGeometry(bladeShape, { depth: 0.009, bevelEnabled: false }))
    bladeGeo.center()
    const blade = shadow(new THREE.Mesh(bladeGeo, pal.bronzeMat), true, true)
    blade.position.y = 0.145
    trowel.add(tHandle, tFerrule, blade)
    leftArmPivot.add(trowel)

    // Carved wooden brick mallet in right hand
    const mallet = new THREE.Group()
    mallet.name = 'craftsman wooden mallet'
    mallet.position.set(-0.042, -0.22, 0.278)
    const mHandle = shadow(new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.018, 0.022, 0.34, 8)), pal.woodDark), true, true)
    const mHeadGeo = trackGeo(res, new THREE.CylinderGeometry(0.062, 0.078, 0.20, 12))
    const mHead = shadow(new THREE.Mesh(mHeadGeo, pal.woodMallet), true, true)
    mHead.position.y = 0.165
    mallet.add(mHandle, mHead)
    rightArmPivot.add(mallet)
  } else {
    // Boat-shaped wooden weaving shuttle in left hand
    const shuttle = new THREE.Group()
    shuttle.name = 'worker weaving shuttle'
    shuttle.position.set(0.040, -0.356, 0.205)
    const sGeo = trackGeo(res, buildLoftedForm([
      { y: -0.17, rx: 0.009, rz: 0.012 },
      { y: -0.09, rx: 0.028, rz: 0.022 },
      { y: 0.0, rx: 0.036, rz: 0.026 },
      { y: 0.09, rx: 0.028, rz: 0.022 },
      { y: 0.17, rx: 0.009, rz: 0.012 },
    ], 10, true, true))
    const sMesh = shadow(new THREE.Mesh(sGeo, pal.woodMallet), true, true)
    sMesh.rotation.x = Math.PI / 2
    const yarnWrap = shadow(new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.022, 0.022, 0.11, 8)), pal.yarnMat), false, true)
    yarnWrap.rotation.x = Math.PI / 2
    yarnWrap.position.y = 0.01
    shuttle.add(sMesh, yarnWrap)
    leftArmPivot.add(shuttle)

    // Flax yarn spool / wooden spindle in right hand
    const spool = new THREE.Group()
    spool.name = 'worker yarn spool'
    spool.position.set(-0.042, -0.22, 0.278)
    const spindle = shadow(new THREE.Mesh(trackGeo(res, new THREE.CylinderGeometry(0.012, 0.016, 0.38, 8)), pal.woodMallet), false, true)
    const yarnBobbin = shadow(
      new THREE.Mesh(trackGeo(res, buildLoftedForm([
        { y: -0.075, rx: 0.016, rz: 0.016 },
        { y: -0.025, rx: 0.044, rz: 0.044 },
        { y: 0.035, rx: 0.048, rz: 0.048 },
        { y: 0.095, rx: 0.018, rz: 0.018 },
      ], 12, true, true)), pal.yarnMat),
      true,
      true,
    )
    yarnBobbin.position.y = 0.065
    spool.add(spindle, yarnBobbin)
    rightArmPivot.add(spool)
  }

  torsoPivot.add(leftArmPivot, rightArmPivot)
  root.add(torsoPivot)

  return {
    root,
    role,
    torsoPivot,
    headPivot,
    leftArmPivot,
    rightArmPivot,
    baseYaw: 0,
    attentiveBlend: 0,
  }
}
