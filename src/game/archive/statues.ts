import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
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
}

export type LoadedGalleryReport = {
  loadedIds: string[]
  missingOrFailedPaths: string[]
}

const glbBufferCache = new Map<string, Promise<ArrayBuffer | null>>()
const sharedLoader = new GLTFLoader()

export function clearGalleryModelCache(): void {
  glbBufferCache.clear()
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

  const rawBounds = new THREE.Box3().setFromObject(pivot)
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

  const scaledBounds = new THREE.Box3().setFromObject(pivot)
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
  const floorY = -0.05
  const h = NARMER_PALETTE_DISPLAY.plinthHeight
  const baseH = Math.min(0.18, h * 0.28)
  const capH = Math.min(0.14, h * 0.22)
  const bodyH = Math.max(0.16, h - baseH - capH)
  return floorY + baseH + bodyH + capH + 0.04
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

export function buildNarmerPalettePlinth(mats: ArchiveMaterials): { group: THREE.Group; topY: number } {
  const built = buildMuseumPlinth(
    mats,
    NARMER_PALETTE_DISPLAY.plinthWidth,
    NARMER_PALETTE_DISPLAY.plinthDepth,
    NARMER_PALETTE_DISPLAY.plinthHeight,
    'Narmer Palette museum plinth',
    true,
  )
  built.group.position.set(NARMER_PALETTE_DISPLAY.x, 0, NARMER_PALETTE_DISPLAY.z)
  built.group.rotation.y = NARMER_PALETTE_DISPLAY.yaw
  return built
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
        const response = await fetch(url)
        if (!response.ok) return null
        const contentType = (response.headers.get('content-type') ?? '').toLowerCase()
        if (contentType.includes('text/html')) return null
        const buffer = await response.arrayBuffer()
        if (!isValidGlbBuffer(buffer)) return null
        return buffer
      } catch {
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

async function parseGlbFromUrl(url: string, maxTextureSize: 1024 | 2048): Promise<THREE.Group | null> {
  const buffer = await fetchValidatedGlbBuffer(url)
  if (!buffer) return null
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    sharedLoader.parse(buffer, '', resolve, reject)
  })
  optimizeLoadedModelForChromebook(gltf.scene, maxTextureSize)
  return gltf.scene
}

export async function loadGalleryModels(
  galleryGroup: THREE.Group,
  maxTextureSize: 1024 | 2048,
  enableShadows: boolean,
  isStale: () => boolean,
  onReady?: () => void,
): Promise<LoadedGalleryReport> {
  const report: LoadedGalleryReport = { loadedIds: [], missingOrFailedPaths: [] }
  const origin = typeof window !== 'undefined' ? window.location?.href : undefined
  if (!origin || !/^https?:/.test(origin)) return report

  const baseUrl = new URL(import.meta.env.BASE_URL, origin)

  const statuePromises = STATUE_PLACEMENTS.map(async (placement) => {
    const modelUrl = new URL(placement.modelPath, baseUrl).href
    const topY = getStatuePlinthTopY(placement)
    try {
      const rawScene = await parseGlbFromUrl(modelUrl, maxTextureSize)
      if (isStale()) return
      if (!rawScene) {
        report.missingOrFailedPaths.push(placement.modelPath)
        return
      }
      const template = normalizeModelTemplate(rawScene, {
        name: `King statue (${placement.id})`,
        targetHeight: placement.targetHeight,
        localYawOffset: placement.localYawOffset,
        maxFootprintX: placement.plinthWidth * 0.84,
        maxFootprintZ: placement.plinthDepth * 0.84,
        castShadow: enableShadows,
      })
      template.position.set(placement.x, topY, placement.z)
      template.rotation.y = placement.yaw
      galleryGroup.add(template)
      report.loadedIds.push(placement.id)
    } catch (error) {
      if (isStale()) return
      report.missingOrFailedPaths.push(placement.modelPath)
      console.warn(`Could not parse statue GLB (${placement.id}) at ${placement.modelPath}:`, error)
    }
  })

  const narmerPromise = (async () => {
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
      template.position.set(NARMER_PALETTE_DISPLAY.x, topY, NARMER_PALETTE_DISPLAY.z)
      template.rotation.y = NARMER_PALETTE_DISPLAY.yaw
      galleryGroup.add(template)
      report.loadedIds.push('narmer-palette')
    } catch (error) {
      if (isStale()) return
      report.missingOrFailedPaths.push(NARMER_PALETTE_DISPLAY.modelPath)
      console.warn(`Could not parse Narmer Palette GLB at ${NARMER_PALETTE_DISPLAY.modelPath}:`, error)
    }
  })()

  await Promise.all([...statuePromises, narmerPromise])
  if (!isStale()) onReady?.()
  return report
}
