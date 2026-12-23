import * as THREE from 'three'
import type { Input } from '../../engine/input'
import type { Renderer } from '../../engine/renderer'
import { computeCameraArmFraction, resolveCircleBoxCollisions } from '../archive/collision'
import { EXPLORER_LOCAL_FORWARD_OFFSET, PLAYER_COLLISION_RADIUS, type CameraMode } from '../archive/types'
import { buildFirstPersonArms, type ExplorerMaterials, type FirstPersonArmsRig } from '../characters/explorer-model'
import type { CameraBounds, WorldCollisionContext } from './types'

export class ExplorerController {
  readonly player = new THREE.Group()
  readonly playerVisual = new THREE.Group()
  readonly playerShadow: THREE.Mesh
  readonly camera = new THREE.PerspectiveCamera(54, 1, 0.1, 180)
  readonly firstPersonArms: FirstPersonArmsRig
  readonly firstPersonView: THREE.Group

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
  private firstPersonSuppressed = false
  private fpElapsed = 0
  private fpGaitPhase = 0
  private fpWalkBlend = 0
  private fpRunBlend = 0
  private fpAirBlend = 0
  private fpLandingImpulse = 0
  private fpLookSwayX = 0
  private fpLookSwayY = 0
  private fpWasGrounded = true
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

    this.firstPersonArms = buildFirstPersonArms()
    this.firstPersonView = this.firstPersonArms.root
    // Uniform scale keeps perspective ratios identical while staying clear of camera.near (0.1) and walls.
    this.firstPersonView.scale.setScalar(0.68)
    this.camera.add(this.firstPersonView)
    this.updateFirstPersonArms(0, 0, 0)
    this.syncFirstPersonArmsVisibility()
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
    this.syncFirstPersonArmsVisibility()
  }

  applyExplorerMaterials(materials: ExplorerMaterials): void {
    this.firstPersonArms.applyMaterials(materials)
  }

  setFirstPersonArmsSuppressed(suppressed: boolean): void {
    this.firstPersonSuppressed = suppressed
    this.syncFirstPersonArmsVisibility()
  }

  private syncFirstPersonArmsVisibility(): void {
    this.firstPersonView.visible = this.cameraMode_ === 'first' && !this.mountedMode && !this.firstPersonSuppressed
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
    this.syncFirstPersonArmsVisibility()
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
    if (this.camera.parent !== scene) scene.add(this.camera)
  }

  detach(): void {
    this.player.parent?.remove(this.player)
    this.camera.parent?.remove(this.camera)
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
    this.updateFirstPersonArms(dt, look.x, look.y)
  }

  private updateFirstPersonArms(dt: number, lookDeltaX: number, lookDeltaY: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1)
    this.fpElapsed += safeDt

    const active = !this.inputLocked && !this.mountedMode
    const isMoving = active && this.moving
    const isSprinting = active && this.sprinting
    const isGrounded = this.grounded

    if (!this.fpWasGrounded && isGrounded && !this.mountedMode) {
      this.fpLandingImpulse = 1.0
    }
    this.fpWasGrounded = isGrounded

    const dampK = 1 - Math.exp(-10 * safeDt)
    this.fpWalkBlend += ((isMoving && isGrounded ? 1 : 0) - this.fpWalkBlend) * dampK
    this.fpRunBlend += ((isSprinting && isGrounded ? 1 : 0) - this.fpRunBlend) * dampK
    this.fpAirBlend += ((!isGrounded && !this.mountedMode ? 1 : 0) - this.fpAirBlend) * (1 - Math.exp(-11 * safeDt))
    this.fpLandingImpulse *= Math.exp(-8.5 * safeDt)

    // Advance gait phase smoothly matching third-person walk (8.8) and sprint (13.0) cadence.
    const gaitSpeed = THREE.MathUtils.lerp(8.8, 13.0, this.fpRunBlend)
    if (isMoving && isGrounded) {
      this.fpGaitPhase += safeDt * gaitSpeed
    }

    // Subtle clamped look inertia so arms carry slight physical weight while turning.
    const targetSwayX = THREE.MathUtils.clamp(lookDeltaX * 0.42, -0.024, 0.024)
    const targetSwayY = THREE.MathUtils.clamp(lookDeltaY * 0.36, -0.018, 0.018)
    const swayK = 1 - Math.exp(-12 * safeDt)
    this.fpLookSwayX += (targetSwayX - this.fpLookSwayX) * swayK
    this.fpLookSwayY += (targetSwayY - this.fpLookSwayY) * swayK

    // Aspect-responsive horizontal anchor keeps arms entering from bottom-left / bottom-right corners.
    const aspectScale = THREE.MathUtils.clamp(this.camera.aspect / 1.55, 0.54, 1.15)
    const breath = Math.sin(this.fpElapsed * 1.8)
    const gait = this.fpGaitPhase
    const moveAmp = this.fpWalkBlend * (1 + this.fpRunBlend * 0.55)
    const landingDip = Math.sin(Math.min(1, 1 - this.fpLandingImpulse) * Math.PI * 0.5) * this.fpLandingImpulse * 0.040
    const airLiftY = this.fpAirBlend * (this.verticalVelocity > 0 ? -0.022 : 0.014)
    const airPitch = this.fpAirBlend * (this.verticalVelocity > 0 ? -0.08 : 0.06)

    for (let i = 0; i < 2; i += 1) {
      const side = i === 0 ? -1 : 1
      const obj = i === 0 ? this.firstPersonArms.leftArm : this.firstPersonArms.rightArm
      const hand = i === 0 ? this.firstPersonArms.leftHand : this.firstPersonArms.rightHand
      const opp = side < 0 ? 1 : -1
      const stride = Math.sin(gait) * opp
      const bob = Math.abs(Math.cos(gait)) * moveAmp

      // Base unarmed framing: cuffs enter cleanly from bottom corners, hands frame lower outer thirds.
      const baseX = side * 0.285 * aspectScale
      const baseY = -0.192
      const baseZ = -0.440

      obj.position.set(
        baseX + this.fpLookSwayX + Math.sin(gait) * 0.009 * moveAmp * opp - side * 0.010 * this.fpRunBlend,
        baseY + this.fpLookSwayY + breath * 0.0045 + bob * 0.015 - landingDip + airLiftY - 0.008 * this.fpRunBlend,
        baseZ - stride * (0.018 * this.fpWalkBlend + 0.020 * this.fpRunBlend) + this.fpAirBlend * 0.016,
      )
      obj.rotation.set(
        0.10 + breath * 0.012 + stride * (0.055 * this.fpWalkBlend + 0.065 * this.fpRunBlend) + airPitch - this.fpLandingImpulse * 0.08,
        side * 0.20 + this.fpLookSwayX * 1.3 - stride * 0.03 * this.fpRunBlend,
        side * -0.08 + side * breath * 0.010 + side * 0.025 * this.fpRunBlend,
      )

      // Subtle relaxed wrist articulation layered on top of arm motion.
      hand.rotation.set(
        -0.06 + breath * 0.010 - this.fpLandingImpulse * 0.05 + stride * 0.035 * this.fpRunBlend,
        side * 0.14,
        side * -0.34 + side * bob * 0.03,
      )
    }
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
