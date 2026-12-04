import './styles/main.css'
import { Input } from './engine/input'
import { GameLoop } from './engine/loop'
import { Renderer, suggestQuality } from './engine/renderer'
import { ArchiveScene, type EvidenceId, type EvidenceRecord } from './game/archive'
import { ArchiveUi } from './ui/archive-ui'
import { TouchControls } from './ui/touch'

const SAVE_KEY = 'missing-record.archive-hub.progress.v1'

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

async function boot(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game')!
  const input = new Input(canvas)
  let scene: ArchiveScene | undefined
  let ui: ArchiveUi | undefined
  let live = false

  const openInspection = (record: EvidenceRecord) => {
    if (!ui || !scene) return
    input.unlockPointer()
    scene.setInputLocked(true)
    ui.showInspection(record, scene.isEvidenceCollected(record.id))
  }

  const closeOverlay = () => {
    ui?.closeInspection()
    ui?.closeNotebook()
    scene?.setInputLocked(false)
  }

  const enter = () => {
    if (!scene || !ui) return
    live = true
    ui.enter()
  }

  const toggleCamera = () => {
    if (!live || !scene || !ui || ui.isBlockingInput) return
    ui.setCameraMode(scene.toggleCameraMode())
  }

  const toggleNotebook = () => {
    if (!live || !ui) return
    input.unlockPointer()
    const open = ui.toggleNotebook()
    scene?.setInputLocked(open)
  }

  const collectEvidence = (id: EvidenceId) => {
    if (!scene || !ui) return
    if (scene.collectEvidence(id)) {
      saveProgress(scene.collectedIds)
      ui.showInspection(scene.getEvidence(id) ?? undefined, true)
    }
    ui.setProgress(scene.progressCount, scene.getMapState().total)
  }

  ui = new ArchiveUi({ enter, toggleCamera, toggleNotebook, closeInspection: closeOverlay, collectEvidence })
  ui.setBootProgress(0.12)
  await document.fonts.ready
  ui.setBootProgress(0.38)
  const renderer = new Renderer(canvas, suggestQuality())
  ui.setBootProgress(0.62)
  scene = new ArchiveScene(renderer, input, {
    initialCollected: loadProgress(),
    onCharacterStatus: status => ui?.setCharacterStatus(status),
  })
  ui.setBootProgress(1)
  new TouchControls(document.getElementById('ui')!, input, () => live && !Boolean(ui?.isBlockingInput))
  window.setTimeout(() => ui?.showReady(), 360)

  const loop = new GameLoop({
    beforeFrame: seconds => input.update(seconds),
    step: dt => {
      if (!live || !scene || !ui) return
      scene.step(dt)
      if (!ui.isBlockingInput) {
        const record = scene.consumeInteraction()
        if (record) openInspection(record)
      }
      const nearby = ui.isBlockingInput ? undefined : scene.getNearbyEvidence()
      ui.sync({
        objective: scene.getObjective(),
        nearby,
        progress: scene.progressCount,
        total: scene.getMapState().total,
        map: scene.getMapState(),
        collected: scene.collectedIds,
      })
    },
    render: () => {
      scene?.render()
      input.endFrame()
    },
  })
  loop.start()

  window.addEventListener('keydown', event => {
    if (event.code === 'KeyC') toggleCamera()
    if (event.code === 'KeyN') toggleNotebook()
    if (event.code === 'Escape') {
      if (ui?.isBlockingInput) closeOverlay()
      else input.unlockPointer()
    }
    if (event.code === 'Enter' && !live && !event.repeat) enter()
  })
  canvas.addEventListener('click', () => {
    if (live && !ui?.isBlockingInput) input.lockPointer()
  })

  ;(window as unknown as { __game: unknown }).__game = { scene, ui, input }
}

boot().catch(error => {
  console.error(error)
  const el = document.getElementById('ui')
  if (el) el.innerHTML = `<div class="fatal">تعذّر تشغيل قاعة الأرشيف: ${String((error as Error)?.message ?? error).replace(/[<>&]/g, '')}</div>`
})
