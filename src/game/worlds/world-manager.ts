import * as THREE from 'three'
import type { AmbienceMode } from '../../engine/audio'
import type { Input } from '../../engine/input'
import type { Renderer } from '../../engine/renderer'
import { ArchiveScene } from '../archive'
import { LAND_EVIDENCE, LAND_EVIDENCE_ID, LandWorld } from './land'
import { EconomyWorld, ECONOMY_EVIDENCE } from './economy'
import type { EconomyActivityId } from './economy-types'
import type { EconomyActivityState, EconomyPlayerPose } from './economy'
import type { ScaleMood } from './land/afterlife'
import type { JudgmentFocus } from './land/types'
import type { ExplorerController } from './explorer-controller'
import type { WorldEvidenceRecord, WorldHudState, WorldId, WorldInteraction } from './types'

export type TransitionPhase = 'opening' | 'fade-out' | 'loading' | 'fade-in' | 'complete' | 'error'
type TransitionWorld = 'archive' | 'land' | 'economy'

export type WorldManagerOptions = {
  initialLandCollected?: string[]
  initialLandClues?: string[]
  initialJudgmentPassed?: boolean
  onLandProgress?: (collected: string[]) => void
  onLandStateChange?: (state: { collected: string[]; clues: string[]; judgmentPassed: boolean }) => void
  onArchiveRecordRestored?: () => void
  initialEconomyCollected?: string[]
  initialEconomyActivities?: EconomyActivityId[]
  initialEconomyState?: Partial<EconomyActivityState>
  initialEconomyPlayerPose?: EconomyPlayerPose
  onEconomyProgress?: (state: { collected: string[]; activities: EconomyActivityId[]; state: EconomyActivityState; playerPose: EconomyPlayerPose }) => void
}

export class WorldManager {
  private activeWorld: WorldId = 'archive'
  private land?: LandWorld
  private economy?: EconomyWorld
  private transitioning = false
  private readonly controller: ExplorerController

  constructor(
    private readonly renderer: Renderer,
    private readonly input: Input,
    private readonly archive: ArchiveScene,
    private readonly onTransition?: (phase: TransitionPhase, world: TransitionWorld) => void,
    private readonly options: WorldManagerOptions = {},
  ) {
    this.controller = archive.getController()
  }

  get activeWorldId(): WorldId { return this.activeWorld }
  get isTransitioning(): boolean { return this.transitioning }
  get activeCamera() { return this.controller.camera }
  get controllerRef(): ExplorerController { return this.controller }

  getAudioMode(): AmbienceMode {
    if (this.activeWorld === 'archive') return 'archive'
    if (this.activeWorld === 'economy') return 'reeds'
    return this.land?.getAudioZone() ?? 'desert'
  }

  step(dt: number): void {
    if (this.activeWorld === 'archive') this.archive.step(dt)
    else if (this.activeWorld === 'land') this.land?.step(dt)
    else if (this.activeWorld === 'economy') this.economy?.step(dt)
    if (this.activeWorld !== 'archive') this.archive.updateExplorerAnimation(dt)
  }

  render(): void {
    if (this.activeWorld === 'archive') this.archive.render()
    else if (this.activeWorld === 'land') this.land?.render()
    else this.economy?.render()
  }

  getHudState(): WorldHudState {
    if (this.activeWorld === 'archive') return this.archive.getHudState()
    if (this.activeWorld === 'land') return this.land?.getHudState() ?? this.emptyHud('land')
    return this.economy?.getHudState() ?? this.emptyHud('economy')
  }

  consumeInteraction(): WorldInteraction | undefined {
    if (this.transitioning) return undefined
    if (this.activeWorld === 'archive') return this.archive.consumeWorldInteraction()
    return this.activeWorld === 'land' ? this.land?.consumeInteraction() : this.economy?.consumeInteraction()
  }

