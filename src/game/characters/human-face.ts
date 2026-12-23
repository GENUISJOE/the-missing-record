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

  // Natural almond eyes seated snugly into the orbital plane (never bulging white spheres).
  addInstances(
    'Face eyes',
    new THREE.SphereGeometry(1, 12, 8),
    materials.eyeWhite,
    paired(0.044, 0.134, 0.129, 0.020, 0.0092, 0.0052),
  )
  // Warm dark-brown iris disc adds depth so eyes do not read as tiny black pinhole dots.
  const irisMat = new THREE.MeshStandardMaterial({ color: '#3b2618', roughness: 0.25, metalness: 0.04 })
  addInstances(
    'Face irises',
    new THREE.SphereGeometry(1, 10, 8),
    irisMat,
    paired(0.044, 0.133, 0.1338, 0.0076, 0.0076, 0.0028),
  )
  addInstances(
    'Face pupils',
    new THREE.SphereGeometry(1, 10, 8),
    materials.dark,
    paired(0.044, 0.133, 0.1355, 0.0040, 0.0042, 0.0020),
  )

  // Soft skin-toned upper & lower eyelids framing the almond opening cleanly.
  addInstances(
    'Face upper eyelids',
    new THREE.CapsuleGeometry(0.0032, 0.022, 2, 6),
    materials.skin,
    [
      { position: [-0.044, 0.1415, 0.135], scale: [1, 1, 0.85], rotationZ: Math.PI / 2 - 0.06 },
      { position: [0.044, 0.1415, 0.135], scale: [1, 1, 0.85], rotationZ: Math.PI / 2 + 0.06 },
    ],
  )
  addInstances(
    'Face lower eyelids',
    new THREE.CapsuleGeometry(0.0020, 0.018, 2, 6),
    materials.skin,
    [
      { position: [-0.044, 0.126, 0.1345], scale: [1, 1, 0.8], rotationZ: Math.PI / 2 + 0.04 },
      { position: [0.044, 0.126, 0.1345], scale: [1, 1, 0.8], rotationZ: Math.PI / 2 - 0.04 },
    ],
  )

  // Subtle dark lash lines tucked smoothly along the top eye rim.
  addInstances(
    'Face lash lines',
    new THREE.CapsuleGeometry(0.0014, 0.020, 2, 6),
    materials.dark,
    [
      { position: [-0.044, 0.1398, 0.1365], scale: [1, 1, 0.7], rotationZ: Math.PI / 2 - 0.06 },
      { position: [0.044, 0.1398, 0.1365], scale: [1, 1, 0.7], rotationZ: Math.PI / 2 + 0.06 },
    ],
  )

  // Natural arched eyebrows positioned cleanly OUTSIDE the brow ridge (no skull clipping dashes!).
  const addBrow = (sx: -1 | 1) => {
    const browCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * 0.020, 0.158, 0.137),
      new THREE.Vector3(sx * 0.044, 0.164, 0.136),
      new THREE.Vector3(sx * 0.068, 0.156, 0.123),
    ])
    const brow = new THREE.Mesh(new THREE.TubeGeometry(browCurve, 8, 0.0034, 5, false), materials.dark)
    brow.name = sx < 0 ? 'Face left brow' : 'Face right brow'
    brow.castShadow = false
    brow.receiveShadow = false
    face.add(brow)
  }
  addBrow(-1)
  addBrow(1)
  // Keep named instanced brows anchor object for compatibility if inspected by name
  const browGroup = new THREE.Group()
  browGroup.name = 'Face brows'
  face.add(browGroup)

  // Ears and nose use the character's own skin material for a coherent sculpted look.
  addInstances(
    'Face ears',
    new THREE.SphereGeometry(1, 10, 8),
    materials.skin,
    paired(0.126, 0.088, 0.008, 0.013, 0.024, 0.013),
  )

  const nose = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), materials.skin)
  nose.name = 'Face nose'
  nose.position.set(0, 0.094, 0.142)
  nose.scale.set(0.013, 0.018, 0.014)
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
