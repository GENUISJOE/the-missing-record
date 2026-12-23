import * as THREE from 'three'
import { buildHumanFaceDetails } from '../characters/human-face'
import type { BoxCollider } from '../archive/types'
import { KINGDOM_BOUNDS } from './kingdom-layout'

export type KingdomGeoCache = {
  box: THREE.BoxGeometry
  cyl: (rt: number, rb: number, seg: number) => { geometry: THREE.CylinderGeometry; radiusScale: number }
  sphere: (segW?: number, segH?: number) => THREE.SphereGeometry
  hemi: (segW?: number, segH?: number, thetaLength?: number) => THREE.SphereGeometry
  amphora: () => THREE.LatheGeometry
  basket: () => THREE.LatheGeometry
  palmTrunk: () => THREE.CylinderGeometry
  palmDates: () => THREE.DodecahedronGeometry
}

export type KingdomVisualResources = {
  textures: THREE.Texture[]
  materials: THREE.Material[]
  geometries: THREE.BufferGeometry[]
  geo: KingdomGeoCache
  skyUniforms: {
    uTopColor: { value: THREE.Color }
    uHorizonColor: { value: THREE.Color }
    uBottomColor: { value: THREE.Color }
    uSunDir: { value: THREE.Vector3 }
  }
  mats: {
    sandDesert: THREE.MeshStandardMaterial
    sandDune: THREE.MeshStandardMaterial
    streetStone: THREE.MeshStandardMaterial
    courtyardPaving: THREE.MeshStandardMaterial
    mudbrickRaw: THREE.MeshStandardMaterial
    mudbrickDark: THREE.MeshStandardMaterial
    plasterWarm: THREE.MeshStandardMaterial
    plasterCream: THREE.MeshStandardMaterial
    limestone: THREE.MeshStandardMaterial
    limestoneTrim: THREE.MeshStandardMaterial
    palaceFrieze: THREE.MeshStandardMaterial
    wood: THREE.MeshStandardMaterial
    woodDark: THREE.MeshStandardMaterial
    thatch: THREE.MeshStandardMaterial
    wicker: THREE.MeshStandardMaterial
    terracotta: THREE.MeshStandardMaterial
    clayWet: THREE.MeshStandardMaterial
    strawDry: THREE.MeshStandardMaterial
    linenRaw: THREE.MeshStandardMaterial
    linenFine: THREE.MeshStandardMaterial
    linenRoyal: THREE.MeshStandardMaterial
    crimsonBanner: THREE.MeshStandardMaterial
    lapis: THREE.MeshStandardMaterial
    turquoise: THREE.MeshStandardMaterial
    gold: THREE.MeshStandardMaterial
    bronze: THREE.MeshStandardMaterial
    skinPharaoh: THREE.MeshStandardMaterial
    skinWarm: THREE.MeshStandardMaterial
    skinSunned: THREE.MeshStandardMaterial
    hairDark: THREE.MeshStandardMaterial
    palmTrunk: THREE.MeshStandardMaterial
    palmFrond: THREE.MeshStandardMaterial
    waterPool: THREE.MeshStandardMaterial
    scroll: THREE.MeshStandardMaterial
    ember: THREE.MeshStandardMaterial
  }
  dispose: () => void
}

function deriveSurfaceMaps(
  sourceTex: THREE.CanvasTexture,
  options: { roughMin: number; roughMax: number; invertRough?: boolean; size?: number },
): { bumpMap?: THREE.CanvasTexture; roughnessMap?: THREE.CanvasTexture } {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return {}
  const srcImage = sourceTex.image as HTMLCanvasElement | undefined
  if (!srcImage || typeof srcImage.width !== 'number' || typeof srcImage.height !== 'number' || srcImage.width <= 1) {
    return {}
  }
  const size = options.size ?? Math.min(256, srcImage.width)
  const sampleCanvas = document.createElement('canvas')
  sampleCanvas.width = size
  sampleCanvas.height = size
  const sampleCtx = sampleCanvas.getContext('2d')
  if (!sampleCtx || typeof sampleCtx.getImageData !== 'function' || typeof sampleCtx.createImageData !== 'function') {
    return {}
  }
  sampleCtx.drawImage(srcImage, 0, 0, size, size)
  const srcData = sampleCtx.getImageData(0, 0, size, size).data
  const pixelCount = size * size
  const lum = new Float32Array(pixelCount)
  let minL = 1
  let maxL = 0
  for (let i = 0; i < pixelCount; i += 1) {
    const o = i * 4
    const l = (0.299 * srcData[o] + 0.587 * srcData[o + 1] + 0.114 * srcData[o + 2]) / 255
    lum[i] = l
    if (l < minL) minL = l
    if (l > maxL) maxL = l
  }
  const span = Math.max(0.08, maxL - minL)

  const bumpCanvas = document.createElement('canvas')
  bumpCanvas.width = size
  bumpCanvas.height = size
  const bumpCtx = bumpCanvas.getContext('2d')
  const roughCanvas = document.createElement('canvas')
  roughCanvas.width = size
  roughCanvas.height = size
  const roughCtx = roughCanvas.getContext('2d')
  if (!bumpCtx || !roughCtx) return {}

  const bumpImg = bumpCtx.createImageData(size, size)
  const roughImg = roughCtx.createImageData(size, size)
  const rMin = Math.max(0, Math.min(1, options.roughMin))
  const rMax = Math.max(rMin, Math.min(1, options.roughMax))
  const invertRough = options.invertRough ?? true
  for (let i = 0; i < pixelCount; i += 1) {
    const o = i * 4
    const norm = Math.max(0, Math.min(1, (lum[i] - minL) / span))
    const bVal = Math.round(norm * 255)
    const rFactor = invertRough ? 1 - norm : norm
    const rVal = Math.round((rMin + rFactor * (rMax - rMin)) * 255)
    bumpImg.data[o] = bVal
    bumpImg.data[o + 1] = bVal
    bumpImg.data[o + 2] = bVal
    bumpImg.data[o + 3] = 255
    roughImg.data[o] = rVal
    roughImg.data[o + 1] = rVal
    roughImg.data[o + 2] = rVal
    roughImg.data[o + 3] = 255
  }
  bumpCtx.putImageData(bumpImg, 0, 0)
  roughCtx.putImageData(roughImg, 0, 0)

  const configureLinear = (canvas: HTMLCanvasElement): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.NoColorSpace
    tex.wrapS = sourceTex.wrapS
    tex.wrapT = sourceTex.wrapT
    tex.repeat.copy(sourceTex.repeat)
    tex.anisotropy = sourceTex.anisotropy
    tex.needsUpdate = true
    return tex
  }
  return {
    bumpMap: configureLinear(bumpCanvas),
    roughnessMap: configureLinear(roughCanvas),
  }
}

export function applyTiledBoxUv(
  geo: THREE.BoxGeometry,
  w: number,
  h: number,
  d: number,
  tileU: number,
  tileV: number,
): THREE.BoxGeometry {
  const uv = geo.attributes.uv
  const norm = geo.attributes.normal
  if (!uv || !norm) return geo
  for (let i = 0; i < uv.count; i += 1) {
    const nx = Math.abs(norm.getX(i))
    const ny = Math.abs(norm.getY(i))
    let su = 1
    let sv = 1
    if (ny > 0.5) {
      su = w / tileU
      sv = d / tileV
    } else if (nx > 0.5) {
      su = d / tileV
      sv = h / tileU
    } else {
      su = w / tileU
      sv = h / tileU
    }
    uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv)
  }
  uv.needsUpdate = true
  return geo
}

export function noShadow<T extends THREE.Object3D>(obj: T): T {
  obj.traverse(child => {
    if ((child as THREE.Mesh).isMesh) {
      child.userData.noCastShadow = true
      child.castShadow = false
    }
  })
  return obj
}

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1,
  anisotropy = 4,
): THREE.CanvasTexture {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    const tex = new THREE.DataTexture(new Uint8Array([212, 175, 128, 255]), 1, 1)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.needsUpdate = true
    return tex as unknown as THREE.CanvasTexture
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx) draw(ctx, width, height)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  tex.anisotropy = anisotropy
  tex.needsUpdate = true
  return tex
}

function drawBrickCourses(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  base: string,
  mortar: string,
  rows: number,
  cols: number,
  speckAlpha = 0.08,
): void {
  ctx.fillStyle = base
  ctx.fillRect(0, 0, w, h)
  const rh = h / rows
  const cw = w / cols
  for (let r = 0; r < rows; r += 1) {
    const off = (r % 2) * (cw * 0.5)
    for (let c = -1; c <= cols; c += 1) {
      const shade = ((r * 19 + c * 13) % 5) - 2
      if (shade !== 0) {
        ctx.fillStyle = shade > 0 ? `rgba(255,244,218,${shade * 0.04})` : `rgba(42,24,12,${Math.abs(shade) * 0.045})`
        ctx.fillRect(c * cw + off + 2, r * rh + 2, cw - 4, rh - 4)
      }
    }
    ctx.fillStyle = mortar
    ctx.fillRect(0, r * rh, w, 2)
    for (let c = 0; c <= cols; c += 1) {
      ctx.fillRect((c * cw + off) % w, r * rh, 2, rh)
    }
  }
  for (let i = 0; i < 280; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? `rgba(255,238,196,${speckAlpha})` : `rgba(48,28,14,${speckAlpha})`
    ctx.fillRect((i * 89) % w, (i * 149) % h, (i % 5) + 1, 2)
  }
}

