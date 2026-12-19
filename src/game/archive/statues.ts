import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { createBoxMesh, createRoundedBoxMesh } from './geometry'
import type { ArchiveMaterials } from './materials'
import { NARMER_PALETTE_DISPLAY, STATUE_PLACEMENTS, type StatuePlacement } from './types'

const GLB_MAGIC = 0x46546c67 // 'glTF' little-endian
const GLB_VERSION = 2

export type NormalizeModelOptions = {
  name?: string
  targetHeight: number
  localYawOffset?: number
  maxFootprintX?: number
  maxFootprintZ?: number
  castShadow?: boolean
  usePreciseVertexBounds?: boolean
}

export type LoadedGalleryReport = {
  loadedIds: string[]
  missingOrFailedPaths: string[]
}

export type GalleryLoadProgress = {
  completed: number
  total: number
  currentModel?: string
  loadedIds: string[]
  missingOrFailedPaths: string[]
}

export type LoadGalleryModelsOptions = {
  includeNarmerPalette?: boolean
  onProgress?: (progress: GalleryLoadProgress) => void
}

const glbBufferCache = new Map<string, Promise<ArrayBuffer | null>>()
const sharedLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)

export function clearGalleryModelCache(): void {
  glbBufferCache.clear()
}

function computePreciseWorldBounds(root: THREE.Object3D): THREE.Box3 {
  root.updateMatrixWorld(true)
  const bounds = new THREE.Box3()
  const vertex = new THREE.Vector3()
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh) return
    const pos = mesh.geometry?.attributes?.position
    if (!pos) return
    for (let i = 0; i < pos.count; i += 1) {
      vertex.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
      bounds.expandByPoint(vertex)
    }
  })
  return bounds
}

/**
 * Uniformly scales, centers horizontally (X/Z = 0), and grounds a loaded GLB template so min.y = 0.
 * Never stretches non-uniformly; optionally clamps uniform scale to fit a pedestal deck footprint.
 */
export function normalizeModelTemplate(
  model: THREE.Object3D,
  options: NormalizeModelOptions,
): THREE.Group {
  const pivot = new THREE.Group()
  pivot.name = `${options.name ?? 'Gallery model'} normalized pivot`
  pivot.add(model)
  pivot.rotation.y = options.localYawOffset ?? Math.PI
  pivot.updateMatrixWorld(true)

  const measureBounds = (target: THREE.Object3D): THREE.Box3 => {
    if (!options.usePreciseVertexBounds) return new THREE.Box3().setFromObject(target)
    const precise = computePreciseWorldBounds(target)
    return precise.isEmpty() ? new THREE.Box3().setFromObject(target) : precise
  }

  const rawBounds = measureBounds(pivot)
  const rawSize = rawBounds.getSize(new THREE.Vector3())
  let scale = options.targetHeight / Math.max(rawSize.y, 0.001)
  if (options.maxFootprintX && rawSize.x > 0.001) {
    scale = Math.min(scale, options.maxFootprintX / rawSize.x)
  }
  if (options.maxFootprintZ && rawSize.z > 0.001) {
    scale = Math.min(scale, options.maxFootprintZ / rawSize.z)
  }

  pivot.scale.setScalar(scale)
  pivot.updateMatrixWorld(true)

  const scaledBounds = measureBounds(pivot)
  const center = scaledBounds.getCenter(new THREE.Vector3())
  pivot.position.set(-center.x, -scaledBounds.min.y, -center.z)
  pivot.updateMatrixWorld(true)

  const castShadow = options.castShadow ?? true
  pivot.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh) return
    if (mesh.geometry && !mesh.geometry.attributes.normal) {
      mesh.geometry.computeVertexNormals()
    }
    mesh.castShadow = castShadow
    mesh.receiveShadow = true
    mesh.frustumCulled = true
  })

  const template = new THREE.Group()
  template.name = options.name ?? 'Normalized model template'
  template.add(pivot)
  template.updateMatrixWorld(true)
  return template
}

/**
 * Builds a grounded sandstone-and-basalt museum plinth from floor level (y = -0.05) up to `plinthHeight - 0.05`.
 */
export function buildMuseumPlinth(
  mats: ArchiveMaterials,
  width: number,
  depth: number,
  height: number,
  name: string,
  withBronzeCradle = false,
): { group: THREE.Group; topY: number } {
  const group = new THREE.Group()
  group.name = name
  const floorY = -0.05
  const baseH = Math.min(0.18, height * 0.28)
  const capH = Math.min(0.14, height * 0.22)
  const bodyH = Math.max(0.16, height - baseH - capH)

  const base = createRoundedBoxMesh(width, baseH, depth, 0.05, mats.sandstoneDark)
  base.position.y = floorY + baseH * 0.5
  group.add(base)

  const body = createBoxMesh(
    width * 0.84,
    bodyH,
    depth * 0.84,
    0,
    floorY + baseH + bodyH * 0.5,
    0,
    mats.sandstone,
    true,
    true,
  )
  group.add(body)

  const cap = createRoundedBoxMesh(width * 0.9, capH, depth * 0.9, 0.04, mats.basalt)
  cap.position.y = floorY + baseH + bodyH + capH * 0.5
  group.add(cap)

  const trim = createBoxMesh(
    width * 0.91,
    0.025,
    depth * 0.91,
    0,
    floorY + baseH + bodyH + 0.015,
    0,
    mats.vesselBronzeTrim,
    false,
    true,
  )
  group.add(trim)

  let topY = floorY + baseH + bodyH + capH

  if (withBronzeCradle) {
    const cradlePlate = createBoxMesh(width * 0.62, 0.04, depth * 0.34, 0, topY + 0.02, 0, mats.vesselBronze, true, true)
    group.add(cradlePlate)
    for (const side of [-1, 1]) {
      const clamp = createBoxMesh(0.055, 0.14, 0.14, side * width * 0.22, topY + 0.09, 0, mats.vesselBronzeTrim, true, true)
      group.add(clamp)
    }
    topY += 0.04
  }

  return { group, topY }
}

