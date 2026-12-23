import * as THREE from 'three'
import { buildHumanFaceDetails } from '../characters/human-face'

export const ECONOMY_ENVIRONMENT_PALETTE = {
  background: '#aebfb5',
  skyTop: '#4f88a7',
  skyHorizon: '#aebfb5',
  skyBottom: '#748f79',
  fog: '#aebfb5',
  hemisphereSky: '#c8e4e8',
  hemisphereGround: '#607b52',
  sunlight: '#f5f6ec',
  alluvialGround: '#789b52',
  alluvialBank: '#647b48',
  path: '#c0c5a7',
} as const

export type EconomyVisualResources = {
  textures: THREE.Texture[]
  materials: THREE.Material[]
  geometries: THREE.BufferGeometry[]
  waterUniforms: {
    uTime: { value: number }
    uBoatPos: { value: THREE.Vector2 }
    uBoatSpeed: { value: number }
    uSunDir: { value: THREE.Vector3 }
  }
  skyUniforms: {
    uTopColor: { value: THREE.Color }
    uHorizonColor: { value: THREE.Color }
    uBottomColor: { value: THREE.Color }
    uSunDir: { value: THREE.Vector3 }
    uTime: { value: number }
  }
  dustUniforms: { uTime: { value: number } }
  mats: {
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
    valleyBank: THREE.MeshStandardMaterial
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
    animalCream: THREE.MeshStandardMaterial
    fishSilver: THREE.MeshStandardMaterial
    netRope: THREE.MeshStandardMaterial
    netRopeWet: THREE.MeshStandardMaterial
    netFloat: THREE.MeshStandardMaterial
    netWeight: THREE.MeshStandardMaterial
    adminMap: THREE.MeshStandardMaterial
    oldScroll: THREE.MeshStandardMaterial
    stateScroll: THREE.MeshStandardMaterial
    missingScroll: THREE.MeshStandardMaterial
    chamberStone: THREE.MeshStandardMaterial
    flameGlow: THREE.MeshStandardMaterial
    stewardRobe: THREE.MeshStandardMaterial
    stewardTrim: THREE.MeshStandardMaterial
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
  const sunDir = new THREE.Vector3(-30, 38, 20).normalize()
  const waterUniforms = {
    uTime: { value: 0 },
    uBoatPos: { value: new THREE.Vector2(22.8, 14.5) },
    uBoatSpeed: { value: 0 },
    uSunDir: { value: sunDir.clone() },
  }
  const skyUniforms = {
    uTopColor: { value: new THREE.Color(ECONOMY_ENVIRONMENT_PALETTE.skyTop) },
    uHorizonColor: { value: new THREE.Color(ECONOMY_ENVIRONMENT_PALETTE.skyHorizon) },
    uBottomColor: { value: new THREE.Color(ECONOMY_ENVIRONMENT_PALETTE.skyBottom) },
    uSunDir: { value: sunDir.clone() },
    uTime: { value: 0 },
  }
  const dustUniforms = { uTime: { value: 0 } }

  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t)
    return t
  }
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m)
    return m
  }

  const roadTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#bfc3a5'
    ctx.fillRect(0, 0, w, h)
    for (let r = 0; r < 6; r += 1) {
      for (let c = 0; c < 4; c += 1) {
        const off = (r % 2) * 32
        const px = (c * 64 + off) % w
        const py = r * (h / 6)
        ctx.fillStyle = (r + c) % 2 === 0 ? 'rgba(239,244,220,0.14)' : 'rgba(74,86,55,0.12)'
        ctx.fillRect(px + 2, py + 2, 60, h / 6 - 4)
      }
    }
    for (let i = 0; i < 400; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(242,246,222,0.16)' : 'rgba(74,86,55,0.12)'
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

  const animalFurTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#e6e0d5'
    ctx.fillRect(0, 0, w, h)
    // Fine, directional coat flecks: subtle at game distance, never a noisy spotted pattern.
    for (let i = 0; i < 1450; i += 1) {
      const x = (i * 73) % w
      const y = (i * 131) % h
      const len = 2 + (i % 5)
      ctx.strokeStyle = i % 3 === 0
        ? 'rgba(255,252,242,0.24)'
        : i % 3 === 1
          ? 'rgba(66,52,38,0.10)'
          : 'rgba(116,98,76,0.12)'
      ctx.lineWidth = i % 4 === 0 ? 1.5 : 1
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + len, y + ((i % 3) - 1) * 0.7)
      ctx.stroke()
    }
  }, 2, 2, maxAnisotropy))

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

  const adminMapTex = trackTex(makeCanvasTexture(1024, 512, (ctx, w, h) => {
    // Aged papyrus base & double ornamental frame
    ctx.fillStyle = '#e5cfa0'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#5c3c1e'
    ctx.lineWidth = 10
    ctx.strokeRect(10, 10, w - 20, h - 20)
    ctx.strokeStyle = '#a07234'
    ctx.lineWidth = 3
    ctx.strokeRect(22, 22, w - 44, h - 44)

    // Title banner along top
    ctx.fillStyle = 'rgba(104, 68, 32, 0.92)'
    ctx.fillRect(w * 0.24, 28, w * 0.52, 44)
    ctx.strokeStyle = '#eab44f'
    ctx.lineWidth = 2
    ctx.strokeRect(w * 0.24, 28, w * 0.52, 44)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#f8e9c4'
    ctx.font = 'bold 26px "Cairo", "Tajawal", "Segoe UI", sans-serif'
    ctx.fillText('خريطة تنظيم الزراعة والري', w * 0.5, 50)

    // Compass rose in top-right corner
    ctx.fillStyle = '#4b3119'
    ctx.beginPath()
    ctx.moveTo(w - 64, 40)
    ctx.lineTo(w - 50, 74)
    ctx.lineTo(w - 64, 66)
    ctx.lineTo(w - 78, 74)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#4b3119'
    ctx.font = 'bold 18px "Cairo", "Tajawal", sans-serif'
    ctx.fillText('ش', w - 64, 90)

    // Main map viewport area (y: 84 .. 416)
    // Fertile green valley backdrop
    ctx.fillStyle = 'rgba(116, 152, 78, 0.22)'
    ctx.fillRect(150, 86, w - 340, 324)

    // Nile River ribbon along East (right side)
    ctx.fillStyle = '#25738c'
    ctx.beginPath()
    ctx.moveTo(w - 190, 82)
    ctx.quadraticCurveTo(w - 220, 245, w - 180, 412)
    ctx.lineTo(w - 66, 412)
    ctx.quadraticCurveTo(w - 106, 245, w - 76, 82)
    ctx.closePath()
    ctx.fill()
    // Subtle Nile wave strokes
    ctx.strokeStyle = 'rgba(218, 242, 248, 0.42)'
    ctx.lineWidth = 2
    for (let wy = 112; wy < 395; wy += 36) {
      ctx.beginPath()
      ctx.moveTo(w - 165, wy)
      ctx.quadraticCurveTo(w - 135, wy - 6, w - 105, wy)
      ctx.stroke()
    }
    ctx.fillStyle = '#f2fbff'
    ctx.font = 'bold 20px "Cairo", "Tajawal", sans-serif'
    ctx.fillText('نهر النيل', w - 132, 250)

    // Market canal basin branching west into harbor
    ctx.fillStyle = '#338aa3'
    ctx.fillRect(w - 292, 168, 128, 38)

    // Three irrigation canals extending west from Nile
    ctx.fillStyle = '#3d99b0'
    for (const cy of [154, 248, 336]) {
      ctx.fillRect(140, cy, w - 310, 14)
    }
    // Sluice feeder connector on west bank
    ctx.fillRect(184, 260, 14, 78)

    // Main dirt roads connecting zones
    ctx.strokeStyle = '#c49d62'
    ctx.lineWidth = 8
    ctx.beginPath()
    ctx.moveTo(476, 128)
    ctx.lineTo(476, 388)
    ctx.moveTo(192, 126)
    ctx.lineTo(476, 126)
    ctx.moveTo(476, 304)
    ctx.lineTo(725, 304)
    ctx.stroke()

    // Helper for labeled map boxes
    const drawSite = (x: number, y: number, bw: number, bh: number, fill: string, stroke: string, label: string, subY = 0) => {
      ctx.fillStyle = fill
      ctx.fillRect(x, y, bw, bh)
      ctx.strokeStyle = stroke
      ctx.lineWidth = 3
      ctx.strokeRect(x, y, bw, bh)
      ctx.fillStyle = '#2d1c0d'
      ctx.font = 'bold 17px "Cairo", "Tajawal", sans-serif'
      ctx.fillText(label, x + bw * 0.5, y + bh * 0.5 + subY)
    }

    // Cultivated sowing & harvest plots with wheat marks
    drawSite(246, 184, 152, 54, '#6b9c46', '#3d5e24', 'حقول البذر')
    drawSite(516, 184, 158, 54, '#dfb14d', '#8c6618', 'حقول الحصاد')
    drawSite(216, 356, 156, 44, '#5e8e3f', '#3d5e24', 'أراضٍ زراعية')

    // Sluice gate symbol (west canal junction)
    ctx.fillStyle = '#2e6b7f'
    ctx.beginPath()
    ctx.arc(191, 286, 16, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#f2cc6b'
    ctx.lineWidth = 3
    ctx.stroke()
    ctx.fillStyle = '#2d1c0d'
    ctx.font = 'bold 16px "Cairo", "Tajawal", sans-serif'
    ctx.fillText('بوابة الري', 102, 288)

    // State Administration (NW)
    drawSite(58, 96, 148, 52, '#d8be8e', '#5a3a1e', 'مبنى الإدارة')
    // Market & Scale (North-center)
    drawSite(400, 96, 164, 52, '#bf5a3b', '#6d2a16', 'السوق والميزان')
    ctx.fillStyle = '#fff5e4'
    ctx.font = 'bold 16px "Cairo", "Tajawal", sans-serif'
    ctx.fillText('السوق والميزان', 482, 122)
    // Canal Harbor Dock
    ctx.fillStyle = '#2d1c0d'
    ctx.font = 'bold 15px "Cairo", "Tajawal", sans-serif'
    ctx.fillText('مرسى السوق', w - 230, 155)

    // Granary & Scribe (SE)
    drawSite(566, 274, 154, 54, '#9e623d', '#4d2b16', '')
    ctx.fillStyle = '#fff4de'
    ctx.font = 'bold 17px "Cairo", "Tajawal", sans-serif'
    ctx.fillText('المخزن والكاتب', 643, 301)

    // Fishing Pier (East riverbank)
    drawSite(728, 284, 96, 44, '#8b5e36', '#422810', '')
    ctx.fillStyle = '#fff4de'
    ctx.font = 'bold 16px "Cairo", "Tajawal", sans-serif'
    ctx.fillText('المرفأ', 776, 306)

    // Return Gateway (South-center)
    drawSite(402, 358, 152, 42, '#eab44f', '#6b4710', 'بوابة العودة')

    // Canal label
    ctx.fillStyle = '#154454'
    ctx.font = 'bold 15px "Cairo", "Tajawal", sans-serif'
    ctx.fillText('قنوات الري', 385, 146)

    // Bottom Legend Strip (y: 422 .. 482)
    ctx.fillStyle = 'rgba(246, 232, 198, 0.92)'
    ctx.fillRect(36, 422, w - 72, 58)
    ctx.strokeStyle = '#7a5429'
    ctx.lineWidth = 2
    ctx.strokeRect(36, 422, w - 72, 58)

    const legendItems: Array<[number, string, string, string]> = [
      [w - 115, '#25738c', 'rect', 'نهر / قناة'],
      [w - 290, '#6b9c46', 'rect', 'حقول البذر'],
      [w - 470, '#dfb14d', 'rect', 'حقول الحصاد'],
      [w - 650, '#9e623d', 'rect', 'مبانٍ ومخزن'],
      [w - 835, '#2ea88d', 'ring', 'هدفك التالي'],
    ]
    for (const [lx, color, shape, text] of legendItems) {
      if (shape === 'rect') {
        ctx.fillStyle = color
        ctx.fillRect(lx + 38, 441, 20, 20)
        ctx.strokeStyle = '#3b2410'
        ctx.lineWidth = 1.5
        ctx.strokeRect(lx + 38, 441, 20, 20)
      } else {
        ctx.strokeStyle = color
        ctx.lineWidth = 4
        ctx.beginPath()
        ctx.arc(lx + 48, 451, 9, 0, Math.PI * 2)
        ctx.stroke()
      }
      ctx.fillStyle = '#36210f'
      ctx.textAlign = 'right'
      ctx.font = 'bold 16px "Cairo", "Tajawal", sans-serif'
      ctx.fillText(text, lx + 28, 452)
    }
  }, 1, 1, maxAnisotropy))
  adminMapTex.wrapS = THREE.ClampToEdgeWrapping
  adminMapTex.wrapT = THREE.ClampToEdgeWrapping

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

  // Procedural twisted linen / plant-fibre rope texture (map + bumpMap)
  const ropeTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#c4a878'
    ctx.fillRect(0, 0, w, h)
    // Diagonal helical ply ridges rendered via fillRect bands for universal canvas compatibility
    const bandColors = ['#5e472b', '#8d6e43', '#bfa06f', '#d9c194', '#b49360', '#7c5f38']
    const bandW = 4
    for (let y = 0; y < h; y += 2) {
      const shift = Math.floor(y * 1.15)
      for (let x = -24; x < w + 24; x += 24) {
        for (let b = 0; b < bandColors.length; b += 1) {
          ctx.fillStyle = bandColors[b]
          ctx.fillRect((x + shift + b * bandW) % w, y, bandW + 1, 2)
        }
      }
    }
    // Fine organic plant-fibre striations
    for (let i = 0; i < 650; i += 1) {
      const x = (i * 47) % w
      const y = (i * 83) % h
      ctx.fillStyle = i % 3 === 0 ? 'rgba(240, 224, 188, 0.30)' : 'rgba(62, 46, 24, 0.28)'
      ctx.fillRect(x, y, 4, 2)
    }
  }, 2, 4, maxAnisotropy))

  const makeWaterMat = (color: string, waveAmp: number, opacity: number, isCanal = false) => {
    const m = trackMat(new THREE.MeshStandardMaterial({
      color,
      roughness: 0.12,
      metalness: 0.22,
      transparent: true,
      opacity,
    }))
    m.onBeforeCompile = shader => {
      shader.uniforms.uTime = waterUniforms.uTime
      shader.uniforms.uBoatPos = waterUniforms.uBoatPos
      shader.uniforms.uBoatSpeed = waterUniforms.uBoatSpeed
      shader.uniforms.uSunDir = waterUniforms.uSunDir
      shader.vertexShader = `uniform float uTime;\nvarying vec3 vWorldPos;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 wBase = modelMatrix * vec4(transformed, 1.0);
        float swell = sin(wBase.x * 0.55 + uTime * 1.45) * 0.55 + cos(wBase.z * 0.48 - uTime * 1.15) * 0.45;
        transformed.z += swell * ${waveAmp.toFixed(4)};
        vec4 wFinal = modelMatrix * vec4(transformed, 1.0);
        vWorldPos = wFinal.xyz;`,
      )
      const flowCoord = isCanal
        ? 'vec2(vWorldPos.x * 0.85 - uTime * 0.42, vWorldPos.z * 1.15)'
        : 'vec2(vWorldPos.x * 0.72, vWorldPos.z * 0.62 - uTime * 0.48)'
      const shoreBlock = isCanal
        ? `float shoreEdge = 0.0;`
        : `float distWest = max(0.0, vWorldPos.x - 18.85);
           float distEast = max(0.0, 29.85 - vWorldPos.x);
           float bankDist = min(distWest, distEast);
           float inMainNile = step(18.6, vWorldPos.x) * step(vWorldPos.x, 30.1);
           float lap = sin(bankDist * 9.0 - uTime * 2.1 + sin(vWorldPos.z * 0.85) * 1.6) * 0.5 + 0.5;
           float shoreEdge = inMainNile * (1.0 - smoothstep(0.0, 1.35, bankDist)) * (0.48 + 0.52 * lap);`
      shader.fragmentShader = `uniform float uTime;\nuniform vec2 uBoatPos;\nuniform float uBoatSpeed;\nuniform vec3 uSunDir;\nvarying vec3 vWorldPos;\n${shader.fragmentShader}`.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 fuv = ${flowCoord};
        float r1 = sin(fuv.x * 3.1 + sin(fuv.y * 2.4 + fuv.x * 1.3 + uTime * 0.68) * 1.35 + uTime * 0.9) * 0.5 + 0.5;
        float r2 = cos(fuv.y * 4.3 - sin(fuv.x * 3.2 - fuv.y * 1.5 - uTime * 0.58) * 1.15 - uTime * 1.2) * 0.5 + 0.5;
        float r3 = sin((fuv.x * 2.3 - fuv.y * 1.4) * 5.2 + sin(fuv.y * 2.7 + uTime * 0.8) * 0.9 + uTime * 2.1) * 0.5 + 0.5;
        float ripple = r1 * 0.42 + r2 * 0.33 + r3 * 0.25;
        float crest = smoothstep(0.68, 0.95, ripple);

        // Soft animated concentric ripples emanating around the Nile boat
        float bDist = length(vWorldPos.xz - uBoatPos);
        float boatEnv = (1.0 - smoothstep(0.95, 6.2, bDist)) * smoothstep(0.45, 1.25, bDist);
        float boatWave = (sin(bDist * 7.2 - uTime * 4.0) * 0.5 + 0.5) * boatEnv * (0.36 + 0.64 * clamp(uBoatSpeed, 0.0, 1.0));

        ${shoreBlock}

        // Silky flowing river modulation, turquoise crests, and grazing sky Fresnel sheen
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - clamp(viewDir.y, 0.0, 1.0), 2.5);
        vec3 skyTint = vec3(0.56, 0.76, 0.88);
        vec3 crestTint = vec3(0.18, 0.56, 0.66);
        vec3 waterBase = diffuseColor.rgb * (0.80 + ripple * 0.36);
        waterBase = mix(waterBase, crestTint, crest * 0.20);
        diffuseColor.rgb = mix(waterBase, skyTint, fresnel * 0.38);

        // Specular sunlight sparkle drifting over flowing ripples
        vec3 fakeNorm = normalize(vec3((r1 - 0.5) * 0.30, 1.0, (r2 - 0.5) * 0.30));
        vec3 halfVec = normalize(uSunDir + viewDir);
        float glint = pow(max(dot(fakeNorm, halfVec), 0.0), 64.0) * (0.50 + 0.35 * r3);

        float foam = clamp(shoreEdge * 0.48 + boatWave * 0.38 + crest * 0.025, 0.0, 0.56);
        diffuseColor.rgb += vec3(0.015 + glint * 1.05, 0.036 + glint * 0.96, 0.048 + glint * 0.72);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.90, 0.96, 0.94), foam);`,
      )
    }
    return m
  }

  const mats = {
    sandPath: trackMat(new THREE.MeshStandardMaterial({ map: roadTex, color: ECONOMY_ENVIRONMENT_PALETTE.path, roughness: 0.92, metalness: 0 })),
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
    valleyMeadow: trackMat(new THREE.MeshStandardMaterial({ map: valleyTex, color: ECONOMY_ENVIRONMENT_PALETTE.alluvialGround, roughness: 0.94, metalness: 0 })),
    valleyBank: trackMat(new THREE.MeshStandardMaterial({ map: valleyTex, color: ECONOMY_ENVIRONMENT_PALETTE.alluvialBank, roughness: 0.98, metalness: 0 })),
    waterNile: makeWaterMat('#185e78', 0.026, 0.9, false),
    waterCanal: makeWaterMat('#227996', 0.012, 0.88, true),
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
    donkeyGrey: trackMat(new THREE.MeshStandardMaterial({ map: animalFurTex, bumpMap: animalFurTex, bumpScale: 0.012, color: '#89847d', roughness: 0.96 })),
    donkeyTan: trackMat(new THREE.MeshStandardMaterial({ map: animalFurTex, bumpMap: animalFurTex, bumpScale: 0.012, color: '#ad906e', roughness: 0.96 })),
    donkeyMuzzle: trackMat(new THREE.MeshStandardMaterial({ color: '#c6ad92', roughness: 0.92 })),
    animalCream: trackMat(new THREE.MeshStandardMaterial({ map: animalFurTex, bumpMap: animalFurTex, bumpScale: 0.010, color: '#e3d7c0', roughness: 0.97 })),
    fishSilver: trackMat(new THREE.MeshStandardMaterial({ color: '#a9bbc1', roughness: 0.52, metalness: 0.16 })),
    netRope: trackMat(new THREE.MeshStandardMaterial({ map: ropeTex, bumpMap: ropeTex, bumpScale: 0.018, color: '#be9e6b', roughness: 0.94, metalness: 0 })),
    netRopeWet: trackMat(new THREE.MeshStandardMaterial({ map: ropeTex, bumpMap: ropeTex, bumpScale: 0.022, color: '#785e3b', roughness: 0.80, metalness: 0 })),
    netFloat: trackMat(new THREE.MeshStandardMaterial({ color: '#9c7442', roughness: 0.90, metalness: 0 })),
    netWeight: trackMat(new THREE.MeshStandardMaterial({ color: '#6b4f3e', roughness: 0.96, metalness: 0 })),
    adminMap: trackMat(new THREE.MeshStandardMaterial({ map: adminMapTex, roughness: 0.74 })),
    oldScroll: trackMat(new THREE.MeshStandardMaterial({ map: oldScrollTex, roughness: 0.78 })),
    stateScroll: trackMat(new THREE.MeshStandardMaterial({ map: stateScrollTex, roughness: 0.76 })),
    missingScroll: trackMat(new THREE.MeshStandardMaterial({ map: missingScrollTex, emissive: '#8e5b1e', emissiveIntensity: 0.36, roughness: 0.6 })),
    chamberStone: trackMat(new THREE.MeshStandardMaterial({ map: stoneDarkTex, color: '#7f6953', roughness: 0.9, metalness: 0.04 })),
    flameGlow: trackMat(new THREE.MeshStandardMaterial({ color: '#ffcf6b', emissive: '#ff8a1f', emissiveIntensity: 1.5, roughness: 0.3 })),
    stewardRobe: trackMat(new THREE.MeshStandardMaterial({ color: '#1f5e6e', roughness: 0.78, metalness: 0.05 })),
    stewardTrim: trackMat(new THREE.MeshStandardMaterial({ color: '#9e3e28', roughness: 0.76, metalness: 0.04 })),
  }

  return {
    textures,
    materials,
    geometries,
    waterUniforms,
    skyUniforms,
    dustUniforms,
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
      uniform float uTime;
      varying vec3 vWorldDir;
      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, -1.0, 1.0);
        vec3 skyLow = vec3(0.78, 0.86, 0.84);
        vec3 skyMid = vec3(0.40, 0.66, 0.74);
        vec3 sky;
        if (h >= 0.0) {
          vec3 band1 = mix(uHorizonColor, skyLow, smoothstep(0.0, 0.14, h));
          vec3 band2 = mix(band1, skyMid, smoothstep(0.10, 0.38, h));
          sky = mix(band2, uTopColor, smoothstep(0.32, 0.92, h));
        } else {
          sky = mix(uHorizonColor, uBottomColor, clamp(-h * 3.0, 0.0, 1.0));
        }

        // Faint drifting high-altitude Nile-valley cloud wisps
        if (h > 0.06) {
          float cloudBand = sin(dir.x * 6.5 + dir.z * 3.2 + uTime * 0.018) * cos(dir.z * 5.0 - dir.x * 2.1 + uTime * 0.012);
          float cloudMask = smoothstep(0.30, 0.82, cloudBand) * smoothstep(0.06, 0.24, h) * (1.0 - smoothstep(0.48, 0.88, h));
          sky = mix(sky, vec3(0.92, 0.96, 0.90), cloudMask * 0.20);
        }

        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        sky += vec3(0.14, 0.17, 0.14) * pow(sunDot, 22.0);
        sky += vec3(0.32, 0.36, 0.28) * pow(sunDot, 240.0);
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  })
  // Keep radius strictly inside ExplorerController camera.far (180) so the dome never clips into background polygon holes
  const skyGeo = new THREE.SphereGeometry(152, 32, 20)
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

function addAnimalEllipsoid(
  parent: THREE.Object3D,
  geometry: THREE.SphereGeometry,
  name: string,
  material: THREE.Material,
  position: readonly [number, number, number],
  scale: readonly [number, number, number],
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = name
  mesh.position.set(position[0], position[1], position[2])
  mesh.scale.set(scale[0], scale[1], scale[2])
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

function addAnimalTube(
  res: EconomyVisualResources,
  parent: THREE.Object3D,
  name: string,
  points: readonly THREE.Vector3[],
  radius: number,
  material: THREE.Material,
  tubularSegments = 10,
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3([...points])
  const geometry = new THREE.TubeGeometry(curve, tubularSegments, radius, 6, false)
  res.geometries.push(geometry)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = name
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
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


export function buildFishBasket(res: EconomyVisualResources, radius = 0.36, height = 0.34): THREE.Group {
  const { mats } = res
  const basket = buildWickerBasket(mats.wicker, undefined, radius, height)
  basket.name = 'fish-filled wicker basket'

  // Keep the contents as separate, readable fish silhouettes instead of one smooth mound.
  // Geometry is shared by the fish within this basket and registered for world cleanup.
  const bodyGeometry = new THREE.SphereGeometry(0.5, 12, 8)
  const tailGeometry = new THREE.ConeGeometry(radius * 0.18, radius * 0.42, 4)
  const snoutGeometry = new THREE.ConeGeometry(radius * 0.15, radius * 0.28, 6)
  const dorsalGeometry = new THREE.ConeGeometry(radius * 0.11, radius * 0.24, 4)
  const eyeGeometry = new THREE.SphereGeometry(1, 8, 6)
  res.geometries.push(bodyGeometry, tailGeometry, snoutGeometry, dorsalGeometry, eyeGeometry)

  const fishLayout = [
    { x: -0.08, z: -0.17, layer: 0, yaw: -0.08 },
    { x: 0.05, z: 0.00, layer: 0.055, yaw: 0.62 },
    { x: -0.02, z: 0.17, layer: 0.11, yaw: -0.60 },
  ] as const

  fishLayout.forEach((layout, index) => {
    const number = index + 1
    const fish = new THREE.Group()
    fish.name = `basket fish ${number}`
    fish.position.set(layout.x * radius, height * 0.68 + layout.layer * radius, layout.z * radius)
    fish.rotation.y = layout.yaw

    const body = new THREE.Mesh(bodyGeometry, mats.fishSilver)
    body.name = `basket fish ${number} body`
    body.scale.set(radius * 1.52, radius * 0.36, radius * 0.62)
    body.castShadow = true
    body.receiveShadow = true

    const tail = new THREE.Mesh(tailGeometry, mats.fishSilver)
    tail.name = `basket fish ${number} tail`
    tail.position.set(-radius * 0.72, 0, 0)
    tail.rotation.z = Math.PI / 2
    tail.castShadow = true

    const snout = new THREE.Mesh(snoutGeometry, mats.fishSilver)
    snout.name = `basket fish ${number} snout`
    snout.position.set(radius * 0.72, 0, 0)
    snout.rotation.z = -Math.PI / 2
    snout.castShadow = true

    const dorsal = new THREE.Mesh(dorsalGeometry, mats.fishSilver)
    dorsal.name = `basket fish ${number} dorsal fin`
    dorsal.position.set(-radius * 0.02, radius * 0.16, 0)
    dorsal.castShadow = true

    const eye = new THREE.Mesh(eyeGeometry, mats.woodDark)
    eye.name = `basket fish ${number} eye`
    eye.scale.setScalar(radius * 0.055)
    eye.position.set(radius * 0.40, radius * 0.09, radius * 0.18)

    fish.add(body, tail, snout, dorsal, eye)
    basket.add(fish)
  })

  return basket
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
  examineBlend: number
}

export type StewardAnimRig = {
  root: THREE.Group
  torsoPivot: THREE.Group
  headPivot: THREE.Group
  leftArmPivot: THREE.Group
  rightArmPivot: THREE.Group
  attentiveBlend: number
  speakBlend: number
}

export type DonkeyAnimRig = {
  root: THREE.Group
  bodyGroup: THREE.Group
  neckPivot: THREE.Group
  headPivot: THREE.Group
  legs: [THREE.Group, THREE.Group, THREE.Group, THREE.Group]
  ears: [THREE.Object3D, THREE.Object3D]
  tailPivot: THREE.Group
  reinsLeft?: THREE.Mesh
  reinsRight?: THREE.Mesh
  bridleAnchorLeft?: THREE.Object3D
  bridleAnchorRight?: THREE.Object3D
}

export type GoatAnimRig = {
  root: THREE.Group
  bodyGroup: THREE.Group
  neckPivot: THREE.Group
  facePivot: THREE.Group
  legs: [THREE.Group, THREE.Group, THREE.Group, THREE.Group]
  ears: [THREE.Object3D, THREE.Object3D]
  tailPivot: THREE.Group
}

export type CattleAnimRig = {
  root: THREE.Group
  bodyGroup: THREE.Group
  neckPivot: THREE.Group
  headPivot: THREE.Group
  legs: [THREE.Group, THREE.Group, THREE.Group, THREE.Group]
  ears: [THREE.Object3D, THREE.Object3D]
  tailPivot: THREE.Group
}

export type BirdAnimRig = {
  root: THREE.Group
  leftWing: THREE.Group
  rightWing: THREE.Group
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
  // Pleated white Egyptian shendyt kilt with rich lapis-blue apron trim & golden girdle sash for strong visual contrast
  g.add(cyl(0.18, 0.23, 0.52, 12, 0, 0.76, 0, mats.linenKilt))
  g.add(cyl(0.19, 0.19, 0.08, 12, 0, 1.02, 0, mats.gold))
  g.add(box(0.14, 0.48, 0.042, 0, 0.77, 0.205, mats.lapis))
  g.add(box(0.08, 0.44, 0.046, 0, 0.77, 0.212, mats.linenKilt))

  // Articulated waist/torso pivot at y = 1.02
  const torsoPivot = new THREE.Group()
  torsoPivot.position.set(0, 1.02, 0)
  // Muscular warm-ochre torso, deep lapis royal scribe mantle strip & broad usekh collar necklace
  torsoPivot.add(cyl(0.215, 0.175, 0.52, 12, 0, 0.28, 0, mats.skinWarm))
  torsoPivot.add(cyl(0.225, 0.245, 0.11, 14, 0, 0.47, 0, mats.lapis))
  torsoPivot.add(cyl(0.205, 0.215, 0.045, 14, 0, 0.525, 0, mats.gold))
  const sash = box(0.115, 0.60, 0.255, -0.05, 0.29, 0.008, mats.lapis)
  sash.rotation.z = -0.36
  const sashTrim = box(0.036, 0.60, 0.262, -0.05, 0.29, 0.008, mats.gold)
  sashTrim.rotation.z = -0.36
  torsoPivot.add(sash, sashTrim)
  torsoPivot.add(cyl(0.065, 0.075, 0.12, 10, 0, 0.59, 0, mats.skinWarm))

  // Articulated head pivot
  const headPivot = new THREE.Group()
  headPivot.position.set(0, 0.65, 0)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), mats.skinWarm)
  head.position.set(0, 0.10, 0.01)
  head.scale.set(0.92, 1.08, 0.98)
  headPivot.add(head)
  headPivot.add(buildHumanFaceDetails({ skin: mats.skinWarm, eyeWhite: mats.linen, dark: mats.hairDark, lip: mats.terracotta }))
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
    examineBlend: 0,
  }
  g.userData.rig = rig
  return g
}

function intermittentNpcLookWeight(elapsed: number, phase: number): number {
  // Nearby NPCs acknowledge the player with occasional short glances, not a fixed stare.
  const glancePulse = Math.pow(Math.max(0, Math.sin(elapsed * 0.72 + phase)), 10)
  return 0.08 + 0.42 * glancePulse
}

export function stepScribeRig(
  rig: ScribeAnimRig | undefined,
  elapsed: number,
  dt: number,
  playerDistance: number,
  isHandoverOrConfirmed: boolean,
  lookAngleDelta: number,
  isExamining = false,
): void {
  if (!rig) return
  const alpha = 1 - Math.exp(-5.5 * Math.min(dt, 0.1))
  const targetAttentive = playerDistance < 5.4 ? 1 : 0
  const targetHandover = isHandoverOrConfirmed ? 1 : 0
  const targetExamine = isExamining ? 1 : 0
  rig.attentiveBlend += (targetAttentive - rig.attentiveBlend) * alpha
  rig.handoverBlend += (targetHandover - rig.handoverBlend) * alpha
  rig.examineBlend += (targetExamine - rig.examineBlend) * alpha

  const att = rig.attentiveBlend
  const hand = rig.handoverBlend
  const exam = rig.examineBlend
  const writeActive = Math.max(0, 1 - Math.max(att, hand, exam))

  // Subtle steady breathing; bows slightly closer when examining the register seals
  rig.torsoPivot.position.y = 1.02 + Math.sin(elapsed * 2.1) * 0.007
  rig.torsoPivot.rotation.x = -0.05 * writeActive + 0.06 * hand + 0.12 * exam
  rig.torsoPivot.rotation.y = Math.sin(elapsed * 0.7) * 0.03 * writeActive

  // The scribe keeps working, with brief glances nearby and direct eye contact during handover.
  const clampedLook = THREE.MathUtils.clamp(lookAngleDelta, -0.82, 0.82)
  const idleLookYaw = Math.sin(elapsed * 0.55) * 0.18 * Math.max(0, Math.sin(elapsed * 0.25))
  const greetingLook = Math.max(hand, att * intermittentNpcLookWeight(elapsed, 0.35))
  rig.headPivot.rotation.y = THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(idleLookYaw, clampedLook, greetingLook),
    Math.sin(elapsed * 3.1) * 0.14,
    exam,
  )
  rig.headPivot.rotation.x = THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(0.14 + Math.sin(elapsed * 1.4) * 0.04, -0.04 + Math.sin(elapsed * 2.6) * 0.05 * hand, Math.max(att, hand)),
    0.26 + Math.sin(elapsed * 4.2) * 0.05,
    exam,
  )

  // Left arm lifts scroll forward clearly during active examination and handover
  rig.leftArmPivot.rotation.x = -0.18 * hand - 0.06 * att - 0.34 * exam + Math.sin(elapsed * 2.1) * 0.015
  rig.leftArmPivot.rotation.z = 0.06 * hand + 0.08 * exam

  // Right arm scribbles while idle, greets on approach, or carefully traces/checks the register during examination
  const scribbleX = Math.sin(elapsed * 6.2) * 0.055 * writeActive
  const scribbleY = Math.cos(elapsed * 4.7) * 0.065 * writeActive
  const examGestureX = Math.sin(elapsed * 5.2) * 0.08 * exam
  const examGestureY = Math.cos(elapsed * 3.4) * 0.09 * exam
  rig.rightArmPivot.rotation.x = scribbleX + examGestureX - 0.34 * att - 0.22 * hand - 0.42 * exam
  rig.rightArmPivot.rotation.y = scribbleY + examGestureY + 0.18 * att
  rig.rightArmPivot.rotation.z = -0.12 * att - 0.14 * hand - 0.24 * exam
}

export function buildStylizedSteward(res: EconomyVisualResources): THREE.Group {
  const { mats } = res
  const g = new THREE.Group()
  g.name = 'agriculture steward NPC'

  // Woven reed mat anchored flush at NPC origin
  g.add(cyl(0.60, 0.62, 0.04, 14, 0, 0.02, 0, mats.thatch))
  // Sandals & ankles
  for (const sx of [-0.11, 0.11]) {
    g.add(box(0.11, 0.04, 0.24, sx, 0.06, 0.04, mats.woodDark))
    g.add(cyl(0.052, 0.048, 0.46, 8, sx, 0.31, 0, mats.skinWarm))
  }
  // Full-length pleated Ancient Egyptian administrator linen robe with deep teal-lapis lower band
  g.add(cyl(0.19, 0.26, 0.56, 12, 0, 0.74, 0, mats.linenKilt))
  g.add(cyl(0.245, 0.265, 0.12, 12, 0, 0.50, 0, mats.stewardRobe))
  g.add(cyl(0.20, 0.20, 0.08, 12, 0, 1.02, 0, mats.stewardTrim))
  g.add(box(0.09, 0.09, 0.05, 0, 1.02, 0.20, mats.gold))
  g.add(box(0.12, 0.52, 0.045, 0, 0.74, 0.22, mats.stewardRobe))

  // Articulated waist/torso pivot
  const torsoPivot = new THREE.Group()
  torsoPivot.position.set(0, 1.02, 0)
  // Upper tunic in deep Nile teal with broad gold-and-crimson usekh collar
  torsoPivot.add(cyl(0.22, 0.185, 0.54, 12, 0, 0.28, 0, mats.stewardRobe))
  torsoPivot.add(cyl(0.23, 0.25, 0.10, 14, 0, 0.48, 0, mats.stewardTrim))
  torsoPivot.add(cyl(0.21, 0.22, 0.045, 14, 0, 0.535, 0, mats.gold))
  const sash = box(0.10, 0.58, 0.25, 0.05, 0.29, 0.01, mats.linenKilt)
  sash.rotation.z = 0.36
  torsoPivot.add(sash)
  torsoPivot.add(cyl(0.064, 0.074, 0.12, 10, 0, 0.60, 0, mats.skinWarm))

  // Articulated head pivot with Egyptian bob wig & gold headband
  const headPivot = new THREE.Group()
  headPivot.position.set(0, 0.66, 0)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.142, 12, 10), mats.skinWarm)
  head.position.set(0, 0.10, 0.01)
  head.scale.set(0.92, 1.08, 0.98)
  headPivot.add(head)
  headPivot.add(buildHumanFaceDetails({ skin: mats.skinWarm, eyeWhite: mats.linen, dark: mats.hairDark, lip: mats.terracotta }))
  const wigCrown = new THREE.Mesh(new THREE.SphereGeometry(0.158, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.60), mats.hairDark)
  wigCrown.position.set(0, 0.12, -0.01)
  headPivot.add(wigCrown)
  for (const sx of [-0.115, 0.115]) {
    headPivot.add(box(0.078, 0.23, 0.16, sx, 0.06, -0.02, mats.hairDark))
  }
  headPivot.add(box(0.18, 0.21, 0.12, 0, 0.07, -0.11, mats.hairDark))
  const circlet = new THREE.Mesh(new THREE.TorusGeometry(0.153, 0.015, 6, 16), mats.gold)
  circlet.rotation.x = Math.PI / 2
  circlet.position.set(0, 0.17, -0.01)
  headPivot.add(circlet)
  torsoPivot.add(headPivot)

  // Left arm holding rolled cadastral map scroll
  const leftArmPivot = new THREE.Group()
  leftArmPivot.position.set(-0.25, 0.46, 0.02)
  const lUpper = cyl(0.054, 0.048, 0.28, 8, 0, -0.10, 0.02, mats.stewardRobe)
  lUpper.rotation.z = 0.22
  lUpper.rotation.x = -0.32
  const lFore = cyl(0.044, 0.04, 0.26, 8, 0.02, -0.24, 0.18, mats.skinWarm)
  lFore.rotation.x = Math.PI * 0.42
  const mapRoll = cyl(0.036, 0.036, 0.36, 10, 0.08, -0.23, 0.28, mats.adminMap)
  mapRoll.rotation.z = Math.PI * 0.36
  const rollBand = cyl(0.04, 0.04, 0.05, 10, 0.08, -0.23, 0.28, mats.stewardTrim)
  rollBand.rotation.z = Math.PI * 0.36
  leftArmPivot.add(lUpper, lFore, mapRoll, rollBand)
  torsoPivot.add(leftArmPivot)

  // Right arm holding bronze-tipped administrator's measuring staff & gesturing to the map
  const rightArmPivot = new THREE.Group()
  rightArmPivot.position.set(0.25, 0.46, 0.02)
  const rUpper = cyl(0.054, 0.048, 0.28, 8, 0, -0.10, 0.02, mats.stewardRobe)
  rUpper.rotation.z = -0.22
  rUpper.rotation.x = -0.25
  const rFore = cyl(0.044, 0.04, 0.26, 8, -0.04, -0.24, 0.19, mats.skinWarm)
  rFore.rotation.x = Math.PI * 0.38
  const staff = cyl(0.018, 0.022, 1.38, 7, -0.05, -0.34, 0.28, mats.woodDark)
  const staffCap = new THREE.Mesh(new THREE.OctahedronGeometry(0.048, 0), mats.gold)
  staffCap.position.set(-0.05, 0.37, 0.28)
  rightArmPivot.add(rUpper, rFore, staff, staffCap)
  torsoPivot.add(rightArmPivot)

  g.add(torsoPivot)
  const rig: StewardAnimRig = {
    root: g,
    torsoPivot,
    headPivot,
    leftArmPivot,
    rightArmPivot,
    attentiveBlend: 0,
    speakBlend: 0,
  }
  g.userData.rig = rig
  return g
}

export function stepStewardRig(
  rig: StewardAnimRig | undefined,
  elapsed: number,
  dt: number,
  playerDistance: number,
  isSpeaking: boolean,
  lookAngleDelta: number,
): void {
  if (!rig) return
  const alpha = 1 - Math.exp(-5.5 * Math.min(dt, 0.1))
  const targetAtt = playerDistance < 5.6 ? 1 : 0
  const targetSpeak = isSpeaking ? 1 : 0
  rig.attentiveBlend += (targetAtt - rig.attentiveBlend) * alpha
  rig.speakBlend += (targetSpeak - rig.speakBlend) * alpha

  const att = rig.attentiveBlend
  const spk = rig.speakBlend
  const sway = Math.sin(elapsed * 1.45)

  // Calm breathing + expressive posture while speaking
  rig.torsoPivot.position.y = 1.02 + Math.sin(elapsed * 2.0 + 0.9) * 0.008
  rig.torsoPivot.rotation.y = sway * 0.03 * (1 - spk) + Math.sin(elapsed * 2.2) * 0.08 * spk
  rig.torsoPivot.rotation.x = 0.04 * spk

  // The steward gives occasional nearby glances; speaking keeps natural direct eye contact.
  const clampedLook = THREE.MathUtils.clamp(lookAngleDelta, -0.82, 0.82)
  const idleYaw = Math.sin(elapsed * 0.45) * 0.16
  const greetingLook = Math.max(spk, att * intermittentNpcLookWeight(elapsed, 1.1))
  rig.headPivot.rotation.y = THREE.MathUtils.lerp(idleYaw, clampedLook, greetingLook)
  rig.headPivot.rotation.x = Math.sin(elapsed * 3.1) * 0.07 * spk + Math.sin(elapsed * 1.2) * 0.025

  // Left arm lifts the rolled map slightly forward when explaining
  rig.leftArmPivot.rotation.x = -0.22 * spk - 0.08 * att + Math.sin(elapsed * 2.1) * 0.02
  rig.leftArmPivot.rotation.z = 0.08 * spk

  // Right arm raises staff/hand in clear speaking gesture toward player and wall map
  rig.rightArmPivot.rotation.x = -0.35 * spk - 0.14 * att + Math.sin(elapsed * 3.8) * 0.12 * spk
  rig.rightArmPivot.rotation.z = -0.22 * spk - 0.08 * att
  rig.rightArmPivot.rotation.y = Math.cos(elapsed * 2.4) * 0.16 * spk
}

export function buildNpcQuestBeacon(res: EconomyVisualResources, colorHex = '#42c3a2', emissiveHex = '#105d4e'): THREE.Group {
  const beacon = new THREE.Group()
  beacon.name = 'npc-quest-beacon'
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: emissiveHex,
    emissiveIntensity: 0.95,
    roughness: 0.25,
    metalness: 0.4,
  })
  const gemGeo = new THREE.OctahedronGeometry(0.14, 0)
  const ringGeo = new THREE.TorusGeometry(0.22, 0.026, 8, 20)
  res.materials.push(mat)
  res.geometries.push(gemGeo, ringGeo)
  const gem = new THREE.Mesh(gemGeo, mat)
  const ring = new THREE.Mesh(ringGeo, res.mats.gold)
  ring.rotation.x = Math.PI / 2
  beacon.add(gem, ring)
  return beacon
}

export function buildStylizedDonkey(res: EconomyVisualResources, furMat: THREE.Material): THREE.Group {
  const { mats } = res
  const g = new THREE.Group()
  g.name = 'Egyptian donkey - detailed procedural model'
  const bodyGroup = new THREE.Group()
  bodyGroup.name = 'Donkey body and tack pivot'
  g.add(bodyGroup)
  const sphereGeo = new THREE.SphereGeometry(1, 14, 10)
  res.geometries.push(sphereGeo)

  // Deep barrel, chest, and rounded hindquarters replace the old single hard-edged cylinder.
  addAnimalEllipsoid(bodyGroup, sphereGeo, 'Donkey barrel', furMat, [0, 0.86, 0.02], [0.30, 0.30, 0.68])
  addAnimalEllipsoid(bodyGroup, sphereGeo, 'Donkey chest', furMat, [0, 0.84, -0.43], [0.28, 0.31, 0.34])
  addAnimalEllipsoid(bodyGroup, sphereGeo, 'Donkey hindquarters', furMat, [0, 0.86, 0.47], [0.29, 0.31, 0.34])
  addAnimalEllipsoid(bodyGroup, sphereGeo, 'Donkey underside', mats.donkeyMuzzle, [0, 0.66, 0.02], [0.22, 0.11, 0.48])

  // A restrained woven saddle blanket remains visible beneath the riding tack.
  const blanketPad = box(0.43, 0.055, 0.48, 0, 1.105, 0.02, mats.awningStripe)
  blanketPad.name = 'Donkey woven saddle blanket'
  const flapL = box(0.04, 0.18, 0.44, -0.22, 1.02, 0.02, mats.awningStripe)
  const flapR = box(0.04, 0.18, 0.44, 0.22, 1.02, 0.02, mats.awningStripe)
  flapL.rotation.z = -0.12
  flapR.rotation.z = 0.12
  bodyGroup.add(blanketPad, flapL, flapR)

  // Four articulated limbs with visible knees, fetlocks, and dark single-piece hooves.
  const legCoords: ReadonlyArray<readonly [number, number]> = [
    [-0.16, -0.39],
    [0.16, -0.39],
    [-0.16, 0.42],
    [0.16, 0.42],
  ]
  const legs = legCoords.map(([lx, lz], index) => {
    const legPivot = new THREE.Group()
    legPivot.name = `Donkey leg pivot ${index + 1}`
    legPivot.position.set(lx, 0.74, lz)
    const upper = cyl(0.075, 0.058, 0.34, 9, 0, -0.17, 0, furMat)
    upper.name = 'Donkey upper leg'
    const knee = addAnimalEllipsoid(legPivot, sphereGeo, 'Donkey knee', furMat, [0, -0.34, 0], [0.062, 0.068, 0.065])
    const lower = cyl(0.049, 0.043, 0.31, 8, 0, -0.49, 0, furMat)
    lower.name = 'Donkey lower leg'
    const fetlock = addAnimalEllipsoid(legPivot, sphereGeo, 'Donkey fetlock', furMat, [0, -0.64, 0], [0.052, 0.065, 0.060])
    const hoof = addAnimalEllipsoid(legPivot, sphereGeo, 'Donkey hoof', mats.woodDark, [0, -0.705, -0.012], [0.072, 0.047, 0.088])
    hoof.scale.z = 0.105
    legPivot.add(upper, lower)
    legPivot.userData.knee = knee
    legPivot.userData.fetlock = fetlock
    g.add(legPivot)
    return legPivot
  }) as [THREE.Group, THREE.Group, THREE.Group, THREE.Group]

  // Sloped neck, short upright mane, and a soft skull/muzzle silhouette.
  const neckPivot = new THREE.Group()
  neckPivot.name = 'Donkey neck pivot'
  neckPivot.position.set(0, 0.96, -0.46)
  addAnimalEllipsoid(neckPivot, sphereGeo, 'Donkey neck', furMat, [0, 0.16, -0.07], [0.17, 0.29, 0.19])
  for (let i = 0; i < 5; i += 1) {
    const mane = addAnimalEllipsoid(neckPivot, sphereGeo, `Donkey mane tuft ${i + 1}`, mats.woodDark, [0, 0.24 - i * 0.055, -0.13 + i * 0.025], [0.045, 0.055, 0.052])
    mane.rotation.x = -0.22
  }

  const headPivot = new THREE.Group()
  headPivot.name = 'Donkey head pivot'
  headPivot.position.set(0, 0.36, -0.15)
  addAnimalEllipsoid(headPivot, sphereGeo, 'Donkey skull', furMat, [0, 0.015, -0.035], [0.135, 0.16, 0.16])
  addAnimalEllipsoid(headPivot, sphereGeo, 'Donkey cheek', furMat, [0, -0.055, -0.11], [0.115, 0.105, 0.13])
  addAnimalEllipsoid(headPivot, sphereGeo, 'Donkey muzzle', mats.donkeyMuzzle, [0, -0.085, -0.205], [0.112, 0.082, 0.12])
  addAnimalEllipsoid(headPivot, sphereGeo, 'Donkey lower jaw', furMat, [0, -0.145, -0.13], [0.09, 0.045, 0.085])

  const ears: THREE.Object3D[] = []
  for (const sx of [-1, 1] as const) {
    const earPivot = new THREE.Group()
    earPivot.name = sx < 0 ? 'Donkey left ear pivot' : 'Donkey right ear pivot'
    earPivot.position.set(sx * 0.082, 0.105, 0.015)
    const ear = addAnimalEllipsoid(earPivot, sphereGeo, 'Donkey outer ear', furMat, [sx * 0.012, 0.12, 0], [0.043, 0.16, 0.052])
    ear.rotation.z = -sx * 0.10
    addAnimalEllipsoid(earPivot, sphereGeo, 'Donkey inner ear', mats.donkeyMuzzle, [sx * 0.012, 0.12, -0.012], [0.026, 0.115, 0.018])
    ears.push(earPivot)
    headPivot.add(earPivot)

    addAnimalEllipsoid(headPivot, sphereGeo, 'Donkey eye', mats.hairDark, [sx * 0.112, 0.055, -0.125], [0.024, 0.026, 0.018])
    addAnimalEllipsoid(headPivot, sphereGeo, 'Donkey eye glint', mats.linenKilt, [sx * 0.116, 0.064, -0.141], [0.006, 0.007, 0.004])
    addAnimalEllipsoid(headPivot, sphereGeo, 'Donkey nostril', mats.hairDark, [sx * 0.047, -0.068, -0.302], [0.014, 0.010, 0.009])
  }
  addAnimalTube(res, headPivot, 'Donkey mouth line', [
    new THREE.Vector3(-0.055, -0.16, -0.232),
    new THREE.Vector3(0, -0.17, -0.245),
    new THREE.Vector3(0.055, -0.16, -0.232),
  ], 0.006, mats.woodDark, 6)
  neckPivot.add(headPivot)
  bodyGroup.add(neckPivot)

  const tailPivot = new THREE.Group()
  tailPivot.name = 'Donkey tail pivot'
  tailPivot.position.set(0, 0.96, 0.62)
  addAnimalTube(res, tailPivot, 'Donkey tail', [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.18, 0.045),
    new THREE.Vector3(0, -0.34, 0.08),
  ], 0.018, furMat, 8)
  addAnimalEllipsoid(tailPivot, sphereGeo, 'Donkey tail tuft', mats.woodDark, [0, -0.39, 0.09], [0.035, 0.095, 0.035])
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

export function attachDonkeyRidingTack(res: EconomyVisualResources, donkey: THREE.Group): void {
  const rig = donkey.userData.rig as DonkeyAnimRig | undefined
  if (!rig || rig.reinsLeft) return
  const { mats } = res

  // Saddle girth strap hugging the barrel under the woven blanket
  const girth = new THREE.Mesh(new THREE.TorusGeometry(0.268, 0.018, 6, 20), mats.woodDark)
  girth.position.set(0, 0.86, 0.02)
  rig.bodyGroup.add(girth)

  // Compact leather front saddle pommel tucked forward of the rider's hips/thighs
  const pommel = cyl(0.020, 0.020, 0.30, 8, 0, 1.125, -0.225, mats.woodDark)
  pommel.rotation.z = Math.PI / 2
  rig.bodyGroup.add(pommel)

  // Leather halter / bridle straps + bronze cheek rings aligned along the muzzle sides
  const noseband = box(0.168, 0.026, 0.028, 0, -0.052, -0.178, mats.woodDark)
  noseband.rotation.x = 0.22
  const cheekL = box(0.022, 0.175, 0.026, -0.102, -0.004, -0.082, mats.woodDark)
  cheekL.rotation.x = -0.78
  const cheekR = cheekL.clone()
  cheekR.position.x = 0.102
  const crownStrap = box(0.222, 0.026, 0.030, 0, 0.088, 0.036, mats.woodDark)
  const anchorL = new THREE.Object3D()
  anchorL.position.set(-0.105, -0.075, -0.155)
  const anchorR = new THREE.Object3D()
  anchorR.position.set(0.105, -0.075, -0.155)
  const ringL = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0055, 6, 12), mats.bronze)
  ringL.rotation.y = Math.PI / 2
  ringL.position.copy(anchorL.position)
  const ringR = ringL.clone()
  ringR.position.copy(anchorR.position)
  rig.headPivot.add(noseband, cheekL, cheekR, crownStrap, anchorL, anchorR, ringL, ringR)

  // Two leather reins attached directly in donkey root space so they follow bridle & rider hands
  const reinGeo = new THREE.CylinderGeometry(0.009, 0.009, 1, 6)
  reinGeo.rotateX(Math.PI / 2)
  res.geometries.push(reinGeo)
  const reinsLeft = new THREE.Mesh(reinGeo, mats.woodDark)
  reinsLeft.name = 'donkey left rein'
  const reinsRight = new THREE.Mesh(reinGeo, mats.woodDark)
  reinsRight.name = 'donkey right rein'
  rig.root.add(reinsLeft, reinsRight)

  rig.reinsLeft = reinsLeft
  rig.reinsRight = reinsRight
  rig.bridleAnchorLeft = anchorL
  rig.bridleAnchorRight = anchorR
  updateDonkeyReins(rig, false)
}

const _reinStart = new THREE.Vector3()
const _reinEnd = new THREE.Vector3()
const _reinMid = new THREE.Vector3()
const _reinDir = new THREE.Vector3()
const _reinZAxis = new THREE.Vector3(0, 0, 1)
const _reinInvRoot = new THREE.Matrix4()

export function updateDonkeyReins(
  rig: DonkeyAnimRig | undefined,
  mounted: boolean,
  leftHandLocal?: THREE.Vector3,
  rightHandLocal?: THREE.Vector3,
): void {
  if (!rig?.reinsLeft || !rig.reinsRight || !rig.bridleAnchorLeft || !rig.bridleAnchorRight) return
  rig.root.updateMatrixWorld(true)
  _reinInvRoot.copy(rig.root.matrixWorld).invert()
  const invRoot = _reinInvRoot
  const pairs: Array<[THREE.Mesh, THREE.Object3D, THREE.Vector3]> = [
    [
      rig.reinsLeft,
      rig.bridleAnchorLeft,
      mounted && leftHandLocal ? leftHandLocal : _reinEnd.set(-0.19, 1.15, -0.22),
    ],
    [
      rig.reinsRight,
      rig.bridleAnchorRight,
      mounted && rightHandLocal ? rightHandLocal : _reinEnd.set(0.19, 1.15, -0.22),
    ],
  ]
  for (let i = 0; i < pairs.length; i += 1) {
    const [mesh, anchor, fallbackEnd] = pairs[i]
    anchor.getWorldPosition(_reinStart).applyMatrix4(invRoot)
    const endX = mounted && (i === 0 ? leftHandLocal : rightHandLocal) ? fallbackEnd.x : (i === 0 ? -0.19 : 0.19)
    const endY = mounted && (i === 0 ? leftHandLocal : rightHandLocal) ? fallbackEnd.y : 1.15
    const endZ = mounted && (i === 0 ? leftHandLocal : rightHandLocal) ? fallbackEnd.z : -0.22
    _reinMid.set((_reinStart.x + endX) * 0.5, (_reinStart.y + endY) * 0.5 - (mounted ? 0.015 : 0.025), (_reinStart.z + endZ) * 0.5)
    _reinDir.set(endX - _reinStart.x, endY - _reinStart.y, endZ - _reinStart.z)
    const len = Math.max(0.05, _reinDir.length())
    mesh.position.copy(_reinMid)
    mesh.scale.set(1, 1, len)
    mesh.quaternion.setFromUnitVectors(_reinZAxis, _reinDir.normalize())
  }
}

export function stepDonkeyRig(
  rig: DonkeyAnimRig | undefined,
  elapsed: number,
  phaseOffset: number,
  walking: boolean,
  speedScale = 1,
): number {
  if (!rig) return 0
  if (walking) {
    const t = elapsed * (5.6 * speedScale) + phaseOffset
    const stride = Math.sin(t) * (speedScale > 1.2 ? 0.50 : 0.40)
    rig.legs[0].rotation.x = stride
    rig.legs[3].rotation.x = stride
    rig.legs[1].rotation.x = -stride
    rig.legs[2].rotation.x = -stride
    const bob = Math.abs(Math.sin(t)) * (speedScale > 1.2 ? 0.044 : 0.030)
    rig.bodyGroup.position.y = bob
    rig.neckPivot.rotation.x = Math.sin(t) * (speedScale > 1.2 ? 0.11 : 0.085)
    rig.headPivot.rotation.x = -Math.sin(t) * 0.055
    rig.ears[0].rotation.z = Math.sin(t * 1.2) * 0.08
    rig.ears[1].rotation.z = -Math.sin(t * 1.2) * 0.08
    rig.tailPivot.rotation.z = Math.sin(t * 0.7) * 0.16
    return bob
  }
  const t = elapsed + phaseOffset
  for (let i = 0; i < 4; i += 1) rig.legs[i].rotation.x = THREE.MathUtils.lerp(rig.legs[i].rotation.x, 0, 0.25)
  const bob = Math.sin(t * 1.8) * 0.008
  rig.bodyGroup.position.y = bob
  // Calm idle breathing with periodic glances and quick ear flick bursts
  const lookWindow = THREE.MathUtils.clamp((Math.sin(t * 0.42) - 0.15) * 1.8, 0, 1)
  const flickPulse = Math.pow(Math.max(0, Math.sin(t * 0.85)), 12)
  rig.neckPivot.rotation.x = 0.05 + Math.sin(t * 0.9) * 0.055
  rig.headPivot.rotation.x = Math.sin(t * 1.4) * 0.036
  rig.headPivot.rotation.y = Math.sin(t * 0.65) * 0.22 * lookWindow
  rig.ears[0].rotation.z = Math.sin(t * 2.8) * 0.07 + Math.sin(t * 16.0) * 0.16 * flickPulse
  rig.ears[1].rotation.z = Math.cos(t * 2.3) * 0.06 - Math.cos(t * 14.0) * 0.14 * flickPulse
  rig.tailPivot.rotation.z = Math.sin(t * 2.0) * 0.16 + Math.sin(t * 7.2) * 0.09 * flickPulse
  return bob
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
  palm.userData.crown = crown
  return palm
}

export function buildStylizedGoat(res: EconomyVisualResources): THREE.Group {
  const { mats } = res
  const g = new THREE.Group()
  g.name = 'Egyptian Nubian goat - detailed procedural model'
  const bodyGroup = new THREE.Group()
  bodyGroup.name = 'Goat body pivot'
  g.add(bodyGroup)
  const sphereGeo = new THREE.SphereGeometry(1, 14, 10)
  res.geometries.push(sphereGeo)

  // Compact, deep-bodied goat with a natural shoulder-to-rump transition.
  addAnimalEllipsoid(bodyGroup, sphereGeo, 'Goat barrel', mats.animalCream, [0, 0.56, 0.015], [0.205, 0.205, 0.34])
  addAnimalEllipsoid(bodyGroup, sphereGeo, 'Goat chest', mats.animalCream, [0, 0.56, -0.24], [0.19, 0.205, 0.20])
  addAnimalEllipsoid(bodyGroup, sphereGeo, 'Goat hindquarters', mats.animalCream, [0, 0.56, 0.245], [0.20, 0.20, 0.22])
  addAnimalEllipsoid(bodyGroup, sphereGeo, 'Goat underside', mats.donkeyMuzzle, [0, 0.42, 0.02], [0.15, 0.075, 0.24])

  const legCoords: ReadonlyArray<readonly [number, number]> = [
    [-0.105, -0.22],
    [0.105, -0.22],
    [-0.105, 0.22],
    [0.105, 0.22],
  ]
  const legs = legCoords.map(([lx, lz], index) => {
    const legPivot = new THREE.Group()
    legPivot.name = `Goat leg pivot ${index + 1}`
    legPivot.position.set(lx, 0.46, lz)
    legPivot.add(
      cyl(0.043, 0.032, 0.24, 8, 0, -0.12, 0, mats.animalCream),
      cyl(0.032, 0.026, 0.20, 7, 0, -0.32, 0, mats.donkeyMuzzle),
      addAnimalEllipsoid(legPivot, sphereGeo, 'Goat knee', mats.animalCream, [0, -0.235, 0], [0.037, 0.043, 0.040]),
      addAnimalEllipsoid(legPivot, sphereGeo, 'Goat hoof', mats.woodDark, [0, -0.435, -0.005], [0.047, 0.033, 0.058]),
    )
    g.add(legPivot)
    return legPivot
  }) as [THREE.Group, THREE.Group, THREE.Group, THREE.Group]

  const neckPivot = new THREE.Group()
  neckPivot.name = 'Goat neck pivot'
  neckPivot.position.set(0, 0.60, -0.25)
  addAnimalEllipsoid(neckPivot, sphereGeo, 'Goat neck', mats.animalCream, [0, 0.11, -0.065], [0.115, 0.19, 0.14])

  const headPivot = new THREE.Group()
  headPivot.name = 'Goat head pivot'
  headPivot.position.set(0, 0.235, -0.14)
  addAnimalEllipsoid(headPivot, sphereGeo, 'Goat skull', mats.animalCream, [0, 0.015, -0.02], [0.12, 0.13, 0.145])
  addAnimalEllipsoid(headPivot, sphereGeo, 'Goat Roman nose', mats.animalCream, [0, -0.045, -0.12], [0.095, 0.085, 0.14])
  addAnimalEllipsoid(headPivot, sphereGeo, 'Goat muzzle', mats.donkeyMuzzle, [0, -0.105, -0.22], [0.085, 0.065, 0.085])
  addAnimalEllipsoid(headPivot, sphereGeo, 'Goat lower jaw', mats.animalCream, [0, -0.145, -0.15], [0.075, 0.035, 0.075])

  const ears: THREE.Object3D[] = []
  for (const sx of [-1, 1] as const) {
    const earPivot = new THREE.Group()
    earPivot.name = sx < 0 ? 'Goat left ear pivot' : 'Goat right ear pivot'
    earPivot.position.set(sx * 0.105, 0.055, 0.005)
    const ear = addAnimalEllipsoid(earPivot, sphereGeo, 'Goat outer ear', mats.animalCream, [sx * 0.035, -0.105, 0], [0.045, 0.145, 0.045])
    ear.rotation.z = sx * 0.38
    addAnimalEllipsoid(earPivot, sphereGeo, 'Goat inner ear', mats.donkeyMuzzle, [sx * 0.036, -0.105, -0.018], [0.026, 0.105, 0.018])
    ears.push(earPivot)
    headPivot.add(earPivot)

    // Small, glossy dark eyes set into the skull, not oversized cartoon eyes.
    addAnimalEllipsoid(headPivot, sphereGeo, 'Goat eye', mats.hairDark, [sx * 0.102, 0.045, -0.09], [0.021, 0.023, 0.018])
    addAnimalEllipsoid(headPivot, sphereGeo, 'Goat eye glint', mats.linenKilt, [sx * 0.106, 0.053, -0.106], [0.005, 0.006, 0.004])
    addAnimalEllipsoid(headPivot, sphereGeo, 'Goat nostril', mats.hairDark, [sx * 0.037, -0.09, -0.285], [0.011, 0.008, 0.007])

    addAnimalTube(res, headPivot, `Goat horn ${sx < 0 ? 'left' : 'right'}`, [
      new THREE.Vector3(sx * 0.075, 0.105, 0.015),
      new THREE.Vector3(sx * 0.11, 0.18, 0.035),
      new THREE.Vector3(sx * 0.12, 0.245, 0.075),
      new THREE.Vector3(sx * 0.095, 0.29, 0.13),
    ], 0.022, mats.woodDark, 9)
  }
  neckPivot.add(headPivot)
  bodyGroup.add(neckPivot)

  const tailPivot = new THREE.Group()
  tailPivot.name = 'Goat tail pivot'
  tailPivot.position.set(0, 0.64, 0.34)
  addAnimalTube(res, tailPivot, 'Goat tail', [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.10, 0.045),
    new THREE.Vector3(0, 0.17, 0.075),
  ], 0.014, mats.animalCream, 6)
  addAnimalEllipsoid(tailPivot, sphereGeo, 'Goat tail tuft', mats.animalCream, [0, 0.18, 0.075], [0.025, 0.035, 0.028])
  bodyGroup.add(tailPivot)

  const rig: GoatAnimRig = {
    root: g,
    bodyGroup,
    neckPivot,
    facePivot: headPivot,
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
  rig.neckPivot.rotation.x = 0.48 * grazingWeight + Math.sin(t * 7.6) * 0.045 * grazingWeight
  rig.neckPivot.rotation.y = (1 - grazingWeight) * Math.sin(t * 1.1) * 0.18
  rig.facePivot.rotation.x = 0.18 * grazingWeight + Math.sin(t * 1.8) * 0.035
  rig.facePivot.rotation.y = (1 - grazingWeight) * Math.sin(t * 1.35) * 0.12
  rig.ears[0].rotation.z = 0.38 + Math.sin(t * 4.4) * 0.10
  rig.ears[1].rotation.z = -0.38 - Math.cos(t * 3.8) * 0.10
  rig.tailPivot.rotation.z = Math.sin(t * 5.5) * 0.20
}

export function buildStylizedCattle(res: EconomyVisualResources, coatMat: THREE.Material): THREE.Group {
  const { mats } = res
  const g = new THREE.Group()
  g.name = 'Ancient Egyptian longhorn cattle - detailed procedural model'
  const bodyGroup = new THREE.Group()
  bodyGroup.name = 'Cattle body pivot'
  g.add(bodyGroup)
  const sphereGeo = new THREE.SphereGeometry(1, 16, 12)
  res.geometries.push(sphereGeo)

  // Heavy rounded barrel, shoulder, and rump give the ox a grounded silhouette.
  addAnimalEllipsoid(bodyGroup, sphereGeo, 'Cattle barrel', coatMat, [0, 0.94, 0.015], [0.40, 0.39, 0.76])
  addAnimalEllipsoid(bodyGroup, sphereGeo, 'Cattle shoulder', coatMat, [0, 0.94, -0.52], [0.39, 0.39, 0.34])
  addAnimalEllipsoid(bodyGroup, sphereGeo, 'Cattle rump', coatMat, [0, 0.93, 0.59], [0.38, 0.37, 0.34])
  addAnimalEllipsoid(bodyGroup, sphereGeo, 'Cattle dewlap', mats.donkeyMuzzle, [0, 0.69, -0.72], [0.17, 0.24, 0.17])

  const legCoords: ReadonlyArray<readonly [number, number]> = [
    [-0.22, -0.53],
    [0.22, -0.53],
    [-0.22, 0.55],
    [0.22, 0.55],
  ]
  const legs = legCoords.map(([lx, lz], index) => {
    const legPivot = new THREE.Group()
    legPivot.name = `Cattle leg pivot ${index + 1}`
    legPivot.position.set(lx, 0.76, lz)
    legPivot.add(
      cyl(0.095, 0.075, 0.36, 9, 0, -0.18, 0, coatMat),
      addAnimalEllipsoid(legPivot, sphereGeo, 'Cattle knee', coatMat, [0, -0.36, 0], [0.078, 0.083, 0.078]),
      cyl(0.060, 0.052, 0.34, 8, 0, -0.53, 0, coatMat),
      addAnimalEllipsoid(legPivot, sphereGeo, 'Cattle fetlock', coatMat, [0, -0.69, 0], [0.060, 0.07, 0.064]),
      addAnimalEllipsoid(legPivot, sphereGeo, 'Cattle hoof', mats.woodDark, [0, -0.755, -0.012], [0.088, 0.05, 0.095]),
    )
    g.add(legPivot)
    return legPivot
  }) as [THREE.Group, THREE.Group, THREE.Group, THREE.Group]

  const neckPivot = new THREE.Group()
  neckPivot.name = 'Cattle neck pivot'
  neckPivot.position.set(0, 1.0, -0.64)
  addAnimalEllipsoid(neckPivot, sphereGeo, 'Cattle neck', coatMat, [0, 0.14, -0.17], [0.22, 0.32, 0.25])
  addAnimalEllipsoid(neckPivot, sphereGeo, 'Cattle brisket', mats.donkeyMuzzle, [0, -0.045, -0.24], [0.18, 0.22, 0.15])

  const headPivot = new THREE.Group()
  headPivot.name = 'Cattle head pivot'
  headPivot.position.set(0, 0.25, -0.39)
  addAnimalEllipsoid(headPivot, sphereGeo, 'Cattle skull', coatMat, [0, 0.015, -0.035], [0.19, 0.18, 0.21])
  addAnimalEllipsoid(headPivot, sphereGeo, 'Cattle cheek', coatMat, [0, -0.075, -0.12], [0.16, 0.12, 0.16])
  addAnimalEllipsoid(headPivot, sphereGeo, 'Cattle muzzle', mats.donkeyMuzzle, [0, -0.095, -0.25], [0.155, 0.11, 0.13])
  addAnimalEllipsoid(headPivot, sphereGeo, 'Cattle lower jaw', coatMat, [0, -0.17, -0.16], [0.12, 0.055, 0.09])

  const ears: THREE.Object3D[] = []
  for (const sx of [-1, 1] as const) {
    const earPivot = new THREE.Group()
    earPivot.name = sx < 0 ? 'Cattle left ear pivot' : 'Cattle right ear pivot'
    earPivot.position.set(sx * 0.18, 0.03, 0.005)
    const ear = addAnimalEllipsoid(earPivot, sphereGeo, 'Cattle outer ear', coatMat, [sx * 0.065, 0.01, 0.035], [0.11, 0.055, 0.075])
    ear.rotation.z = sx * -0.15
    addAnimalEllipsoid(earPivot, sphereGeo, 'Cattle inner ear', mats.donkeyMuzzle, [sx * 0.065, 0.018, 0.0], [0.075, 0.027, 0.018])
    ears.push(earPivot)
    headPivot.add(earPivot)

    addAnimalEllipsoid(headPivot, sphereGeo, 'Cattle eye', mats.hairDark, [sx * 0.16, 0.07, -0.14], [0.028, 0.030, 0.020])
    addAnimalEllipsoid(headPivot, sphereGeo, 'Cattle eye glint', mats.linenKilt, [sx * 0.166, 0.081, -0.158], [0.006, 0.007, 0.004])
    addAnimalEllipsoid(headPivot, sphereGeo, 'Cattle nostril', mats.hairDark, [sx * 0.072, -0.082, -0.365], [0.017, 0.012, 0.009])

    // Long, gently upswept lyre horns, with rounded bases and tapered curved tips.
    addAnimalTube(res, headPivot, `Cattle horn ${sx < 0 ? 'left' : 'right'}`, [
      new THREE.Vector3(sx * 0.12, 0.13, 0.015),
      new THREE.Vector3(sx * 0.19, 0.22, 0.025),
      new THREE.Vector3(sx * 0.28, 0.34, 0.00),
      new THREE.Vector3(sx * 0.30, 0.46, -0.035),
      new THREE.Vector3(sx * 0.25, 0.52, -0.08),
    ], 0.025, mats.woodDark, 12)
  }
  addAnimalTube(res, headPivot, 'Cattle mouth line', [
    new THREE.Vector3(-0.07, -0.17, -0.345),
    new THREE.Vector3(0, -0.18, -0.36),
    new THREE.Vector3(0.07, -0.17, -0.345),
  ], 0.006, mats.woodDark, 6)
  neckPivot.add(headPivot)
  bodyGroup.add(neckPivot)

  const tailPivot = new THREE.Group()
  tailPivot.name = 'Cattle tail pivot'
  tailPivot.position.set(0, 1.08, 0.86)
  addAnimalTube(res, tailPivot, 'Cattle tail', [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.18, 0.035),
    new THREE.Vector3(0, -0.38, 0.065),
    new THREE.Vector3(0, -0.54, 0.085),
  ], 0.018, coatMat, 10)
  addAnimalEllipsoid(tailPivot, sphereGeo, 'Cattle tail tuft', mats.woodDark, [0, -0.58, 0.09], [0.035, 0.11, 0.038])
  bodyGroup.add(tailPivot)

  const rig: CattleAnimRig = {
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

export function stepCattleRig(
  rig: CattleAnimRig | undefined,
  elapsed: number,
  phaseOffset: number,
  grazingWeight: number,
  walkingWeight: number,
): void {
  if (!rig) return
  const t = elapsed + phaseOffset
  const stepCycle = Math.sin(t * 2.8) * 0.26 * walkingWeight
  rig.legs[0].rotation.x = stepCycle
  rig.legs[3].rotation.x = stepCycle
  rig.legs[1].rotation.x = -stepCycle
  rig.legs[2].rotation.x = -stepCycle

  const breath = Math.sin(t * 1.45) * 0.012
  rig.bodyGroup.position.y = Math.abs(Math.sin(t * 2.8)) * 0.018 * walkingWeight + breath
  rig.bodyGroup.rotation.z = Math.sin(t * 1.45) * 0.014 * walkingWeight

  // Slow heavy head dip while grazing, gentle scanning and breathing bob when resting/walking
  rig.neckPivot.rotation.x = 0.52 * grazingWeight + Math.sin(t * 4.2) * 0.03 * grazingWeight + Math.sin(t * 0.95) * 0.04 * (1 - grazingWeight)
  rig.neckPivot.rotation.y = (1 - grazingWeight * 0.7) * Math.sin(t * 0.58) * 0.18
  rig.headPivot.rotation.x = 0.10 * grazingWeight + Math.sin(t * 0.9) * 0.035
  rig.headPivot.rotation.y = (1 - grazingWeight) * Math.sin(t * 0.72) * 0.12
  rig.ears[0].rotation.z = Math.sin(t * 3.1) * 0.07
  rig.ears[1].rotation.z = -Math.cos(t * 2.7) * 0.08
  const swish = Math.pow(Math.max(0, Math.sin(t * 0.55)), 6)
  rig.tailPivot.rotation.z = Math.sin(t * 2.2) * 0.14 + Math.sin(t * 6.8) * 0.24 * swish
}

export function buildStylizedBird(res: EconomyVisualResources): THREE.Group {
  const { mats } = res
  const g = new THREE.Group()
  g.name = 'Nile egret - detailed flying bird'
  const sphereGeo = new THREE.SphereGeometry(1, 12, 9)
  res.geometries.push(sphereGeo)

  // Streamlined white body with a distinct breast, tail fan, and long neck.
  addAnimalEllipsoid(g, sphereGeo, 'Bird body', mats.linenKilt, [0, 0, 0.015], [0.085, 0.075, 0.22])
  addAnimalEllipsoid(g, sphereGeo, 'Bird breast', mats.linenKilt, [0, -0.005, -0.105], [0.073, 0.078, 0.12])
  addAnimalTube(res, g, 'Bird neck', [
    new THREE.Vector3(0, 0.01, -0.13),
    new THREE.Vector3(0, 0.075, -0.23),
    new THREE.Vector3(0, 0.125, -0.31),
  ], 0.022, mats.linenKilt, 10)
  addAnimalEllipsoid(g, sphereGeo, 'Bird head', mats.linenKilt, [0, 0.135, -0.335], [0.052, 0.050, 0.065])

  const beakGeo = new THREE.ConeGeometry(0.018, 0.15, 6)
  res.geometries.push(beakGeo)
  const beak = new THREE.Mesh(beakGeo, mats.cropGold)
  beak.name = 'Bird beak'
  beak.rotation.x = -Math.PI / 2
  beak.position.set(0, 0.12, -0.435)
  beak.castShadow = true
  g.add(beak)
  addAnimalEllipsoid(g, sphereGeo, 'Bird eye', mats.hairDark, [0.043, 0.148, -0.36], [0.009, 0.010, 0.008])
  addAnimalEllipsoid(g, sphereGeo, 'Bird eye far side', mats.hairDark, [-0.043, 0.148, -0.36], [0.009, 0.010, 0.008])

  // Long trailing legs and feet make the distant silhouette read as a wading bird.
  for (const sx of [-1, 1] as const) {
    addAnimalTube(res, g, `Bird leg ${sx < 0 ? 'left' : 'right'}`, [
      new THREE.Vector3(sx * 0.035, -0.045, 0.12),
      new THREE.Vector3(sx * 0.035, -0.13, 0.25),
      new THREE.Vector3(sx * 0.035, -0.16, 0.34),
    ], 0.006, mats.woodDark, 7)
    addAnimalTube(res, g, 'Bird foot', [
      new THREE.Vector3(sx * 0.035, -0.16, 0.34),
      new THREE.Vector3(sx * 0.075, -0.16, 0.38),
    ], 0.005, mats.woodDark, 4)
  }

  const leftWing = new THREE.Group()
  leftWing.name = 'Bird left wing'
  leftWing.position.set(-0.045, 0.025, -0.01)
  const rightWing = new THREE.Group()
  rightWing.name = 'Bird right wing'
  rightWing.position.set(0.045, 0.025, -0.01)

  // Broad inner flight feathers with individually readable tapered primaries.
  for (let i = 0; i < 5; i += 1) {
    const spread = i / 4
    const innerLeft = addAnimalEllipsoid(leftWing, sphereGeo, `Bird left covert ${i + 1}`, mats.linen, [-0.095 - spread * 0.06, 0.002, 0.015 + spread * 0.035], [0.09, 0.014, 0.105])
    innerLeft.rotation.y = -0.2
    const primaryLeft = addAnimalEllipsoid(leftWing, sphereGeo, `Bird left primary ${i + 1}`, mats.linenKilt, [-0.20 - spread * 0.15, -0.004, 0.045 + spread * 0.04], [0.105, 0.010, 0.045])
    primaryLeft.rotation.y = -0.22
    const innerRight = addAnimalEllipsoid(rightWing, sphereGeo, `Bird right covert ${i + 1}`, mats.linen, [0.095 + spread * 0.06, 0.002, 0.015 + spread * 0.035], [0.09, 0.014, 0.105])
    innerRight.rotation.y = 0.2
    const primaryRight = addAnimalEllipsoid(rightWing, sphereGeo, `Bird right primary ${i + 1}`, mats.linenKilt, [0.20 + spread * 0.15, -0.004, 0.045 + spread * 0.04], [0.105, 0.010, 0.045])
    primaryRight.rotation.y = 0.22
  }
  g.add(leftWing, rightWing)

  const rig: BirdAnimRig = { root: g, leftWing, rightWing }
  g.userData.rig = rig
  return g
}

export function stepBirdRig(rig: BirdAnimRig | undefined, elapsed: number, phaseOffset: number): void {
  if (!rig) return
  const t = elapsed + phaseOffset
  // Alternate short calm flap bursts with relaxed soaring glides
  const flapMask = THREE.MathUtils.clamp(Math.sin(t * 0.72) * 1.9, 0, 1)
  const flap = Math.sin(t * 6.8) * 0.56 * flapMask + 0.08 * (1 - flapMask)
  rig.leftWing.rotation.z = -flap
  rig.rightWing.rotation.z = flap
}

export function createAmbientDustMotes(res: EconomyVisualResources, count = 84): THREE.Points {
  const positions = new Float32Array(count * 3)
  const seeds = new Float32Array(count)
  for (let i = 0; i < count; i += 1) {
    const a = (i * 2.399963) % (Math.PI * 2)
    const r = Math.sqrt(((i * 37) % count) / count) * 30
    positions[i * 3] = Math.cos(a) * r
    positions[i * 3 + 1] = 0.7 + ((i * 53) % 100) / 100 * 5.2
    positions[i * 3 + 2] = Math.sin(a) * r - 2.0
    seeds[i] = (i * 1.73) % 6.283
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1))
  res.geometries.push(geo)

  const mat = new THREE.ShaderMaterial({
    uniforms: res.dustUniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float uTime;
      attribute float aSeed;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.28 + aSeed) * 1.1;
        p.y += sin(uTime * 0.44 + aSeed * 1.7) * 0.42;
        p.z += cos(uTime * 0.24 + aSeed * 1.3) * 1.1;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(30.0 / max(1.0, -mv.z), 2.0, 6.0);
        vAlpha = (0.26 + 0.24 * sin(uTime * 0.9 + aSeed * 2.1)) * (1.0 - smoothstep(22.0, 48.0, -mv.z));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;
        float glow = pow(1.0 - d * 2.0, 2.0);
        gl_FragColor = vec4(0.98, 0.90, 0.68, glow * vAlpha);
      }
    `,
  })
  res.materials.push(mat)
  const pts = new THREE.Points(geo, mat)
  pts.name = 'EconomySunlitDustMotes'
  pts.frustumCulled = false
  return pts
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

