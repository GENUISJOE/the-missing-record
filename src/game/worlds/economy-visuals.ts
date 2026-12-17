import * as THREE from 'three'

export type EconomyVisualResources = {
  textures: THREE.Texture[]
  materials: THREE.Material[]
  geometries: THREE.BufferGeometry[]
  waterUniforms: { uTime: { value: number } }
  skyUniforms: {
    uTopColor: { value: THREE.Color }
    uHorizonColor: { value: THREE.Color }
    uBottomColor: { value: THREE.Color }
    uSunDir: { value: THREE.Vector3 }
  }
  mats: {
    sandDesert: THREE.MeshStandardMaterial
    sandPath: THREE.MeshStandardMaterial
    mudbrick: THREE.MeshStandardMaterial
    mudbrickLight: THREE.MeshStandardMaterial
    mudbrickDark: THREE.MeshStandardMaterial
    limestone: THREE.MeshStandardMaterial
    limestoneTrim: THREE.MeshStandardMaterial
    sandstone: THREE.MeshStandardMaterial
    wood: THREE.MeshStandardMaterial
    woodDark: THREE.MeshStandardMaterial
    thatch: THREE.MeshStandardMaterial
    wicker: THREE.MeshStandardMaterial
    soilMoist: THREE.MeshStandardMaterial
    soilDry: THREE.MeshStandardMaterial
    valleyMeadow: THREE.MeshStandardMaterial
    waterNile: THREE.MeshStandardMaterial
    waterCanal: THREE.MeshStandardMaterial
    waterDryBed: THREE.MeshStandardMaterial
    awningStripe: THREE.MeshStandardMaterial
    awningCream: THREE.MeshStandardMaterial
    linen: THREE.MeshStandardMaterial
    linenKilt: THREE.MeshStandardMaterial
    skinWarm: THREE.MeshStandardMaterial
    hairDark: THREE.MeshStandardMaterial
    bronze: THREE.MeshStandardMaterial
    gold: THREE.MeshStandardMaterial
    lapis: THREE.MeshStandardMaterial
    terracotta: THREE.MeshStandardMaterial
    cropYoung: THREE.MeshStandardMaterial
    cropGreen: THREE.MeshStandardMaterial
    cropGold: THREE.MeshStandardMaterial
    reedStem: THREE.MeshStandardMaterial
    reedPlume: THREE.MeshStandardMaterial
    palmTrunk: THREE.MeshStandardMaterial
    palmFrond: THREE.MeshStandardMaterial
    donkeyGrey: THREE.MeshStandardMaterial
    donkeyTan: THREE.MeshStandardMaterial
    donkeyMuzzle: THREE.MeshStandardMaterial
    fishSilver: THREE.MeshStandardMaterial
    netRope: THREE.MeshStandardMaterial
    adminMap: THREE.MeshStandardMaterial
    oldScroll: THREE.MeshStandardMaterial
    stateScroll: THREE.MeshStandardMaterial
    missingScroll: THREE.MeshStandardMaterial
    chamberStone: THREE.MeshStandardMaterial
    flameGlow: THREE.MeshStandardMaterial
  }
  dispose: () => void
}

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1,
  anisotropy = 4,
): THREE.CanvasTexture {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    const tex = new THREE.DataTexture(new Uint8Array([212, 175, 128, 255]), 1, 1)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.needsUpdate = true
    return tex as unknown as THREE.CanvasTexture
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx) draw(ctx, width, height)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  tex.anisotropy = anisotropy
  tex.needsUpdate = true
  return tex
}

function drawBrickCourses(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  base: string,
  mortar: string,
  rows: number,
  cols: number,
  grainAlpha = 0.08,
): void {
  ctx.fillStyle = base
  ctx.fillRect(0, 0, w, h)
  const rh = h / rows
  const cw = w / cols
  for (let r = 0; r < rows; r += 1) {
    const off = (r % 2) * (cw * 0.5)
    for (let c = -1; c <= cols; c += 1) {
      const shade = ((r * 17 + c * 11) % 5) - 2
      if (shade !== 0) {
        ctx.fillStyle = shade > 0 ? `rgba(255,244,218,${shade * 0.04})` : `rgba(42,24,12,${Math.abs(shade) * 0.045})`
        ctx.fillRect(c * cw + off + 2, r * rh + 2, cw - 4, rh - 4)
      }
    }
    ctx.fillStyle = mortar
    ctx.fillRect(0, r * rh, w, 2)
    for (let c = 0; c <= cols; c += 1) {
      ctx.fillRect((c * cw + off) % w, r * rh, 2, rh)
    }
  }
  for (let i = 0; i < 240; i += 1) {
    const gx = (i * 89) % w
    const gy = (i * 149) % h
    ctx.fillStyle = i % 2 === 0 ? `rgba(255,242,210,${grainAlpha})` : `rgba(48,26,14,${grainAlpha})`
    ctx.fillRect(gx, gy, (i % 4) + 1, 2)
  }
}