export function createKingdomVisualResources(maxAnisotropy = 4): KingdomVisualResources {
  const textures: THREE.Texture[] = []
  const materials: THREE.Material[] = []
  const geometries: THREE.BufferGeometry[] = []
  const skyUniforms = {
    uTopColor: { value: new THREE.Color('#4d80bc') },
    uHorizonColor: { value: new THREE.Color('#edd5a7') },
    uBottomColor: { value: new THREE.Color('#cfa36f') },
    uSunDir: { value: new THREE.Vector3(-26, 46, 22).normalize() },
  }

  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t)
    return t
  }
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m)
    return m
  }

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g)
    return g
  }
  const trackDerived = (
    tex: THREE.CanvasTexture,
    options: { roughMin: number; roughMax: number; invertRough?: boolean; size?: number },
  ) => {
    const maps = deriveSurfaceMaps(tex, options)
    if (maps.bumpMap) trackTex(maps.bumpMap)
    if (maps.roughnessMap) trackTex(maps.roughnessMap)
    return maps
  }

  const cylCache = new Map<string, { geometry: THREE.CylinderGeometry; radiusScale: number }>()
  const sphereCache = new Map<string, THREE.SphereGeometry>()
  const hemiCache = new Map<string, THREE.SphereGeometry>()
  let amphoraGeo: THREE.LatheGeometry | undefined
  let basketGeo: THREE.LatheGeometry | undefined
  let palmTrunkGeo: THREE.CylinderGeometry | undefined
  let palmDatesGeo: THREE.DodecahedronGeometry | undefined

  const geo: KingdomGeoCache = {
    box: trackGeo(new THREE.BoxGeometry(1, 1, 1)),
    cyl: (rt, rb, seg) => {
      const refRadius = rb > 0 ? rb : rt > 0 ? rt : 1
      const topRatio = Number((rt / refRadius).toFixed(2))
      const botRatio = Number((rb / refRadius).toFixed(2))
      const key = `${topRatio}:${botRatio}:${seg}`
      let entry = cylCache.get(key)
      if (!entry) {
        entry = {
          geometry: trackGeo(new THREE.CylinderGeometry(topRatio, botRatio, 1, seg)),
          radiusScale: 1,
        }
        cylCache.set(key, entry)
      }
      return { geometry: entry.geometry, radiusScale: refRadius }
    },
    sphere: (segW = 10, segH = 8) => {
      const key = `${segW}:${segH}`
      let cached = sphereCache.get(key)
      if (!cached) {
        cached = trackGeo(new THREE.SphereGeometry(1, segW, segH))
        sphereCache.set(key, cached)
      }
      return cached
    },
    hemi: (segW = 10, segH = 8, thetaLength = Math.PI * 0.5) => {
      const key = `${segW}:${segH}:${thetaLength.toFixed(2)}`
      let cached = hemiCache.get(key)
      if (!cached) {
        cached = trackGeo(new THREE.SphereGeometry(1, segW, segH, 0, Math.PI * 2, 0, thetaLength))
        hemiCache.set(key, cached)
      }
      return cached
    },
    amphora: () => {
      if (!amphoraGeo) {
        amphoraGeo = trackGeo(new THREE.LatheGeometry([
          new THREE.Vector2(0, 0),
          new THREE.Vector2(0.11, 0),
          new THREE.Vector2(0.21, 0.22),
          new THREE.Vector2(0.19, 0.44),
          new THREE.Vector2(0.08, 0.58),
          new THREE.Vector2(0.12, 0.66),
          new THREE.Vector2(0.07, 0.66),
        ], 12))
      }
      return amphoraGeo
    },
    basket: () => {
      if (!basketGeo) {
        basketGeo = trackGeo(new THREE.LatheGeometry([
          new THREE.Vector2(0, 0),
          new THREE.Vector2(0.72, 0),
          new THREE.Vector2(1.0, 0.78),
          new THREE.Vector2(1.04, 1.0),
          new THREE.Vector2(0.92, 1.0),
          new THREE.Vector2(0.65, 0.16),
          new THREE.Vector2(0, 0.13),
        ], 14))
      }
      return basketGeo
    },
    palmTrunk: () => {
      if (!palmTrunkGeo) {
        palmTrunkGeo = new THREE.CylinderGeometry(0.11, 0.24, 1, 8, 8)
        palmTrunkGeo.translate(0, 0.5, 0)
        const attr = palmTrunkGeo.attributes.position
        const bend = 0.22
        for (let i = 0; i < attr.count; i += 1) {
          const t = attr.getY(i)
          attr.setX(i, attr.getX(i) + t * t * bend)
        }
        palmTrunkGeo.computeVertexNormals()
        trackGeo(palmTrunkGeo)
      }
      return palmTrunkGeo
    },
    palmDates: () => {
      if (!palmDatesGeo) {
        palmDatesGeo = trackGeo(new THREE.DodecahedronGeometry(0.2, 0))
      }
      return palmDatesGeo
    },
  }

  const sandTex = trackTex(makeCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#cf9e67'
    ctx.fillRect(0, 0, w, h)
    for (let y = 0; y < h; y += 8) {
      const phase = y * 0.11
      ctx.fillStyle = y % 16 === 0 ? 'rgba(249,226,184,0.14)' : 'rgba(96,62,32,0.08)'
      ctx.beginPath()
      ctx.moveTo(0, y)
      for (let x = 0; x <= w; x += 16) {
        ctx.lineTo(x, y + Math.sin((x / w) * Math.PI * 4 + phase) * 2.1 + Math.cos((x / w) * Math.PI * 8 - phase * 0.5) * 0.9)
      }
      ctx.lineTo(w, y + 4)
      ctx.lineTo(0, y + 4)
      ctx.closePath()
      ctx.fill()
    }
    for (let i = 0; i < 1200; i += 1) {
      ctx.fillStyle = i % 3 === 0 ? 'rgba(252,235,200,0.15)' : 'rgba(90,56,28,0.12)'
      ctx.fillRect((i * 97) % w, (i * 151) % h, 2, 1)
    }
  }, 24, 24, maxAnisotropy))

  const streetTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#d7ba87'
    ctx.fillRect(0, 0, w, h)
    for (let r = 0; r < 6; r += 1) {
      for (let c = 0; c < 4; c += 1) {
        const off = (r % 2) * 32
        const px = (c * 64 + off) % w
        const py = r * (h / 6)
        ctx.fillStyle = (r + c) % 2 === 0 ? 'rgba(255,244,218,0.16)' : 'rgba(130,94,52,0.12)'
        ctx.fillRect(px + 2, py + 2, 60, h / 6 - 4)
      }
    }
    for (let i = 0; i < 360; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,246,225,0.18)' : 'rgba(110,76,42,0.14)'
      ctx.fillRect((i * 61) % w, (i * 107) % h, 2, 2)
    }
  }, 1, 1, maxAnisotropy))

  const courtyardTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawBrickCourses(ctx, w, h, '#dcc498', 'rgba(118,92,60,0.28)', 6, 4, 0.05)
  }, 3, 3, maxAnisotropy))

  const mudRawTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawBrickCourses(ctx, w, h, '#9e6c45', 'rgba(54,31,16,0.38)', 8, 5, 0.11)
  }, 2, 2, maxAnisotropy))

  const plasterWarmTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawBrickCourses(ctx, w, h, '#cca474', 'rgba(104,74,46,0.18)', 6, 4, 0.06)
  }, 2, 2, maxAnisotropy))

  const plasterCreamTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawBrickCourses(ctx, w, h, '#e3cfa7', 'rgba(128,104,74,0.2)', 6, 4, 0.04)
  }, 3, 2, maxAnisotropy))

  const friezeTex = trackTex(makeCanvasTexture(512, 128, (ctx, w, h) => {
    ctx.fillStyle = '#ead6ae'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#204e78'
    ctx.fillRect(0, 10, w, 16)
    ctx.fillStyle = '#d49e38'
    ctx.fillRect(0, 26, w, 8)
    ctx.fillStyle = '#9c3626'
    ctx.fillRect(0, h - 22, w, 12)
    const step = 32
    for (let x = 0; x < w; x += step) {
      ctx.fillStyle = (x / step) % 2 === 0 ? '#204e78' : '#b2432e'
      ctx.fillRect(x + 4, 42, 16, 48)
      ctx.fillStyle = '#e0af49'
      ctx.fillRect(x + 22, 48, 6, 36)
    }
  }, 3, 1, maxAnisotropy))

  const woodTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#75492b'
    ctx.fillRect(0, 0, w, h)
    for (let y = 0; y < h; y += 6) {
      ctx.fillStyle = y % 12 === 0 ? 'rgba(42,22,10,0.24)' : 'rgba(196,138,88,0.1)'
      ctx.fillRect(0, y, w, 2)
    }
  }, 2, 2, maxAnisotropy))

  const thatchTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#c8a35c'
    ctx.fillRect(0, 0, w, h)
    for (let x = 0; x < w; x += 6) {
      ctx.fillStyle = x % 12 === 0 ? 'rgba(92,62,24,0.22)' : 'rgba(246,222,160,0.16)'
      ctx.fillRect(x, 0, 2, h)
    }
    for (let y = 0; y < h; y += 24) {
      ctx.fillStyle = 'rgba(72,48,18,0.28)'
      ctx.fillRect(0, y, w, 3)
    }
  }, 2, 2, maxAnisotropy))

  // Date-palm bark has irregular horizontal growth rings and fine vertical fibres.
  const palmBarkTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#795336'
    ctx.fillRect(0, 0, w, h)
    for (let y = 0; y < h; y += 18) {
      const offset = Math.sin(y * 0.13) * 3
      ctx.fillStyle = 'rgba(43,27,15,0.2)'
      ctx.fillRect(0, y + offset, w, 3)
      ctx.fillStyle = 'rgba(205,157,103,0.14)'
      ctx.fillRect(0, y + 4 + offset, w, 2)
    }
    for (let x = 7; x < w; x += 17) {
      ctx.fillStyle = 'rgba(42,27,16,0.12)'
      ctx.fillRect(x + Math.sin(x * 0.21) * 3, 0, 2, h)
    }
  }, 1, 2, maxAnisotropy))

  const linenTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#ebe0c7'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < w; i += 8) {
      ctx.fillStyle = 'rgba(130,104,70,0.1)'
      ctx.fillRect(i, 0, 2, h)
      ctx.fillRect(0, i, w, 2)
    }
  }, 2, 2, maxAnisotropy))

  const scrollTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#e7d2a3'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#7f4c24'
    ctx.lineWidth = 6
    ctx.strokeRect(10, 10, w - 20, h - 20)
    ctx.fillStyle = '#623a1d'
    for (let y = 38; y < h - 32; y += 24) {
      ctx.fillRect(28, y, 82, 5)
      ctx.fillRect(122, y, 64, 5)
    }
    ctx.fillStyle = '#a33d29'
    ctx.beginPath()
    ctx.arc(w - 46, h - 42, 16, 0, Math.PI * 2)
    ctx.fill()
  }, 1, 1, maxAnisotropy))

  const sandMaps = trackDerived(sandTex, { roughMin: 0.88, roughMax: 0.99, size: 256 })
  const streetMaps = trackDerived(streetTex, { roughMin: 0.78, roughMax: 0.95, size: 256 })
  const courtyardMaps = trackDerived(courtyardTex, { roughMin: 0.74, roughMax: 0.92, size: 128 })
  const mudMaps = trackDerived(mudRawTex, { roughMin: 0.84, roughMax: 0.99, size: 256 })
  const plasterWarmMaps = trackDerived(plasterWarmTex, { roughMin: 0.8, roughMax: 0.95, size: 128 })
  const plasterCreamMaps = trackDerived(plasterCreamTex, { roughMin: 0.74, roughMax: 0.9, size: 128 })
  const woodMaps = trackDerived(woodTex, { roughMin: 0.72, roughMax: 0.92, size: 128 })

  const surfaceProps = (
    maps: { bumpMap?: THREE.CanvasTexture; roughnessMap?: THREE.CanvasTexture },
    bumpScale: number,
    fallbackRoughness: number,
    roughScale = 1,
  ) => ({
    ...(maps.bumpMap ? { bumpMap: maps.bumpMap, bumpScale } : {}),
    ...(maps.roughnessMap ? { roughnessMap: maps.roughnessMap, roughness: roughScale } : { roughness: fallbackRoughness }),
  })

  const mats = {
    sandDesert: trackMat(new THREE.MeshStandardMaterial({
      map: sandTex,
      ...surfaceProps(sandMaps, 0.05, 0.94),
      color: '#d7a872',
      metalness: 0,
    })),
    sandDune: trackMat(new THREE.MeshStandardMaterial({
      map: sandTex,
      ...surfaceProps(sandMaps, 0.045, 0.96),
      color: '#cfa06b',
      metalness: 0,
    })),
    streetStone: trackMat(new THREE.MeshStandardMaterial({
      map: streetTex,
      ...surfaceProps(streetMaps, 0.06, 0.87),
      color: '#e2c794',
      metalness: 0.02,
    })),
    courtyardPaving: trackMat(new THREE.MeshStandardMaterial({
      map: courtyardTex,
      ...surfaceProps(courtyardMaps, 0.045, 0.84),
      color: '#e6d2aa',
      metalness: 0.02,
    })),
    mudbrickRaw: trackMat(new THREE.MeshStandardMaterial({
      map: mudRawTex,
      ...surfaceProps(mudMaps, 0.085, 0.94),
      color: '#aa7349',
    })),
    mudbrickDark: trackMat(new THREE.MeshStandardMaterial({
      map: mudRawTex,
      ...surfaceProps(mudMaps, 0.09, 0.95),
      color: '#7e5235',
    })),
    plasterWarm: trackMat(new THREE.MeshStandardMaterial({
      map: plasterWarmTex,
      ...surfaceProps(plasterWarmMaps, 0.045, 0.89),
      color: '#d4ab79',
    })),
    plasterCream: trackMat(new THREE.MeshStandardMaterial({
      map: plasterCreamTex,
      ...surfaceProps(plasterCreamMaps, 0.035, 0.82),
      color: '#e8d7b4',
    })),
    limestone: trackMat(new THREE.MeshStandardMaterial({
      map: plasterCreamTex,
      ...surfaceProps(plasterCreamMaps, 0.042, 0.78, 0.95),
      color: '#eadcc0',
      metalness: 0.02,
    })),
    limestoneTrim: trackMat(new THREE.MeshStandardMaterial({
      ...surfaceProps(plasterCreamMaps, 0.025, 0.74, 0.88),
      color: '#f2e5cb',
      metalness: 0.03,
    })),
    palaceFrieze: trackMat(new THREE.MeshStandardMaterial({ map: friezeTex, roughness: 0.78 })),
    wood: trackMat(new THREE.MeshStandardMaterial({
      map: woodTex,
      ...surfaceProps(woodMaps, 0.05, 0.84),
      color: '#8f5b38',
    })),
    woodDark: trackMat(new THREE.MeshStandardMaterial({
      map: woodTex,
      ...surfaceProps(woodMaps, 0.055, 0.86),
      color: '#5c3822',
    })),
    thatch: trackMat(new THREE.MeshStandardMaterial({ map: thatchTex, color: '#d1ac63', roughness: 0.93 })),
    wicker: trackMat(new THREE.MeshStandardMaterial({ map: thatchTex, color: '#ad7d42', roughness: 0.9 })),
    terracotta: trackMat(new THREE.MeshStandardMaterial({ color: '#b75c3e', roughness: 0.82 })),
    clayWet: trackMat(new THREE.MeshStandardMaterial({ color: '#61412a', roughness: 0.62 })),
    strawDry: trackMat(new THREE.MeshStandardMaterial({ color: '#d8b663', roughness: 0.92 })),
    linenRaw: trackMat(new THREE.MeshStandardMaterial({ map: linenTex, color: '#dfcfac', roughness: 0.88 })),
    linenFine: trackMat(new THREE.MeshStandardMaterial({ map: linenTex, color: '#f4ecd9', roughness: 0.82 })),
    linenRoyal: trackMat(new THREE.MeshStandardMaterial({ map: linenTex, color: '#faf3e4', roughness: 0.78 })),
    crimsonBanner: trackMat(new THREE.MeshStandardMaterial({ color: '#9c3627', roughness: 0.82, side: THREE.DoubleSide })),
    lapis: trackMat(new THREE.MeshStandardMaterial({ color: '#215482', emissive: '#0c233a', emissiveIntensity: 0.22, roughness: 0.42, metalness: 0.18 })),
    turquoise: trackMat(new THREE.MeshStandardMaterial({ color: '#2bc8bc', emissive: '#10605a', emissiveIntensity: 0.35, roughness: 0.35, metalness: 0.25 })),
    gold: trackMat(new THREE.MeshStandardMaterial({ color: '#ebb650', emissive: '#5f3b0c', emissiveIntensity: 0.26, roughness: 0.28, metalness: 0.84 })),
    bronze: trackMat(new THREE.MeshStandardMaterial({ color: '#9f703b', roughness: 0.4, metalness: 0.7 })),
    skinPharaoh: trackMat(new THREE.MeshStandardMaterial({ color: '#bd764a', roughness: 0.68 })),
    skinWarm: trackMat(new THREE.MeshStandardMaterial({ color: '#b16a40', roughness: 0.72 })),
    skinSunned: trackMat(new THREE.MeshStandardMaterial({ color: '#995734', roughness: 0.78 })),
    hairDark: trackMat(new THREE.MeshStandardMaterial({ color: '#1f1714', roughness: 0.78 })),
    palmTrunk: trackMat(new THREE.MeshStandardMaterial({ map: palmBarkTex, color: '#94704a', roughness: 0.94 })),
    palmFrond: trackMat(new THREE.MeshStandardMaterial({ color: '#467a36', roughness: 0.76, side: THREE.DoubleSide })),
    waterPool: trackMat(new THREE.MeshStandardMaterial({ color: '#2b7d97', roughness: 0.16, metalness: 0.18 })),
    scroll: trackMat(new THREE.MeshStandardMaterial({ map: scrollTex, emissive: '#6e4918', emissiveIntensity: 0.28, roughness: 0.72 })),
    ember: trackMat(new THREE.MeshStandardMaterial({ color: '#ffcb66', emissive: '#ff851b', emissiveIntensity: 1.6, roughness: 0.3 })),
  }

  return {
    textures,
    materials,
    geometries,
    geo,
    skyUniforms,
    mats,
    dispose: () => {
      for (const tex of textures) tex.dispose()
      for (const mat of materials) mat.dispose()
      for (const geo of geometries) geo.dispose()
    },
  }
}

