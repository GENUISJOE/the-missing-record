import * as THREE from 'three'
import { ARCHIVE_ROOM_BOUNDS, type BoxCollider } from './types'

import type { WorldBounds } from '../worlds/types'

export type CameraBounds = { minX: number; maxX: number; minZ: number; maxZ: number }

export function resolveCircleBoxCollisions(
  pos: { x: number; z: number },
  radius: number,
  colliders: readonly BoxCollider[],
  bounds: WorldBounds = ARCHIVE_ROOM_BOUNDS,
  playerY?: number,
): void {
  for (let pass = 0; pass < 4; pass += 1) {
    let moved = false
    for (const box of colliders) {
      if (box.active === false) continue
      if (playerY !== undefined) {
        if (box.maxY !== undefined && playerY + 0.25 >= box.maxY) continue
        if (box.minY !== undefined && playerY + 1.68 <= box.minY) continue
      }
      const dx = pos.x - box.x
      const dz = pos.z - box.z
      const lx = dx * box.cos - dz * box.sin
      const lz = dx * box.sin + dz * box.cos
      const clx = THREE.MathUtils.clamp(lx, -box.hx, box.hx)
      const clz = THREE.MathUtils.clamp(lz, -box.hz, box.hz)
      const ox = lx - clx
      const oz = lz - clz
      const distSq = ox * ox + oz * oz
      if (distSq >= radius * radius) continue

      let pushLocalX = 0
      let pushLocalZ = 0
      if (distSq > 1e-10) {
        const dist = Math.sqrt(distSq)
        const push = radius - dist
        pushLocalX = (ox / dist) * push
        pushLocalZ = (oz / dist) * push
      } else {
        const penX = box.hx - Math.abs(lx)
        const penZ = box.hz - Math.abs(lz)
        if (penX < penZ) pushLocalX = (lx >= 0 ? 1 : -1) * (penX + radius)
        else pushLocalZ = (lz >= 0 ? 1 : -1) * (penZ + radius)
      }

      pos.x += pushLocalX * box.cos + pushLocalZ * box.sin
      pos.z += -pushLocalX * box.sin + pushLocalZ * box.cos
      moved = true
    }

    const activePassage = bounds.passages?.find(
      passage => pos.x >= passage.minX && pos.x <= passage.maxX && pos.z <= passage.maxZ,
    )
    const minX = activePassage && pos.z < bounds.minZ ? activePassage.minX : bounds.minX
    const maxX = activePassage && pos.z < bounds.minZ ? activePassage.maxX : bounds.maxX
    const minZ = activePassage ? Math.min(bounds.minZ, activePassage.minZ) : bounds.minZ

    const clampedX = THREE.MathUtils.clamp(pos.x, minX, maxX)
    const clampedZ = THREE.MathUtils.clamp(pos.z, minZ, bounds.maxZ)
    if (clampedX !== pos.x || clampedZ !== pos.z) {
      pos.x = clampedX
      pos.z = clampedZ
      moved = true
    }

    if (!moved) break
  }
}

function intersectRayBoxSlab(
  originX: number,
  originZ: number,
  dirX: number,
  dirZ: number,
  halfX: number,
  halfZ: number,
  maxT: number,
): { hit: boolean; tMin: number } {
  let tMin = 0
  let tMax = maxT
  const axes: Array<[number, number, number]> = [
    [originX, dirX, halfX],
    [originZ, dirZ, halfZ],
  ]
  for (const [o, d, h] of axes) {
    if (Math.abs(d) < 1e-8) {
      if (o < -h || o > h) return { hit: false, tMin: 0 }
    } else {
      let s0 = (-h - o) / d
      let s1 = (h - o) / d
      if (s0 > s1) {
        const tmp = s0
        s0 = s1
        s1 = tmp
      }
      tMin = Math.max(tMin, s0)
      tMax = Math.min(tMax, s1)
      if (tMin > tMax) return { hit: false, tMin: 0 }
    }
  }
  return { hit: true, tMin }
}

export function computeCameraArmFraction(
  originX: number,
  originZ: number,
  armX: number,
  armZ: number,
  colliders: readonly BoxCollider[],
  margin = 0.24,
  cameraBounds?: CameraBounds,
  playerY?: number,
): number {
  const bounds = cameraBounds ?? {
    minX: -22.2,
    maxX: 22.2,
    minZ: -13.6,
    maxZ: Math.abs(originX) < 5.4 ? 14.55 : 13.75,
  }
  let t = 1
  let colliderClamped = false
  if (originX + armX < bounds.minX && armX < -1e-4) t = Math.min(t, (bounds.minX - originX) / armX)
  if (originX + armX > bounds.maxX && armX > 1e-4) t = Math.min(t, (bounds.maxX - originX) / armX)
  if (originZ + armZ < bounds.minZ && armZ < -1e-4) t = Math.min(t, (bounds.minZ - originZ) / armZ)
  if (originZ + armZ > bounds.maxZ && armZ > 1e-4) t = Math.min(t, (bounds.maxZ - originZ) / armZ)

  for (const box of colliders) {
    if (box.active === false) continue
    if (playerY !== undefined) {
      if (box.maxY !== undefined && playerY + 1.6 >= box.maxY) continue
      if (box.minY !== undefined && playerY + 1.6 <= box.minY) continue
    }
    const dx = originX - box.x
    const dz = originZ - box.z
    const lx0 = dx * box.cos - dz * box.sin
    const lz0 = dx * box.sin + dz * box.cos
    const dax = armX * box.cos - armZ * box.sin
    const daz = armX * box.sin + armZ * box.cos
    const hx = box.hx + margin
    const hz = box.hz + margin

    const expanded = intersectRayBoxSlab(lx0, lz0, dax, daz, hx, hz, t)
    if (!expanded.hit) continue

    if (expanded.tMin > 0.02 && expanded.tMin < t) {
      t = Math.max(0.04, expanded.tMin - 0.02)
      colliderClamped = true
    } else if (expanded.tMin <= 0.02) {
      // Player is inside the expanded camera margin: test the solid unexpanded face so
      // turning toward a wall clamps the camera in front of it instead of passing inside,
      // while backing away into open space leaves t untouched.
      const solid = intersectRayBoxSlab(lx0, lz0, dax, daz, box.hx, box.hz, t)
      if (solid.hit && solid.tMin > 0 && solid.tMin < t) {
        t = Math.max(0.04, solid.tMin - 0.02)
        colliderClamped = true
      }
    }
  }

  return THREE.MathUtils.clamp(t, colliderClamped ? 0.04 : 0.22, 1)
}