interface WovenPanelOptions {
  cols: number
  rows: number
  sample: (u: number, v: number) => THREE.Vector3
  jitter?: number
  strandRadius: number
  borderRadius: number
  knotRadius: number
  ropeMat: THREE.Material
  borderMat?: THREE.Material
  castShadow?: boolean
  edges?: { top?: boolean; bottom?: boolean; left?: boolean; right?: boolean }
  floatEdge?: 'top' | 'bottom' | 'left' | 'right'
  floatCount?: number
  weightEdge?: 'top' | 'bottom' | 'left' | 'right'
  weightCount?: number
  seed?: number
}

const _netUp = new THREE.Vector3(0, 1, 0)
const _netDir = new THREE.Vector3()
const _netMid = new THREE.Vector3()
const _netQuat = new THREE.Quaternion()
const _netScale = new THREE.Vector3()
const _netMat4 = new THREE.Matrix4()

function pseudoNoise(i: number, j: number, seed: number): number {
  const s = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453123
  return (s - Math.floor(s)) * 2 - 1
}

function edgeNodeLine(nodes: THREE.Vector3[][], edge: 'top' | 'bottom' | 'left' | 'right'): THREE.Vector3[] {
  const rows = nodes.length - 1
  const cols = nodes[0].length - 1
  if (edge === 'top') return nodes[0].map(p => p.clone())
  if (edge === 'bottom') return nodes[rows].map(p => p.clone())
  if (edge === 'left') return nodes.map(row => row[0].clone())
  return nodes.map(row => row[cols].clone())
}

