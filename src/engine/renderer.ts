import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import type { Quality, StorageAdapter } from './save'

const QUALITY_STORAGE_KEY = 'missing-record.quality.v1'

type Preset = {
  pixelRatio: number
  shadows: boolean
  shadowMap: number
  bloom: boolean
  antialias: boolean
  maxModelTextureSize: 1024 | 2048
}

export const QUALITY_PRESETS: Record<Quality, Preset> = {
  low: { pixelRatio: 1, shadows: false, shadowMap: 512, bloom: false, antialias: false, maxModelTextureSize: 1024 },
  medium: { pixelRatio: 1.25, shadows: true, shadowMap: 1024, bloom: false, antialias: true, maxModelTextureSize: 1024 },
  high: { pixelRatio: 1.75, shadows: true, shadowMap: 2048, bloom: true, antialias: true, maxModelTextureSize: 2048 },
}

type ProbeInfo = {
  rendererString: string
  maxTextureSize: number
  maxRenderbufferSize: number
}

function probeWebGLCapabilities(): ProbeInfo | undefined {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return undefined
  const canvas = document.createElement('canvas')
  if (!canvas || typeof canvas.getContext !== 'function') return undefined
  try {
    const gl = (canvas.getContext('webgl2') || canvas.getContext('webgl')) as WebGLRenderingContext | null
    if (!gl) return undefined
    const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096
    const maxRenderbufferSize = Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)) || 4096
    let rendererString = ''
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info')
    if (debugInfo) {
      rendererString = String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) ?? '')
    }
    if (!rendererString) {
      rendererString = String(gl.getParameter(gl.RENDERER) ?? '')
    }
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return { rendererString, maxTextureSize, maxRenderbufferSize }
  } catch {
    return undefined
  }
}

/** Pick a starting quality from GPU/memory/pointer capability signals; Chromebooks default to medium. */
export function suggestQuality(): Quality {
  const coarse = typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)').matches : false
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }) : undefined
  const cores = nav?.hardwareConcurrency ?? 4
  const deviceMemory = nav?.deviceMemory ?? 4
  const probe = probeWebGLCapabilities()
  const gpu = probe?.rendererString ?? ''

  if (
    /swiftshader|llvmpipe|softpipe|mesa offscreen|microsoft basic render/i.test(gpu) ||
    (probe && (probe.maxTextureSize <= 4096 || probe.maxRenderbufferSize <= 4096)) ||
    deviceMemory <= 2
  ) {
    return 'low'
  }

  const isDedicatedGpu =
    /nvidia|geforce|rtx|gtx|radeon rx|radeon pro|apple m[1-9]|intel arc/i.test(gpu) &&
    !/intel.*(uhd|iris|hd graphics)/i.test(gpu)

  if (coarse || cores <= 4 || deviceMemory <= 6 || !isDedicatedGpu) {
    return 'medium'
  }

  return 'high'
}

export function loadInitialQuality(storage?: StorageAdapter): Quality {
  try {
    const source = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined)
    const stored = source ? source.getItem(QUALITY_STORAGE_KEY) : null
    if (stored === 'low' || stored === 'medium' || stored === 'high') return stored
  } catch {
    // Ignore blocked storage contexts.
  }
  return suggestQuality()
}

export function saveQuality(quality: Quality, storage?: StorageAdapter): void {
  try {
    const target = storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined)
    if (target) target.setItem(QUALITY_STORAGE_KEY, quality)
  } catch {
    // Ignore blocked storage contexts.
  }
}

/**
 * Owns the WebGL renderer, static shadow caching, optional post-processing chain, and resize handling.
 * Scenes call `render(scene, camera)` and `invalidateShadows()` instead of touching EffectComposer directly.
 */
export class Renderer {
  readonly gl: THREE.WebGLRenderer
  private composer?: EffectComposer
  private bloom?: UnrealBloomPass
  private preset: Preset
  private currentQuality: Quality
  private scene?: THREE.Scene
  private lastRenderedScene?: THREE.Scene
  private camera?: THREE.PerspectiveCamera
  private readonly onResize = () => this.resize()

  constructor(readonly canvas: HTMLCanvasElement, quality: Quality) {
    this.currentQuality = quality
    this.preset = QUALITY_PRESETS[quality]
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: this.preset.antialias, powerPreference: 'high-performance' })
    this.gl.outputColorSpace = THREE.SRGBColorSpace
    this.gl.toneMapping = THREE.ACESFilmicToneMapping
    this.gl.toneMappingExposure = 1
    this.gl.shadowMap.type = THREE.PCFShadowMap
    this.gl.shadowMap.autoUpdate = false
    this.applyQuality(quality)
    window.addEventListener('resize', this.onResize)
  }

  get quality(): Quality {
    return this.currentQuality
  }

  get shadowMapSize(): number {
    return this.preset.shadowMap
  }

  get maxModelTextureSize(): 1024 | 2048 {
    return this.preset.maxModelTextureSize
  }

  invalidateShadows(): void {
    this.gl.shadowMap.needsUpdate = true
  }

  applyQuality(quality: Quality): void {
    this.currentQuality = quality
    this.preset = QUALITY_PRESETS[quality]
    this.gl.shadowMap.enabled = this.preset.shadows
    this.gl.shadowMap.needsUpdate = true
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.preset.pixelRatio))
    this.bloom?.dispose()
    this.composer?.dispose()
    this.composer = undefined
    this.bloom = undefined
    this.resize()
  }

  private ensureComposer(scene: THREE.Scene, camera: THREE.PerspectiveCamera): EffectComposer | undefined {
    if (!this.preset.bloom) return undefined
    if (this.composer && this.scene === scene && this.camera === camera) return this.composer
    this.bloom?.dispose()
    this.composer?.dispose()
    this.scene = scene
    this.camera = camera
    const size = this.gl.getSize(new THREE.Vector2())
    this.composer = new EffectComposer(this.gl)
    this.composer.addPass(new RenderPass(scene, camera))
    this.bloom = new UnrealBloomPass(size, 0.45, 0.3, 1.6)
    this.composer.addPass(this.bloom)
    this.composer.addPass(new OutputPass())
    this.composer.setSize(size.x, size.y)
    return this.composer
  }

  resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth
    const h = this.canvas.clientHeight || window.innerHeight
    this.gl.setSize(w, h, false)
    this.composer?.setSize(w, h)
    if (this.camera) {
      this.camera.aspect = w / h
      this.camera.updateProjectionMatrix()
    }
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    if (this.lastRenderedScene !== scene) {
      this.lastRenderedScene = scene
      this.invalidateShadows()
    }
    const w = this.canvas.clientWidth || window.innerWidth
    const h = this.canvas.clientHeight || window.innerHeight
    if (Math.abs(camera.aspect - w / h) > 1e-3) {
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    const composer = this.ensureComposer(scene, camera)
    if (composer) composer.render()
    else this.gl.render(scene, camera)
  }

  dispose(): void {
    window.removeEventListener('resize', this.onResize)
    this.bloom?.dispose()
    this.composer?.dispose()
    this.composer = undefined
    this.bloom = undefined
    this.gl.dispose()
  }
}
