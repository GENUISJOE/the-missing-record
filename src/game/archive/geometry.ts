import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export function createBoxMesh(
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  castShadow: boolean,
  receiveShadow: boolean,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material)
  mesh.position.set(x, y, z)
  mesh.castShadow = castShadow
  mesh.receiveShadow = receiveShadow
  return mesh
}

export function createRoundedBoxMesh(
  width: number,
  height: number,
  depth: number,
  radius: number,
  material: THREE.Material,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(width, height, depth, 2, radius), material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

export function mergeStaticGroup(
  group: THREE.Group,
  skipPredicate?: (obj: THREE.Object3D) => boolean,
  disposeSources = true,
): THREE.Group {
  group.updateMatrixWorld(true)
  const groupInv = group.matrixWorld.clone().invert()
  const isSkipped = (obj: THREE.Object3D): boolean => {
    if (!skipPredicate) return false
    let cur: THREE.Object3D | null = obj
    while (cur) {
      if (skipPredicate(cur)) return true
      if (cur === group) break
      cur = cur.parent
    }
    return false
  }

  type Bucket = {
    material: THREE.Material
    castShadow: boolean
    receiveShadow: boolean
    geos: THREE.BufferGeometry[]
  }
  const buckets = new Map<string, Bucket>()
  const toRemove: THREE.Mesh[] = []
  const sourceGeos = new Set<THREE.BufferGeometry>()
  const relMatrix = new THREE.Matrix4()

  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh || Array.isArray(mesh.material) || isSkipped(mesh)) return
    const key = `${mesh.material.uuid}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}`
    let bucket = buckets.get(key)
    if (!bucket) {
      bucket = {
        material: mesh.material,
        castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow,
        geos: [],
      }
      buckets.set(key, bucket)
    }

    const baseGeo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
    if (!baseGeo.getAttribute('normal')) baseGeo.computeVertexNormals()
    const pos = baseGeo.getAttribute('position')
    if (!baseGeo.getAttribute('uv')) {
      baseGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2))
    }
    for (const attrName of Object.keys(baseGeo.attributes)) {
      if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
        baseGeo.deleteAttribute(attrName)
      }
    }
    relMatrix.multiplyMatrices(groupInv, mesh.matrixWorld)
    baseGeo.applyMatrix4(relMatrix)
    bucket.geos.push(baseGeo)
    toRemove.push(mesh)
    sourceGeos.add(mesh.geometry)
  })

  for (const mesh of toRemove) {
    mesh.parent?.remove(mesh)
  }
  if (disposeSources) {
    for (const geo of sourceGeos) geo.dispose()
  }

  const pruneEmpty = (node: THREE.Object3D) => {
    for (const child of [...node.children]) {
      pruneEmpty(child)
      if (child instanceof THREE.Group && child.children.length === 0 && !isSkipped(child)) {
        node.remove(child)
      }
    }
  }
  pruneEmpty(group)

  let bucketIndex = 0
  for (const bucket of buckets.values()) {
    const mergedGeo = mergeGeometries(bucket.geos, false)
    for (const g of bucket.geos) g.dispose()
    if (!mergedGeo) continue
    const mergedMesh = new THREE.Mesh(mergedGeo, bucket.material)
    mergedMesh.name = `${group.name || 'Static'} (${bucketIndex})`
    mergedMesh.castShadow = bucket.castShadow
    mergedMesh.receiveShadow = bucket.receiveShadow
    group.add(mergedMesh)
    bucketIndex += 1
  }

  return group
}