function addWovenRopePanel(parent: THREE.Group, res: EconomyVisualResources, opts: WovenPanelOptions): void {
  const {
    cols,
    rows,
    sample,
    jitter = 0.014,
    strandRadius,
    borderRadius,
    knotRadius,
    ropeMat,
    borderMat = ropeMat,
    castShadow = true,
    edges = { top: true, bottom: true, left: true, right: true },
    floatEdge,
    floatCount = 0,
    weightEdge,
    weightCount = 0,
    seed = 1,
  } = opts

  // Sample parametric 3D net surface with subtle handmade irregularity on interior knots
  const nodes: THREE.Vector3[][] = []
  for (let r = 0; r <= rows; r += 1) {
    const v = r / rows
    const rowPts: THREE.Vector3[] = []
    for (let c = 0; c <= cols; c += 1) {
      const u = c / cols
      const pt = sample(u, v)
      const isBorder = r === 0 || r === rows || c === 0 || c === cols
      if (!isBorder && jitter > 0) {
        pt.x += pseudoNoise(c, r, seed) * jitter
        pt.y += pseudoNoise(c, r, seed + 13) * jitter * 0.85
        pt.z += pseudoNoise(c, r, seed + 29) * jitter
      }
      rowPts.push(pt)
    }
    nodes.push(rowPts)
  }

  // Genuine open diamond-weave rope strands packed into one InstancedMesh
  const strandCount = cols * rows * 2
  const strandGeo = new THREE.CylinderGeometry(strandRadius, strandRadius, 1, 6, 1)
  res.geometries.push(strandGeo)
  const strands = new THREE.InstancedMesh(strandGeo, ropeMat, strandCount)
  strands.castShadow = castShadow
  strands.receiveShadow = false

  // Knots at every cell center X-crossing AND every interior grid corner join
  const cellCenterCount = cols * rows
  const interiorCornerCount = Math.max(0, cols - 1) * Math.max(0, rows - 1)
  const knotGeo = new THREE.SphereGeometry(knotRadius, 6, 5)
  res.geometries.push(knotGeo)
  const knots = new THREE.InstancedMesh(knotGeo, ropeMat, cellCenterCount + interiorCornerCount)
  knots.castShadow = castShadow
  knots.receiveShadow = false

  let sIdx = 0
  let kIdx = 0
  const writeSegment = (a: THREE.Vector3, b: THREE.Vector3, thicknessVar: number, weaveOffset: number) => {
    _netDir.subVectors(b, a)
    const len = _netDir.length()
    if (len < 1e-4) return
    _netDir.divideScalar(len)
    _netMid.addVectors(a, b).multiplyScalar(0.5)
    // Slight alternating weave offset reduces z-fighting at diagonal strand crossings
    _netMid.x += weaveOffset * 0.0028
    _netMid.y += weaveOffset * 0.0022
    _netQuat.setFromUnitVectors(_netUp, _netDir)
    _netScale.set(thicknessVar, len + strandRadius * 1.1, thicknessVar)
    _netMat4.compose(_netMid, _netQuat, _netScale)
    strands.setMatrixAt(sIdx, _netMat4)
    sIdx += 1
  }

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const p00 = nodes[r][c]
      const p10 = nodes[r][c + 1]
      const p01 = nodes[r + 1][c]
      const p11 = nodes[r + 1][c + 1]
      const parity = (r + c) % 2 === 0 ? 1 : -1
      writeSegment(p00, p11, 0.94 + Math.abs(pseudoNoise(c, r, seed + 3)) * 0.16, parity)
      writeSegment(p10, p01, 0.94 + Math.abs(pseudoNoise(c, r, seed + 9)) * 0.16, -parity)

      // Center diamond X-crossing knot
      _netMid.copy(p00).add(p10).add(p01).add(p11).multiplyScalar(0.25)
      _netQuat.identity()
      const ks = 0.92 + Math.abs(pseudoNoise(c, r, seed + 17)) * 0.22
      _netScale.set(ks, ks * 1.12, ks)
      _netMat4.compose(_netMid, _netQuat, _netScale)
      knots.setMatrixAt(kIdx, _netMat4)
      kIdx += 1
    }
  }

  for (let r = 1; r < rows; r += 1) {
    for (let c = 1; c < cols; c += 1) {
      _netMid.copy(nodes[r][c])
      _netQuat.identity()
      const ks = 0.88 + Math.abs(pseudoNoise(c, r, seed + 41)) * 0.2
      _netScale.set(ks * 1.05, ks * 0.95, ks * 1.05)
      _netMat4.compose(_netMid, _netQuat, _netScale)
      knots.setMatrixAt(kIdx, _netMat4)
      kIdx += 1
    }
  }

  strands.count = sIdx
  strands.instanceMatrix.needsUpdate = true
  strands.computeBoundingSphere()
  knots.count = kIdx
  knots.instanceMatrix.needsUpdate = true
  knots.computeBoundingSphere()
  parent.add(strands, knots)

  // Thick braided perimeter border ropes connecting all outer mesh terminations seamlessly
  const edgeKeys: ReadonlyArray<'top' | 'bottom' | 'left' | 'right'> = ['top', 'bottom', 'left', 'right']
  for (const key of edgeKeys) {
    if (!edges[key]) continue
    const pts = edgeNodeLine(nodes, key)
    const curve = new THREE.CatmullRomCurve3(pts)
    const tubeGeo = new THREE.TubeGeometry(curve, pts.length * 2, borderRadius, 7, false)
    res.geometries.push(tubeGeo)
    const borderMesh = new THREE.Mesh(tubeGeo, borderMat)
    borderMesh.castShadow = castShadow
    parent.add(borderMesh)
  }

  // Optional carved wooden / cork floats along the buoyant edge
  if (floatEdge && floatCount > 0) {
    const pts = edgeNodeLine(nodes, floatEdge)
    const curve = new THREE.CatmullRomCurve3(pts)
    const floatGeo = new THREE.CylinderGeometry(borderRadius * 2.25, borderRadius * 2.25, borderRadius * 6.8, 8)
    res.geometries.push(floatGeo)
    const floats = new THREE.InstancedMesh(floatGeo, res.mats.netFloat, floatCount)
    floats.castShadow = castShadow
    for (let i = 0; i < floatCount; i += 1) {
      const t = floatCount === 1 ? 0.5 : 0.08 + (i / (floatCount - 1)) * 0.84
      const pos = curve.getPointAt(t)
      const tan = curve.getTangentAt(t).normalize()
      _netQuat.setFromUnitVectors(_netUp, tan)
      _netScale.set(1, 1, 1)
      _netMat4.compose(pos, _netQuat, _netScale)
      floats.setMatrixAt(i, _netMat4)
    }
    floats.instanceMatrix.needsUpdate = true
    floats.computeBoundingSphere()
    parent.add(floats)
  }

  // Optional baked terracotta clay sinker beads weighting the bottom hem
  if (weightEdge && weightCount > 0) {
    const pts = edgeNodeLine(nodes, weightEdge)
    const curve = new THREE.CatmullRomCurve3(pts)
    const weightGeo = new THREE.SphereGeometry(borderRadius * 2.0, 7, 6)
    res.geometries.push(weightGeo)
    const weights = new THREE.InstancedMesh(weightGeo, res.mats.netWeight, weightCount)
    weights.castShadow = castShadow
    for (let i = 0; i < weightCount; i += 1) {
      const t = weightCount === 1 ? 0.5 : 0.07 + (i / (weightCount - 1)) * 0.86
      const pos = curve.getPointAt(t)
      pos.y -= borderRadius * 0.85
      _netQuat.identity()
      _netScale.set(0.95, 1.35, 0.95)
      _netMat4.compose(pos, _netQuat, _netScale)
      weights.setMatrixAt(i, _netMat4)
    }
    weights.instanceMatrix.needsUpdate = true
    weights.computeBoundingSphere()
    parent.add(weights)
  }
}

