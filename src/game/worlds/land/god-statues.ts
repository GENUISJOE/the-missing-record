import * as THREE from 'three'
import { normalizeModelTemplate, parseGlbFromUrl } from '../../archive/statues'

export type GodStatueId = 'isis' | 'hathor' | 'osiris'

export type GodStatuePlacement = {
  id: GodStatueId
  title: string
  modelPath: string
  fallbackUrl: string
  x: number
  topY: number
  z: number
  yaw: number
  localYawOffset: number
  targetHeight: number
  maxFootprintX: number
  maxFootprintZ: number
  license: string
  author: string
  sourceUrl: string
}

export type GodStatueDiagnostic = {
  id: GodStatueId
  modelPath: string
  loadedUrl: string | null
  meshCount: number
  vertexCount: number
  triangleCount: number
  hasTexture: boolean
  materials: string[]
  status: 'loaded' | 'skipped-headless' | 'failed'
}

export type LoadedGodStatuesReport = {
  loadedIds: GodStatueId[]
  failedIds: GodStatueId[]
  details: GodStatueDiagnostic[]
}

export const GOD_STATUE_PLACEMENTS: ReadonlyArray<GodStatuePlacement> = [
  {
    id: 'isis',
    title: 'الإلهة إيزيس',
    modelPath: 'models/egyptian-gods/isis/goddess_isis_c._664_bce_-_30_ce.glb',
    fallbackUrl:
      'https://raw.githubusercontent.com/GENUISJOE/the-missing-record/main/public/models/egyptian-gods/isis/goddess_isis_c._664_bce_-_30_ce.glb',
    x: -8.8,
    topY: 1.29,
    z: -31.5,
    yaw: 0,
    // Verified +Z front rotated +PI/2 around Y -> faces East (+X) into the Hypostyle central aisle
    localYawOffset: Math.PI / 2,
    targetHeight: 2.35,
    maxFootprintX: 1.45,
    maxFootprintZ: 1.55,
    license: 'CC0 1.0 Public Domain',
    author: 'Minneapolis Institute of Art',
    sourceUrl: 'https://sketchfab.com/3d-models/goddess-isis-c-664-bce-30-ce-8cd1f63c87a143c7b6c8cda8cf6b644f',
  },
  {
    id: 'hathor',
    title: 'الإلهة حتحور',
    modelPath: 'models/egyptian-gods/hathor/hathor_-_louvre.glb',
    fallbackUrl:
      'https://raw.githubusercontent.com/GENUISJOE/the-missing-record/main/public/models/egyptian-gods/hathor/hathor_-_louvre.glb',
    x: 8.8,
    topY: 1.45,
    z: -31.5,
    yaw: 0,
    // Verified +Z front rotated -PI/2 around Y -> faces West (-X) into the Hypostyle central aisle
    localYawOffset: -Math.PI / 2,
    targetHeight: 2.35,
    maxFootprintX: 1.45,
    maxFootprintZ: 1.55,
    license: 'CC BY-NC 4.0 (non-commercial)',
    author: 'Benoît Rogez',
    sourceUrl: 'https://sketchfab.com/3d-models/hathor-louvre-a505b256da1b42f8a02cdc0f72338264',
  },
  {
    id: 'osiris',
    title: 'الإله أوزوريس',
    modelPath: 'models/egyptian-gods/osiris/source/poly.glb',
    fallbackUrl:
      'https://raw.githubusercontent.com/GENUISJOE/the-missing-record/main/public/models/egyptian-gods/osiris/source/poly.glb',
    x: 0,
    topY: 1.15,
    z: -51.8,
    yaw: 0,
    // Verified -Z front rotated PI around Y -> faces South (+Z) toward the sanctuary entrance
    localYawOffset: Math.PI,
    targetHeight: 2.65,
    maxFootprintX: 1.75,
    maxFootprintZ: 1.55,
    license: 'CC BY-NC-SA 4.0 (non-commercial; study purposes only)',
    author: 'Peter Der Manuelian (created with Polycam)',
    sourceUrl: 'https://sketchfab.com/3d-models/statue-of-osiris-acd3ca25a6804e8e8f7512116beea29b',
  },
] as const

function inspectAndCalibrateGodModel(root: THREE.Object3D): {
  meshCount: number
  vertexCount: number
  triangleCount: number
  hasTexture: boolean
  materials: string[]
} {
  let meshCount = 0
  let vertexCount = 0
  let triangleCount = 0
  let hasTexture = false
  const materials = new Set<string>()

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh) return
    meshCount += 1
    const pos = mesh.geometry?.attributes?.position
    if (pos) {
      vertexCount += pos.count
      triangleCount += Math.round((mesh.geometry.index ? mesh.geometry.index.count : pos.count) / 3)
    }

    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const mat of list) {
      if (!mat) continue
      materials.add(mat.type)
      const std = mat as THREE.MeshStandardMaterial
      if (std.map) hasTexture = true
      // Soften heavy baked ambient occlusion on photogrammetry scans so carved stone details read clearly without recoloring albedo
      if (std.aoMap && typeof std.aoMapIntensity === 'number') {
        std.aoMapIntensity = Math.min(std.aoMapIntensity, 0.55)
      }
      mat.needsUpdate = true
    }
  })

  return {
    meshCount,
    vertexCount,
    triangleCount,
    hasTexture,
    materials: [...materials],
  }
}

