import * as THREE from 'three'

export type ExplorerRigLimbs = {
  torsoPivot: THREE.Group
  headPivot: THREE.Group
  leftLeg: THREE.Group
  rightLeg: THREE.Group
  leftKnee: THREE.Group
  rightKnee: THREE.Group
  leftArm: THREE.Group
  rightArm: THREE.Group
  leftElbow: THREE.Group
  rightElbow: THREE.Group
  leftHand: THREE.Object3D
  rightHand: THREE.Object3D
}

export type ExplorerMaterials = {
  skinMat: THREE.MeshStandardMaterial
  shirtMat: THREE.MeshStandardMaterial
  shirtCuffMat: THREE.MeshStandardMaterial
  leatherMat: THREE.MeshStandardMaterial
  brassMat: THREE.MeshStandardMaterial
}

export type BuiltExplorerModel = {
  fallbackLimbs: ExplorerRigLimbs
  riderHands: {
    leftHand: THREE.Object3D
    rightHand: THREE.Object3D
  }
  materials: ExplorerMaterials
}

export type FirstPersonArmsRig = {
  root: THREE.Group
  leftArm: THREE.Group
  rightArm: THREE.Group
  leftHand: THREE.Group
  rightHand: THREE.Group
  applyMaterials: (materials: ExplorerMaterials) => void
}

type ExplorerTextureSet = {
  skinMap?: THREE.CanvasTexture
  skinRoughness?: THREE.CanvasTexture
  skinBump?: THREE.CanvasTexture
  hairMap?: THREE.CanvasTexture
  hairBump?: THREE.CanvasTexture
  eyeMap?: THREE.CanvasTexture
  shirtMap?: THREE.CanvasTexture
  shirtBump?: THREE.CanvasTexture
  vestMap?: THREE.CanvasTexture
  vestBump?: THREE.CanvasTexture
  trousersMap?: THREE.CanvasTexture
  trousersBump?: THREE.CanvasTexture
  scarfMap?: THREE.CanvasTexture
  scarfBump?: THREE.CanvasTexture
  leatherMap?: THREE.CanvasTexture
  leatherBump?: THREE.CanvasTexture
  packMap?: THREE.CanvasTexture
  packBump?: THREE.CanvasTexture
}

function hash2D(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123
  return n - Math.floor(n)
}

function makeCanvasTexture(
  width: number,
  height: number,
  colorSpace: THREE.ColorSpace,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture | undefined {
  if (typeof document === 'undefined') return undefined
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (
    !ctx
    || typeof ctx.fillRect !== 'function'
    || typeof ctx.createRadialGradient !== 'function'
    || typeof ctx.bezierCurveTo !== 'function'
    || typeof ctx.ellipse !== 'function'
    || typeof ctx.setLineDash !== 'function'
  ) return undefined
  draw(ctx, width, height)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = colorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

function createExplorerTextures(): ExplorerTextureSet {
  // Skin: warm medium-tan base with subtle pores, freckle variation, and roughness/bump micro-detail
  const skinMap = makeCanvasTexture(256, 256, THREE.SRGBColorSpace, (ctx, w, h) => {
    ctx.fillStyle = '#c58b64'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 420; i += 1) {
      const x = hash2D(i, 1, 3) * w
      const y = hash2D(i, 2, 3) * h
      const r = 4 + hash2D(i, 3, 3) * 18
      const warm = hash2D(i, 4, 3) > 0.45
      ctx.fillStyle = warm ? 'rgba(182, 108, 72, 0.06)' : 'rgba(220, 178, 138, 0.055)'
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
    for (let i = 0; i < 1800; i += 1) {
      const x = hash2D(i, 5, 9) * w
      const y = hash2D(i, 6, 9) * h
      ctx.fillStyle = hash2D(i, 7, 9) > 0.5 ? 'rgba(110, 62, 38, 0.09)' : 'rgba(235, 195, 160, 0.07)'
      ctx.fillRect(x, y, 1.5, 1.5)
    }
  })

  const skinBump = makeCanvasTexture(256, 256, THREE.NoColorSpace, (ctx, w, h) => {
    ctx.fillStyle = '#808080'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 2400; i += 1) {
      const x = hash2D(i, 1, 14) * w
      const y = hash2D(i, 2, 14) * h
      const v = Math.floor(110 + hash2D(i, 3, 14) * 38)
      ctx.fillStyle = `rgb(${v},${v},${v})`
      ctx.fillRect(x, y, 2, 2)
    }
  })

  const skinRoughness = makeCanvasTexture(256, 256, THREE.NoColorSpace, (ctx, w, h) => {
    ctx.fillStyle = '#d2d2d2'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 550; i += 1) {
      const x = hash2D(i, 1, 17) * w
      const y = hash2D(i, 2, 17) * h
      const r = 3 + hash2D(i, 3, 17) * 14
      const v = Math.floor(192 + hash2D(i, 4, 17) * 42)
      ctx.fillStyle = `rgba(${v},${v},${v},0.35)`
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
  })

  // Hair: directional dark espresso strands with subtle highlight variation
  const hairMap = makeCanvasTexture(256, 256, THREE.SRGBColorSpace, (ctx, w, h) => {
    ctx.fillStyle = '#1f1713'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 680; i += 1) {
      const x = hash2D(i, 1, 21) * w
      const lum = Math.floor(22 + hash2D(i, 2, 21) * 34)
      ctx.strokeStyle = `rgb(${lum + 10},${lum + 4},${lum})`
      ctx.lineWidth = 0.8 + hash2D(i, 3, 21) * 1.6
      ctx.beginPath()
      ctx.moveTo(x, 0)
      const drift = (hash2D(i, 4, 21) - 0.5) * 10
      ctx.bezierCurveTo(x + drift, h * 0.35, x - drift * 0.6, h * 0.7, x + drift * 0.3, h)
      ctx.stroke()
    }
  })

  const hairBump = makeCanvasTexture(256, 256, THREE.NoColorSpace, (ctx, w, h) => {
    ctx.fillStyle = '#707070'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 720; i += 1) {
      const x = hash2D(i, 1, 24) * w
      const v = Math.floor(85 + hash2D(i, 2, 24) * 115)
      ctx.strokeStyle = `rgb(${v},${v},${v})`
      ctx.lineWidth = 0.9 + hash2D(i, 3, 24) * 1.4
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x + (hash2D(i, 4, 24) - 0.5) * 8, h)
      ctx.stroke()
    }
  })

  // Eye iris/sclera texture centered on the sphere's front face (+Z maps to u = 0.25 in Three.js,
  // so we paint directly onto a planar curved eye patch where UV (0.5, 0.5) is the iris center!)
  const eyeMap = makeCanvasTexture(128, 128, THREE.SRGBColorSpace, (ctx, w, h) => {
    const cx = w * 0.5
    const cy = h * 0.5
    const grad = ctx.createRadialGradient(cx, cy, w * 0.14, cx, cy, w * 0.5)
    grad.addColorStop(0, '#f4efe7')
    grad.addColorStop(0.72, '#ebe1d4')
    grad.addColorStop(1, '#c9aba0')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)

    // Subtle iris limbal ring
    const irisR = w * 0.27
    ctx.fillStyle = '#251a12'
    ctx.beginPath()
    ctx.arc(cx, cy, irisR, 0, Math.PI * 2)
    ctx.fill()

    // Warm hazel-brown iris body
    const irisGrad = ctx.createRadialGradient(cx, cy, w * 0.08, cx, cy, irisR * 0.92)
    irisGrad.addColorStop(0, '#6e4726')
    irisGrad.addColorStop(0.55, '#54351d')
    irisGrad.addColorStop(1, '#2b1b11')
    ctx.fillStyle = irisGrad
    ctx.beginPath()
    ctx.arc(cx, cy, irisR * 0.92, 0, Math.PI * 2)
    ctx.fill()

    // Radial iris fibers
    for (let i = 0; i < 42; i += 1) {
      const a = (i / 42) * Math.PI * 2
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(155, 108, 62, 0.42)' : 'rgba(32, 20, 12, 0.35)'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.moveTo(cx + Math.cos(a) * w * 0.09, cy + Math.sin(a) * w * 0.09)
      ctx.lineTo(cx + Math.cos(a) * irisR * 0.86, cy + Math.sin(a) * irisR * 0.86)
      ctx.stroke()
    }

    // Crisp pupil
    ctx.fillStyle = '#0c0908'
    ctx.beginPath()
    ctx.arc(cx, cy, w * 0.115, 0, Math.PI * 2)
    ctx.fill()

    // Subtle crisp catchlight glint (keeps natural life without cartoonish sparkle)
    ctx.fillStyle = 'rgba(255, 250, 240, 0.85)'
    ctx.beginPath()
    ctx.arc(cx - w * 0.075, cy - w * 0.08, w * 0.036, 0, Math.PI * 2)
    ctx.fill()
  })

  if (eyeMap) {
    eyeMap.wrapS = THREE.ClampToEdgeWrapping
    eyeMap.wrapT = THREE.ClampToEdgeWrapping
  }

  // Shared fabric weave generator
  const makeFabricPair = (
    baseHex: string,
    stripeA: string,
    stripeB: string,
    weaveStep: number,
    seed: number,
    seamSpacing = 0,
  ) => {
    const map = makeCanvasTexture(256, 256, THREE.SRGBColorSpace, (ctx, w, h) => {
      ctx.fillStyle = baseHex
      ctx.fillRect(0, 0, w, h)
      // Subtle woven warp & weft
      for (let y = 0; y < h; y += weaveStep) {
        ctx.fillStyle = (y / weaveStep) % 2 === 0 ? stripeA : stripeB
        ctx.fillRect(0, y, w, Math.max(1, weaveStep * 0.45))
      }
      for (let x = 0; x < w; x += weaveStep) {
        ctx.fillStyle = (x / weaveStep) % 2 === 0 ? stripeB : stripeA
        ctx.fillRect(x, 0, Math.max(1, weaveStep * 0.45), h)
      }
      // Subtle natural crease & wear tonal patches
      for (let i = 0; i < 65; i += 1) {
        const px = hash2D(i, 1, seed) * w
        const py = hash2D(i, 2, seed) * h
        const rw = 16 + hash2D(i, 3, seed) * 48
        const rh = 10 + hash2D(i, 4, seed) * 32
        ctx.fillStyle = hash2D(i, 5, seed) > 0.5 ? 'rgba(255,245,225,0.045)' : 'rgba(25,18,12,0.065)'
        ctx.beginPath()
        ctx.ellipse(px, py, rw, rh, hash2D(i, 6, seed) * Math.PI, 0, Math.PI * 2)
        ctx.fill()
      }
      if (seamSpacing > 0) {
        ctx.strokeStyle = 'rgba(28, 20, 14, 0.24)'
        ctx.lineWidth = 1.5
        ctx.setLineDash([5, 4])
        for (let sx = seamSpacing; sx < w; sx += seamSpacing) {
          ctx.beginPath()
          ctx.moveTo(sx, 0)
          ctx.lineTo(sx, h)
          ctx.stroke()
        }
        ctx.setLineDash([])
      }
    }, 1.5, 1.5)

    const bump = makeCanvasTexture(256, 256, THREE.NoColorSpace, (ctx, w, h) => {
      ctx.fillStyle = '#808080'
      ctx.fillRect(0, 0, w, h)
      for (let y = 0; y < h; y += weaveStep) {
        ctx.fillStyle = (y / weaveStep) % 2 === 0 ? '#969696' : '#6c6c6c'
        ctx.fillRect(0, y, w, Math.max(1, weaveStep * 0.5))
      }
      for (let x = 0; x < w; x += weaveStep) {
        ctx.fillStyle = (x / weaveStep) % 2 === 0 ? 'rgba(170,170,170,0.5)' : 'rgba(95,95,95,0.5)'
        ctx.fillRect(x, 0, Math.max(1, weaveStep * 0.5), h)
      }
      // Faint soft fold waves
      for (let i = 0; i < 8; i += 1) {
        const fy = (i / 8) * h + hash2D(i, 2, seed + 5) * 18
        const g = ctx.createLinearGradient(0, fy - 12, 0, fy + 12)
        g.addColorStop(0, 'rgba(128,128,128,0)')
        g.addColorStop(0.5, 'rgba(162,162,162,0.35)')
        g.addColorStop(1, 'rgba(128,128,128,0)')
        ctx.fillStyle = g
        ctx.fillRect(0, fy - 12, w, 24)
      }
    }, 1.5, 1.5)

    return { map, bump }
  }

  const shirt = makeFabricPair('#d6c2a0', 'rgba(255,248,232,0.09)', 'rgba(120,96,68,0.08)', 4, 31)
  const vest = makeFabricPair('#825e3e', 'rgba(220,185,140,0.075)', 'rgba(42,28,18,0.11)', 4, 43, 64)
  const trousers = makeFabricPair('#4b4034', 'rgba(130,115,92,0.08)', 'rgba(22,18,14,0.12)', 3, 57)
  const scarf = makeFabricPair('#39536c', 'rgba(160,188,214,0.09)', 'rgba(18,32,48,0.14)', 5, 71)
  const pack = makeFabricPair('#715941', 'rgba(205,178,140,0.07)', 'rgba(34,26,18,0.12)', 4, 83, 96)

  // Leather: oiled dark brown pebble grain with subtle dust wear
  const leatherMap = makeCanvasTexture(256, 256, THREE.SRGBColorSpace, (ctx, w, h) => {
    ctx.fillStyle = '#3d2b1d'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 650; i += 1) {
      const x = hash2D(i, 1, 91) * w
      const y = hash2D(i, 2, 91) * h
      const r = 1.8 + hash2D(i, 3, 91) * 4.5
      ctx.fillStyle = hash2D(i, 4, 91) > 0.45 ? 'rgba(92, 66, 44, 0.22)' : 'rgba(28, 18, 12, 0.25)'
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
    // Fine scuffs
    for (let i = 0; i < 28; i += 1) {
      const x = hash2D(i, 5, 95) * w
      const y = hash2D(i, 6, 95) * h
      ctx.strokeStyle = 'rgba(148, 118, 88, 0.16)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + (hash2D(i, 7, 95) - 0.5) * 28, y + (hash2D(i, 8, 95) - 0.5) * 14)
      ctx.stroke()
    }
  }, 1.5, 1.5)

  const leatherBump = makeCanvasTexture(256, 256, THREE.NoColorSpace, (ctx, w, h) => {
    ctx.fillStyle = '#787878'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 950; i += 1) {
      const x = hash2D(i, 1, 99) * w
      const y = hash2D(i, 2, 99) * h
      const r = 1.5 + hash2D(i, 3, 99) * 3.8
      const v = Math.floor(90 + hash2D(i, 4, 99) * 75)
      ctx.fillStyle = `rgb(${v},${v},${v})`
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
  }, 1.5, 1.5)

  return {
    skinMap,
    skinRoughness,
    skinBump,
    hairMap,
    hairBump,
    eyeMap,
    shirtMap: shirt.map,
    shirtBump: shirt.bump,
    vestMap: vest.map,
    vestBump: vest.bump,
    trousersMap: trousers.map,
    trousersBump: trousers.bump,
    scarfMap: scarf.map,
    scarfBump: scarf.bump,
    leatherMap,
    leatherBump,
    packMap: pack.map,
    packBump: pack.bump,
  }
}

