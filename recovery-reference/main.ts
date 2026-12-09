import './styles/main.css'
import { Audio } from './engine/audio'
import { Input } from './engine/input'
import { GameLoop } from './engine/loop'
import { Renderer, loadInitialQuality, saveQuality } from './engine/renderer'
import type { Quality } from './engine/save'
import { ArchiveScene, type EvidenceId } from './game/archive'
import type { WorldEvidenceRecord } from './game/worlds/types'
import { loadLandProgress, saveLandProgress } from './game/worlds/land-progress'
import { WorldManager } from './game/worlds/world-manager'
import { ArchiveUi } from './ui/archive-ui'
import { TouchControls } from './ui/touch'

const SAVE_KEY = 'missing-record.archive-hub.progress.v1'
const MUTE_KEY = 'missing-record.muted.v1'

type SaveData = { collected: EvidenceId[] }

function loadProgress(): EvidenceId[] {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as SaveData
    if (!Array.isArray(parsed.collected)) return []
    const valid = new Set<EvidenceId>(['record-fragment', 'royal-seal', 'missing-cartouche'])
    return parsed.collected.filter((id): id is EvidenceId => valid.has(id))
  } catch {
    return []
  }
}

function saveProgress(collected: EvidenceId[]): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ collected, savedAt: new Date().toISOString() }))
  } catch {
    // Local progress is a convenience feature; a blocked storage context should not stop play.
  }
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
  let worlds: WorldManager | undefined
  let ui: ArchiveUi | undefined
  let live = false
  let manualQualityOverride = false

  const applyQualitySetting = (next: Quality, persist = true) => {
    if (!renderer || !scene || !ui) return
    renderer.applyQuality(next)
    worlds?.refreshQualitySettings()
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

  const openInspection = (record: WorldEvidenceRecord) => {
    if (!ui || !worlds) return
    input.unlockPointer()
    worlds.setInputLocked(true)
    ui.showInspection(record, worlds.isEvidenceCollected(record.id))
    audio?.play('ui')
  }

  const closeOverlay = () => {
    ui?.closeInspection()
    ui?.closeNotebook()
    worlds?.setInputLocked(false)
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
    if (!live || !worlds || !ui || ui.isBlockingInput || worlds.isTransitioning) return
    ui.setCameraMode(worlds.toggleCameraMode())
    audio?.play('ui')
  }

  const toggleNotebook = () => {
    if (!live || !ui || !worlds || worlds.activeWorldId !== 'archive' || worlds.isTransitioning) return
    input.unlockPointer()
    const open = ui.toggleNotebook()
    worlds.setInputLocked(open)
    audio?.play('ui')
  }

  const collectEvidence = (id: string) => {
    if (!scene || !ui || !worlds) return
    if (worlds.collectEvidence(id)) {
      if (worlds.activeWorldId === 'archive') {
        saveProgress(scene.collectedIds)
        ui.showInspection(worlds.getEvidence(id), true)
        audio?.play(scene.progressComplete ? 'win' : 'pickup')
      } else {
        ui.showInspection(worlds.getEvidence(id), true)
        audio?.play('pickup')
      }
    }
    const hud = worlds.getHudState()
    ui.setProgress(hud.progress, hud.total)
  }

  const inspectCollected = (id: string) => {
    if (!scene || !ui || !worlds || worlds.activeWorldId !== 'archive' || !worlds.isEvidenceCollected(id)) return
    ui.closeNotebook()
    const record = worlds.getEvidence(id)
    if (record) openInspection(record)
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
    collectEvidence,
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
  worlds = new WorldManager(renderer, input, scene, (phase, world) => ui?.setWorldTransition(phase, world), {
    initialLandCollected: loadLandProgress(),
    onLandProgress: collected => saveLandProgress(localStorage, collected),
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
      if (!live || !scene || !ui || !worlds) return
      worlds.step(dt)
      if (!ui.isBlockingInput && !worlds.isTransitioning) {
        const interaction = worlds.consumeInteraction()
        if (interaction?.type === 'evidence') {
          const record = worlds.getEvidence(interaction.evidenceId)
          if (record) openInspection(record)
        } else if (interaction?.type === 'enter-world' || interaction?.type === 'return-to-archive') {
          void worlds.request(interaction)
        }
      }
      const hud = worlds.getHudState()
      ui.sync({
        objective: hud.objective ?? '',
        nearby: hud.nearbyEvidence,
        nearbyGateway: hud.nearbyGateway,
        zone: hud.zone,
        progress: hud.progress,
        total: hud.total,
        map: hud.map ?? { x: 0.5, z: 0.5, yaw: Math.PI, cameraMode: worlds.controllerRef.cameraMode, progress: 0, total: 0 },
        collected: hud.collected,
        world: hud,
      })
    },
    render: (_alpha, frameSeconds) => {
      const blocking = !live || Boolean(ui?.isBlockingInput)
      const stateChanged = blocking !== lastBlocking || live !== lastLive
      lastBlocking = blocking
      lastLive = live
      idleRenderTimer += frameSeconds
      if (!blocking || worlds?.isTransitioning || ui?.isTransitionAnimating || stateChanged || idleRenderTimer >= 0.25) {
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
      input.endFrame()
    },
  })
  loop.start()

  window.addEventListener('keydown', event => {
    if (event.code === 'KeyC') toggleCamera()
    if (event.code === 'KeyN' && worlds?.activeWorldId === 'archive') toggleNotebook()
    if (event.code === 'Escape') {
      if (ui?.isBlockingInput) closeOverlay()
      else input.unlockPointer()
    }
    if (event.code === 'Enter' && !live && !event.repeat) enter()
  })
  canvas.addEventListener('click', () => {
    if (live && !ui?.isBlockingInput && !worlds?.isTransitioning) input.lockPointer()
  })

  ;(window as unknown as { __game: unknown }).__game = { scene, worlds, ui, input, renderer }
}

boot().catch(error => {
  console.error(error)
  const el = document.getElementById('ui')
  if (el) el.innerHTML = `<div class="fatal">تعذّر تشغيل قاعة الأرشيف: ${String((error as Error)?.message ?? error).replace(/[<>&]/g, '')}</div>`
})
