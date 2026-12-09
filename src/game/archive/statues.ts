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
  usePreciseVertexBounds?: boolean
}

export type LoadedGalleryReport = {
  loadedIds: string[]
  missingOrFailedPaths: string[]
}

export type LoadGalleryModelsOptions = {
  includeNarmerPalette?: boolean
}

export type NarmerRestorationTransform = {
  x: number
  y: number
  z: number
  yaw: number
}

export const NARMER_ANCHOR_LOCAL_Z = -0.115
export const NARMER_RESTORATION_ANCHOR_NAME = 'Narmer Palette restoration anchor'

const glbBufferCache = new Map<string, Promise<ArrayBuffer | null>>()
const sharedLoader = new GLTFLoader()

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

export function getNarmerRestorationTransform(): NarmerRestorationTransform {
  const sin = Math.sin(NARMER_PALETTE_DISPLAY.yaw)
  const cos = Math.cos(NARMER_PALETTE_DISPLAY.yaw)
  return {
    x: NARMER_PALETTE_DISPLAY.x + NARMER_ANCHOR_LOCAL_Z * sin,
    y: getNarmerPlinthTopY(),
    z: NARMER_PALETTE_DISPLAY.z + NARMER_ANCHOR_LOCAL_Z * cos,
    yaw: NARMER_PALETTE_DISPLAY.yaw,
  }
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

function createSteleFrontWithRecessShape(
  halfWidth: number,
  bottomY: number,
  topY: number,
  anchorY: number,
  insetBias: number,
): THREE.Shape {
  // Trace counter-clockwise from bottom-right of the pin/shield opening, out around the
  // outer stone record stele perimeter, and back down along the exact Narmer Palette shield
  // silhouette (measured in normalized model space at targetHeight = 1.55, localYawOffset = 0).
  const s = new THREE.Shape()
  const rightPinX = 0.254 - insetBias
  const leftPinX = -0.192 + insetBias

  // Start at right edge of lower pin opening on the stepped sill deck (y = bottomY)
  s.moveTo(rightPinX, bottomY)
  s.lineTo(halfWidth, bottomY)
  s.lineTo(halfWidth, topY)
  s.lineTo(-halfWidth, topY)
  s.lineTo(-halfWidth, bottomY)
  s.lineTo(leftPinX, bottomY)

  // Up left pin channel to shield chin corner, then trace left shield contour upward
  s.lineTo(leftPinX, anchorY + 0.19)
  const leftContour: Array<[number, number]> = [
    [-0.196, 0.26],
    [-0.232, 0.32],
    [-0.270, 0.40],
    [-0.306, 0.50],
    [-0.346, 0.62],
    [-0.380, 0.74],
    [-0.386, 0.86],
    [-0.412, 0.98],
    [-0.434, 1.10],
    [-0.450, 1.22],
    [-0.458, 1.30],
    [-0.454, 1.35],
    [-0.412, 1.40], // left Bat-horn neck pinch
    [-0.432, 1.46],
    [-0.438, 1.51],
    [-0.404, 1.54],
    [-0.320, 1.568], // left Bat horn crest
    [-0.220, 1.576],
    [-0.115, 1.558],
    [-0.050, 1.518],
    [0.000, 1.508], // central concave dip between Bat horns
    [0.055, 1.518],
    [0.115, 1.560],
    [0.205, 1.578], // right Bat horn crest
    [0.310, 1.570],
    [0.394, 1.54],
    [0.414, 1.51],
    [0.422, 1.46],
    [0.426, 1.40], // right Bat-horn neck pinch
    [0.454, 1.35],
    [0.458, 1.30],
    [0.454, 1.22],
    [0.434, 1.10],
    [0.418, 0.98],
    [0.408, 0.86],
    [0.392, 0.74],
    [0.368, 0.62],
    [0.330, 0.50],
    [0.302, 0.40],
    [0.270, 0.32],
    [0.256, 0.26],
  ]

  for (const [px, py] of leftContour) {
    const radialSign = px === 0 ? 0 : Math.sign(px)
    const x = px - radialSign * insetBias
    const yOffset = py > 1.49 ? -insetBias : 0
    s.lineTo(x, anchorY + py + yOffset)
  }

  s.lineTo(rightPinX, anchorY + 0.19)
  s.closePath()
  return s
}

/**
 * Builds a monumental Ancient Egyptian Stone Record Stele at NARMER_PALETTE_DISPLAY featuring
 * a deep, empty carved recess contoured specifically for `narmer-palette.glb`, twin bottom
 * mounting pin sockets, and a preserved `Narmer Palette restoration anchor` group.
 */
export function buildNarmerPalettePlinth(mats: ArchiveMaterials): { group: THREE.Group; topY: number } {
  const group = new THREE.Group()
  group.name = 'Narmer Palette museum plinth'

  const floorY = -0.05
  const width = NARMER_PALETTE_DISPLAY.plinthWidth
  const depth = NARMER_PALETTE_DISPLAY.plinthDepth
  const anchorY = getNarmerPlinthTopY() // 0.64m

  // 1. Stepped sandstone & basalt monument foundation plinth (y = -0.05 .. 0.64)
  const baseH = 0.20
  const dadoH = 0.30
  const sillH = 0.13
  const deckH = 0.06

  const base = createRoundedBoxMesh(width, baseH, depth, 0.05, mats.sandstoneDark)
  base.position.y = floorY + baseH * 0.5
  group.add(base)

  const dado = createBoxMesh(
    width * 0.915,
    dadoH,
    depth * 0.86,
    0,
    floorY + baseH + dadoH * 0.5,
    0,
    mats.sandstone,
    true,
    true,
  )
  group.add(dado)

  const dadoBasaltBand = createBoxMesh(
    width * 0.928,
    0.065,
    depth * 0.88,
    0,
    floorY + baseH + dadoH * 0.45,
    0,
    mats.basalt,
    true,
    true,
  )
  group.add(dadoBasaltBand)

  const dadoTrim = createBoxMesh(
    width * 0.895,
    0.024,
    depth * 0.825,
    0,
    floorY + baseH + dadoH + 0.012,
    0,
    mats.vesselBronzeTrim,
    false,
    true,
  )
  group.add(dadoTrim)

  const sill = createRoundedBoxMesh(width * 0.87, sillH, depth * 0.78, 0.03, mats.sandstoneLight)
  sill.position.y = floorY + baseH + dadoH + sillH * 0.5
  group.add(sill)

  const deck = createRoundedBoxMesh(width * 0.84, deckH, depth * 0.725, 0.02, mats.basalt)
  deck.position.y = anchorY - deckH * 0.5
  group.add(deck)

  // 2. Monumental solid stone record backing core & flanking temple pilasters (y = 0.64 .. 2.52)
  const steleTopY = 2.52
  const steleHalfW = 0.94
  const coreHeight = steleTopY - anchorY

  const backCore = createBoxMesh(
    1.86,
    coreHeight,
    0.22,
    0,
    anchorY + coreHeight * 0.5,
    0.095,
    mats.sandstone,
    true,
    true,
  )
  group.add(backCore)

  // Finished East-facing rear relief frame so the monument reads cleanly from all 360 degrees
  const rearPanel = createBoxMesh(
    1.46,
    coreHeight - 0.24,
    0.04,
    0,
    anchorY + coreHeight * 0.5,
    0.21,
    mats.sandstoneDark,
    true,
    true,
  )
  group.add(rearPanel)

  for (const side of [-1, 1]) {
    const pilaster = createBoxMesh(
      0.16,
      coreHeight + 0.02,
      0.34,
      side * 0.88,
      anchorY + coreHeight * 0.5,
      0.045,
      mats.sandstoneDark,
      true,
      true,
    )
    group.add(pilaster)
  }

  // 3. Carved dark basalt recessed cavity backplane behind the missing Narmer Palette slot
  const cavityBack = createBoxMesh(
    1.16,
    1.68,
    0.035,
    0,
    anchorY + 0.85,
    -0.015,
    mats.basalt,
    false,
    true,
  )
  group.add(cavityBack)

  // Subtle horizontal register scoring inside the carved basalt bed showing where the missing record seated
  for (const grooveY of [anchorY + 0.50, anchorY + 0.90, anchorY + 1.30]) {
    group.add(
      createBoxMesh(0.92, 0.018, 0.008, 0, grooveY, -0.032, mats.sandstoneDark, false, true),
    )
  }

  // Inner dark basalt stepped sleeve framing the inside perimeter of the carved cutout
  const basaltSleeveShape = createSteleFrontWithRecessShape(0.62, anchorY, steleTopY - 0.14, anchorY, 0.015)
  const basaltSleeveGeo = new THREE.ExtrudeGeometry(basaltSleeveShape, {
    depth: 0.085,
    bevelEnabled: false,
    curveSegments: 8,
  })
  basaltSleeveGeo.translate(0, 0, -0.105)
  const basaltSleeve = new THREE.Mesh(basaltSleeveGeo, mats.basalt)
  basaltSleeve.castShadow = true
  basaltSleeve.receiveShadow = true
  group.add(basaltSleeve)

  // 4. Sculpted carved stone record front face with exact Narmer Palette silhouette recess
  const frontSteleShape = createSteleFrontWithRecessShape(steleHalfW, anchorY, steleTopY, anchorY, 0)
  const frontSteleGeo = new THREE.ExtrudeGeometry(frontSteleShape, {
    depth: 0.10,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 8,
  })
  frontSteleGeo.translate(0, 0, -0.205)
  const frontStele = new THREE.Mesh(frontSteleGeo, mats.sandstoneLight)
  frontStele.castShadow = true
  frontStele.receiveShadow = true
  group.add(frontStele)

  // 5. Lower carved mounting saddle & twin bronze-collared pin sockets (y = 0.64 .. 0.82)
  // Bridges the space between left pin [-0.160..-0.104] and right pin [+0.172..+0.221]
  // so the rounded shield base sits cleanly above the saddle while the two pins drop into sockets.
  const saddleCenter = createRoundedBoxMesh(0.22, 0.17, 0.17, 0.02, mats.basalt)
  saddleCenter.position.set(0.034, anchorY + 0.085, NARMER_ANCHOR_LOCAL_Z)
  group.add(saddleCenter)

  const saddleTrim = createBoxMesh(
    0.20,
    0.018,
    0.15,
    0.034,
    anchorY + 0.174,
    NARMER_ANCHOR_LOCAL_Z,
    mats.vesselBronzeTrim,
    false,
    true,
  )
  group.add(saddleTrim)

  // Pin socket pads & subtle bronze collar rails framing the left and right pin mortises
  const pinSockets: Array<{ x: number; z: number; w: number }> = [
    { x: -0.132, z: NARMER_ANCHOR_LOCAL_Z + 0.005, w: 0.092 },
    { x: 0.197, z: NARMER_ANCHOR_LOCAL_Z + 0.04, w: 0.092 },
  ]
  for (const sock of pinSockets) {
    const pad = createBoxMesh(sock.w, 0.008, 0.068, sock.x, anchorY + 0.004, sock.z, mats.vesselCavity, false, true)
    const rimFront = createBoxMesh(sock.w + 0.014, 0.024, 0.014, sock.x, anchorY + 0.016, sock.z - 0.038, mats.vesselBronzeTrim, false, true)
    const rimBack = createBoxMesh(sock.w + 0.014, 0.024, 0.014, sock.x, anchorY + 0.016, sock.z + 0.038, mats.vesselBronzeTrim, false, true)
    group.add(pad, rimFront, rimBack)
  }

  // 6. Architectural stone record reliefs: interrupted horizontal register bars, side tablets, & lintel
  const registerBands: Array<{ y: number; leftInnerX: number; rightInnerX: number }> = [
    { y: anchorY + 0.50, leftInnerX: -0.34, rightInnerX: 0.365 },
    { y: anchorY + 0.90, leftInnerX: -0.415, rightInnerX: 0.435 },
    { y: anchorY + 1.30, leftInnerX: -0.48, rightInnerX: 0.48 },
  ]
  for (const band of registerBands) {
    const leftOuter = -0.82
    const leftW = band.leftInnerX - leftOuter
    if (leftW > 0.08) {
      group.add(
        createBoxMesh(leftW, 0.048, 0.026, leftOuter + leftW * 0.5, band.y, -0.222, mats.sandstoneDark, true, true),
        createBoxMesh(leftW - 0.02, 0.016, 0.016, leftOuter + leftW * 0.5, band.y, -0.236, mats.basalt, false, true),
      )
    }
    const rightOuter = 0.82
    const rightW = rightOuter - band.rightInnerX
    if (rightW > 0.08) {
      group.add(
        createBoxMesh(rightW, 0.048, 0.026, band.rightInnerX + rightW * 0.5, band.y, -0.222, mats.sandstoneDark, true, true),
        createBoxMesh(rightW - 0.02, 0.016, 0.016, band.rightInnerX + rightW * 0.5, band.y, -0.236, mats.basalt, false, true),
      )
    }
  }

  // Recessed side inscription bays & varied ancient stone record glyph reliefs on both wings
  for (const side of [-1, 1]) {
    const panelX = side * 0.67
    group.add(
      createBoxMesh(0.27, 1.56, 0.018, panelX, anchorY + 0.94, -0.214, mats.sandstone, false, true),
    )
    const glyphRows: Array<{ y: number; w: number; h: number }> = [
      { y: anchorY + 0.28, w: 0.16, h: 0.09 },
      { y: anchorY + 0.70, w: 0.12, h: 0.14 },
      { y: anchorY + 1.10, w: 0.18, h: 0.08 },
      { y: anchorY + 1.48, w: 0.14, h: 0.13 },
    ]
    for (const row of glyphRows) {
      group.add(
        createBoxMesh(row.w + 0.04, row.h + 0.04, 0.016, panelX, row.y, -0.223, mats.sandstoneDark, false, true),
        createBoxMesh(row.w, row.h, 0.014, panelX, row.y, -0.232, mats.bronze, false, true),
      )
    }
  }

  // Upper lintel frieze & cavetto Egyptian temple cornice crown (y = 2.28 .. 2.80)
  const lintelFrieze = createBoxMesh(1.60, 0.16, 0.026, 0, steleTopY - 0.12, -0.222, mats.sandstoneDark, true, true)
  const lintelGoldBar = createBoxMesh(1.16, 0.028, 0.02, 0, steleTopY - 0.12, -0.236, mats.vesselGoldBand, false, true)
  const corniceNeck = createBoxMesh(1.98, 0.06, 0.54, 0, steleTopY + 0.03, 0.01, mats.sandstoneDark, true, true)
  const corniceCavetto = createRoundedBoxMesh(2.14, 0.17, 0.66, 0.04, mats.sandstoneLight)
  corniceCavetto.position.set(0, steleTopY + 0.145, 0.01)
  const corniceCap = createRoundedBoxMesh(2.20, 0.06, 0.70, 0.02, mats.basalt)
  corniceCap.position.set(0, steleTopY + 0.26, 0.01)
  group.add(lintelFrieze, lintelGoldBar, corniceNeck, corniceCavetto, corniceCap)

  // 7. Preserved restoration anchor inside the empty recess (world position = getNarmerRestorationTransform())
  const restorationAnchor = new THREE.Group()
  restorationAnchor.name = NARMER_RESTORATION_ANCHOR_NAME
  restorationAnchor.position.set(0, anchorY, NARMER_ANCHOR_LOCAL_Z)
  group.add(restorationAnchor)

  group.position.set(NARMER_PALETTE_DISPLAY.x, 0, NARMER_PALETTE_DISPLAY.z)
  group.rotation.y = NARMER_PALETTE_DISPLAY.yaw
  return { group, topY: anchorY }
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

export async function loadGalleryModels(
  galleryGroup: THREE.Group,
  maxTextureSize: 1024 | 2048,
  enableShadows: boolean,
  isStale: () => boolean,
  onReady?: () => void,
  options?: LoadGalleryModelsOptions,
): Promise<LoadedGalleryReport> {
  const report: LoadedGalleryReport = { loadedIds: [], missingOrFailedPaths: [] }
  const origin = typeof window !== 'undefined' ? window.location?.href : undefined
  if (!origin || !/^https?:/.test(origin)) return report

  const baseUrl = new URL(import.meta.env.BASE_URL, origin)
  const includeNarmerPalette = options?.includeNarmerPalette ?? true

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
    } catch (error) {
      if (isStale()) return
      report.missingOrFailedPaths.push(placement.modelPath)
      console.warn(`Could not parse statue GLB (${placement.id}) at ${placement.modelPath}:`, error)
    }
  })

  const tasks: Promise<void>[] = [...statuePromises]

  if (includeNarmerPalette) {
    const narmerPromise = (async () => {
      const modelUrl = new URL(NARMER_PALETTE_DISPLAY.modelPath, baseUrl).href
      const restorationTransform = getNarmerRestorationTransform()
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
        template.position.set(restorationTransform.x, restorationTransform.y, restorationTransform.z)
        template.rotation.y = restorationTransform.yaw
        galleryGroup.add(template)
        report.loadedIds.push('narmer-palette')
      } catch (error) {
        if (isStale()) return
        report.missingOrFailedPaths.push(NARMER_PALETTE_DISPLAY.modelPath)
        console.warn(`Could not parse Narmer Palette GLB at ${NARMER_PALETTE_DISPLAY.modelPath}:`, error)
      }
    })()
    tasks.push(narmerPromise)
  }

  await Promise.all(tasks)
  if (!isStale()) onReady?.()
  return report
}
