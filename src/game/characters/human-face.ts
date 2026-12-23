import * as THREE from 'three'

export type HumanFaceMaterials = {
  skin: THREE.Material
  eyeWhite: THREE.Material
  dark: THREE.Material
  lip: THREE.Material
}

type FaceInstance = {
  position: readonly [number, number, number]
  scale: readonly [number, number, number]
  rotationZ?: number
}

/**
 * Shared, low-cost face details for the game's stylized historical NPCs.
 * Local +Z is the front of the head, matching the Economy and Kingdom rigs.
 * Instancing keeps paired features to a single draw call per feature.
 */
export function buildHumanFaceDetails(materials: HumanFaceMaterials): THREE.Group {
  const face = new THREE.Group()
  face.name = 'Human face details'

  const addInstances = (
    name: string,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    transforms: readonly FaceInstance[],
  ): THREE.InstancedMesh => {
    const mesh = new THREE.InstancedMesh(geometry, material, transforms.length)
    mesh.name = name
    mesh.castShadow = false
    mesh.receiveShadow = false
    mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage)

    const dummy = new THREE.Object3D()
    transforms.forEach((transform, index) => {
      dummy.position.set(...transform.position)
      dummy.rotation.set(0, 0, transform.rotationZ ?? 0)
      dummy.scale.set(...transform.scale)
      dummy.updateMatrix()
      mesh.setMatrixAt(index, dummy.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
    face.add(mesh)
    return mesh
  }

  const paired = (x: number, y: number, z: number, sx: number, sy: number, sz: number): FaceInstance[] => [
    { position: [-x, y, z], scale: [sx, sy, sz] },
    { position: [x, y, z], scale: [sx, sy, sz] },
  ]

  // Smaller warm-ivory eyes sit slightly into the face rather than reading as bright round beads.
  addInstances(
    'Face eyes',
    new THREE.SphereGeometry(1, 12, 8),
    materials.eyeWhite,
    paired(0.047, 0.135, 0.138, 0.023, 0.0125, 0.008),
  )
  addInstances(
    'Face pupils',
    new THREE.SphereGeometry(1, 10, 8),
    materials.dark,
    paired(0.047, 0.132, 0.146, 0.0055, 0.008, 0.005),
  )

  // Soft skin-toned lids tuck the edges of the sclera into the head and soften the stare.
  addInstances(
    'Face upper eyelids',
    new THREE.CapsuleGeometry(0.0028, 0.024, 2, 6),
    materials.skin,
    [
      { position: [-0.047, 0.144, 0.147], scale: [1, 1, 1], rotationZ: Math.PI / 2 - 0.06 },
      { position: [0.047, 0.144, 0.147], scale: [1, 1, 1], rotationZ: Math.PI / 2 + 0.06 },
    ],
  )
  addInstances(
    'Face lower eyelids',
    new THREE.CapsuleGeometry(0.0018, 0.018, 2, 6),
    materials.skin,
    [
      { position: [-0.047, 0.125, 0.146], scale: [1, 1, 1], rotationZ: Math.PI / 2 + 0.04 },
      { position: [0.047, 0.125, 0.146], scale: [1, 1, 1], rotationZ: Math.PI / 2 - 0.04 },
    ],
  )

  // Brows are narrow and gently angled, avoiding the permanently startled expression.
  addInstances(
    'Face brows',
    new THREE.CapsuleGeometry(0.0035, 0.024, 2, 6),
    materials.dark,
    [
      { position: [-0.047, 0.168, 0.133], scale: [1, 1, 1], rotationZ: Math.PI / 2 - 0.08 },
      { position: [0.047, 0.168, 0.133], scale: [1, 1, 1], rotationZ: Math.PI / 2 + 0.08 },
    ],
  )

  // Ears and nose use the character's own skin material for a coherent sculpted look.
  addInstances(
    'Face ears',
    new THREE.SphereGeometry(1, 10, 8),
    materials.skin,
    paired(0.132, 0.075, 0.008, 0.014, 0.025, 0.014),
  )

  const nose = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), materials.skin)
  nose.name = 'Face nose'
  nose.position.set(0, 0.092, 0.145)
  nose.scale.set(0.013, 0.022, 0.015)
  nose.castShadow = false
  nose.receiveShadow = false
  face.add(nose)

  // A subtle curved mouth adds expression while staying legible at gameplay camera distance.
  const mouthCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.030, 0.050, 0.141),
    new THREE.Vector3(-0.014, 0.045, 0.148),
    new THREE.Vector3(0, 0.044, 0.150),
    new THREE.Vector3(0.014, 0.045, 0.148),
    new THREE.Vector3(0.030, 0.050, 0.141),
  ])
  const mouth = new THREE.Mesh(new THREE.TubeGeometry(mouthCurve, 8, 0.0028, 4, false), materials.lip)
  mouth.name = 'Face mouth'
  mouth.castShadow = false
  mouth.receiveShadow = false
  face.add(mouth)

  return face
}