export function createKingdomSkyDome(res: KingdomVisualResources): THREE.Mesh {
  const skyMat = new THREE.ShaderMaterial({
    uniforms: res.skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uBottomColor;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;
      void main() {
        float h = clamp(vWorldDir.y, -1.0, 1.0);
        vec3 sky = h >= 0.0
          ? mix(uHorizonColor, uTopColor, pow(h, 0.52))
          : mix(uHorizonColor, uBottomColor, clamp(-h * 3.0, 0.0, 1.0));
        float sunDot = max(dot(normalize(vWorldDir), uSunDir), 0.0);
        sky += vec3(0.30, 0.22, 0.12) * pow(sunDot, 14.0);
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  })
  const skyGeo = new THREE.SphereGeometry(148, 32, 20)
  res.materials.push(skyMat)
  res.geometries.push(skyGeo)
  const mesh = new THREE.Mesh(skyGeo, skyMat)
  mesh.name = 'KingdomSkyDome'
  mesh.renderOrder = -1
  return mesh
}

function makePrims(res: KingdomVisualResources) {
  return {
    box: (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material): THREE.Mesh => {
      const m = new THREE.Mesh(res.geo.box, mat)
      m.position.set(x, y, z)
      m.scale.set(w, h, d)
      return m
    },
    cyl: (rt: number, rb: number, h: number, seg: number, x: number, y: number, z: number, mat: THREE.Material): THREE.Mesh => {
      const { geometry, radiusScale } = res.geo.cyl(rt, rb, seg)
      const m = new THREE.Mesh(geometry, mat)
      m.position.set(x, y, z)
      m.scale.set(radiusScale, h, radiusScale)
      return m
    },
  }
}

function cyl(rt: number, rb: number, h: number, seg: number, x: number, y: number, z: number, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat)
  m.position.set(x, y, z)
  return m
}

function pushCollider(colliders: BoxCollider[], x: number, z: number, hx: number, hz: number): BoxCollider {
  const c: BoxCollider = { x, z, hx, hz, cos: 1, sin: 0, active: true }
  colliders.push(c)
  return c
}

export function buildArabicSignPlaque(
  res: KingdomVisualResources,
  text: string,
  width = 3.2,
  height = 0.72,
  variant: 'stone' | 'wood' = 'stone',
): THREE.Group {
  const { mats } = res
  const g = new THREE.Group()
  g.name = `ArabicSign:${text}`
  const faceTex = makeCanvasTexture(512, 128, (ctx, w, h) => {
    ctx.fillStyle = variant === 'stone' ? '#1c3b57' : '#3a2414'
    ctx.fillRect(0, 0, w, h)
    if (typeof ctx.strokeRect === 'function') {
      ctx.strokeStyle = '#d9a441'
      ctx.lineWidth = 8
      ctx.strokeRect(8, 8, w - 16, h - 16)
      ctx.lineWidth = 2
      ctx.strokeStyle = variant === 'stone' ? '#2bc8bc' : '#b88336'
      ctx.strokeRect(18, 18, w - 36, h - 36)
    }
    if (typeof ctx.fillText === 'function') {
      ctx.fillStyle = '#f8e6ba'
      ctx.font = 'bold 46px "Noto Sans Arabic", "Cairo", Tahoma, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, w * 0.5, h * 0.54)
    }
  }, 1, 1, 4)
  res.textures.push(faceTex)
  const faceMat = new THREE.MeshStandardMaterial({
    map: faceTex,
    roughness: 0.45,
    metalness: 0.14,
  })
  res.materials.push(faceMat)
  const { box } = makePrims(res)
  const frameMat = variant === 'stone' ? mats.limestoneTrim : mats.woodDark
  g.add(
    box(width + 0.18, height + 0.16, 0.12, 0, 0, -0.02, frameMat),
    box(width, height, 0.08, 0, 0, 0.04, faceMat),
    box(width + 0.24, 0.07, 0.16, 0, height * 0.5 + 0.08, 0, mats.gold),
  )
  return noShadow(g)
}

export function buildAmphora(mat: THREE.Material, scale = 1, res?: KingdomVisualResources): THREE.Mesh {
  const geo = res
    ? res.geo.amphora()
    : new THREE.LatheGeometry([
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.11, 0),
      new THREE.Vector2(0.21, 0.22),
      new THREE.Vector2(0.19, 0.44),
      new THREE.Vector2(0.08, 0.58),
      new THREE.Vector2(0.12, 0.66),
      new THREE.Vector2(0.07, 0.66),
    ], 12)
  const m = new THREE.Mesh(geo, mat)
  m.scale.setScalar(scale)
  return noShadow(m)
}

export function buildWickerBasket(
  mat: THREE.Material,
  fillMat?: THREE.Material,
  radius = 0.35,
  height = 0.32,
  res?: KingdomVisualResources,
): THREE.Group {
  const g = new THREE.Group()
  if (res) {
    const body = new THREE.Mesh(res.geo.basket(), mat)
    body.scale.set(radius, height, radius)
    g.add(body)
  } else {
    const pts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(radius * 0.72, 0),
      new THREE.Vector2(radius, height * 0.78),
      new THREE.Vector2(radius * 1.04, height),
      new THREE.Vector2(radius * 0.92, height),
      new THREE.Vector2(radius * 0.65, 0.05),
      new THREE.Vector2(0, 0.04),
    ]
    g.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 14), mat))
  }
  if (fillMat) {
    const moundGeo = res
      ? res.geo.hemi(10, 6, Math.PI * 0.5)
      : new THREE.SphereGeometry(radius * 0.85, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5)
    const mound = new THREE.Mesh(moundGeo, fillMat)
    if (res) {
      mound.scale.set(radius * 0.85, radius * 0.85 * 0.52, radius * 0.85)
    } else {
      mound.scale.set(1, 0.52, 1)
    }
    mound.position.y = height * 0.74
    g.add(mound)
  }
  return noShadow(g)
}

export function buildGrainSack(
  mat: THREE.Material,
  ropeMat: THREE.Material,
  sx = 0.42,
  sy = 0.56,
  sz = 0.36,
  res?: KingdomVisualResources,
): THREE.Group {
  const g = new THREE.Group()
  const bodyGeo = res ? res.geo.sphere(10, 8) : new THREE.SphereGeometry(0.5, 10, 8)
  const body = new THREE.Mesh(bodyGeo, mat)
  if (res) {
    body.scale.set(sx * 0.5, sy * 0.5, sz * 0.5)
  } else {
    body.scale.set(sx, sy, sz)
  }
  body.position.y = sy * 0.45
  const neck = res
    ? makePrims(res).cyl(sx * 0.24, sx * 0.36, 0.14, 8, 0, sy * 0.9, 0, mat)
    : cyl(sx * 0.24, sx * 0.36, 0.14, 8, 0, sy * 0.9, 0, mat)
  const tie = new THREE.Mesh(new THREE.TorusGeometry(sx * 0.26, 0.025, 6, 12), ropeMat)
  tie.rotation.x = Math.PI / 2
  tie.position.y = sy * 0.85
  g.add(body, neck, tie)
  return noShadow(g)
}

export function buildDatePalm(res: KingdomVisualResources, height = 6.6, seed = 0): THREE.Group {
  const { mats } = res
  const { box } = makePrims(res)
  const palm = new THREE.Group()
  palm.name = 'KingdomDatePalm'
  const trunkGeo = res.geo.palmTrunk()
  const bend = 0.22
  const noise = (value: number): number => {
    const raw = Math.sin(value * 12.9898 + 78.233) * 43758.5453
    return raw - Math.floor(raw)
  }

  const lean = seed * 1.4
  const leanZ = (noise(seed + 2.4) - 0.5) * 0.13
  const leanX = (noise(seed + 8.1) - 0.5) * 0.07
  const trunk = new THREE.Mesh(trunkGeo, mats.palmTrunk)
  trunk.scale.set(1, height, 1)
  trunk.rotation.y = lean
  trunk.rotation.z = leanZ
  trunk.rotation.x = leanX
  palm.add(trunk)

  const crown = new THREE.Group()
  crown.name = 'KingdomPalmCrown'
  crown.userData.windPhase = noise(seed + 17.3) * Math.PI * 2
  crown.userData.windAmplitude = 0.014 + noise(seed + 23.7) * 0.018
  crown.position.set(
    -Math.sin(leanZ) * height + Math.cos(lean) * bend,
    Math.cos(leanZ) * Math.cos(leanX) * height,
    Math.sin(leanX) * height - Math.sin(lean) * bend,
  )
  const datesGeo = res.geo.palmDates()
  for (let d = 0; d < 3; d += 1) {
    const a = (d / 3) * Math.PI * 2
    const dates = noShadow(new THREE.Mesh(datesGeo, mats.gold))
    dates.position.set(Math.cos(a) * 0.26, -0.3, Math.sin(a) * 0.26)
    dates.scale.set(0.85, 1.35, 0.85)
    crown.add(dates)
  }
  for (let f = 0; f < 9; f += 1) {
    const variation = noise(seed * 1.7 + f * 9.13)
    const length = 0.84 + variation * 0.34
    const fa = (f / 9) * Math.PI * 2 + (seed % 3) * 0.2 + (variation - 0.5) * 0.12
    const arm = new THREE.Group()
    arm.rotation.y = fa
    const inner = box(0.24 * length, 0.045, 1.42 * length, 0, 0.26, 0.7 * length, mats.palmFrond)
    inner.rotation.x = -0.31 - variation * 0.12
    const outer = box(0.16 * length, 0.036, 1.22 * length, 0, 0.12 + variation * 0.07, 1.78 * length, mats.palmFrond)
    outer.rotation.x = 0.3 + variation * 0.2
    arm.add(inner, outer)
    crown.add(arm)
  }
  palm.add(crown)
  return palm
}

