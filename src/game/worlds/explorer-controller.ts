import * as THREE from 'three'
import type { Input } from '../../engine/input'
import type { Renderer } from '../../engine/renderer'
import { computeCameraArmFraction, resolveCircleBoxCollisions } from '../archive/collision'
import { EXPLORER_LOCAL_FORWARD_OFFSET, PLAYER_COLLISION_RADIUS, type CameraMode } from '../archive/types'
import type { CameraBounds, WorldCollisionContext } from './types'

export class ExplorerController {
  readonly player = new THREE.Group()
  readonly playerVisual = new THREE.Group()
  readonly playerShadow: THREE.Mesh
  readonly camera = new THREE.PerspectiveCamera(54, 1, 0.1, 180)

  private readonly tempForward = new THREE.Vector3()
  private readonly tempRight = new THREE.Vector3()
  private readonly tempMove = new THREE.Vector3()
  private readonly tempTarget = new THREE.Vector3()
  private readonly tempCamera = new THREE.Vector3()
  private readonly tempWorldPos = new THREE.Vector3()
  private yaw = Math.PI
  private pitch = -0.06
  private verticalVelocity = 0
  private grounded = true
  private inputLocked = false
  private mountedMode = false
  private ridingMountKind_: 'none' | 'boat' | 'donkeys' = 'none'
  private ridingState = {
    walking: false,
    sprinting: false,
    speedRatio: 0,
    turnRate: 0,
    gaitPhase: 0,
    donkeyBob: 0,
  }
  private lookLimits: { minYaw: number; maxYaw: number; minPitch: number; maxPitch: number } | null = null
  private readonly cameraShake = new THREE.Vector3()
  private cameraRoll = 0
  private cameraMode_: CameraMode = 'first'
  private scriptedCamera: {
    pos: THREE.Vector3
    target: THREE.Vector3
    fov?: number
    roll?: number
    lerpSpeed?: number
  } | null = null
  private readonly scriptedLookCurrent = new THREE.Vector3()
  private hasScriptedLook = false
  private readonly renderer: Renderer
  private readonly input: Input

