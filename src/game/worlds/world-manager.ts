import * as THREE from 'three'
import type { AmbienceMode } from '../../engine/audio'
import type { Input } from '../../engine/input'
import type { Renderer } from '../../engine/renderer'
import { ArchiveScene } from '../archive'
import { ARCHIVE_RETURN_SPAWN } from '../archive/types'
import { ECONOMY_EVIDENCE, ECONOMY_SPAWN, EconomyWorld } from './economy'
import { KINGDOM_EVIDENCE, KINGDOM_SPAWN, KingdomWorld } from './kingdom'
import { KINGDOM_MISSION_IDS, type KingdomMissionId, type KingdomProgressState, type KingdomPlayerPose, type KingdomProgressSnapshot } from './kingdom-types'
import { ECONOMY_ACTIVITY_IDS, type EconomyActivityId } from './economy-types'
import type { EconomyActivityState, EconomyPlayerPose, EconomyProgressSnapshot } from './economy'
import { LAND_EVIDENCE, LAND_EVIDENCE_ID, LAND_CLUES, LandWorld, type LandPlayerPose } from './land'
import type { ScaleMood } from './land/afterlife'
import { evaluateJudgmentVerdict, type JudgmentVerdict } from './land/judgment-verdict'
import type { JudgmentAnswer, JudgmentAnswers, JudgmentFocus } from './land/types'
import type { ExplorerController } from './explorer-controller'
import type { WorldEvidenceRecord, WorldHudState, WorldId, WorldInteraction } from './types'

export type TransitionPhase = 'opening' | 'fade-out' | 'loading' | 'fade-in' | 'complete' | 'error'
type TransitionWorld = 'archive' | 'land' | 'economy' | 'kingdom'
export type DiscoveryCategory = 'archive' | 'land' | 'economy' | 'kingdom'

