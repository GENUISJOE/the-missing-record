import './styles/main.css'
import { Audio, computeAudioEnvelope } from './engine/audio'
import { Input, isInteractiveKeyTarget } from './engine/input'
import { GameLoop } from './engine/loop'
import { Renderer, loadInitialQuality, saveQuality } from './engine/renderer'
import { type StorageAdapter, type Quality } from './engine/save'
import { initGameDatabase } from './engine/database'
import { ArchiveScene, type EvidenceId, type EvidenceRecord, type StatueInfo } from './game/archive'
import { loadLandState, saveLandState, type LandPersistentState } from './game/worlds/land-progress'
import { LAND_EVIDENCE_ID } from './game/worlds/land'
import { KINGDOM_PALETTE_EVIDENCE } from './game/worlds/kingdom'
import { loadEconomyProgress, saveEconomyProgress } from './game/worlds/economy-progress'
import { loadKingdomProgress, saveKingdomProgress } from './game/worlds/kingdom-progress'
import { WorldManager } from './game/worlds/world-manager'
import type { WorldInteraction } from './game/worlds/types'
import { ArchiveUi } from './ui/archive-ui'
import { TouchControls } from './ui/touch'
import {
  ECONOMY_FINAL_OBJECT_ID,
  KINGDOM_FINAL_OBJECT_ID,
  LAND_FINAL_OBJECT_ID,
  appendFinalObjectDeposit,
  getAccessibleArchiveGates,
  getEligibleFinalObject,
  loadArchiveSequence,
  markFinaleCompleted,
  markFinaleStarted,
  saveArchiveSequence,
  unlockWorldForReplay,
  type ArchiveSequenceState,
} from './game/worlds/archive-sequence'

const SAVE_KEY = 'missing-record.archive-hub.progress.v1'
const MUTE_KEY = 'missing-record.muted.v1'
const ANUBIS_AUDIO_URL = `${import.meta.env.BASE_URL}audio/anubis-final-line.wav`
const ANUBIS_LINE = '«ما كان ينبغي لك أن تكون هنا.»'

// Optional HUD-free mode for cinematic gameplay capture. The 3D scene and input remain active.
const cleanCaptureMode = new URLSearchParams(window.location.search).has('clean')
if (cleanCaptureMode) document.body.classList.add('clean-capture')

type SaveData = { collected: EvidenceId[]; landUnlocked?: boolean }

function loadArchiveData(storage: StorageAdapter): { collected: EvidenceId[]; landUnlocked: boolean } {
  try {
    const raw = storage.getItem(SAVE_KEY)
    if (!raw) return { collected: [], landUnlocked: false }
    const parsed = JSON.parse(raw) as SaveData
    if (!Array.isArray(parsed.collected)) return { collected: [], landUnlocked: Boolean(parsed.landUnlocked) }
    const valid = new Set<EvidenceId>(['record-fragment', 'stone-palette-fragment', 'missing-cartouche'])
    const collected = Array.from(new Set(parsed.collected.filter((id): id is EvidenceId => valid.has(id))))
    return { collected, landUnlocked: Boolean(parsed.landUnlocked) }
  } catch {
    return { collected: [], landUnlocked: false }
  }
}

function saveArchiveData(storage: StorageAdapter, collected: EvidenceId[], landUnlocked = false): void {
  try {
    const uniqueCollected = Array.from(new Set(collected))
    storage.setItem(SAVE_KEY, JSON.stringify({
      collected: uniqueCollected,
      landUnlocked: Boolean(landUnlocked),
      savedAt: new Date().toISOString(),
    }))
  } catch {
    // Local progress is a convenience feature; a blocked storage context should not stop play.
  }
}