/**
 * Create a smooth anatomical elliptical loft along Y from cross-section slices.
 * Keeps triangle count low while avoiding blocky boxes or uniform cylinders.
 */
function buildLoftedEllipsoid(
  slices: ReadonlyArray<{ y: number; rx: number; rz: number; ox?: number; oz?: number }>,
  radialSegments = 14,
  capBottom = true,
  capTop = true,
): THREE.BufferGeometry {
  const ringCount = slices.length
  const cols = radialSegments + 1
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  const minY = slices[0].y
  const maxY = slices[ringCount - 1].y
  const spanY = Math.max(0.001, maxY - minY)

  for (let i = 0; i < ringCount; i += 1) {
    const s = slices[i]
    const v = (s.y - minY) / spanY
    const ox = s.ox ?? 0
    const oz = s.oz ?? 0
    for (let j = 0; j < cols; j += 1) {
      const u = j / radialSegments
      const theta = u * Math.PI * 2
      positions.push(ox + Math.cos(theta) * s.rx, s.y, oz + Math.sin(theta) * s.rz)
      uvs.push(u, v)
    }
  }

  for (let i = 0; i < ringCount - 1; i += 1) {
    for (let j = 0; j < radialSegments; j += 1) {
      const a = i * cols + j
      const b = a + 1
      const c = (i + 1) * cols + j
      const d = c + 1
      indices.push(a, c, b)
      indices.push(b, c, d)
    }
  }

  if (capBottom) {
    const s = slices[0]
    const centerIdx = positions.length / 3
    positions.push(s.ox ?? 0, s.y, s.oz ?? 0)
    uvs.push(0.5, 0)
    for (let j = 0; j < radialSegments; j += 1) {
      indices.push(centerIdx, j, j + 1)
    }
  }

  if (capTop) {
    const s = slices[ringCount - 1]
    const base = (ringCount - 1) * cols
    const centerIdx = positions.length / 3
    positions.push(s.ox ?? 0, s.y, s.oz ?? 0)
    uvs.push(0.5, 1)
    for (let j = 0; j < radialSegments; j += 1) {
      indices.push(centerIdx, base + j + 1, base + j)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/**
 * Sculpted male head geometry facing -Z with natural jawline, cheekbones, brow ridge,
 * subtle recessed eye sockets, chin projection, and rounded cranium.
 */
function buildSculptedHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 24, 20)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i += 1) {
    let x = pos.getX(i)
    let y = pos.getY(i)
    let z = pos.getZ(i)

    // Base adult male head proportions (~0.195m width? scaled to ~0.188m width, 0.242m tall, 0.214m deep)
    let sx = x * 0.094
    let sy = y * 0.121
    let sz = z * 0.107

    const frontMask = THREE.MathUtils.clamp((-z - 0.15) / 0.85, 0, 1)

    // Flatten temples slightly and give rounded cranium back (+Z)
    const templeMask = Math.exp(-Math.pow((y - 0.18) / 0.34, 2)) * Math.exp(-Math.pow((Math.abs(x) - 0.78) / 0.32, 2))
    sx *= 1 - templeMask * 0.06
    if (z > 0.2 && y > -0.15) {
      sz += z * 0.008 * Math.exp(-Math.pow((y - 0.15) / 0.55, 2))
    }

    // Taper & square the lower face/jawline cleanly with masculine chin
    if (y < 0.02) {
      const lower = THREE.MathUtils.clamp(-y / 1.0, 0, 1)
      sx *= 1 - lower * 0.19 + Math.sin(lower * Math.PI) * 0.04
      // Slight jaw corner flare on back/sides of jaw
      const jawCorner = Math.exp(-Math.pow((y + 0.48) / 0.22, 2)) * Math.exp(-Math.pow((Math.abs(x) - 0.62) / 0.28, 2))
      sx += Math.sign(x) * jawCorner * 0.009
      // Subtly flatten cheeks and push chin slightly forward (-Z)
      const chinMask = Math.exp(-Math.pow(x / 0.34, 2)) * Math.exp(-Math.pow((y + 0.82) / 0.24, 2)) * frontMask
      sz -= chinMask * 0.014
      // Under-chin/throat tuck at rear bottom
      if (z > -0.1 && y < -0.5) {
        sy += Math.max(0, z + 0.1) * lower * 0.016
      }
    }

    // Zygomatic cheekbones
    const cheekMask = Math.exp(-Math.pow((Math.abs(x) - 0.52) / 0.26, 2))
      * Math.exp(-Math.pow((y + 0.08) / 0.22, 2))
      * frontMask
    sx += Math.sign(x) * cheekMask * 0.0055
    sz -= cheekMask * 0.007

    // Brow ridge protrusion
    const browMask = Math.exp(-Math.pow((y - 0.22) / 0.14, 2))
      * Math.exp(-Math.pow(x / 0.68, 2))
      * frontMask
    sz -= browMask * 0.0085

    // Shallow orbital sockets under brow ridge so eyes sit inside the skull cleanly
    const eyeSocketL = Math.exp(-Math.pow((x + 0.34) / 0.19, 2)) * Math.exp(-Math.pow((y - 0.08) / 0.13, 2))
    const eyeSocketR = Math.exp(-Math.pow((x - 0.34) / 0.19, 2)) * Math.exp(-Math.pow((y - 0.08) / 0.13, 2))
    sz += (eyeSocketL + eyeSocketR) * frontMask * 0.010

    // Slight nasal bridge root prominence directly between sockets
    const bridgeMask = Math.exp(-Math.pow(x / 0.13, 2)) * Math.exp(-Math.pow((y - 0.06) / 0.18, 2)) * frontMask
    sz -= bridgeMask * 0.006

    // Slightly flatter upper-front face plane (philtrum/mouth zone)
    const mouthPlane = Math.exp(-Math.pow(x / 0.38, 2)) * Math.exp(-Math.pow((y + 0.42) / 0.20, 2)) * frontMask
    sz += mouthPlane * 0.004

    pos.setXYZ(i, sx, sy, sz)
  }
  geo.computeVertexNormals()
  return geo
}