export async function loadGodStatues(
  shrinesGroup: THREE.Group,
  maxTextureSize: 1024 | 2048,
  enableShadows: boolean,
  isStale: () => boolean,
): Promise<LoadedGodStatuesReport> {
  const report: LoadedGodStatuesReport = {
    loadedIds: [],
    failedIds: [],
    details: [],
  }

  const origin = typeof window !== 'undefined' ? window.location?.href : undefined
  if (!origin || !/^https?:/.test(origin)) {
    for (const p of GOD_STATUE_PLACEMENTS) {
      report.details.push({
        id: p.id,
        modelPath: p.modelPath,
        loadedUrl: null,
        meshCount: 0,
        vertexCount: 0,
        triangleCount: 0,
        hasTexture: false,
        materials: [],
        status: 'skipped-headless',
      })
    }
    return report
  }

  const baseUrl = new URL(import.meta.env.BASE_URL, origin)

  await Promise.all(
    GOD_STATUE_PLACEMENTS.map(async (placement) => {
      const candidates = [new URL(placement.modelPath, baseUrl).href, placement.fallbackUrl]
      let rawScene: THREE.Group | null = null
      let loadedUrl: string | null = null

      for (const candidateUrl of candidates) {
        try {
          rawScene = await parseGlbFromUrl(candidateUrl, maxTextureSize)
          if (rawScene) {
            loadedUrl = candidateUrl
            break
          }
        } catch {
          // Try fallback URL next
        }
      }

      if (isStale()) return

      if (!rawScene) {
        report.failedIds.push(placement.id)
        report.details.push({
          id: placement.id,
          modelPath: placement.modelPath,
          loadedUrl: null,
          meshCount: 0,
          vertexCount: 0,
          triangleCount: 0,
          hasTexture: false,
          materials: [],
          status: 'failed',
        })
        return
      }

      const template = normalizeModelTemplate(rawScene, {
        name: `God statue (${placement.id})`,
        targetHeight: placement.targetHeight,
        localYawOffset: placement.localYawOffset,
        maxFootprintX: placement.maxFootprintX,
        maxFootprintZ: placement.maxFootprintZ,
        castShadow: enableShadows,
        usePreciseVertexBounds: true,
      })

      const stats = inspectAndCalibrateGodModel(template)
      template.position.set(placement.x, placement.topY, placement.z)
      template.rotation.y = placement.yaw
      shrinesGroup.add(template)

      report.loadedIds.push(placement.id)
      report.details.push({
        id: placement.id,
        modelPath: placement.modelPath,
        loadedUrl,
        ...stats,
        status: 'loaded',
      })
    }),
  )

  return report
}

export const JUDGMENT_OSIRIS_PLACEMENT = {
  id: 'osiris-judgment' as const,
  title: 'الإله أوزوريس — قاعة الحساب',
  modelPath: 'models/egyptian-gods/osiris/source/poly.glb',
  fallbackUrl:
    'https://raw.githubusercontent.com/GENUISJOE/the-missing-record/main/public/models/egyptian-gods/osiris/source/poly.glb',
  localYawOffset: Math.PI,
  targetHeight: 2.05,
  maxFootprintX: 1.35,
  maxFootprintZ: 1.25,
  license: 'CC BY-NC-SA 4.0 (non-commercial; study purposes only)',
  author: 'Peter Der Manuelian (created with Polycam)',
  sourceUrl: 'https://sketchfab.com/3d-models/statue-of-osiris-acd3ca25a6804e8e8f7512116beea29b',
}

export async function loadJudgmentOsirisStatue(
  mountGroup: THREE.Group,
  fallbackMesh: THREE.Object3D | undefined,
  maxTextureSize: 1024 | 2048,
  enableShadows: boolean,
  isStale: () => boolean,
): Promise<boolean> {
  const origin = typeof window !== 'undefined' ? window.location?.href : undefined
  if (!origin || !/^https?:/.test(origin)) return false

  const baseUrl = new URL(import.meta.env.BASE_URL, origin)
  const candidates = [new URL(JUDGMENT_OSIRIS_PLACEMENT.modelPath, baseUrl).href, JUDGMENT_OSIRIS_PLACEMENT.fallbackUrl]
  let rawScene: THREE.Group | null = null

  for (const candidateUrl of candidates) {
    try {
      rawScene = await parseGlbFromUrl(candidateUrl, maxTextureSize)
      if (rawScene) break
    } catch {
      // Try next URL
    }
  }

  if (isStale() || !rawScene) return false

  const template = normalizeModelTemplate(rawScene, {
    name: 'Judgment Hall Osiris GLB',
    targetHeight: JUDGMENT_OSIRIS_PLACEMENT.targetHeight,
    localYawOffset: JUDGMENT_OSIRIS_PLACEMENT.localYawOffset,
    maxFootprintX: JUDGMENT_OSIRIS_PLACEMENT.maxFootprintX,
    maxFootprintZ: JUDGMENT_OSIRIS_PLACEMENT.maxFootprintZ,
    castShadow: enableShadows,
    usePreciseVertexBounds: true,
  })
  inspectAndCalibrateGodModel(template)
  mountGroup.add(template)
  if (fallbackMesh) fallbackMesh.visible = false
  return true
}