export type WorldManagerOptions = {
  initialLandCollected?: string[]
  initialLandClues?: string[]
  initialJudgmentPassed?: boolean
  initialLandJudgmentAnswers?: JudgmentAnswers
  initialLandMissionComplete?: boolean
  initialLandPlayerPose?: LandPlayerPose
  onLandProgress?: (collected: string[]) => void
  onLandStateChange?: (state: {
    collected: string[]
    clues: string[]
    judgmentPassed: boolean
    judgmentAnswers: JudgmentAnswers
    missionComplete: boolean
    playerPose?: LandPlayerPose
  }) => void
  onArchiveRecordRestored?: () => void
  initialEconomyCollected?: string[]
  initialEconomyActivities?: EconomyActivityId[]
  initialEconomyState?: Partial<EconomyActivityState>
  initialEconomyPlayerPose?: EconomyPlayerPose
  onEconomyProgress?: (snapshot: EconomyProgressSnapshot) => void
  initialKingdomMissions?: KingdomMissionId[]
  initialKingdomState?: Partial<KingdomProgressState>
  initialKingdomPlayerPose?: KingdomPlayerPose
  onKingdomProgress?: (snapshot: KingdomProgressSnapshot) => void
  onCategoryDiscoveriesCleared?: (category: DiscoveryCategory) => void
  canReplayWorld?: (world: 'economy' | 'kingdom' | 'land') => boolean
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
  ) { this.controller = archive.getController() }

  get activeWorldId(): WorldId { return this.activeWorld }
  get isTransitioning(): boolean { return this.transitioning }
  get activeCamera() { return this.controller.camera }
  get controllerRef(): ExplorerController { return this.controller }

  getAudioMode(): AmbienceMode {
    if (this.activeWorld === 'archive') return 'archive'
    if (this.activeWorld === 'economy') return 'reeds'
    if (this.activeWorld === 'kingdom') return 'desert'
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
      return { ...this.archive.getHudState(), economyPortalOpen: this.archive.isEconomyPortalTraversable?.() ?? this.archive.economyGatewayIsOpen, kingdomPortalOpen: this.archive.isKingdomPortalTraversable?.() ?? this.archive.kingdomGatewayIsOpen,
        collected: this.archive.collectedIds, notebookEntries: this.getWorldNotebookEntries() }
    }
    if (this.activeWorld === 'land') {
      return { ...(this.land?.getHudState() ?? this.emptyHud('land')), collected: this.getActiveWorldCollected('land'),
        notebookEntries: this.getWorldNotebookEntries() }
    }
    if (this.activeWorld === 'kingdom') return { ...(this.kingdom?.getHudState() ?? this.emptyHud('kingdom')), collected: this.kingdom?.getHudState().collected ?? [], notebookEntries: this.getWorldNotebookEntries() }
    return { ...(this.economy?.getHudState() ?? this.emptyHud('economy')), collected: this.getActiveWorldCollected('economy'),
      notebookEntries: this.getWorldNotebookEntries() }
  }

  private getActiveWorldCollected(world: 'land' | 'economy'): string[] {
    if (world === 'land') return [...new Set([...(this.options.initialLandCollected ?? []), ...(this.land?.getHudState().collected ?? [])])]
    return [...new Set([...(this.options.initialEconomyCollected ?? []), ...(this.economy?.getHudState().collected ?? [])])]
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
      ?? this.kingdom?.getEvidence(id)
      ?? this.land?.getEvidence(id)
      ?? this.economy?.getEvidence(id)
  }

  isEvidenceCollected(id: string): boolean {
    if (this.archive.isEvidenceCollected(id as Parameters<ArchiveScene['isEvidenceCollected']>[0])) return true
    if ((this.options.initialLandCollected ?? []).includes(id) || (this.options.initialLandClues ?? []).includes(id)) return true
    if (this.land?.isEvidenceCollected(id)) return true
    if (id === KINGDOM_EVIDENCE.id && this.options.initialKingdomState?.unfinishedRecordCollected) return true
    return (this.options.initialEconomyCollected ?? []).includes(id) || (this.economy?.isEvidenceCollected(id) ?? false) || (this.kingdom?.isEvidenceCollected(id) ?? false)
  }

  getCollectedEvidenceIds(): string[] {
    return [...new Set([
      ...this.archive.collectedIds,
      ...(this.options.initialEconomyCollected ?? []),
      ...(this.economy?.getHudState().collected ?? []),
      ...(this.options.initialKingdomState?.unfinishedRecordCollected ? [KINGDOM_EVIDENCE.id] : []),
      ...(this.kingdom?.getHudState().collected ?? []),
      ...(this.options.initialLandClues ?? []),
      ...(this.options.initialLandCollected ?? []),
      ...(this.land?.getHudState().clues ?? []),
      ...(this.land?.getHudState().collected ?? []),
    ])]
  }

  private getWorldNotebookEntries(): WorldEvidenceRecord[] {
    const ids = new Set([
      ...(this.options.initialEconomyCollected ?? []), ...(this.economy?.getHudState().collected ?? []),
      ...(this.options.initialKingdomState?.unfinishedRecordCollected ? [KINGDOM_EVIDENCE.id] : []),
      ...(this.kingdom?.getHudState().collected ?? []),
      ...(this.options.initialLandClues ?? []), ...(this.options.initialLandCollected ?? []),
      ...(this.land?.getHudState().clues ?? []), ...(this.land?.getHudState().collected ?? []),
    ])
    return [...ECONOMY_EVIDENCE, KINGDOM_EVIDENCE, ...LAND_CLUES, LAND_EVIDENCE].filter(record => ids.has(record.id))
  }

  collectEvidence(id: string): boolean {
    if (this.activeWorld === 'archive') return this.archive.collectEvidence(id as Parameters<ArchiveScene['collectEvidence']>[0])
    if (this.activeWorld === 'land') return this.land?.collectEvidence(id) ?? false
    if (this.activeWorld === 'economy') return this.economy?.collectEvidence(id) ?? false
    return this.kingdom?.collectEvidence(id) ?? false
  }

  waitForPapyrusCollectionAnimation(): Promise<void> {
    if (this.activeWorld !== 'land') return Promise.resolve()
    return this.land?.waitForPapyrusCollectionAnimation() ?? Promise.resolve()
  }

  waitForKingdomPaletteCollectionAnimation(): Promise<void> {
    if (this.activeWorld !== 'kingdom') return Promise.resolve()
    return this.kingdom?.waitForPalettePieceCollectionAnimation() ?? Promise.resolve()
  }

  completeActivity(id: EconomyActivityId): boolean {
    return this.activeWorld === 'economy' ? this.economy?.completeActivity(id) ?? false : false
  }

  getJudgmentAnswers(): JudgmentAnswers {
    return this.land?.getJudgmentAnswers() ?? { ...(this.options.initialLandJudgmentAnswers ?? {}) }
  }
  recordJudgmentAnswer(stageId: string, optionId: string): JudgmentAnswer | undefined {
    return this.land?.recordJudgmentAnswer(stageId, optionId)
  }
  getJudgmentVerdict(): JudgmentVerdict {
    return this.land?.getJudgmentVerdict() ?? evaluateJudgmentVerdict(this.options.initialLandJudgmentAnswers ?? {})
  }
  completeJudgment(): boolean { return this.land?.completeJudgment() ?? false }
  applyJudgmentResult(passed: boolean): void { this.land?.applyJudgmentResult(passed) }
  retryJudgment(): boolean { return this.land?.retryJudgment() ?? false }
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

  clearCategoryDiscoveries(category: DiscoveryCategory): boolean {
    if (this.transitioning) return false
    if (category === 'archive') {
      this.archive.clearDiscoveries?.()
      this.options.onCategoryDiscoveriesCleared?.(category)
      return true
    }
    return this.resetWorldForReplay(category)
  }

  resetProgress(): boolean {
    if (this.transitioning) return false
    const previousWorld = this.activeWorld
    const previousPosition = this.controller.player.position.clone()
    const previousYaw = this.controller.playerYaw
    this.setInputLocked(true)
    try {
      // Complete the player handoff before clearing any progress, so a failed reset is retryable.
      try {
        if (previousWorld === 'land') this.land?.detachPlayer()
        if (previousWorld === 'economy') this.economy?.detachPlayer()
        if (previousWorld === 'kingdom') this.kingdom?.detachPlayer()
        if (previousWorld !== 'archive') this.archive.attachPlayer()
        const spawn = this.archive.getSpawn()
        this.controller.setPose(spawn.position, spawn.yaw)
        this.activeWorld = 'archive'
      } catch (error) {
        try {
          this.recoverPlayer(previousWorld, previousPosition, previousYaw)
        } catch (recoveryError) {
          try {
            const spawn = this.archive.getSpawn()
            this.recoverPlayer('archive', spawn.position, spawn.yaw)
          } catch (archiveRecoveryError) {
            console.error('Unable to recover after full progress reset failed.', archiveRecoveryError)
          }
          console.error('Unable to restore the previous world after full progress reset failed.', recoveryError)
        }
        console.error('Unable to begin full progress reset; existing progress was preserved.', error)
        return false
      }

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
      this.options.initialLandJudgmentAnswers = {}
      this.options.initialLandMissionComplete = false
      this.options.initialLandPlayerPose = undefined
      this.options.initialEconomyCollected = []
      this.options.initialEconomyActivities = []
      this.options.initialEconomyState = undefined
      this.options.initialEconomyPlayerPose = undefined
      this.options.initialKingdomMissions = []
      this.options.initialKingdomState = undefined
      this.options.initialKingdomPlayerPose = undefined
      this.options.onLandProgress?.([])
      this.options.onLandStateChange?.({
        collected: [],
        clues: [],
        judgmentPassed: false,
        judgmentAnswers: {},
        missionComplete: false,
        playerPose: undefined,
      })
      return true
    } finally {
      this.setInputLocked(false)
    }
  }

  async request(interaction: WorldInteraction): Promise<void> {
    if (this.transitioning) return
    if (interaction.type === 'economy-activity') { this.completeActivity(interaction.activityId); return }
    const landOpen = Boolean(this.archive.landGatewayIsOpen ?? this.archive.progressComplete)
    if (interaction.type === 'enter-world' && interaction.worldId === 'land' && this.activeWorld === 'archive' && landOpen) return this.enterLand()
    if (interaction.type === 'enter-world' && interaction.worldId === 'economy' && this.activeWorld === 'archive' && (this.archive.isEconomyPortalTraversable?.() ?? this.archive.economyGatewayIsOpen)) return this.enterEconomy()
    if (interaction.type === 'enter-world' && interaction.worldId === 'kingdom' && this.activeWorld === 'archive' && (this.archive.isKingdomPortalTraversable?.() ?? this.archive.kingdomGatewayIsOpen)) return this.enterKingdom()
    if (interaction.type === 'kingdom-dialogue' && this.activeWorld === 'kingdom') return
    if (interaction.type === 'return-to-archive' && (this.activeWorld === 'land' || this.activeWorld === 'economy' || this.activeWorld === 'kingdom')) return this.returnToArchive(Boolean(interaction.immediate))
  }

  private isEconomyWorldComplete(): boolean {
    if (this.economy) return this.economy.isWorldComplete()
    const acts = new Set(this.options.initialEconomyActivities ?? [])
    const col = new Set(this.options.initialEconomyCollected ?? [])
    return ECONOMY_ACTIVITY_IDS.every(id => acts.has(id)) && ECONOMY_EVIDENCE.every(item => col.has(item.id))
  }

  private isKingdomWorldComplete(): boolean {
    if (this.kingdom) return this.kingdom.isWorldComplete()
    const missions = new Set(this.options.initialKingdomMissions ?? [])
    const state = this.options.initialKingdomState
    return KINGDOM_MISSION_IDS.every(id => missions.has(id))
      && Boolean(state?.unfinishedRecordCollected)
      && Boolean(state?.palettePieceCollected)
  }

  private isLandWorldComplete(): boolean {
    if (this.land) return this.land.isMissionComplete() && this.land.isEvidenceCollected(LAND_EVIDENCE_ID)
    return Boolean(this.options.initialLandMissionComplete)
      && Boolean(this.options.initialLandCollected?.includes(LAND_EVIDENCE_ID))
  }

  resetWorldForReplay(world: 'economy' | 'kingdom' | 'land'): boolean {
    if (this.transitioning) return false
    const wasActive = this.activeWorld === world
    if (wasActive) {
      this.setInputLocked(true)
      const active = world === 'economy' ? this.economy : world === 'kingdom' ? this.kingdom : this.land
      try {
        active?.detachPlayer()
        this.archive.attachPlayer()
        this.activeWorld = 'archive'
        this.controller.setPose(this.archive.getSpawn().position, this.archive.getSpawn().yaw)
      } catch (error) {
        // A failed reset must not strand the player detached or leave every world input-locked.
        try {
          this.recoverPlayer(world)
        } catch (recoveryError) {
          try {
            this.recoverPlayer('archive', this.archive.getSpawn().position, this.archive.getSpawn().yaw)
          } catch (archiveRecoveryError) {
            console.error('Unable to recover after world replay reset failed.', archiveRecoveryError)
          }
          console.error('Unable to restore the active world after replay reset failed.', recoveryError)
        } finally {
          this.setInputLocked(false)
        }
        console.error(`Unable to begin ${world.toUpperCase()} replay reset; kept the current world active.`, error)
        return false
      }
    }
    if (world === 'economy') {
      this.economy?.dispose()
      this.economy = undefined
      this.options.initialEconomyCollected = []
      this.options.initialEconomyActivities = []
      this.options.initialEconomyState = undefined
      this.options.initialEconomyPlayerPose = undefined
      this.options.onEconomyProgress?.({
        collected: [],
        activities: [],
        state: EconomyWorld.createEmptyState(),
        playerPose: { x: ECONOMY_SPAWN.x, y: ECONOMY_SPAWN.y, z: ECONOMY_SPAWN.z, yaw: ECONOMY_SPAWN.yaw },
      })
    } else if (world === 'kingdom') {
      this.kingdom?.dispose()
      this.kingdom = undefined
      this.options.initialKingdomMissions = []
      this.options.initialKingdomState = undefined
      this.options.initialKingdomPlayerPose = undefined
      this.options.onKingdomProgress?.({
        missions: [],
        state: KingdomWorld.createEmptyState(),
        playerPose: { x: KINGDOM_SPAWN.x, y: 0, z: KINGDOM_SPAWN.z, yaw: KINGDOM_SPAWN.yaw },
      })
    } else {
      this.land?.dispose()
      this.land = undefined
      this.options.initialLandCollected = []
      this.options.initialLandClues = []
      this.options.initialJudgmentPassed = false
        this.options.initialLandJudgmentAnswers = {}
      this.options.initialLandMissionComplete = false
      this.options.initialLandPlayerPose = undefined
      this.options.onLandProgress?.([])
      this.options.onLandStateChange?.({
        collected: [],
        clues: [],
        judgmentPassed: false,
          judgmentAnswers: {},
        missionComplete: false,
        playerPose: undefined,
      })
    }
    if (world === 'economy') this.archive.setEconomyGatewayUnlocked(true)
    else if (world === 'kingdom') this.archive.setKingdomGatewayUnlocked(true)
    else this.archive.setLandGatewayUnlocked(true)
    this.options.onCategoryDiscoveriesCleared?.(world)
    if (wasActive) this.setInputLocked(false)
    return true
  }

  private async enterLand(): Promise<void> {
    this.transitioning = true
    this.input.unlockPointer()
    this.input.clear?.()
    this.setInputLocked(true)
    try {
      this.archive.openLandGateway()
      this.emitTransition('opening', 'land')
      await new Promise<void>(resolve => window.setTimeout(resolve, 450))
      this.emitTransition('fade-out', 'land')
      this.emitTransition('loading', 'land')
      if (this.options.canReplayWorld?.('land') && this.isLandWorldComplete()) {
        this.land?.dispose()
        this.land = undefined
        this.options.initialLandCollected = []
        this.options.initialLandClues = []
        this.options.initialJudgmentPassed = false
        this.options.initialLandJudgmentAnswers = {}
        this.options.initialLandMissionComplete = false
        this.options.initialLandPlayerPose = undefined
        this.options.onLandProgress?.([])
        this.options.onLandStateChange?.({
          collected: [],
          clues: [],
          judgmentPassed: false,
          judgmentAnswers: {},
          missionComplete: false,
          playerPose: undefined,
        })
      }
      this.land ??= new LandWorld(this.renderer, this.controller, this.input, {
        initialCollected: this.options.initialLandCollected,
        initialClues: this.options.initialLandClues,
        initialJudgmentPassed: this.options.initialJudgmentPassed,
        initialJudgmentAnswers: this.options.initialLandJudgmentAnswers,
        initialMissionComplete: this.options.initialLandMissionComplete,
        initialPlayerPose: this.options.initialLandPlayerPose,
        onProgress: collected => {
          this.options.initialLandCollected = collected
          this.archive.setEconomyGatewayUnlocked(
            Boolean(this.archive.economyGatewayIsOpen || collected.includes(LAND_EVIDENCE_ID) || this.options.initialLandMissionComplete),
          )
          this.options.onLandProgress?.(collected)
        },
        onStateChange: state => {
          this.options.initialLandCollected = state.collected
          this.options.initialLandClues = state.clues
          this.options.initialJudgmentPassed = state.judgmentPassed
          this.options.initialLandJudgmentAnswers = state.judgmentAnswers
          this.options.initialLandMissionComplete = state.missionComplete
          this.options.initialLandPlayerPose = state.playerPose
          this.archive.setEconomyGatewayUnlocked(
            Boolean(this.archive.economyGatewayIsOpen || state.missionComplete || state.collected.includes(LAND_EVIDENCE_ID)),
          )
          this.options.onLandStateChange?.(state)
        },
      })
      await this.land.ready
      this.archive.detachPlayer()
      this.land.attachPlayer()
      if (this.options.initialLandPlayerPose) {
        const pose = this.options.initialLandPlayerPose
        this.controller.setPose(new THREE.Vector3(pose.x, pose.y, pose.z), pose.yaw)
      } else {
        const spawn = this.land.getSpawn()
        this.controller.setPose(spawn.position, spawn.yaw)
      }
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
      this.input.clear?.()
      this.setInputLocked(false)
      this.transitioning = false
    }
  }

  private async enterEconomy(): Promise<void> {
    this.transitioning = true
    this.input.unlockPointer()
    this.input.clear?.()
    this.setInputLocked(true)
    try {
      this.archive.setEconomyGatewayUnlocked(true)
      this.emitTransition('opening', 'economy')
      await new Promise<void>(resolve => window.setTimeout(resolve, 1050))
      this.emitTransition('fade-out', 'economy')
      this.emitTransition('loading', 'economy')
      if (this.options.canReplayWorld?.('economy') && this.isEconomyWorldComplete()) {
        this.economy?.dispose()
        this.economy = undefined
        this.options.initialEconomyCollected = []
        this.options.initialEconomyActivities = []
        this.options.initialEconomyState = undefined
        this.options.initialEconomyPlayerPose = undefined
        this.options.onEconomyProgress?.({
          collected: [],
          activities: [],
          state: EconomyWorld.createEmptyState(),
          playerPose: { x: ECONOMY_SPAWN.x, y: ECONOMY_SPAWN.y, z: ECONOMY_SPAWN.z, yaw: ECONOMY_SPAWN.yaw },
        })
      }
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
      this.input.clear?.()
      this.setInputLocked(false)
      this.transitioning = false
    }
  }

  private async enterKingdom(): Promise<void> {
    this.transitioning = true
    this.input.unlockPointer()
    this.input.clear?.()
    this.setInputLocked(true)
    try {
      this.emitTransition('opening', 'kingdom')
      await new Promise<void>(resolve => window.setTimeout(resolve, 700))
      this.emitTransition('fade-out', 'kingdom')
      this.emitTransition('loading', 'kingdom')
      if (this.options.canReplayWorld?.('kingdom') && this.isKingdomWorldComplete()) {
        this.kingdom?.dispose()
        this.kingdom = undefined
        this.options.initialKingdomMissions = []
        this.options.initialKingdomState = undefined
        this.options.initialKingdomPlayerPose = undefined
        this.options.onKingdomProgress?.({
          missions: [],
          state: KingdomWorld.createEmptyState(),
          playerPose: { x: KINGDOM_SPAWN.x, y: 0, z: KINGDOM_SPAWN.z, yaw: KINGDOM_SPAWN.yaw },
        })
      }
      const alreadyCreated = this.kingdom !== undefined
      this.kingdom ??= new KingdomWorld(this.renderer, this.controller, this.input, {
        initialMissions: this.options.initialKingdomMissions,
        initialState: this.options.initialKingdomState,
        initialPlayerPose: this.options.initialKingdomPlayerPose,
        onProgress: snapshot => {
          this.options.initialKingdomMissions = snapshot.missions
          this.options.initialKingdomState = snapshot.state
          this.options.initialKingdomPlayerPose = snapshot.playerPose
          this.options.onKingdomProgress?.(snapshot)
        },
      })
      await this.kingdom.ready
      this.archive.detachPlayer(); this.kingdom.attachPlayer()
      if (this.options.initialKingdomPlayerPose) {
        const pose = this.options.initialKingdomPlayerPose
        this.controller.setPose(new THREE.Vector3(pose.x, pose.y, pose.z), pose.yaw)
      } else if (alreadyCreated) {
        const spawn = this.kingdom.getSpawn(); this.controller.setPose(spawn.position, spawn.yaw)
      }
      this.activeWorld = 'kingdom'
      this.renderer.invalidateShadows?.()
      this.emitTransition('fade-in', 'kingdom'); this.emitTransition('complete', 'kingdom')
    } catch (error) {
      this.kingdom?.dispose(); this.kingdom = undefined; this.recoverPlayer('archive'); this.emitTransition('error', 'archive')
      console.error('Unable to initialize KINGDOM; restored Archive Hall.', error)
    } finally { this.input.clear?.(); this.setInputLocked(false); this.transitioning = false }
  }

  private async returnToArchive(immediate = false): Promise<void> {

    this.transitioning = true
    this.input.unlockPointer()
    this.input.clear?.()
    this.setInputLocked(true)
    const source: 'land' | 'economy' | 'kingdom' = this.activeWorld === 'land' ? 'land' : this.activeWorld === 'economy' ? 'economy' : 'kingdom'
    const sourceWorld = source === 'land' ? this.land : source === 'economy' ? this.economy : this.kingdom
    const sourcePosition = this.controller.player.position.clone()
    const sourceYaw = this.controller.playerYaw
    try {
      this.emitTransition('opening', 'archive')
      if (sourceWorld && !immediate) await sourceWorld.waitForReturnGatewayOpen()
      if (source === 'land') {
        this.options.initialLandPlayerPose = { x: sourcePosition.x, y: sourcePosition.y, z: sourcePosition.z, yaw: sourceYaw }
        this.land?.saveProgress()
      } else if (source === 'economy') {
        this.options.initialEconomyPlayerPose = { x: sourcePosition.x, y: sourcePosition.y, z: sourcePosition.z, yaw: sourceYaw }
        this.economy?.saveProgress()
      } else {
        this.options.initialKingdomPlayerPose = { x: sourcePosition.x, y: sourcePosition.y, z: sourcePosition.z, yaw: sourceYaw }
        this.kingdom?.saveProgress()
      }
      this.emitTransition('fade-out', 'archive')
      sourceWorld?.detachPlayer()
      this.archive.attachPlayer()
      const position = new THREE.Vector3(ARCHIVE_RETURN_SPAWN.x, ARCHIVE_RETURN_SPAWN.y, ARCHIVE_RETURN_SPAWN.z)
      this.controller.setPose(position, ARCHIVE_RETURN_SPAWN.yaw)
      this.activeWorld = 'archive'
      this.renderer.invalidateShadows?.()
      const landMissionComplete = Boolean(this.land?.isMissionComplete?.() ?? this.land?.isEvidenceCollected(LAND_EVIDENCE_ID))
      if (source === 'land' && landMissionComplete && !this.archive.isMissingRecordRestored) {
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
      this.input.clear?.()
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
    return { world, identity: world === 'land' ? 'الأرض / THE LAND' : world === 'economy' ? 'الاقتصاد / ECONOMY' : 'المملكة / KINGDOM', zone: 'جارٍ التجهيز', progress: 0, total: 0, collected: [], archiveControls: false }
  }
}
