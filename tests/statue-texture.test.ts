import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { QUALITY_PRESETS } from '../src/engine/renderer'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import {
  clearGalleryModelCache,
  isValidGlbBuffer,
  loadGalleryModels,
} from '../src/game/archive/statues'
import { NARMER_PALETTE_DISPLAY, STATUE_PLACEMENTS } from '../src/game/archive/types'

async function readFileBytes(fileUrl: URL): Promise<Uint8Array | null> {
  const fsModuleId: string = 'node:fs'
  const fs = (await import(/* @vite-ignore */ fsModuleId)) as {
    existsSync(path: URL): boolean
    readFileSync(path: URL): Uint8Array
  }
  if (!fs.existsSync(fileUrl)) return null
  return fs.readFileSync(fileUrl)
}

function stripTexturesFromGlbBytes(rawBytes: Uint8Array): ArrayBuffer {
  const view = new DataView(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength)
  const jsonLen = view.getUint32(12, true)
  const jsonChunkType = view.getUint32(16, true)
  expect(jsonChunkType).toBe(0x4e4f534a)
  const jsonText = new TextDecoder().decode(rawBytes.subarray(20, 20 + jsonLen))
  const gltfJson = JSON.parse(jsonText) as {
    images?: unknown
    textures?: unknown
    samplers?: unknown
    materials?: Array<{
      normalTexture?: unknown
      occlusionTexture?: unknown
      emissiveTexture?: unknown
      pbrMetallicRoughness?: {
        baseColorTexture?: unknown
        metallicRoughnessTexture?: unknown
      }
    }>
  }

  delete gltfJson.images
  delete gltfJson.textures
  delete gltfJson.samplers
  for (const mat of gltfJson.materials ?? []) {
    delete mat.normalTexture
    delete mat.occlusionTexture
    delete mat.emissiveTexture
    if (mat.pbrMetallicRoughness) {
      delete mat.pbrMetallicRoughness.baseColorTexture
      delete mat.pbrMetallicRoughness.metallicRoughnessTexture
    }
  }

  const jsonBytes = new TextEncoder().encode(JSON.stringify(gltfJson))
  const jsonPad = (4 - (jsonBytes.length % 4)) % 4
  const newJsonChunk = new Uint8Array(jsonBytes.length + jsonPad)
  newJsonChunk.fill(0x20)
  newJsonChunk.set(jsonBytes, 0)

  const binHeaderOffset = 20 + jsonLen
  const binChunkSlice = rawBytes.subarray(binHeaderOffset)
  const totalLength = 12 + 8 + newJsonChunk.length + binChunkSlice.length
  const out = new Uint8Array(totalLength)
  const outView = new DataView(out.buffer)
  outView.setUint32(0, 0x46546c67, true)
  outView.setUint32(4, 2, true)
  outView.setUint32(8, totalLength, true)
  outView.setUint32(12, newJsonChunk.length, true)
  outView.setUint32(16, 0x4e4f534a, true)
  out.set(newJsonChunk, 20)
  out.set(binChunkSlice, 20 + newJsonChunk.length)
  return out.buffer
}