export function getStatuePlinthTopY(placement: StatuePlacement): number {
  const floorY = -0.05
  const baseH = Math.min(0.18, placement.plinthHeight * 0.28)
  const capH = Math.min(0.14, placement.plinthHeight * 0.22)
  const bodyH = Math.max(0.16, placement.plinthHeight - baseH - capH)
  return floorY + baseH + bodyH + capH
}

export function getNarmerPlinthTopY(): number {
  return -0.05 + NARMER_PALETTE_DISPLAY.plinthHeight
}

export function buildStatueDisplayPlinth(placement: StatuePlacement, mats: ArchiveMaterials): { group: THREE.Group; topY: number } {
  const built = buildMuseumPlinth(
    mats,
    placement.plinthWidth,
    placement.plinthDepth,
    placement.plinthHeight,
    `Statue plinth (${placement.id})`,
    false,
  )
  built.group.position.set(placement.x, 0, placement.z)
  built.group.rotation.y = placement.yaw
  return built
}

/**
 * Builds the West-side museum pedestal and bronze mounting cradle for the actual Narmer Palette GLB
 * at NARMER_PALETTE_DISPLAY (-10.8, 0, -0.45), grounded cleanly at y = -0.05 with top deck at topY.
 */
export function buildNarmerPalettePlinth(mats: ArchiveMaterials): { group: THREE.Group; topY: number } {
  const group = new THREE.Group()
  group.name = 'Narmer Palette museum plinth'

  const floorY = -0.05
  const width = NARMER_PALETTE_DISPLAY.plinthWidth
  const depth = NARMER_PALETTE_DISPLAY.plinthDepth
  const topY = getNarmerPlinthTopY()

  const baseH = 0.16
  const bodyH = 0.56
  const capH = Math.max(0.08, NARMER_PALETTE_DISPLAY.plinthHeight - baseH - bodyH)
  const capMainH = capH * 0.55
  const deckH = capH - capMainH

  const base = createRoundedBoxMesh(width, baseH, depth, 0.04, mats.sandstoneDark)
  base.position.y = floorY + baseH * 0.5
  group.add(base)

  const body = createBoxMesh(
    width * 0.76,
    bodyH,
    depth * 0.74,
    0,
    floorY + baseH + bodyH * 0.5,
    0,
    mats.sandstone,
    true,
    true,
  )
  group.add(body)

  const trimBand = createBoxMesh(
    width * 0.80,
    0.024,
    depth * 0.78,
    0,
    floorY + baseH + bodyH + 0.012,
    0,
    mats.vesselBronzeTrim,
    false,
    true,
  )
  group.add(trimBand)

  const cap = createRoundedBoxMesh(width * 0.90, capMainH, depth * 0.88, 0.03, mats.sandstoneLight)
  cap.position.y = floorY + baseH + bodyH + capMainH * 0.5
  group.add(cap)

  const basaltDeck = createRoundedBoxMesh(width * 0.82, deckH, depth * 0.78, 0.02, mats.basalt)
  basaltDeck.position.y = topY - deckH * 0.5
  group.add(basaltDeck)

  // Bronze museum mounting cradle & pin sockets seated flush on topY = 0.80
  const cradleBase = createRoundedBoxMesh(0.42, 0.024, 0.22, 0.008, mats.vesselBronze)
  cradleBase.position.set(0.015, topY + 0.012, 0.012)
  group.add(cradleBase)

  const centralSaddle = createRoundedBoxMesh(0.132, 0.105, 0.072, 0.012, mats.vesselBronze)
  centralSaddle.position.set(0.018, topY + 0.0525, 0.012)
  const saddleTrim = createBoxMesh(0.128, 0.014, 0.076, 0.018, topY + 0.106, 0.012, mats.vesselBronzeTrim, true, true)
  group.add(centralSaddle, saddleTrim)

  const pinSockets: Array<{ x: number; z: number }> = [
    { x: -0.079, z: 0.003 },
    { x: 0.118, z: 0.024 },
  ]
  for (const sock of pinSockets) {
    const collar = createRoundedBoxMesh(0.064, 0.075, 0.048, 0.008, mats.vesselBronzeTrim)
    collar.position.set(sock.x, topY + 0.0375, sock.z)
    const mortise = createBoxMesh(0.046, 0.068, 0.032, sock.x, topY + 0.036, sock.z, mats.vesselCavity, false, true)
    group.add(collar, mortise)
  }

  // Subtle rear support stanchions (+Z local) stabilizing the palette without obstructing either relief face
  const spineBar = createBoxMesh(0.22, 0.022, 0.024, 0.017, topY + 0.14, 0.056, mats.vesselBronze, true, true)
  group.add(spineBar)
  for (const rx of [-0.078, 0.112]) {
    const post = createBoxMesh(0.022, 0.19, 0.024, rx, topY + 0.095, 0.056, mats.vesselBronze, true, true)
    const clampArm = createBoxMesh(0.022, 0.022, 0.042, rx, topY + 0.175, 0.037, mats.vesselBronzeTrim, true, true)
    group.add(post, clampArm)
  }

  group.position.set(NARMER_PALETTE_DISPLAY.x, 0, NARMER_PALETTE_DISPLAY.z)
  group.rotation.y = NARMER_PALETTE_DISPLAY.yaw
  return { group, topY }
}

export function isValidGlbBuffer(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 20) return false
  const view = new DataView(buffer)
  return view.getUint32(0, true) === GLB_MAGIC && view.getUint32(4, true) === GLB_VERSION
}

function optimizeLoadedModelForChromebook(root: THREE.Object3D, maxTextureSize: 1024 | 2048): void {
  const handledTextures = new Set<THREE.Texture>()
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh) return
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const mat of mats) {
      if (!mat) continue
      const std = mat as THREE.MeshStandardMaterial
      for (const tex of [std.map, std.normalMap, std.roughnessMap, std.metalnessMap, std.aoMap, std.emissiveMap]) {
        if (!tex || handledTextures.has(tex)) continue
        handledTextures.add(tex)
        tex.anisotropy = Math.min(tex.anisotropy || 1, 4)
        downscaleOversizedTexture(tex, maxTextureSize)
      }
    }
  })
}

