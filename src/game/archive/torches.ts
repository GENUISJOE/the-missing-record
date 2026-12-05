import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeStaticGroup } from './geometry'
import type { ArchiveMaterials } from './materials'

export type TorchFlameEntry = {
  mesh: THREE.Mesh
  baseScaleX: number
  baseScaleY: number
  baseScaleZ: number
  baseRotX: number
  baseRotY: number
  baseRotZ: number
  phase: number
  speed: number
}

export function buildTorches(
  scene: THREE.Scene,
  mats: ArchiveMaterials,
  addCollider: (x: number, z: number, hx: number, hz: number) => void,
  torchFlames: TorchFlameEntry[],
  torchFireMaterials: THREE.ShaderMaterial[],
  torches: THREE.PointLight[],
): void {
  const lowerBaseGeo = new RoundedBoxGeometry(0.96, 0.16, 0.96, 1, 0.03)
  const upperBaseGeo = new RoundedBoxGeometry(0.72, 0.14, 0.72, 1, 0.03)
  const cornerTabGeo = new THREE.BoxGeometry(0.15, 0.11, 0.15)
  const basePlateGeo = new RoundedBoxGeometry(0.54, 0.045, 0.54, 1, 0.015)
  const baseTrimGeo = new RoundedBoxGeometry(0.44, 0.028, 0.44, 1, 0.01)

  const shaftProfile = [
    new THREE.Vector2(0.0, 0.31),
    new THREE.Vector2(0.195, 0.31),
    new THREE.Vector2(0.188, 0.35),
    new THREE.Vector2(0.156, 0.39),
    new THREE.Vector2(0.126, 0.43),
    new THREE.Vector2(0.106, 0.52),
    new THREE.Vector2(0.094, 0.92),
    new THREE.Vector2(0.088, 1.36),
    new THREE.Vector2(0.096, 1.74),
    new THREE.Vector2(0.118, 1.86),
    new THREE.Vector2(0.15, 1.95),
    new THREE.Vector2(0.172, 2.0),
    new THREE.Vector2(0.135, 2.02),
    new THREE.Vector2(0.0, 2.02),
  ]
  const shaftGeo = new THREE.LatheGeometry(shaftProfile, 16)
  const ribGeo = new THREE.BoxGeometry(0.024, 1.28, 0.024)
  const footBandGeo = new THREE.TorusGeometry(0.128, 0.012, 5, 16)
  const midBandGeo = new THREE.TorusGeometry(0.095, 0.011, 5, 16)
  const engravedRingGeo = new THREE.TorusGeometry(0.092, 0.006, 4, 16)
  const neckBandGeo = new THREE.TorusGeometry(0.12, 0.012, 5, 16)
  const lotusPetalGeo = new THREE.CylinderGeometry(0.026, 0.012, 0.11, 5)

  const brazierProfile = [
    new THREE.Vector2(0.0, 2.0),
    new THREE.Vector2(0.135, 2.0),
    new THREE.Vector2(0.23, 2.05),
    new THREE.Vector2(0.325, 2.15),
    new THREE.Vector2(0.365, 2.26),
    new THREE.Vector2(0.376, 2.32),
    new THREE.Vector2(0.405, 2.35),
    new THREE.Vector2(0.408, 2.38),
    new THREE.Vector2(0.36, 2.38),
    new THREE.Vector2(0.34, 2.34),
    new THREE.Vector2(0.315, 2.27),
    new THREE.Vector2(0.23, 2.18),
    new THREE.Vector2(0.12, 2.14),
    new THREE.Vector2(0.0, 2.14),
  ]
  const brazierGeo = new THREE.LatheGeometry(brazierProfile, 22)
  const rimRingGeo = new THREE.TorusGeometry(0.395, 0.013, 5, 20)
  const bowlLugGeo = new THREE.BoxGeometry(0.044, 0.068, 0.036)
  const emberMoundGeo = new THREE.CylinderGeometry(0.23, 0.14, 0.055, 10)
  const emberChunkGeo = new THREE.DodecahedronGeometry(0.052, 0)

  const emberBedMat = new THREE.MeshStandardMaterial({
    color: '#1b0c06',
    emissive: '#b82805',
    emissiveIntensity: 0.68,
    roughness: 0.94,
    metalness: 0.04,
  })
  const emberCoalMat = new THREE.MeshStandardMaterial({
    color: '#240f07',
    emissive: '#ff4d0d',
    emissiveIntensity: 1.05,
    roughness: 0.88,
    metalness: 0.04,
  })

  const coreFlameVeilGeo = makeCurvedFlameVeilGeometry(0.4, 0.94, 2.2, 0.1, 0.035, 0.025)
  const midFlameVeilGeo = makeCurvedFlameVeilGeometry(0.46, 0.8, 1.95, 0.085, 0.06, -0.035)
  const outerFlameVeilGeo = makeCurvedFlameVeilGeometry(0.4, 0.68, 1.75, 0.075, -0.05, 0.04)
  const glowHaloGeo = new THREE.IcosahedronGeometry(0.6, 3)
  const emberPointsGeo = makeRisingEmbersGeometry(6)

  const positions: Array<[number, number]> = [
    [-20.6, -8.6],
    [20.6, -8.6],
    [-20.6, 8.1],
    [20.6, 8.1],
  ]

  positions.forEach(([x, z], torchIdx) => {
    const group = new THREE.Group()
    group.name = 'Ancient Egyptian standing torch'
    group.position.set(x, 0, z)

    const staticTorch = new THREE.Group()
    staticTorch.name = 'Torch architectural structure'

    const lowerBase = new THREE.Mesh(lowerBaseGeo, mats.sandstone)
    lowerBase.position.y = 0.03
    lowerBase.castShadow = true
    lowerBase.receiveShadow = true
    staticTorch.add(lowerBase)

    const upperBase = new THREE.Mesh(upperBaseGeo, mats.sandstoneLight)
    upperBase.position.y = 0.18
    upperBase.castShadow = true
    upperBase.receiveShadow = true
    staticTorch.add(upperBase)

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const tab = new THREE.Mesh(cornerTabGeo, mats.sandstone)
        tab.position.set(sx * 0.28, 0.255, sz * 0.28)
        tab.castShadow = true
        tab.receiveShadow = true
        staticTorch.add(tab)
      }
    }

    const basePlate = new THREE.Mesh(basePlateGeo, mats.vesselBronze)
    basePlate.position.y = 0.272
    basePlate.castShadow = true
    basePlate.receiveShadow = true
    staticTorch.add(basePlate)

    const baseTrim = new THREE.Mesh(baseTrimGeo, mats.vesselBronzeTrim)
    baseTrim.position.y = 0.305
    baseTrim.castShadow = true
    staticTorch.add(baseTrim)

    const shaft = new THREE.Mesh(shaftGeo, mats.vesselBronze)
    shaft.castShadow = true
    shaft.receiveShadow = true
    staticTorch.add(shaft)

    for (let i = 0; i < 4; i += 1) {
      const angle = (i / 4) * Math.PI * 2 + Math.PI / 4
      const rib = new THREE.Mesh(ribGeo, mats.vesselBronzeTrim)
      rib.position.set(Math.cos(angle) * 0.092, 1.13, Math.sin(angle) * 0.092)
      rib.rotation.y = -angle
      rib.castShadow = true
      staticTorch.add(rib)
    }

    for (const [bandGeo, bandMat, bandY] of [
      [footBandGeo, mats.vesselBronzeTrim, 0.43],
      [engravedRingGeo, mats.vesselGoldBand, 1.11],
      [midBandGeo, mats.vesselBronzeTrim, 1.15],
      [engravedRingGeo, mats.vesselGoldBand, 1.19],
      [neckBandGeo, mats.vesselBronzeTrim, 1.85],
    ] as Array<[THREE.BufferGeometry, THREE.Material, number]>) {
      const band = new THREE.Mesh(bandGeo, bandMat)
      band.rotation.x = Math.PI / 2
      band.position.y = bandY
      staticTorch.add(band)
    }

    for (let i = 0; i < 8; i += 1) {
      const angle = (i / 8) * Math.PI * 2
      const petal = new THREE.Mesh(lotusPetalGeo, mats.vesselBronzeTrim)
      petal.position.set(Math.sin(angle) * 0.145, 1.95, Math.cos(angle) * 0.145)
      petal.rotation.y = angle
      petal.rotation.x = 0.36
      staticTorch.add(petal)
    }

    const brazier = new THREE.Mesh(brazierGeo, mats.vesselBronze)
    brazier.castShadow = true
    brazier.receiveShadow = true
    staticTorch.add(brazier)

    const rimRing = new THREE.Mesh(rimRingGeo, mats.vesselBronzeTrim)
    rimRing.rotation.x = Math.PI / 2
    rimRing.position.y = 2.36
    staticTorch.add(rimRing)

    for (let i = 0; i < 4; i += 1) {
      const angle = (i / 4) * Math.PI * 2
      const lug = new THREE.Mesh(bowlLugGeo, mats.vesselBronzeTrim)
      lug.position.set(Math.sin(angle) * 0.368, 2.26, Math.cos(angle) * 0.368)
      lug.rotation.y = angle
      staticTorch.add(lug)
    }

    const emberMound = new THREE.Mesh(emberMoundGeo, emberBedMat)
    emberMound.position.y = 2.17
    staticTorch.add(emberMound)

    for (let c = 0; c < 5; c += 1) {
      const ca = (c / 5) * Math.PI * 2 + torchIdx * 0.5
      const cr = c === 0 ? 0.02 : 0.115
      const chunk = new THREE.Mesh(emberChunkGeo, emberCoalMat)
      chunk.scale.set(1.1, 0.55, 0.9)
      chunk.position.set(Math.cos(ca) * cr, 2.205, Math.sin(ca) * cr)
      chunk.rotation.set(c * 0.4, ca, c * 0.3)
      staticTorch.add(chunk)
    }

    group.add(mergeStaticGroup(staticTorch, undefined, false))

    const haloMat = makeTorchGlowMaterial(torchIdx * 2.1 + 0.7)
    torchFireMaterials.push(haloMat)
    const halo = new THREE.Mesh(glowHaloGeo, haloMat)
    halo.position.y = 2.5
    halo.renderOrder = 1
    halo.userData.isTorchGlow = true
    group.add(halo)

    const flameSpecs: Array<{
      geo: THREE.BufferGeometry
      pos: [number, number, number]
      scale: [number, number, number]
      rot: [number, number, number]
      seed: number
      speed: number
      sway: number
      stretch: number
      opacity: number
      coreHeat: number
      order: number
    }> = [
      { geo: coreFlameVeilGeo, pos: [0.0, 2.18, 0.0], scale: [1.0, 1.0, 1.0], rot: [0.02, 0.35 + torchIdx * 0.85, -0.02], seed: 1.3 + torchIdx * 3.7, speed: 3.6, sway: 0.065, stretch: 0.14, opacity: 0.96, coreHeat: 1.0, order: 3 },
      { geo: coreFlameVeilGeo, pos: [0.02, 2.18, -0.02], scale: [0.9, 0.88, 0.9], rot: [-0.04, 1.92 + torchIdx * 0.7, 0.05], seed: 4.9 + torchIdx * 3.1, speed: 4.1, sway: 0.075, stretch: 0.16, opacity: 0.92, coreHeat: 0.94, order: 3 },
      { geo: midFlameVeilGeo, pos: [-0.05, 2.17, 0.03], scale: [1.06, 0.96, 1.02], rot: [0.06, 0.15 + torchIdx * 0.63, 0.08], seed: 7.4 + torchIdx * 2.9, speed: 3.3, sway: 0.09, stretch: 0.18, opacity: 0.86, coreHeat: 0.56, order: 2 },
      { geo: midFlameVeilGeo, pos: [0.06, 2.17, 0.02], scale: [0.96, 0.88, 0.96], rot: [0.04, 2.48 + torchIdx * 0.75, -0.09], seed: 10.8 + torchIdx * 2.3, speed: 3.9, sway: 0.095, stretch: 0.17, opacity: 0.84, coreHeat: 0.52, order: 2 },
      { geo: outerFlameVeilGeo, pos: [-0.07, 2.17, -0.05], scale: [1.08, 1.04, 1.02], rot: [-0.09, 3.74 + torchIdx * 0.52, 0.1], seed: 14.1 + torchIdx * 4.1, speed: 4.4, sway: 0.11, stretch: 0.2, opacity: 0.82, coreHeat: 0.3, order: 2 },
      { geo: outerFlameVeilGeo, pos: [0.05, 2.17, -0.06], scale: [0.96, 0.92, 0.96], rot: [-0.08, 4.92 + torchIdx * 0.68, -0.09], seed: 18.6 + torchIdx * 3.3, speed: 4.7, sway: 0.105, stretch: 0.19, opacity: 0.8, coreHeat: 0.28, order: 2 },
      { geo: midFlameVeilGeo, pos: [-0.01, 2.17, 0.06], scale: [0.88, 0.78, 0.88], rot: [0.11, 5.65 + torchIdx * 0.57, 0.02], seed: 22.2 + torchIdx * 2.7, speed: 4.9, sway: 0.1, stretch: 0.18, opacity: 0.82, coreHeat: 0.38, order: 2 },
    ]

    for (const spec of flameSpecs) {
      const mat = makeTurbulentFlameMaterial(
        spec.seed,
        spec.speed,
        spec.sway,
        spec.stretch,
        spec.opacity,
        spec.coreHeat,
      )
      torchFireMaterials.push(mat)
      const mesh = new THREE.Mesh(spec.geo, mat)
      mesh.position.set(spec.pos[0], spec.pos[1], spec.pos[2])
      mesh.scale.set(spec.scale[0], spec.scale[1], spec.scale[2])
      mesh.rotation.set(spec.rot[0], spec.rot[1], spec.rot[2])
      mesh.renderOrder = spec.order
      mesh.userData.isTorchFlame = true
      group.add(mesh)
      torchFlames.push({
        mesh,
        baseScaleX: spec.scale[0],
        baseScaleY: spec.scale[1],
        baseScaleZ: spec.scale[2],
        baseRotX: spec.rot[0],
        baseRotY: spec.rot[1],
        baseRotZ: spec.rot[2],
        phase: spec.seed,
        speed: spec.speed * 1.4,
      })
    }

    const embersMat = makeRisingEmbersMaterial(torchIdx * 2.9 + 1.1)
    torchFireMaterials.push(embersMat)
    const embers = new THREE.Points(emberPointsGeo, embersMat)
    embers.position.y = 2.22
    embers.renderOrder = 4
    embers.frustumCulled = false
    group.add(embers)

    const light = new THREE.PointLight('#ffad63', 1.5, 13, 2)
    light.position.set(x, 2.7, z)
    light.userData.baseX = x
    light.userData.baseZ = z
    light.castShadow = false
    torches.push(light)
    scene.add(group, light)
    addCollider(x, z, 0.48, 0.48)
  })
}