  constructor(renderer: Renderer, input: Input) {
    this.renderer = renderer
    this.input = input
    this.player.name = 'Explorer logical root'
    this.playerShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.30, 20),
      new THREE.MeshBasicMaterial({ color: '#17100c', transparent: true, opacity: 0.28, depthWrite: false }),
    )
    this.playerShadow.rotation.x = -Math.PI / 2
    this.playerShadow.position.y = 0.025
    this.player.add(this.playerVisual, this.playerShadow)
  }

  get cameraMode(): CameraMode { return this.cameraMode_ }
  get cameraModeLabel(): string { return this.cameraMode_ === 'first' ? 'منظور الشخص الأول' : 'منظور الشخص الثالث' }
  get playerYaw(): number { return this.yaw }
  get ridingMountKind(): 'none' | 'boat' | 'donkeys' { return this.ridingMountKind_ }
  get ridingAnimationState(): Readonly<typeof this.ridingState> { return this.ridingState }
  setYaw(yaw: number): void { this.yaw = yaw; this.player.rotation.y = yaw - EXPLORER_LOCAL_FORWARD_OFFSET }
  rotateViewYaw(deltaYaw: number): void { this.yaw += deltaYaw }
  setPitch(pitch: number): void { this.pitch = THREE.MathUtils.clamp(pitch, -0.78, 0.78) }
  get groundedState(): boolean { return this.grounded }
  get moving(): boolean { return Boolean(this.player.userData.moving) }
  get sprinting(): boolean { return Boolean(this.player.userData.sprinting) }

  setInputLocked(locked: boolean): void { this.inputLocked = locked }
  setMountedMode(mounted: boolean, kind: 'none' | 'boat' | 'donkeys' = mounted ? 'boat' : 'none'): void {
    this.mountedMode = mounted
    this.ridingMountKind_ = mounted ? kind : 'none'
    this.playerShadow.visible = !mounted
    if (!mounted) {
      this.ridingState.walking = false
      this.ridingState.sprinting = false
      this.ridingState.speedRatio = 0
      this.ridingState.turnRate = 0
      this.ridingState.donkeyBob = 0
    }
  }
  setRidingAnimationState(state: {
    walking: boolean
    sprinting: boolean
    speedRatio: number
    turnRate: number
    gaitPhase: number
    donkeyBob: number
  }): void {
    this.ridingState.walking = state.walking
    this.ridingState.sprinting = state.sprinting
    this.ridingState.speedRatio = state.speedRatio
    this.ridingState.turnRate = state.turnRate
    this.ridingState.gaitPhase = state.gaitPhase
    this.ridingState.donkeyBob = state.donkeyBob
  }
  setLookOnlyMode(limits: { minYaw: number; maxYaw: number; minPitch: number; maxPitch: number } | null): void {
    this.lookLimits = limits
  }
  setCameraTremor(x: number, y: number, z: number, roll = 0): void {
    this.cameraShake.set(x, y, z)
    this.cameraRoll = roll
  }

  setScriptedCamera(
    pos: THREE.Vector3,
    target: THREE.Vector3,
    options?: { fov?: number; roll?: number; lerpSpeed?: number },
  ): void {
    if (!this.scriptedCamera) {
      this.scriptedCamera = {
        pos: pos.clone(),
        target: target.clone(),
        fov: options?.fov,
        roll: options?.roll,
        lerpSpeed: options?.lerpSpeed,
      }
      this.hasScriptedLook = false
    } else {
      this.scriptedCamera.pos.copy(pos)
      this.scriptedCamera.target.copy(target)
      this.scriptedCamera.fov = options?.fov
      this.scriptedCamera.roll = options?.roll
      this.scriptedCamera.lerpSpeed = options?.lerpSpeed
    }
  }

  clearScriptedCamera(): void {
    this.scriptedCamera = null
    this.hasScriptedLook = false
    this.lookLimits = null
    this.cameraShake.set(0, 0, 0)
    this.cameraRoll = 0
    if (this.camera.fov !== 54) {
      this.camera.fov = 54
      this.camera.updateProjectionMatrix()
    }
    this.camera.rotation.z = 0
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode_ = mode
    this.playerVisual.visible = mode !== 'first'
    this.renderer.invalidateShadows?.()
  }

  toggleCameraMode(): CameraMode {
    this.setCameraMode(this.cameraMode_ === 'first' ? 'third' : 'first')
    return this.cameraMode_
  }

  setPose(position: THREE.Vector3, yaw: number, pitch = -0.06): void {
    this.player.position.copy(position)
    this.yaw = yaw
    this.pitch = THREE.MathUtils.clamp(pitch, -0.78, 0.78)
    this.player.rotation.y = yaw - EXPLORER_LOCAL_FORWARD_OFFSET
    this.verticalVelocity = 0
    this.grounded = true
    this.camera.position.set(position.x, position.y + 1.58, position.z)
    this.tempForward.set(Math.sin(yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(yaw) * Math.cos(this.pitch))
    this.tempTarget.copy(this.camera.position).addScaledVector(this.tempForward, 7)
    this.camera.lookAt(this.tempTarget)
  }

  attachTo(scene: THREE.Scene): void {
    if (this.player.parent !== scene) scene.add(this.player)
  }

  detach(): void {
    this.player.parent?.remove(this.player)
  }

  step(dt: number, context: WorldCollisionContext, onAudioEvent?: (event: 'jump' | 'land') => void): void {
    const look = this.input.takeLook()
    if (!this.inputLocked) {
      this.yaw -= look.x
      this.pitch = THREE.MathUtils.clamp(this.pitch - look.y, -0.78, 0.68)
      if (!this.mountedMode) {
        this.movePlayer(dt, context, onAudioEvent)
      } else {
        this.player.userData.moving = false
        this.player.userData.sprinting = false
      }
    } else if (this.lookLimits) {
      this.yaw = THREE.MathUtils.clamp(this.yaw - look.x * 0.65, this.lookLimits.minYaw, this.lookLimits.maxYaw)
      this.pitch = THREE.MathUtils.clamp(this.pitch - look.y * 0.65, this.lookLimits.minPitch, this.lookLimits.maxPitch)
    }
    this.updateCamera(dt, context)
  }

  private movePlayer(dt: number, context: WorldCollisionContext, onAudioEvent?: (event: 'jump' | 'land') => void): void {
    const moveLength = Math.hypot(this.input.move.x, this.input.move.y)
    const moving = moveLength > 0.02
    const sprinting = this.input.held('sprint') && moving
    const speed = sprinting ? 7.0 : 4.0

    this.tempForward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw))
    this.tempRight.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw))
    this.tempMove.set(0, 0, 0)
    this.tempMove.addScaledVector(this.tempForward, this.input.move.y * speed * dt)
    this.tempMove.addScaledVector(this.tempRight, this.input.move.x * speed * dt)
    this.player.position.x += this.tempMove.x
    this.player.position.z += this.tempMove.z
    resolveCircleBoxCollisions(this.player.position, PLAYER_COLLISION_RADIUS, context.colliders, context.bounds, this.player.position.y)

    const floorY = context.getFloorHeight
      ? context.getFloorHeight(this.player.position.x, this.player.position.z, this.player.position.y)
      : 0

    if (this.input.consume('jump') && this.grounded) {
      this.verticalVelocity = 6.3
      this.grounded = false
      onAudioEvent?.('jump')
    }
    const wasGrounded = this.grounded
    if (this.grounded && Math.abs(floorY - this.player.position.y) <= 0.72) {
      this.player.position.y = floorY
      this.verticalVelocity = 0
    } else {
      this.verticalVelocity -= 17.5 * dt
      this.player.position.y += this.verticalVelocity * dt
      if (this.player.position.y <= floorY) {
        this.player.position.y = floorY
        this.verticalVelocity = 0
        this.grounded = true
        if (!wasGrounded) onAudioEvent?.('land')
      }
    }

    if (moving) {
      const travelYaw = Math.atan2(this.tempMove.x, this.tempMove.z)
      const visualYaw = travelYaw - EXPLORER_LOCAL_FORWARD_OFFSET
      const deltaYaw = Math.atan2(Math.sin(visualYaw - this.player.rotation.y), Math.cos(visualYaw - this.player.rotation.y))
      this.player.rotation.y += deltaYaw * (1 - Math.exp(-10 * dt))
    }
    this.player.userData.moving = moving
    this.player.userData.sprinting = sprinting
  }

  private updateCamera(dt: number, context: WorldCollisionContext): void {
    if (this.scriptedCamera) {
      const speed = this.scriptedCamera.lerpSpeed ?? 5.5
      const lerpAlpha = 1 - Math.exp(-speed * dt)
      this.tempCamera.copy(this.scriptedCamera.pos).add(this.cameraShake)
      this.camera.position.lerp(this.tempCamera, lerpAlpha)
      if (!this.hasScriptedLook) {
        this.scriptedLookCurrent.copy(this.scriptedCamera.target)
        this.hasScriptedLook = true
      } else {
        this.scriptedLookCurrent.lerp(this.scriptedCamera.target, lerpAlpha)
      }
      if (this.scriptedCamera.fov !== undefined) {
        const nextFov = THREE.MathUtils.lerp(this.camera.fov, this.scriptedCamera.fov, lerpAlpha)
        if (Math.abs(nextFov - this.camera.fov) > 0.01) {
          this.camera.fov = nextFov
          this.camera.updateProjectionMatrix()
        }
      }
      this.camera.lookAt(this.scriptedLookCurrent)
      const totalRoll = (this.scriptedCamera.roll ?? 0) + this.cameraRoll
      if (totalRoll) this.camera.rotateZ(totalRoll)
      return
    }

    const bounds: CameraBounds = context.cameraBounds
    const anchor = this.mountedMode
      ? this.player.getWorldPosition(this.tempWorldPos)
      : this.player.position
    const forward = this.tempForward.set(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch))
    const isDonkeyMount = this.ridingMountKind_ === 'donkeys'
    if (this.cameraMode_ === 'first') {
      const eyeOffset = !this.mountedMode ? 1.58 : isDonkeyMount ? 0.80 : 1.48
      this.tempCamera.set(
        anchor.x + this.cameraShake.x,
        anchor.y + eyeOffset + this.cameraShake.y,
        anchor.z + this.cameraShake.z,
      )
      this.camera.position.lerp(this.tempCamera, 1 - Math.pow(0.0001, dt))
      this.tempTarget.copy(this.camera.position).addScaledVector(forward, 7)
    } else {
      const targetHeight = !this.mountedMode ? 1.28 : isDonkeyMount ? 0.42 : 1.38
      this.tempTarget.set(anchor.x, anchor.y + targetHeight, anchor.z)
      this.tempTarget.addScaledVector(forward, !this.mountedMode ? 1.1 : isDonkeyMount ? 0.35 : 1.4)
      const armDistance = !this.mountedMode ? 3.8 : isDonkeyMount ? 3.5 : 5.6
      const armX = -Math.sin(this.yaw) * armDistance
      const armZ = -Math.cos(this.yaw) * armDistance
      const t = computeCameraArmFraction(anchor.x, anchor.z, armX, armZ, context.colliders, 0.22, bounds, anchor.y)
      const outdoorMinY = anchor.y >= -0.35 ? 0.55 : (bounds.minY ?? -8)
      const baseHeight = !this.mountedMode ? 1.78 : isDonkeyMount ? 1.18 : 2.65
      const pitchLift = this.mountedMode ? Math.max(-0.4, -this.pitch * (isDonkeyMount ? 1.8 : 2.2)) : 0
      this.tempCamera.set(
        anchor.x + armX * t + this.cameraShake.x,
        THREE.MathUtils.clamp(anchor.y + baseHeight + pitchLift + (1 - t) * 0.25, Math.max(bounds.minY ?? 0.55, outdoorMinY), bounds.maxY ?? 11.0) + this.cameraShake.y,
        anchor.z + armZ * t + this.cameraShake.z,
      )
      const currentDist = Math.hypot(this.camera.position.x - anchor.x, this.camera.position.z - anchor.z)
      const desiredDist = Math.hypot(armX * t, armZ * t)
      const pullIn = t < 0.98 || desiredDist < currentDist - 0.12
      this.camera.position.lerp(this.tempCamera, pullIn ? 1 - Math.pow(1e-6, dt) : 1 - Math.pow(0.001, dt))
    }
    this.camera.lookAt(this.tempTarget)
    if (this.cameraRoll) this.camera.rotateZ(this.cameraRoll)
  }
}