describe('Gallery GLB validation, Chromebook texture limits, and fallback safety', () => {
  it('serves every Archive gallery model from the same-origin Pages assets folder', () => {
    expect(STATUE_PLACEMENTS.every(placement => !/^https?:\/\//i.test(placement.modelPath))).toBe(true)
  })
  it('maps low/medium quality to 1024px max model textures and high quality to 2048px', () => {
    expect(QUALITY_PRESETS.low.maxModelTextureSize).toBe(1024)
    expect(QUALITY_PRESETS.medium.maxModelTextureSize).toBe(1024)
    expect(QUALITY_PRESETS.high.maxModelTextureSize).toBe(2048)
  })

  it('validates GLB 2.0 binary headers and rejects HTML SPA fallbacks cleanly', () => {
    const htmlBytes = new TextEncoder().encode('<!doctype html><html><body>SPA</body></html>')
    expect(isValidGlbBuffer(htmlBytes.buffer)).toBe(false)

    const shortBytes = new Uint8Array([0x67, 0x6c, 0x54, 0x46])
    expect(isValidGlbBuffer(shortBytes.buffer)).toBe(false)

    const validHeader = new Uint8Array(24)
    const view = new DataView(validHeader.buffer)
    view.setUint32(0, 0x46546c67, true)
    view.setUint32(4, 2, true)
    expect(isValidGlbBuffer(validHeader.buffer)).toBe(true)
  })

  it('verifies that all five published Archive gallery models exist and contain valid GLB data', async () => {
    const modelPaths = [
      ...STATUE_PLACEMENTS.map(placement => placement.modelPath),
      NARMER_PALETTE_DISPLAY.modelPath,
    ]
    expect(modelPaths).toHaveLength(5)

    for (const modelPath of modelPaths) {
      const bytes = await readFileBytes(new URL(`../public/${modelPath}`, import.meta.url))
      expect(bytes, `Missing Archive model: ${modelPath}`).not.toBeNull()
      expect(isValidGlbBuffer(bytes!.slice().buffer), `Invalid GLB header: ${modelPath}`).toBe(true)

      const view = new DataView(bytes!.buffer, bytes!.byteOffset, bytes!.byteLength)
      const jsonLength = view.getUint32(12, true)
      const jsonType = view.getUint32(16, true)
      expect(jsonType, `Missing GLB JSON chunk: ${modelPath}`).toBe(0x4e4f534a)
      const document = JSON.parse(new TextDecoder().decode(bytes!.subarray(20, 20 + jsonLength))) as {
        buffers?: Array<{ uri?: string }>
        images?: Array<{ uri?: string }>
      }
      expect(
        (document.buffers ?? []).filter(buffer => buffer.uri && !buffer.uri.startsWith('data:')),
        `External buffer references in ${modelPath}`,
      ).toEqual([])
      expect(
        (document.images ?? []).filter(image => image.uri && !image.uri.startsWith('data:')),
        `External image references in ${modelPath}`,
      ).toEqual([])
    }
  })

  it('parses the geometry of every Archive model with the production GLTFLoader', async () => {
    const modelPaths = [
      ...STATUE_PLACEMENTS.map(placement => placement.modelPath),
      NARMER_PALETTE_DISPLAY.modelPath,
    ]
    for (const modelPath of modelPaths) {
      const bytes = await readFileBytes(new URL(`../public/${modelPath}`, import.meta.url))
      expect(bytes, `Missing Archive model: ${modelPath}`).not.toBeNull()
      const geometryOnlyGlb = stripTexturesFromGlbBytes(bytes!)
      try {
        await new Promise<void>((resolve, reject) => {
          new GLTFLoader().parse(geometryOnlyGlb, '', () => resolve(), reject)
        })
      } catch (error) {
        throw new Error(`GLTFLoader could not parse ${modelPath}: ${String(error)}`)
      }
    }
  })

  it('validates on-disk GLB binaries for Senusret III and Narmer Palette and confirms Amenhotep III is absent', async () => {
    const senusretBytes = await readFileBytes(
      new URL('../public/models/senusret-iii/senwosret_iii_seated.glb', import.meta.url),
    )
    const narmerBytes = await readFileBytes(
      new URL('../public/models/narmer-palette/narmer-palette.glb', import.meta.url),
    )
    const oldAmenhotep = await readFileBytes(
      new URL('../public/models/amenhotep-iii/scene.gltf', import.meta.url),
    )

    expect(senusretBytes).not.toBeNull()
    expect(narmerBytes).not.toBeNull()
    expect(oldAmenhotep).toBeNull()

    expect(isValidGlbBuffer(senusretBytes!.slice().buffer)).toBe(true)
    expect(isValidGlbBuffer(narmerBytes!.slice().buffer)).toBe(true)
  })

  it('logs missing GLBs gracefully without SyntaxError when SPA HTML fallback is returned', async () => {
    clearGalleryModelCache()
    const senusretBytes = await readFileBytes(
      new URL('../public/models/senusret-iii/senwosret_iii_seated.glb', import.meta.url),
    )
    const narmerBytes = await readFileBytes(
      new URL('../public/models/narmer-palette/narmer-palette.glb', import.meta.url),
    )
    const senusretGlb = stripTexturesFromGlbBytes(senusretBytes!)
    const narmerGlb = stripTexturesFromGlbBytes(narmerBytes!)

    const prevWindow = (globalThis as { window?: unknown }).window
    const prevFetch = globalThis.fetch
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    try {
      ;(globalThis as { window?: unknown }).window = {
        location: { href: 'https://example.test/' },
      }
      globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('senwosret_iii_seated.glb')) {
          return new Response(senusretGlb.slice(0), {
            status: 200,
            headers: { 'content-type': 'model/gltf-binary' },
          })
        }
        if (url.endsWith('narmer-palette.glb')) {
          return new Response(narmerGlb.slice(0), {
            status: 200,
            headers: { 'content-type': 'model/gltf-binary' },
          })
        }
        return new Response('<!doctype html><html></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        })
      })

      const galleryGroup = new THREE.Group()
      let readyCalled = false
      const report = await loadGalleryModels(
        galleryGroup,
        1024,
        true,
        () => false,
        () => {
          readyCalled = true
        },
      )

      expect(readyCalled).toBe(true)
      expect(report.loadedIds).toContain('senusret-iii')
      expect(report.loadedIds).toContain('narmer-palette')
      expect(report.missingOrFailedPaths).toEqual([
        'models/thutmose-iii/thutmose_iii_statue_from_karnak_temple_egypt.glb',
        'models/horemheb/horemheb-before-amun.glb',
        'models/hatshepsut/kneeling_statue_of_hatshepsut.glb',
      ])
      expect(galleryGroup.children).toHaveLength(2)
      expect(errorSpy).not.toHaveBeenCalled()
    } finally {
      errorSpy.mockRestore()
      globalThis.fetch = prevFetch
      ;(globalThis as { window?: unknown }).window = prevWindow
      clearGalleryModelCache()
    }
  })
})