export function buildPierDryingFishingNet(res: EconomyVisualResources): THREE.Group {
  // Pivot sits directly on the wooden net-drying rack crossbar (local x=1.35, y=1.75, z=-0.08 in harbour)
  const g = new THREE.Group()
  g.name = 'pier drying fishing net'

  addWovenRopePanel(g, res, {
    cols: 12,
    rows: 10,
    strandRadius: 0.0095,
    borderRadius: 0.020,
    knotRadius: 0.017,
    jitter: 0.012,
    ropeMat: res.mats.netRope,
    borderMat: res.mats.netRopeWet,
    floatEdge: 'top',
    floatCount: 5,
    weightEdge: 'bottom',
    weightCount: 6,
    seed: 11,
    sample: (u, v) => {
      // Crossbar runs along Z from -0.72 to +0.72 (1.44m span cleanly inside A-frame posts)
      const z = (u - 0.5) * 1.44
      const sag = Math.sin(u * Math.PI)
      const fold = Math.sin(u * Math.PI * 3.0 + 0.4) * 0.038 + Math.sin(u * Math.PI * 5.0) * 0.014
      // Smooth saddle drape over top of crossbar (v=0.45 sits right atop bar); hem stays clearly above deck & fish basket
      if (v <= 0.45) {
        const t = (0.45 - v) / 0.45 // 0 at bar crest -> 1 at dock-side hem
        const wrap = Math.min(1, t * 3.8)
        const angle = wrap * Math.PI * 0.5
        const x = -Math.sin(angle) * 0.064 - Math.pow(t, 1.45) * 0.14 - fold * t
        const y = Math.cos(angle) * 0.044 - t * (0.78 + sag * 0.12)
        return new THREE.Vector3(x, y, z * (1 - t * 0.08))
      }
      const t = (v - 0.45) / 0.55 // 0 at bar crest -> 1 at slightly longer river-side hem
      const wrap = Math.min(1, t * 3.4)
      const angle = wrap * Math.PI * 0.5
      const x = Math.sin(angle) * 0.066 + Math.pow(t, 1.35) * 0.22 + fold * t
      const y = Math.cos(angle) * 0.044 - t * (0.86 + sag * 0.14)
      return new THREE.Vector3(x, y, z * (1 - t * 0.05))
    },
  })

  // Twisted lashing ties wrapping snugly around the square crossbar
  const tieGeo = new THREE.TorusGeometry(0.055, 0.011, 6, 16)
  res.geometries.push(tieGeo)
  for (const lz of [-0.66, -0.22, 0.22, 0.66]) {
    const tie = new THREE.Mesh(tieGeo, res.mats.netRopeWet)
    tie.position.set(0, -0.025, lz)
    tie.rotation.y = Math.PI / 2
    tie.castShadow = true
    g.add(tie)
  }

  return g
}