function downscaleOversizedTexture(texture: THREE.Texture, maxDim: 1024 | 2048): void {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return
  const img = texture.image as { width?: number; height?: number; close?: () => void } | undefined
  if (!img || typeof img.width !== 'number' || typeof img.height !== 'number') return
  const longest = Math.max(img.width, img.height)
  if (longest <= maxDim) return

  const scale = maxDim / longest
  const targetW = Math.max(1, Math.round(img.width * scale))
  const targetH = Math.max(1, Math.round(img.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = targetW
  canvas.height = targetH
  const ctx = canvas.getContext?.('2d')
  if (!ctx) return

  try {
    ctx.drawImage(img as CanvasImageSource, 0, 0, targetW, targetH)
    if (typeof img.close === 'function') img.close()
    texture.image = canvas
    texture.needsUpdate = true
  } catch {
    // Keep original image if Canvas2D cannot draw the source bitmap in this environment.
  }
}

async function fetchValidatedGlbBuffer(url: string): Promise<ArrayBuffer | null> {
  let pending = glbBufferCache.get(url)
  if (!pending) {
    pending = (async (): Promise<ArrayBuffer | null> => {
      try {
        const controller = new AbortController()
        const timeoutId = setTimeout(() => controller.abort(), 90_000)
        try {
          const response = await fetch(url, { signal: controller.signal })
          if (!response.ok) {
            console.warn(`[Archive gallery] Model request failed (${response.status}): ${url}`)
            return null
          }
          const contentType = (response.headers.get('content-type') ?? '').toLowerCase()
          if (contentType.includes('text/html')) {
            console.warn(`[Archive gallery] Expected a GLB but received HTML: ${url}`)
            return null
          }
          const buffer = await response.arrayBuffer()
          if (!isValidGlbBuffer(buffer)) {
            console.warn(`[Archive gallery] Invalid GLB header (${buffer.byteLength} bytes): ${url}`)
            return null
          }
          console.info(`[Archive gallery] Downloaded GLB (${(buffer.byteLength / 1024 / 1024).toFixed(1)} MB): ${url}`)
          return buffer
        } finally {
          clearTimeout(timeoutId)
        }
      } catch (error) {
        console.warn(`[Archive gallery] Could not download model: ${url}`, error)
        return null
      }
    })().then((buf) => {
      if (buf === null) glbBufferCache.delete(url)
      return buf
    })
    glbBufferCache.set(url, pending)
  }
  const cached = await pending
  // Copy slice so GLTFLoader.parse never detaches or mutates the shared cached ArrayBuffer.
  return cached ? cached.slice(0) : null
}

export async function parseGlbFromUrl(url: string, maxTextureSize: 1024 | 2048): Promise<THREE.Group | null> {
  const buffer = await fetchValidatedGlbBuffer(url)
  if (!buffer) return null
  const resourceBase = new URL('.', url).href
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    sharedLoader.parse(buffer, resourceBase, resolve, reject)
  })
  optimizeLoadedModelForChromebook(gltf.scene, maxTextureSize)
  return gltf.scene
}

/**
 * Clones Horemheb's original GLTF material into a dedicated instance without any shader tinting
 * or artificial recoloring, preserving its embedded `baseColorTexture` (`map`), `#ffffff` color
 * multiplier, PBR stone properties (`roughness`, `metalness`, `specularIntensity`, `ior`), and
 * the geometry's `uv` and `COLOR_0` buffers. Setting `vertexColors = false` prevents Three.js from
 * double-multiplying `map * COLOR_0` (which carry duplicate copies of the photogrammetry albedo in
 * the Blender-exported GLB and otherwise square the stone into crushed black with red shift).
 */
export function cloneHoremhebOriginalMaterial(root: THREE.Object3D): void {
  const clonedMaterials = new Map<THREE.Material, THREE.Material>()

  const cloneForHoremheb = (mat: THREE.Material): THREE.Material => {
    const existing = clonedMaterials.get(mat)
    if (existing) return existing

    const cloned = mat.clone()
    cloned.name = mat.name ? `${mat.name}-horemheb-original` : 'horemheb-original'
    cloned.vertexColors = false
    cloned.needsUpdate = true
    clonedMaterials.set(mat, cloned)
    return cloned
  }

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh || !mesh.material) return
    mesh.material = Array.isArray(mesh.material)
      ? mesh.material.map(cloneForHoremheb)
      : cloneForHoremheb(mesh.material)
  })
}

type FractureVertex = {
  x: number
  y: number
  z: number
  nx: number
  ny: number
  nz: number
  u: number
  v: number
}

const FRACTURE_THETA = 0.72
const FRACTURE_COS = Math.cos(FRACTURE_THETA)
const FRACTURE_SIN = Math.sin(FRACTURE_THETA)
// Piecewise-linear jagged fracture boundary in normalized rotated palette coordinates (t, s):
// keeps the left crest, central serekh, King smiting figure, saucer, and lower pins intact,
// while removing an irregular upper-right stone section with crisp stepped rock teeth.
const NARMER_FRACTURE_KNOTS: ReadonlyArray<readonly [number, number]> = [
  [0.18, 1.5],
  [0.23, 0.54],
  [0.29, 0.495],
  [0.35, 0.525],
  [0.42, 0.465],
  [0.48, 0.505],
  [0.55, 0.485],
  [0.62, 0.555],
  [0.68, 0.615],
  [0.73, 0.675],
  [0.75, 1.5],
] as const

function interpolateFractureVertex(a: FractureVertex, b: FractureVertex, alpha: number): FractureVertex {
  const lx = a.nx + alpha * (b.nx - a.nx)
  const ly = a.ny + alpha * (b.ny - a.ny)
  const lz = a.nz + alpha * (b.nz - a.nz)
  const len = Math.hypot(lx, ly, lz) || 1
  return {
    x: a.x + alpha * (b.x - a.x),
    y: a.y + alpha * (b.y - a.y),
    z: a.z + alpha * (b.z - a.z),
    nx: lx / len,
    ny: ly / len,
    nz: lz / len,
    u: a.u + alpha * (b.u - a.u),
    v: a.v + alpha * (b.v - a.v),
  }
}