function makeBeveledRect(w: number, h: number, d: number, r: number, mat: THREE.Material, cast = true): THREE.Mesh {
  const rr = Math.min(r, w * 0.42, h * 0.42)
  const shape = new THREE.Shape()
  const hw = w * 0.5 - rr
  const hh = h * 0.5 - rr
  shape.moveTo(-hw, -h * 0.5)
  shape.lineTo(hw, -h * 0.5)
  shape.quadraticCurveTo(w * 0.5, -h * 0.5, w * 0.5, -hh)
  shape.lineTo(w * 0.5, hh)
  shape.quadraticCurveTo(w * 0.5, h * 0.5, hw, h * 0.5)
  shape.lineTo(-hw, h * 0.5)
  shape.quadraticCurveTo(-w * 0.5, h * 0.5, -w * 0.5, hh)
  shape.lineTo(-w * 0.5, -hh)
  shape.quadraticCurveTo(-w * 0.5, -h * 0.5, -hw, -h * 0.5)

  const bevel = Math.min(d * 0.28, rr * 0.72)
  const depth = Math.max(0.002, d - bevel * 2)
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.75,
    bevelSegments: 1,
    curveSegments: 2,
  })
  geo.center()
  geo.computeVertexNormals()
  const mesh = new THREE.Mesh(geo, mat)
  mesh.castShadow = cast
  mesh.receiveShadow = true
  return mesh
}

function buildBootGroup(
  leatherMat: THREE.Material,
  soleMat: THREE.Material,
  brassMat: THREE.Material,
  laceMat: THREE.Material,
  trouserCuffMat: THREE.Material,
): THREE.Group {
  const boot = new THREE.Group()
  boot.name = 'explorer field boot'
  // Positioned by parent at (0, -0.417, -0.035) inside knee pivot (y = 0.47).
  // Bottom of sole sits at local y = -0.053 => world y = 0.000!

  // Sculpted rugged rubber lug sole snugly matching boot vamp footprint (no snowshoe overhang)
  const soleShape = new THREE.Shape()
  soleShape.moveTo(-0.040, -0.090)
  soleShape.quadraticCurveTo(-0.048, -0.035, -0.045, 0.030)
  soleShape.quadraticCurveTo(-0.042, 0.082, -0.028, 0.102)
  soleShape.quadraticCurveTo(0, 0.112, 0.028, 0.102)
  soleShape.quadraticCurveTo(0.042, 0.082, 0.045, 0.030)
  soleShape.quadraticCurveTo(0.048, -0.035, 0.040, -0.090)
  soleShape.quadraticCurveTo(0, -0.098, -0.040, -0.090)

  const soleGeo = new THREE.ExtrudeGeometry(soleShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.0015,
    bevelSegments: 1,
    curveSegments: 6,
  })
  soleGeo.rotateX(-Math.PI / 2)
  // Align wider rounded toe toward -Z and bottom strictly at local y = -0.053
  soleGeo.computeBoundingBox()
  if (soleGeo.boundingBox) {
    soleGeo.translate(0, -0.053 - soleGeo.boundingBox.min.y, -0.006)
  }
  const sole = new THREE.Mesh(soleGeo, soleMat)
  sole.castShadow = true
  sole.receiveShadow = true
  boot.add(sole)

  // Raised heel block (+Z rear of foot)
  const heel = makeBeveledRect(0.088, 0.018, 0.072, 0.016, soleMat, true)
  heel.position.set(0, -0.038, 0.068)
  boot.add(heel)

  // Main leather vamp & toe box
  const vamp = buildLoftedEllipsoid([
    { y: -0.030, rx: 0.046, rz: 0.106, oz: -0.006 },
    { y: -0.005, rx: 0.048, rz: 0.108, oz: -0.008 },
    { y: 0.020, rx: 0.045, rz: 0.096, oz: -0.001 },
    { y: 0.042, rx: 0.042, rz: 0.076, oz: 0.016 },
  ], 12, true, true)
  const vampMesh = new THREE.Mesh(vamp, leatherMat)
  vampMesh.castShadow = true
  vampMesh.receiveShadow = true
  boot.add(vampMesh)

  // Reinforced toe cap + heel counter
  const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56), leatherMat)
  toeCap.scale.set(0.96, 0.68, 1.15)
  toeCap.position.set(0, -0.020, -0.064)
  toeCap.rotation.x = -0.18
  toeCap.castShadow = true
  boot.add(toeCap)

  // High ankle boot shaft
  const shaft = buildLoftedEllipsoid([
    { y: 0.028, rx: 0.043, rz: 0.056, oz: 0.032 },
    { y: 0.072, rx: 0.045, rz: 0.054, oz: 0.034 },
    { y: 0.125, rx: 0.047, rz: 0.055, oz: 0.035 },
    { y: 0.155, rx: 0.049, rz: 0.056, oz: 0.035 },
  ], 12, false, true)
  const shaftMesh = new THREE.Mesh(shaft, leatherMat)
  shaftMesh.castShadow = true
  shaftMesh.receiveShadow = true
  boot.add(shaftMesh)

  // Padded dark ankle collar cuff & tucked trouser blousing ring
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.050, 0.011, 6, 14), soleMat)
  collar.rotation.x = Math.PI / 2
  collar.scale.set(0.96, 1.1, 1)
  collar.position.set(0, 0.152, 0.034)
  boot.add(collar)

  const trouserBlouse = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.014, 6, 12), trouserCuffMat)
  trouserBlouse.rotation.x = Math.PI / 2
  trouserBlouse.scale.set(0.96, 1.08, 1)
  trouserBlouse.position.set(0, 0.172, 0.035)
  trouserBlouse.castShadow = true
  boot.add(trouserBlouse)

  // Front tongue panel + laced bars & tiny brass eyelets
  const tongue = makeBeveledRect(0.036, 0.118, 0.014, 0.008, soleMat, false)
  tongue.position.set(0, 0.088, -0.013)
  tongue.rotation.x = -0.22
  boot.add(tongue)

  const laceGeo = new THREE.CylinderGeometry(0.0028, 0.0028, 0.040, 5)
  laceGeo.rotateZ(Math.PI / 2)
  const eyeletGeo = new THREE.CylinderGeometry(0.0036, 0.0036, 0.006, 6)
  eyeletGeo.rotateX(Math.PI / 2)

  for (let i = 0; i < 4; i += 1) {
    const t = i / 3
    const ly = 0.042 + t * 0.084
    const lz = -0.035 + t * 0.022
    const lace = new THREE.Mesh(laceGeo, laceMat)
    lace.position.set(0, ly, lz)
    lace.rotation.z = i % 2 === 0 ? 0.18 : -0.18
    boot.add(lace)
    for (const sx of [-0.019, 0.019]) {
      const eye = new THREE.Mesh(eyeletGeo, brassMat)
      eye.position.set(sx, ly, lz + 0.002)
      boot.add(eye)
    }
  }

  return boot
}

