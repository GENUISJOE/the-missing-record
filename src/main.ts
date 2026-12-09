import './styles/main.css'
import { Audio } from './engine/audio'
import { Input } from './engine/input'
import { GameLoop } from './engine/loop'
import { Renderer, loadInitialQuality, saveQuality } from './engine/renderer'
import type { Quality } from './engine/save'
import { ArchiveScene, type EvidenceId, type EvidenceRecord, type StatueInfo } from './game/archive'
import { KingdomScene } from './game/kingdom'
import { ArchiveUi } from './ui/archive-ui'
import { TouchControls } from './ui/touch'

const SAVE_KEY = 'missing-record.archive-hub.progress.v1'
const MUTE_KEY = 'missing-record.muted.v1'

type SaveData = { collected: EvidenceId[]; kingdomVisited?: boolean }

function loadProgress(): EvidenceId[] {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as SaveData
    if (!Array.isArray(parsed.collected)) return []
    const valid = new Set<EvidenceId>(['record-fragment', 'stone-palette-fragment', 'missing-cartouche'])
    return Array.from(new Set(parsed.collected.filter((id): id is EvidenceId => valid.has(id))))
  } catch {
    return []
  }
}

function saveProgress(collected: EvidenceId[]): void {
  try {
    const uniqueCollected = Array.from(new Set(collected))
    localStorage.setItem(SAVE_KEY, JSON.stringify({ collected: uniqueCollected, savedAt: new Date().toISOString() }))
  } catch {
    // Local progress is a convenience feature; a blocked storage context should not stop play.
  }
}

function saveKingdomVisit(collected: EvidenceId[]): void {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ collected: Array.from(new Set(collected)), kingdomVisited: true, savedAt: new Date().toISOString() })) } catch { /* keep play available if storage is blocked */ }
}

function loadMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

function saveMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0')
  } catch {
    // Ignore blocked storage contexts.
  }
}