export function buildPierCastFishingNet(res: EconomyVisualResources): THREE.Group {
  // Local coords match existing fishingNet origin (19.6, 0.15, 10)
  // Pier edge x = +1.10 (deck top y = +0.02); Nile water surface y = -0.09
  const g = new THREE.Group()
  g.name = 'traditional fishing net'

  // Two stout wooden tie-stakes seated at the pier edge to anchor the cast net
  const stakeGeo = new THREE.CylinderGeometry(0.055, 0.068, 0.46, 8)
  res.geometries.push(stakeGeo)
  for (const sz of [-0.82, 0.82]) {
    const stake = new THREE.Mesh(stakeGeo, res.mats.woodDark)
    stake.position.set(0.96, 0.18, sz)
    stake.castShadow = true
    stake.receiveShadow = true
    g.add(stake)

    // Coiled tie-loop around stake
    const loopGeo = new THREE.TorusGeometry(0.068, 0.013, 6, 14)
    res.geometries.push(loopGeo)
    const loop = new THREE.Mesh(loopGeo, res.mats.netRopeWet)
    loop.position.set(0.96, 0.28, sz)
    loop.rotation.x = Math.PI / 2
    g.add(loop)
  }

  // Main weighted 3D woven cast net draping off the pier into the Nile with a buoyant rim and sagging belly
  addWovenRopePanel(g, res, {
    cols: 12,
    rows: 10,
    strandRadius: 0.010,
    borderRadius: 0.022,
    knotRadius: 0.018,
    jitter: 0.016,
    ropeMat: res.mats.netRopeWet,
    borderMat: res.mats.netRope,
    floatEdge: 'right',
    floatCount: 6,
    weightEdge: 'left',
    weightCount: 6,
    seed: 23,
    sample: (u, v) => {
      // u = 0 near pier edge -> u = 1 arched outer river rim
      const arcZ = 0.82 + u * 0.24
      const z = (v - 0.5) * 2 * arcZ
      const edgeArch = Math.sin(v * Math.PI)
      const x = 1.06 + u * 2.02 + Math.sin(v * Math.PI) * u * 0.30
      // Near end lifts cleanly over pier deck (+0.02); center belly dips gently to kiss Nile surface (-0.09); outer rim floats on wooden buoys (-0.02)
      const bellySag = Math.sin(u * Math.PI) * (0.095 + 0.055 * edgeArch)
      const baseHeight = (1 - u) * 0.16 + u * 0.01
      const y = baseHeight - bellySag + Math.sin(u * Math.PI * 2 + v * Math.PI * 3) * 0.012
      return new THREE.Vector3(x, y, z)
    },
  })

  // Taut braided anchor ropes tying both pier stakes to the upper net corners + outer corner wooden marker floats
  const buoyGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.22, 8)
  res.geometries.push(buoyGeo)
  for (const side of [-1, 1] as const) {
    const start = new THREE.Vector3(0.96, 0.28, side * 0.82)
    const mid = new THREE.Vector3(1.01, 0.18, side * 0.82)
    const end = new THREE.Vector3(1.08, 0.14, side * 0.82)
    const lineGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([start, mid, end]), 10, 0.018, 6, false)
    res.geometries.push(lineGeo)
    const line = new THREE.Mesh(lineGeo, res.mats.netRope)
    line.castShadow = true
    g.add(line)

    const buoy = new THREE.Mesh(buoyGeo, res.mats.netFloat)
    buoy.position.set(3.08, 0.005, side * 1.06)
    buoy.rotation.x = Math.PI / 2
    buoy.castShadow = true
    g.add(buoy)
  }

  return g
}