export function createEconomyVisualResources(maxAnisotropy = 4): EconomyVisualResources {
  const textures: THREE.Texture[] = []
  const materials: THREE.Material[] = []
  const geometries: THREE.BufferGeometry[] = []
  const waterUniforms = { uTime: { value: 0 } }
  const skyUniforms = {
    uTopColor: { value: new THREE.Color('#5a8fc7') },
    uHorizonColor: { value: new THREE.Color('#edd6a8') },
    uBottomColor: { value: new THREE.Color('#cfa572') },
    uSunDir: { value: new THREE.Vector3(-28, 44, 18).normalize() },
  }

  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t)
    return t
  }
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m)
    return m
  }

  const sandTex = trackTex(makeCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#cf9e68'
    ctx.fillRect(0, 0, w, h)
    for (let y = 0; y < h; y += 8) {
      const phase = y * 0.12
      ctx.fillStyle = y % 16 === 0 ? 'rgba(248,225,182,0.14)' : 'rgba(98,64,32,0.08)'
      ctx.beginPath()
      ctx.moveTo(0, y)
      for (let x = 0; x <= w; x += 16) {
        const wave = Math.sin((x / w) * Math.PI * 4 + phase) * 2.2 + Math.cos((x / w) * Math.PI * 8 - phase * 0.5) * 1.0
        ctx.lineTo(x, y + wave)
      }
      ctx.lineTo(w, y + 4)
      ctx.lineTo(0, y + 4)
      ctx.closePath()
      ctx.fill()
    }
    for (let i = 0; i < 1200; i += 1) {
      ctx.fillStyle = i % 3 === 0 ? 'rgba(252,235,200,0.16)' : 'rgba(94,58,28,0.12)'
      ctx.fillRect((i * 97) % w, (i * 151) % h, 2, 1)
    }
  }, 16, 16, maxAnisotropy))

  const roadTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#d9bc89'
    ctx.fillRect(0, 0, w, h)
    for (let r = 0; r < 6; r += 1) {
      for (let c = 0; c < 4; c += 1) {
        const off = (r % 2) * 32
        const px = (c * 64 + off) % w
        const py = r * (h / 6)
        ctx.fillStyle = (r + c) % 2 === 0 ? 'rgba(255,244,218,0.14)' : 'rgba(130,94,52,0.12)'
        ctx.fillRect(px + 2, py + 2, 60, h / 6 - 4)
      }
    }
    for (let i = 0; i < 400; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,246,225,0.18)' : 'rgba(110,76,42,0.14)'
      ctx.fillRect((i * 61) % w, (i * 107) % h, 2, 2)
    }
  }, 3, 18, maxAnisotropy))

  const mudTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawBrickCourses(ctx, w, h, '#a7744c', 'rgba(58,34,18,0.34)', 8, 5, 0.09)
  }, 2, 2, maxAnisotropy))

  const mudLightTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawBrickCourses(ctx, w, h, '#cfa87a', 'rgba(104,74,46,0.22)', 6, 4, 0.06)
  }, 2, 2, maxAnisotropy))

  const limestoneTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawBrickCourses(ctx, w, h, '#dec9a0', 'rgba(114,90,58,0.26)', 6, 4, 0.05)
  }, 3, 2, maxAnisotropy))

  const stoneDarkTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawBrickCourses(ctx, w, h, '#6f5c49', 'rgba(26,20,14,0.44)', 6, 4, 0.08)
  }, 3, 2, maxAnisotropy))

  const woodTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#75492b'
    ctx.fillRect(0, 0, w, h)
    for (let y = 0; y < h; y += 6) {
      ctx.fillStyle = y % 12 === 0 ? 'rgba(42,22,10,0.22)' : 'rgba(196,138,88,0.1)'
      ctx.fillRect(0, y, w, 2)
    }
  }, 2, 2, maxAnisotropy))

  const thatchTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#c8a35c'
    ctx.fillRect(0, 0, w, h)
    for (let x = 0; x < w; x += 6) {
      ctx.fillStyle = x % 12 === 0 ? 'rgba(92,62,24,0.22)' : 'rgba(246,222,160,0.16)'
      ctx.fillRect(x, 0, 2, h)
    }
    for (let y = 0; y < h; y += 24) {
      ctx.fillStyle = 'rgba(72,48,18,0.28)'
      ctx.fillRect(0, y, w, 3)
    }
  }, 2, 2, maxAnisotropy))

  const soilTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#5c3c24'
    ctx.fillRect(0, 0, w, h)
    for (let x = 0; x < w; x += 28) {
      ctx.fillStyle = 'rgba(28,16,8,0.34)'
      ctx.fillRect(x, 0, 10, h)
      ctx.fillStyle = 'rgba(130,90,56,0.22)'
      ctx.fillRect(x + 12, 0, 8, h)
    }
    for (let i = 0; i < 320; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(32,18,8,0.25)' : 'rgba(155,112,72,0.15)'
      ctx.fillRect((i * 73) % w, (i * 119) % h, 3, 2)
    }
  }, 3, 3, maxAnisotropy))

  const valleyTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#5c7e3b'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 650; i += 1) {
      const gx = (i * 83) % w
      const gy = (i * 137) % h
      ctx.fillStyle = i % 3 === 0 ? 'rgba(136,174,78,0.28)' : i % 3 === 1 ? 'rgba(66,98,42,0.3)' : 'rgba(182,172,102,0.16)'
      ctx.fillRect(gx, gy, (i % 5) + 2, 2)
    }
  }, 10, 14, maxAnisotropy))

  const awningTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    const stripes = 6
    const sw = w / stripes
    for (let i = 0; i < stripes; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#b74b32' : '#ebd9b5'
      ctx.fillRect(i * sw, 0, sw, h)
    }
    ctx.fillStyle = 'rgba(54,28,16,0.12)'
    for (let y = 0; y < h; y += 16) ctx.fillRect(0, y, w, 2)
  }, 2, 1, maxAnisotropy))

  const adminMapTex = trackTex(makeCanvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#dcc38c'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#6c4926'
    ctx.lineWidth = 8
    ctx.strokeRect(8, 8, w - 16, h - 16)
    // Nile River Ribbon on right side of map
    ctx.fillStyle = '#2d7c94'
    ctx.beginPath()
    ctx.moveTo(w * 0.78, 16)
    ctx.quadraticCurveTo(w * 0.72, h * 0.5, w * 0.80, h - 16)
    ctx.lineTo(w * 0.91, h - 16)
    ctx.quadraticCurveTo(w * 0.84, h * 0.5, w * 0.90, 16)
    ctx.closePath()
    ctx.fill()
    // Three irrigation canals branching west
    ctx.fillStyle = '#489bb0'
    for (const cy of [62, 128, 194]) ctx.fillRect(72, cy, w * 0.72, 10)
    // Cultivated emerald & gold agricultural plots
    ctx.fillStyle = '#629142'
    ctx.fillRect(88, 78, 92, 40)
    ctx.fillRect(88, 146, 92, 40)
    ctx.fillStyle = '#d4a342'
    ctx.fillRect(210, 78, 96, 40)
    ctx.fillRect(210, 146, 96, 40)
    // Granary & Market icons
    ctx.fillStyle = '#8b4e30'
    ctx.fillRect(318, 86, 36, 26)
    ctx.fillStyle = '#b44a32'
    ctx.fillRect(228, 22, 68, 24)
    // Cartouche & border glyphs
    ctx.strokeStyle = '#9c6e2c'
    ctx.lineWidth = 3
    ctx.strokeRect(22, 22, 42, 74)
    ctx.fillStyle = '#5c3c1e'
    for (let i = 0; i < 4; i += 1) ctx.fillRect(30, 32 + i * 15, 26, 6)
  }, 1, 1, maxAnisotropy))

  const makeScrollTex = (accent: string, warm: string) =>
    trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = warm
      ctx.fillRect(0, 0, w, h)
      ctx.strokeStyle = accent
      ctx.lineWidth = 6
      ctx.strokeRect(10, 10, w - 20, h - 20)
      ctx.fillStyle = accent
      for (let y = 34; y < h - 28; y += 22) {
        ctx.fillRect(26, y, 76, 5)
        ctx.fillRect(118, y, 52, 5)
        ctx.fillRect(184, y, 42, 5)
      }
      ctx.beginPath()
      ctx.arc(w - 44, h - 42, 16, 0, Math.PI * 2)
      ctx.fill()
    }, 1, 1, maxAnisotropy))

  const oldScrollTex = makeScrollTex('#7c4625', '#cfb07a')
  const stateScrollTex = makeScrollTex('#245a68', '#e5d4a6')
  const missingScrollTex = makeScrollTex('#9a6518', '#edd495')

  const makeWaterMat = (color: string, waveAmp: number, opacity: number) => {
    const m = trackMat(new THREE.MeshStandardMaterial({
      color,
      roughness: 0.14,
      metalness: 0.18,
      transparent: true,
      opacity,
    }))
    m.onBeforeCompile = shader => {
      shader.uniforms.uTime = waterUniforms.uTime
      shader.vertexShader = `uniform float uTime;\nvarying vec2 vWuv;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vWuv = uv;
        transformed.y += (sin(position.x * 0.9 + uTime * 1.9) + cos(position.z * 0.75 + uTime * 1.5)) * ${waveAmp.toFixed(4)};`,
      )
      shader.fragmentShader = `uniform float uTime;\nvarying vec2 vWuv;\n${shader.fragmentShader}`.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float longRipple = sin(vWuv.x * 34.0 + uTime * 1.7 + sin(vWuv.y * 9.0)) * 0.5 + 0.5;
        float crossRipple = cos(vWuv.y * 58.0 - uTime * 1.35 + sin(vWuv.x * 12.0)) * 0.5 + 0.5;
        float fineRipple = sin((vWuv.x + vWuv.y) * 92.0 + uTime * 2.6) * 0.5 + 0.5;
        float ripple = longRipple * 0.55 + crossRipple * 0.30 + fineRipple * 0.15;
        float glisten = smoothstep(0.66, 0.94, ripple) * (0.055 + 0.025 * sin(uTime * 0.8));
        diffuseColor.rgb += vec3(0.008 + ripple * 0.018 + glisten, 0.026 + ripple * 0.045 + glisten, 0.042 + ripple * 0.062 + glisten);`,
      )
    }
    return m
  }

  const mats = {
    sandDesert: trackMat(new THREE.MeshStandardMaterial({ map: sandTex, color: '#d7a974', roughness: 0.94, metalness: 0 })),
    sandPath: trackMat(new THREE.MeshStandardMaterial({ map: roadTex, color: '#e4ca98', roughness: 0.88, metalness: 0 })),
    mudbrick: trackMat(new THREE.MeshStandardMaterial({ map: mudTex, color: '#b57b52', roughness: 0.94, metalness: 0 })),
    mudbrickLight: trackMat(new THREE.MeshStandardMaterial({ map: mudLightTex, color: '#d8b489', roughness: 0.9, metalness: 0 })),
    mudbrickDark: trackMat(new THREE.MeshStandardMaterial({ map: mudTex, color: '#835438', roughness: 0.95, metalness: 0 })),
    limestone: trackMat(new THREE.MeshStandardMaterial({ map: limestoneTex, color: '#e3cea6', roughness: 0.84, metalness: 0.02 })),
    limestoneTrim: trackMat(new THREE.MeshStandardMaterial({ color: '#efe0be', roughness: 0.76, metalness: 0.03 })),
    sandstone: trackMat(new THREE.MeshStandardMaterial({ map: mudLightTex, color: '#cfa36e', roughness: 0.88, metalness: 0.02 })),
    wood: trackMat(new THREE.MeshStandardMaterial({ map: woodTex, color: '#8f5b38', roughness: 0.84, metalness: 0.04 })),
    woodDark: trackMat(new THREE.MeshStandardMaterial({ map: woodTex, color: '#653e26', roughness: 0.84, metalness: 0.04 })),
    thatch: trackMat(new THREE.MeshStandardMaterial({ map: thatchTex, color: '#d2ad64', roughness: 0.94, metalness: 0 })),
    wicker: trackMat(new THREE.MeshStandardMaterial({ map: thatchTex, color: '#ad7d42', roughness: 0.9, metalness: 0 })),
    soilMoist: trackMat(new THREE.MeshStandardMaterial({ map: soilTex, color: '#5c3c24', roughness: 0.96, metalness: 0 })),
    soilDry: trackMat(new THREE.MeshStandardMaterial({ map: soilTex, color: '#8a5d3b', roughness: 0.95, metalness: 0 })),
    valleyMeadow: trackMat(new THREE.MeshStandardMaterial({ map: valleyTex, color: '#789b52', roughness: 0.92, metalness: 0 })),
    waterNile: makeWaterMat('#185e78', 0.028, 0.88),
    waterCanal: makeWaterMat('#227996', 0.015, 0.86),
    waterDryBed: trackMat(new THREE.MeshStandardMaterial({ color: '#7b583a', roughness: 0.96, metalness: 0 })),
    awningStripe: trackMat(new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.88, side: THREE.DoubleSide })),
    awningCream: trackMat(new THREE.MeshStandardMaterial({ color: '#eadab8', roughness: 0.86, side: THREE.DoubleSide })),
    linen: trackMat(new THREE.MeshStandardMaterial({ color: '#e7dac0', roughness: 0.88 })),
    linenKilt: trackMat(new THREE.MeshStandardMaterial({ color: '#f2ead6', roughness: 0.82 })),
    skinWarm: trackMat(new THREE.MeshStandardMaterial({ color: '#b56e43', roughness: 0.72 })),
    hairDark: trackMat(new THREE.MeshStandardMaterial({ color: '#211916', roughness: 0.78 })),
    bronze: trackMat(new THREE.MeshStandardMaterial({ color: '#9c6e3b', roughness: 0.42, metalness: 0.68 })),
    gold: trackMat(new THREE.MeshStandardMaterial({ color: '#eab44f', emissive: '#633d0c', emissiveIntensity: 0.25, roughness: 0.3, metalness: 0.82 })),
    lapis: trackMat(new THREE.MeshStandardMaterial({ color: '#255e8f', emissive: '#0e2842', emissiveIntensity: 0.25, roughness: 0.42, metalness: 0.22 })),
    terracotta: trackMat(new THREE.MeshStandardMaterial({ color: '#b85c3e', roughness: 0.82 })),
    cropYoung: trackMat(new THREE.MeshStandardMaterial({ color: '#5fa142', roughness: 0.82 })),
    cropGreen: trackMat(new THREE.MeshStandardMaterial({ color: '#4d8a39', roughness: 0.84 })),
    cropGold: trackMat(new THREE.MeshStandardMaterial({ color: '#dfb14d', roughness: 0.78 })),
    reedStem: trackMat(new THREE.MeshStandardMaterial({ color: '#4c7c3b', roughness: 0.82 })),
    reedPlume: trackMat(new THREE.MeshStandardMaterial({ color: '#c4b36a', roughness: 0.88 })),
    palmTrunk: trackMat(new THREE.MeshStandardMaterial({ color: '#7a5436', roughness: 0.94 })),
    palmFrond: trackMat(new THREE.MeshStandardMaterial({ color: '#477835', roughness: 0.76, side: THREE.DoubleSide })),
    donkeyGrey: trackMat(new THREE.MeshStandardMaterial({ color: '#7e7164', roughness: 0.88 })),
    donkeyTan: trackMat(new THREE.MeshStandardMaterial({ color: '#9b7d5d', roughness: 0.88 })),
    donkeyMuzzle: trackMat(new THREE.MeshStandardMaterial({ color: '#cfb89e', roughness: 0.84 })),
    fishSilver: trackMat(new THREE.MeshStandardMaterial({ color: '#6b94ad', roughness: 0.35, metalness: 0.45 })),
    netRope: trackMat(new THREE.MeshStandardMaterial({ color: '#ccb27e', roughness: 0.92 })),
    adminMap: trackMat(new THREE.MeshStandardMaterial({ map: adminMapTex, roughness: 0.74 })),
    oldScroll: trackMat(new THREE.MeshStandardMaterial({ map: oldScrollTex, roughness: 0.78 })),
    stateScroll: trackMat(new THREE.MeshStandardMaterial({ map: stateScrollTex, roughness: 0.76 })),
    missingScroll: trackMat(new THREE.MeshStandardMaterial({ map: missingScrollTex, emissive: '#8e5b1e', emissiveIntensity: 0.36, roughness: 0.6 })),
    chamberStone: trackMat(new THREE.MeshStandardMaterial({ map: stoneDarkTex, color: '#7f6953', roughness: 0.9, metalness: 0.04 })),
    flameGlow: trackMat(new THREE.MeshStandardMaterial({ color: '#ffcf6b', emissive: '#ff8a1f', emissiveIntensity: 1.5, roughness: 0.3 })),
  }

  return {
    textures,
    materials,
    geometries,
    waterUniforms,
    skyUniforms,
    mats,
    dispose: () => {
      for (const tex of textures) tex.dispose()
      for (const mat of materials) mat.dispose()
      for (const geo of geometries) geo.dispose()
    },
  }
}

export function createSkyDome(res: EconomyVisualResources): THREE.Mesh {
  const skyMat = new THREE.ShaderMaterial({
    uniforms: res.skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uBottomColor;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;
      void main() {
        float h = clamp(vWorldDir.y, -1.0, 1.0);
        vec3 sky = h >= 0.0
          ? mix(uHorizonColor, uTopColor, pow(h, 0.52))
          : mix(uHorizonColor, uBottomColor, clamp(-h * 3.0, 0.0, 1.0));
        float sunDot = max(dot(normalize(vWorldDir), uSunDir), 0.0);
        sky += vec3(0.28, 0.22, 0.12) * pow(sunDot, 14.0);
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  })
  const skyGeo = new THREE.SphereGeometry(185, 24, 14)
  res.materials.push(skyMat)
  res.geometries.push(skyGeo)
  const mesh = new THREE.Mesh(skyGeo, skyMat)
  mesh.name = 'EconomySkyDome'
  mesh.renderOrder = -1
  return mesh
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
  m.position.set(x, y, z)
  return m
}

function cyl(rt: number, rb: number, h: number, seg: number, x: number, y: number, z: number, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat)
  m.position.set(x, y, z)
  return m
}

export function buildAmphora(mat: THREE.Material, scale = 1): THREE.Mesh {
  const pts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.11, 0),
    new THREE.Vector2(0.21, 0.22),
    new THREE.Vector2(0.19, 0.44),
    new THREE.Vector2(0.08, 0.58),
    new THREE.Vector2(0.12, 0.66),
    new THREE.Vector2(0.07, 0.66),
  ]
  const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 12), mat)
  m.scale.setScalar(scale)
  return m
}

export function buildGrainSack(mat: THREE.Material, ropeMat: THREE.Material, sx = 0.42, sy = 0.56, sz = 0.36): THREE.Group {
  const g = new THREE.Group()
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), mat)
  body.scale.set(sx, sy, sz)
  body.position.y = sy * 0.45
  const neck = cyl(sx * 0.24, sx * 0.36, 0.14, 8, 0, sy * 0.9, 0, mat)
  const tie = new THREE.Mesh(new THREE.TorusGeometry(sx * 0.26, 0.025, 6, 12), ropeMat)
  tie.rotation.x = Math.PI / 2
  tie.position.y = sy * 0.85
  g.add(body, neck, tie)
  return g
}

export function buildWickerBasket(mat: THREE.Material, fillMat?: THREE.Material, radius = 0.36, height = 0.34): THREE.Group {
  const g = new THREE.Group()
  const pts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(radius * 0.72, 0),
    new THREE.Vector2(radius, height * 0.78),
    new THREE.Vector2(radius * 1.04, height),
    new THREE.Vector2(radius * 0.92, height),
    new THREE.Vector2(radius * 0.65, 0.05),
    new THREE.Vector2(0, 0.04),
  ]
  g.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 14), mat))
  if (fillMat) {
    const mound = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.85, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), fillMat)
    mound.scale.set(1, 0.55, 1)
    mound.position.y = height * 0.72
    g.add(mound)
  }
  return g
}

export function buildVillageHouse(res: EconomyVisualResources, width = 4.6, depth = 4.0, height = 2.6, doorSide: 'n' | 's' | 'e' | 'w' = 's'): THREE.Group {
  const { mats } = res
  const g = new THREE.Group()
  // Raised mudbrick plinth
  g.add(box(width + 0.35, 0.14, depth + 0.35, 0, 0.07, 0, mats.mudbrickDark))
  // Slightly battered mudbrick main body + whitewashed upper plaster frieze
  g.add(box(width, height, depth, 0, height * 0.5 + 0.14, 0, mats.mudbrick))
  g.add(box(width + 0.08, 0.42, depth + 0.08, 0, height - 0.14, 0, mats.mudbrickLight))
  // Rooftop parapet wall + wooden roof joist ends protruding authentically
  g.add(box(width + 0.22, 0.24, depth + 0.22, 0, height + 0.22, 0, mats.mudbrickDark))
  g.add(box(width - 0.3, 0.16, depth - 0.3, 0, height + 0.32, 0, mats.thatch))
  for (let i = -2; i <= 2; i += 1) {
    const off = i * (width * 0.2)
    g.add(box(0.12, 0.12, depth + 0.48, off, height + 0.14, 0, mats.wood))
  }
  // Doorway frame, wooden door, porch awning & clay water amphora
  const doorG = new THREE.Group()
  const rotY = doorSide === 's' ? 0 : doorSide === 'n' ? Math.PI : doorSide === 'e' ? Math.PI / 2 : -Math.PI / 2
  doorG.rotation.y = rotY
  const faceZ = (doorSide === 'e' || doorSide === 'w' ? width : depth) * 0.5
  doorG.add(
    box(1.18, 1.85, 0.14, 0, 1.06, faceZ + 0.04, mats.limestone),
    box(0.86, 1.62, 0.12, 0, 0.96, faceZ + 0.07, mats.woodDark),
    box(1.5, 0.16, 0.32, 0, 2.02, faceZ + 0.12, mats.wood),
    // Small shade canopy poles & thatch visor
    cyl(0.055, 0.065, 2.1, 7, -0.82, 1.05, faceZ + 0.95, mats.wood),
    cyl(0.055, 0.065, 2.1, 7, 0.82, 1.05, faceZ + 0.95, mats.wood),
    box(1.85, 0.07, 1.08, 0, 2.08, faceZ + 0.54, mats.thatch),
  )
  // Upper clerestory slatted windows
  for (const wx of [-width * 0.28, width * 0.28]) {
    doorG.add(box(0.56, 0.36, 0.1, wx, height - 0.42, faceZ + 0.03, mats.woodDark))
    doorG.add(box(0.64, 0.08, 0.14, wx, height - 0.62, faceZ + 0.04, mats.wood))
  }
  const jar = buildAmphora(mats.terracotta, 0.95)
  jar.position.set(1.15, 0.14, faceZ + 0.42)
  doorG.add(jar)
  g.add(doorG)
  return g
}

export type ScribeAnimRig = {
  root: THREE.Group
  torsoPivot: THREE.Group
  headPivot: THREE.Group
  leftArmPivot: THREE.Group
  rightArmPivot: THREE.Group
  attentiveBlend: number
  handoverBlend: number
}

export type DonkeyAnimRig = {
  root: THREE.Group
  bodyGroup: THREE.Group
  neckPivot: THREE.Group
  headPivot: THREE.Group
  legs: [THREE.Group, THREE.Group, THREE.Group, THREE.Group]
  ears: [THREE.Object3D, THREE.Object3D]
  tailPivot: THREE.Group
}

export type GoatAnimRig = {
  root: THREE.Group
  bodyGroup: THREE.Group
  neckPivot: THREE.Group
  legs: [THREE.Group, THREE.Group, THREE.Group, THREE.Group]
  ears: [THREE.Object3D, THREE.Object3D]
  tailPivot: THREE.Group
}

export function buildStylizedScribe(res: EconomyVisualResources): THREE.Group {
  const { mats } = res
  const g = new THREE.Group()
  g.name = 'village scribe NPC'
  // Woven reed standing mat
  g.add(cyl(0.62, 0.64, 0.04, 14, 0, 0.02, 0, mats.thatch))
  // Sandals & ankles (anchored to mat)
  for (const sx of [-0.12, 0.12]) {
    g.add(box(0.11, 0.04, 0.24, sx, 0.06, 0.04, mats.wood))
    g.add(cyl(0.055, 0.05, 0.46, 8, sx, 0.31, 0, mats.skinWarm))
  }
  // White pleated Egyptian shendyt kilt + golden girdle sash
  g.add(cyl(0.18, 0.23, 0.52, 12, 0, 0.76, 0, mats.linenKilt))
  g.add(cyl(0.19, 0.19, 0.08, 12, 0, 1.02, 0, mats.gold))
  g.add(box(0.11, 0.46, 0.04, 0, 0.77, 0.21, mats.linenKilt))

  // Articulated waist/torso pivot at y = 1.02
  const torsoPivot = new THREE.Group()
  torsoPivot.position.set(0, 1.02, 0)
  // Muscular warm-ochre torso & broad collar necklace (usekh)
  torsoPivot.add(cyl(0.21, 0.17, 0.52, 12, 0, 0.28, 0, mats.skinWarm))
  torsoPivot.add(cyl(0.22, 0.24, 0.09, 14, 0, 0.48, 0, mats.lapis))
  torsoPivot.add(cyl(0.20, 0.21, 0.04, 14, 0, 0.52, 0, mats.gold))
  const sash = box(0.09, 0.58, 0.24, -0.06, 0.30, 0.01, mats.linenKilt)
  sash.rotation.z = -0.36
  torsoPivot.add(sash)
  torsoPivot.add(cyl(0.065, 0.075, 0.12, 10, 0, 0.59, 0, mats.skinWarm))

  // Articulated head pivot
  const headPivot = new THREE.Group()
  headPivot.position.set(0, 0.65, 0)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), mats.skinWarm)
  head.position.set(0, 0.10, 0.01)
  head.scale.set(0.92, 1.08, 0.98)
  headPivot.add(head)
  const wigCrown = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), mats.hairDark)
  wigCrown.position.set(0, 0.12, -0.01)
  headPivot.add(wigCrown)
  for (const sx of [-0.12, 0.12]) {
    headPivot.add(box(0.08, 0.24, 0.16, sx, 0.06, -0.02, mats.hairDark))
  }
  headPivot.add(box(0.18, 0.22, 0.12, 0, 0.07, -0.11, mats.hairDark))
  const circlet = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.014, 6, 16), mats.gold)
  circlet.rotation.x = Math.PI / 2
  circlet.position.set(0, 0.17, -0.01)
  headPivot.add(circlet)
  torsoPivot.add(headPivot)

  // Left shoulder pivot holding wooden scribe's palette & unrolled scroll
  const leftArmPivot = new THREE.Group()
  leftArmPivot.position.set(-0.25, 0.46, 0.02)
  const lUpper = cyl(0.055, 0.048, 0.28, 8, 0, -0.10, 0.02, mats.skinWarm)
  lUpper.rotation.z = 0.26
  lUpper.rotation.x = -0.35
  const lFore = cyl(0.045, 0.04, 0.26, 8, 0.04, -0.24, 0.17, mats.skinWarm)
  lFore.rotation.x = Math.PI * 0.42
  const board = box(0.32, 0.025, 0.22, 0.21, -0.26, 0.32, mats.wood)
  board.rotation.x = 0.35
  const scroll = box(0.26, 0.016, 0.18, 0.21, -0.24, 0.32, mats.oldScroll)
  scroll.rotation.x = 0.35
  const rollEnd = cyl(0.025, 0.025, 0.26, 8, 0.21, -0.20, 0.24, mats.linen)
  rollEnd.rotation.z = Math.PI / 2
  leftArmPivot.add(lUpper, lFore, board, scroll, rollEnd)
  torsoPivot.add(leftArmPivot)

  // Right shoulder pivot holding reed stylus over palette
  const rightArmPivot = new THREE.Group()
  rightArmPivot.position.set(0.25, 0.46, 0.02)
  const rUpper = cyl(0.055, 0.048, 0.28, 8, 0, -0.10, 0.02, mats.skinWarm)
  rUpper.rotation.z = -0.26
  rUpper.rotation.x = -0.35
  const rFore = cyl(0.045, 0.04, 0.26, 8, -0.09, -0.22, 0.18, mats.skinWarm)
  rFore.rotation.x = Math.PI * 0.38
  rFore.rotation.z = 0.45
  const reedPen = cyl(0.008, 0.01, 0.24, 6, -0.17, -0.18, 0.30, mats.cropGold)
  reedPen.rotation.set(0.4, 0, 0.6)
  rightArmPivot.add(rUpper, rFore, reedPen)
  torsoPivot.add(rightArmPivot)

  g.add(torsoPivot)
  const rig: ScribeAnimRig = {
    root: g,
    torsoPivot,
    headPivot,
    leftArmPivot,
    rightArmPivot,
    attentiveBlend: 0,
    handoverBlend: 0,
  }
  g.userData.rig = rig
  return g
}

export function stepScribeRig(
  rig: ScribeAnimRig | undefined,
  elapsed: number,
  dt: number,
  playerDistance: number,
  isHandoverOrConfirmed: boolean,
  lookAngleDelta: number,
): void {
  if (!rig) return
  const alpha = 1 - Math.exp(-5.5 * Math.min(dt, 0.1))
  const targetAttentive = playerDistance < 4.6 ? 1 : 0
  const targetHandover = isHandoverOrConfirmed ? 1 : 0
  rig.attentiveBlend += (targetAttentive - rig.attentiveBlend) * alpha
  rig.handoverBlend += (targetHandover - rig.handoverBlend) * alpha

  const att = rig.attentiveBlend
  const hand = rig.handoverBlend
  const writeActive = Math.max(0, 1 - Math.max(att, hand))

  // Subtle steady breathing
  rig.torsoPivot.position.y = 1.02 + Math.sin(elapsed * 2.1) * 0.007
  rig.torsoPivot.rotation.x = -0.05 * writeActive + 0.06 * hand
  rig.torsoPivot.rotation.y = Math.sin(elapsed * 0.7) * 0.03 * writeActive

  // Head gazes down at scroll when writing, turns toward player when close
  const clampedLook = THREE.MathUtils.clamp(lookAngleDelta, -0.82, 0.82)
  const idleLookYaw = Math.sin(elapsed * 0.55) * 0.18 * Math.max(0, Math.sin(elapsed * 0.25))
  rig.headPivot.rotation.y = THREE.MathUtils.lerp(idleLookYaw, clampedLook, att)
  rig.headPivot.rotation.x = THREE.MathUtils.lerp(0.14 + Math.sin(elapsed * 1.4) * 0.04, -0.04 + Math.sin(elapsed * 2.6) * 0.05 * hand, Math.max(att, hand))

  // Left arm holds scroll steady, lowers & extends forward slightly on handover/confirmation
  rig.leftArmPivot.rotation.x = -0.18 * hand - 0.06 * att + Math.sin(elapsed * 2.1) * 0.015
  rig.leftArmPivot.rotation.z = 0.06 * hand

  // Right arm scribbles gently on scroll while idle, lifts cleanly in greeting/confirmation when approached
  const scribbleX = Math.sin(elapsed * 6.2) * 0.055 * writeActive
  const scribbleY = Math.cos(elapsed * 4.7) * 0.065 * writeActive
  rig.rightArmPivot.rotation.x = scribbleX - 0.34 * att - 0.22 * hand
  rig.rightArmPivot.rotation.y = scribbleY + 0.18 * att
  rig.rightArmPivot.rotation.z = -0.12 * att - 0.14 * hand
}

export function buildStylizedDonkey(res: EconomyVisualResources, furMat: THREE.Material): THREE.Group {
  const { mats } = res
  const g = new THREE.Group()
  const bodyGroup = new THREE.Group()
  g.add(bodyGroup)

  // Rounded barrel torso & chest
  const body = cyl(0.24, 0.26, 0.95, 10, 0, 0.86, 0, furMat)
  body.rotation.x = Math.PI / 2
  const haunch = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), furMat)
  haunch.position.set(0, 0.86, 0.44)
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), furMat)
  chest.position.set(0, 0.88, -0.44)
  bodyGroup.add(body, haunch, chest, box(0.54, 0.08, 0.46, 0, 1.10, 0.02, mats.awningStripe))

  // 4 jointed legs pivoted at shoulder/hip y = 0.72
  const legCoords: ReadonlyArray<readonly [number, number]> = [
    [-0.14, -0.36],
    [0.14, -0.36],
    [-0.14, 0.38],
    [0.14, 0.38],
  ]
  const legs = legCoords.map(([lx, lz]) => {
    const legPivot = new THREE.Group()
    legPivot.position.set(lx, 0.72, lz)
    legPivot.add(
      cyl(0.058, 0.042, 0.70, 7, 0, -0.35, 0, furMat),
      cyl(0.045, 0.052, 0.06, 7, 0, -0.69, 0, mats.woodDark),
    )
    g.add(legPivot)
    return legPivot
  }) as [THREE.Group, THREE.Group, THREE.Group, THREE.Group]

  // Neck pivot at shoulder chest
  const neckPivot = new THREE.Group()
  neckPivot.position.set(0, 0.94, -0.44)
  const neck = cyl(0.12, 0.17, 0.48, 8, 0, 0.18, -0.12, furMat)
  neck.rotation.x = 0.52
  const mane = box(0.05, 0.42, 0.08, 0, 0.26, -0.05, mats.woodDark)
  mane.rotation.x = 0.52
  neckPivot.add(neck, mane)

  // Head pivot atop neck
  const headPivot = new THREE.Group()
  headPivot.position.set(0, 0.38, -0.34)
  const head = box(0.2, 0.22, 0.34, 0, 0, 0, furMat)
  head.rotation.x = 0.22
  const muzzle = box(0.15, 0.15, 0.16, 0, -0.08, -0.18, mats.donkeyMuzzle)
  muzzle.rotation.x = 0.22
  headPivot.add(head, muzzle)

  const ears: THREE.Object3D[] = []
  for (const sx of [-0.07, 0.07]) {
    const earPivot = new THREE.Group()
    earPivot.position.set(sx, 0.08, 0.09)
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.28, 6), furMat)
    ear.position.set(0, 0.12, 0.03)
    ear.rotation.set(-0.22, 0, sx < 0 ? 0.18 : -0.18)
    earPivot.add(ear)
    headPivot.add(earPivot)
    ears.push(earPivot)
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), mats.hairDark)
    eye.position.set(sx * 1.45, 0.04, -0.04)
    headPivot.add(eye)
  }
  neckPivot.add(headPivot)
  bodyGroup.add(neckPivot)

  // Tail pivot at rump
  const tailPivot = new THREE.Group()
  tailPivot.position.set(0, 0.94, 0.56)
  const tail = cyl(0.022, 0.015, 0.44, 6, 0, -0.18, 0.12, mats.woodDark)
  tail.rotation.x = -0.38
  tailPivot.add(tail)
  bodyGroup.add(tailPivot)

  const rig: DonkeyAnimRig = {
    root: g,
    bodyGroup,
    neckPivot,
    headPivot,
    legs,
    ears: [ears[0], ears[1]],
    tailPivot,
  }
  g.userData.rig = rig
  return g
}

export function stepDonkeyRig(rig: DonkeyAnimRig | undefined, elapsed: number, phaseOffset: number, walking: boolean): void {
  if (!rig) return
  if (walking) {
    const t = elapsed * 5.8 + phaseOffset
    const stride = Math.sin(t) * 0.42
    rig.legs[0].rotation.x = stride
    rig.legs[3].rotation.x = stride
    rig.legs[1].rotation.x = -stride
    rig.legs[2].rotation.x = -stride
    rig.bodyGroup.position.y = Math.abs(Math.sin(t)) * 0.032
    rig.neckPivot.rotation.x = Math.sin(t) * 0.09
    rig.headPivot.rotation.x = -Math.sin(t) * 0.06
    rig.ears[0].rotation.z = Math.sin(t * 1.2) * 0.08
    rig.ears[1].rotation.z = -Math.sin(t * 1.2) * 0.08
    rig.tailPivot.rotation.z = Math.sin(t * 0.7) * 0.16
  } else {
    const t = elapsed + phaseOffset
    for (let i = 0; i < 4; i += 1) rig.legs[i].rotation.x = 0
    rig.bodyGroup.position.y = Math.sin(t * 1.8) * 0.008
    rig.neckPivot.rotation.x = 0.04 + Math.sin(t * 0.9) * 0.05
    rig.headPivot.rotation.x = Math.sin(t * 1.4) * 0.035
    rig.ears[0].rotation.z = Math.sin(t * 3.1) * 0.09
    rig.ears[1].rotation.z = Math.cos(t * 2.5) * 0.07
    rig.tailPivot.rotation.z = Math.sin(t * 2.2) * 0.14
  }
}

export function buildNileBoat(res: EconomyVisualResources): THREE.Group {
  const { mats } = res
  const boat = new THREE.Group()
  boat.name = 'traditional wooden Nile transport boat'

  // Curved Nile cargo hull constructed from sculpted cross-section profile along X (-2.8..+2.8)
  const hullMat = mats.wood
  const trimMat = mats.woodDark
  // Keel & flat planked floor deck (deck sits safely at y = 0.22 so cargo & crew are cleanly supported)
  const keel = box(4.9, 0.22, 1.45, 0, 0.11, 0, trimMat)
  const deck = box(4.4, 0.08, 1.55, 0, 0.25, 0, hullMat)
  boat.add(keel, deck)

  // Raised curved gunwales (port & starboard strakes) + upswept bow (-X) & stern (+X) prows
  for (const sz of [-0.82, 0.82]) {
    boat.add(box(4.2, 0.34, 0.12, 0, 0.38, sz, hullMat))
    boat.add(box(4.3, 0.07, 0.16, 0, 0.56, sz, trimMat))
  }
  // Upswept tapered bow (-X) & stern (+X) prows
  for (const dir of [-1, 1] as const) {
    const prow = new THREE.Mesh(new THREE.ConeGeometry(0.84, 1.55, 4), hullMat)
    prow.rotation.y = Math.PI / 4
    prow.rotation.z = dir * Math.PI * 0.42
    prow.scale.set(0.68, 1, 1.0)
    prow.position.set(dir * 2.55, 0.46, 0)
    boat.add(prow)
    const finial = cyl(0.06, 0.09, 0.48, 8, dir * 3.15, 0.82, 0, mats.gold)
    finial.rotation.z = -dir * 0.38
    boat.add(finial)
  }

  // Timber deck ribs / benches & steering oar
  for (const bx of [-1.4, -0.5, 0.5, 1.4]) {
    boat.add(box(0.22, 0.06, 1.5, bx, 0.33, 0, trimMat))
  }
  const oarShaft = cyl(0.032, 0.035, 2.2, 7, 2.2, 0.36, 0.52, trimMat)
  oarShaft.rotation.set(0.32, 0, -0.82)
  const oarBlade = box(0.65, 0.04, 0.24, 2.95, -0.02, 0.72, hullMat)
  oarBlade.rotation.set(0.22, 0, -0.45)
  boat.add(oarShaft, oarBlade)

  // Stepped mast, yardarm & furled cream linen lateen sail + rigging ropes
  const mast = cyl(0.06, 0.085, 3.65, 8, -0.15, 2.05, 0, trimMat)
  const yard = cyl(0.038, 0.042, 3.2, 8, -0.15, 3.35, 0.08, hullMat)
  yard.rotation.set(0, 0, Math.PI / 2 - 0.16)
  const furledSail = cyl(0.11, 0.12, 2.95, 10, -0.15, 3.23, 0.1, mats.linenKilt)
  furledSail.rotation.set(0, 0, Math.PI / 2 - 0.16)
  const ropeF = cyl(0.012, 0.012, 3.7, 5, -1.35, 1.9, 0, mats.netRope)
  ropeF.rotation.z = -0.62
  const ropeA = cyl(0.012, 0.012, 3.7, 5, 1.05, 1.9, 0, mats.netRope)
  ropeA.rotation.z = 0.62
  boat.add(mast, yard, furledSail, ropeF, ropeA)

  return boat
}

export function buildWoodenBridge(res: EconomyVisualResources, spanZ = 2.6, widthX = 3.8): THREE.Group {
  const { mats } = res
  const g = new THREE.Group()
  // Low arched timber footbridge crossing irrigation canals cleanly
  g.add(box(widthX, 0.12, spanZ, 0, 0.21, 0, mats.wood))
  for (const sz of [-spanZ * 0.42, spanZ * 0.42]) {
    g.add(box(widthX + 0.12, 0.14, 0.14, 0, 0.2, sz, mats.woodDark))
  }
  for (const sx of [-widthX * 0.46, widthX * 0.46]) {
    g.add(
      cyl(0.07, 0.08, 0.72, 7, sx, 0.42, -spanZ * 0.4, mats.woodDark),
      cyl(0.07, 0.08, 0.72, 7, sx, 0.42, spanZ * 0.4, mats.woodDark),
      box(0.09, 0.09, spanZ * 0.9, sx, 0.74, 0, mats.wood),
    )
  }
  return g
}

export function buildDatePalm(res: EconomyVisualResources, height = 6.8, seed = 0): THREE.Group {
  const { mats } = res
  const palm = new THREE.Group()
  const trunkGeo = new THREE.CylinderGeometry(0.11, 0.24, 1, 8, 8)
  trunkGeo.translate(0, 0.5, 0)
  const attr = trunkGeo.attributes.position
  const bend = 0.24
  for (let i = 0; i < attr.count; i += 1) {
    const t = attr.getY(i)
    attr.setX(i, attr.getX(i) + t * t * bend)
  }
  trunkGeo.computeVertexNormals()
  res.geometries.push(trunkGeo)

  const lean = seed * 1.35
  const trunk = new THREE.Mesh(trunkGeo, mats.palmTrunk)
  trunk.scale.set(1, height, 1)
  trunk.rotation.y = lean
  palm.add(trunk)

  const crown = new THREE.Group()
  crown.position.set(Math.cos(lean) * bend, height, -Math.sin(lean) * bend)
  for (let d = 0; d < 3; d += 1) {
    const a = (d / 3) * Math.PI * 2
    const dates = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), mats.gold)
    dates.position.set(Math.cos(a) * 0.28, -0.32, Math.sin(a) * 0.28)
    dates.scale.set(0.85, 1.35, 0.85)
    crown.add(dates)
  }
  for (let f = 0; f < 9; f += 1) {
    const fa = (f / 9) * Math.PI * 2 + (seed % 3) * 0.2
    const arm = new THREE.Group()
    arm.rotation.y = fa
    const inner = box(0.24, 0.045, 1.45, 0, 0.26, 0.72, mats.palmFrond)
    inner.rotation.x = -0.36
    const outer = box(0.18, 0.038, 1.25, 0, 0.12, 1.82, mats.palmFrond)
    outer.rotation.x = 0.42
    arm.add(inner, outer)
    crown.add(arm)
  }
  palm.add(crown)
  return palm
}

export function buildStylizedGoat(res: EconomyVisualResources): THREE.Group {
  const { mats } = res
  const g = new THREE.Group()
  const bodyGroup = new THREE.Group()
  g.add(bodyGroup)

  const body = cyl(0.17, 0.19, 0.58, 9, 0, 0.56, 0, mats.linen)
  body.rotation.x = Math.PI / 2
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.18, 9, 7), mats.linen)
  chest.position.set(0, 0.57, -0.27)
  const rump = new THREE.Mesh(new THREE.SphereGeometry(0.18, 9, 7), mats.linen)
  rump.position.set(0, 0.56, 0.27)
  bodyGroup.add(body, chest, rump)

  const legCoords: ReadonlyArray<readonly [number, number]> = [
    [-0.1, -0.22],
    [0.1, -0.22],
    [-0.1, 0.22],
    [0.1, 0.22],
  ]
  const legs = legCoords.map(([lx, lz]) => {
    const legPivot = new THREE.Group()
    legPivot.position.set(lx, 0.48, lz)
    legPivot.add(
      cyl(0.036, 0.028, 0.44, 6, 0, -0.23, 0, mats.donkeyMuzzle),
      cyl(0.03, 0.035, 0.05, 6, 0, -0.455, 0, mats.woodDark),
    )
    g.add(legPivot)
    return legPivot
  }) as [THREE.Group, THREE.Group, THREE.Group, THREE.Group]

  const neckPivot = new THREE.Group()
  neckPivot.position.set(0, 0.60, -0.25)
  const neck = cyl(0.085, 0.12, 0.28, 7, 0, 0.12, -0.09, mats.linen)
  neck.rotation.x = 0.45
  const head = box(0.14, 0.15, 0.24, 0, 0.24, -0.21, mats.donkeyMuzzle)
  head.rotation.x = 0.22
  neckPivot.add(neck, head)

  const ears: THREE.Object3D[] = []
  for (const sx of [-0.055, 0.055]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.18, 5), mats.woodDark)
    horn.position.set(sx, 0.36, -0.13)
    horn.rotation.set(-0.55, 0, sx < 0 ? 0.22 : -0.22)
    const ear = box(0.08, 0.025, 0.04, sx * 1.7, 0.26, -0.17, mats.donkeyTan)
    ear.rotation.z = sx < 0 ? 0.35 : -0.35
    neckPivot.add(horn, ear)
    ears.push(ear)
  }
  bodyGroup.add(neckPivot)

  const tailPivot = new THREE.Group()
  tailPivot.position.set(0, 0.64, 0.36)
  const tail = cyl(0.018, 0.012, 0.16, 5, 0, -0.02, 0.06, mats.linen)
  tail.rotation.x = -0.7
  tailPivot.add(tail)
  bodyGroup.add(tailPivot)

  const rig: GoatAnimRig = {
    root: g,
    bodyGroup,
    neckPivot,
    legs,
    ears: [ears[0], ears[1]],
    tailPivot,
  }
  g.userData.rig = rig
  return g
}

export function stepGoatRig(
  rig: GoatAnimRig | undefined,
  elapsed: number,
  phaseOffset: number,
  grazingWeight: number,
  walkingWeight: number,
): void {
  if (!rig) return
  const t = elapsed + phaseOffset
  const stepCycle = Math.sin(t * 5.2) * 0.34 * walkingWeight
  rig.legs[0].rotation.x = stepCycle
  rig.legs[3].rotation.x = stepCycle
  rig.legs[1].rotation.x = -stepCycle
  rig.legs[2].rotation.x = -stepCycle

  rig.bodyGroup.position.y = Math.abs(Math.sin(t * 5.2)) * 0.016 * walkingWeight + Math.sin(t * 2.2) * 0.006
  // Dip neck smoothly to graze, straighten & scan slowly when walking/resting
  rig.neckPivot.rotation.x = 0.82 * grazingWeight + Math.sin(t * 7.6) * 0.08 * grazingWeight
  rig.neckPivot.rotation.y = (1 - grazingWeight) * Math.sin(t * 1.1) * 0.24
  rig.ears[0].rotation.z = 0.35 + Math.sin(t * 4.4) * 0.12
  rig.ears[1].rotation.z = -0.35 - Math.cos(t * 3.8) * 0.12
  rig.tailPivot.rotation.z = Math.sin(t * 5.5) * 0.24
}

export function populateWheatField(
  parent: THREE.Group,
  res: EconomyVisualResources,
  centerX: number,
  centerZ: number,
  width: number,
  depth: number,
  rows: number,
  cols: number,
  stalkHeight: number,
  stalkMat: THREE.Material,
  headMat?: THREE.Material,
  baseY = 0.16,
): void {
  const tillers = 3
  const clumpCount = rows * cols
  const totalStalks = clumpCount * tillers
  const stalkGeo = new THREE.CylinderGeometry(0.012, 0.02, 1, 5)
  stalkGeo.translate(0, 0.5, 0)
  res.geometries.push(stalkGeo)
  const stalks = new THREE.InstancedMesh(stalkGeo, stalkMat, totalStalks)

  let heads: THREE.InstancedMesh | undefined
  if (headMat) {
    const headGeo = new THREE.SphereGeometry(0.03, 6, 5)
    headGeo.scale(0.9, 3.2, 0.9)
    res.geometries.push(headGeo)
    heads = new THREE.InstancedMesh(headGeo, headMat, totalStalks)
  }

  const dummy = new THREE.Object3D()
  let idx = 0
  let sIdx = 0
  for (let r = 0; r < rows; r += 1) {
    const rz = centerZ - depth * 0.43 + (r / Math.max(1, rows - 1)) * depth * 0.86
    for (let c = 0; c < cols; c += 1) {
      const rx = centerX - width * 0.45 + (c / Math.max(1, cols - 1)) * width * 0.9
      const jx = Math.sin(idx * 3.17) * 0.1
      const jz = Math.cos(idx * 2.41) * 0.1
      for (let t = 0; t < tillers; t += 1) {
        const ang = (t / tillers) * Math.PI * 2 + (idx % 5) * 0.4
        const tilt = 0.11 + ((idx + t) % 3) * 0.05
        const ox = Math.cos(ang) * 0.045
        const oz = Math.sin(ang) * 0.045
        const h = stalkHeight * (0.82 + (((idx * 7 + t * 3) % 5) * 0.07))
        const rotX = Math.sin(ang) * tilt
        const rotZ = -Math.cos(ang) * tilt

        dummy.position.set(rx + jx + ox, baseY, rz + jz + oz)
        dummy.rotation.set(rotX, ang, rotZ)
        dummy.scale.set(1, h, 1)
        dummy.updateMatrix()
        stalks.setMatrixAt(sIdx, dummy.matrix)

        if (heads) {
          dummy.position.set(
            rx + jx + ox + Math.cos(ang) * tilt * h * 0.72,
            baseY + h * 0.98,
            rz + jz + oz + Math.sin(ang) * tilt * h * 0.72,
          )
          dummy.rotation.set(rotX * 1.4, ang, rotZ * 1.4)
          dummy.scale.set(1, 1, 1)
          dummy.updateMatrix()
          heads.setMatrixAt(sIdx, dummy.matrix)
        }
        sIdx += 1
      }
      idx += 1
    }
  }
  stalks.instanceMatrix.needsUpdate = true
  stalks.computeBoundingSphere()
  parent.add(stalks)

  if (heads) {
    heads.instanceMatrix.needsUpdate = true
    heads.computeBoundingSphere()
    parent.add(heads)
  }
}