  getEvidence(id: string): WorldEvidenceRecord | undefined {
    return this.archive.getEvidence(id as Parameters<ArchiveScene['getEvidence']>[0])
      ?? (LAND_EVIDENCE.id === id ? LAND_EVIDENCE : undefined)
      ?? ECONOMY_EVIDENCE.find(record => record.id === id)
  }

  isEvidenceCollected(id: string): boolean {
    return this.archive.isEvidenceCollected(id as Parameters<ArchiveScene['isEvidenceCollected']>[0])
      || (this.options.initialLandCollected ?? []).includes(id)
      || (this.options.initialEconomyCollected ?? []).includes(id)
      || this.land?.isEvidenceCollected(id) === true
      || this.economy?.isEvidenceCollected(id) === true
  }

  getCollectedEvidenceIds(): string[] {
    return [...new Set([
      ...this.archive.collectedIds,
      ...(this.options.initialLandCollected ?? []),
      ...(this.options.initialEconomyCollected ?? []),
      ...(this.land?.getHudState().collected ?? []),
      ...(this.economy?.getHudState().collected ?? []),
    ])]
  }

  collectEvidence(id: string): boolean {
    if (this.activeWorld === 'archive') return this.archive.collectEvidence(id as Parameters<ArchiveScene['collectEvidence']>[0])
    return this.activeWorld === 'land'
      ? this.land?.collectEvidence(id) ?? false
      : this.economy?.collectEvidence(id) ?? false
  }

  completeActivity(id: EconomyActivityId): boolean {
    return this.activeWorld === 'economy' ? this.economy?.completeActivity(id) ?? false : false
  }

  applyJudgmentResult(passed: boolean): void {
    this.land?.applyJudgmentResult(passed)
  }

  setJudgmentScaleMood(mood: ScaleMood): void {
    this.land?.setJudgmentScaleMood(mood)
  }

  setJudgmentFocus(focus: JudgmentFocus | null): void {
    this.land?.setJudgmentFocus(focus)
  }

  toggleCameraMode() { return this.controller.toggleCameraMode() }

  setInputLocked(locked: boolean): void {
    this.controller.setInputLocked(locked)
    this.archive.setInputLocked(locked)
    this.land?.setInputLocked(locked)
    this.economy?.setInputLocked(locked)
  }

  refreshQualitySettings(): void {
    this.archive.refreshQualitySettings()
    this.land?.refreshQualitySettings()
    this.economy?.refreshQualitySettings()
  }

  resetProgress(): boolean {
    if (this.transitioning) return false
    this.setInputLocked(true)
    if (this.activeWorld === 'land') this.land?.detachPlayer()
    else if (this.activeWorld === 'economy') this.economy?.detachPlayer()
    if (this.activeWorld !== 'archive') this.archive.attachPlayer()
    this.activeWorld = 'archive'
    this.archive.resetProgress()
    this.archive.resetLandGateway()
    this.archive.setEconomyGatewayUnlocked(false)
    this.land?.dispose()
    this.economy?.dispose()
    this.land = undefined
    this.economy = undefined
    this.options.initialLandCollected = []
    this.options.initialLandClues = []
    this.options.initialJudgmentPassed = false
    this.options.initialEconomyCollected = []
    this.options.initialEconomyActivities = []
    this.options.initialEconomyState = undefined
    this.options.initialEconomyPlayerPose = undefined
    this.options.onLandStateChange?.({ collected: [], clues: [], judgmentPassed: false })
    const spawn = this.archive.getSpawn()
    this.controller.setPose(spawn.position, spawn.yaw)
    this.setInputLocked(false)
    return true
  }

  async request(interaction: WorldInteraction): Promise<void> {
    if (this.transitioning) return
    if (interaction.type === 'economy-activity') {
      this.completeActivity(interaction.activityId)
      return
    }
    if (interaction.type === 'enter-world' && interaction.worldId === 'land' && this.activeWorld === 'archive' && this.archive.progressComplete) {
      await this.enterLand()
    } else if (interaction.type === 'enter-world' && interaction.worldId === 'economy' && this.activeWorld === 'archive' && this.archive.economyGatewayIsOpen) {
      await this.enterEconomy()
    } else if (interaction.type === 'return-to-archive' && (this.activeWorld === 'land' || this.activeWorld === 'economy')) {
      await this.returnToArchive()
    }
  }

