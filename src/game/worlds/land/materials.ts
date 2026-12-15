import * as THREE from 'three'

export type LandMaterials = {
  sandDesert: THREE.MeshStandardMaterial
  sandPath: THREE.MeshStandardMaterial
  sandstone: THREE.MeshStandardMaterial
  sandstoneLight: THREE.MeshStandardMaterial
  sandstoneDark: THREE.MeshStandardMaterial
  mudbrick: THREE.MeshStandardMaterial
  mudbrickDark: THREE.MeshStandardMaterial
  gizaLimestone: THREE.MeshStandardMaterial
  casingLimestone: THREE.MeshStandardMaterial
  redGranite: THREE.MeshStandardMaterial
  menkaureBase: THREE.MeshStandardMaterial
  blackGranite: THREE.MeshStandardMaterial
  basalt: THREE.MeshStandardMaterial
  gold: THREE.MeshStandardMaterial
  bronze: THREE.MeshStandardMaterial
  lapis: THREE.MeshStandardMaterial
  wood: THREE.MeshStandardMaterial
  foliageGrass: THREE.MeshStandardMaterial
  foliageReed: THREE.MeshStandardMaterial
  reedPlume: THREE.MeshStandardMaterial
  palmTrunk: THREE.MeshStandardMaterial
  palmFrond: THREE.MeshStandardMaterial
  flowerGold: THREE.MeshStandardMaterial
  waterMaterial: THREE.MeshStandardMaterial
  waterUniforms: { uTime: { value: number } }
  muralOsiris: THREE.MeshStandardMaterial
  muralIsis: THREE.MeshStandardMaterial
  muralHathor: THREE.MeshStandardMaterial
  muralAten: THREE.MeshStandardMaterial
  muralJudgment: THREE.MeshStandardMaterial
  muralAssessors: THREE.MeshStandardMaterial
  muralReeds: THREE.MeshStandardMaterial
  carnelian: THREE.MeshStandardMaterial
  turquoiseMaat: THREE.MeshStandardMaterial
  lotusWhite: THREE.MeshStandardMaterial
  lotusPink: THREE.MeshStandardMaterial
  waterLilyPad: THREE.MeshStandardMaterial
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
    const tex = new THREE.DataTexture(new Uint8Array([200, 170, 130, 255]), 1, 1)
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

function drawCoursePattern(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  base: string,
  mortar: string,
  rows: number,
  cols: number,
  jitter = 14,
): void {
  ctx.fillStyle = base
  ctx.fillRect(0, 0, w, h)
  const rh = h / rows
  const cw = w / cols
  for (let r = 0; r < rows; r += 1) {
    const offset = (r % 2) * (cw * 0.5)
    for (let c = -1; c <= cols; c += 1) {
      const shade = ((r * 13 + c * 7) % 5) - 2
      ctx.fillStyle = shade === 0 ? base : `rgba(${shade > 0 ? '255,244,215' : '60,40,20'},${Math.abs(shade) * 0.045})`
      ctx.fillRect(c * cw + offset + 2, r * rh + 2, cw - 4, rh - 4)
    }
    ctx.fillStyle = mortar
    ctx.fillRect(0, r * rh, w, 2)
    for (let c = 0; c <= cols; c += 1) {
      ctx.fillRect((c * cw + offset) % w, r * rh, 2, rh)
    }
  }
  for (let i = 0; i < 180; i += 1) {
    const x = (i * 73) % w
    const y = (i * 137) % h
    ctx.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${jitter / 300})` : `rgba(30,18,8,${jitter / 260})`
    ctx.fillRect(x, y, 3, 2)
  }
}

export function createLandMaterials(maxAnisotropy = 4): LandMaterials {
  const textures: THREE.Texture[] = []
  const materials: THREE.Material[] = []
  const waterUniforms = { uTime: { value: 0 } }

  const track = <T extends THREE.Material>(m: T): T => {
    materials.push(m)
    return m
  }
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t)
    return t
  }

  const sandTex = trackTex(makeCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#c8925a'
    ctx.fillRect(0, 0, w, h)
    // Multi-frequency organic wind-blown desert sand ripples (no harsh seams)
    for (let y = 0; y < h; y += 6) {
      const phase = y * 0.14
      ctx.fillStyle = y % 12 === 0 ? 'rgba(248,220,174,0.13)' : 'rgba(98,58,28,0.08)'
      ctx.beginPath()
      ctx.moveTo(0, y)
      for (let x = 0; x <= w; x += 16) {
        const wave = Math.sin((x / w) * Math.PI * 4 + phase) * 2.4 + Math.cos((x / w) * Math.PI * 8 - phase * 0.5) * 1.1
        ctx.lineTo(x, y + wave)
      }
      ctx.lineTo(w, y + 4)
      ctx.lineTo(0, y + 4)
      ctx.closePath()
      ctx.fill()
    }
    // Fine desert quartz & ochre mineral grain
    for (let i = 0; i < 1400; i += 1) {
      const gx = (i * 97 + ((i * i) % 13)) % w
      const gy = (i * 151 + ((i * 7) % 19)) % h
      ctx.fillStyle = i % 3 === 0 ? 'rgba(252,232,196,0.16)' : i % 3 === 1 ? 'rgba(84,48,22,0.13)' : 'rgba(182,118,62,0.14)'
      ctx.fillRect(gx, gy, i % 5 === 0 ? 2 : 1, 1)
    }
  }, 18, 52, maxAnisotropy))

  const sandstoneTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawCoursePattern(ctx, w, h, '#cfa06b', 'rgba(84,54,32,0.34)', 6, 4, 18)
  }, 3, 3, maxAnisotropy))

  const mudTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawCoursePattern(ctx, w, h, '#946142', 'rgba(52,32,20,0.42)', 10, 6, 24)
  }, 4, 2, maxAnisotropy))

  const limestoneTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawCoursePattern(ctx, w, h, '#d7b887', 'rgba(92,70,45,0.3)', 8, 5, 16)
  }, 5, 5, maxAnisotropy))

  const graniteTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawCoursePattern(ctx, w, h, '#7d4b40', 'rgba(34,20,16,0.4)', 6, 3, 28)
  }, 2, 2, maxAnisotropy))

  const menkaureBaseTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    drawCoursePattern(ctx, w, h, '#c79a72', 'rgba(78,52,34,0.28)', 5, 6, 18)
  }, 6, 2, maxAnisotropy))

  const grassTex = trackTex(makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#537b3d'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 360; i += 1) {
      const x = (i * 53) % w
      const y = (i * 97) % h
      ctx.fillStyle = i % 3 === 0 ? '#69944a' : i % 3 === 1 ? '#456a31' : '#859d4b'
      ctx.fillRect(x, y, 4, 6)
    }
  }, 12, 14, maxAnisotropy))

  const makeMuralTex = (draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) =>
    trackTex(makeCanvasTexture(512, 256, draw, 1, 1, maxAnisotropy))

  const osirisTex = makeMuralTex((ctx, w, h) => {
    ctx.fillStyle = '#c89b62'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#6f4826'
    ctx.lineWidth = 6
    ctx.strokeRect(10, 10, w - 20, h - 20)
    // Atef crown & mummiform silhouette + crook & flail
    ctx.fillStyle = '#2d5c46'
    ctx.fillRect(w / 2 - 22, 118, 44, 112)
    ctx.fillStyle = '#e2ba68'
    ctx.beginPath()
    ctx.ellipse(w / 2, 74, 18, 30, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#f2f0e6'
    ctx.fillRect(w / 2 - 14, 34, 28, 34)
    ctx.fillStyle = '#477f94'
    ctx.fillRect(46, 48, 34, 160)
    ctx.fillRect(w - 80, 48, 34, 160)
  })

  const isisTex = makeMuralTex((ctx, w, h) => {
    ctx.fillStyle = '#cfa36c'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#704928'
    ctx.lineWidth = 5
    ctx.strokeRect(10, 10, w - 20, h - 20)
    // Winged solar protection & throne emblem
    ctx.fillStyle = '#2e597a'
    ctx.beginPath()
    ctx.moveTo(w / 2, 130)
    ctx.lineTo(80, 70)
    ctx.lineTo(130, 155)
    ctx.closePath()
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(w / 2, 130)
    ctx.lineTo(w - 80, 70)
    ctx.lineTo(w - 130, 155)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#dfa944'
    ctx.beginPath()
    ctx.arc(w / 2, 74, 22, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#6f4826'
    ctx.fillRect(w / 2 - 16, 128, 32, 92)
  })

  const hathorTex = makeMuralTex((ctx, w, h) => {
    ctx.fillStyle = '#d3a76f'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#784e2a'
    ctx.lineWidth = 5
    ctx.strokeRect(10, 10, w - 20, h - 20)
    // Horns cradling sun disk + sistrum emblem
    ctx.strokeStyle = '#2d241d'
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.arc(w / 2, 78, 38, 0.25 * Math.PI, 0.75 * Math.PI, true)
    ctx.stroke()
    ctx.fillStyle = '#c84b31'
    ctx.beginPath()
    ctx.arc(w / 2, 78, 22, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#d9a441'
    ctx.fillRect(w / 2 - 14, 128, 28, 86)
  })

  const atenTex = makeMuralTex((ctx, w, h) => {
    ctx.fillStyle = '#d9ba85'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#8b683e'
    ctx.lineWidth = 6
    ctx.strokeRect(8, 8, w - 16, h - 16)
    // Sun disk at top center
    const cx = w / 2
    const cy = 54
    ctx.fillStyle = '#e5a93b'
    ctx.beginPath()
    ctx.arc(cx, cy, 30, 0, Math.PI * 2)
    ctx.fill()
    // Diverging rays ending in small hands (Aten iconography)
    ctx.strokeStyle = '#d79628'
    ctx.lineWidth = 4
    for (let i = -5; i <= 5; i += 1) {
      const ex = cx + i * 38
      const ey = 212 - Math.abs(i) * 4
      ctx.beginPath()
      ctx.moveTo(cx + i * 4, cy + 26)
      ctx.lineTo(ex, ey)
      ctx.stroke()
      ctx.fillStyle = '#b97822'
      ctx.beginPath()
      ctx.arc(ex, ey + 4, 5.5, 0, Math.PI * 2)
      ctx.fill()
    }
  })

  const judgmentTex = makeMuralTex((ctx, w, h) => {
    ctx.fillStyle = '#d3b27e'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#5c3c22'
    ctx.lineWidth = 8
    ctx.strokeRect(10, 10, w - 20, h - 20)
    // Balance beam illustration
    ctx.fillStyle = '#2d241f'
    ctx.fillRect(w / 2 - 6, 46, 12, 168)
    ctx.fillStyle = '#b8832c'
    ctx.fillRect(w / 2 - 110, 62, 220, 8)
    ctx.strokeStyle = '#5c3c22'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(w / 2 - 102, 70); ctx.lineTo(w / 2 - 122, 134); ctx.lineTo(w / 2 - 82, 134); ctx.closePath(); ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(w / 2 + 102, 70); ctx.lineTo(w / 2 + 82, 134); ctx.lineTo(w / 2 + 122, 134); ctx.closePath(); ctx.stroke()
    // Heart vessel left, Feather of Ma'at right
    ctx.fillStyle = '#a4382c'
    ctx.beginPath(); ctx.arc(w / 2 - 102, 124, 14, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#337a7c'
    ctx.fillRect(w / 2 + 98, 94, 8, 40)
    // Scribe & figure silhouettes
    ctx.fillStyle = '#314e6b'
    ctx.fillRect(46, 96, 26, 118)
    ctx.fillStyle = '#735032'
    ctx.fillRect(w - 76, 96, 26, 118)
  })

  // 21 Judges in two registers (paired on West and East hall walls = 42 Assessors of Ma'at)
  const assessorsTex = makeMuralTex((ctx, w, h) => {
    ctx.fillStyle = '#d3b27e'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#624022'
    ctx.lineWidth = 6
    ctx.strokeRect(8, 8, w - 16, h - 16)
    ctx.fillStyle = '#92673d'
    ctx.fillRect(14, h * 0.5 - 3, w - 28, 6)
    const count = 11 // 11 upper + 10 lower = 21 per wall (42 across both walls)
    for (let row = 0; row < 2; row += 1) {
      const rowFigs = row === 0 ? count : count - 1
      const yBase = row === 0 ? 114 : 234
      const spacing = (w - 56) / rowFigs
      for (let i = 0; i < rowFigs; i += 1) {
        const cx = 36 + i * spacing + (row === 1 ? spacing * 0.5 : 0)
        // Kheker frieze & seated/squatting judge silhouette
        ctx.fillStyle = i % 2 === 0 ? '#f0e7cf' : '#c89e52'
        ctx.fillRect(cx - 10, yBase - 46, 20, 44)
        // Lapis / ochre skin head & shoulder collar
        ctx.fillStyle = i % 3 === 0 ? '#2b5573' : '#b2683a'
        ctx.beginPath()
        ctx.arc(cx, yBase - 58, 7.5, 0, Math.PI * 2)
        ctx.fill()
        // Turquoise Ma'at feather crown
        ctx.fillStyle = '#2d8282'
        ctx.fillRect(cx - 2, yBase - 82, 4, 18)
        ctx.beginPath()
        ctx.arc(cx + 2, yBase - 80, 4, -Math.PI * 0.5, Math.PI * 0.5)
        ctx.fill()
      }
    }
  })

  const reedsTex = makeMuralTex((ctx, w, h) => {
    ctx.fillStyle = '#d2b782'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#4f8580'
    ctx.fillRect(20, 178, w - 40, 52)
    ctx.fillStyle = '#4e793e'
    for (let x = 36; x < w - 36; x += 28) {
      ctx.fillRect(x, 82, 5, 100)
      ctx.beginPath()
      ctx.arc(x + 2, 78, 12, Math.PI, 0)
      ctx.fill()
    }
    ctx.fillStyle = '#c88d3a'
    ctx.fillRect(190, 150, 132, 30)
  })

  const waterMaterial = track(new THREE.MeshStandardMaterial({
    color: '#3c8e8a',
    roughness: 0.16,
    metalness: 0.18,
    transparent: true,
    opacity: 0.78,
  }))
  waterMaterial.onBeforeCompile = shader => {
    shader.uniforms.uTime = waterUniforms.uTime
    shader.vertexShader = `uniform float uTime;\nvarying vec2 vWaterUv;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vWaterUv = uv;
      transformed.y += sin(position.x * 1.4 + uTime * 1.8) * 0.02 + cos(position.z * 1.1 + uTime * 1.5) * 0.02;`,
    )
    shader.fragmentShader = `uniform float uTime;\nvarying vec2 vWaterUv;\n${shader.fragmentShader}`.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float shimmer = 0.06 * sin(vWaterUv.x * 40.0 + uTime * 2.1) * cos(vWaterUv.y * 40.0 - uTime * 1.7);
      diffuseColor.rgb += vec3(0.08 + shimmer, 0.14 + shimmer, 0.12);`,
    )
  }

  return {
    sandDesert: track(new THREE.MeshStandardMaterial({ map: sandTex, color: '#d4a36e', roughness: 0.94, metalness: 0 })),
    sandPath: track(new THREE.MeshStandardMaterial({ map: sandTex, color: '#e1b880', roughness: 0.9, metalness: 0 })),
    sandstone: track(new THREE.MeshStandardMaterial({ map: sandstoneTex, color: '#d1a36e', roughness: 0.88, metalness: 0.02 })),
    sandstoneLight: track(new THREE.MeshStandardMaterial({ map: sandstoneTex, color: '#e2bc8a', roughness: 0.84, metalness: 0.02 })),
    sandstoneDark: track(new THREE.MeshStandardMaterial({ map: sandstoneTex, color: '#9c6e44', roughness: 0.92, metalness: 0.02 })),
    mudbrick: track(new THREE.MeshStandardMaterial({ map: mudTex, color: '#9e6c4b', roughness: 0.96, metalness: 0 })),
    mudbrickDark: track(new THREE.MeshStandardMaterial({ map: mudTex, color: '#784c33', roughness: 0.96, metalness: 0 })),
    gizaLimestone: track(new THREE.MeshStandardMaterial({ map: limestoneTex, color: '#d7b682', roughness: 0.9, metalness: 0.02 })),
    casingLimestone: track(new THREE.MeshStandardMaterial({ color: '#ece0c4', roughness: 0.68, metalness: 0.02 })),
    redGranite: track(new THREE.MeshStandardMaterial({ map: graniteTex, color: '#8d5347', roughness: 0.72, metalness: 0.08 })),
    menkaureBase: track(new THREE.MeshStandardMaterial({ map: menkaureBaseTex, color: '#e2c5a6', roughness: 0.85, metalness: 0.03 })),
    blackGranite: track(new THREE.MeshStandardMaterial({ color: '#27262a', roughness: 0.42, metalness: 0.16 })),
    basalt: track(new THREE.MeshStandardMaterial({ color: '#3b3532', roughness: 0.75, metalness: 0.08 })),
    gold: track(new THREE.MeshStandardMaterial({ color: '#e6b252', emissive: '#59360a', emissiveIntensity: 0.35, roughness: 0.32, metalness: 0.78 })),
    bronze: track(new THREE.MeshStandardMaterial({ color: '#8c6239', roughness: 0.45, metalness: 0.65 })),
    lapis: track(new THREE.MeshStandardMaterial({ color: '#2b5d8f', emissive: '#102944', emissiveIntensity: 0.25, roughness: 0.45, metalness: 0.2 })),
    wood: track(new THREE.MeshStandardMaterial({ color: '#73482b', roughness: 0.85, metalness: 0.05 })),
    foliageGrass: track(new THREE.MeshStandardMaterial({ map: grassTex, color: '#70984c', roughness: 0.92, metalness: 0 })),
    foliageReed: track(new THREE.MeshStandardMaterial({ color: '#4d7a3d', roughness: 0.82, metalness: 0 })),
    reedPlume: track(new THREE.MeshStandardMaterial({ color: '#b7a968', roughness: 0.88, metalness: 0 })),
    palmTrunk: track(new THREE.MeshStandardMaterial({ color: '#7d5738', roughness: 0.94, metalness: 0 })),
    palmFrond: track(new THREE.MeshStandardMaterial({ color: '#4e7c3a', roughness: 0.78, metalness: 0, side: THREE.DoubleSide })),
    flowerGold: track(new THREE.MeshStandardMaterial({ color: '#ebc35b', emissive: '#543b0b', emissiveIntensity: 0.2, roughness: 0.6 })),
    waterMaterial,
    waterUniforms,
    muralOsiris: track(new THREE.MeshStandardMaterial({ map: osirisTex, roughness: 0.76 })),
    muralIsis: track(new THREE.MeshStandardMaterial({ map: isisTex, roughness: 0.76 })),
    muralHathor: track(new THREE.MeshStandardMaterial({ map: hathorTex, roughness: 0.76 })),
    muralAten: track(new THREE.MeshStandardMaterial({ map: atenTex, roughness: 0.74 })),
    muralJudgment: track(new THREE.MeshStandardMaterial({ map: judgmentTex, roughness: 0.72 })),
    muralAssessors: track(new THREE.MeshStandardMaterial({ map: assessorsTex, roughness: 0.74 })),
    muralReeds: track(new THREE.MeshStandardMaterial({ map: reedsTex, roughness: 0.76 })),
    carnelian: track(new THREE.MeshStandardMaterial({ color: '#a83424', emissive: '#3b0e08', emissiveIntensity: 0.18, roughness: 0.34, metalness: 0.08 })),
    turquoiseMaat: track(new THREE.MeshStandardMaterial({ color: '#2b8a8b', emissive: '#0c3638', emissiveIntensity: 0.22, roughness: 0.42, metalness: 0.12 })),
    lotusWhite: track(new THREE.MeshStandardMaterial({ color: '#f7efd8', emissive: '#2c2414', emissiveIntensity: 0.12, roughness: 0.55 })),
    lotusPink: track(new THREE.MeshStandardMaterial({ color: '#e598a4', emissive: '#38151d', emissiveIntensity: 0.14, roughness: 0.58 })),
    waterLilyPad: track(new THREE.MeshStandardMaterial({ color: '#3b7438', roughness: 0.74, metalness: 0.02 })),
    dispose: () => {
      for (const tex of textures) tex.dispose()
      for (const mat of materials) mat.dispose()
    },
  }
}
