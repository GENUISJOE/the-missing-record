import * as THREE from 'three'
import { afterAll, describe, expect, it } from 'vitest'
import { buildFishBasket, createEconomyVisualResources } from '../src/game/worlds/economy-visuals'

const resources = createEconomyVisualResources(1)

afterAll(() => resources.dispose())

describe('ECONOMY fish basket readability', () => {
  it('shows three distinct fish with bodies, tails, snouts, dorsal fins, and eyes', () => {
    const basket = buildFishBasket(resources, 0.42, 0.36)

    expect(basket.name).toBe('fish-filled wicker basket')
    const fish = basket.children.filter(child => child.name.startsWith('basket fish '))
    expect(fish).toHaveLength(3)

    const bodies: THREE.Mesh[] = []
    for (let index = 1; index <= 3; index += 1) {
      const prefix = `basket fish ${index}`
      const fishObj = basket.getObjectByName(prefix)!
      expect(fishObj.position.y).toBeGreaterThanOrEqual(0.36 * 0.85)
      const body = basket.getObjectByName(`${prefix} body`) as THREE.Mesh | undefined
      expect(body, `${prefix} body`).toBeDefined()
      expect(body!.scale.x).toBeGreaterThan(body!.scale.z * 1.5)
      bodies.push(body!)
      expect(basket.getObjectByName(`${prefix} tail`), `${prefix} tail`).toBeDefined()
      expect(basket.getObjectByName(`${prefix} snout`), `${prefix} snout`).toBeDefined()
      expect(basket.getObjectByName(`${prefix} dorsal fin`), `${prefix} dorsal fin`).toBeDefined()
      expect(basket.getObjectByName(`${prefix} pectoral fin`), `${prefix} pectoral fin`).toBeDefined()
      expect(basket.getObjectByName(`${prefix} lower fin`), `${prefix} lower fin`).toBeDefined()
      expect(basket.getObjectByName(`${prefix} anal fin`), `${prefix} anal fin`).toBeDefined()
      expect(basket.getObjectByName(`${prefix} gill ridge`), `${prefix} gill ridge`).toBeDefined()
      expect(basket.getObjectByName(`${prefix} eye`), `${prefix} eye`).toBeDefined()
      expect(basket.getObjectByName(`${prefix} eye ring`), `${prefix} eye ring`).toBeDefined()
    }

    // Outward-facing triangle winding (positive signed volume) prevents inside-out fish bodies.
    const a = new THREE.Vector3()
    const b = new THREE.Vector3()
    const c = new THREE.Vector3()
    const cross = new THREE.Vector3()
    for (const body of bodies) {
      const geo = body.geometry
      const pos = geo.getAttribute('position')
      const idx = geo.getIndex()
      expect(idx, `${body.name} index`).not.toBeNull()
      let signedVolume = 0
      for (let i = 0; i < idx!.count; i += 3) {
        a.fromBufferAttribute(pos, idx!.getX(i))
        b.fromBufferAttribute(pos, idx!.getX(i + 1))
        c.fromBufferAttribute(pos, idx!.getX(i + 2))
        cross.crossVectors(b, c)
        signedVolume += a.dot(cross) / 6
      }
      expect(signedVolume, `${body.name} outward winding`).toBeGreaterThan(0)
    }

    // Subtle coloration variation across the three market fish
    expect(new Set(bodies.map(b => b.material)).size).toBe(3)
    let tris = 0
    basket.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const idx = obj.geometry.getIndex()
        tris += idx ? idx.count / 3 : (obj.geometry.getAttribute('position')?.count ?? 0) / 3
      }
    })
    expect(tris).toBeLessThan(8000)
  })
})
