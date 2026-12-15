import * as THREE from 'three'
import type { AmbienceMode } from '../../engine/audio'
import type { Input } from '../../engine/input'
import type { Renderer } from '../../engine/renderer'
import { ArchiveScene } from '../archive'
import { ECONOMY_EVIDENCE, EconomyWorld } from './economy'
import { ECONOMY_ACTIVITY_IDS, type EconomyActivityId } from './economy-types'
import type { EconomyActivityState, EconomyPlayerPose, EconomyProgressSnapshot } from './economy'
import { KINGDOM_EVIDENCE, KingdomWorld } from './kingdom'
import type { KingdomActivityId, KingdomProgress } from './kingdom-types'
import { LAND_EVIDENCE, LAND_EVIDENCE_ID, LAND_CLUES, LandWorld } from './land'
import type { ScaleMood } from './land/afterlife'
import type { JudgmentFocus } from './land/types'
import type { ExplorerController } from './explorer-controller'
import type { WorldEvidenceRecord, WorldHudState, WorldId, WorldInteraction } from './types'

export type TransitionPhase = 'opening' | 'fade-out' | 'loading' | 'fade-in' | 'complete' | 'error'
type TransitionWorld = 'archive' | 'land' | 'economy' | 'kingdom'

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
  onEconomyProgress?: (snapshot: EconomyProgressSnapshot) => void
  initialKingdomProgress?: KingdomProgress
  onKingdomProgress?: (snapshot: KingdomProgress) => void
}

