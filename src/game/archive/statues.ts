import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { createBoxMesh, createRoundedBoxMesh } from './geometry'
import type { ArchiveMaterials } from './materials'
import { AMENHOTEP_STATUE_HEIGHT, STATUE_COURT_YAW } from './types'

export function normalizeStatueTemplate(
  model: THREE.Object3D,
  targetHeight = AMENHOTEP_STATUE_HEIGHT,
): THREE.Group {
  const pivot = new THREE.Group()
  pivot.name = 'Amenhotep III normalized pivot'
  pivot.add(model)
  // Raw GLTF model faces +Z; rotate 180 deg around Y so local forward matches the court's -Z axis.
  pivot.rotation.y = Math.PI
  pivot.updateMatrixWorld(true)

  const rawBounds = new THREE.Box3().setFromObject(pivot)
  const rawSize = rawBounds.getSize(new THREE.Vector3())
  const scale = targetHeight / Math.max(rawSize.y, 0.001)
  pivot.scale.setScalar(scale)
  pivot.updateMatrixWorld(true)

  const scaledBounds = new THREE.Box3().setFromObject(pivot)
  const center = scaledBounds.getCenter(new THREE.Vector3())
  pivot.position.set(-center.x, -scaledBounds.min.y, -center.z)
  pivot.updateMatrixWorld(true)

  pivot.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (mesh.isMesh) {
      mesh.castShadow = true
      mesh.receiveShadow = true
    }
  })

  const template = new THREE.Group()
  template.name = 'Amenhotep III statue template'
  template.add(pivot)
  template.updateMatrixWorld(true)
  return template
}

export function makeFallbackStatue(mats: ArchiveMaterials): THREE.Group {
  const group = new THREE.Group()
  group.name = 'Seated royal statue'
  group.add(createRoundedBoxMesh(2.56, 0.34, 1.84, 0.08, mats.sandstoneDark).translateY(0.18))
  group.add(createRoundedBoxMesh(2.35, 2.7, 1.65, 0.13, mats.sandstoneLight).translateY(1.65).translateZ(0.08))
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.94, 2.05, 16), mats.sandstone)
  torso.position.set(0, 3.15, -0.12)
  torso.castShadow = true
  group.add(torso)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.64, 18, 12), mats.sandstoneLight)
  head.scale.set(0.9, 1.18, 0.9)
  head.position.set(0, 4.55, -0.12)
  head.castShadow = true
  group.add(head)
  const nemes = new THREE.Mesh(new THREE.ConeGeometry(1.12, 1.75, 4), mats.sandstoneLight)
  nemes.scale.set(0.98, 1, 0.72)
  nemes.position.set(0, 4.55, 0.04)
  nemes.rotation.y = Math.PI / 4
  group.add(nemes)
  for (let i = 0; i < 5; i += 1) {
    group.add(createBoxMesh(1.44 - i * 0.12, 0.065, 0.04, 0, 4.0 + i * 0.23, -0.82 + i * 0.03, mats.lapis, false, false))
  }
  const beard = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.52, 6), mats.bronze)
  beard.position.set(0, 4.0, -0.68)
  beard.rotation.x = -Math.PI / 2
  group.add(beard)
  for (const side of [-1, 1]) {
    const arm = createRoundedBoxMesh(0.35, 1.65, 0.38, 0.1, mats.sandstone)
    arm.position.set(side * 0.92, 2.95, -0.25)
    arm.rotation.z = side * -0.1
    group.add(arm)
    group.add(new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 8), mats.sandstoneLight)).position.set(side * 0.91, 2.27, -0.9)
    const leg = createRoundedBoxMesh(0.62, 1.4, 0.68, 0.11, mats.sandstoneLight)
    leg.position.set(side * 0.42, 1.5, -0.86)
    group.add(leg)
    group.add(createRoundedBoxMesh(0.72, 0.22, 1.15, 0.06, mats.sandstone).translateX(side * 0.42).translateY(0.76).translateZ(-1.05))
    group.add(createBoxMesh(0.16, 1.1, 0.08, side * 1.37, 2.4, 0.18, mats.lapis, false, false))
  }
  return group
}

export async function loadAmenhotepStatues(
  statueGroup: THREE.Group,
  mats: ArchiveMaterials,
  textureSize: 1024 | 2048,
  onReady?: () => void,
): Promise<void> {
  const origin = typeof window !== 'undefined' ? window.location?.href : undefined
  if (!origin || !/^https?:/.test(origin)) return

  const baseUrl = new URL(import.meta.env.BASE_URL, origin)
  const modelUrl = new URL('models/amenhotep-iii/scene.gltf', baseUrl).href
  const texVariant = `Texture_0_baseColor_${textureSize}.jpeg`
  const manager = new THREE.LoadingManager()
  manager.setURLModifier(url => url.replace(/Texture_0_baseColor(?:_\d+)?\.jpeg$/i, texVariant))
  const loader = new GLTFLoader(manager)

  await new Promise<void>((resolve) => {
    loader.load(
      modelUrl,
      (gltf) => {
        const template = normalizeStatueTemplate(gltf.scene, AMENHOTEP_STATUE_HEIGHT)

        const statueA = template.clone()
        statueA.name = 'Amenhotep III statue A'
        statueA.position.set(-12.2, -0.05, 1.4)
        statueA.rotation.y = STATUE_COURT_YAW

        const statueB = template.clone()
        statueB.name = 'Amenhotep III statue B'
        statueB.position.set(-12.2, -0.05, -7.2)
        statueB.rotation.y = STATUE_COURT_YAW
        statueB.scale.setScalar(0.92)

        statueGroup.clear()
        statueGroup.add(statueA, statueB)
        onReady?.()
        resolve()
      },
      undefined,
      (error) => {
        console.error('GLTFLoader error loading Amenhotep III statue:', error)
        const fallbackA = makeFallbackStatue(mats)
        fallbackA.position.set(-12.2, 0, 1.4)
        fallbackA.rotation.y = STATUE_COURT_YAW

        const fallbackB = makeFallbackStatue(mats)
        fallbackB.position.set(-12.2, 0, -7.2)
        fallbackB.rotation.y = STATUE_COURT_YAW
        fallbackB.scale.setScalar(0.92)

        statueGroup.clear()
        statueGroup.add(fallbackA, fallbackB)
        onReady?.()
        resolve()
      },
    )
  })
}

export function swapStatueTextureVariant(statueGroup: THREE.Group | undefined, targetSize: 1024 | 2048): void {
  if (!statueGroup) return
  const origin = typeof window !== 'undefined' ? window.location?.href : undefined
  if (!origin || !/^https?:/.test(origin)) return
  const texUrl = new URL(
    `models/amenhotep-iii/textures/Texture_0_baseColor_${targetSize}.jpeg`,
    new URL(import.meta.env.BASE_URL, origin),
  ).href
  const loader = new THREE.TextureLoader()
  loader.load(texUrl, (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace
    tex.flipY = false
    const oldMaps = new Set<THREE.Texture>()
    statueGroup.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const mat of mats) {
        const std = mat as THREE.MeshStandardMaterial
        if (std && std.map && std.map !== tex) {
          oldMaps.add(std.map)
          std.map = tex
          std.needsUpdate = true
        }
      }
    })
    for (const old of oldMaps) old.dispose()
  })
}