function makeTurbulentFlameMaterial(
  seed: number,
  speed: number,
  swayAmp: number,
  stretchAmp: number,
  opacity: number,
  coreHeat: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSeed: { value: seed },
      uSpeed: { value: speed },
      uSwayAmp: { value: swayAmp },
      uStretchAmp: { value: stretchAmp },
      uOpacity: { value: opacity },
      uCoreHeat: { value: coreHeat },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uSeed;
      uniform float uSpeed;
      uniform float uSwayAmp;
      uniform float uStretchAmp;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float h = uv.y;
        float anchor = h * h;

        float stretch = 1.0 + uStretchAmp * (
          sin(uTime * uSpeed * 0.85 + uSeed) * 0.6 +
          sin(uTime * uSpeed * 1.73 + uSeed * 2.1) * 0.4
        );
        pos.y *= mix(1.0, stretch, h);

        float widthPulse = 1.0 + 0.14 * sin(uTime * uSpeed * 1.15 + h * 3.8 + uSeed) * h;
        pos.x *= widthPulse;
        pos.z *= widthPulse;

        float wave1 = sin(h * 4.6 - uTime * uSpeed * 1.35 + uSeed);
        float wave2 = cos(h * 7.4 - uTime * uSpeed * 2.05 + uSeed * 1.7);
        pos.x += anchor * uSwayAmp * (wave1 * 0.72 + wave2 * 0.28);
        pos.z += anchor * uSwayAmp * 0.78 * (
          cos(h * 4.1 - uTime * uSpeed * 1.18 + uSeed * 0.9) * 0.7 +
          sin(h * 6.7 - uTime * uSpeed * 1.85) * 0.3
        );

        vNormal = normalize(normalMatrix * normal);
        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        vViewPos = mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uSeed;
      uniform float uSpeed;
      uniform float uOpacity;
      uniform float uCoreHeat;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.55;
        for (int i = 0; i < 3; i++) {
          v += a * vnoise(p);
          p = p * 2.12 + vec2(1.7, 9.2);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 nUv = vec2(vUv.x * 2.6 + uSeed * 0.37, vUv.y * 2.3 - uTime * (uSpeed * 0.44));
        float n1 = fbm(nUv);
        float n2 = fbm(nUv * 1.9 + vec2(3.1, -uTime * 0.98));

        float xNorm = (vUv.x - 0.5) * 2.0;
        float xWobble = xNorm + (n1 - 0.5) * (0.36 + 0.96 * vUv.y);
        float widthAtY = mix(1.04, 0.28, pow(vUv.y, 0.66));
        float radialShape = 1.0 - smoothstep(0.0, widthAtY, abs(xWobble));

        float baseAnchor = smoothstep(0.0, 0.09, vUv.y);
        float topBreakup = smoothstep(1.0, 0.22, vUv.y + (n2 - 0.44) * 0.64);
        float density = clamp(radialShape * baseAnchor * topBreakup * (0.76 + 0.66 * n1), 0.0, 1.0);

        vec3 n = normalize(vNormal);
        if (!gl_FrontFacing) n = -n;
        float viewDot = abs(dot(n, normalize(-vViewPos)));
        float viewFade = smoothstep(0.04, 0.34, viewDot);
        density *= viewFade;

        float heat = clamp(density * mix(0.54, 1.15, uCoreHeat) * (1.0 - 0.58 * vUv.y), 0.0, 1.0);
        vec3 deepRedOrange = vec3(0.73, 0.12, 0.01);
        vec3 richOrange    = vec3(0.97, 0.32, 0.02);
        vec3 yellowOrange  = vec3(1.00, 0.70, 0.12);
        vec3 goldenWhite   = vec3(1.00, 0.96, 0.76);

        vec3 col = mix(deepRedOrange, richOrange, smoothstep(0.03, 0.26, heat));
        col = mix(col, yellowOrange, smoothstep(0.24, 0.58, heat));
        col = mix(col, goldenWhite, smoothstep(0.56, 0.88, heat));

        float alpha = smoothstep(0.02, 0.26, density) * uOpacity;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
}

function makeCurvedFlameVeilGeometry(
  width: number,
  height: number,
  arcAngle: number,
  cupDepth: number,
  curveX: number,
  curveZ: number,
): THREE.BufferGeometry {
  const wSegs = 6
  const hSegs = 10
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  for (let row = 0; row <= hSegs; row += 1) {
    const v = row / hSegs
    const y = v * height
    const spineX = curveX * Math.sin(v * Math.PI * 1.15)
    const spineZ = curveZ * Math.sin(v * Math.PI * 0.9)
    const taper = 1.0 - 0.32 * v * v

    for (let col = 0; col <= wSegs; col += 1) {
      const u = col / wSegs
      const angle = (u - 0.5) * arcAngle
      const px = spineX + Math.sin(angle) * (width * 0.5) * taper
      const pz = spineZ + (1.0 - Math.cos(angle)) * cupDepth * taper - cupDepth * 0.45
      positions.push(px, y, pz)
      uvs.push(u, v)
    }
  }

  for (let row = 0; row < hSegs; row += 1) {
    const r0 = row * (wSegs + 1)
    const r1 = (row + 1) * (wSegs + 1)
    for (let col = 0; col < wSegs; col += 1) {
      indices.push(r0 + col, r0 + col + 1, r1 + col + 1)
      indices.push(r0 + col, r1 + col + 1, r1 + col)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function makeTorchGlowMaterial(seed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSeed: { value: seed },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewPos = mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uSeed;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        float facing = clamp(dot(normalize(vNormal), normalize(-vViewPos)), 0.0, 1.0);
        float rimSoft = smoothstep(0.18, 0.72, facing);
        float pulse = 0.88 + 0.12 * sin(uTime * 5.6 + uSeed);
        float alpha = pow(facing, 4.8) * rimSoft * 0.16 * pulse;
        if (alpha < 0.003) discard;
        gl_FragColor = vec4(1.0, 0.5, 0.1, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
}

function makeRisingEmbersGeometry(count: number): THREE.BufferGeometry {
  const positions = new Float32Array(count * 3)
  const seeds = new Float32Array(count)
  const radii = new Float32Array(count)
  for (let i = 0; i < count; i += 1) {
    seeds[i] = (i + 0.37) / count
    radii[i] = 0.06 + ((i * 7) % count) * 0.022
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1))
  geometry.setAttribute('aRadius', new THREE.BufferAttribute(radii, 1))
  return geometry
}

function makeRisingEmbersMaterial(torchSeed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uTorchSeed: { value: torchSeed },
    },
    vertexShader: `
      attribute float aSeed;
      attribute float aRadius;
      uniform float uTime;
      uniform float uTorchSeed;
      varying float vLife;
      void main() {
        float speed = 0.28 + aSeed * 0.18;
        float life = fract(uTime * speed + aSeed * 5.3 + uTorchSeed);
        vLife = life;
        float angle = uTime * (1.8 + aSeed) + aSeed * 12.56 + uTorchSeed;
        float r = aRadius * (0.65 + life * 1.15);
        vec3 pos = vec3(
          cos(angle) * r,
          life * (0.85 + aSeed * 0.35),
          sin(angle) * r
        );
        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = clamp((15.0 * (1.0 - 0.55 * life)) / max(-mvPosition.z, 0.6), 2.0, 8.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying float vLife;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
        if (d > 1.0) discard;
        float radial = pow(1.0 - d, 1.8);
        float fade = smoothstep(0.0, 0.12, vLife) * smoothstep(1.0, 0.55, vLife);
        vec3 col = mix(vec3(1.0, 0.88, 0.42), vec3(0.95, 0.28, 0.02), smoothstep(0.15, 0.85, vLife));
        gl_FragColor = vec4(col, radial * fade * 0.9);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
}
