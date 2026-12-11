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
  private yaw = Math.PI
  private pitch = -0.06
  private verticalVelocity = 0
  private grounded = true
  private inputLocked = false
  private cameraMode_: CameraMode = 'first'
  private readonly renderer: Renderer
  private readonly input: Input

  constructor(renderer: Renderer, input: Input) {
    this.renderer = renderer
    this.input = input
    this.player.name = 'Explorer logical root'
    this.playerShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.48, 20),
      new THREE.MeshBasicMaterial({ color: '#17100c', transparent: true, opacity: 0.28, depthWrite: false }),
    )
    this.playerShadow.rotation.x = -Math.PI / 2
    this.playerShadow.position.y = 0.025
    this.player.add(this.playerVisual, this.playerShadow)
  }

  get cameraMode(): CameraMode { return this.cameraMode_ }
  get cameraModeLabel(): string { return this.cameraMode_ === 'first' ? 'منظور الشخص الأول' : 'منظور الشخص الثالث' }
  get playerYaw(): number { return this.yaw }
  get groundedState(): boolean { return this.grounded }
  get moving(): boolean { return Boolean(this.player.userData.moving) }
  get sprinting(): boolean { return Boolean(this.player.userData.sprinting) }

  setInputLocked(locked: boolean): void { this.inputLocked = locked }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode_ = mode
    this.playerVisual.visible = mode !== 'first'
    this.renderer.invalidateShadows?.()
  }

  toggleCameraMode(): CameraMode {
    this.setCameraMode(this.cameraMode_ === 'first' ? 'third' : 'first')
    return this.cameraMode_
  }

  setPose(position: THREE.Vector3, yaw: number): void {
    this.player.position.copy(position)
    this.yaw = yaw
    this.player.rotation.y = yaw - EXPLORER_LOCAL_FORWARD_OFFSET
    this.verticalVelocity = 0
    this.grounded = true
    this.camera.position.set(position.x, position.y + 1.7, position.z)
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
      this.movePlayer(dt, context, onAudioEvent)
    }
    this.updateCamera(dt, context)
  }

  private movePlayer(dt: number, context: WorldCollisionContext, onAudioEvent?: (event: 'jump' | 'land') => void): void {
    const moveLength = Math.hypot(this.input.move.x, this.input.move.y)
    const moving = moveLength > 0.02
    const sprinting = this.input.held('sprint') && moving
    const speed = sprinting ? 7.4 : 4.2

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
    const bounds: CameraBounds = context.cameraBounds
    const forward = this.tempForward.set(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch))
    if (this.cameraMode_ === 'first') {
      this.tempCamera.set(this.player.position.x, this.player.position.y + 1.7, this.player.position.z)
      this.camera.position.lerp(this.tempCamera, 1 - Math.pow(0.0001, dt))
      this.tempTarget.copy(this.camera.position).addScaledVector(forward, 7)
    } else {
      this.tempTarget.set(this.player.position.x, this.player.position.y + 1.35, this.player.position.z)
      this.tempTarget.addScaledVector(forward, 1.2)
      const armX = -Math.sin(this.yaw) * 5.2
      const armZ = -Math.cos(this.yaw) * 5.2
      const t = computeCameraArmFraction(this.player.position.x, this.player.position.z, armX, armZ, context.colliders, 0.24, bounds, this.player.position.y)
      this.tempCamera.set(
        this.player.position.x + armX * t,
        THREE.MathUtils.clamp(this.player.position.y + 2.2 + (1 - t) * 0.45, bounds.minY ?? 0.65, bounds.maxY ?? 11.0),
        this.player.position.z + armZ * t,
      )
      this.camera.position.lerp(this.tempCamera, 1 - Math.pow(0.001, dt))
    }
    this.camera.lookAt(this.tempTarget)
  }
}