function buildHandGroup(side: -1 | 1, skinMat: THREE.Material, name: string): THREE.Group {
  const hand = new THREE.Group()
  hand.name = name

  // Palm sculpted cleanly (slightly broader at knuckles, flatter front-to-back, thumb facing inward -Z/center)
  const palm = buildLoftedEllipsoid([
    { y: 0.032, rx: 0.021, rz: 0.015 },
    { y: 0.010, rx: 0.029, rz: 0.017, oz: -0.002 },
    { y: -0.018, rx: 0.032, rz: 0.015, oz: -0.004 },
    { y: -0.036, rx: 0.030, rz: 0.013, oz: -0.005 },
  ], 10, true, true)
  const palmMesh = new THREE.Mesh(palm, skinMat)
  palmMesh.rotation.y = side * -Math.PI * 0.42
  palmMesh.castShadow = true
  palmMesh.receiveShadow = true
  hand.add(palmMesh)

  // Slight inward curl container so fingers align naturally with reins when mounted
  const fingersPivot = new THREE.Group()
  fingersPivot.rotation.y = side * -Math.PI * 0.42
  hand.add(fingersPivot)

  const fingerSpecs = [
    { x: -0.022, len1: 0.028, len2: 0.022, r: 0.0068, curl: 0.24 }, // Index / outer order mirrored
    { x: -0.007, len1: 0.031, len2: 0.024, r: 0.0071, curl: 0.28 },
    { x: 0.008, len1: 0.029, len2: 0.022, r: 0.0067, curl: 0.34 },
    { x: 0.021, len1: 0.023, len2: 0.018, r: 0.0058, curl: 0.40 },
  ]
  const ordered = side < 0 ? [...fingerSpecs].reverse() : fingerSpecs
  for (const f of ordered) {
    const fGroup = new THREE.Group()
    fGroup.position.set(f.x, -0.034, -0.005)
    fGroup.rotation.x = -f.curl
    const seg1 = new THREE.Mesh(new THREE.CapsuleGeometry(f.r, f.len1 * 0.65, 2, 5), skinMat)
    seg1.position.set(0, -f.len1 * 0.5, 0)
    const seg2Group = new THREE.Group()
    seg2Group.position.set(0, -f.len1 * 0.92, 0)
    seg2Group.rotation.x = -f.curl * 1.15
    const seg2 = new THREE.Mesh(new THREE.CapsuleGeometry(f.r * 0.86, f.len2 * 0.6, 2, 5), skinMat)
    seg2.position.set(0, -f.len2 * 0.45, 0)
    seg2Group.add(seg2)
    fGroup.add(seg1, seg2Group)
    fingersPivot.add(fGroup)
  }

  // Opposed thumb angled gently forward/inward
  const thumbGroup = new THREE.Group()
  const tx = side < 0 ? 0.026 : -0.026
  thumbGroup.position.set(tx, -0.002, -0.010)
  thumbGroup.rotation.set(-0.42, side * 0.35, side * -0.58)
  const thumbProx = new THREE.Mesh(new THREE.CapsuleGeometry(0.0080, 0.020, 3, 6), skinMat)
  thumbProx.position.set(0, -0.014, 0)
  const thumbDist = new THREE.Mesh(new THREE.CapsuleGeometry(0.0068, 0.016, 3, 6), skinMat)
  thumbDist.position.set(0, -0.032, -0.005)
  thumbDist.rotation.x = -0.35
  thumbGroup.add(thumbProx, thumbDist)
  fingersPivot.add(thumbGroup)

  return hand
}

function buildExplorerHead(
  skinMat: THREE.Material,
  hairMat: THREE.Material,
  eyeMat: THREE.Material,
  lipMat: THREE.Material,
): THREE.Group {
  const headGroup = new THREE.Group()
  headGroup.name = 'explorer head pivot'
  headGroup.position.set(0, 0.67, 0)

  // Sculpted masculine head facing -Z
  const skull = new THREE.Mesh(buildSculptedHeadGeometry(), skinMat)
  skull.name = 'explorer sculpted head'
  skull.castShadow = true
  skull.receiveShadow = true
  headGroup.add(skull)

  // Properly shaped outer ears (helix rim + soft inner recess/lobe)
  for (const sx of [-1, 1] as const) {
    const ear = new THREE.Group()
    ear.name = sx < 0 ? 'explorer left ear' : 'explorer right ear'
    ear.position.set(sx * 0.091, 0.004, 0.008)
    ear.rotation.y = sx * -0.24
    ear.rotation.z = sx * -0.08
    const earOuter = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.028, 4, 8), skinMat)
    earOuter.scale.set(0.55, 1, 1.15)
    earOuter.castShadow = false
    const earRim = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.0045, 5, 10, Math.PI * 1.45), skinMat)
    earRim.scale.set(0.75, 1.35, 0.65)
    earRim.position.set(sx * 0.004, 0.005, 0.002)
    earRim.rotation.y = Math.PI / 2
    earRim.rotation.z = sx < 0 ? -0.35 : 0.35
    ear.add(earOuter, earRim)
    headGroup.add(ear)
  }

  // Sculpted realistic nose (bridge + tip + alar wings + subtle nostril shadows)
  const noseGroup = new THREE.Group()
  noseGroup.name = 'explorer nose'
  const bridge = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.010, 0.032, 3, 8),
    skinMat,
  )
  bridge.position.set(0, 0.003, -0.107)
  bridge.rotation.x = 0.28
  bridge.scale.set(0.88, 1, 0.92)
  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 10, 8), skinMat)
  noseTip.position.set(0, -0.013, -0.118)
  noseTip.scale.set(1.06, 0.86, 0.98)
  noseGroup.add(bridge, noseTip)
  for (const sx of [-1, 1] as const) {
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.0072, 8, 6), skinMat)
    wing.position.set(sx * 0.010, -0.015, -0.110)
    wing.scale.set(0.95, 0.72, 0.85)
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.0032, 6, 5), lipMat)
    nostril.position.set(sx * 0.0062, -0.021, -0.111)
    nostril.scale.set(1.1, 0.55, 0.95)
    noseGroup.add(wing, nostril)
  }
  headGroup.add(noseGroup)

  // Eyes: realistic iris/sclera patches set inside the orbital sockets with curved eyelids & lashes
  for (const sx of [-1, 1] as const) {
    const eyeGroup = new THREE.Group()
    eyeGroup.position.set(sx * 0.033, 0.015, -0.095)
    eyeGroup.rotation.y = sx * -0.16

    // Small curved patch mapped cleanly with eye iris texture so UV (0.5, 0.5) faces straight out -Z
    const eyeballGeo = new THREE.PlaneGeometry(0.026, 0.016, 4, 3)
    const ePos = eyeballGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < ePos.count; i += 1) {
      const ex = ePos.getX(i) / 0.013
      const ey = ePos.getY(i) / 0.008
      // Bulge +Z first, then rotateY(Math.PI) so the convex eye faces outward along -Z.
      ePos.setZ(i, (1 - (ex * ex * 0.55 + ey * ey * 0.35)) * 0.0032)
    }
    eyeballGeo.rotateY(Math.PI) // Face -Z!
    eyeballGeo.computeVertexNormals()
    const eyeball = new THREE.Mesh(eyeballGeo, eyeMat)
    eyeball.position.z = -0.002
    eyeGroup.add(eyeball)

    // Upper eyelid & subtle dark lash crease framing the top edge of the eye
    const upperLidCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.015, 0.001, -0.002),
      new THREE.Vector3(-0.006, 0.0085, -0.0065),
      new THREE.Vector3(0.006, 0.0085, -0.0065),
      new THREE.Vector3(0.015, 0.0005, -0.001),
    ])
    const upperLid = new THREE.Mesh(new THREE.TubeGeometry(upperLidCurve, 8, 0.0034, 5, false), skinMat)
    upperLid.position.y = -0.0005
    const lashLine = new THREE.Mesh(new THREE.TubeGeometry(upperLidCurve, 8, 0.0014, 4, false), hairMat)
    lashLine.position.set(0, -0.0020, -0.0018)

    // Lower eyelid rim
    const lowerLidCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.013, -0.0015, -0.0015),
      new THREE.Vector3(0, -0.0068, -0.0055),
      new THREE.Vector3(0.013, -0.0015, -0.0015),
    ])
    const lowerLid = new THREE.Mesh(new THREE.TubeGeometry(lowerLidCurve, 6, 0.0020, 4, false), skinMat)

    eyeGroup.add(upperLid, lashLine, lowerLid)
    headGroup.add(eyeGroup)

    // Natural slightly arched masculine eyebrow sitting cleanly on the brow ridge
    const browCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * 0.014, 0.032, -0.104),
      new THREE.Vector3(sx * 0.033, 0.037, -0.101),
      new THREE.Vector3(sx * 0.052, 0.031, -0.088),
    ])
    const brow = new THREE.Mesh(new THREE.TubeGeometry(browCurve, 7, 0.0034, 5, false), hairMat)
    headGroup.add(brow)
  }

  // Sculpted natural mouth (upper lip curve, subtle crease, fuller lower lip)
  const upperLipCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.023, -0.047, -0.092),
    new THREE.Vector3(-0.009, -0.044, -0.101),
    new THREE.Vector3(0, -0.046, -0.103),
    new THREE.Vector3(0.009, -0.044, -0.101),
    new THREE.Vector3(0.023, -0.047, -0.092),
  ])
  const lowerLipCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.020, -0.050, -0.092),
    new THREE.Vector3(0, -0.055, -0.102),
    new THREE.Vector3(0.020, -0.050, -0.092),
  ])
  const upperLip = new THREE.Mesh(new THREE.TubeGeometry(upperLipCurve, 8, 0.0038, 5, false), lipMat)
  const lowerLip = new THREE.Mesh(new THREE.TubeGeometry(lowerLipCurve, 8, 0.0045, 5, false), lipMat)
  headGroup.add(upperLip, lowerLip)

  // Sculpted short modern dark hair matching characters_reference_sheet (swept quiff, tapered sides, nape)
  const hairGroup = new THREE.Group()
  hairGroup.name = 'explorer hair'

  const hairCap = new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.60)
  const hp = hairCap.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < hp.count; i += 1) {
    const x = hp.getX(i)
    const y = hp.getY(i)
    const z = hp.getZ(i)
    let sx = x * 0.099
    let sy = y * 0.125
    let sz = z * 0.112
    // Lift hairline cleanly over the forehead (-Z) and thicken top/crown slightly
    if (z < -0.25 && y < 0.42) {
      sy += (-z - 0.25) * 0.018
    }
    if (y > 0.55) {
      sy += (y - 0.55) * 0.026
    }
    hp.setXYZ(i, sx, sy, sz)
  }
  hairCap.computeVertexNormals()
  const hairCapMesh = new THREE.Mesh(hairCap, hairMat)
  hairCapMesh.position.set(0, 0.012, 0.010)
  hairCapMesh.rotation.x = 0.22 // Expose forehead naturally, cover back nape
  hairCapMesh.castShadow = true
  hairGroup.add(hairCapMesh)

  // Back nape wrap covering rear skull smoothly down behind ears
  const napeHair = buildLoftedEllipsoid([
    { y: -0.052, rx: 0.068, rz: 0.056, oz: 0.045 },
    { y: -0.005, rx: 0.088, rz: 0.072, oz: 0.036 },
    { y: 0.045, rx: 0.096, rz: 0.080, oz: 0.026 },
  ], 14, true, true)
  const napeMesh = new THREE.Mesh(napeHair, hairMat)
  napeMesh.castShadow = true
  hairGroup.add(napeMesh)

  // Sculpted forehead swept-back quiff / directional hair tufts
  const tuftSpecs = [
    { x: -0.042, y: 0.114, z: -0.042, rx: 0.030, ry: 0.024, rz: 0.048, rotX: -0.28, rotY: 0.18, rotZ: 0.18 },
    { x: -0.012, y: 0.125, z: -0.048, rx: 0.036, ry: 0.029, rz: 0.056, rotX: -0.34, rotY: 0.08, rotZ: 0.06 },
    { x: 0.024, y: 0.122, z: -0.045, rx: 0.034, ry: 0.027, rz: 0.052, rotX: -0.32, rotY: -0.10, rotZ: -0.08 },
    { x: 0.052, y: 0.108, z: -0.032, rx: 0.026, ry: 0.022, rz: 0.044, rotX: -0.24, rotY: -0.22, rotZ: -0.22 },
    { x: 0, y: 0.130, z: 0.006, rx: 0.068, ry: 0.026, rz: 0.062, rotX: -0.08, rotY: 0, rotZ: 0 },
  ]
  const tuftGeo = new THREE.SphereGeometry(1, 10, 8)
  for (const t of tuftSpecs) {
    const tuft = new THREE.Mesh(tuftGeo, hairMat)
    tuft.position.set(t.x, t.y, t.z)
    tuft.scale.set(t.rx, t.ry, t.rz)
    tuft.rotation.set(t.rotX, t.rotY, t.rotZ)
    tuft.castShadow = true
    hairGroup.add(tuft)
  }

  // Tapered side hair & sideburns hugging temples smoothly without ear-muff bulges
  for (const sx of [-1, 1] as const) {
    const sideBurn = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.034, 3, 6), hairMat)
    sideBurn.position.set(sx * 0.083, 0.014, -0.012)
    sideBurn.scale.set(0.38, 1, 1.25)
    sideBurn.rotation.x = 0.06
    const sideCrown = new THREE.Mesh(tuftGeo, hairMat)
    sideCrown.position.set(sx * 0.068, 0.072, -0.002)
    sideCrown.scale.set(0.020, 0.038, 0.058)
    sideCrown.rotation.z = sx * 0.24
    hairGroup.add(sideBurn, sideCrown)
  }

  headGroup.add(hairGroup)
  return headGroup
}

