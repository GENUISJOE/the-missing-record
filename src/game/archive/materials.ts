import * as THREE from 'three'

export type ArchiveMaterials = {
  sandstone: THREE.MeshStandardMaterial
  sandstoneLight: THREE.MeshStandardMaterial
  sandstoneDark: THREE.MeshStandardMaterial
  basalt: THREE.MeshStandardMaterial
  bronze: THREE.MeshStandardMaterial
  lapis: THREE.MeshStandardMaterial
  gold: THREE.MeshStandardMaterial
  vesselBronze: THREE.MeshStandardMaterial
  vesselBronzeTrim: THREE.MeshStandardMaterial
  vesselGold: THREE.MeshStandardMaterial
  vesselGoldBand: THREE.MeshStandardMaterial
  vesselLapis: THREE.MeshStandardMaterial
  vesselCavity: THREE.MeshStandardMaterial
}

export function createArchiveMaterials(): ArchiveMaterials {
  const bump = makeNoiseTexture(128, 0.52)
  const roughness = makeNoiseTexture(128, 0.82)
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping
  roughness.wrapS = roughness.wrapT = THREE.RepeatWrapping
  bump.repeat.set(5, 5)
  roughness.repeat.set(4, 4)

  const sandstone = new THREE.MeshStandardMaterial({
    color: '#aa7950',
    roughness: 0.94,
    metalness: 0,
    bumpMap: bump,
    bumpScale: 0.12,
    roughnessMap: roughness,
  })
  const sandstoneLight = sandstone.clone()
  sandstoneLight.color.set('#c89b6b')
  sandstoneLight.bumpScale = 0.08
  const sandstoneDark = sandstone.clone()
  sandstoneDark.color.set('#765039')
  sandstoneDark.bumpScale = 0.1

  const vesselEnv = makeWarmTempleEnvTexture()
  const patinaRoughness = makePatinaRoughnessTexture(128)
  const lapisTextures = makeLapisStoneTextures(128)
  const basaltTextures = makeBasaltStoneTextures(128)

  const basalt = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: basaltTextures.colorMap,
    roughness: 0.66,
    metalness: 0.14,
    roughnessMap: basaltTextures.roughnessMap,
    bumpMap: basaltTextures.bumpMap,
    bumpScale: 0.024,
    envMap: vesselEnv,
    envMapIntensity: 0.35,
  })
  const bronze = new THREE.MeshStandardMaterial({ color: '#5f432b', roughness: 0.58, metalness: 0.66 })
  const lapis = new THREE.MeshStandardMaterial({ color: '#31516a', roughness: 0.72, metalness: 0.08 })
  const gold = new THREE.MeshStandardMaterial({ color: '#b9873f', roughness: 0.5, metalness: 0.72 })

  const vesselBronze = new THREE.MeshStandardMaterial({
    color: '#8e6239',
    roughness: 0.42,
    metalness: 0.7,
    roughnessMap: patinaRoughness,
    bumpMap: patinaRoughness,
    bumpScale: 0.025,
    envMap: vesselEnv,
    envMapIntensity: 0.7,
  })
  const vesselBronzeTrim = new THREE.MeshStandardMaterial({
    color: '#a37544',
    roughness: 0.34,
    metalness: 0.76,
    envMap: vesselEnv,
    envMapIntensity: 0.75,
  })
  const vesselGold = new THREE.MeshStandardMaterial({
    color: '#c99746',
    roughness: 0.3,
    metalness: 0.82,
    roughnessMap: patinaRoughness,
    bumpMap: patinaRoughness,
    bumpScale: 0.015,
    envMap: vesselEnv,
    envMapIntensity: 0.85,
  })
  const vesselGoldBand = new THREE.MeshStandardMaterial({
    color: '#9c6e2c',
    roughness: 0.42,
    metalness: 0.74,
    envMap: vesselEnv,
    envMapIntensity: 0.65,
  })
  const vesselLapis = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: lapisTextures.colorMap,
    roughness: 0.64,
    metalness: 0.04,
    bumpMap: lapisTextures.bumpMap,
    bumpScale: 0.02,
  })
  const vesselCavity = new THREE.MeshStandardMaterial({
    color: '#19130f',
    roughness: 0.94,
    metalness: 0.05,
  })

  return {
    sandstone,
    sandstoneLight,
    sandstoneDark,
    basalt,
    bronze,
    lapis,
    gold,
    vesselBronze,
    vesselBronzeTrim,
    vesselGold,
    vesselGoldBand,
    vesselLapis,
    vesselCavity,
  }
}