  private async enterLand(): Promise<void> {
    this.transitioning = true
    this.input.unlockPointer()
    this.setInputLocked(true)
    try {
      this.archive.openLandGateway()
      this.emitTransition('opening', 'land')
      await new Promise<void>(resolve => window.setTimeout(resolve, 450))
      this.emitTransition('fade-out', 'land')
      this.emitTransition('loading', 'land')
      this.land ??= new LandWorld(this.renderer, this.controller, this.input, {
        initialCollected: this.options.initialLandCollected,
        initialClues: this.options.initialLandClues,
        initialJudgmentPassed: this.options.initialJudgmentPassed,
        onProgress: this.options.onLandProgress,
        onStateChange: state => {
          this.options.initialLandCollected = state.collected
          this.options.onLandStateChange?.(state)
          if (state.collected.includes(LAND_EVIDENCE_ID)) this.archive.setEconomyGatewayUnlocked(true)
        },
      })
      await this.land.ready
      this.archive.detachPlayer()
      this.land.attachPlayer()
      const spawn = this.land.getSpawn()
      this.controller.setPose(spawn.position, spawn.yaw)
      this.activeWorld = 'land'
      this.renderer.invalidateShadows?.()
      this.emitTransition('fade-in', 'land')
      this.emitTransition('complete', 'land')
    } catch (error) {
      const failedLand = this.land
      this.land = undefined
      try {
        failedLand?.dispose()
        this.archive.resetLandGateway()
        this.recoverPlayer('archive', this.archive.getSpawn().position, this.archive.getSpawn().yaw)
      } catch (recoveryError) {
        try {
          this.recoverPlayer('archive')
        } catch (archiveRecoveryError) {
          console.error('Unable to recover Archive Hall after LAND failure.', archiveRecoveryError)
        }
        console.error('Unable to complete LAND-entry recovery.', recoveryError)
      }
      this.emitTransition('error', 'archive')
      console.error('Unable to initialize THE LAND; restored Archive Hall.', error)
    } finally {
      this.setInputLocked(false)
      this.transitioning = false
    }
  }

  private async enterEconomy(): Promise<void> {
    this.transitioning = true
    this.input.unlockPointer()
    this.setInputLocked(true)
    try {
      this.archive.setEconomyGatewayUnlocked(true)
      this.emitTransition('opening', 'economy')
      await new Promise<void>(resolve => window.setTimeout(resolve, 1050))
      this.emitTransition('fade-out', 'economy')
      this.emitTransition('loading', 'economy')
      this.economy ??= new EconomyWorld(this.renderer, this.controller, this.input, {
        initialCollected: this.options.initialEconomyCollected,
        initialActivities: this.options.initialEconomyActivities,
        initialState: this.options.initialEconomyState,
        initialPlayerPose: this.options.initialEconomyPlayerPose,
        onProgress: state => {
          this.options.initialEconomyCollected = state.collected
          this.options.initialEconomyActivities = state.activities
          this.options.initialEconomyState = state.state
          this.options.initialEconomyPlayerPose = state.playerPose
          this.options.onEconomyProgress?.(state)
        },
      })
      await this.economy.ready
      this.archive.detachPlayer()
      this.economy.attachPlayer()
      this.activeWorld = 'economy'
      this.renderer.invalidateShadows?.()
      this.emitTransition('fade-in', 'economy')
      this.emitTransition('complete', 'economy')
    } catch (error) {
      const failedEconomy = this.economy
      this.economy = undefined
      try {
        failedEconomy?.dispose()
        this.recoverPlayer('archive', this.archive.getSpawn().position, this.archive.getSpawn().yaw)
      } catch (recoveryError) {
        console.error('Unable to recover Archive Hall after ECONOMY failure.', recoveryError)
      }
      this.emitTransition('error', 'archive')
      console.error('Unable to initialize ECONOMY; restored Archive Hall.', error)
    } finally {
      this.setInputLocked(false)
      this.transitioning = false
    }
  }