export function buildBoatFishingNet(res: EconomyVisualResources): THREE.Group {
  // Mounted directly on the boat's starboard gunwale rail (boatHull local y=0.56, z=-0.82)
  const g = new THREE.Group()
  g.name = 'boat-mounted fishing net'

  // Thick lashed head-rope resting directly along the wooden gunwale
  const headPts = [
    new THREE.Vector3(-0.92, 0.025, 0),
    new THREE.Vector3(-0.46, 0.032, -0.015),
    new THREE.Vector3(0, 0.022, -0.025),
    new THREE.Vector3(0.46, 0.032, -0.015),
    new THREE.Vector3(0.92, 0.025, 0),
  ]
  const headGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(headPts), 16, 0.026, 7, false)
  res.geometries.push(headGeo)
  const headRope = new THREE.Mesh(headGeo, res.mats.netRope)
  headRope.castShadow = true
  g.add(headRope)

  // Three physical lashing loops tying the net securely around the gunwale timber rail
  const lashGeo = new THREE.TorusGeometry(0.060, 0.011, 6, 14)
  res.geometries.push(lashGeo)
  for (const lx of [-0.74, 0, 0.74]) {
    const lash = new THREE.Mesh(lashGeo, res.mats.netRopeWet)
    lash.position.set(lx, -0.018, 0)
    lash.rotation.y = Math.PI / 2
    lash.castShadow = true
    g.add(lash)
  }

  // Genuine 3D open-mesh woven net panel draping over the hull side toward the Nile
  addWovenRopePanel(g, res, {
    cols: 11,
    rows: 6,
    strandRadius: 0.0085,
    borderRadius: 0.017,
    knotRadius: 0.0145,
    jitter: 0.011,
    ropeMat: res.mats.netRope,
    borderMat: res.mats.netRopeWet,
    edges: { top: false, bottom: true, left: true, right: true },
    floatEdge: 'top',
    floatCount: 4,
    weightEdge: 'bottom',
    weightCount: 5,
    seed: 37,
    sample: (u, v) => {
      const taper = 1 - v * 0.24
      const x = (u - 0.5) * 1.84 * taper
      const sag = Math.sin(u * Math.PI)
      const fold = Math.sin(u * Math.PI * 3.0) * 0.028 * v
      // Curve gently outward clear of the hull side (gunwale face is at z=-0.08 in net local space)
      const z = -0.02 - Math.sin(v * Math.PI * 0.62) * (0.14 + sag * 0.08) - fold
      const y = 0.02 - v * (0.40 + sag * 0.14)
      return new THREE.Vector3(x, y, z)
    },
  })

  // Distinct wooden corner toggle pegs so silhouette reads unmistakably from boat & pier angles
  const pegGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.14, 6)
  res.geometries.push(pegGeo)
  for (const px of [-0.90, 0.90]) {
    const peg = new THREE.Mesh(pegGeo, res.mats.woodDark)
    peg.position.set(px, 0.03, -0.01)
    peg.rotation.x = Math.PI / 2
    g.add(peg)
  }

  return g
}