function splitFractureTri(
  tri: readonly [FractureVertex, FractureVertex, FractureVertex],
  evalDist: (v: FractureVertex) => number,
): {
  neg: Array<[FractureVertex, FractureVertex, FractureVertex]>
  pos: Array<[FractureVertex, FractureVertex, FractureVertex]>
  cutSegs: Array<[FractureVertex, FractureVertex]>
} {
  const d = [evalDist(tri[0]), evalDist(tri[1]), evalDist(tri[2])]
  const eps = 1e-8
  const negPoly: FractureVertex[] = []
  const posPoly: FractureVertex[] = []
  const cutPts: FractureVertex[] = []

  for (let i = 0; i < 3; i += 1) {
    const a = tri[i]
    const b = tri[(i + 1) % 3]
    const da = d[i]
    const db = d[(i + 1) % 3]
    if (da <= eps) negPoly.push(a)
    if (da >= -eps) posPoly.push(a)
    if ((da < -eps && db > eps) || (da > eps && db < -eps)) {
      const mid = interpolateFractureVertex(a, b, da / (da - db))
      negPoly.push(mid)
      posPoly.push(mid)
      cutPts.push(mid)
    } else if (Math.abs(da) <= eps) {
      cutPts.push(a)
    }
  }

  const neg: Array<[FractureVertex, FractureVertex, FractureVertex]> = []
  const pos: Array<[FractureVertex, FractureVertex, FractureVertex]> = []
  for (let i = 1; i + 1 < negPoly.length; i += 1) neg.push([negPoly[0], negPoly[i], negPoly[i + 1]])
  for (let i = 1; i + 1 < posPoly.length; i += 1) pos.push([posPoly[0], posPoly[i], posPoly[i + 1]])

  const cutSegs: Array<[FractureVertex, FractureVertex]> = []
  if (cutPts.length >= 2) {
    const p0 = cutPts[0]
    const p1 = cutPts[cutPts.length - 1]
    if (Math.hypot(p0.x - p1.x, p0.y - p1.y, p0.z - p1.z) > 1e-6) {
      cutSegs.push([p0, p1])
    }
  }
  return { neg, pos, cutSegs }
}

function clip2DLoopHalf(pts: ReadonlyArray<[number, number]>, nx: number, rhs: number): Array<[number, number]> {
  const out: Array<[number, number]> = []
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i]
    const q = pts[(i + 1) % pts.length]
    const dp = nx * p[0] - rhs
    const dq = nx * q[0] - rhs
    if (dp <= 0) {
      out.push(p)
      if (dq > 0) {
        const alpha = dp / (dp - dq)
        out.push([p[0] + alpha * (q[0] - p[0]), p[1] + alpha * (q[1] - p[1])])
      }
    } else if (dq <= 0) {
      const alpha = dp / (dp - dq)
      out.push([p[0] + alpha * (q[0] - p[0]), p[1] + alpha * (q[1] - p[1])])
    }
  }
  return out
}

function makeNarmerFractureMaterial(): THREE.MeshStandardMaterial {
  let colorMap: THREE.CanvasTexture | undefined
  let bumpMap: THREE.CanvasTexture | undefined
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const size = 64
    const colorCanvas = document.createElement('canvas')
    colorCanvas.width = size
    colorCanvas.height = size
    const colorCtx = colorCanvas.getContext?.('2d')

    const bumpCanvas = document.createElement('canvas')
    bumpCanvas.width = size
    bumpCanvas.height = size
    const bumpCtx = bumpCanvas.getContext?.('2d')

    if (colorCtx && bumpCtx) {
      const cImg = colorCtx.createImageData(size, size)
      const bImg = bumpCtx.createImageData(size, size)
      for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
          const idx = (y * size + x) * 4
          const grain = Math.abs((Math.sin(x * 23.17 + y * 67.41) * 43758.5453) % 1)
          const strata = Math.sin((y / size) * Math.PI * 6 + Math.sin((x / size) * Math.PI * 3) * 0.8) * 0.5 + 0.5
          const luma = 104 + strata * 16 + (grain - 0.5) * 20
          cImg.data[idx] = THREE.MathUtils.clamp(Math.round(luma), 74, 148)
          cImg.data[idx + 1] = THREE.MathUtils.clamp(Math.round(luma * 0.96), 71, 142)
          cImg.data[idx + 2] = THREE.MathUtils.clamp(Math.round(luma * 0.86), 64, 128)
          cImg.data[idx + 3] = 255
          const bVal = THREE.MathUtils.clamp(Math.round(255 * (0.45 + strata * 0.2 + (grain - 0.5) * 0.3)), 20, 240)
          bImg.data[idx] = bVal
          bImg.data[idx + 1] = bVal
          bImg.data[idx + 2] = bVal
          bImg.data[idx + 3] = 255
        }
      }
      colorCtx.putImageData(cImg, 0, 0)
      bumpCtx.putImageData(bImg, 0, 0)

      colorMap = new THREE.CanvasTexture(colorCanvas)
      colorMap.colorSpace = THREE.SRGBColorSpace
      colorMap.wrapS = colorMap.wrapT = THREE.RepeatWrapping

      bumpMap = new THREE.CanvasTexture(bumpCanvas)
      bumpMap.colorSpace = THREE.NoColorSpace
      bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping
    }
  }

  return new THREE.MeshStandardMaterial({
    color: colorMap ? '#ffffff' : '#6c685c',
    ...(colorMap ? { map: colorMap } : {}),
    ...(bumpMap ? { bumpMap, bumpScale: 0.018 } : {}),
    roughness: 0.92,
    metalness: 0.02,
    flatShading: true,
  })
}

/**
 * Non-destructively clips a normalized Narmer Palette template along a jagged irregular break
 * across its upper-right stone section and seals the exposed cross-section with a solid
 * matte broken-stone fracture wall matching the palette's greywacke/siltstone thickness.
 */