export function buildLotusColumn(res: KingdomVisualResources, height = 4.2, radius = 0.28, polychrome = false): THREE.Group {
  const { mats } = res
  const { box, cyl } = makePrims(res)
  const g = new THREE.Group()
  g.add(cyl(radius * 1.38, radius * 1.48, 0.22, 12, 0, 0.11, 0, mats.limestone))
  g.add(cyl(radius * 0.88, radius * 1.05, height - 0.82, 12, 0, 0.22 + (height - 0.82) * 0.5, 0, polychrome ? mats.plasterCream : mats.limestone))
  if (polychrome) {
    g.add(cyl(radius * 0.95, radius * 0.95, 0.18, 12, 0, height * 0.42, 0, mats.lapis))
    g.add(cyl(radius * 0.95, radius * 0.95, 0.14, 12, 0, height * 0.46, 0, mats.gold))
  }
  g.add(cyl(radius * 1.48, radius * 0.92, 0.42, 12, 0, height - 0.39, 0, polychrome ? mats.gold : mats.limestoneTrim))
  g.add(box(radius * 2.7, 0.18, radius * 2.7, 0, height - 0.09, 0, mats.limestone))
  return g
}

function addInsetWindow(
  parent: THREE.Group,
  box: (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => THREE.Mesh,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  frameMat: THREE.Material,
  insetMat: THREE.Material,
): void {
  // Two shallow, shadow-free layers create a readable recessed opening without new geometry types.
  parent.add(
    noShadow(box(width + 0.2, height + 0.2, 0.16, x, y, z + 0.01, frameMat)),
    noShadow(box(width, height, 0.08, x, y, z - 0.035, insetMat)),
  )
}

export function buildOrdinaryHome(
  res: KingdomVisualResources,
  colliders: BoxCollider[],
  x: number,
  z: number,
  w: number,
  d: number,
  doorSide: 'n' | 's' | 'e' | 'w',
): THREE.Group {
  const { mats } = res
  const { box, cyl } = makePrims(res)
  const h = 2.7
  const g = new THREE.Group()
  g.name = 'Kingdom Ordinary Mudbrick Home'
  g.position.set(x, 0, z)

  // Compact earthen plinth, raw mudbrick body, slightly recessed thatch parapet & exposed timber roof beams
  g.add(
    noShadow(box(w + 0.36, 0.14, d + 0.36, 0, 0.07, 0, mats.mudbrickDark)),
    box(w, h, d, 0, h * 0.5 + 0.14, 0, mats.mudbrickRaw),
    box(w + 0.22, 0.2, d + 0.22, 0, h + 0.22, 0, mats.mudbrickDark),
    noShadow(box(w - 0.32, 0.14, d - 0.32, 0, h + 0.31, 0, mats.thatch)),
  )
  for (let i = -2; i <= 2; i += 1) {
    g.add(box(0.12, 0.12, d + 0.5, i * (w * 0.2), h + 0.12, 0, mats.woodDark))
  }

  const faceG = new THREE.Group()
  faceG.rotation.y = doorSide === 's' ? 0 : doorSide === 'n' ? Math.PI : doorSide === 'e' ? Math.PI / 2 : -Math.PI / 2
  const fz = (doorSide === 'e' || doorSide === 'w' ? w : d) * 0.5
  faceG.add(
    // Timber doorway threshold & lintel (no ornate limestone trim — ordinary home)
    box(1.16, 1.82, 0.14, 0, 1.04, fz + 0.04, mats.wood),
    box(0.84, 1.62, 0.12, 0, 0.94, fz + 0.07, mats.woodDark),
    box(1.42, 0.14, 0.24, 0, 1.98, fz + 0.09, mats.woodDark),
    // Simple reed porch canopy on wooden poles
    cyl(0.055, 0.065, 2.05, 6, -0.95, 1.02, fz + 1.05, mats.woodDark),
    cyl(0.055, 0.065, 2.05, 6, 0.95, 1.02, fz + 1.05, mats.woodDark),
    box(2.15, 0.07, 1.18, 0, 2.04, fz + 0.58, mats.thatch),
    // Small mudbrick cooking hearth & woven mat
    cyl(0.36, 0.44, 0.56, 10, -1.65, 0.28, fz + 0.55, mats.mudbrickDark),
    noShadow(cyl(0.24, 0.24, 0.08, 10, -1.65, 0.56, fz + 0.55, mats.ember)),
    noShadow(box(1.4, 0.03, 0.95, 0.35, 0.02, fz + 0.65, mats.thatch)),
  )
  const jar = buildAmphora(mats.terracotta, 0.92, res)
  jar.position.set(1.45, 0.12, fz + 0.45)
  const basket = buildWickerBasket(mats.wicker, mats.strawDry, 0.3, 0.28, res)
  basket.position.set(1.9, 0.08, fz + 0.5)
  // Small, dark ventilation openings distinguish the compact mudbrick dwelling from higher-status homes.
  for (const wx of [-w * 0.31, w * 0.31]) {
    addInsetWindow(faceG, box, wx, 1.95, fz, 0.46, 0.4, mats.mudbrickDark, mats.woodDark)
  }
  faceG.add(jar, basket)
  g.add(faceG)

  pushCollider(colliders, x, z, w * 0.5, d * 0.5)
  return g
}

export function buildMiddleHome(
  res: KingdomVisualResources,
  colliders: BoxCollider[],
  x: number,
  z: number,
  w: number,
  d: number,
  doorSide: 'n' | 's' | 'e' | 'w',
): THREE.Group {
  const { mats } = res
  const { box, cyl } = makePrims(res)
  const h1 = 3.1
  const g = new THREE.Group()
  g.name = 'Kingdom Middle-Class Residence'
  g.position.set(x, 0, z)

  // Raised limestone-sandstone step plinth + warm plastered ground floor + upper partial roof terrace pavilion
  g.add(
    noShadow(box(w + 0.46, 0.22, d + 0.46, 0, 0.11, 0, mats.mudbrickDark)),
    box(w, h1, d, 0, h1 * 0.5 + 0.22, 0, mats.plasterWarm),
    box(w + 0.14, 0.24, d + 0.14, 0, h1 + 0.18, 0, mats.plasterCream),
    // Upper half-story terrace room + shaded timber roof loggia
    box(w * 0.56, 1.7, d * 0.58, -w * 0.14, h1 + 1.05, d * 0.1, mats.plasterWarm),
    box(w * 0.6, 0.18, d * 0.62, -w * 0.14, h1 + 1.92, d * 0.1, mats.plasterCream),
    cyl(0.06, 0.07, 1.55, 6, w * 0.28, h1 + 0.96, -d * 0.22, mats.wood),
    cyl(0.06, 0.07, 1.55, 6, w * 0.28, h1 + 0.96, d * 0.22, mats.wood),
    box(w * 0.34, 0.08, d * 0.62, w * 0.22, h1 + 1.72, 0, mats.thatch),
  )

  const faceG = new THREE.Group()
  faceG.rotation.y = doorSide === 's' ? 0 : doorSide === 'n' ? Math.PI : doorSide === 'e' ? Math.PI / 2 : -Math.PI / 2
  const fz = (doorSide === 'e' || doorSide === 'w' ? w : d) * 0.5
  faceG.add(
    box(1.42, 2.15, 0.18, 0, 1.28, fz + 0.05, mats.limestone),
    box(0.96, 1.88, 0.14, 0, 1.16, fz + 0.09, mats.woodDark),
    box(1.75, 0.18, 0.28, 0, 2.42, fz + 0.1, mats.limestoneTrim),
    // Wooden veranda columns & shade awning
    cyl(0.075, 0.09, 2.4, 8, -1.3, 1.4, fz + 1.15, mats.wood),
    cyl(0.075, 0.09, 2.4, 8, 1.3, 1.4, fz + 1.15, mats.wood),
    box(2.9, 0.1, 1.28, 0, 2.58, fz + 0.64, mats.thatch),
  )
  for (const wx of [-w * 0.29, w * 0.29]) {
    addInsetWindow(faceG, box, wx, h1 - 0.62, fz, 0.7, 0.58, mats.limestoneTrim, mats.woodDark)
  }
  const jar = buildAmphora(mats.terracotta, 1.05, res)
  jar.position.set(1.75, 0.18, fz + 0.45)
  const sack = buildGrainSack(mats.linenRaw, mats.wicker, 0.4, 0.52, 0.34, res)
  sack.position.set(-1.75, 0.12, fz + 0.45)
  faceG.add(jar, sack)
  g.add(faceG)

  pushCollider(colliders, x, z, w * 0.5, d * 0.5)
  return g
}

export function buildWealthyEstate(
  res: KingdomVisualResources,
  colliders: BoxCollider[],
  x: number,
  z: number,
  w: number,
  d: number,
  doorSide: 'n' | 's' | 'e' | 'w',
): THREE.Group {
  const { mats } = res
  const { box } = makePrims(res)
  const h1 = 3.8
  const h2 = 2.4
  const g = new THREE.Group()
  g.name = 'Kingdom Wealthy Noble Estate'
  g.position.set(x, 0, z)

  // Raised limestone podium + crisp cream-plastered double-story villa + painted frieze band + roof pergola
  g.add(
    noShadow(box(w + 0.7, 0.34, d + 0.7, 0, 0.17, 0, mats.limestone)),
    box(w, h1, d, 0, h1 * 0.5 + 0.34, 0, mats.plasterCream),
    box(w + 0.12, 0.38, d + 0.12, 0, h1 + 0.15, 0, mats.palaceFrieze),
    box(w * 0.78, h2, d * 0.72, 0, h1 + h2 * 0.5 + 0.34, d * 0.06, mats.plasterCream),
    box(w * 0.82, 0.28, d * 0.76, 0, h1 + h2 + 0.42, d * 0.06, mats.limestoneTrim),
  )

  // Colonnaded front portico & courtyard garden water basin facing doorSide
  const faceG = new THREE.Group()
  faceG.rotation.y = doorSide === 's' ? 0 : doorSide === 'n' ? Math.PI : doorSide === 'e' ? Math.PI / 2 : -Math.PI / 2
  const fz = (doorSide === 'e' || doorSide === 'w' ? w : d) * 0.5
  faceG.add(
    // Stone portico floor & monumental painted doorway
    noShadow(box(w * 0.68, 0.24, 1.45, 0, 0.12, fz + 0.72, mats.courtyardPaving)),
    box(2.0, 2.75, 0.22, 0, 1.72, fz + 0.06, mats.limestoneTrim),
    box(1.32, 2.38, 0.16, 0, 1.54, fz + 0.1, mats.woodDark),
    box(2.35, 0.3, 0.36, 0, 3.18, fz + 0.14, mats.palaceFrieze),
    // Overhanging colonnade canopy
    box(w * 0.7, 0.2, 1.52, 0, 3.55, fz + 0.76, mats.limestoneTrim),
  )
  for (const cx of [-w * 0.27, -w * 0.09, w * 0.09, w * 0.27]) {
    const col = buildLotusColumn(res, 3.35, 0.2, true)
    col.position.set(cx, 0.24, fz + 1.15)
    faceG.add(col)
  }
  // Finished ground-floor openings sit between the portico columns; the upper row follows the raised room.
  for (const wx of [-w * 0.18, w * 0.18]) {
    addInsetWindow(faceG, box, wx, 2.0, fz, 0.74, 0.92, mats.limestoneTrim, mats.lapis)
  }
  const upperFaceG = new THREE.Group()
  upperFaceG.rotation.y = faceG.rotation.y
  // The upper room is offset on its roof terrace; local +Z follows the selected rotated façade.
  const upperFaceOffset = doorSide === 'n'
    ? d * 0.3
    : doorSide === 's'
      ? d * 0.42
      : w * 0.39
  const upperWindowSpread = doorSide === 'e' || doorSide === 'w' ? d * 0.2 : w * 0.22
  const upperWindowY = h1 + h2 * 0.5 + 0.34
  for (const wx of [-upperWindowSpread, upperWindowSpread]) {
    addInsetWindow(upperFaceG, box, wx, upperWindowY, upperFaceOffset, 0.72, 0.82, mats.gold, mats.lapis)
  }
  g.add(upperFaceG)

  // Compact ornamental garden pool & date palms in courtyard apron
  faceG.add(
    noShadow(box(3.1, 0.16, 1.35, 0, 0.08, fz + 2.32, mats.limestoneTrim)),
    noShadow(box(2.65, 0.06, 0.96, 0, 0.15, fz + 2.32, mats.waterPool)),
  )
  for (const px of [-w * 0.34, w * 0.34]) {
    const palm = buildDatePalm(res, 5.0, px)
    palm.position.set(px, 0, fz + 2.15)
    faceG.add(palm)
  }
  g.add(faceG)

  pushCollider(colliders, x, z, w * 0.5 + 0.2, d * 0.5 + 0.2)
  // Garden basin & flanking palm colliders on front apron
  const signDirZ = doorSide === 'n' ? -1 : doorSide === 's' ? 1 : 0
  const signDirX = doorSide === 'e' ? 1 : doorSide === 'w' ? -1 : 0
  if (signDirZ !== 0) {
    pushCollider(colliders, x, z + signDirZ * (fz + 2.32), 1.6, 0.72)
    pushCollider(colliders, x - w * 0.34, z + signDirZ * (fz + 2.15), 0.32, 0.32)
    pushCollider(colliders, x + w * 0.34, z + signDirZ * (fz + 2.15), 0.32, 0.32)
  } else if (signDirX !== 0) {
    pushCollider(colliders, x + signDirX * (fz + 2.32), z, 0.72, 1.6)
  }
  return g
}

export function buildRoyalPalace(
  res: KingdomVisualResources,
  colliders: BoxCollider[],
  x: number,
  z: number,
): THREE.Group {
  const { mats } = res
  const { box, cyl } = makePrims(res)
  const g = new THREE.Group()
  g.name = 'Kingdom Royal Palace'
  g.position.set(x, 0, z)

  // Monumental limestone palace core + raised ceremonial terrace facing West (-X)
  g.add(
    noShadow(box(13.8, 0.55, 14.2, 0.8, 0.275, 0, mats.limestone)),
    box(11.4, 7.2, 12.6, 1.8, 4.15, 0, mats.plasterCream),
    box(11.8, 0.65, 13.0, 1.8, 7.95, 0, mats.palaceFrieze),
    box(12.2, 0.35, 13.4, 1.8, 8.42, 0, mats.limestoneTrim),
    // Stepped upper royal clerestory pavilion
    box(7.6, 2.4, 8.4, 2.4, 9.75, 0, mats.plasterCream),
    box(8.0, 0.45, 8.8, 2.4, 11.1, 0, mats.gold),
  )

  // Tall recessed openings and lapis surrounds articulate the palace's long side elevations.
  for (const side of [-1, 1]) {
    const sideFacade = new THREE.Group()
    sideFacade.position.set(1.8, 0, side * 6.3)
    if (side < 0) sideFacade.rotation.y = Math.PI
    for (const wx of [-2.55, 2.55]) {
      addInsetWindow(sideFacade, box, wx, 3.85, 0, 1.0, 1.5, mats.limestoneTrim, mats.lapis)
    }
    g.add(sideFacade)

    const clerestoryFacade = new THREE.Group()
    clerestoryFacade.position.set(2.4, 0, side * 4.2)
    if (side < 0) clerestoryFacade.rotation.y = Math.PI
    addInsetWindow(clerestoryFacade, box, 0, 9.78, 0, 1.08, 1.05, mats.limestoneTrim, mats.lapis)
    g.add(clerestoryFacade)
  }

  // A restrained lapis band and gold coping finish the raised clerestory without adding lights or heavy assets.
  for (const side of [-1, 1]) {
    const band = noShadow(box(7.55, 0.12, 0.1, 2.4, 10.88, side * 4.28, mats.lapis))
    g.add(band)
  }

  // Twin battered entrance pylons facing West (-X) at x_local = -4.2 (world x ≈ 20.3)
  const palacePylonGeo = res.geo.cyl(1.45, 1.95, 4)
  for (const pz of [-4.2, 4.2]) {
    const pylon = new THREE.Mesh(palacePylonGeo.geometry, mats.limestone)
    pylon.rotation.y = Math.PI / 4
    pylon.scale.set(0.82 * palacePylonGeo.radiusScale, 8.4, 1.35 * palacePylonGeo.radiusScale)
    pylon.position.set(-4.3, 4.75, pz)
    const cornice = box(2.5, 0.48, 3.8, -4.3, 9.1, pz, mats.palaceFrieze)
    const cap = box(2.75, 0.26, 4.05, -4.3, 9.46, pz, mats.limestoneTrim)
    // Tall cedar ceremonial flagstaff with crimson & gold banner
    const staff = cyl(0.075, 0.1, 10.6, 8, -5.7, 5.3, pz, mats.woodDark)
    const finial = cyl(0.02, 0.12, 0.45, 8, -5.7, 10.8, pz, mats.gold)
    const banner = box(0.04, 3.4, 0.9, -5.7, 8.4, pz, mats.crimsonBanner)
    g.add(pylon, cornice, cap, staff, finial, banner)
  }

  // Grand central royal doorway & lintel with gold solar emblem
  g.add(
    box(0.45, 5.6, 3.8, -3.9, 3.35, 0, mats.limestoneTrim),
    box(0.35, 4.9, 2.6, -4.02, 3.0, 0, mats.woodDark),
    box(0.65, 0.72, 4.4, -4.05, 6.42, 0, mats.palaceFrieze),
    noShadow(cyl(0.45, 0.45, 0.18, 16, -4.26, 6.42, 0, mats.gold)),
  )
  g.children[g.children.length - 1].rotation.z = Math.PI / 2

  // Ceremonial portico colonnade & stepped western dais ramp
  g.add(
    noShadow(box(4.8, 0.44, 9.4, -6.2, 0.22, 0, mats.courtyardPaving)),
    noShadow(box(1.4, 0.22, 6.8, -9.1, 0.11, 0, mats.limestoneTrim)),
    box(3.4, 0.36, 9.6, -5.9, 5.8, 0, mats.limestoneTrim),
  )
  for (const cz of [-3.4, -1.4, 1.4, 3.4]) {
    const col = buildLotusColumn(res, 5.2, 0.28, true)
    col.position.set(-7.1, 0.44, cz)
    g.add(col)
  }
  // Twin sphinx-inspired guardian plinths flanking palace steps
  const guardHeadGeo = res.geo.sphere(10, 8)
  for (const sz of [-4.1, 4.1]) {
    const head = new THREE.Mesh(guardHeadGeo, mats.gold)
    head.scale.setScalar(0.32)
    head.position.set(-8.75, 1.55, sz)
    g.add(
      box(2.2, 0.75, 1.15, -8.3, 0.375, sz, mats.limestone),
      box(1.5, 0.65, 0.7, -8.2, 1.07, sz, mats.sandDune),
      head,
    )
  }

  // Grand royal sign plaque mounted above the portico architrave facing West (-X)
  const palaceSign = buildArabicSignPlaque(res, 'القصر الملكي', 3.9, 0.84, 'stone')
  palaceSign.rotation.y = -Math.PI * 0.5
  palaceSign.position.set(-7.62, 6.42, 0)
  g.add(palaceSign)

  // Colliders cover palace core, pylons, guardian plinths, and portico columns while keeping western plaza clear
  pushCollider(colliders, x + 1.8, z, 6.2, 6.8)
  pushCollider(colliders, x - 4.3, z - 4.2, 1.4, 2.0)
  pushCollider(colliders, x - 4.3, z + 4.2, 1.4, 2.0)
  for (const sz of [-4.1, 4.1]) pushCollider(colliders, x - 8.3, z + sz, 1.15, 0.62)
  for (const cz of [-3.4, -1.4, 1.4, 3.4]) pushCollider(colliders, x - 7.1, z + cz, 0.34, 0.34)
  return g
}

export function buildGovernorOffice(
  res: KingdomVisualResources,
  colliders: BoxCollider[],
  x: number,
  z: number,
): { group: THREE.Group; scrollProp: THREE.Object3D } {
  const { mats } = res
  const { box, cyl } = makePrims(res)
  const g = new THREE.Group()
  g.name = 'Kingdom Governor Office'
  g.position.set(x, 0, z)

  // Open-south courtyard paved floor around (-18, -12), separated cleanly from Weaving Hall at x = -20.7
  g.add(noShadow(box(5.6, 0.1, 8.2, 0.2, 0.05, -0.5, mats.courtyardPaving)))

  // Enclosed rear archive room on North side (local z = -3.1 => world z = -15.1)
  g.add(
    box(5.6, 3.6, 2.8, 0.2, 1.85, -3.1, mats.plasterWarm),
    box(5.9, 0.3, 3.1, 0.2, 3.75, -3.1, mats.plasterCream),
    box(1.6, 2.3, 0.16, 0.2, 1.25, -1.68, mats.woodDark),
    // East wing wall (away from Weaving Hall) framing portico courtyard cleanly
    box(0.9, 3.2, 4.8, 2.55, 1.65, 0.7, mats.plasterWarm),
    box(1.1, 0.24, 5.0, 2.55, 3.35, 0.7, mats.plasterCream),
  )
  // West portico lotus columns + shaded canopy over (-18, -12) leaving passage to (-22, -13) wide open
  for (const cz of [-0.4, 2.2]) {
    const col = buildLotusColumn(res, 3.2, 0.2, false)
    col.position.set(-2.25, 0.1, cz)
    g.add(col)
  }
  g.add(box(5.6, 0.16, 4.2, 0.2, 3.35, 0.4, mats.thatch))

  // Scribe desk, unfinished record chest & scroll placed cleanly at local z = -1.85, clear of (-18,-12)
  g.add(
    box(2.0, 0.85, 0.9, 0.1, 0.48, -1.85, mats.woodDark),
    box(2.15, 0.1, 1.05, 0.1, 0.94, -1.85, mats.limestone),
    // Wooden scroll pigeonhole rack against east wing
    box(0.5, 1.75, 2.0, 1.8, 0.95, 0.1, mats.wood),
  )
  const scrollProp = new THREE.Group()
  scrollProp.position.set(0.1, 1.04, -1.85)
  scrollProp.add(
    box(0.65, 0.04, 0.45, -0.2, 0, 0, mats.scroll),
    cyl(0.05, 0.05, 0.52, 8, 0.16, 0.04, 0, mats.gold),
    box(0.55, 0.28, 0.36, 0.45, 0.14, 0, mats.wood),
  )
  g.add(noShadow(scrollProp))

  const officeSign = buildArabicSignPlaque(res, 'مكتب الحاكم الإقليمي', 3.4, 0.72, 'stone')
  officeSign.position.set(0.2, 3.02, 2.52)
  g.add(officeSign)

  // Colliders only on rear building, east wing, west columns, and desk (leaving (-18, -12) & west passage clear)
  pushCollider(colliders, x + 0.2, z - 3.1, 2.8, 1.4)
  pushCollider(colliders, x + 2.55, z + 0.7, 0.5, 2.4)
  pushCollider(colliders, x - 2.25, z - 0.4, 0.28, 0.28)
  pushCollider(colliders, x - 2.25, z + 2.2, 0.28, 0.28)
  pushCollider(colliders, x + 0.1, z - 1.85, 1.1, 0.52)
  return { group: g, scrollProp }
}

export function buildStateGranary(
  res: KingdomVisualResources,
  colliders: BoxCollider[],
  x: number,
  z: number,
): { group: THREE.Group; binIndicators: THREE.Mesh[]; ledgerScroll: THREE.Mesh } {
  const { mats } = res
  const { box, cyl } = makePrims(res)
  const g = new THREE.Group()
  g.name = 'Kingdom State Granary'
  g.position.set(x, 0, z)

  // Paved granary courtyard centered at (5, -13) with south entrance toward Vizier (5, -3)
  g.add(noShadow(box(12.2, 0.1, 10.2, 0, 0.05, -1.0, mats.courtyardPaving)))
  // Rear north wall, west wall, and east wall
  g.add(
    box(12.2, 2.6, 0.65, 0, 1.35, -5.8, mats.plasterWarm),
    box(0.65, 2.6, 9.8, -5.8, 1.35, -1.0, mats.plasterWarm),
    box(0.65, 2.6, 9.8, 5.8, 1.35, -1.0, mats.plasterWarm),
    // South flanking gate piers leaving wide center opening
    box(3.4, 2.8, 0.7, -4.1, 1.45, 3.7, mats.limestone),
    box(3.4, 2.8, 0.7, 4.1, 1.45, 3.7, mats.limestone),
  )

  // Three traditional domed Egyptian mudbrick grain silos along north bay (local z = -3.8)
  const siloPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(1.42, 0),
    new THREE.Vector2(1.38, 2.2),
    new THREE.Vector2(1.18, 3.15),
    new THREE.Vector2(0.76, 3.85),
    new THREE.Vector2(0.28, 4.15),
    new THREE.Vector2(0, 4.22),
  ]
  const siloGeo = new THREE.LatheGeometry(siloPts, 16)
  res.geometries.push(siloGeo)

  const binIndicators: THREE.Mesh[] = []
  for (let i = 0; i < 3; i += 1) {
    const sx = (i - 1) * 3.45
    const silo = new THREE.Mesh(siloGeo, mats.plasterCream)
    silo.position.set(sx, 0.1, -3.7)
    // Lower loading hatch & top rim
    const hatch = noShadow(box(0.75, 0.92, 0.22, sx, 0.72, -2.35, mats.woodDark))
    const rim = cyl(0.38, 0.42, 0.22, 12, sx, 4.3, -3.7, mats.terracotta)
    const tallySeal = noShadow(box(0.42, 0.22, 0.08, sx, 1.35, -2.32, mats.crimsonBanner))
    g.add(silo, hatch, rim, tallySeal)
    binIndicators.push(tallySeal)

    const sack = buildGrainSack(mats.linenRaw, mats.wicker, 0.44, 0.58, 0.36, res)
    sack.position.set(sx + 0.85, 0.1, -2.0)
    g.add(sack)
    pushCollider(colliders, x + sx, z - 3.7, 1.4, 1.4)
  }

  // Scribe inspection podium at east side of courtyard so center (5, -13) stays walkable
  g.add(
    box(1.5, 0.9, 0.95, 3.5, 0.5, 0.2, mats.wood),
    box(1.65, 0.1, 1.1, 3.5, 0.98, 0.2, mats.limestone),
  )
  const ledgerScroll = noShadow(box(0.75, 0.05, 0.5, 3.5, 1.06, 0.2, mats.scroll))
  g.add(ledgerScroll)

  // Entrance lintel beam & carved Arabic sign above South gate piers
  g.add(box(5.6, 0.55, 0.72, 0, 2.95, 3.7, mats.limestoneTrim))
  const granarySign = buildArabicSignPlaque(res, 'مخزن الغلال', 3.2, 0.7, 'stone')
  granarySign.position.set(0, 3.05, 4.1)
  g.add(granarySign)

  pushCollider(colliders, x, z - 5.8, 6.1, 0.35)
  pushCollider(colliders, x - 5.8, z - 1.0, 0.35, 4.9)
  pushCollider(colliders, x + 5.8, z - 1.0, 0.35, 4.9)
  pushCollider(colliders, x - 4.1, z + 3.7, 1.7, 0.35)
  pushCollider(colliders, x + 4.1, z + 3.7, 1.7, 0.35)
  pushCollider(colliders, x + 3.5, z + 0.2, 0.85, 0.58)
  return { group: g, binIndicators, ledgerScroll }
}