async function boot(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game')!
  const input = new Input(canvas)
  let audio: Audio | undefined
  try {
    audio = new Audio()
  } catch {
    audio = undefined
  }
  let muted = loadMuted()
  let renderer: Renderer | undefined
  let scene: ArchiveScene | undefined
  let kingdom: KingdomScene | undefined
  let inKingdom = false
  let ui: ArchiveUi | undefined
  let live = false
  let manualQualityOverride = false

  const applyQualitySetting = (next: Quality, persist = true) => {
    if (!renderer || !scene || !ui) return
    renderer.applyQuality(next)
    scene.refreshQualitySettings()
    ui.setQuality(next)
    if (persist) saveQuality(next)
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
    saveMuted(muted)
    audio?.setVolumes(0.42, 0.7, muted)
    ui?.setMuted(muted)
    if (!muted) {
      audio?.unlock()
      audio?.play('ui')
    }
  }

  const collectAndOpenDiscovery = (record: EvidenceRecord) => {
    if (!ui || !scene) return
    input.unlockPointer()
    scene.setInputLocked(true)
    const collectedNow = scene.collectEvidence(record.id)
    if (collectedNow) {
      saveProgress(scene.collectedIds)
      ui.setCollected(scene.collectedIds)
      ui.setProgress(scene.progressCount, scene.getMapState().total)
      ui.setObjective(scene.getObjective())
      ui.clearPrompt()
      audio?.play(scene.progressComplete ? 'win' : 'pickup')
    } else {
      audio?.play('ui')
    }
    ui.showDiscovery(record)
  }

  const openStatueInfo = (statue: StatueInfo) => {
    if (!ui || !scene) return
    input.unlockPointer()
    scene.setInputLocked(true)
    audio?.play('ui')
    ui.showStatueInfo(statue)
  }

  const closeOverlay = () => {
    ui?.closeInspection()
    ui?.closeNotebook()
    scene?.setInputLocked(false)
    kingdom?.setInputLocked(false)
  }

  const enter = () => {
    if (!scene || !ui) return
    live = true
    ui.enter()
    audio?.unlock()
    audio?.setVolumes(0.42, 0.7, muted)
    audio?.startMusic()
    audio?.play('ui')
  }

  const toggleCamera = () => {
    if (!live || !scene || !ui || ui.isBlockingInput) return
    ui.setCameraMode(inKingdom ? kingdom!.toggleCameraMode() : scene.toggleCameraMode())
    audio?.play('ui')
  }

  const toggleNotebook = () => {
    if (!live || !ui) return
    input.unlockPointer()
    const open = ui.toggleNotebook()
    scene?.setInputLocked(!inKingdom && open)
    kingdom?.setInputLocked(inKingdom && open)
    audio?.play('ui')
  }

  const backToNotebook = () => {
    if (!live || !ui) return
    input.unlockPointer()
    ui.closeInspection()
    if (!ui.isBlockingInput) {
      const open = ui.toggleNotebook()
      scene?.setInputLocked(!inKingdom && open)
    kingdom?.setInputLocked(inKingdom && open)
    }
    audio?.play('ui')
  }

  const inspectCollected = (id: EvidenceId) => {
    if (!scene || !ui || !scene.isEvidenceCollected(id)) return
    ui.closeNotebook()
    const record = scene.getEvidence(id)
    if (!record) return
    input.unlockPointer()
    scene.setInputLocked(true)
    ui.showArchiveEntry(record)
    audio?.play('ui')
  }

  const resetProgress = () => {
    if (!scene || !ui) return
    scene.resetProgress()
    saveProgress([])
    closeOverlay()
    ui.sync({
      objective: scene.getObjective(),
      nearby: scene.getNearbyEvidence(),
      nearbyGateway: scene.getNearbyGateway(),
      zone: scene.getZoneLabel(),
      progress: scene.progressCount,
      total: scene.getMapState().total,
      map: scene.getMapState(),
      collected: scene.collectedIds,
    })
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
    resetProgress,
  })
  ui.setMuted(muted)
  ui.setBootProgress(0.12)
  await document.fonts.ready
  ui.setBootProgress(0.34)
  const initialQuality = loadInitialQuality()
  renderer = new Renderer(canvas, initialQuality)
  ui.setQuality(initialQuality)
  ui.setBootProgress(0.56)
  scene = new ArchiveScene(renderer, input, {
    initialCollected: loadProgress(),
    onCharacterStatus: status => ui?.setCharacterStatus(status),
    onAudioEvent: event => audio?.play(event),
  })
  ui.setBootProgress(0.78)
  await scene.ready
  ui.setBootProgress(1)
  new TouchControls(document.getElementById('ui')!, input, () => live && !Boolean(ui?.isBlockingInput))
  ui.showReady()

  let idleRenderTimer = 0
  let lastBlocking = false
  let lastLive = false
  let activeFrames = 0
  let activeFrameTimeSum = 0

  const loop = new GameLoop({
    beforeFrame: seconds => input.update(seconds),
    step: dt => {
      if (!live || !scene || !ui) return
      if (inKingdom && kingdom) {
        kingdom.step(dt)
        if (!ui.isBlockingInput) {
          const id = kingdom.consumeInteraction()
          if (id === 'return') {
            inKingdom = false
            kingdom.setInputLocked(true)
            scene.setInputLocked(false)
            saveKingdomVisit(scene.collectedIds)
            ui.clearPrompt()
          } else if (id) {
            const lesson = kingdom.getLesson(id)
            if (lesson) { input.unlockPointer(); kingdom.setInputLocked(true); ui.showChapterLesson(lesson.location, lesson.title, lesson.body); audio?.play('ui') }
          }
        }
        const action = kingdom.getNearbyAction()
        ui.sync({ objective: kingdom.getObjective(), nearbyAction: action?.label, zone: kingdom.getZoneLabel(), progress: scene.progressCount, total: scene.getMapState().total, map: { ...scene.getMapState(), cameraMode: kingdom.cameraModeLabel === 'منظور الشخص الأول' ? 'first' : 'third' }, collected: scene.collectedIds })
        return
      }
      scene.step(dt)
      const gateway = scene.getNearbyGateway()
      if (!ui.isBlockingInput && gateway === 'المملكة' && scene.progressComplete && input.consume('interact')) {
        kingdom ??= new KingdomScene(renderer!, input)
        inKingdom = true
        scene.setInputLocked(true)
        kingdom.setInputLocked(false)
        saveKingdomVisit(scene.collectedIds)
        ui.setObjective(kingdom.getObjective())
        ui.clearPrompt()
      }
      if (!ui.isBlockingInput && !inKingdom) {
        const target = scene.consumeInteractable()
        if (target?.kind === 'evidence') collectAndOpenDiscovery(target.record)
        else if (target?.kind === 'statue') openStatueInfo(target.statue)
      }
      const interactable = ui.isBlockingInput ? undefined : scene.getNearbyInteractable()
      const nearby = interactable?.kind === 'evidence' ? interactable.record : undefined
      const nearbyStatue = interactable?.kind === 'statue' ? interactable.statue : undefined
      const nearbyGateway = !ui.isBlockingInput && !interactable ? scene.getNearbyGateway() : undefined
      ui.sync({
        objective: scene.getObjective(),
        nearby,
        nearbyStatue,
        nearbyGateway,
        gatewayUnlocked: scene.progressComplete,
        zone: scene.getZoneLabel(),
        progress: scene.progressCount,
        total: scene.getMapState().total,
        map: scene.getMapState(),
        collected: scene.collectedIds,
      })
    },
    render: (_alpha, frameSeconds) => {
      const blocking = !live || Boolean(ui?.isBlockingInput)
      const stateChanged = blocking !== lastBlocking || live !== lastLive
      lastBlocking = blocking
      lastLive = live
      idleRenderTimer += frameSeconds
      if (!blocking || stateChanged || idleRenderTimer >= 0.25) {
        idleRenderTimer = 0
        if (inKingdom) kingdom?.render()
        else scene?.render()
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
      input.endFrame()
    },
  })
  loop.start()

  window.addEventListener('keydown', event => {
    if (event.code === 'KeyC') toggleCamera()
    if (event.code === 'KeyN') toggleNotebook()
    if (event.code === 'Escape') {
      if (ui?.isBlockingInput) closeOverlay()
      else if (ui?.isSettingsOpen) ui.closeSettings()
      else input.unlockPointer()
    }
    if (event.code === 'Enter' && !live && !event.repeat) enter()
  })
  canvas.addEventListener('click', () => {
    if (live && !ui?.isBlockingInput) input.lockPointer()
  })

  ;(window as unknown as { __game: unknown }).__game = { scene, ui, input, renderer }
}

boot().catch(error => {
  console.error(error)
  const el = document.getElementById('ui')
  if (el) el.innerHTML = `<div class="fatal">تعذّر تشغيل قاعة الأرشيف: ${String((error as Error)?.message ?? error).replace(/[<>&]/g, '')}</div>`
})
