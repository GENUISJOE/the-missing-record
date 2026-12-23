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

    for (let index = 1; index <= 3; index += 1) {
      const prefix = `basket fish ${index}`
      const body = basket.getObjectByName(`${prefix} body`) as THREE.Mesh | undefined
      expect(body, `${prefix} body`).toBeDefined()
      expect(body!.scale.x).toBeGreaterThan(body!.scale.z * 1.5)
      expect(basket.getObjectByName(`${prefix} tail`), `${prefix} tail`).toBeDefined()
      expect(basket.getObjectByName(`${prefix} snout`), `${prefix} snout`).toBeDefined()
      expect(basket.getObjectByName(`${prefix} dorsal fin`), `${prefix} dorsal fin`).toBeDefined()
      expect(basket.getObjectByName(`${prefix} eye`), `${prefix} eye`).toBeDefined()
    }
  })
})