  private async returnToArchive(): Promise<void> {
    this.transitioning = true
    this.input.unlockPointer()
    this.setInputLocked(true)
    const sourceWorld: 'land' | 'economy' = this.activeWorld === 'land' ? 'land' : 'economy'
    const source = sourceWorld === 'land' ? this.land : this.economy
    const sourcePosition = this.controller.player.position.clone()
    const sourceYaw = this.controller.playerYaw
    try {
      this.emitTransition('opening', 'archive')
      if (source) await source.waitForReturnGatewayOpen()
      this.emitTransition('fade-out', 'archive')
      source?.detachPlayer()
      this.archive.attachPlayer()
      const position = sourceWorld === 'land'
        ? new THREE.Vector3(-15.3, 0, -10.9)
        : new THREE.Vector3(0, 0, -10.9)
      this.controller.setPose(position, Math.PI)
      this.activeWorld = 'archive'
      this.renderer.invalidateShadows?.()
      if (sourceWorld === 'land' && this.land?.isEvidenceCollected(LAND_EVIDENCE_ID) && !this.archive.isMissingRecordRestored) {
        this.archive.restoreMissingRecord?.(true)
        this.options.onArchiveRecordRestored?.()
      }
      this.emitTransition('fade-in', 'archive')
      this.emitTransition('complete', 'archive')
    } catch (error) {
      try {
        this.recoverPlayer(sourceWorld, sourcePosition, sourceYaw)
      } catch (recoveryError) {
        try {
          this.recoverPlayer('archive', this.archive.getSpawn().position, this.archive.getSpawn().yaw)
        } catch (archiveRecoveryError) {
          console.error('Unable to recover world transition state.', archiveRecoveryError)
        }
        console.error('Unable to restore the source world after return failure.', recoveryError)
      }
      this.emitTransition('error', sourceWorld)
      console.error('Unable to return to Archive Hall; restored a playable world.', error)
    } finally {
      this.setInputLocked(false)
      this.transitioning = false
    }
  }

  private emitTransition(phase: TransitionPhase, world: TransitionWorld): void {
    try {
      this.onTransition?.(phase, world)
    } catch (error) {
      console.error('Transition UI callback failed.', error)
    }
  }

  private recoverPlayer(preferred: TransitionWorld, position?: THREE.Vector3, yaw?: number): void {
    const player = this.controller.player
    const attach = (world: TransitionWorld) => {
      if (world === 'archive') this.archive.attachPlayer()
      else if (world === 'land' && this.land) this.land.attachPlayer()
      else if (world === 'economy' && this.economy) this.economy.attachPlayer()
      else throw new Error(`World ${world} is unavailable during transition recovery.`)
    }
    try {
      attach(preferred)
    } catch (error) {
      console.error(`Unable to attach preferred ${preferred} recovery world.`, error)
      attach('archive')
    }
    if (player.parent === this.land?.scene) this.activeWorld = 'land'
    else if (player.parent === this.economy?.scene) this.activeWorld = 'economy'
    else if (player.parent === this.archive.scene) this.activeWorld = 'archive'
    else {
      this.archive.attachPlayer()
      if (player.parent !== this.archive.scene) throw new Error('Shared player could not be attached to a recovery world.')
      this.activeWorld = 'archive'
    }
    if (position && yaw !== undefined) {
      try { this.controller.setPose(position, yaw) }
      catch (error) { console.error('Unable to restore player pose; retaining the confirmed world attachment.', error) }
    }
    this.renderer.invalidateShadows?.()
  }

  private emptyHud(world: 'land' | 'economy'): WorldHudState {
    return {
      world,
      identity: world === 'land' ? 'الأرض / THE LAND' : 'الاقتصاد / ECONOMY',
      zone: 'جارٍ التجهيز',
      progress: 0,
      total: 0,
      collected: [],
      archiveControls: false,
    }
  }
}