export function buildBrickWorkshop(
  res: KingdomVisualResources,
  colliders: BoxCollider[],
  x: number,
  z: number,
): {
  group: THREE.Group
  clayMix: THREE.Mesh
  bricks: THREE.Mesh[]
  wallDamaged: THREE.Group
  wallRepaired: THREE.Group
} {
  const { mats } = res
  const { box, cyl } = makePrims(res)
  const g = new THREE.Group()
  g.name = 'Kingdom Mudbrick Workshop'
  g.position.set(x, 0, z)

  // Packed earthen courtyard around (-13, 2) with proportional tiled stone UVs
  const floorGeo = applyTiledBoxUv(new THREE.BoxGeometry(7.8, 0.06, 7.2), 7.8, 0.06, 7.2, 2.6, 2.6)
  res.geometries.push(floorGeo)
  const floorMesh = noShadow(new THREE.Mesh(floorGeo, mats.streetStone))
  floorMesh.position.set(0, 0.03, 0)
  g.add(floorMesh)

  // Weathered mudbrick wall along north edge (local z = -2.9) — changes dynamically when repaired!
  const wallDamaged = new THREE.Group()
  wallDamaged.add(
    box(6.4, 2.3, 0.55, 0, 1.15, -2.9, mats.mudbrickRaw),
    // Missing eroded corner gap + fallen rubble
    noShadow(box(1.1, 0.45, 0.45, 1.6, 0.25, -2.4, mats.mudbrickDark)),
    noShadow(box(0.65, 0.35, 0.45, 2.2, 0.2, -2.3, mats.mudbrickRaw)),
  )
  const wallRepaired = new THREE.Group()
  wallRepaired.add(
    box(6.8, 2.6, 0.6, 0, 1.3, -2.9, mats.plasterWarm),
    box(7.0, 0.22, 0.72, 0, 2.65, -2.9, mats.plasterCream),
  )
  wallRepaired.visible = false
  g.add(wallDamaged, wallRepaired)

  // Mud & straw mixing basin on west side (local x = -2.6, z = 0)
  g.add(box(1.9, 0.42, 1.9, -2.6, 0.21, 0, mats.mudbrickDark))
  const clayMix = noShadow(box(1.5, 0.14, 1.5, -2.6, 0.38, 0, mats.clayWet))
  const strawBale = box(0.95, 0.48, 0.75, -2.7, 0.24, 1.65, mats.strawDry)
  g.add(clayMix, strawBale)

  // Wooden brick-pressing molds & 3 molded bricks drying in courtyard (visible progressively 1..3)
  g.add(
    noShadow(box(1.5, 0.24, 0.9, 2.2, 0.12, -1.0, mats.wood)),
    noShadow(box(1.3, 0.16, 0.7, 2.2, 0.26, -1.0, mats.woodDark)),
  )
  const bricks: THREE.Mesh[] = []
  for (let i = 0; i < 3; i += 1) {
    const b = noShadow(box(0.46, 0.2, 0.26, 1.85 + i * 0.56, 0.16, 0.25, mats.mudbrickRaw))
    b.visible = false
    g.add(b)
    bricks.push(b)
  }

  // Timber shade canopy posts & artisan tool bench + brick stamping beam
  for (const px of [-3.4, 3.4]) {
    g.add(cyl(0.08, 0.09, 2.95, 7, px, 1.48, -2.2, mats.woodDark))
    pushCollider(colliders, x + px, z - 2.2, 0.18, 0.18)
  }
  g.add(
    box(7.0, 0.16, 0.22, 0, 2.92, -2.2, mats.wood),
    // Craftsman's water jar, plaster float & wooden brick stamp table
    buildAmphora(mats.terracotta, 0.88, res),
  )
  g.children[g.children.length - 1].position.set(-1.35, 0.06, -1.9)
  const workshopSign = buildArabicSignPlaque(res, 'ورشة الطوب اللبن', 3.1, 0.66, 'wood')
  workshopSign.position.set(0, 3.25, -2.1)
  g.add(workshopSign)

  pushCollider(colliders, x, z - 2.9, 3.4, 0.38)
  pushCollider(colliders, x - 2.6, z, 0.95, 0.95)
  pushCollider(colliders, x - 2.7, z + 1.65, 0.5, 0.4)
  pushCollider(colliders, x + 2.2, z - 1.0, 0.8, 0.5)
  return { group: g, clayMix, bricks, wallDamaged, wallRepaired }
}