function makeNoiseTexture(size: number, base: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')!
  const image = context.createImageData(size, size)
  for (let i = 0; i < image.data.length; i += 4) {
    const p = (Math.sin(i * 12.9898) * 43758.5453) % 1
    const value = Math.round(255 * THREE.MathUtils.clamp(base + p * 0.2, 0.1, 0.96))
    image.data[i] = value
    image.data[i + 1] = value
    image.data[i + 2] = value
    image.data[i + 3] = 255
  }
  context.putImageData(image, 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.NoColorSpace
  texture.anisotropy = 4
  return texture
}

function makeBasaltStoneTextures(size: number): {
  colorMap: THREE.CanvasTexture
  bumpMap: THREE.CanvasTexture
  roughnessMap: THREE.CanvasTexture
} {
  const colorCanvas = document.createElement('canvas')
  colorCanvas.width = size
  colorCanvas.height = size
  const colorCtx = colorCanvas.getContext('2d')!
  const colorImg = colorCtx.createImageData(size, size)

  const bumpCanvas = document.createElement('canvas')
  bumpCanvas.width = size
  bumpCanvas.height = size
  const bumpCtx = bumpCanvas.getContext('2d')!
  const bumpImg = bumpCtx.createImageData(size, size)

  const roughCanvas = document.createElement('canvas')
  roughCanvas.width = size
  roughCanvas.height = size
  const roughCtx = roughCanvas.getContext('2d')!
  const roughImg = roughCtx.createImageData(size, size)

  for (let y = 0; y < size; y += 1) {
    const v = y / size
    for (let x = 0; x < size; x += 1) {
      const u = x / size
      const idx = (y * size + x) * 4
      const vein = Math.sin(u * 12 + Math.cos(v * 8) * 1.4) * 0.5 + 0.5
      const grain = Math.abs((Math.sin(x * 17.13 + y * 91.7) * 43758.5453) % 1)
      const baseLum = 34 + vein * 14 + (grain - 0.5) * 12
      const fleck = grain > 0.985 ? 24 : 0
      colorImg.data[idx] = THREE.MathUtils.clamp(Math.round(baseLum + fleck), 24, 96)
      colorImg.data[idx + 1] = THREE.MathUtils.clamp(Math.round(baseLum * 0.94 + fleck * 0.9), 22, 90)
      colorImg.data[idx + 2] = THREE.MathUtils.clamp(Math.round(baseLum * 0.89 + fleck * 0.8), 20, 86)
      colorImg.data[idx + 3] = 255

      const bumpVal = Math.round(255 * THREE.MathUtils.clamp(0.46 + vein * 0.22 + (grain - 0.5) * 0.24, 0.1, 0.95))
      bumpImg.data[idx] = bumpVal
      bumpImg.data[idx + 1] = bumpVal
      bumpImg.data[idx + 2] = bumpVal
      bumpImg.data[idx + 3] = 255

      const roughVal = Math.round(255 * THREE.MathUtils.clamp(0.68 + (0.5 - vein) * 0.14 + (grain - 0.5) * 0.12, 0.45, 0.92))
      roughImg.data[idx] = roughVal
      roughImg.data[idx + 1] = roughVal
      roughImg.data[idx + 2] = roughVal
      roughImg.data[idx + 3] = 255
    }
  }
  colorCtx.putImageData(colorImg, 0, 0)
  bumpCtx.putImageData(bumpImg, 0, 0)
  roughCtx.putImageData(roughImg, 0, 0)

  const colorMap = new THREE.CanvasTexture(colorCanvas)
  colorMap.colorSpace = THREE.SRGBColorSpace
  colorMap.wrapS = colorMap.wrapT = THREE.RepeatWrapping
  colorMap.anisotropy = 4

  const bumpMap = new THREE.CanvasTexture(bumpCanvas)
  bumpMap.colorSpace = THREE.NoColorSpace
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping
  bumpMap.anisotropy = 4

  const roughnessMap = new THREE.CanvasTexture(roughCanvas)
  roughnessMap.colorSpace = THREE.NoColorSpace
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping
  roughnessMap.anisotropy = 4

  return { colorMap, bumpMap, roughnessMap }
}

function makePatinaRoughnessTexture(size: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')!
  const image = context.createImageData(size, size)
  for (let y = 0; y < size; y += 1) {
    const band = Math.sin((y / size) * Math.PI * 18) * 0.06
    for (let x = 0; x < size; x += 1) {
      const idx = (y * size + x) * 4
      const grain = ((Math.sin(x * 19.3 + y * 73.1) * 43758.5453) % 1) * 0.14
      const val = Math.round(255 * THREE.MathUtils.clamp(0.76 + band + grain, 0.5, 0.98))
      image.data[idx] = val
      image.data[idx + 1] = val
      image.data[idx + 2] = val
      image.data[idx + 3] = 255
    }
  }
  context.putImageData(image, 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.NoColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(2, 2)
  texture.anisotropy = 4
  return texture
}

function makeLapisStoneTextures(size: number): { colorMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const colorCanvas = document.createElement('canvas')
  colorCanvas.width = size
  colorCanvas.height = size
  const colorCtx = colorCanvas.getContext('2d')!
  const colorImg = colorCtx.createImageData(size, size)

  const bumpCanvas = document.createElement('canvas')
  bumpCanvas.width = size
  bumpCanvas.height = size
  const bumpCtx = bumpCanvas.getContext('2d')!
  const bumpImg = bumpCtx.createImageData(size, size)

  for (let y = 0; y < size; y += 1) {
    const u = y / size
    for (let x = 0; x < size; x += 1) {
      const v = x / size
      const idx = (y * size + x) * 4
      const wave = Math.sin(u * 14 + Math.cos(v * 9) * 1.6) * 0.5 + 0.5
      const hash = Math.abs((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1)

      let r = 28 + wave * 18
      let g = 58 + wave * 28
      let b = 104 + wave * 34
      if (hash > 0.985) {
        r = 165
        g = 148
        b = 102
      } else if (hash < 0.04) {
        r += 24
        g += 26
        b += 22
      }
      colorImg.data[idx] = Math.min(255, Math.round(r))
      colorImg.data[idx + 1] = Math.min(255, Math.round(g))
      colorImg.data[idx + 2] = Math.min(255, Math.round(b))
      colorImg.data[idx + 3] = 255

      const bumpVal = Math.round(255 * THREE.MathUtils.clamp(0.45 + wave * 0.25 + (hash - 0.5) * 0.2, 0.1, 0.95))
      bumpImg.data[idx] = bumpVal
      bumpImg.data[idx + 1] = bumpVal
      bumpImg.data[idx + 2] = bumpVal
      bumpImg.data[idx + 3] = 255
    }
  }
  colorCtx.putImageData(colorImg, 0, 0)
  bumpCtx.putImageData(bumpImg, 0, 0)

  const colorMap = new THREE.CanvasTexture(colorCanvas)
  colorMap.colorSpace = THREE.SRGBColorSpace
  colorMap.wrapS = colorMap.wrapT = THREE.RepeatWrapping
  colorMap.anisotropy = 4

  const bumpMap = new THREE.CanvasTexture(bumpCanvas)
  bumpMap.colorSpace = THREE.NoColorSpace
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping
  bumpMap.anisotropy = 4

  return { colorMap, bumpMap }
}

function makeWarmTempleEnvTexture(): THREE.CanvasTexture {
  const w = 64
  const h = 32
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const context = canvas.getContext('2d')!
  const image = context.createImageData(w, h)
  for (let y = 0; y < h; y += 1) {
    const t = y / (h - 1)
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4
      const az = Math.sin((x / w) * Math.PI * 2 + 0.8) * 0.5 + 0.5
      const horizon = Math.exp(-Math.pow((t - 0.48) * 3.8, 2))
      const top = Math.max(0, 1 - t * 1.7)
      const r = THREE.MathUtils.clamp(58 + top * 110 + horizon * (120 + az * 45), 35, 245)
      const g = THREE.MathUtils.clamp(40 + top * 78 + horizon * (84 + az * 32), 25, 205)
      const b = THREE.MathUtils.clamp(28 + top * 46 + horizon * (42 + az * 18), 18, 145)
      image.data[idx] = Math.round(r)
      image.data[idx + 1] = Math.round(g)
      image.data[idx + 2] = Math.round(b)
      image.data[idx + 3] = 255
    }
  }
  context.putImageData(image, 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  texture.mapping = THREE.EquirectangularReflectionMapping
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}