/**
 * Builds the upgraded procedural modern field explorer inside `playerVisual`.
 * Preserves every existing animation pivot, forward axis (-Z), height (~1.75m),
 * ground flush alignment (y = 0), `riderHands`, and `knee.children[2]` boot contract.
 */
export function buildProceduralExplorer(playerVisual: THREE.Group): BuiltExplorerModel {
  const tex = createExplorerTextures()

  // Physically calibrated materials unique to the explorer (safe for finale opacity fade & clean dispose)
  const stdMat = (params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => {
    const clean: THREE.MeshStandardMaterialParameters = { ...params }
    if (!clean.map) delete clean.map
    if (!clean.bumpMap) delete clean.bumpMap
    if (!clean.roughnessMap) delete clean.roughnessMap
    return new THREE.MeshStandardMaterial(clean)
  }

  const shirtMat = stdMat({
    color: '#e5d8c0',
    map: tex.shirtMap,
    bumpMap: tex.shirtBump,
    bumpScale: 0.005,
    roughness: 0.88,
    metalness: 0.0,
  })
  const shirtCuffMat = stdMat({
    color: '#dbcaa9',
    map: tex.shirtMap,
    bumpMap: tex.shirtBump,
    bumpScale: 0.0065,
    roughness: 0.90,
    metalness: 0.0,
  })
  const vestMat = stdMat({
    color: '#c9b092',
    map: tex.vestMap,
    bumpMap: tex.vestBump,
    bumpScale: 0.007,
    roughness: 0.86,
    metalness: 0.02,
  })
  const vestTrimMat = stdMat({
    color: '#634832',
    bumpMap: tex.vestBump,
    bumpScale: 0.005,
    roughness: 0.82,
    metalness: 0.04,
  })
  const trousersMat = stdMat({
    color: '#b8aa95',
    map: tex.trousersMap,
    bumpMap: tex.trousersBump,
    bumpScale: 0.006,
    roughness: 0.90,
    metalness: 0.0,
  })
  const leatherMat = stdMat({
    color: '#a38268',
    map: tex.leatherMap,
    bumpMap: tex.leatherBump,
    bumpScale: 0.006,
    roughness: 0.58,
    metalness: 0.05,
  })
  const soleMat = stdMat({
    color: '#261e18',
    roughness: 0.92,
    metalness: 0.04,
  })
  const laceMat = stdMat({
    color: '#5a432d',
    roughness: 0.94,
    metalness: 0.0,
  })
  const skinMat = stdMat({
    color: '#e6c3a8',
    map: tex.skinMap,
    roughnessMap: tex.skinRoughness,
    bumpMap: tex.skinBump,
    bumpScale: 0.0025,
    roughness: 0.94,
    metalness: 0.02,
  })
  const lipMat = stdMat({
    color: '#9c5d4c',
    roughness: 0.56,
    metalness: 0.02,
  })
  const hairMat = stdMat({
    color: '#d8cec6',
    map: tex.hairMap,
    bumpMap: tex.hairBump,
    bumpScale: 0.0045,
    roughness: 0.56,
    metalness: 0.08,
  })
  const eyeMat = stdMat({
    color: '#ffffff',
    map: tex.eyeMap,
    roughness: 0.14,
    metalness: 0.04,
  })
  const scarfMat = stdMat({
    color: '#b8cbe0',
    map: tex.scarfMap,
    bumpMap: tex.scarfBump,
    bumpScale: 0.007,
    roughness: 0.90,
    metalness: 0.0,
  })
  const packMat = stdMat({
    color: '#c8b498',
    map: tex.packMap,
    bumpMap: tex.packBump,
    bumpScale: 0.006,
    roughness: 0.88,
    metalness: 0.02,
  })
  const brassMat = stdMat({
    color: '#b89448',
    roughness: 0.34,
    metalness: 0.82,
  })

  // --- PELVIS, BELT & BUCKLE ---
  const pelvisGeo = buildLoftedEllipsoid([
    { y: 0.80, rx: 0.145, rz: 0.095, oz: 0.004 },
    { y: 0.86, rx: 0.162, rz: 0.106, oz: 0.006 },
    { y: 0.92, rx: 0.166, rz: 0.104, oz: 0.002 },
    { y: 0.96, rx: 0.156, rz: 0.096, oz: 0 },
  ], 14, true, true)
  const pelvis = new THREE.Mesh(pelvisGeo, trousersMat)
  pelvis.name = 'explorer pelvis'
  pelvis.castShadow = true
  pelvis.receiveShadow = true
  playerVisual.add(pelvis)

  const beltGeo = buildLoftedEllipsoid([
    { y: 0.922, rx: 0.164, rz: 0.106 },
    { y: 0.964, rx: 0.162, rz: 0.104 },
  ], 14, false, false)
  const belt = new THREE.Mesh(beltGeo, leatherMat)
  belt.castShadow = true
  belt.receiveShadow = true
  const beltKeepers = [-0.085, 0.085, -0.152, 0.152]
  for (const bx of beltKeepers) {
    const keeper = makeBeveledRect(0.014, 0.050, 0.012, 0.004, vestTrimMat, false)
    keeper.position.set(bx, 0.943, Math.abs(bx) > 0.12 ? 0 : -0.104)
    playerVisual.add(keeper)
  }
  const buckle = makeBeveledRect(0.052, 0.044, 0.018, 0.008, brassMat, false)
  buckle.position.set(0, 0.943, -0.107)
  const buckleInner = makeBeveledRect(0.032, 0.024, 0.022, 0.005, leatherMat, false)
  buckleInner.position.set(0, 0.943, -0.107)
  playerVisual.add(belt, buckle, buckleInner)

  // --- TORSO PIVOT (y = 0.94) ---
  const torsoPivot = new THREE.Group()
  torsoPivot.name = 'explorer torso pivot'
  torsoPivot.position.set(0, 0.94, 0)

  // Sculpted khaki shirt inner torso (natural tapered waist -> chest -> shoulders)
  const shirtTorsoGeo = buildLoftedEllipsoid([
    { y: -0.02, rx: 0.150, rz: 0.094 },
    { y: 0.10, rx: 0.156, rz: 0.098, oz: -0.003 },
    { y: 0.25, rx: 0.174, rz: 0.108, oz: -0.006 },
    { y: 0.37, rx: 0.188, rz: 0.112, oz: -0.002 },
    { y: 0.44, rx: 0.184, rz: 0.100, oz: 0.004 },
    { y: 0.49, rx: 0.110, rz: 0.072, oz: 0.006 },
  ], 16, true, true)
  const shirtTorso = new THREE.Mesh(shirtTorsoGeo, shirtMat)
  shirtTorso.name = 'explorer shirt torso'
  shirtTorso.castShadow = true
  shirtTorso.receiveShadow = true
  torsoPivot.add(shirtTorso)

  // Shirt center front placket & tiny buttons visible down the open vest
  const placket = makeBeveledRect(0.030, 0.42, 0.012, 0.004, shirtMat, false)
  placket.position.set(0, 0.22, -0.108)
  placket.rotation.x = -0.03
  torsoPivot.add(placket)
  const btnGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.005, 7)
  btnGeo.rotateX(Math.PI / 2)
  for (const by of [0.08, 0.17, 0.26, 0.35]) {
    const btn = new THREE.Mesh(btnGeo, soleMat)
    btn.position.set(0, by, -0.114)
    torsoPivot.add(btn)
  }

  // Open-front tailored brown field vest (back panel + left & right front panels revealing shirt)
  const vestBackGeo = buildLoftedEllipsoid([
    { y: 0.00, rx: 0.162, rz: 0.103, oz: 0.008 },
    { y: 0.15, rx: 0.172, rz: 0.108, oz: 0.008 },
    { y: 0.32, rx: 0.194, rz: 0.116, oz: 0.008 },
    { y: 0.43, rx: 0.194, rz: 0.106, oz: 0.010 },
    { y: 0.47, rx: 0.152, rz: 0.086, oz: 0.010 },
  ], 14, true, true)
  const vestBack = new THREE.Mesh(vestBackGeo, vestMat)
  vestBack.name = 'explorer field vest'
  vestBack.scale.set(1.01, 1, 0.62)
  vestBack.position.set(0, 0, 0.052)
  vestBack.castShadow = true
  vestBack.receiveShadow = true
  torsoPivot.add(vestBack)

  // Vest front left & right layered panels with lapels, pockets, flaps & brass snaps
  for (const side of [-1, 1] as const) {
    const panel = makeBeveledRect(0.146, 0.435, 0.115, 0.022, vestMat, true)
    panel.position.set(side * 0.116, 0.225, -0.056)
    panel.rotation.y = side * -0.14
    torsoPivot.add(panel)

    // Seam trim edge along the inner opening of the vest
    const lapelEdge = makeBeveledRect(0.015, 0.425, 0.016, 0.004, vestTrimMat, false)
    lapelEdge.position.set(side * 0.048, 0.225, -0.110)
    torsoPivot.add(lapelEdge)

    // Upper chest bellows pocket + flap + brass snap
    const chestPocket = makeBeveledRect(0.082, 0.095, 0.026, 0.008, packMat, true)
    chestPocket.position.set(side * 0.108, 0.305, -0.118)
    chestPocket.rotation.y = side * -0.14
    const chestFlap = makeBeveledRect(0.088, 0.032, 0.030, 0.007, vestTrimMat, false)
    chestFlap.position.set(side * 0.108, 0.342, -0.121)
    chestFlap.rotation.y = side * -0.14
    const chestSnap = new THREE.Mesh(btnGeo, brassMat)
    chestSnap.position.set(side * 0.109, 0.336, -0.137)
    torsoPivot.add(chestPocket, chestFlap, chestSnap)

    // Lower cargo vest pocket + flap + brass snap
    const lowPocket = makeBeveledRect(0.094, 0.115, 0.032, 0.009, packMat, true)
    lowPocket.position.set(side * 0.112, 0.122, -0.118)
    lowPocket.rotation.y = side * -0.14
    const lowFlap = makeBeveledRect(0.100, 0.035, 0.036, 0.008, vestTrimMat, false)
    lowFlap.position.set(side * 0.112, 0.168, -0.121)
    lowFlap.rotation.y = side * -0.14
    const lowSnap = new THREE.Mesh(btnGeo, brassMat)
    lowSnap.position.set(side * 0.114, 0.162, -0.140)
    torsoPivot.add(lowPocket, lowFlap, lowSnap)

    // Shoulder yoke strap covering top seam between front & back panels
    const shoulderYoke = makeBeveledRect(0.110, 0.036, 0.195, 0.012, vestMat, true)
    shoulderYoke.position.set(side * 0.134, 0.448, 0.006)
    shoulderYoke.rotation.z = side * -0.14
    torsoPivot.add(shoulderYoke)
  }

  // Waist hem band wrapping vest neatly above belt
  const vestHem = makeBeveledRect(0.352, 0.028, 0.088, 0.010, vestTrimMat, false)
  vestHem.position.set(0, 0.018, 0.072)
  torsoPivot.add(vestHem)

  // --- COMPACT CANVAS BACKPACK (+Z rear, slim depth for narrow corridor clearance) ---
  const packGroup = new THREE.Group()
  packGroup.name = 'explorer backpack'
  const packBody = makeBeveledRect(0.255, 0.36, 0.108, 0.028, packMat, true)
  packBody.position.set(0, 0.255, 0.156)
  const packFlap = makeBeveledRect(0.264, 0.115, 0.120, 0.024, vestTrimMat, true)
  packFlap.position.set(0, 0.388, 0.162)
  const packFrontPocket = makeBeveledRect(0.185, 0.140, 0.034, 0.012, packMat, true)
  packFrontPocket.position.set(0, 0.195, 0.214)
  const haulHandle = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.008, 5, 10, Math.PI), leatherMat)
  haulHandle.position.set(0, 0.452, 0.150)
  packGroup.add(packBody, packFlap, packFrontPocket, haulHandle)

  // Twin leather buckle straps + brass buckles on backpack rear
  for (const sx of [-0.072, 0.072]) {
    const strap = makeBeveledRect(0.022, 0.24, 0.012, 0.004, leatherMat, false)
    strap.position.set(sx, 0.275, 0.220)
    const pBuckle = makeBeveledRect(0.028, 0.026, 0.014, 0.004, brassMat, false)
    pBuckle.position.set(sx, 0.320, 0.226)
    packGroup.add(strap, pBuckle)

    // Padded shoulder straps curving cleanly over vest shoulders and front panels (unscaled)
    const s = Math.sign(sx)
    const shoulderCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.102, 0.415, 0.125),
      new THREE.Vector3(s * 0.122, 0.480, 0.015),
      new THREE.Vector3(s * 0.140, 0.415, -0.106),
      new THREE.Vector3(s * 0.146, 0.220, -0.118),
      new THREE.Vector3(s * 0.158, 0.088, -0.025),
      new THREE.Vector3(s * 0.122, 0.092, 0.122),
    ])
    const sStrap = new THREE.Mesh(new THREE.TubeGeometry(shoulderCurve, 16, 0.015, 6, false), packMat)
    sStrap.castShadow = true
    packGroup.add(sStrap)
  }
  torsoPivot.add(packGroup)

  // --- NECK & WRAPPED SLATE-BLUE SCARF ---
  const neckGeo = buildLoftedEllipsoid([
    { y: 0.46, rx: 0.068, rz: 0.066 },
    { y: 0.53, rx: 0.056, rz: 0.056, oz: -0.004 },
    { y: 0.60, rx: 0.054, rz: 0.054, oz: -0.006 },
  ], 12, false, true)
  const neck = new THREE.Mesh(neckGeo, skinMat)
  neck.castShadow = true
  torsoPivot.add(neck)

  // Open shirt collar visible beneath scarf
  const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.016, 6, 14), shirtMat)
  collarRing.rotation.x = Math.PI / 2 - 0.16
  collarRing.position.set(0, 0.462, 0.002)
  torsoPivot.add(collarRing)

  // Layered draped slate-blue fabric scarf matching reference sheet
  const scarfGroup = new THREE.Group()
  scarfGroup.name = 'explorer scarf'
  const wrap1 = new THREE.Mesh(new THREE.TorusGeometry(0.096, 0.032, 8, 18), scarfMat)
  wrap1.rotation.x = Math.PI / 2 + 0.12
  wrap1.position.set(0, 0.478, -0.005)
  wrap1.scale.set(1.08, 1.02, 0.88)
  wrap1.castShadow = true

  const wrap2 = new THREE.Mesh(new THREE.TorusGeometry(0.086, 0.026, 8, 18), scarfMat)
  wrap2.rotation.x = Math.PI / 2 - 0.18
  wrap2.rotation.z = 0.08
  wrap2.position.set(0.004, 0.506, -0.004)
  wrap2.scale.set(1.04, 0.96, 0.86)
  wrap2.castShadow = true

  const drapeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.056, 0.466, -0.100),
    new THREE.Vector3(-0.018, 0.416, -0.128),
    new THREE.Vector3(0.028, 0.376, -0.128),
    new THREE.Vector3(0.072, 0.440, -0.104),
  ])
  const drape = new THREE.Mesh(new THREE.TubeGeometry(drapeCurve, 12, 0.024, 7, false), scarfMat)
  drape.castShadow = true
  scarfGroup.add(wrap1, wrap2, drape)
  torsoPivot.add(scarfGroup)

  // --- SCULPTED HEAD, FACE & HAIR ---
  const headGroup = buildExplorerHead(skinMat, hairMat, eyeMat, lipMat)
  torsoPivot.add(headGroup)

  // --- ARTICULATED LEGS (thigh -> knee -> calf -> boot as knee.children[2]) ---
  const makeLegPivot = (side: -1 | 1) => {
    const hip = new THREE.Group()
    hip.name = side < 0 ? 'explorer left leg' : 'explorer right leg'
    hip.position.set(side * 0.088, 0.86, 0)

    const thighGeo = buildLoftedEllipsoid([
      { y: -0.39, rx: 0.064, rz: 0.068 },
      { y: -0.27, rx: 0.072, rz: 0.078, oz: -0.004 },
      { y: -0.14, rx: 0.082, rz: 0.088, oz: -0.004 },
      { y: -0.02, rx: 0.088, rz: 0.092 },
    ], 12, true, true)
    const thigh = new THREE.Mesh(thighGeo, trousersMat)
    thigh.castShadow = true
    thigh.receiveShadow = true

    // Bellows cargo thigh pocket with flap & brass snap
    const cargoPocket = makeBeveledRect(0.028, 0.132, 0.098, 0.010, trousersMat, true)
    cargoPocket.position.set(side * 0.078, -0.215, 0.006)
    const cargoFlap = makeBeveledRect(0.032, 0.034, 0.104, 0.008, vestTrimMat, false)
    cargoFlap.position.set(side * 0.080, -0.165, 0.006)
    const cargoSnap = new THREE.Mesh(btnGeo, brassMat)
    cargoSnap.rotation.z = Math.PI / 2
    cargoSnap.position.set(side * 0.097, -0.172, 0.006)

    const knee = new THREE.Group()
    knee.name = side < 0 ? 'explorer left knee' : 'explorer right knee'
    knee.position.set(0, -0.39, 0)

    // Preserve exact knee child index contract: children[0] = kneeCap, children[1] = calf, children[2] = boot!
    const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.066, 12, 10), trousersMat)
    kneeCap.scale.set(0.95, 1.0, 1.05)
    kneeCap.castShadow = true
    kneeCap.receiveShadow = true

    const calfGeo = buildLoftedEllipsoid([
      { y: -0.31, rx: 0.056, rz: 0.058, oz: 0.004 },
      { y: -0.20, rx: 0.062, rz: 0.066, oz: 0.008 },
      { y: -0.10, rx: 0.067, rz: 0.072, oz: 0.006 },
      { y: 0.0, rx: 0.063, rz: 0.066 },
    ], 12, true, true)
    const calf = new THREE.Mesh(calfGeo, trousersMat)
    calf.castShadow = true
    calf.receiveShadow = true

    const boot = buildBootGroup(leatherMat, soleMat, brassMat, laceMat, trousersMat)
    boot.position.set(0, -0.417, -0.035)

    knee.add(kneeCap, calf, boot)
    hip.add(thigh, cargoPocket, cargoFlap, cargoSnap, knee)
    playerVisual.add(hip)
    return { hip, knee }
  }

  // --- ARTICULATED ARMS (rolled khaki shirt sleeves -> elbow -> forearm -> hand with fingers) ---
  const makeArmPivot = (side: -1 | 1) => {
    const shoulder = new THREE.Group()
    shoulder.name = side < 0 ? 'explorer left arm' : 'explorer right arm'
    shoulder.position.set(side * 0.205, 0.43, 0)

    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 10), shirtMat)
    shoulderCap.position.set(0, -0.010, 0)
    shoulderCap.scale.set(0.98, 1.06, 1.02)
    shoulderCap.castShadow = true

    const upperSleeveGeo = buildLoftedEllipsoid([
      { y: -0.205, rx: 0.049, rz: 0.050 },
      { y: -0.130, rx: 0.054, rz: 0.056 },
      { y: -0.055, rx: 0.056, rz: 0.058 },
      { y: 0.005, rx: 0.054, rz: 0.055 },
    ], 12, true, true)
    const sleeve = new THREE.Mesh(upperSleeveGeo, shirtMat)
    sleeve.rotation.z = side * -0.05
    sleeve.castShadow = true
    sleeve.receiveShadow = true

    // Rolled khaki shirt cuff matching the reference sheet!
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.013, 6, 14), shirtMat)
    cuff.rotation.x = Math.PI / 2
    cuff.rotation.y = side * -0.05
    cuff.position.set(side * 0.009, -0.198, 0)
    cuff.castShadow = true

    const elbow = new THREE.Group()
    elbow.name = side < 0 ? 'explorer left elbow' : 'explorer right elbow'
    elbow.position.set(side * 0.012, -0.24, 0)

    const elbowCap = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), skinMat)
    elbowCap.castShadow = true

    // Tapered muscular forearm (broader near elbow, slender near wrist)
    const forearmGeo = buildLoftedEllipsoid([
      { y: -0.205, rx: 0.029, rz: 0.027, oz: -0.010 },
      { y: -0.130, rx: 0.036, rz: 0.034, oz: -0.006 },
      { y: -0.050, rx: 0.043, rz: 0.041, oz: -0.002 },
      { y: 0.005, rx: 0.041, rz: 0.039 },
    ], 10, true, true)
    const forearm = new THREE.Mesh(forearmGeo, skinMat)
    forearm.rotation.z = side * -0.04
    forearm.castShadow = true
    forearm.receiveShadow = true

    // Subtle dark leather field watch strap on left wrist (period-respectful explorer prop)
    if (side < 0) {
      const watchStrap = new THREE.Mesh(new THREE.TorusGeometry(0.031, 0.0055, 5, 12), leatherMat)
      watchStrap.rotation.x = Math.PI / 2
      watchStrap.position.set(side * 0.006, -0.184, -0.009)
      const watchCase = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.007, 10), brassMat)
      watchCase.rotation.z = Math.PI / 2
      watchCase.position.set(side * 0.037, -0.184, -0.009)
      elbow.add(watchStrap, watchCase)
    }

    const hand = buildHandGroup(side, skinMat, side < 0 ? 'explorer left hand' : 'explorer right hand')
    hand.position.set(side * 0.006, -0.24, -0.015)

    elbow.add(elbowCap, forearm, hand)
    shoulder.add(shoulderCap, sleeve, cuff, elbow)
    torsoPivot.add(shoulder)
    return { shoulder, elbow, hand }
  }

  const leftLegRig = makeLegPivot(-1)
  const rightLegRig = makeLegPivot(1)
  const leftArmRig = makeArmPivot(-1)
  const rightArmRig = makeArmPivot(1)

  playerVisual.add(torsoPivot)

  const fallbackLimbs: ExplorerRigLimbs = {
    torsoPivot,
    headPivot: headGroup,
    leftLeg: leftLegRig.hip,
    rightLeg: rightLegRig.hip,
    leftKnee: leftLegRig.knee,
    rightKnee: rightLegRig.knee,
    leftArm: leftArmRig.shoulder,
    rightArm: rightArmRig.shoulder,
    leftElbow: leftArmRig.elbow,
    rightElbow: rightArmRig.elbow,
    leftHand: leftArmRig.hand,
    rightHand: rightArmRig.hand,
  }

  const riderHands = {
    leftHand: leftArmRig.hand,
    rightHand: rightArmRig.hand,
  }

  const materials: ExplorerMaterials = {
    skinMat,
    shirtMat,
    shirtCuffMat,
    leatherMat,
    brassMat,
  }

  playerVisual.userData.riderHands = riderHands
  playerVisual.userData.fallbackLimbs = fallbackLimbs

  return { fallbackLimbs, riderHands, materials }
}