export function applyNarmerMissingSectionFracture(root: THREE.Object3D, targetHeight: number): void {
  root.updateMatrixWorld(true)
  const rootInv = root.matrixWorld.clone().invert()
  const H = Math.max(targetHeight, 0.001)

  const segL: number[] = [0]
  for (let i = 1; i < NARMER_FRACTURE_KNOTS.length; i += 1) {
    segL.push(
      segL[i - 1] +
        Math.hypot(
          NARMER_FRACTURE_KNOTS[i][0] - NARMER_FRACTURE_KNOTS[i - 1][0],
          NARMER_FRACTURE_KNOTS[i][1] - NARMER_FRACTURE_KNOTS[i - 1][1],
        ),
    )
  }

  const tOf = (vx: number, vy: number) => (-vx * FRACTURE_SIN + vy * FRACTURE_COS) / H
  const sOf = (vx: number, vy: number) => (vx * FRACTURE_COS + vy * FRACTURE_SIN) / H

  const wallPositions: number[] = []
  const wallUvs: number[] = []
  let wallCastShadow = true

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh || !mesh.geometry || mesh.name === 'Narmer Palette fracture wall') return
    wallCastShadow = mesh.castShadow

    const geo = mesh.geometry
    const posAttr = geo.attributes.position
    if (!posAttr) return
    if (!geo.attributes.normal) geo.computeVertexNormals()
    const nrmAttr = geo.attributes.normal
    const uvAttr = geo.attributes.uv
    const idx = geo.index

    const toRoot = new THREE.Matrix4().multiplyMatrices(rootInv, mesh.matrixWorld)
    const toMesh = toRoot.clone().invert()
    const normalToRoot = new THREE.Matrix3().getNormalMatrix(toRoot)
    const normalToMesh = new THREE.Matrix3().getNormalMatrix(toMesh)

    const pTmp = new THREE.Vector3()
    const nTmp = new THREE.Vector3()
    const readVtx = (vi: number): FractureVertex => {
      pTmp.fromBufferAttribute(posAttr, vi).applyMatrix4(toRoot)
      nTmp.fromBufferAttribute(nrmAttr, vi).applyMatrix3(normalToRoot).normalize()
      return {
        x: pTmp.x,
        y: pTmp.y,
        z: pTmp.z,
        nx: nTmp.x,
        ny: nTmp.y,
        nz: nTmp.z,
        u: uvAttr ? uvAttr.getX(vi) : 0,
        v: uvAttr ? uvAttr.getY(vi) : 0,
      }
    }

    const triCount = (idx ? idx.count : posAttr.count) / 3
    let rem: Array<[FractureVertex, FractureVertex, FractureVertex]> = []
    for (let i = 0; i < triCount; i += 1) {
      const a = idx ? idx.getX(i * 3) : i * 3
      const b = idx ? idx.getX(i * 3 + 1) : i * 3 + 1
      const c = idx ? idx.getX(i * 3 + 2) : i * 3 + 2
      rem.push([readVtx(a), readVtx(b), readVtx(c)])
    }

    const buckets: Array<Array<[FractureVertex, FractureVertex, FractureVertex]>> = Array.from(
      { length: NARMER_FRACTURE_KNOTS.length + 1 },
      () => [],
    )
    for (let k = 0; k < NARMER_FRACTURE_KNOTS.length; k += 1) {
      const tk = NARMER_FRACTURE_KNOTS[k][0]
      const nextRem: Array<[FractureVertex, FractureVertex, FractureVertex]> = []
      for (const tri of rem) {
        const sp = splitFractureTri(tri, (v) => tOf(v.x, v.y) - tk)
        buckets[k].push(...sp.neg)
        nextRem.push(...sp.pos)
      }
      rem = nextRem
    }
    buckets[NARMER_FRACTURE_KNOTS.length].push(...rem)

    const keptTris: Array<[FractureVertex, FractureVertex, FractureVertex]> = [
      ...buckets[0],
      ...buckets[NARMER_FRACTURE_KNOTS.length],
    ]

    const rawSegs: Array<{ aL: number; az: number; bL: number; bz: number; ka: string; kb: string }> = []
    const segSet = new Set<string>()
    const keyOf = (L: number, z: number) => `${Math.round(L * 1e5)},${Math.round(z * 1e5)}`

    for (let k = 1; k < NARMER_FRACTURE_KNOTS.length; k += 1) {
      const [t0, s0] = NARMER_FRACTURE_KNOTS[k - 1]
      const [t1, s1] = NARMER_FRACTURE_KNOTS[k]
      const dt = t1 - t0
      const ds = s1 - s0
      const len = Math.hypot(dt, ds)
      const slope = ds / dt
      const L0 = segL[k - 1]

      for (const tri of buckets[k]) {
        const sp = splitFractureTri(tri, (v) => sOf(v.x, v.y) - (s0 + (tOf(v.x, v.y) - t0) * slope))
        keptTris.push(...sp.neg)
        for (const [pa, pb] of sp.cutSegs) {
          const aL = L0 + ((tOf(pa.x, pa.y) - t0) / dt) * len
          const bL = L0 + ((tOf(pb.x, pb.y) - t0) / dt) * len
          const ka = keyOf(aL, pa.z)
          const kb = keyOf(bL, pb.z)
          if (ka === kb) continue
          const eKey = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`
          if (segSet.has(eKey)) continue
          segSet.add(eKey)
          rawSegs.push({ aL, az: pa.z, bL, bz: pb.z, ka, kb })
        }
      }
    }

    // Write clipped mesh geometry back in mesh's local space
    const vertCount = keptTris.length * 3
    const outPos = new Float32Array(vertCount * 3)
    const outNrm = new Float32Array(vertCount * 3)
    const outUv = new Float32Array(vertCount * 2)
    let vp = 0
    for (const tri of keptTris) {
      for (const v of tri) {
        pTmp.set(v.x, v.y, v.z).applyMatrix4(toMesh)
        nTmp.set(v.nx, v.ny, v.nz).applyMatrix3(normalToMesh).normalize()
        outPos[vp * 3] = pTmp.x
        outPos[vp * 3 + 1] = pTmp.y
        outPos[vp * 3 + 2] = pTmp.z
        outNrm[vp * 3] = nTmp.x
        outNrm[vp * 3 + 1] = nTmp.y
        outNrm[vp * 3 + 2] = nTmp.z
        outUv[vp * 2] = v.u
        outUv[vp * 2 + 1] = v.v
        vp += 1
      }
    }
    const clippedGeo = new THREE.BufferGeometry()
    clippedGeo.setAttribute('position', new THREE.BufferAttribute(outPos, 3))
    clippedGeo.setAttribute('normal', new THREE.BufferAttribute(outNrm, 3))
    clippedGeo.setAttribute('uv', new THREE.BufferAttribute(outUv, 2))
    clippedGeo.computeBoundingBox()
    clippedGeo.computeBoundingSphere()
    mesh.geometry = clippedGeo
    geo.dispose()

    // Chain cut segments into closed 2D cross-section polygons in unrolled (L, z) space
    const adj = new Map<string, Array<{ L: number; z: number; key: string; idx: number }>>()
    rawSegs.forEach((s, idx) => {
      if (!adj.has(s.ka)) adj.set(s.ka, [])
      if (!adj.has(s.kb)) adj.set(s.kb, [])
      adj.get(s.ka)!.push({ L: s.bL, z: s.bz, key: s.kb, idx })
      adj.get(s.kb)!.push({ L: s.aL, z: s.az, key: s.ka, idx })
    })
    const used = new Uint8Array(rawSegs.length)
    const loops: Array<Array<[number, number]>> = []
    for (let i = 0; i < rawSegs.length; i += 1) {
      if (used[i]) continue
      used[i] = 1
      const loop: Array<[number, number]> = [[rawSegs[i].aL, rawSegs[i].az]]
      let curKey = rawSegs[i].kb
      let curPt: [number, number] = [rawSegs[i].bL, rawSegs[i].bz]
      const startKey = rawSegs[i].ka
      let guard = 0
      while (curKey !== startKey && guard < 4096) {
        guard += 1
        loop.push(curPt)
        const next = (adj.get(curKey) ?? []).find((e) => !used[e.idx])
        if (!next) break
        used[next.idx] = 1
        curPt = [next.L, next.z]
        curKey = next.key
      }
      if (loop.length >= 3) loops.push(loop)
    }

    const vA = new THREE.Vector3()
    const vB = new THREE.Vector3()
    const vC = new THREE.Vector3()
    const e1 = new THREE.Vector3()
    const e2 = new THREE.Vector3()
    const triN = new THREE.Vector3()
    const facetN = new THREE.Vector3()

    for (let k = 1; k < NARMER_FRACTURE_KNOTS.length; k += 1) {
      const L0 = segL[k - 1]
      const L1 = segL[k]
      const spanL = L1 - L0
      if (spanL <= 1e-7) continue
      const [t0, s0] = NARMER_FRACTURE_KNOTS[k - 1]
      const [t1, s1] = NARMER_FRACTURE_KNOTS[k]
      const slope = (s1 - s0) / (t1 - t0)
      facetN.set(FRACTURE_COS + slope * FRACTURE_SIN, FRACTURE_SIN - slope * FRACTURE_COS, 0).normalize()

      const to3D = (L: number, z: number, target: THREE.Vector3): void => {
        const u = THREE.MathUtils.clamp((L - L0) / spanL, 0, 1)
        const t = t0 + u * (t1 - t0)
        const s = s0 + u * (s1 - s0)
        const nx = s * FRACTURE_COS - t * FRACTURE_SIN
        const ny = s * FRACTURE_SIN + t * FRACTURE_COS
        target.set(nx * H, ny * H, z)
      }

      for (const loop of loops) {
        let poly = clip2DLoopHalf(loop, -1, -L0)
        if (poly.length < 3) continue
        poly = clip2DLoopHalf(poly, 1, L1)
        if (poly.length < 3) continue

        const contour: THREE.Vector2[] = []
        for (const pt of poly) {
          if (
            contour.length === 0 ||
            Math.hypot(pt[0] - contour[contour.length - 1].x, pt[1] - contour[contour.length - 1].y) > 1e-6
          ) {
            contour.push(new THREE.Vector2(pt[0], pt[1]))
          }
        }
        if (
          contour.length >= 3 &&
          Math.hypot(contour[0].x - contour[contour.length - 1].x, contour[0].y - contour[contour.length - 1].y) <= 1e-6
        ) {
          contour.pop()
        }
        if (contour.length < 3) continue

        const faces = THREE.ShapeUtils.triangulateShape(contour, [])
        for (const [ia, ib, ic] of faces) {
          const pa = contour[ia]
          let pb = contour[ib]
          let pc = contour[ic]
          to3D(pa.x, pa.y, vA)
          to3D(pb.x, pb.y, vB)
          to3D(pc.x, pc.y, vC)
          e1.subVectors(vB, vA)
          e2.subVectors(vC, vA)
          triN.crossVectors(e1, e2)
          if (triN.lengthSq() <= 1e-14) continue
          if (triN.dot(facetN) < 0) {
            const tmpV = vB.clone()
            vB.copy(vC)
            vC.copy(tmpV)
            const tmp2D = pb
            pb = pc
            pc = tmp2D
          }
          wallPositions.push(vA.x, vA.y, vA.z, vB.x, vB.y, vB.z, vC.x, vC.y, vC.z)
          wallUvs.push(
            pa.x * 2.5,
            pa.y * 8.0 + 0.5,
            pb.x * 2.5,
            pb.y * 8.0 + 0.5,
            pc.x * 2.5,
            pc.y * 8.0 + 0.5,
          )
        }
      }
    }
  })

  if (wallPositions.length > 0) {
    const wallGeo = new THREE.BufferGeometry()
    wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPositions, 3))
    wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wallUvs, 2))
    wallGeo.computeVertexNormals()
    wallGeo.computeBoundingBox()
    wallGeo.computeBoundingSphere()

    const wallMesh = new THREE.Mesh(wallGeo, makeNarmerFractureMaterial())
    wallMesh.name = 'Narmer Palette fracture wall'
    wallMesh.castShadow = wallCastShadow
    wallMesh.receiveShadow = true
    root.add(wallMesh)
  }

  root.updateMatrixWorld(true)
}


/**
 * Extracts only the broken-off side of the original Narmer mesh using the same
 * jagged boundary as applyNarmerMissingSectionFracture. The returned root keeps
 * the source mesh materials, UVs, normals, and irregular silhouette.
 */
export function extractNarmerMissingSectionFragment(root: THREE.Object3D, targetHeight: number): void {
  root.updateMatrixWorld(true)
  const rootInv = root.matrixWorld.clone().invert()
  const H = Math.max(targetHeight, 0.001)
  const tOf = (vx: number, vy: number) => (-vx * FRACTURE_SIN + vy * FRACTURE_COS) / H
  const sOf = (vx: number, vy: number) => (vx * FRACTURE_COS + vy * FRACTURE_SIN) / H

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh || !mesh.geometry?.attributes.position) return
    const geo = mesh.geometry
    if (!geo.attributes.normal) geo.computeVertexNormals()
    const posAttr = geo.attributes.position
    const nrmAttr = geo.attributes.normal
    const uvAttr = geo.attributes.uv
    const idx = geo.index
    const toRoot = new THREE.Matrix4().multiplyMatrices(rootInv, mesh.matrixWorld)
    const toMesh = toRoot.clone().invert()
    const normalToRoot = new THREE.Matrix3().getNormalMatrix(toRoot)
    const normalToMesh = new THREE.Matrix3().getNormalMatrix(toMesh)
    const pTmp = new THREE.Vector3()
    const nTmp = new THREE.Vector3()
    const readVtx = (vi: number): FractureVertex => {
      pTmp.fromBufferAttribute(posAttr, vi).applyMatrix4(toRoot)
      nTmp.fromBufferAttribute(nrmAttr, vi).applyMatrix3(normalToRoot).normalize()
      return { x: pTmp.x, y: pTmp.y, z: pTmp.z, nx: nTmp.x, ny: nTmp.y, nz: nTmp.z, u: uvAttr?.getX(vi) ?? 0, v: uvAttr?.getY(vi) ?? 0 }
    }
    const triCount = (idx ? idx.count : posAttr.count) / 3
    const kept: Array<[FractureVertex, FractureVertex, FractureVertex]> = []
    for (let i = 0; i < triCount; i += 1) {
      const a = idx ? idx.getX(i * 3) : i * 3
      const b = idx ? idx.getX(i * 3 + 1) : i * 3 + 1
      const c = idx ? idx.getX(i * 3 + 2) : i * 3 + 2
      let rem: Array<[FractureVertex, FractureVertex, FractureVertex]> = [[readVtx(a), readVtx(b), readVtx(c)]]
      const buckets: Array<Array<[FractureVertex, FractureVertex, FractureVertex]>> = Array.from({ length: NARMER_FRACTURE_KNOTS.length + 1 }, () => [])
      for (let k = 0; k < NARMER_FRACTURE_KNOTS.length; k += 1) {
        const tk = NARMER_FRACTURE_KNOTS[k][0]
        const nextRem: Array<[FractureVertex, FractureVertex, FractureVertex]> = []
        for (const tri of rem) {
          const split = splitFractureTri(tri, (v) => tOf(v.x, v.y) - tk)
          buckets[k].push(...split.neg)
          nextRem.push(...split.pos)
        }
        rem = nextRem
      }
      buckets[NARMER_FRACTURE_KNOTS.length].push(...rem)
      for (let k = 1; k < NARMER_FRACTURE_KNOTS.length; k += 1) {
        const [t0, s0] = NARMER_FRACTURE_KNOTS[k - 1]
        const [t1, s1] = NARMER_FRACTURE_KNOTS[k]
        const slope = (s1 - s0) / (t1 - t0)
        for (const tri of buckets[k]) {
          kept.push(...splitFractureTri(tri, (v) => sOf(v.x, v.y) - (s0 + (tOf(v.x, v.y) - t0) * slope)).pos)
        }
      }
    }
    const outPos = new Float32Array(kept.length * 9)
    const outNrm = new Float32Array(kept.length * 9)
    const outUv = new Float32Array(kept.length * 6)
    let vi = 0
    for (const tri of kept) for (const v of tri) {
      pTmp.set(v.x, v.y, v.z).applyMatrix4(toMesh)
      nTmp.set(v.nx, v.ny, v.nz).applyMatrix3(normalToMesh).normalize()
      outPos[vi * 3] = pTmp.x; outPos[vi * 3 + 1] = pTmp.y; outPos[vi * 3 + 2] = pTmp.z
      outNrm[vi * 3] = nTmp.x; outNrm[vi * 3 + 1] = nTmp.y; outNrm[vi * 3 + 2] = nTmp.z
      outUv[vi * 2] = v.u; outUv[vi * 2 + 1] = v.v
      vi += 1
    }
    const extracted = new THREE.BufferGeometry()
    extracted.setAttribute('position', new THREE.BufferAttribute(outPos, 3))
    extracted.setAttribute('normal', new THREE.BufferAttribute(outNrm, 3))
    extracted.setAttribute('uv', new THREE.BufferAttribute(outUv, 2))
    extracted.computeBoundingBox(); extracted.computeBoundingSphere()
    mesh.geometry = extracted
    geo.dispose()
  })
  root.updateMatrixWorld(true)
}

export async function loadGalleryModels(
  galleryGroup: THREE.Group,
  maxTextureSize: 1024 | 2048,
  enableShadows: boolean,
  isStale: () => boolean,
  onReady?: () => void,
  options?: LoadGalleryModelsOptions,
): Promise<LoadedGalleryReport> {
  const report: LoadedGalleryReport = { loadedIds: [], missingOrFailedPaths: [] }
  const includeNarmerPalette = options?.includeNarmerPalette ?? true
  const total = STATUE_PLACEMENTS.length + (includeNarmerPalette ? 1 : 0)
  let completed = 0

  const notifyProgress = (currentModel?: string): void => {
    options?.onProgress?.({
      completed,
      total,
      currentModel,
      loadedIds: [...report.loadedIds],
      missingOrFailedPaths: [...report.missingOrFailedPaths],
    })
  }

  const completeOne = (): void => {
    completed = Math.min(total, completed + 1)
    notifyProgress()
  }

  const origin = typeof window !== 'undefined' ? window.location?.href : undefined
  if (!origin || !/^https?:/.test(origin)) {
    report.missingOrFailedPaths.push(
      ...(includeNarmerPalette ? [NARMER_PALETTE_DISPLAY.modelPath] : []),
      ...STATUE_PLACEMENTS.map(placement => placement.modelPath),
    )
    completed = total
    notifyProgress()
    return report
  }

  const baseUrl = new URL(import.meta.env.BASE_URL, origin)
  notifyProgress()

  const loadNarmerPalette = async (): Promise<void> => {
    notifyProgress('narmer-palette')
    const modelUrl = new URL(NARMER_PALETTE_DISPLAY.modelPath, baseUrl).href
    const topY = getNarmerPlinthTopY()
    try {
      const rawScene = await parseGlbFromUrl(modelUrl, maxTextureSize)
      if (isStale()) return
      if (!rawScene) {
        report.missingOrFailedPaths.push(NARMER_PALETTE_DISPLAY.modelPath)
        return
      }
      const template = normalizeModelTemplate(rawScene, {
        name: 'Narmer Palette display model',
        targetHeight: NARMER_PALETTE_DISPLAY.targetHeight,
        localYawOffset: NARMER_PALETTE_DISPLAY.localYawOffset,
        maxFootprintX: NARMER_PALETTE_DISPLAY.plinthWidth * 0.8,
        maxFootprintZ: NARMER_PALETTE_DISPLAY.plinthDepth * 0.8,
        castShadow: enableShadows,
      })
      applyNarmerMissingSectionFracture(template, NARMER_PALETTE_DISPLAY.targetHeight)
      template.position.set(NARMER_PALETTE_DISPLAY.x, topY, NARMER_PALETTE_DISPLAY.z)
      template.rotation.y = NARMER_PALETTE_DISPLAY.yaw
      galleryGroup.add(template)
      report.loadedIds.push('narmer-palette')
      console.info('[Archive gallery] Loaded Narmer Palette')
    } catch (error) {
      if (isStale()) return
      report.missingOrFailedPaths.push(NARMER_PALETTE_DISPLAY.modelPath)
      console.warn(`Could not parse Narmer Palette GLB at ${NARMER_PALETTE_DISPLAY.modelPath}:`, error)
    } finally {
      completeOne()
    }
  }

  const loadStatue = async (placement: (typeof STATUE_PLACEMENTS)[number]): Promise<void> => {
    notifyProgress(placement.id)
    const modelUrl = new URL(placement.modelPath, baseUrl).href
    const topY = getStatuePlinthTopY(placement)
    try {
      const rawScene = await parseGlbFromUrl(modelUrl, maxTextureSize)
      if (isStale()) return
      if (!rawScene) {
        report.missingOrFailedPaths.push(placement.modelPath)
        return
      }
      if (placement.id === 'horemheb') {
        cloneHoremhebOriginalMaterial(rawScene)
      }
      const template = normalizeModelTemplate(rawScene, {
        name: `King statue (${placement.id})`,
        targetHeight: placement.targetHeight,
        localYawOffset: placement.localYawOffset,
        maxFootprintX: placement.plinthWidth * 0.84,
        maxFootprintZ: placement.plinthDepth * 0.84,
        castShadow: enableShadows,
        usePreciseVertexBounds: placement.usePreciseVertexBounds,
      })
      template.position.set(placement.x, topY, placement.z)
      template.rotation.y = placement.yaw
      galleryGroup.add(template)
      report.loadedIds.push(placement.id)
      console.info(`[Archive gallery] Loaded ${placement.id}`)
    } catch (error) {
      if (isStale()) return
      report.missingOrFailedPaths.push(placement.modelPath)
      console.warn(`Could not parse statue GLB (${placement.id}) at ${placement.modelPath}:`, error)
    } finally {
      completeOne()
    }
  }

  const loadPriority: Record<string, number> = {
    'thutmose-iii': 0,
    'senusret-iii': 1,
    horemheb: 2,
    hatshepsut: 3,
  }
  const orderedPlacements = [...STATUE_PLACEMENTS].sort(
    (a, b) => (loadPriority[a.id] ?? 99) - (loadPriority[b.id] ?? 99),
  )

  // Fetch the three lighter models together. Keep the two largest models sequential
  // so a Chromebook never has both high-resolution GLBs downloading and parsing at once.
  const firstWave: Promise<void>[] = []
  if (includeNarmerPalette) firstWave.push(loadNarmerPalette())
  firstWave.push(...orderedPlacements.slice(0, 2).map(loadStatue))
  await Promise.all(firstWave)

  for (const placement of orderedPlacements.slice(2)) {
    if (isStale()) break
    await loadStatue(placement)
  }

  const orderedIds = [
    ...(includeNarmerPalette ? ['narmer-palette'] : []),
    ...orderedPlacements.map(placement => placement.id),
  ]
  const orderedPaths = [
    ...(includeNarmerPalette ? [NARMER_PALETTE_DISPLAY.modelPath] : []),
    ...orderedPlacements.map(placement => placement.modelPath),
  ]
  const idOrder = new Map(orderedIds.map((id, index) => [id, index]))
  const pathOrder = new Map(orderedPaths.map((path, index) => [path, index]))
  report.loadedIds.sort((a, b) => (idOrder.get(a) ?? 99) - (idOrder.get(b) ?? 99))
  report.missingOrFailedPaths.sort((a, b) => (pathOrder.get(a) ?? 99) - (pathOrder.get(b) ?? 99))

  if (!isStale()) onReady?.()
  return report
}