export class WorldManager {
  private activeWorld: WorldId = 'archive'
  private land?: LandWorld
  private economy?: EconomyWorld
  private kingdom?: KingdomWorld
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
    this.archive.setKingdomGatewayUnlocked(this.isEconomyProgressComplete())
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
    else if (this.activeWorld === 'kingdom') this.kingdom?.step(dt)
    if (this.activeWorld !== 'archive') this.archive.updateExplorerAnimation(dt)
  }

  render(): void {
    if (this.activeWorld === 'archive') this.archive.render()
    else if (this.activeWorld === 'land') this.land?.render()
    else if (this.activeWorld === 'economy') this.economy?.render()
    else if (this.activeWorld === 'kingdom') this.kingdom?.render()
  }

  getHudState(): WorldHudState {
    if (this.activeWorld === 'archive') {
      return { ...this.archive.getHudState(), economyPortalOpen: this.archive.isEconomyPortalTraversable?.() ?? this.archive.economyGatewayIsOpen,
        kingdomPortalOpen: this.archive.isKingdomPortalTraversable(), collected: this.archive.collectedIds, notebookEntries: this.getWorldNotebookEntries() }
    }
    if (this.activeWorld === 'land') {
      return { ...(this.land?.getHudState() ?? this.emptyHud('land')), collected: this.getActiveWorldCollected('land'),
        notebookEntries: this.getWorldNotebookEntries() }
    }
    if (this.activeWorld === 'economy') return { ...(this.economy?.getHudState() ?? this.emptyHud('economy')), collected: this.getActiveWorldCollected('economy'), notebookEntries: this.getWorldNotebookEntries() }
    return { ...(this.kingdom?.getHudState() ?? this.emptyHud('kingdom')), collected: this.getActiveWorldCollected('kingdom'), notebookEntries: this.getWorldNotebookEntries() }
  }

  private getActiveWorldCollected(world: 'land' | 'economy' | 'kingdom'): string[] {
    if (world === 'land') return [...new Set([...(this.options.initialLandCollected ?? []), ...(this.land?.getHudState().collected ?? [])])]
    if (world === 'economy') return [...new Set([...(this.options.initialEconomyCollected ?? []), ...(this.economy?.getHudState().collected ?? [])])]
    return [...new Set([...(this.options.initialKingdomProgress?.collected ?? []), ...(this.kingdom?.getHudState().collected ?? [])])]
  }

  private isEconomyProgressComplete(snapshot?: EconomyProgressSnapshot): boolean {
    const activities = snapshot?.activities ?? this.options.initialEconomyActivities ?? []
    const collected = snapshot?.collected ?? this.options.initialEconomyCollected ?? []
    return ECONOMY_ACTIVITY_IDS.every(id => activities.includes(id))
      && ECONOMY_EVIDENCE.every(record => collected.includes(record.id))
  }

  consumeInteraction(): WorldInteraction | undefined {
    if (this.transitioning) return undefined
    if (this.activeWorld === 'archive') return this.archive.consumeWorldInteraction()
    if (this.activeWorld === 'land') return this.land?.consumeInteraction()
    if (this.activeWorld === 'economy') return this.economy?.consumeInteraction()
    return this.kingdom?.consumeInteraction()
  }

  getEvidence(id: string): WorldEvidenceRecord | undefined {
    return this.archive.getEvidence(id as Parameters<ArchiveScene['getEvidence']>[0])
      ?? (LAND_EVIDENCE.id === id ? LAND_EVIDENCE : undefined)
      ?? LAND_CLUES.find(record => record.id === id)
      ?? ECONOMY_EVIDENCE.find(record => record.id === id)
      ?? KINGDOM_EVIDENCE.find(record => record.id === id)
      ?? this.land?.getEvidence(id)
      ?? this.economy?.getEvidence(id)
      ?? this.kingdom?.getEvidence(id)
  }

  isEvidenceCollected(id: string): boolean {
    if (this.archive.isEvidenceCollected(id as Parameters<ArchiveScene['isEvidenceCollected']>[0])) return true
    if ((this.options.initialLandCollected ?? []).includes(id) || (this.options.initialLandClues ?? []).includes(id)) return true
    if (this.land?.isEvidenceCollected(id)) return true
    if ((this.options.initialEconomyCollected ?? []).includes(id) || (this.economy?.isEvidenceCollected(id) ?? false)) return true
    return (this.options.initialKingdomProgress?.collected ?? []).includes(id as never) || (this.kingdom?.isEvidenceCollected(id) ?? false)
  }

  getCollectedEvidenceIds(): string[] {
    return [...new Set([
      ...this.archive.collectedIds,
      ...(this.options.initialLandCollected ?? []),
      ...(this.options.initialLandClues ?? []),
      ...(this.land?.getHudState().collected ?? []),
      ...(this.land?.getHudState().clues ?? []),
      ...(this.options.initialEconomyCollected ?? []),
      ...(this.economy?.getHudState().collected ?? []),
      ...(this.options.initialKingdomProgress?.collected ?? []),
      ...(this.kingdom?.getHudState().collected ?? []),
    ])]
  }

  private getWorldNotebookEntries(): WorldEvidenceRecord[] {
    const ids = new Set([
      ...(this.options.initialLandCollected ?? []), ...(this.options.initialLandClues ?? []),
      ...(this.land?.getHudState().collected ?? []), ...(this.land?.getHudState().clues ?? []),
      ...(this.options.initialEconomyCollected ?? []), ...(this.economy?.getHudState().collected ?? []),
      ...(this.options.initialKingdomProgress?.collected ?? []), ...(this.kingdom?.getHudState().collected ?? []),
    ])
    return [LAND_EVIDENCE, ...LAND_CLUES, ...ECONOMY_EVIDENCE, ...KINGDOM_EVIDENCE].filter(record => ids.has(record.id))
  }

  collectEvidence(id: string): boolean {
    if (this.activeWorld === 'archive') return this.archive.collectEvidence(id as Parameters<ArchiveScene['collectEvidence']>[0])
    if (this.activeWorld === 'land') return this.land?.collectEvidence(id) ?? false
    if (this.activeWorld === 'economy') return this.economy?.collectEvidence(id) ?? false
    return this.kingdom?.collectEvidence(id) ?? false
  }

  completeActivity(id: EconomyActivityId): boolean {
    return this.activeWorld === 'economy' ? this.economy?.completeActivity(id) ?? false : false
  }

  completeKingdomActivity(id: KingdomActivityId): boolean {
    if (this.activeWorld !== 'kingdom') return false
    return this.kingdom?.completeActivity(id) ?? false
  }

  applyJudgmentResult(passed: boolean): void { this.land?.applyJudgmentResult(passed) }
  setJudgmentScaleMood(mood: ScaleMood): void { this.land?.setJudgmentScaleMood(mood) }
  setJudgmentFocus(focus: JudgmentFocus | null): void { this.land?.setJudgmentFocus(focus) }
  toggleCameraMode() { return this.controller.toggleCameraMode() }

  setInputLocked(locked: boolean): void {
    this.controller.setInputLocked(locked)
    this.archive.setInputLocked(locked)
    this.land?.setInputLocked(locked)
    this.economy?.setInputLocked(locked)
    this.kingdom?.setInputLocked(locked)
  }

  refreshQualitySettings(): void {
    this.archive.refreshQualitySettings()
    this.land?.refreshQualitySettings()
    this.economy?.refreshQualitySettings()
    this.kingdom?.refreshQualitySettings()
  }

  resetProgress(): boolean {
    if (this.transitioning) return false
    this.setInputLocked(true)
    if (this.activeWorld === 'land') this.land?.detachPlayer()
    if (this.activeWorld === 'economy') this.economy?.detachPlayer()
    if (this.activeWorld === 'kingdom') this.kingdom?.detachPlayer()
    if (this.activeWorld !== 'archive') this.archive.attachPlayer()
    this.activeWorld = 'archive'
    this.archive.resetProgress()
    this.archive.setEconomyGatewayUnlocked(false)
    this.archive.setKingdomGatewayUnlocked(false)
    this.land?.dispose()
    this.economy?.dispose()
    this.kingdom?.dispose()
    this.land = undefined
    this.economy = undefined
    this.kingdom = undefined
    this.options.initialLandCollected = []
    this.options.initialLandClues = []
    this.options.initialJudgmentPassed = false
    this.options.initialEconomyCollected = []
    this.options.initialEconomyActivities = []
    this.options.initialEconomyState = undefined
    this.options.initialEconomyPlayerPose = undefined
    this.options.initialKingdomProgress = { activities: [], collected: [] }
    this.options.onLandProgress?.([])
    this.options.onLandStateChange?.({ collected: [], clues: [], judgmentPassed: false })
    this.options.onKingdomProgress?.({ activities: [], collected: [] })
    this.controller.setPose(this.archive.getSpawn().position, this.archive.getSpawn().yaw)
    this.setInputLocked(false)
    return true
  }

  async request(interaction: WorldInteraction): Promise<void> {
    if (this.transitioning) return
    if (interaction.type === 'economy-activity') { this.completeActivity(interaction.activityId); return }
    if (interaction.type === 'kingdom-activity') { this.completeKingdomActivity(interaction.activityId); return }
    if (interaction.type === 'enter-world' && interaction.worldId === 'land' && this.activeWorld === 'archive' && this.archive.progressComplete) return this.enterLand()
    if (interaction.type === 'enter-world' && interaction.worldId === 'economy' && this.activeWorld === 'archive' && (this.archive.isEconomyPortalTraversable?.() ?? this.archive.economyGatewayIsOpen)) return this.enterEconomy()
    if (interaction.type === 'enter-world' && interaction.worldId === 'kingdom' && this.activeWorld === 'archive' && this.archive.isKingdomPortalTraversable()) return this.enterKingdom()
    if (interaction.type === 'return-to-archive' && (this.activeWorld === 'land' || this.activeWorld === 'economy' || this.activeWorld === 'kingdom')) return this.returnToArchive()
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
        onProgress: collected => {
          this.options.initialLandCollected = collected
          this.archive.setEconomyGatewayUnlocked(collected.includes(LAND_EVIDENCE_ID))
          this.options.onLandProgress?.(collected)
        },
        onStateChange: state => {
          this.options.initialLandCollected = state.collected
          this.options.initialLandClues = state.clues
          this.options.initialJudgmentPassed = state.judgmentPassed
          this.archive.setEconomyGatewayUnlocked(state.collected.includes(LAND_EVIDENCE_ID))
          this.options.onLandStateChange?.(state)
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
        try { this.recoverPlayer('archive') }
        catch (archiveRecoveryError) { console.error('Unable to recover Archive Hall after LAND failure.', archiveRecoveryError) }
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
      const economyAlreadyCreated = this.economy !== undefined
      this.economy ??= new EconomyWorld(this.renderer, this.controller, this.input, {
        initialCollected: this.options.initialEconomyCollected,
        initialActivities: this.options.initialEconomyActivities,
        initialState: this.options.initialEconomyState,
        initialPlayerPose: this.options.initialEconomyPlayerPose,
        onProgress: snapshot => {
          this.options.initialEconomyCollected = snapshot.collected
          this.options.initialEconomyActivities = snapshot.activities
          this.options.initialEconomyState = snapshot.state
          this.options.initialEconomyPlayerPose = snapshot.playerPose
          this.archive.setKingdomGatewayUnlocked(this.isEconomyProgressComplete(snapshot))
          this.options.onEconomyProgress?.(snapshot)
        },
      })
      await this.economy.ready
      this.archive.detachPlayer()
      this.economy.attachPlayer()
      if (this.options.initialEconomyPlayerPose) {
        const pose = this.options.initialEconomyPlayerPose
        this.controller.setPose(new THREE.Vector3(pose.x, pose.y, pose.z), pose.yaw)
      } else if (economyAlreadyCreated) {
        const spawn = this.economy.getSpawn()
        this.controller.setPose(spawn.position, spawn.yaw)
      }
      this.activeWorld = 'economy'
      this.emitTransition('fade-in', 'economy')
      this.emitTransition('complete', 'economy')
    } catch (error) {
      this.economy?.dispose()
      this.economy = undefined
      this.recoverPlayer('archive')
      this.emitTransition('error', 'archive')
      console.error('Unable to initialize ECONOMY; restored Archive Hall.', error)
    } finally {
      this.setInputLocked(false)
      this.transitioning = false
    }
  }

  private async enterKingdom(): Promise<void> {
    this.transitioning = true
    this.input.unlockPointer()
    this.setInputLocked(true)
    try {
      this.archive.setKingdomGatewayUnlocked(true)
      this.emitTransition('opening', 'kingdom')
      await new Promise<void>(resolve => window.setTimeout(resolve, 1050))
      this.emitTransition('fade-out', 'kingdom')
      this.emitTransition('loading', 'kingdom')
      this.kingdom ??= new KingdomWorld(this.renderer, this.controller, this.input, {
        initialActivities: this.options.initialKingdomProgress?.activities,
        initialCollected: this.options.initialKingdomProgress?.collected,
        onProgress: snapshot => {
          this.options.initialKingdomProgress = snapshot
          this.options.onKingdomProgress?.(snapshot)
        },
      })
      await this.kingdom.ready
      this.archive.detachPlayer()
      this.kingdom.attachPlayer()
      const spawn = this.kingdom.getSpawn()
      this.controller.setPose(spawn.position, spawn.yaw)
      this.activeWorld = 'kingdom'
      this.renderer.invalidateShadows?.()
      this.emitTransition('fade-in', 'kingdom')
      this.emitTransition('complete', 'kingdom')
    } catch (error) {
      const failedKingdom = this.kingdom
      this.kingdom = undefined
      try {
        failedKingdom?.dispose()
        this.recoverPlayer('archive', this.archive.getSpawn().position, this.archive.getSpawn().yaw)
      } catch (recoveryError) {
        try { this.recoverPlayer('archive') }
        catch (archiveRecoveryError) { console.error('Unable to recover Archive Hall after Kingdom failure.', archiveRecoveryError) }
        console.error('Unable to complete Kingdom-entry recovery.', recoveryError)
      }
      this.emitTransition('error', 'archive')
      console.error('Unable to initialize KINGDOM; restored Archive Hall.', error)
    } finally {
      this.setInputLocked(false)
      this.transitioning = false
    }
  }

  private async returnToArchive(): Promise<void> {
    this.transitioning = true
    this.input.unlockPointer()
    this.setInputLocked(true)
    const source: 'land' | 'economy' | 'kingdom' = this.activeWorld === 'land' ? 'land' : this.activeWorld === 'economy' ? 'economy' : 'kingdom'
    const sourceWorld = source === 'land' ? this.land : source === 'economy' ? this.economy : this.kingdom
    const sourcePosition = this.controller.player.position.clone()
    const sourceYaw = this.controller.playerYaw
    try {
      this.emitTransition('opening', 'archive')
      if (sourceWorld && 'waitForReturnGatewayOpen' in sourceWorld) await sourceWorld.waitForReturnGatewayOpen()
      if (source === 'economy') this.economy?.saveProgress()
      this.emitTransition('fade-out', 'archive')
      sourceWorld?.detachPlayer()
      this.archive.attachPlayer()
      const position = source === 'land'
        ? this.archive.getSpawn().position.clone().set(-15.3, 0, -10.9)
        : source === 'economy'
          ? this.archive.getSpawn().position.clone().set(0, 0, -10.9)
          : this.archive.getSpawn().position.clone().set(15.3, 0, -10.9)
      this.controller.setPose(position, Math.PI)
      this.activeWorld = 'archive'
      this.renderer.invalidateShadows?.()
      if (source === 'land' && this.land?.isEvidenceCollected(LAND_EVIDENCE_ID) && !this.archive.isMissingRecordRestored) {
        this.archive.restoreMissingRecord?.(true)
        this.options.onArchiveRecordRestored?.()
      }
      this.emitTransition('fade-in', 'archive')
      this.emitTransition('complete', 'archive')
    } catch (error) {
      try { this.recoverPlayer(source, sourcePosition, sourceYaw) }
      catch (recoveryError) {
        try { this.recoverPlayer('archive', this.archive.getSpawn().position, this.archive.getSpawn().yaw) }
        catch (archiveRecoveryError) { console.error('Unable to recover world transition state.', archiveRecoveryError) }
        console.error('Unable to restore source world after return failure.', recoveryError)
      }
      this.emitTransition('error', this.activeWorld === 'land' ? 'land' : this.activeWorld === 'economy' ? 'economy' : this.activeWorld === 'kingdom' ? 'kingdom' : 'archive')
      console.error('Unable to return to Archive Hall; restored a playable world.', error)
    } finally {
      this.setInputLocked(false)
      this.transitioning = false
    }
  }

  private emitTransition(phase: TransitionPhase, world: TransitionWorld): void {
    try { this.onTransition?.(phase, world) }
    catch (error) { console.error('Transition UI callback failed.', error) }
  }

  private recoverPlayer(preferred: TransitionWorld, position?: THREE.Vector3, yaw?: number): void {
    const player = this.controller.player
    const attach = (world: TransitionWorld) => {
      if (world === 'archive') this.archive.attachPlayer()
      else if (world === 'land' && this.land) this.land.attachPlayer()
      else if (world === 'economy' && this.economy) this.economy.attachPlayer()
      else if (world === 'kingdom' && this.kingdom) this.kingdom.attachPlayer()
      else throw new Error('Recovery world unavailable.')
    }
    try { attach(preferred) }
    catch (error) { console.error('Unable to attach preferred recovery world.', error); attach('archive') }
    if (player.parent === this.archive.scene) this.activeWorld = 'archive'
    else if (player.parent === this.land?.scene) this.activeWorld = 'land'
    else if (player.parent === this.economy?.scene) this.activeWorld = 'economy'
    else if (player.parent === this.kingdom?.scene) this.activeWorld = 'kingdom'
    else { attach('archive'); this.activeWorld = 'archive' }
    if (position && yaw !== undefined) {
      try { this.controller.setPose(position, yaw) }
      catch (error) { console.error('Unable to restore player pose; retaining confirmed world attachment.', error) }
    }
    this.renderer.invalidateShadows?.()
  }

  private emptyHud(world: 'land' | 'economy' | 'kingdom'): WorldHudState {
    const identity = world === 'land' ? 'الأرض / THE LAND' : world === 'economy' ? 'الاقتصاد / ECONOMY' : 'المملكة / KINGDOM'
    return { world, identity, zone: 'جارٍ التجهيز', progress: 0, total: 0, collected: [], archiveControls: false }
  }
}