export function buildWeavingHall(
  res: KingdomVisualResources,
  colliders: BoxCollider[],
  x: number,
  z: number,
): { group: THREE.Group; warpThreads: THREE.Mesh; clothStrips: THREE.Mesh[] } {
  const { mats } = res
  const { box, cyl } = makePrims(res)
  const g = new THREE.Group()
  g.name = 'Kingdom Weaving Workshop'
  g.position.set(x, 0, z)

  // Packed stone courtyard extending west from (-22, -13) without overlapping Governor Office
  g.add(noShadow(box(7.2, 0.08, 8.6, -2.4, 0.04, -0.5, mats.courtyardPaving)))

  // West storage room wall & North rear shelter wall
  g.add(
    box(1.8, 3.2, 8.4, -5.2, 1.64, -0.5, mats.mudbrickRaw),
    box(2.0, 0.24, 8.6, -5.2, 3.3, -0.5, mats.plasterWarm),
    box(6.8, 3.2, 1.4, -2.2, 1.64, -4.1, mats.mudbrickRaw),
    box(7.0, 0.24, 1.6, -2.2, 3.3, -4.1, mats.plasterWarm),
  )
  // Timber pergola canopy covering the weaving yard cleanly
  for (const px of [-4.2, -2.0, 0.5]) {
    g.add(cyl(0.08, 0.09, 3.1, 7, px, 1.55, 2.8, mats.woodDark))
    pushCollider(colliders, x + px, z + 2.8, 0.18, 0.18)
  }
  for (let b = -4; b <= 1; b += 1) {
    g.add(box(0.14, 0.14, 6.8, b * 1.0 - 0.6, 3.15, -0.5, mats.wood))
  }
  g.add(box(6.2, 0.08, 6.2, -2.0, 3.25, -0.5, mats.thatch))
  const weavingSign = buildArabicSignPlaque(res, 'دار النسيج', 2.8, 0.64, 'wood')
  weavingSign.position.set(-1.85, 3.55, 2.66)
  g.add(weavingSign)

  // Horizontal Egyptian ground loom placed slightly west/north of (-22, -13) so (-22,-13) stays open
  const loomX = -1.8
  const loomZ = -1.6
  g.add(
    noShadow(box(3.2, 0.03, 2.0, loomX, 0.06, loomZ, mats.thatch)),
    // Two anchored wooden warp beams staked into floor
    noShadow(cyl(0.075, 0.075, 2.5, 8, loomX, 0.16, loomZ - 0.85, mats.woodDark)),
    noShadow(cyl(0.075, 0.075, 2.5, 8, loomX, 0.16, loomZ + 0.85, mats.woodDark)),
    // Heddle support pegs & shuttle bar
    noShadow(cyl(0.04, 0.045, 0.45, 6, loomX - 1.25, 0.26, loomZ, mats.wood)),
    noShadow(cyl(0.04, 0.045, 0.45, 6, loomX + 1.25, 0.26, loomZ, mats.wood)),
    noShadow(cyl(0.035, 0.035, 2.6, 6, loomX, 0.44, loomZ, mats.wood)),
  )
  g.children[g.children.length - 4].rotation.z = Math.PI / 2
  g.children[g.children.length - 3].rotation.z = Math.PI / 2
  g.children[g.children.length - 1].rotation.z = Math.PI / 2

  const warpThreads = noShadow(box(2.15, 0.02, 1.62, loomX, 0.17, loomZ, mats.linenRaw))
  warpThreads.visible = false
  g.add(warpThreads)

  const clothStrips: THREE.Mesh[] = []
  for (let i = 0; i < 3; i += 1) {
    const strip = noShadow(box(2.1, 0.035, 0.52, loomX, 0.185, loomZ + 0.55 - i * 0.54, mats.linenRoyal))
    strip.visible = false
    g.add(strip)
    clothStrips.push(strip)
  }

  // Industrial weaving hall props: indigo dye vat basin, yarn spinning stand, flax sheaves & dyed linen bolts
  g.add(
    box(1.1, 0.52, 1.1, -3.7, 0.28, 1.55, mats.limestone),
    noShadow(box(0.84, 0.12, 0.84, -3.7, 0.52, 1.55, mats.lapis)),
    noShadow(cyl(0.03, 0.04, 1.1, 6, -3.6, 0.62, -2.55, mats.woodDark)),
    noShadow(cyl(0.16, 0.16, 0.24, 10, -3.6, 0.92, -2.55, mats.linenRoyal)),
  )
  const basketA = buildWickerBasket(mats.wicker, mats.linenFine, 0.4, 0.34, res)
  basketA.position.set(-3.7, 0.08, -1.2)
  const basketB = buildWickerBasket(mats.wicker, mats.lapis, 0.36, 0.3, res)
  basketB.position.set(-3.7, 0.08, 0.2)
  g.add(basketA, basketB)

  pushCollider(colliders, x - 5.2, z - 0.5, 0.9, 4.2)
  pushCollider(colliders, x - 2.2, z - 4.1, 3.4, 0.7)
  pushCollider(colliders, x + loomX, z + loomZ, 1.35, 0.95)
  pushCollider(colliders, x - 3.7, z + 1.55, 0.58, 0.58)
  return { group: g, warpThreads, clothStrips }
}

export type KingdomNpcRole = 'pharaoh' | 'vizier' | 'craftsman' | 'worker'

export type KingdomNpcRig = {
  root: THREE.Group
  role: KingdomNpcRole
  torsoPivot: THREE.Group
  headPivot: THREE.Group
  leftArmPivot: THREE.Group
  rightArmPivot: THREE.Group
  baseYaw: number
  attentiveBlend: number
}