/**
 * Builds camera-space unarmed first-person arms and hands matching the upgraded explorer.
 * Authored looking down -Z (camera forward). Sized and placed between z = -0.14..-0.40
 * so the view model stays safely past camera.near (0.1) and inside collision radius.
 */
export function buildFirstPersonArms(initialMaterials?: ExplorerMaterials): FirstPersonArmsRig {
  const skinMat = initialMaterials?.skinMat ?? new THREE.MeshStandardMaterial({ color: '#c88d65', roughness: 0.68, metalness: 0.02 })
  const shirtMat = initialMaterials?.shirtMat ?? new THREE.MeshStandardMaterial({ color: '#d7c3a3', roughness: 0.88, metalness: 0.0 })
  const shirtCuffMat = initialMaterials?.shirtCuffMat ?? new THREE.MeshStandardMaterial({ color: '#cbb490', roughness: 0.90, metalness: 0.0 })
  const leatherMat = initialMaterials?.leatherMat ?? new THREE.MeshStandardMaterial({ color: '#453121', roughness: 0.58, metalness: 0.05 })
  const brassMat = initialMaterials?.brassMat ?? new THREE.MeshStandardMaterial({ color: '#b89448', roughness: 0.34, metalness: 0.82 })

  const tagged: Array<{ mesh: THREE.Mesh; slot: keyof ExplorerMaterials }> = []
  const register = (mesh: THREE.Mesh, slot: keyof ExplorerMaterials): THREE.Mesh => {
    mesh.castShadow = false
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    tagged.push({ mesh, slot })
    return mesh
  }

  const root = new THREE.Group()
  root.name = 'explorer first-person view'

  const makeFpArm = (side: -1 | 1): { arm: THREE.Group; hand: THREE.Group } => {
    const arm = new THREE.Group()
    arm.name = side < 0 ? 'fp left arm' : 'fp right arm'

    // Base local arm orientation: extends along -Z from bottom-edge rolled sleeve (+Z)
    // to wrist (0, 0, -0.16), angled slightly upward & inward toward center view.
    const sleeveGeo = buildLoftedEllipsoid([
      { y: -0.130, rx: 0.044, rz: 0.043 },
      { y: -0.065, rx: 0.041, rz: 0.040 },
      { y: 0.005, rx: 0.039, rz: 0.038 },
    ], 12, true, true)
    sleeveGeo.rotateX(-Math.PI / 2)
    const sleeve = register(new THREE.Mesh(sleeveGeo, shirtMat), 'shirtMat')
    sleeve.name = side < 0 ? 'fp left sleeve' : 'fp right sleeve'
    sleeve.position.set(0, -0.002, 0.055)
    arm.add(sleeve)

    // Layered rolled khaki shirt cuff framing the bare forearm (matches third-person explorer)
    const cuffOuter = register(new THREE.Mesh(new THREE.TorusGeometry(0.039, 0.011, 7, 14), shirtCuffMat), 'shirtCuffMat')
    cuffOuter.name = side < 0 ? 'fp left rolled cuff' : 'fp right rolled cuff'
    cuffOuter.position.set(0, 0, 0.050)
    cuffOuter.scale.set(1.02, 0.96, 1.35)
    arm.add(cuffOuter)

    const cuffFold = register(new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.0085, 6, 14), shirtMat), 'shirtMat')
    cuffFold.position.set(0, 0.001, 0.034)
    cuffFold.scale.set(1.0, 0.94, 1.15)
    arm.add(cuffFold)

    // Subtle fabric fold / cuff seam ring inside sleeve edge
    const seamBand = register(new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.037, 0.009, 12, 1, true), shirtCuffMat), 'shirtCuffMat')
    seamBand.rotation.x = Math.PI / 2
    seamBand.position.set(0, 0, 0.024)
    arm.add(seamBand)

    // Tapered muscular bare forearm emerging from rolled cuff toward wrist
    const forearmGeo = buildLoftedEllipsoid([
      { y: -0.030, rx: 0.034, rz: 0.031 },
      { y: 0.040, rx: 0.032, rz: 0.028 },
      { y: 0.115, rx: 0.026, rz: 0.021 },
      { y: 0.165, rx: 0.023, rz: 0.017 },
    ], 12, true, true)
    forearmGeo.rotateX(-Math.PI / 2)
    const forearm = register(new THREE.Mesh(forearmGeo, skinMat), 'skinMat')
    forearm.name = side < 0 ? 'fp left forearm' : 'fp right forearm'
    forearm.position.set(0, 0, 0.020)
    arm.add(forearm)

    // Matching leather field watch strap + brass bezel on left wrist
    if (side < 0) {
      const watchStrap = register(new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0046, 6, 14), leatherMat), 'leatherMat')
      watchStrap.name = 'fp wrist watch strap'
      watchStrap.position.set(0, 0.001, -0.120)
      watchStrap.scale.set(1.02, 0.78, 1.35)
      const watchBezel = register(new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.006, 12), brassMat), 'brassMat')
      watchBezel.position.set(0, 0.021, -0.120)
      const watchFace = register(new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.007, 10), leatherMat), 'leatherMat')
      watchFace.position.set(0, 0.0215, -0.120)
      arm.add(watchStrap, watchBezel, watchFace)
    }

    // Articulated hand & fingers positioned at wrist (z = -0.148)
    const hand = new THREE.Group()
    hand.name = side < 0 ? 'fp left hand' : 'fp right hand'
    hand.position.set(0, 0, -0.148)
    // Gentle inward/palm-down natural unarmed posture
    hand.rotation.set(-0.08, side * 0.22, side * -0.46)

    // Sculpted palm (wider across knuckles, subtle arch, narrower at wrist)
    const palmGeo = buildLoftedEllipsoid([
      { y: -0.006, rx: 0.023, rz: 0.013 },
      { y: 0.018, rx: 0.029, rz: 0.014, oz: -0.001 },
      { y: 0.044, rx: 0.032, rz: 0.013, oz: -0.002 },
      { y: 0.064, rx: 0.031, rz: 0.011, oz: -0.002 },
    ], 12, true, true)
    palmGeo.rotateX(-Math.PI / 2)
    const palm = register(new THREE.Mesh(palmGeo, skinMat), 'skinMat')
    palm.name = side < 0 ? 'fp left palm' : 'fp right palm'
    hand.add(palm)

    // Thenar (thumb base) muscular pad on inner palm edge
    const thenar = register(new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 6), skinMat), 'skinMat')
    thenar.scale.set(0.9, 0.85, 1.35)
    thenar.position.set(side < 0 ? 0.019 : -0.019, -0.004, -0.018)
    hand.add(thenar)

    // Subtle knuckle ridge line across dorsal base of fingers
    const knuckleGeo = new THREE.SphereGeometry(0.0068, 7, 5)
    const fingerSpecs = [
      { x: -0.021, len1: 0.025, len2: 0.019, len3: 0.014, r: 0.0062, curl1: 0.22, curl2: 0.34, splay: 0.06 },
      { x: -0.007, len1: 0.028, len2: 0.021, len3: 0.015, r: 0.0065, curl1: 0.26, curl2: 0.38, splay: 0.01 },
      { x: 0.007, len1: 0.026, len2: 0.020, len3: 0.014, r: 0.0061, curl1: 0.32, curl2: 0.44, splay: -0.03 },
      { x: 0.020, len1: 0.020, len2: 0.015, len3: 0.012, r: 0.0052, curl1: 0.38, curl2: 0.50, splay: -0.08 },
    ]
    const ordered = side < 0 ? [...fingerSpecs].reverse() : fingerSpecs
    ordered.forEach((f, idx) => {
      const knuckle = register(new THREE.Mesh(knuckleGeo, skinMat), 'skinMat')
      knuckle.position.set(f.x, 0.005, -0.060)
      hand.add(knuckle)

      const fBase = new THREE.Group()
      fBase.name = `${side < 0 ? 'fp left' : 'fp right'} finger ${idx + 1}`
      fBase.position.set(f.x, 0.001, -0.061)
      fBase.rotation.set(-f.curl1, f.splay * (side < 0 ? -1 : 1), 0)

      const s1Geo = new THREE.CapsuleGeometry(f.r, f.len1 * 0.55, 2, 6)
      s1Geo.rotateX(Math.PI / 2)
      const s1 = register(new THREE.Mesh(s1Geo, skinMat), 'skinMat')
      s1.position.set(0, 0, -f.len1 * 0.48)
      fBase.add(s1)

      const midPivot = new THREE.Group()
      midPivot.position.set(0, 0, -f.len1 * 0.92)
      midPivot.rotation.x = -f.curl2
      const s2Geo = new THREE.CapsuleGeometry(f.r * 0.88, f.len2 * 0.55, 2, 6)
      s2Geo.rotateX(Math.PI / 2)
      const s2 = register(new THREE.Mesh(s2Geo, skinMat), 'skinMat')
      s2.position.set(0, 0, -f.len2 * 0.48)
      midPivot.add(s2)

      const distPivot = new THREE.Group()
      distPivot.position.set(0, 0, -f.len2 * 0.90)
      distPivot.rotation.x = -f.curl2 * 0.72
      const s3Geo = new THREE.CapsuleGeometry(f.r * 0.76, f.len3 * 0.55, 2, 6)
      s3Geo.rotateX(Math.PI / 2)
      const s3 = register(new THREE.Mesh(s3Geo, skinMat), 'skinMat')
      s3.position.set(0, 0, -f.len3 * 0.46)
      distPivot.add(s3)

      midPivot.add(distPivot)
      fBase.add(midPivot)
      hand.add(fBase)
    })

    // Natural opposed thumb resting gently on the inner upper edge
    const thumbPivot = new THREE.Group()
    thumbPivot.name = side < 0 ? 'fp left thumb' : 'fp right thumb'
    const innerSign = side < 0 ? 1 : -1
    thumbPivot.position.set(innerSign * 0.025, 0.002, -0.022)
    thumbPivot.rotation.set(-0.18, innerSign * -0.58, innerSign * 0.32)

    const t1Geo = new THREE.CapsuleGeometry(0.0074, 0.018, 2, 6)
    t1Geo.rotateX(Math.PI / 2)
    const t1 = register(new THREE.Mesh(t1Geo, skinMat), 'skinMat')
    t1.position.set(0, 0, -0.013)
    const t2Pivot = new THREE.Group()
    t2Pivot.position.set(0, 0, -0.026)
    t2Pivot.rotation.set(-0.18, innerSign * 0.16, 0)
    const t2Geo = new THREE.CapsuleGeometry(0.0064, 0.014, 2, 6)
    t2Geo.rotateX(Math.PI / 2)
    const t2 = register(new THREE.Mesh(t2Geo, skinMat), 'skinMat')
    t2.position.set(0, 0, -0.010)
    t2Pivot.add(t2)
    thumbPivot.add(t1, t2Pivot)
    hand.add(thumbPivot)

    arm.add(hand)
    // Sensible standalone default framing entering cleanly from bottom-left / bottom-right corners
    arm.position.set(side * 0.275, -0.185, -0.435)
    arm.rotation.set(0.12, side * 0.22, side * -0.08)
    return { arm, hand }
  }

  const left = makeFpArm(-1)
  const right = makeFpArm(1)
  root.add(left.arm, right.arm)

  const applyMaterials = (materials: ExplorerMaterials): void => {
    for (const entry of tagged) {
      entry.mesh.material = materials[entry.slot]
    }
  }

  return {
    root,
    leftArm: left.arm,
    rightArm: right.arm,
    leftHand: left.hand,
    rightHand: right.hand,
    applyMaterials,
  }
}
