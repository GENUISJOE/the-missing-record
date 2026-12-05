import * as THREE from 'three'
import { mergeStaticGroup } from './geometry'
import type { ArchiveMaterials } from './materials'

export function buildBronzeAmphoraVessel(mats: ArchiveMaterials): THREE.Group {
  const vessel = new THREE.Group()
  vessel.name = 'Bronze amphora vessel'

  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.162, 0.0),
    new THREE.Vector2(0.17, 0.022),
    new THREE.Vector2(0.155, 0.048),
    new THREE.Vector2(0.122, 0.082),
    new THREE.Vector2(0.104, 0.118),
    new THREE.Vector2(0.118, 0.16),
    new THREE.Vector2(0.172, 0.245),
    new THREE.Vector2(0.228, 0.365),
    new THREE.Vector2(0.262, 0.495),
    new THREE.Vector2(0.266, 0.585),
    new THREE.Vector2(0.248, 0.665),
    new THREE.Vector2(0.212, 0.725),
    new THREE.Vector2(0.145, 0.772),
    new THREE.Vector2(0.114, 0.805),
    new THREE.Vector2(0.102, 0.885),
    new THREE.Vector2(0.10, 0.985),
    new THREE.Vector2(0.108, 1.06),
    new THREE.Vector2(0.138, 1.12),
    new THREE.Vector2(0.162, 1.148),
    new THREE.Vector2(0.164, 1.17),
    new THREE.Vector2(0.15, 1.18),
    new THREE.Vector2(0.124, 1.18),
    new THREE.Vector2(0.108, 1.16),
    new THREE.Vector2(0.092, 1.095),
    new THREE.Vector2(0.085, 0.96),
    new THREE.Vector2(0.08, 0.82),
    new THREE.Vector2(0.0, 0.82),
  ]
  const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 32), mats.vesselBronze)
  body.castShadow = true
  body.receiveShadow = true
  vessel.add(body)

  const cavityCap = new THREE.Mesh(new THREE.CircleGeometry(0.08, 20), mats.vesselCavity)
  cavityCap.rotation.x = -Math.PI / 2
  cavityCap.position.y = 0.825
  vessel.add(cavityCap)

  for (const [y, r, tube] of [
    [0.082, 0.122, 0.009],
    [0.726, 0.21, 0.01],
    [0.806, 0.113, 0.011],
    [1.062, 0.11, 0.01],
  ] as Array<[number, number, number]>) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 6, 24), mats.vesselBronzeTrim)
    band.rotation.x = Math.PI / 2
    band.position.y = y
    vessel.add(band)
  }

  for (const side of [-1, 1] as const) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.195, 0.7, 0),
      new THREE.Vector3(side * 0.278, 0.78, 0),
      new THREE.Vector3(side * 0.302, 0.9, 0),
      new THREE.Vector3(side * 0.258, 1.02, 0),
      new THREE.Vector3(side * 0.172, 1.075, 0),
      new THREE.Vector3(side * 0.104, 1.06, 0),
    ])
    const handle = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.02, 8, false), mats.vesselBronzeTrim)
    handle.castShadow = true
    vessel.add(handle)

    const lowerBoss = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.024, 12), mats.vesselBronzeTrim)
    lowerBoss.position.set(side * 0.205, 0.708, 0)
    lowerBoss.rotation.z = side * -0.58
    vessel.add(lowerBoss)
  }

  return mergeStaticGroup(vessel)
}

export function buildGoldUnguentJar(mats: ArchiveMaterials): THREE.Group {
  const vessel = new THREE.Group()
  vessel.name = 'Gold unguent jar'

  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.112, 0.0),
    new THREE.Vector2(0.118, 0.02),
    new THREE.Vector2(0.106, 0.042),
    new THREE.Vector2(0.145, 0.095),
    new THREE.Vector2(0.184, 0.18),
    new THREE.Vector2(0.194, 0.265),
    new THREE.Vector2(0.182, 0.35),
    new THREE.Vector2(0.152, 0.43),
    new THREE.Vector2(0.112, 0.5),
    new THREE.Vector2(0.082, 0.542),
    new THREE.Vector2(0.074, 0.585),
    new THREE.Vector2(0.076, 0.65),
    new THREE.Vector2(0.096, 0.7),
    new THREE.Vector2(0.136, 0.735),
    new THREE.Vector2(0.138, 0.766),
    new THREE.Vector2(0.128, 0.78),
    new THREE.Vector2(0.076, 0.78),
    new THREE.Vector2(0.066, 0.752),
    new THREE.Vector2(0.056, 0.665),
    new THREE.Vector2(0.052, 0.5),
    new THREE.Vector2(0.0, 0.5),
  ]
  const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 32), mats.vesselGold)
  body.castShadow = true
  body.receiveShadow = true
  vessel.add(body)

  const cavityCap = new THREE.Mesh(new THREE.CircleGeometry(0.052, 18), mats.vesselCavity)
  cavityCap.rotation.x = -Math.PI / 2
  cavityCap.position.y = 0.505
  vessel.add(cavityCap)

  for (const [y, r, tube, mat] of [
    [0.37, 0.175, 0.0055, mats.vesselGoldBand],
    [0.41, 0.16, 0.0055, mats.vesselGoldBand],
    [0.546, 0.083, 0.0085, mats.vesselGold],
    [0.59, 0.078, 0.0075, mats.vesselGoldBand],
  ] as Array<[number, number, number, THREE.Material]>) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 6, 24), mat)
    band.rotation.x = Math.PI / 2
    band.position.y = y
    vessel.add(band)
  }

  return mergeStaticGroup(vessel)
}