export function buildKingdomNpc(res: KingdomVisualResources, role: KingdomNpcRole): KingdomNpcRig {
  const { mats } = res
  const { box, cyl } = makePrims(res)
  const root = new THREE.Group()
  root.name = `Kingdom NPC — ${role}`

  const skin = role === 'pharaoh' ? mats.skinPharaoh : role === 'worker' ? mats.skinSunned : mats.skinWarm
  // Standing mat / plinth
  root.add(noShadow(cyl(0.62, 0.65, 0.05, 14, 0, 0.025, 0, role === 'pharaoh' ? mats.limestone : mats.thatch)))

  // Sandals & calves
  for (const sx of [-0.12, 0.12]) {
    root.add(
      noShadow(box(0.11, 0.04, 0.25, sx, 0.07, 0.04, role === 'pharaoh' ? mats.gold : mats.woodDark)),
      cyl(0.055, 0.048, 0.46, 8, sx, 0.32, 0, skin),
    )
  }

  // Lower garment & class station props aligned with Grade 10 social hierarchy
  if (role === 'vizier') {
    // High-waisted long white pleated vizier robe + chest suspenders + limestone dais
    root.add(
      cyl(0.68, 0.74, 0.12, 14, 0, 0.06, 0, mats.limestoneTrim),
      cyl(0.22, 0.26, 0.98, 12, 0, 0.78, 0, mats.linenRoyal),
      cyl(0.225, 0.225, 0.08, 12, 0, 1.25, 0, mats.gold),
      box(0.07, 0.42, 0.05, -0.09, 1.42, 0.17, mats.linenRoyal),
      box(0.07, 0.42, 0.05, 0.09, 1.42, 0.17, mats.linenRoyal),
    )
  } else if (role === 'pharaoh') {
    root.add(
      cyl(0.19, 0.25, 0.56, 12, 0, 0.78, 0, mats.linenRoyal),
      cyl(0.2, 0.2, 0.09, 12, 0, 1.05, 0, mats.gold),
      box(0.14, 0.52, 0.05, 0, 0.76, 0.22, mats.gold),
      box(0.1, 0.44, 0.06, 0, 0.76, 0.24, mats.lapis),
    )
  } else if (role === 'craftsman') {
    // Skilled craftsman: pleated white kilt + leather apron + bronze chisel & carpenter square at waist
    root.add(
      cyl(0.19, 0.23, 0.54, 12, 0, 0.76, 0, mats.linenFine),
      box(0.26, 0.48, 0.05, 0, 0.75, 0.2, mats.wood),
      cyl(0.2, 0.2, 0.08, 12, 0, 1.02, 0, mats.woodDark),
      // Tucked bronze chisel & plumb triangle on belt
      cyl(0.016, 0.02, 0.24, 6, -0.17, 0.92, 0.12, mats.bronze),
      box(0.09, 0.14, 0.04, 0.17, 0.94, 0.12, mats.terracotta),
    )
  } else {
    // Industrial worker: simple raw-linen work wrap + straw work sash + flax skein at belt
    root.add(
      cyl(0.18, 0.21, 0.44, 12, 0, 0.72, 0, mats.linenRaw),
      cyl(0.19, 0.19, 0.07, 12, 0, 0.95, 0, mats.strawDry),
      cyl(0.045, 0.055, 0.22, 6, -0.18, 0.85, 0.08, mats.linenRaw),
    )
  }

  const torsoPivot = new THREE.Group()
  torsoPivot.position.set(0, 1.02, 0)
  torsoPivot.add(
    cyl(0.21, 0.175, 0.52, 12, 0, 0.28, 0, role === 'vizier' ? mats.linenFine : skin),
    cyl(0.065, 0.075, 0.13, 10, 0, 0.59, 0, skin),
  )
  if (role === 'pharaoh' || role === 'vizier') {
    torsoPivot.add(
      cyl(0.22, 0.25, 0.1, 14, 0, 0.48, 0, mats.lapis),
      cyl(0.2, 0.22, 0.05, 14, 0, 0.52, 0, mats.gold),
    )
    if (role === 'vizier') {
      // Gold vizier badge of office suspended at chest
      torsoPivot.add(cyl(0.045, 0.045, 0.03, 10, 0, 0.36, 0.2, mats.gold))
    }
  } else if (role === 'craftsman') {
    // Craftsman bronze necklace & cross-chest leather tool strap
    const strap = box(0.07, 0.56, 0.4, 0, 0.28, 0, mats.woodDark)
    strap.rotation.z = 0.55
    torsoPivot.add(strap)
  } else {
    // Industrial worker woven linen shoulder band
    const band = box(0.055, 0.52, 0.38, 0, 0.28, 0, mats.wicker)
    band.rotation.z = -0.5
    torsoPivot.add(band)
  }

  // Head pivot + class headdress / wig
  const headPivot = new THREE.Group()
  headPivot.position.set(0, 0.65, 0)
  const head = new THREE.Mesh(res.geo.sphere(12, 10), skin)
  head.position.set(0, 0.11, 0.01)
  head.scale.set(0.145 * 0.92, 0.145 * 1.08, 0.145 * 0.98)
  headPivot.add(head)
  headPivot.add(buildHumanFaceDetails({ skin, eyeWhite: mats.linenFine, dark: mats.hairDark, lip: mats.terracotta }))

  if (role === 'pharaoh') {
    // Nemes headdress + uraeus + ceremonial beard
    const nemesTop = cyl(0.16, 0.18, 0.18, 12, 0, 0.21, -0.02, mats.lapis)
    const nemesBand = noShadow(new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.018, 6, 16), mats.gold))
    nemesBand.rotation.x = Math.PI / 2
    nemesBand.position.set(0, 0.19, 0)
    const uraeus = noShadow(cyl(0.018, 0.026, 0.11, 6, 0, 0.24, 0.15, mats.gold))
    const beard = noShadow(cyl(0.025, 0.018, 0.16, 6, 0, -0.05, 0.11, mats.gold))
    for (const sx of [-0.14, 0.14]) {
      headPivot.add(box(0.09, 0.34, 0.16, sx, 0.02, -0.02, mats.lapis))
      headPivot.add(noShadow(box(0.095, 0.06, 0.17, sx, 0.08, -0.02, mats.gold)))
    }
    headPivot.add(nemesTop, nemesBand, uraeus, beard)
  } else if (role === 'vizier') {
    // Cleanly shaven official / short vizier cap + lapis-gold brow band
    const skull = new THREE.Mesh(res.geo.hemi(12, 8, Math.PI * 0.56), mats.hairDark)
    skull.scale.setScalar(0.15)
    skull.position.set(0, 0.13, -0.01)
    const vBand = noShadow(new THREE.Mesh(new THREE.TorusGeometry(0.153, 0.014, 6, 16), mats.gold))
    vBand.rotation.x = Math.PI / 2
    vBand.position.set(0, 0.17, 0)
    headPivot.add(skull, vBand)
  } else {
    const wig = new THREE.Mesh(res.geo.hemi(10, 8, Math.PI * 0.58), mats.hairDark)
    wig.scale.setScalar(0.155)
    wig.position.set(0, 0.13, -0.01)
    headPivot.add(wig)
    const fillet = noShadow(new THREE.Mesh(new THREE.TorusGeometry(0.152, 0.014, 6, 14), role === 'craftsman' ? mats.terracotta : mats.strawDry))
    fillet.rotation.x = Math.PI / 2
    fillet.position.set(0, 0.17, 0)
    headPivot.add(fillet)
  }
  torsoPivot.add(headPivot)

  // Left & Right arm pivots + class props
  const leftArmPivot = new THREE.Group()
  leftArmPivot.position.set(-0.25, 0.46, 0.02)
  leftArmPivot.add(
    cyl(0.052, 0.045, 0.32, 8, 0, -0.15, 0.02, skin),
    cyl(0.044, 0.038, 0.28, 8, 0.03, -0.35, 0.11, skin),
  )

  const rightArmPivot = new THREE.Group()
  rightArmPivot.position.set(0.25, 0.46, 0.02)
  const rUpper = cyl(0.052, 0.045, 0.3, 8, 0, -0.13, 0.02, skin)
  const rFore = cyl(0.044, 0.038, 0.28, 8, -0.04, -0.27, 0.16, skin)
  rFore.rotation.x = Math.PI * 0.35
  rightArmPivot.add(rUpper, rFore)

  if (role === 'pharaoh') {
    // Royal crook scepter
    rightArmPivot.add(
      cyl(0.02, 0.024, 0.72, 8, -0.04, -0.16, 0.28, mats.gold),
      new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.02, 6, 12, Math.PI * 1.3), mats.gold),
    )
    rightArmPivot.children[rightArmPivot.children.length - 1].position.set(-0.04, 0.24, 0.28)
  } else if (role === 'vizier') {
    // Tall Vizier staff of administrative office in left hand + sealed papyrus register in right hand
    leftArmPivot.add(
      cyl(0.022, 0.02, 1.38, 8, 0.04, -0.25, 0.2, mats.woodDark),
      cyl(0.035, 0.024, 0.16, 8, 0.04, 0.46, 0.2, mats.gold),
    )
    const scroll = cyl(0.038, 0.038, 0.38, 8, -0.04, -0.25, 0.28, mats.scroll)
    scroll.rotation.z = Math.PI / 2
    rightArmPivot.add(scroll)
  } else if (role === 'craftsman') {
    // Wooden brick mallet in right hand + stone mason trowel in left hand
    leftArmPivot.add(box(0.09, 0.18, 0.03, 0.04, -0.35, 0.2, mats.bronze))
    rightArmPivot.add(
      cyl(0.022, 0.022, 0.34, 6, -0.04, -0.24, 0.28, mats.woodDark),
      box(0.12, 0.19, 0.11, -0.04, -0.07, 0.28, mats.wood),
    )
  } else {
    // Industrial worker: weaving shuttle + flax yarn spool
    leftArmPivot.add(box(0.06, 0.05, 0.34, 0.03, -0.36, 0.22, mats.wood))
    const spool = noShadow(new THREE.Mesh(res.geo.sphere(8, 6), mats.linenRoyal))
    spool.scale.setScalar(0.075)
    spool.position.set(-0.04, -0.12, 0.28)
    rightArmPivot.add(
      noShadow(cyl(0.014, 0.018, 0.38, 6, -0.04, -0.22, 0.28, mats.wood)),
      spool,
    )
  }

  torsoPivot.add(leftArmPivot, rightArmPivot)
  root.add(torsoPivot)

  return { root, role, torsoPivot, headPivot, leftArmPivot, rightArmPivot, baseYaw: 0, attentiveBlend: 0 }
}

export function stepKingdomNpcRig(
  rig: KingdomNpcRig,
  elapsed: number,
  dt: number,
  playerPos: THREE.Vector3,
): void {
  const dx = playerPos.x - rig.root.position.x
  const dz = playerPos.z - rig.root.position.z
  const dist = Math.hypot(dx, dz)
  const alpha = 1 - Math.exp(-5 * Math.min(dt, 0.1))
  const targetAtt = dist < 5.2 ? 1 : 0
  rig.attentiveBlend += (targetAtt - rig.attentiveBlend) * alpha

  const phase = rig.role === 'pharaoh' ? 0 : rig.role === 'vizier' ? 1.5 : rig.role === 'craftsman' ? 3.1 : 4.4
  rig.torsoPivot.position.y = 1.02 + Math.sin(elapsed * 1.9 + phase) * 0.008

  // Gently turn head toward nearby explorer
  const desiredYaw = Math.atan2(dx, dz) - rig.baseYaw
  const clampedYaw = THREE.MathUtils.clamp(Math.atan2(Math.sin(desiredYaw), Math.cos(desiredYaw)), -0.78, 0.78)
  const idleScan = Math.sin(elapsed * 0.65 + phase) * 0.16
  rig.headPivot.rotation.y = THREE.MathUtils.lerp(idleScan, clampedYaw, rig.attentiveBlend)
  rig.headPivot.rotation.x = rig.role === 'vizier'
    ? THREE.MathUtils.lerp(0.18, 0.02, rig.attentiveBlend) + Math.sin(elapsed * 1.2 + phase) * 0.03
    : Math.sin(elapsed * 1.2 + phase) * 0.04

  // Class-distinct subtle animations: Vizier reads register, Craftsman tamps mallet, Worker pulls weaving shuttle
  if (rig.role === 'craftsman') {
    const tamp = Math.sin(elapsed * 3.4) * 0.18 * (1 - rig.attentiveBlend * 0.7)
    rig.rightArmPivot.rotation.x = -0.34 * rig.attentiveBlend + tamp
    rig.leftArmPivot.rotation.x = -0.1 * (1 - rig.attentiveBlend)
  } else if (rig.role === 'worker') {
    const shuttle = Math.sin(elapsed * 2.8) * 0.22 * (1 - rig.attentiveBlend * 0.7)
    rig.rightArmPivot.rotation.x = -0.28 * rig.attentiveBlend + shuttle
    rig.leftArmPivot.rotation.x = -shuttle * 0.75
  } else if (rig.role === 'vizier') {
    rig.rightArmPivot.rotation.x = -0.36 + Math.sin(elapsed * 1.4) * 0.03
    rig.leftArmPivot.rotation.x = 0.02
  } else {
    rig.rightArmPivot.rotation.x = -0.28 * rig.attentiveBlend + Math.sin(elapsed * 1.6 + phase) * 0.04
    rig.leftArmPivot.rotation.x = Math.sin(elapsed * 1.4 + phase) * 0.03
  }
}


/**
 * Small, static environmental details that make each social district readable.
 * All props reuse the Kingdom geometry/material caches and deliberately add no colliders.
 */