function loadMuted(storage: StorageAdapter): boolean {
  try {
    return storage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

function saveMuted(storage: StorageAdapter, muted: boolean): void {
  try {
    storage.setItem(MUTE_KEY, muted ? '1' : '0')
  } catch {
    // Ignore blocked storage contexts.
  }
}

async function boot(): Promise<void> {
  const dbHandle = await initGameDatabase()
  dbHandle.attachLifecycleFlush()
  const storage = dbHandle.storage
  const canvas = document.querySelector<HTMLCanvasElement>('#game')!
  const input = new Input(canvas)
  let audio: Audio | undefined
  try {
    audio = new Audio()
  } catch {
    audio = undefined
  }
  let muted = loadMuted(storage)
  let renderer: Renderer | undefined
  let scene: ArchiveScene | undefined
  let worlds: WorldManager | undefined
  let ui: ArchiveUi | undefined
  let live = false
  let manualQualityOverride = false
  let activeAnubisSource: AudioBufferSourceNode | undefined

  const readLandState = (): LandPersistentState => {
    try {
      return loadLandState(storage)
    } catch {
      return { collected: [], clues: [], judgmentPassed: false, judgmentAnswers: {}, missionComplete: false, economyUnlocked: false, archiveRestored: false }
    }
  }
  let landState = readLandState()
  let economyProgress = loadEconomyProgress(storage)
  let kingdomProgress = loadKingdomProgress(storage)
  let archiveSequence: ArchiveSequenceState = loadArchiveSequence(storage)
  const saveSequence = () => { try { saveArchiveSequence(storage, archiveSequence) } catch { /* blocked storage must not interrupt gameplay */ } }
  const persistLandState = () => {
    try {
      saveLandState(storage, landState)
    } catch {
      // Blocked storage must not interrupt LAND gameplay.
    }
  }

  const applyQualitySetting = (next: Quality, persist = true) => {
    if (!renderer || !scene || !ui) return
    renderer.applyQuality(next)
    if (worlds) worlds.refreshQualitySettings()
    else scene.refreshQualitySettings()
    ui.setQuality(next)
    if (persist) saveQuality(next, storage)
  }

  const toggleQuality = () => {
    if (!renderer) return
    manualQualityOverride = true
    const order: Quality[] = ['low', 'medium', 'high']
    const next = order[(order.indexOf(renderer.quality) + 1) % order.length]
    applyQualitySetting(next, true)
    audio?.play('ui')
  }

  const toggleMute = () => {
    muted = !muted
    saveMuted(storage, muted)
    audio?.setVolumes(0.42, 0.7, muted)
    ui?.setMuted(muted)
    if (!muted) {
      audio?.unlock()
      audio?.play('ui')
    }
  }

  let archiveSave = loadArchiveData(storage)

  const sequenceReadiness = () => ({
    archiveEvidenceComplete: Boolean(scene?.progressComplete),
    economyActivities: economyProgress.activities,
    economyEvidence: economyProgress.collected,
    kingdomMissions: kingdomProgress.missions ?? [],
    kingdomPalettePieceCollected: Boolean(kingdomProgress.state?.palettePieceCollected),
    landMissionComplete: landState.missionComplete,
    landPapyrusCollected: landState.collected.includes(LAND_EVIDENCE_ID),
  })

  const syncArchiveSequence = () => {
    if (!scene) return
    scene.setArchiveSequenceState(archiveSequence)
    const gates = getAccessibleArchiveGates(archiveSequence, scene.progressComplete)
    scene.setEconomyGatewayUnlocked(gates.economy)
    scene.setKingdomGatewayUnlocked(gates.kingdom)
    scene.setLandGatewayUnlocked(gates.land)
    scene.setAvailableDeposit(getEligibleFinalObject(archiveSequence, sequenceReadiness()))
  }

  const collectAndOpenDiscovery = async (record: EvidenceRecord) => {
    if (!ui || !scene || !worlds) return
    input.unlockPointer()
    worlds.setInputLocked(true)
    const activeWorld = worlds.activeWorldId
    const collectedNow = worlds.collectEvidence(record.id)
    if (collectedNow) {
      if ((record.id as string) === 'economy-missing-register') {
        void worlds.request({ type: 'economy-activity', activityId: 'hidden-chamber' })
      }
      if (activeWorld === 'archive') {
        saveArchiveData(storage, scene.collectedIds, false)
        syncArchiveSequence()
      }
      const state = worlds.getHudState()
      ui.setCollected(worlds.getCollectedEvidenceIds())
      const uiWorld = activeWorld === 'land' ? 'land' : activeWorld === 'economy' ? 'economy' : activeWorld === 'kingdom' ? 'kingdom' : 'archive'
      ui.setProgress(state.progress, state.total, uiWorld)
      ui.setObjective(state.objective ?? '')
      if (state.notebookEntries) {
        ui.setLandNotebookEntries(state.notebookEntries.filter(entry => !entry.id.startsWith('economy-')))
        ui.setEconomyNotebookEntries(state.notebookEntries.filter(entry => entry.id.startsWith('economy-')))
      }
      ui.clearPrompt(uiWorld)
      audio?.play(activeWorld === 'archive' && scene.progressComplete ? 'win' : activeWorld === 'land' && state.missionComplete ? 'win' : 'pickup')
    } else {
      audio?.play('ui')
    }
    if (collectedNow && activeWorld === 'land' && (record.id as string) === LAND_EVIDENCE_ID) {
      await worlds.waitForPapyrusCollectionAnimation()
    }
    if (collectedNow && activeWorld === 'kingdom' && (record.id as string) === KINGDOM_PALETTE_EVIDENCE.id) {
      await worlds.waitForKingdomPaletteCollectionAnimation()
    }
    ui.showDiscovery(record, activeWorld === 'land' ? 'land' : activeWorld === 'economy' ? 'economy' : activeWorld === 'kingdom' ? 'kingdom' : 'archive')
  }

  const openStatueInfo = (statue: StatueInfo) => {
    if (!ui || !scene) return
    input.unlockPointer()
    if (worlds) worlds.setInputLocked(true)
    else scene.setInputLocked(true)
    audio?.play('ui')
    ui.showStatueInfo(statue)
  }

  const openJudgmentChallenge = () => {
    if (!ui || !worlds) return
    input.unlockPointer()
    worlds.setInputLocked(true)
    audio?.play('ui')
    ui.showJudgmentModal(
      worlds.getJudgmentAnswers(),
      (stageId, optionId) => {
        const recorded = worlds?.recordJudgmentAnswer(stageId, optionId)
        if (recorded) syncWorldHud()
        return recorded
      },
      () => {
        const verdict = worlds?.getJudgmentVerdict()
        const passed = worlds?.completeJudgment() ?? false
        if (passed && verdict) {
          audio?.play('win')
          ui?.showRestorationBanner(verdict.verdictMessage)
        }
        syncWorldHud()
        return passed
      },
      (mood, focus) => {
        worlds?.setJudgmentScaleMood(mood)
        worlds?.setJudgmentFocus(focus ?? null)
      },
      () => {
        const retried = worlds?.retryJudgment() ?? false
        if (retried) {
          audio?.play('ui')
          syncWorldHud()
        }
        return retried
      },
    )
  }

  const closeOverlay = () => {
    ui?.closeInspection()
    ui?.closeNotebook()
    ui?.closeExpandedMap()
    worlds?.setJudgmentFocus(null)
    worlds?.setJudgmentScaleMood('idle')
    syncWorldHud()
    if (worlds) worlds.setInputLocked(false)
    else scene?.setInputLocked(false)
  }

  const enter = () => {
    if (!scene || !ui || !ui.canEnterGame) return
    live = true
    ui.enter()
    if (worlds) worlds.setInputLocked(false)
    else scene.setInputLocked(false)
    audio?.unlock()
    audio?.setVolumes(0.42, 0.7, muted)
    audio?.startMusic()
    audio?.play('ui')
  }

  const toggleCamera = () => {
    if (!live || !scene || !ui || ui.isBlockingInput || scene.isFinaleActive || ui.isGameOverOpen) return
    ui.setCameraMode(worlds ? worlds.toggleCameraMode() : scene.toggleCameraMode())
    audio?.play('ui')
  }

  const toggleNotebook = () => {
    if (!live || !ui || scene?.isFinaleActive || ui.isGameOverOpen) return
    input.unlockPointer()
    const open = ui.toggleNotebook()
    if (worlds) worlds.setInputLocked(open)
    else scene?.setInputLocked(open)
    audio?.play('ui')
  }

  const backToNotebook = () => {
    if (!live || !ui) return
    input.unlockPointer()
    ui.closeInspection()
    if (!ui.isBlockingInput) {
      const open = ui.toggleNotebook()
      if (worlds) worlds.setInputLocked(open)
      else scene?.setInputLocked(open)
    }
    audio?.play('ui')
  }

  const inspectCollected = (id: string) => {
    if (!scene || !ui || !worlds) return
    if (!worlds.isEvidenceCollected(id)) return
    ui.closeNotebook()
    const record = worlds.getEvidence(id) as EvidenceRecord | undefined
    if (!record) return
    input.unlockPointer()
    worlds.setInputLocked(true)
    ui.showArchiveEntry(record)
    audio?.play('ui')
  }

  const performFullReset = (): boolean => {
    if (!scene || !ui || !worlds) return false
    try { activeAnubisSource?.stop() } catch { /* already stopped */ }
    activeAnubisSource = undefined
    audio?.stopStoneTremor()
    if (!worlds.resetProgress()) return false
    archiveSequence = { deposited: [], finaleStarted: false, finaleCompleted: false, replayUnlocked: [] }
    saveSequence()
    archiveSave = { collected: [], landUnlocked: false }
    saveArchiveData(storage, [], false)
    landState = { collected: [], clues: [], judgmentPassed: false, judgmentAnswers: {}, missionComplete: false, economyUnlocked: false, archiveRestored: false }
    persistLandState()
    economyProgress = { collected: [], activities: [] }
    try { saveEconomyProgress(storage, economyProgress) } catch { /* storage may be unavailable */ }
    try { saveKingdomProgress(storage, { missions: [], state: undefined, playerPose: undefined }); kingdomProgress = loadKingdomProgress(storage) } catch { /* storage may be unavailable */ }
    syncArchiveSequence()
    closeOverlay()
    ui.hideGameOver()
    ui.setCollected([])
    ui.setLandNotebookEntries([])
    ui.setEconomyNotebookEntries([])
    ui.clearPrompt('archive')
    ui.syncWorld(worlds.getHudState())
    void dbHandle.flush()
    return true
  }

  const resetProgress = () => {
    if (!performFullReset()) return
    audio?.play('ui')
  }

  const replayGame = () => {
    if (!performFullReset() || !ui || !worlds) return
    live = true
    ui.enter()
    worlds.setInputLocked(false)
    audio?.unlock()
    audio?.setVolumes(0.42, 0.7, muted)
    audio?.startMusic()
    audio?.play('ui')
  }

  const returnToMainMenu = () => {
    if (!performFullReset() || !ui || !worlds) return
    live = false
    input.unlockPointer()
    worlds.setInputLocked(true)
    ui.returnToMainMenuView()
    audio?.play('ui')
  }

  let syncWorldHud: () => void = () => {}

  const returnToArchive = () => {
    if (!live || !worlds || worlds.activeWorldId === 'archive') return
    if (ui?.isBlockingInput) closeOverlay()
    input.unlockPointer()
    audio?.play('ui')
    void worlds.request({ type: 'return-to-archive', immediate: true }).then(() => syncWorldHud())
  }

  const clearCategoryDiscoveries = (category: 'archive' | 'land' | 'economy' | 'kingdom') => {
    if (!scene || !ui || !worlds || !worlds.clearCategoryDiscoveries(category)) return
    ui.setCollected(worlds.getCollectedEvidenceIds())
    syncWorldHud()
    audio?.play('ui')
  }

  ui = new ArchiveUi({
    enter,
    toggleCamera,
    toggleNotebook,
    toggleQuality,
    toggleMute,
    closeInspection: closeOverlay,
    closeNotebook: closeOverlay,
    backToNotebook,
    inspectCollected,
    returnToArchive,
    clearCategoryDiscoveries,
    resetProgress,
    replayGame,
    returnToMainMenu,
    onToggleMap: expanded => {
      if (expanded) input.unlockPointer()
      if (worlds) worlds.setInputLocked(expanded)
      else scene?.setInputLocked(expanded)
      audio?.play('ui')
    },
  })
  ui.setMuted(muted)
  ui.setBootProgress(0.12)
  await document.fonts.ready
  ui.setBootProgress(0.34)
  const initialQuality = loadInitialQuality(storage)
  renderer = new Renderer(canvas, initialQuality)
  ui.setQuality(initialQuality)
  ui.setBootProgress(0.56)
  const initialGates = getAccessibleArchiveGates(archiveSequence, archiveSave.collected.length === 3)
  scene = new ArchiveScene(renderer, input, {
    initialCollected: archiveSave.collected,
    initialLandUnlocked: initialGates.land,
    initialRecordRestored: landState.archiveRestored,
    initialKingdomUnlocked: initialGates.kingdom,
    initialEconomyUnlocked: initialGates.economy,
    initialSequenceState: archiveSequence,
    onCharacterStatus: status => ui?.setCharacterStatus(status),
    onAudioEvent: event => audio?.play(event),
  })
  ui.setBootProgress(0.78)
  await scene.ready
  ui.setBootProgress(1)
  syncArchiveSequence()

  syncWorldHud = () => {
    if (!scene || !ui || !worlds) return
    const state = worlds.getHudState()
    const archiveActive = state.world === 'archive'
    const archiveInteractable = archiveActive ? scene.getNearbyInteractable() : undefined
    const nearbyStatue = archiveActive && archiveInteractable?.kind === 'statue'
      ? archiveInteractable.statue
      : undefined
    ui.syncWorld(state, nearbyStatue, worlds.getCollectedEvidenceIds())
  }

  worlds = new WorldManager(renderer!, input, scene, (phase, _world) => {
    if (phase === 'complete' || phase === 'error') syncWorldHud()
  }, {
    initialLandCollected: landState.collected,
    initialLandClues: landState.clues,
    initialJudgmentPassed: landState.judgmentPassed,
    initialLandJudgmentAnswers: landState.judgmentAnswers,
    initialLandMissionComplete: landState.missionComplete,
    initialLandPlayerPose: landState.playerPose,
    initialEconomyCollected: economyProgress.collected,
    initialEconomyActivities: economyProgress.activities,
    initialEconomyState: economyProgress.state,
    initialEconomyPlayerPose: economyProgress.playerPose,
    onEconomyProgress: snapshot => {
      economyProgress = snapshot
      try { saveEconomyProgress(storage, snapshot) } catch { /* blocked storage must not interrupt gameplay */ }
      syncArchiveSequence()
    },
    initialKingdomMissions: kingdomProgress.missions,
    initialKingdomState: kingdomProgress.state,
    initialKingdomPlayerPose: kingdomProgress.playerPose,
    onKingdomProgress: snapshot => {
      kingdomProgress = snapshot
      try { saveKingdomProgress(storage, snapshot) } catch { /* blocked storage must not interrupt gameplay */ }
      syncArchiveSequence()
    },
    onLandStateChange: next => {
      landState = {
        ...landState,
        collected: next.collected,
        clues: next.clues,
        judgmentPassed: next.judgmentPassed,
        judgmentAnswers: next.judgmentAnswers,
        missionComplete: next.missionComplete,
        economyUnlocked: Boolean(next.missionComplete || next.collected.includes(LAND_EVIDENCE_ID)),
        playerPose: next.playerPose,
      }
      persistLandState()
      syncArchiveSequence()
    },
    onCategoryDiscoveriesCleared: category => {
      if (category === 'archive') {
        saveArchiveData(storage, [], false)
      } else if (category === 'land') {
        landState = { ...landState, collected: [], clues: [] }
        persistLandState()
      } else if (category === 'economy') {
        try {
          const cur = loadEconomyProgress(storage)
          saveEconomyProgress(storage, { ...cur, collected: [] })
        } catch {
          // Blocked storage must not interrupt gameplay.
        }
      } else if (category === 'kingdom') {
        kingdomProgress = { ...kingdomProgress, state: { ...kingdomProgress.state, unfinishedRecordCollected: false } }
        try { saveKingdomProgress(storage, kingdomProgress) } catch { /* blocked storage must not interrupt gameplay */ }
      }
      if (category !== 'archive') {
        archiveSequence = unlockWorldForReplay(archiveSequence, category)
        saveSequence()
        syncArchiveSequence()
      }
    },
    onArchiveRecordRestored: () => {
      landState = { ...landState, archiveRestored: true }
      persistLandState()
      audio?.play('win')
      ui?.showRestorationBanner('تم وصل البردية المفقودة واستعادة الجزء الناقص من السجل التاريخي.')
    },
    canReplayWorld: world => {
      const targetId = world === 'economy'
        ? ECONOMY_FINAL_OBJECT_ID
        : world === 'kingdom'
          ? KINGDOM_FINAL_OBJECT_ID
          : LAND_FINAL_OBJECT_ID
      return archiveSequence.deposited.includes(targetId)
    },
  })
  const routeWorldInteraction = (interaction: WorldInteraction) => {
    if (interaction.type === 'deposit-final-object') {
      const eligible = getEligibleFinalObject(archiveSequence, sequenceReadiness())
      if (eligible !== interaction.objectId || !scene || !worlds) return
      worlds.setInputLocked(true)
      const next = appendFinalObjectDeposit(archiveSequence, interaction.objectId)
      let preloadedBuffer: Promise<AudioBuffer> | undefined
      if (next && next.deposited.length === 3 && audio) {
        // Preload /audio/anubis-final-line.wav during deposit flight so speech & jaw sync start cleanly.
        preloadedBuffer = audio.load(ANUBIS_AUDIO_URL).then(buffer => {
          scene?.setAnubisSpeechEnvelope(computeAudioEnvelope(buffer))
          return buffer
        })
        preloadedBuffer.catch(() => undefined)
      }
      if (!next || !scene.startFinalObjectDeposit(interaction.objectId, () => {
        archiveSequence = next
        saveSequence()
        syncArchiveSequence()
        audio?.play('win')
        if (archiveSequence.deposited.length === 3) {
          const started = markFinaleStarted(archiveSequence)
          if (started) { archiveSequence = started; saveSequence(); syncArchiveSequence() }
          input.unlockPointer()
          ui?.setFinaleMode(true)
          audio?.playStoneTremor(12.2)
          scene?.startAnubisFinale(() => {
            // The recovered production WAV is the only speech source; never substitute English.
            const loadPromise = preloadedBuffer ?? audio?.load(ANUBIS_AUDIO_URL)
            void loadPromise?.then(buffer => {
              scene?.setAnubisSpeechEnvelope(computeAudioEnvelope(buffer))
              activeAnubisSource = audio?.playBuffer(buffer, 'sfx', false, { chamberEcho: true })
            }).catch(() => {
              console.warn(`Missing Arabic Anubis recording for line ${ANUBIS_LINE}: ${ANUBIS_AUDIO_URL}`)
            })
          }, () => {
            audio?.stopStoneTremor()
            const completed = markFinaleCompleted(archiveSequence)
            if (completed) { archiveSequence = completed; saveSequence(); syncArchiveSequence() }
            ui?.showGameOver()
          }, {
            onSnap: () => audio?.play('snap'),
            onSubtitle: text => ui?.setFinaleSubtitle(text),
            onFadeChange: opacity => ui?.setFinaleFade(opacity),
          })
        } else {
          worlds?.setInputLocked(false)
          ui?.showRestorationBanner('أُودعت القرينة في الآلية المركزية. استعاد جزء جديد من الذاكرة المصرية.')
        }
      })) {
        worlds.setInputLocked(false)
      }
    } else if (interaction.type === 'land-search') {
      const record = worlds?.getEvidence(interaction.evidenceId)
      if (record) {
        ui?.showRestorationBanner('يُفتَّش المخبأ عن البردية المفقودة…')
        collectAndOpenDiscovery(record as EvidenceRecord)
      }
    } else if (interaction.type === 'evidence') {
      const record = worlds?.getEvidence(interaction.evidenceId)
      if (record) collectAndOpenDiscovery(record as EvidenceRecord)
    } else if (interaction.type === 'inspect') {
      openStatueInfo({
        id: 'land-plaque',
        title: interaction.title,
        subtitle: interaction.subtitle,
        location: interaction.location,
        fact: interaction.fact,
        reference: interaction.reference,
      } as unknown as StatueInfo)
    } else if (interaction.type === 'judgment') {
      openJudgmentChallenge()
    } else if (interaction.type === 'economy-briefing') {
      ui?.showEconomyBriefing(() => { closeOverlay(); void worlds?.request({ type: 'economy-activity', activityId: 'scribe-briefing' }) })
    } else if (interaction.type === 'economy-steward-map') {
      input.unlockPointer()
      worlds?.setInputLocked(true)
      audio?.play('ui')
      ui?.showEconomyStewardMapModal(() => {
        closeOverlay()
        ui?.showRestorationBanner('شرح المشرف الزراعي خريطة الزراعة والري — قارن الآن سجل السوق بسجل الدولة.')
        void worlds?.request({ type: 'economy-activity', activityId: 'state-role' })
      })
    } else if (interaction.type === 'kingdom-dialogue') {
      if (interaction.stage === 'progress') {
        audio?.play('pickup')
        ui?.showRestorationBanner(interaction.statusText ?? 'أُنجزت خطوة من المهمة — تابع الهدف الظاهر أعلى الشاشة.')
      } else if (interaction.statusText === 'palette-inspection') {
        input.unlockPointer()
        worlds?.setInputLocked(true)
        audio?.play('ui')
        ui?.showKingdomDialogue(interaction.missionId, interaction.speaker, interaction.stage, true)
      } else {
        input.unlockPointer()
        worlds?.setInputLocked(true)
        ui?.showKingdomDialogue(interaction.missionId, interaction.speaker, interaction.stage)
      }
    } else if (interaction.type === 'enter-world' || interaction.type === 'return-to-archive' || interaction.type === 'economy-activity') {
      if (interaction.type === 'economy-activity') {
        if (interaction.activityId === 'scribe-confirm') {
          void worlds?.request(interaction).then(() => {
            input.unlockPointer()
            worlds?.setInputLocked(true)
            audio?.play('win')
            ui?.showHandoverModal({
              kicker: 'مقر الكاتب · القرية',
              title: 'اعتماد وتسليم سجل الزراعة المفقود',
              badge: 'تسليم الكاتب',
              pill: 'افتُتحت بوابة العودة إلى الأرشيف',
              description: 'عاين الكاتب سجل الزراعة المفقود وقارنه بأختام المخزن، ثم اعتمد صحته وسلّمه إليك رسميًا لتحمله إلى قاعة الأرشيف.',
              nextStep: 'توجّه نحو بوابة العودة واعبرها إلى قاعة الأرشيف، ثم أودع سجل الزراعة في الآلية المركزية لفتح بوابة المملكة.',
            })
          })
          return
        }
        const messages: Partial<Record<typeof interaction.activityId, string>> = {
          'market-trade': 'تم وزن الحبوب وتبادل السمك وتسجيل نتيجة السوق.',
          'state-role': 'يوضح سجل الإدارة دور الدولة في تنظيم الري والإنتاج والنقل والتبادل.',
          'record-comparison': 'قورنت دفاتر السوق والدولة وحدد فرق الكمية المرتبط بالنقل.',
          'hidden-chamber': 'فُتحت الحجرة الخفية واكتُشف طريق سجل الزراعة المفقود.',
        }
        const message = messages[interaction.activityId]
        if (message) ui?.showRestorationBanner(message)
      }
      void worlds?.request(interaction)
    } else if (interaction.type === 'sealed-gateway') {
      audio?.play('ui')
    }
  }

  new TouchControls(document.getElementById('ui')!, input, () => live && !Boolean(ui?.isBlockingInput))
  ui.showReady()
  void scene.startGalleryModelLoading(progress => {
    ui?.setGalleryLoadProgress(
      progress.completed,
      progress.total,
      progress.currentModel,
      progress.missingOrFailedPaths,
    )
  })

  let idleRenderTimer = 0
  let lastBlocking = false
  let lastLive = false
  let activeFrames = 0
  let activeFrameTimeSum = 0

  const loop = new GameLoop({
    beforeFrame: seconds => input.update(seconds),
    step: dt => {
      if (!live || !scene || !ui || !worlds) return
      worlds.step(dt)
      audio?.setAmbience(worlds.getAudioMode())
      if (!ui.isBlockingInput) {
        const interaction = worlds.consumeInteraction()
        if (interaction) routeWorldInteraction(interaction)
        else if (worlds.activeWorldId === 'archive') {
          const target = scene.consumeInteractable()
          if (target?.kind === 'statue') openStatueInfo(target.statue)
        }
      }
      syncWorldHud()
    },
    render: (_alpha, frameSeconds) => {
      const blocking = !live || Boolean(ui?.isBlockingInput)
      const stateChanged = blocking !== lastBlocking || live !== lastLive
      lastBlocking = blocking
      lastLive = live
      idleRenderTimer += frameSeconds
      if (!blocking || stateChanged || idleRenderTimer >= 0.25) {
        idleRenderTimer = 0
        worlds?.render()
        if (!blocking && renderer?.quality === 'high' && !manualQualityOverride) {
          activeFrames += 1
          activeFrameTimeSum += frameSeconds
          if (activeFrames >= 90) {
            const avg = activeFrameTimeSum / activeFrames
            activeFrames = 0
            activeFrameTimeSum = 0
            if (avg > 0.038) {
              applyQualitySetting('medium', true)
            }
          }
        }
      }
    },
    afterStep: () => input.endFrame(),
  })
  loop.start()

  window.addEventListener('keydown', event => {
    const interactiveTarget = isInteractiveKeyTarget(event.target)
    if (!interactiveTarget && event.code === 'KeyC') toggleCamera()
    if (!interactiveTarget && event.code === 'KeyN') toggleNotebook()
    if (!interactiveTarget && event.code === 'KeyM' && live && ui && !scene?.isFinaleActive && !ui.isGameOverOpen) {
      ui.toggleExpandedMap()
    }
    if (event.code === 'Escape') {
      if (ui?.isConfirmOpen) ui.closeConfirmModal()
      else if (ui?.isBlockingInput) closeOverlay()
      else if (ui?.isSettingsOpen) ui.closeSettings()
      else input.unlockPointer()
    }
    if (!interactiveTarget && event.code === 'Enter' && !live && !event.repeat) enter()
  })
  canvas.addEventListener('click', () => {
    if (live && !ui?.isBlockingInput && !scene?.isFinaleActive && !ui?.isGameOverOpen) input.lockPointer()
  })

  ;(window as unknown as { __game: unknown }).__game = { scene, worlds, ui, input, renderer, db: dbHandle }
}

boot().catch(error => {
  console.error(error)
  const el = document.getElementById('ui')
  if (el) el.innerHTML = `<div class="fatal">تعذّر تشغيل قاعة الأرشيف: ${String((error as Error)?.message ?? error).replace(/[<>&]/g, '')}</div>`
})