export function buildLapisCanopicJar(mats: ArchiveMaterials): THREE.Group {
  const vessel = new THREE.Group()
  vessel.name = 'Lapis stone vessel'

  const bodyProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.12, 0.0),
    new THREE.Vector2(0.126, 0.024),
    new THREE.Vector2(0.114, 0.046),
    new THREE.Vector2(0.15, 0.115),
    new THREE.Vector2(0.178, 0.21),
    new THREE.Vector2(0.184, 0.295),
    new THREE.Vector2(0.168, 0.378),
    new THREE.Vector2(0.136, 0.434),
    new THREE.Vector2(0.098, 0.456),
    new THREE.Vector2(0.104, 0.478),
    new THREE.Vector2(0.114, 0.492),
    new THREE.Vector2(0.088, 0.492),
    new THREE.Vector2(0.076, 0.458),
    new THREE.Vector2(0.072, 0.34),
    new THREE.Vector2(0.0, 0.34),
  ]
  const body = new THREE.Mesh(new THREE.LatheGeometry(bodyProfile, 32), mats.vesselLapis)
  body.castShadow = true
  body.receiveShadow = true
  vessel.add(body)

  const lidProfile = [
    new THREE.Vector2(0.084, 0.476),
    new THREE.Vector2(0.125, 0.476),
    new THREE.Vector2(0.128, 0.496),
    new THREE.Vector2(0.122, 0.526),
    new THREE.Vector2(0.102, 0.558),
    new THREE.Vector2(0.066, 0.585),
    new THREE.Vector2(0.028, 0.6),
    new THREE.Vector2(0.025, 0.614),
    new THREE.Vector2(0.039, 0.626),
    new THREE.Vector2(0.028, 0.64),
    new THREE.Vector2(0.046, 0.664),
    new THREE.Vector2(0.041, 0.688),
    new THREE.Vector2(0.02, 0.708),
    new THREE.Vector2(0.0, 0.72),
  ]
  const lid = new THREE.Mesh(new THREE.LatheGeometry(lidProfile, 32), mats.vesselLapis)
  lid.castShadow = true
  lid.receiveShadow = true
  vessel.add(lid)

  const collarInlay = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.006, 6, 24), mats.vesselGoldBand)
  collarInlay.rotation.x = Math.PI / 2
  collarInlay.position.y = 0.436
  vessel.add(collarInlay)

  const finialCollar = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.005, 6, 18), mats.vesselGoldBand)
  finialCollar.rotation.x = Math.PI / 2
  finialCollar.position.y = 0.612
  vessel.add(finialCollar)

  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * Math.PI * 2
    const petal = new THREE.Mesh(new THREE.SphereGeometry(0.017, 6, 5), mats.vesselLapis)
    petal.scale.set(0.85, 1.55, 0.45)
    petal.position.set(Math.sin(a) * 0.156, 0.396, Math.cos(a) * 0.156)
    petal.rotation.y = a
    petal.rotation.x = 0.38
    vessel.add(petal)
  }

  return mergeStaticGroup(vessel)
}

export function buildTableCeremonialEwer(mats: ArchiveMaterials): THREE.Group {
  const ewer = new THREE.Group()
  ewer.name = 'Table ceremonial gold ewer'
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.16, 0.0),
    new THREE.Vector2(0.17, 0.028),
    new THREE.Vector2(0.12, 0.075),
    new THREE.Vector2(0.095, 0.13),
    new THREE.Vector2(0.18, 0.25),
    new THREE.Vector2(0.23, 0.42),
    new THREE.Vector2(0.215, 0.56),
    new THREE.Vector2(0.14, 0.68),
    new THREE.Vector2(0.092, 0.76),
    new THREE.Vector2(0.096, 0.92),
    new THREE.Vector2(0.145, 1.02),
    new THREE.Vector2(0.152, 1.06),
    new THREE.Vector2(0.128, 1.07),
    new THREE.Vector2(0.076, 1.04),
    new THREE.Vector2(0.068, 0.88),
    new THREE.Vector2(0.064, 0.72),
    new THREE.Vector2(0.0, 0.72),
  ]
  const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 28), mats.vesselGold)
  body.castShadow = true
  body.receiveShadow = true
  ewer.add(body)

  const cavity = new THREE.Mesh(new THREE.CircleGeometry(0.064, 16), mats.vesselCavity)
  cavity.rotation.x = -Math.PI / 2
  cavity.position.y = 0.725
  ewer.add(cavity)

  for (const [y, r, tube] of [
    [0.56, 0.216, 0.008],
    [0.76, 0.094, 0.009],
    [0.92, 0.098, 0.008],
  ] as Array<[number, number, number]>) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 6, 22), mats.vesselGoldBand)
    band.rotation.x = Math.PI / 2
    band.position.y = y
    ewer.add(band)
  }

  return ewer
}