export function buildKingdomDistrictStory(res: KingdomVisualResources): THREE.Group {
  const { mats } = res
  const { box, cyl } = makePrims(res)
  const root = new THREE.Group()
  root.name = 'Kingdom District Storytelling'

  const addDistrict = (name: string, x: number, z: number): THREE.Group => {
    const group = new THREE.Group()
    group.name = name
    group.position.set(x, 0, z)
    root.add(group)
    return group
  }
  const addBox = (
    target: THREE.Group,
    w: number, h: number, d: number,
    x: number, y: number, z: number,
    material: THREE.Material,
  ): THREE.Mesh => {
    const mesh = noShadow(box(w, h, d, x, y, z, material))
    target.add(mesh)
    return mesh
  }
  const addCyl = (
    target: THREE.Group,
    rt: number, rb: number, h: number, seg: number,
    x: number, y: number, z: number,
    material: THREE.Material,
  ): THREE.Mesh => {
    const mesh = noShadow(cyl(rt, rb, h, seg, x, y, z, material))
    target.add(mesh)
    return mesh
  }

  // Workers' quarter: a simple reed-and-wood drying rack, woven mat, and household storage.
  const workerRack = addDistrict('Workers Quarter — linen drying rack', -34.1, 7.4)
  for (const x of [-0.78, 0.78]) {
    addCyl(workerRack, 0.045, 0.055, 1.55, 6, x, 0.78, 0, mats.woodDark)
  }
  addBox(workerRack, 1.72, 0.09, 0.1, 0, 1.48, 0, mats.wood)
  addBox(workerRack, 1.58, 0.74, 0.055, 0, 1.0, 0.075, mats.linenRaw)
  for (let i = 0; i < 5; i += 1) {
    addBox(workerRack, 1.52, 0.018, 0.018, 0, 0.72 + i * 0.12, 0.112, mats.strawDry)
  }
  const workerStorage = addDistrict('Workers Quarter — household storage', -24.2, 17.25)
  const workerBasketA = new THREE.Mesh(res.geo.basket(), mats.wicker)
  workerBasketA.scale.set(0.28, 0.3, 0.28)
  workerBasketA.position.set(-0.28, 0.04, 0)
  noShadow(workerBasketA)
  const workerBasketB = new THREE.Mesh(res.geo.basket(), mats.wicker)
  workerBasketB.scale.set(0.23, 0.25, 0.23)
  workerBasketB.position.set(0.27, 0.04, 0.08)
  noShadow(workerBasketB)
  workerStorage.add(workerBasketA, workerBasketB)
  addCyl(workerStorage, 0.2, 0.16, 0.42, 10, 0.54, 0.21, 0, mats.terracotta)

  // Artisans' quarter: a tidy tool rack outside the brick yard and stacked drying bricks.
  const toolRack = addDistrict('Artisans Quarter — tool display', -8.45, 2.1)
  for (const x of [-0.57, 0.57]) {
    addCyl(toolRack, 0.045, 0.055, 1.24, 6, x, 0.62, 0, mats.woodDark)
  }
  addBox(toolRack, 1.34, 0.09, 0.12, 0, 1.16, 0, mats.wood)
  addBox(toolRack, 1.25, 0.08, 0.62, 0, 0.18, 0, mats.woodDark)
  addBox(toolRack, 1.2, 0.07, 0.12, 0, 0.64, 0, mats.wood)
  for (let i = 0; i < 3; i += 1) {
    const handle = addCyl(toolRack, 0.025, 0.025, 0.48, 6, -0.34 + i * 0.34, 0.89, 0.04, mats.woodDark)
    handle.rotation.z = (i - 1) * 0.16
    addBox(toolRack, 0.12, 0.1, 0.075, -0.34 + i * 0.34, 0.64, 0.04, mats.bronze)
  }
  const brickStack = addDistrict('Artisans Quarter — drying brick stack', -17.55, 1.7)
  addBox(brickStack, 1.15, 0.12, 0.84, 0, 0.08, 0, mats.woodDark)
  for (let row = 0; row < 2; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      addBox(brickStack, 0.32, 0.16, 0.28, -0.36 + col * 0.36, 0.22 + row * 0.17, (row % 2) * 0.08, mats.mudbrickRaw)
    }
  }
  const textileRack = addDistrict('Artisans Quarter — dyed linen display', -30.0, -13.9)
  for (const x of [-0.72, 0.72]) {
    addCyl(textileRack, 0.04, 0.05, 1.42, 6, x, 0.71, 0, mats.woodDark)
  }
  addCyl(textileRack, 0.045, 0.045, 1.55, 8, 0, 1.34, 0, mats.wood)
    .rotation.z = Math.PI / 2
  for (let i = 0; i < 3; i += 1) {
    const cloth = addBox(textileRack, 0.42, 0.78, 0.045, -0.42 + i * 0.42, 0.84, 0.06, i === 1 ? mats.linenRoyal : mats.linenFine)
    cloth.rotation.z = (i - 1) * 0.035
  }
  addBox(textileRack, 1.48, 0.08, 0.1, 0, 0.12, 0, mats.woodDark)

  // Wealthy residential quarter: restrained limestone planters with clipped greenery.
  const planterSpots: ReadonlyArray<readonly [number, number]> = [
    [4.0, 18.2], [11.2, 18.2], [18.3, 18.2], [27.1, 18.2],
  ]
  planterSpots.forEach(([x, z], index) => {
    const planter = addDistrict(`Wealthy Quarter — courtyard planter ${index + 1}`, x, z)
    addBox(planter, 1.05, 0.28, 0.72, 0, 0.14, 0, mats.limestone)
    addBox(planter, 0.91, 0.055, 0.58, 0, 0.307, 0, mats.clayWet)
    for (let i = 0; i < 3; i += 1) {
      const stem = addCyl(planter, 0.035, 0.045, 0.48, 6, -0.26 + i * 0.26, 0.56, (i % 2) * 0.12 - 0.06, mats.palmFrond)
      stem.rotation.z = (i - 1) * 0.12
      const leaf = addBox(planter, 0.34, 0.045, 0.075, -0.26 + i * 0.26, 0.62, (i % 2) * 0.12 - 0.06, mats.palmFrond)
      leaf.rotation.z = i % 2 === 0 ? -0.28 : 0.28
    }
  })

  // Administrative quarter: small stone record stelae beside (not on) the office and granary approaches.
  const ledgerStelae: ReadonlyArray<readonly [number, number, string]> = [
    [-12.45, -17.9, 'Governor records'],
    [12.35, -14.8, 'Granary records'],
  ]
  ledgerStelae.forEach(([x, z, name]) => {
    const stele = addDistrict(`Administrative Quarter — ${name}`, x, z)
    addBox(stele, 0.86, 0.16, 0.62, 0, 0.08, 0, mats.limestone)
    addBox(stele, 0.56, 1.12, 0.16, 0, 0.72, 0, mats.limestoneTrim)
    addBox(stele, 0.68, 0.09, 0.24, 0, 1.34, 0, mats.gold)
    for (let i = 0; i < 4; i += 1) {
      addBox(stele, 0.28 + (i % 2) * 0.08, 0.035, 0.025, 0, 0.48 + i * 0.16, 0.095, i === 0 ? mats.crimsonBanner : mats.lapis)
    }
    addCyl(stele, 0.07, 0.07, 0.035, 8, 0, 0.28, 0.105, mats.gold)
  })

  // Royal quarter: a matching pair of ceremonial standards on the outer palace forecourt.
  for (const [index, x] of [19.35, 29.65].entries()) {
    const standard = addDistrict(`Royal Quarter — ceremonial standard ${index + 1}`, x, -9.15)
    addCyl(standard, 0.25, 0.3, 0.18, 10, 0, 0.09, 0, mats.limestone)
    addCyl(standard, 0.06, 0.07, 3.35, 8, 0, 1.78, 0, mats.bronze)
    const banner = addBox(standard, 0.72, 0.94, 0.055, 0.39, 2.65, 0, mats.crimsonBanner)
    banner.rotation.z = -0.035
    addBox(standard, 0.74, 0.075, 0.075, 0.39, 3.13, 0, mats.gold)
    addBox(standard, 0.74, 0.055, 0.075, 0.39, 2.17, 0, mats.gold)
    addBox(standard, 0.18, 0.28, 0.07, 0.39, 2.66, 0.07, mats.lapis)
  }

  return root
}

export function buildDesertHorizon(res: KingdomVisualResources, scene: THREE.Scene): THREE.Group[] {
  const { mats } = res
  const windCrowns: THREE.Group[] = []
  // Expansive desert sand floor extending far beyond KINGDOM_BOUNDS so zero slab edges show
  const outerSand = new THREE.Mesh(new THREE.PlaneGeometry(340, 340), mats.sandDesert)
  outerSand.rotation.x = -Math.PI / 2
  outerSand.position.y = -0.05
  outerSand.receiveShadow = true
  res.geometries.push(outerSand.geometry)
  scene.add(outerSand)

  // Four shared, gently asymmetric low-poly dune profiles replace the identical smooth half-spheres.
  const createDuneGeometry = (seed: number): THREE.BufferGeometry => {
    const segments = 32
    const rings = 8
    const positions: number[] = [0, 0.96 + Math.sin(seed * 2.1) * 0.035, 0]
    const indices: number[] = []
    for (let ring = 1; ring <= rings; ring += 1) {
      const radius = ring / rings
      for (let segment = 0; segment < segments; segment += 1) {
        const angle = (segment / segments) * Math.PI * 2
        const warp = 1
          + Math.sin(angle * 2 + seed) * 0.09
          + Math.cos(angle * 3 - seed * 0.7) * 0.035
        const crest = 0.9
          + Math.sin(angle + seed * 1.3) * 0.075
          + Math.cos(angle * 2 - seed) * 0.035
        const x = Math.cos(angle) * radius * warp
        const z = Math.sin(angle) * radius * warp
        const y = Math.pow(Math.max(0, 1 - radius * radius), 0.82) * crest
        positions.push(x, y, z)
      }
    }
    for (let segment = 0; segment < segments; segment += 1) {
      const next = (segment + 1) % segments
      indices.push(0, 1 + next, 1 + segment)
    }
    for (let ring = 0; ring < rings - 1; ring += 1) {
      const innerStart = 1 + ring * segments
      const outerStart = innerStart + segments
      for (let segment = 0; segment < segments; segment += 1) {
        const next = (segment + 1) % segments
        const a = innerStart + segment
        const b = innerStart + next
        const c = outerStart + segment
        const d = outerStart + next
        indices.push(a, b, c, b, d, c)
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    return geometry
  }

  const duneGeometries = [0.2, 1.1, 2.2, 3.4].map(seed => {
    const geometry = createDuneGeometry(seed)
    res.geometries.push(geometry)
    return geometry
  })
  const duneCoords: ReadonlyArray<readonly [number, number, number, number, number, number, number]> = [
    [-64, -56, 30, 3.6, 20, 0, 0.18],
    [0, -64, 42, 4.1, 22, 1, -0.08],
    [64, -54, 32, 3.8, 20, 2, -0.28],
    [68, 4, 24, 3.4, 34, 3, 0.36],
    [62, 56, 34, 4.0, 22, 1, 0.12],
    [0, 62, 42, 3.6, 20, 2, 0.02],
    [-62, 54, 32, 3.5, 22, 3, -0.34],
    [-68, -4, 24, 3.2, 34, 0, 0.26],
    [-91, -76, 46, 2.5, 27, 2, 0.1],
    [92, -82, 42, 2.3, 30, 3, -0.18],
    [-96, 78, 43, 2.4, 28, 1, 0.24],
    [94, 86, 48, 2.6, 30, 0, -0.12],
  ]
  for (const [dx, dz, sx, sy, sz, variant, rotation] of duneCoords) {
    const dune = new THREE.Mesh(duneGeometries[variant], mats.sandDune)
    dune.position.set(dx, -0.25, dz)
    dune.scale.set(sx, sy, sz)
    dune.rotation.y = rotation
    dune.receiveShadow = true
    scene.add(dune)
  }

  // Natural date palms frame the playable perimeter; each crown is returned for the world wind step.
  for (const px of [KINGDOM_BOUNDS.minX + 1.5, KINGDOM_BOUNDS.maxX - 1.5]) {
    for (let pz = -26; pz <= 26; pz += 13) {
      const palm = buildDatePalm(res, 5.8 + (Math.abs(pz) % 3) * 0.6, px + pz)
      palm.position.set(px + (px < 0 ? -4.5 : 4.5), 0, pz)
      palm.traverse(c => {
        if ((c as THREE.Mesh).isMesh) c.castShadow = !c.userData.noCastShadow
      })
      scene.add(palm)
      const crown = palm.getObjectByName('KingdomPalmCrown')
      if (crown) windCrowns.push(crown as THREE.Group)
    }
  }
  return windCrowns
}