export interface SluiceGateRig {
  root: THREE.Group
  gatePanel: THREE.Group
  liftStem: THREE.Mesh
  windlassPivot: THREE.Group
  wheelPivot: THREE.Group
  pulleyPivot: THREE.Group
  hoistRope: THREE.Mesh
  gateDropRope: THREE.Mesh
  sluiceFoam: THREE.Mesh
  spillMat: THREE.MeshBasicMaterial
}

export function buildAncientSluiceGate(res: EconomyVisualResources): SluiceGateRig {
  const { mats } = res
  const root = new THREE.Group()
  root.name = 'operable irrigation gate controls'

  // Stepped limestone foundation plinth with recessed water channel floor
  const bed = box(1.38, 0.14, 1.56, 0, -0.02, 0, mats.soilMoist)
  const sill = box(1.38, 0.12, 0.58, 0, 0.03, 0, mats.chamberStone)
  const cheekL = box(0.46, 0.28, 1.48, -0.88, 0.14, 0, mats.limestone)
  const cheekR = box(0.46, 0.28, 1.48, 0.88, 0.14, 0, mats.limestone)
  root.add(bed, sill, cheekL, cheekR)

  // Heavy flanking dressed limestone piers with sloped south funneling wing walls
  for (const side of [-1, 1] as const) {
    const pierLower = box(0.44, 1.24, 0.72, side * 0.84, 0.78, 0, mats.limestone)
    const pierUpper = box(0.40, 1.06, 0.66, side * 0.82, 1.88, 0, mats.limestoneTrim)
    const cap = box(0.50, 0.14, 0.76, side * 0.82, 2.40, 0, mats.sandstone)
    // Vertical timber & bronze recessed guide grooves that hold the sliding gate panel
    const grooveBack = box(0.08, 2.15, 0.12, side * 0.62, 1.18, -0.14, mats.woodDark)
    const grooveFront = box(0.08, 2.15, 0.12, side * 0.62, 1.18, 0.14, mats.woodDark)
    const bronzePlate = box(0.06, 0.28, 0.34, side * 0.61, 0.88, 0, mats.bronze)
    // Flared south intake wing buttress guiding canal water cleanly into the gate opening
    const wing = box(0.28, 0.52, 0.62, side * 0.92, 0.26, 0.72, mats.limestone)
    wing.rotation.y = side * -0.18
    // North exit buttress stone
    const exitWing = box(0.28, 0.42, 0.46, side * 0.90, 0.21, -0.66, mats.mudbrick)
    exitWing.rotation.y = side * 0.14
    root.add(pierLower, pierUpper, cap, grooveBack, grooveFront, bronzePlate, wing, exitWing)
  }

  // Carved sandstone lintel, cavetto cornice, and lapis/bronze Nile-wave emblem tablet
  const lintel = box(2.26, 0.30, 0.74, 0, 2.52, 0, mats.sandstone)
  const cornice = box(2.44, 0.16, 0.88, 0, 2.72, 0, mats.limestoneTrim)
  const emblemBack = box(0.86, 0.22, 0.08, 0, 2.52, 0.39, mats.lapis)
  const emblemGold = box(0.68, 0.07, 0.09, 0, 2.52, 0.40, mats.gold)
  const collar = box(0.28, 0.18, 0.28, 0, 2.74, 0, mats.bronze)
  root.add(lintel, cornice, emblemBack, emblemGold, collar)

  // Overhead front timber crossbeam holding the pulley block
  for (const sx of [-0.82, 0.82]) {
    const bracket = box(0.14, 0.14, 0.78, sx, 2.26, 0.34, mats.woodDark)
    const lowerBracket = box(0.14, 0.14, 0.58, sx, 1.48, 0.38, mats.woodDark)
    const strut = box(0.10, 0.58, 0.10, sx, 1.24, 0.48, mats.woodDark)
    strut.rotation.x = 0.52
    root.add(bracket, lowerBracket, strut)
  }
  const topBeam = box(1.94, 0.14, 0.14, 0, 2.28, 0.52, mats.woodDark)
  root.add(topBeam)

  // Sliding wooden sluice gate panel with planks, horizontal battens, bronze straps, and wet bottom edge
  const gatePanel = new THREE.Group()
  gatePanel.name = 'sluice gate panel'
  gatePanel.position.set(0, 0.70, 0)
  for (let i = 0; i < 6; i += 1) {
    const px = -0.50 + i * 0.20
    const plank = box(0.185, 1.18, 0.11, px, 0, 0, i % 2 === 0 ? mats.wood : mats.woodDark)
    gatePanel.add(plank)
  }
  // Damp darkened waterline apron along the lower edge of the wooden gate
  gatePanel.add(box(1.18, 0.26, 0.125, 0, -0.46, 0, mats.mudbrickDark))
  // Horizontal mortised oak battens & bronze corner straps
  for (const by of [-0.30, 0.14, 0.50]) {
    gatePanel.add(box(1.20, 0.10, 0.15, 0, by, 0, mats.woodDark))
    for (const sx of [-0.52, 0.52]) {
      gatePanel.add(box(0.12, 0.08, 0.165, sx, by, 0, mats.bronze))
    }
  }
  // Heavy bronze lifting eye-ring atop the gate panel
  const eyeGeo = new THREE.TorusGeometry(0.085, 0.020, 7, 14)
  res.geometries.push(eyeGeo)
  const eyeRing = new THREE.Mesh(eyeGeo, mats.bronze)
  eyeRing.position.set(0, 0.64, 0.03)
  gatePanel.add(eyeRing)
  root.add(gatePanel)

  // Vertical notched timber lifting stem attached solidly to the gate panel rising through lintel collar
  const stemGeo = new THREE.BoxGeometry(0.10, 1.85, 0.10)
  res.geometries.push(stemGeo)
  const liftStem = new THREE.Mesh(stemGeo, mats.woodDark)
  liftStem.position.set(0, 1.75, 0)
  liftStem.castShadow = true
  root.add(liftStem)

  // Horizontal acacia capstan windlass drum mounted on front brackets at player height
  const windlassPivot = new THREE.Group()
  windlassPivot.name = 'sluice windlass drum'
  windlassPivot.position.set(0, 1.48, 0.52)
  const drum = cyl(0.095, 0.095, 1.88, 10, 0, 0, 0, mats.wood)
  drum.rotation.z = Math.PI / 2
  const ropeWrap = cyl(0.118, 0.118, 0.42, 10, 0, 0, 0, mats.netRope)
  ropeWrap.rotation.z = Math.PI / 2
  for (const bx of [-0.82, 0.82]) {
    const bearing = cyl(0.135, 0.135, 0.09, 10, bx, 0, 0, mats.bronze)
    bearing.rotation.z = Math.PI / 2
    windlassPivot.add(bearing)
  }
  windlassPivot.add(drum, ropeWrap)
  root.add(windlassPivot)

  // Spoked bronze-rimmed Ancient Egyptian lifting wheel + wooden crank handle on the east pier side
  const wheelPivot = new THREE.Group()
  wheelPivot.name = 'sluice control wheel'
  wheelPivot.position.set(1.06, 1.48, 0.52)
  const wheelRimGeo = new THREE.TorusGeometry(0.36, 0.042, 8, 18)
  res.geometries.push(wheelRimGeo)
  const wheelRim = new THREE.Mesh(wheelRimGeo, mats.bronze)
  wheelRim.rotation.y = Math.PI / 2
  wheelRim.castShadow = true
  const wheelHub = cyl(0.085, 0.085, 0.14, 10, 0, 0, 0, mats.woodDark)
  wheelHub.rotation.z = Math.PI / 2
  wheelPivot.add(wheelRim, wheelHub)
  for (let i = 0; i < 4; i += 1) {
    const spoke = box(0.055, 0.68, 0.055, 0, 0, 0, mats.wood)
    spoke.rotation.x = (i * Math.PI) / 4
    wheelPivot.add(spoke)
  }
  // Protruding wooden crank handle gripped by the canal steward
  const crank = cyl(0.032, 0.038, 0.24, 8, 0.11, 0.34, 0, mats.gold)
  crank.rotation.z = Math.PI / 2
  wheelPivot.add(crank)
  root.add(wheelPivot)

  // Overhead wooden sheave pulley redirecting hoist rope cleanly onto the gate eye-ring
  const pulleyPivot = new THREE.Group()
  pulleyPivot.position.set(0, 2.28, 0.52)
  const pulleyWheel = cyl(0.125, 0.125, 0.085, 10, 0, 0, 0, mats.bronze)
  pulleyWheel.rotation.z = Math.PI / 2
  pulleyPivot.add(pulleyWheel)
  root.add(pulleyPivot)

  // Vertical hoist rope scaling smoothly between drum/pulley and gate lifting eye-ring
  const ropeGeo = new THREE.CylinderGeometry(0.022, 0.022, 1, 6)
  res.geometries.push(ropeGeo)
  const hoistRope = new THREE.Mesh(ropeGeo, mats.netRope)
  hoistRope.position.set(0, 1.88, 0.52)
  root.add(hoistRope)

  // Fixed horizontal lead rope connecting top pulley forward-to-back over the lintel edge
  const leadRope = cyl(0.020, 0.020, 0.50, 6, 0, 2.28, 0.27, mats.netRope)
  leadRope.rotation.x = Math.PI / 2
  // Dynamic drop rope connecting overhead back point straight down to the rising gate bronze lifting ring
  const gateDropRope = new THREE.Mesh(ropeGeo, mats.netRope)
  gateDropRope.position.set(0, 1.81, 0.03)
  root.add(leadRope, gateDropRope)

  // Water-level carved bronze gauge plaque on left pier face
  const gaugePlate = box(0.14, 0.90, 0.04, -0.82, 0.85, 0.38, mats.bronze)
  root.add(gaugePlate)
  for (let i = 0; i < 4; i += 1) {
    root.add(box(0.10, 0.035, 0.05, -0.82, 0.55 + i * 0.20, 0.385, mats.gold))
  }

  // Animated turbulent spill foam right beneath the lifted sluice gate lip on the north discharge side
  const spillMat = new THREE.MeshBasicMaterial({
    color: '#e6f6f2',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  res.materials.push(spillMat)
  const spillGeo = new THREE.PlaneGeometry(1.16, 0.82)
  res.geometries.push(spillGeo)
  const sluiceFoam = new THREE.Mesh(spillGeo, spillMat)
  sluiceFoam.rotation.x = -Math.PI / 2
  sluiceFoam.position.set(0, 0.068, -0.78)
  root.add(sluiceFoam)

  return {
    root,
    gatePanel,
    liftStem,
    windlassPivot,
    wheelPivot,
    pulleyPivot,
    hoistRope,
    gateDropRope,
    sluiceFoam,
    spillMat,
  }
}

export function stepSluiceGateRig(rig: SluiceGateRig, openAmount: number, elapsed: number): void {
  // Smooth ease-in-out curve for substantial mechanical timber-and-bronze weight
  const t = THREE.MathUtils.clamp(openAmount, 0, 1)
  const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
  const gateY = 0.70 + eased * 0.88
  rig.gatePanel.position.y = gateY
  rig.liftStem.position.y = gateY + 1.15
  // Keep vertical hoist rope stretching tautly from windlass drum (1.48) up to top pulley (2.28)
  rig.hoistRope.scale.y = 0.80
  rig.hoistRope.position.y = 1.88
  // Dynamic drop rope contracts cleanly from pulley height (2.28) down to gate eye-ring (gateY + 0.64)
  const eyeY = gateY + 0.64
  const dropLen = Math.max(0.06, 2.28 - eyeY)
  rig.gateDropRope.scale.y = dropLen
  rig.gateDropRope.position.y = eyeY + dropLen * 0.5
  // Spin capstan drum, bronze wheel, and pulley harmoniously as the gate lifts
  const spin = eased * Math.PI * 1.85
  rig.windlassPivot.rotation.x = spin
  rig.wheelPivot.rotation.x = spin
  rig.pulleyPivot.rotation.x = spin * 1.35

  // Turbulent sluice boil ripples beneath the open gate discharge lip
  const foamStrength = Math.max(0, (t - 0.12) / 0.88)
  rig.sluiceFoam.visible = foamStrength > 0.02
  rig.spillMat.opacity = foamStrength * (0.36 + 0.16 * Math.sin(elapsed * 6.5))
  rig.sluiceFoam.position.z = -0.82 - (elapsed * 0.45 % 0.28) * foamStrength
  rig.sluiceFoam.scale.set(0.92 + 0.08 * Math.sin(elapsed * 4.2), 0.75 + 0.35 * foamStrength, 1)
}

export function buildDamagedCanalSection(res: EconomyVisualResources): THREE.Group {
  const { mats } = res
  const g = new THREE.Group()
  g.name = 'damaged irrigation canal section'
  g.position.set(-12, 0, 2)

  // Recessed cracked dry mud bed spanning the 3.4m wall breach (-1.7 .. +1.7)
  g.add(
    box(3.52, 0.09, 1.82, 0, -0.055, 0, mats.waterDryBed),
    box(1.15, 0.05, 0.68, -0.78, -0.005, -0.22, mats.soilDry),
    box(0.95, 0.05, 0.72, 0.65, -0.005, 0.18, mats.soilDry),
    // Damp seepage stain spreading across the bottom of the breach
    box(1.85, 0.02, 1.25, -0.65, -0.002, 0.02, mats.soilMoist),
  )

  // Jagged stepped/sheared wall stubs extending from intact west (-1.7) and east (+1.7) walls
  const wallStubs: ReadonlyArray<readonly [number, number, number, number, number, number, THREE.Material, number]> = [
    // North broken wall stubs
    [-1.42, 0.11, -0.85, 0.62, 0.22, 0.28, mats.limestone, 0.02],
    [-1.02, 0.08, -0.88, 0.42, 0.16, 0.26, mats.mudbrickDark, -0.08],
    [1.40, 0.10, -0.85, 0.66, 0.20, 0.28, mats.limestone, -0.03],
    [0.95, 0.07, -0.80, 0.48, 0.14, 0.26, mats.mudbrick, 0.12],
    // South broken wall stubs
    [-1.36, 0.10, 0.85, 0.74, 0.20, 0.28, mats.limestone, -0.04],
    [-0.78, 0.07, 0.90, 0.44, 0.14, 0.28, mats.mudbrickDark, 0.16],
    [1.38, 0.11, 0.85, 0.70, 0.22, 0.28, mats.limestone, 0.05],
    [0.82, 0.08, 0.82, 0.42, 0.16, 0.25, mats.mudbrickDark, -0.14],
  ]
  for (const [x, y, z, w, h, d, mat, ry] of wallStubs) {
    const m = box(w, h, d, x, y, z, mat)
    m.rotation.y = ry
    g.add(m)
  }

  // Dislodged limestone coping slabs & split mudbrick rubble fallen inside and beside the breach
  const rubble: ReadonlyArray<readonly [number, number, number, number, number, number, THREE.Material, number, number, number]> = [
    [-0.36, 0.07, -0.28, 0.56, 0.18, 0.34, mats.limestone, 0.16, 0.42, -0.18],
    [0.24, 0.08, -0.12, 0.48, 0.20, 0.36, mats.chamberStone, -0.14, -0.58, 0.12],
    [-0.08, 0.06, 0.34, 0.52, 0.16, 0.30, mats.limestoneTrim, 0.12, 0.25, 0.16],
    [0.48, 0.06, 0.52, 0.38, 0.14, 0.26, mats.mudbrickDark, -0.20, 0.74, -0.08],
    [-0.55, 0.05, 0.46, 0.34, 0.12, 0.24, mats.mudbrick, 0.08, -0.35, 0.18],
    [0.12, 0.09, -0.96, 0.42, 0.16, 0.26, mats.limestone, -0.18, 0.48, -0.22],
    [-0.18, 0.07, 1.06, 0.46, 0.14, 0.28, mats.mudbrickDark, 0.15, -0.38, 0.10],
    [0.62, 0.05, -0.44, 0.28, 0.11, 0.22, mats.chamberStone, 0.06, 1.1, -0.14],
    [-0.74, 0.05, -0.42, 0.26, 0.11, 0.20, mats.limestone, -0.1, 0.85, 0.12],
    [0.02, 0.04, 0.08, 0.24, 0.10, 0.20, mats.mudbrickDark, 0.22, 0.65, -0.08],
  ]
  for (const [x, y, z, w, h, d, mat, rx, ry, rz] of rubble) {
    const chunk = box(w, h, d, x, y, z, mat)
    chunk.rotation.set(rx, ry, rz)
    g.add(chunk)
  }

  // Splintered temporary timber shoring board leaning beside the broken bank
  const plank = box(0.92, 0.06, 0.24, -0.12, 0.12, -1.04, mats.woodDark)
  plank.rotation.set(0.28, -0.32, 0.14)
  const stake = cyl(0.045, 0.055, 0.56, 6, 0.52, 0.22, -1.06, mats.wood)
  stake.rotation.z = 0.28
  g.add(plank, stake)

  return g
}

export function buildRepairedCanalSection(res: EconomyVisualResources): THREE.Group {
  const { mats } = res
  const g = new THREE.Group()
  g.name = 'repaired irrigation canal section'
  g.position.set(-12, 0, 2)

  // Smooth fitted limestone flagstone bed flush with adjacent canal channels (-1.7 .. +1.7)
  g.add(box(3.52, 0.10, 1.54, 0, -0.065, 0, mats.soilMoist))
  for (let i = 0; i < 4; i += 1) {
    const fx = -1.275 + i * 0.85
    g.add(box(0.85, 0.04, 1.44, fx, -0.028, 0, i % 2 === 0 ? mats.limestone : mats.limestoneTrim))
  }

  // Dressed ashlar masonry courses locking seamlessly flush into both intact wall ends
  for (const sz of [-0.85, 0.85]) {
    // Packed mud-plaster shoulder backing each wall
    g.add(box(3.52, 0.16, 0.16, 0, 0.06, sz + (sz > 0 ? 0.16 : -0.16), mats.soilMoist))
    // Lower dark mortar course
    g.add(box(3.48, 0.09, 0.28, 0, 0.045, sz, mats.chamberStone))
    // Staggered dressed limestone coping blocks
    const xs = [-1.42, -0.78, -0.14, 0.50, 1.14, 1.56]
    const ws = [0.60, 0.60, 0.60, 0.60, 0.60, 0.34]
    for (let i = 0; i < xs.length; i += 1) {
      const mat = i % 2 === 0 ? mats.limestoneTrim : mats.limestone
      g.add(box(ws[i], 0.16, 0.26, xs[i], 0.15, sz, mat))
    }
  }

  // Subtle carved bronze-and-gold keystone repair seal inset cleanly on the north wall
  g.add(
    box(0.46, 0.06, 0.30, 0, 0.24, -0.85, mats.bronze),
    box(0.32, 0.03, 0.10, 0, 0.275, -0.85, mats.gold),
  )

  return g
}

export function buildCanalRepairStaging(res: EconomyVisualResources): THREE.Group {
  const { mats } = res
  const g = new THREE.Group()
  g.name = 'canal repair materials and tools'
  // Tucked cleanly south-east of the breach (-9.9, 0, 3.65) so player approach to (-12, 2) stays unobstructed
  g.position.set(-9.9, 0, 3.65)

  // Neat stack of spare dressed limestone repair blocks & mudbricks
  g.add(
    box(0.56, 0.18, 0.32, 0, 0.09, 0, mats.limestone),
    box(0.52, 0.16, 0.30, 0.04, 0.26, -0.02, mats.limestoneTrim),
    box(0.46, 0.14, 0.28, 0.62, 0.07, 0.08, mats.mudbrick),
    box(0.44, 0.14, 0.26, 0.58, 0.21, 0.06, mats.mudbrickDark),
  )
  // Low wooden mortar trough
  g.add(
    box(0.62, 0.10, 0.38, -0.68, 0.05, 0.18, mats.woodDark),
    box(0.48, 0.06, 0.26, -0.68, 0.09, 0.18, mats.soilMoist),
  )
  // Terracotta water/mortar jar
  const jar = buildAmphora(mats.terracotta, 0.68)
  jar.position.set(-0.56, 0, -0.34)
  g.add(jar)
  // Traditional Ancient Egyptian wooden hoe / mattock leaning beside the limestone stack
  const handle = cyl(0.024, 0.028, 1.05, 6, 0.18, 0.48, 0.28, mats.wood)
  handle.rotation.set(-0.34, 0, -0.22)
  const blade = box(0.18, 0.04, 0.32, 0.28, 0.12, 0.48, mats.woodDark)
  blade.rotation.set(0.45, 0.15, -0.1)
  const tie = box(0.08, 0.08, 0.08, 0.26, 0.20, 0.40, mats.netRope)
  g.add(handle, blade, tie)

  return g
}


