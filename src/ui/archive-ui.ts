import { EVIDENCE, type CameraMode, type EvidenceRecord, type EvidenceTerm, type StatueInfo } from '../game/archive'
import type { Quality } from '../engine/save'
import { JUDGMENT_CHALLENGE, type JudgmentAnswer, type JudgmentAnswers, type JudgmentFocus } from '../game/worlds/land/types'
import { evaluateJudgmentVerdict } from '../game/worlds/land/judgment-verdict'
import type { WorldHudState, WorldEvidenceRecord } from '../game/worlds/types'
import { ECONOMY_EVIDENCE } from '../game/worlds/economy'
import { KINGDOM_EVIDENCE } from '../game/worlds/kingdom'
import {
  KINGDOM_NPC_COORDS,
  KINGDOM_STATION_COORDS,
  KINGDOM_STREETS,
  KINGDOM_STRUCTURES,
  projectKingdomPoint,
  projectKingdomRect,
} from '../game/worlds/kingdom-layout'
import { KINGDOM_MISSION_IDS, type KingdomMissionId } from '../game/worlds/kingdom-types'
import { LAND_EVIDENCE, LAND_CLUES } from '../game/worlds/land'
import type { DiscoveryCategory } from '../game/worlds/world-manager'

export type ArchiveMapPin = {
  id: string
  x: number
  z: number
  collected: boolean
}

export type ArchiveMapDynamicMarker = {
  id: string
  x: number
  z: number
  active?: boolean
}

export type ArchiveMapNextTarget = {
  x: number
  z: number
  label: string
  kind?: 'evidence' | 'station' | 'npc' | 'gate' | 'mechanism'
}

export type ArchiveMapState = {
  x: number
  z: number
  yaw?: number
  cameraMode: CameraMode
  progress: number
  total: number
  evidencePins?: ArchiveMapPin[]
  dynamicMarkers?: ArchiveMapDynamicMarker[]
  nextTarget?: ArchiveMapNextTarget
}

export type ArchiveUiActions = {
  enter(): void
  toggleCamera(): void
  toggleNotebook(): void
  toggleQuality?(): void
  toggleMute?(): void
  closeInspection(): void
  closeNotebook?(): void
  backToNotebook?(): void
  inspectCollected?(id: string): void
  returnToArchive?(): void
  clearCategoryDiscoveries?(category: DiscoveryCategory): void
  resetProgress?(): void
  replayGame?(): void
  returnToMainMenu?(): void
  onToggleMap?(expanded: boolean): void
}

export type ArchiveUiState = {
  world?: 'archive' | 'land' | 'economy' | 'kingdom'
  objective: string
  nearby?: Pick<WorldEvidenceRecord, 'id' | 'title'>
  nearbyDeposit?: { id: string; label: string }
  nearbyStatue?: { id: string; title: string }
  nearbyGateway?: string
  nearbyActivity?: WorldHudState['nearbyActivity']
  landPortalOpen?: boolean
  economyPortalOpen?: boolean
  kingdomPortalOpen?: boolean
  zone?: string
  progress: number
  total: number
  clues?: string[]
  judgmentPassed?: boolean
  missionActive?: boolean
  missionComplete?: boolean
  map?: ArchiveMapState
  collected?: string[]
  kingdomMissions?: KingdomMissionId[]
  notebookEntries?: WorldEvidenceRecord[]
}

const CATEGORY_LABELS: Record<DiscoveryCategory, string> = {
  archive: 'قاعة الأرشيف',
  land: 'الأرض',
  economy: 'الاقتصاد',
  kingdom: 'المملكة',
}

export class ArchiveUi {
  private readonly root: HTMLElement
  private readonly boot: HTMLElement
  private readonly intro: HTMLElement
  private readonly enterButton: HTMLButtonElement
  private readonly enterButtonLabel: HTMLElement
  private readonly galleryLoadStatus: HTMLElement
  private galleryModelsReady = false
  private readonly shell: HTMLElement
  private readonly inspection: HTMLElement
  private readonly inspectionPanel: HTMLElement
  private readonly inspectionModeBadge: HTMLElement
  private readonly inspectionSavedPill: HTMLElement
  private readonly inspectionBody: HTMLElement
  private readonly backToNotebookBtn: HTMLButtonElement
  private readonly notebook: HTMLElement
  private readonly confirmModal: HTMLElement
  private readonly confirmTitleEl: HTMLElement
  private readonly confirmMessageEl: HTMLElement
  private readonly objectiveEl: HTMLElement
  private readonly promptEl: HTMLElement
  private readonly progressEl: HTMLElement
  private readonly progressBar: HTMLElement
  private readonly identityEl: HTMLElement
  private readonly brandIdentityEl: HTMLElement
  private readonly modeEl: HTMLElement
  private readonly settingsControl: HTMLElement
  private readonly settingsButton: HTMLButtonElement
  private readonly settingsPanel: HTMLElement
  private readonly qualityLabelEl: HTMLElement
  private readonly muteLabelEl: HTMLElement
  private readonly mapLabelEl: HTMLElement
  private readonly mapFootEl: HTMLElement
  private readonly mapPlayer: HTMLElement
  private readonly mapNextTarget: HTMLElement
  private readonly mapNextLabel: HTMLElement
  private readonly characterStatusEl: HTMLElement
  private readonly mapContainer: HTMLElement
  private readonly mapExpandButton: HTMLButtonElement
  private readonly finaleSubtitleEl: HTMLElement
  private readonly finaleCurtainEl: HTMLElement
  private inspectionOpen = false
  private notebookOpen = false
  private settingsOpen = false
  private confirmOpen = false
  private mapExpanded = false
  private mobileMapOpen = false
  private pendingClearCategory: DiscoveryCategory | null = null

  private lastObjective = ''
  private lastProgressKey = ''
  private lastMapPosKey = ''
  private lastMapYawDeg = Number.NaN
  private lastMapPinsKey = ''
  private lastMapDynamicKey = ''
  private lastMapNextKey = ''
  private lastMapWorld = ''
  private lastKingdomMissionsKey = ''
  private lastLandStateKey = ''
  private lastMode?: CameraMode
  private lastPromptKey = ''
  private lastZone = ''
  private lastCollectedKey = ''
  private activeWorld: 'archive' | 'land' | 'economy' | 'kingdom' = 'archive'
  private economyBriefingAccept?: () => void
  private economyStewardAccept?: () => void
  private bannerTimer = 0

  constructor(private readonly actions: ArchiveUiActions) {
    this.root = document.getElementById('ui')!
    this.root.innerHTML = this.template()
    this.boot = this.root.querySelector('.archive-boot')!
    this.intro = this.root.querySelector('.archive-intro')!
    this.enterButton = this.intro.querySelector<HTMLButtonElement>('[data-action="enter"]')!
    this.enterButtonLabel = this.enterButton.querySelector<HTMLElement>('.enter-button-label')!
    this.galleryLoadStatus = this.intro.querySelector<HTMLElement>('.gallery-load-status')!
    this.shell = this.root.querySelector('.archive-shell')!
    this.inspection = this.root.querySelector('.inspection-modal')!
    this.inspectionPanel = this.inspection.querySelector('.inspection-panel')!
    this.inspectionModeBadge = this.inspection.querySelector('.inspection-mode-badge')!
    this.inspectionSavedPill = this.inspection.querySelector('.inspection-saved-pill')!
    this.inspectionBody = this.inspection.querySelector('.inspection-body')!
    this.backToNotebookBtn = this.inspection.querySelector<HTMLButtonElement>('[data-action="back-to-notebook"]')!
    this.notebook = this.root.querySelector('.notebook-drawer')!
    this.confirmModal = this.root.querySelector('.confirm-modal')!
    this.confirmTitleEl = this.confirmModal.querySelector('.confirm-title')!
    this.confirmMessageEl = this.confirmModal.querySelector('.confirm-message')!
    this.objectiveEl = this.root.querySelector('.objective-copy')!
    this.promptEl = this.root.querySelector('.interaction-prompt')!
    this.progressEl = this.root.querySelector('.evidence-progress-copy')!
    this.progressBar = this.root.querySelector('.evidence-progress i')!
    this.identityEl = this.root.querySelector('.world-identity')!
    this.brandIdentityEl = this.root.querySelector('.brand-lockup small')!
    this.modeEl = this.root.querySelector('.mode-label')!
    this.settingsControl = this.root.querySelector('.settings-control')!
    this.settingsButton = this.root.querySelector<HTMLButtonElement>('.settings-button')!
    this.settingsPanel = this.root.querySelector('.settings-panel')!
    this.qualityLabelEl = this.root.querySelector('.quality-label')!
    this.muteLabelEl = this.root.querySelector('.mute-label')!
    this.mapLabelEl = this.root.querySelector('.map-label')!
    this.mapFootEl = this.root.querySelector('.map-foot')!
    this.mapPlayer = this.root.querySelector('.map-player')!
    this.mapNextTarget = this.root.querySelector('.map-next-target')!
    this.mapNextLabel = this.mapNextTarget.querySelector('.map-next-label')!
    this.mapContainer = this.root.querySelector('.archive-map')!
    this.mapExpandButton = this.root.querySelector<HTMLButtonElement>('.map-expand-button')!
    this.characterStatusEl = this.root.querySelector('.character-status')!
    this.finaleSubtitleEl = this.root.querySelector('.finale-subtitle')!
    this.finaleCurtainEl = this.root.querySelector('.finale-curtain')!
    this.setInert(this.inspection, true)
    this.setInert(this.notebook, true)
    this.setInert(this.settingsPanel, true)
    this.setInert(this.confirmModal, true)
    this.root.dataset.world = 'archive'
    this.root.addEventListener('click', event => this.onClick(event))
    this.root.addEventListener('pointerdown', event => event.stopPropagation())
    document.addEventListener('pointerdown', event => {
      if (!this.settingsOpen) return
      const target = event.target as Node | null
      if (target && !this.settingsControl.contains(target)) {
        this.closeSettings()
      }
    }, true)
  }

  get isBlockingInput(): boolean { return this.inspectionOpen || this.notebookOpen || this.confirmOpen || this.mapExpanded }
  get canEnterGame(): boolean { return this.galleryModelsReady }
  get isSettingsOpen(): boolean { return this.settingsOpen }
  get isConfirmOpen(): boolean { return this.confirmOpen }
  get isMapExpanded(): boolean { return this.mapExpanded }
  get isGameOverOpen(): boolean { return Boolean(this.root.querySelector('.game-over-screen')) }

  private setInert(el: HTMLElement, value: boolean): void {
    if ('inert' in el) (el as HTMLElement & { inert: boolean }).inert = value
  }

  setBootProgress(value: number): void {
    const bar = this.root.querySelector<HTMLElement>('.boot-progress i')
    if (bar) bar.style.transform = `scaleX(${Math.max(0.06, Math.min(1, value))})`
  }

  setGalleryLoadProgress(
    completed: number,
    total: number,
    currentModel?: string,
    missingOrFailedPaths: string[] = [],
  ): void {
    const ready = completed >= total
    this.galleryModelsReady = ready
    this.enterButton.disabled = !ready
    this.enterButton.setAttribute('aria-disabled', String(!ready))

    if (ready) {
      this.enterButtonLabel.textContent = 'دخول قاعة الأرشيف'
      this.galleryLoadStatus.textContent = missingOrFailedPaths.length > 0
        ? `اكتمل الفحص، لكن تعذّر تحميل ${missingOrFailedPaths.length} من النماذج. يمكنك الدخول ومتابعة اللعب.`
        : 'اكتمل تجهيز النماذج الخمسة. يمكنك الدخول الآن.'
      return
    }

    this.enterButtonLabel.textContent = 'جارٍ تجهيز قاعة الأرشيف…'
    const modelNames: Record<string, string> = {
      'narmer-palette': 'صلاية نعرمر',
      'thutmose-iii': 'تمثال تحتمس الثالث',
      'senusret-iii': 'تمثال سنوسرت الثالث',
      horemheb: 'تمثال حورمحب',
      hatshepsut: 'تمثال حتشبسوت',
    }
    const activeModel = currentModel ? modelNames[currentModel] ?? currentModel : ''
    this.galleryLoadStatus.textContent = activeModel
      ? `جارٍ تحميل ${activeModel} · تم تجهيز ${completed} من ${total}`
      : `تم تجهيز ${completed} من ${total} نماذج…`
  }

  showReady(): void {
    this.boot.classList.add('is-hidden')
    this.intro.classList.add('is-active')
  }

  enter(): void {
    this.hideGameOver()
    this.intro.classList.remove('is-active')
    this.shell.classList.add('is-live')
    this.shell.setAttribute('aria-hidden', 'false')
  }

  returnToMainMenuView(): void {
    this.hideGameOver()
    this.closeInspection()
    this.closeNotebook()
    this.closeSettings()
    this.closeConfirmModal()
    this.closeExpandedMap()
    this.closeMobileMap()
    this.boot.classList.add('is-hidden')
    this.shell.classList.remove('is-live')
    this.shell.setAttribute('aria-hidden', 'true')
    this.intro.classList.add('is-active')
  }

  setFinaleMode(active: boolean): void {
    this.root.classList.toggle('is-finale', active)
    if (active) {
      this.closeInspection()
      this.closeNotebook()
      this.closeSettings()
      this.closeConfirmModal()
      this.closeExpandedMap()
      this.closeMobileMap()
    } else {
      this.setFinaleSubtitle(null)
      this.setFinaleFade(0)
    }
  }

  setFinaleSubtitle(text: string | null): void {
    if (text) {
      this.finaleSubtitleEl.textContent = text
      this.finaleSubtitleEl.classList.add('is-visible')
    } else {
      this.finaleSubtitleEl.textContent = ''
      this.finaleSubtitleEl.classList.remove('is-visible')
    }
  }

  setFinaleFade(opacity: number): void {
    const clamped = Math.max(0, Math.min(1, opacity))
    this.finaleCurtainEl.style.opacity = clamped.toFixed(3)
  }

  setCameraMode(mode: CameraMode): void {
    if (this.lastMode === mode) return
    this.lastMode = mode
    this.modeEl.textContent = mode === 'first' ? 'منظور الشخص الأول' : 'منظور الشخص الثالث'
    this.root.querySelector('.camera-chip')?.classList.toggle('is-third', mode === 'third')
  }

  setQuality(quality: Quality): void {
    const label = quality === 'low' ? 'منخفضة' : quality === 'medium' ? 'متوسطة' : 'عالية'
    this.qualityLabelEl.textContent = `الدقة: ${label}`
  }

  setMuted(muted: boolean): void {
    this.muteLabelEl.textContent = muted ? 'الصوت: مكتوم' : 'الصوت: مفعل'
    this.root.querySelector('.mute-chip')?.classList.toggle('is-muted', muted)
  }

  setCharacterStatus(status: string): void {
    if (!this.lastZone) this.characterStatusEl.textContent = status
  }

  setProgress(progress: number, total: number, world: 'archive' | 'land' | 'economy' | 'kingdom' = 'archive'): void {
    const key = `${world}:${progress}/${total}`
    if (this.lastProgressKey === key) return
    this.lastProgressKey = key
    this.progressEl.innerHTML = world === 'land'
      ? `قرائن الأرض الموثقة <span dir="ltr">${progress} / ${total}</span>`
      : world === 'economy'
        ? `أنشطة الاقتصاد الموثقة <span dir="ltr">${progress} / ${total}</span>`
        : world === 'kingdom'
          ? `مهام الطبقات الاجتماعية <span dir="ltr">${progress} / ${total}</span>`
          : `تم استرجاع <span dir="ltr">${progress} / ${total}</span> من الأدلة`
    this.progressBar.style.transform = `scaleX(${total ? progress / total : 0})`
  }

  setObjective(objective: string): void {
    if (this.lastObjective === objective) return
    this.lastObjective = objective
    this.objectiveEl.textContent = objective
  }

  clearPrompt(world: 'archive' | 'land' | 'economy' | 'kingdom' = 'archive'): void {
    this.lastPromptKey = 'idle'
    this.promptEl.classList.remove('is-visible')
    this.promptEl.innerHTML = world === 'land'
      ? '<span class="prompt-muted">استكشف الأرض وتتبّع القرينة التالية</span>'
      : world === 'economy'
        ? '<span class="prompt-muted">تابع أنشطة الاقتصاد بين الحقول والسوق والمخزن</span>'
        : world === 'kingdom'
          ? '<span class="prompt-muted">استكشف المملكة وتعلّم أدوار الطبقات الاجتماعية</span>'
        : '<span class="prompt-muted">استكشف الأرشيف · يفتح المفتاح <span dir="ltr">N</span> دفتر التحقيق</span>'
  }

  private syncMapMeta(world: 'archive' | 'land' | 'economy' | 'kingdom'): void {
    if (this.lastMapWorld === world) return
    this.lastMapWorld = world
    if (world === 'land') {
      this.mapLabelEl.innerHTML = '<span class="status-dot"></span> خريطة الأرض'
      this.mapFootEl.innerHTML = `
        <span class="map-legend-item is-done"><i aria-hidden="true"><svg viewBox="0 0 12 12"><path d="M2.5 6.3L4.9 8.7L9.5 3.4"/></svg></i>مكتمل</span>
        <span class="map-legend-item is-available"><i aria-hidden="true"></i>متاح الآن</span>
        <span class="map-legend-item is-locked"><i aria-hidden="true"><svg viewBox="0 0 12 12"><rect x="2.8" y="5.4" width="6.4" height="4.8" rx="0.9"/><path d="M4.1 5.4V4a1.9 1.9 0 0 1 3.8 0v1.4"/></svg></i>مغلق</span>
        <span class="map-legend-item is-player"><i aria-hidden="true"></i>موقعك</span>`
    } else if (world === 'economy') {
      this.mapLabelEl.innerHTML = '<span class="status-dot"></span> خريطة الاقتصاد'
      this.mapFootEl.innerHTML = '<span>● موقعك</span><span>◎ الهدف التالي</span>'
    } else if (world === 'kingdom') {
      this.mapLabelEl.innerHTML = '<span class="status-dot"></span> خريطة المملكة'
      this.mapFootEl.innerHTML = '<span>● موقعك</span><span>◎ الهدف التالي</span>'
    } else {
      this.mapLabelEl.innerHTML = '<span class="status-dot"></span> خريطة الأرشيف'
      this.mapFootEl.innerHTML = '<span>● موقعك</span><span>◎ الهدف التالي</span>'
    }
  }

  sync(state: ArchiveUiState): void {
    const world = state.world ?? 'archive'
    this.syncMapMeta(world)
    this.setProgress(state.progress, state.total, world)
    if (world === 'kingdom') {
      this.syncKingdomMissions(state.kingdomMissions ?? [])
    } else if (world === 'land') {
      this.syncLandProgression(state)
    }

    if (state.map) {
      const mapPosKey = `${state.map.x.toFixed(3)},${state.map.z.toFixed(3)}`
      if (this.lastMapPosKey !== mapPosKey) {
        this.lastMapPosKey = mapPosKey
        this.mapPlayer.style.left = `${state.map.x * 100}%`
        this.mapPlayer.style.top = `${state.map.z * 100}%`
      }

      const yaw = state.map.yaw ?? Math.PI
      const deg = Math.round((Math.atan2(Math.sin(yaw), -Math.cos(yaw)) * 180) / Math.PI)
      if (this.lastMapYawDeg !== deg) {
        this.lastMapYawDeg = deg
        this.mapPlayer.style.transform = `translate(-50%, -50%) rotate(${deg}deg)`
      }

      if (state.map.evidencePins) {
        const pinsKey = `${world}|` + state.map.evidencePins.map(p => `${p.id}:${p.x.toFixed(3)},${p.z.toFixed(3)}:${p.collected ? 1 : 0}`).join('|')
        if (this.lastMapPinsKey !== pinsKey) {
          this.lastMapPinsKey = pinsKey
          for (const pin of state.map.evidencePins) {
            const pinEl = this.root.querySelector<HTMLElement>(`[data-map-pin="${pin.id}"]`)
            if (pinEl) {
              pinEl.style.left = `${pin.x * 100}%`
              pinEl.style.top = `${pin.z * 100}%`
              pinEl.classList.toggle('is-collected', pin.collected)
            }
          }
        }
      }

      if (state.map.dynamicMarkers) {
        const dynKey = state.map.dynamicMarkers.map(m => `${m.id}:${m.x.toFixed(3)},${m.z.toFixed(3)}:${m.active ? 1 : 0}`).join('|')
        if (this.lastMapDynamicKey !== dynKey) {
          this.lastMapDynamicKey = dynKey
          for (const marker of state.map.dynamicMarkers) {
            const el = this.root.querySelector<HTMLElement>(`[data-map-dynamic="${marker.id}"]`)
            if (el) {
              el.style.left = `${marker.x * 100}%`
              el.style.top = `${marker.z * 100}%`
              el.classList.toggle('is-active', Boolean(marker.active))
            }
          }
        }
      }

      const nextTarget = state.map.nextTarget
      const nextKey = nextTarget
        ? `${nextTarget.x.toFixed(3)},${nextTarget.z.toFixed(3)},${nextTarget.kind ?? ''},${nextTarget.label}`
        : 'none'
      if (this.lastMapNextKey !== nextKey) {
        this.lastMapNextKey = nextKey
        if (nextTarget) {
          this.mapNextTarget.hidden = false
          this.mapNextTarget.style.left = `${(nextTarget.x * 100).toFixed(2)}%`
          this.mapNextTarget.style.top = `${(nextTarget.z * 100).toFixed(2)}%`
          this.mapNextTarget.dataset.kind = nextTarget.kind ?? 'station'
          this.mapNextTarget.classList.toggle('is-edge-left', nextTarget.x < 0.28)
          this.mapNextTarget.classList.toggle('is-edge-right', nextTarget.x > 0.72)
          this.mapNextTarget.classList.toggle('is-edge-top', nextTarget.z < 0.22)
          this.mapNextLabel.textContent = nextTarget.label
        } else {
          this.mapNextTarget.hidden = true
        }
      }

      this.setCameraMode(state.map.cameraMode)
    }

    if (this.isBlockingInput) return

    this.setObjective(state.objective)

    if (state.zone && this.lastZone !== state.zone) {
      this.lastZone = state.zone
      this.characterStatusEl.textContent = state.zone
    }

    const archiveComplete = world === 'archive' && state.total > 0 && state.progress >= state.total
    const promptKey = state.nearbyDeposit
      ? `deposit:${state.nearbyDeposit.id}`
      : state.nearby
      ? `ev:${state.nearby.id}`
      : state.nearbyStatue
        ? `st:${state.nearbyStatue.id}`
        : state.nearbyActivity
          ? `act:${state.nearbyActivity.id}:${state.nearbyActivity.label}`
            : state.nearbyGateway
              ? `gw:${state.nearbyGateway}:${archiveComplete && state.nearbyGateway === 'الأرض' ? (state.landPortalOpen !== false ? 'open' : 'opening') : state.nearbyGateway === 'الاقتصاد' ? (state.economyPortalOpen ? 'open' : 'sealed') : state.nearbyGateway === 'المملكة' ? (state.kingdomPortalOpen ? 'open' : 'sealed') : 'sealed'}`
            : 'idle'
    if (this.lastPromptKey !== promptKey) {
      this.lastPromptKey = promptKey
      this.promptEl.classList.toggle('is-visible', Boolean(state.nearbyDeposit || state.nearby || state.nearbyStatue || state.nearbyActivity || state.nearbyGateway))
      if (state.nearbyDeposit) {
        this.promptEl.innerHTML = `<span class="prompt-key" dir="ltr">E</span><span>أودع <b>${this.escape(state.nearbyDeposit.label)}</b> في موضعها</span>`
      } else if (state.nearby) {
        this.promptEl.innerHTML = `<span class="prompt-key" dir="ltr">E</span><span>فحص <b>${this.escape(state.nearby.title)}</b></span>`
      } else if (state.nearbyStatue) {
        const labelPrefix = world === 'archive' ? 'تمثال ' : ''
        this.promptEl.innerHTML = `<span class="prompt-key" dir="ltr">E</span><span>فحص <b>${labelPrefix}${this.escape(state.nearbyStatue.title)}</b></span>`
      } else if (state.nearbyActivity) {
        this.promptEl.innerHTML = `<span class="prompt-key" dir="ltr">E</span><span>${this.escape(state.nearbyActivity.label)}</span>`
      } else if (state.nearbyGateway) {
        this.promptEl.innerHTML = (world === 'land' || world === 'economy' || world === 'kingdom')
          ? (state.nearbyGateway.includes('مغلقة')
            ? `<span class="prompt-muted"><b>${this.escape(state.nearbyGateway)}</b></span>`
            : `<span class="prompt-portal"><b>${this.escape(state.nearbyGateway)}</b> — اعبر البوابة للعودة (أو اضغط <span dir="ltr">E</span>)</span>`)
          : archiveComplete && state.nearbyGateway === 'الأرض'
            ? state.landPortalOpen !== false
              ? `<span class="prompt-portal">بوابة الأرض مفتوحة — <b>اعبر البوابة للدخول إلى الأرض</b></span>`
              : `<span class="prompt-muted">تُفتح بوابة <b>الأرض</b> وتتوهج البوابة — استعد للعبور</span>`
              : state.nearbyGateway === 'الاقتصاد' && state.economyPortalOpen
              ? `<span class="prompt-portal">بوابة الاقتصاد مفتوحة — <b>اعبر البوابة للدخول إلى الاقتصاد</b></span>`
              : state.nearbyGateway === 'المملكة' && state.kingdomPortalOpen
                ? `<span class="prompt-portal">بوابة المملكة مفتوحة — <b>اعبر البوابة للدخول إلى المملكة</b></span>`
              : `<span class="prompt-muted">بوابة <b>${this.escape(state.nearbyGateway)}</b> المختومة — تفتح في الفصول القادمة</span>`
      } else {
        this.promptEl.innerHTML = world === 'land'
          ? '<span class="prompt-muted">استكشف الأرض · يفتح المفتاح <span dir="ltr">N</span> سجل التحقيق</span>'
          : world === 'economy'
            ? '<span class="prompt-muted">تابع سجل الزراعة بين الحقول والسوق والمخزن</span>'
            : world === 'kingdom'
              ? '<span class="prompt-muted">تجوّل بين أحياء المملكة · اضغط <span dir="ltr">N</span> للسجل أو <span dir="ltr">M</span> للخريطة</span>'
              : '<span class="prompt-muted">استكشف الأرشيف · يفتح المفتاح <span dir="ltr">N</span> دفتر التحقيق</span>'
      }
    }

    if (state.collected) this.setCollected(state.collected)
    if (state.notebookEntries) {
      this.setLandNotebookEntries(state.notebookEntries.filter(entry => !entry.id.startsWith('economy-')))
      this.setEconomyNotebookEntries(state.notebookEntries.filter(entry => entry.id.startsWith('economy-')))
    }
  }

  setCollected(collected: string[]): void {
    const collectedKey = collected.slice().sort().join(',')
    if (this.lastCollectedKey === collectedKey) return
    this.lastCollectedKey = collectedKey
    for (const record of [...EVIDENCE, ...ECONOMY_EVIDENCE, KINGDOM_EVIDENCE, ...LAND_CLUES, LAND_EVIDENCE]) {
      const has = collected.includes(record.id)
      const row = this.root.querySelector<HTMLElement>(`[data-notebook-evidence="${record.id}"]`)
      row?.classList.toggle('is-collected', has)
      row?.setAttribute('aria-disabled', String(!has))
      const stateEl = row?.querySelector('.evidence-row-state')
      if (stateEl) stateEl.textContent = has ? 'مؤرشف · عرض السجل' : 'غير مكتشف'
    }
    const archiveCount = EVIDENCE.filter(r => collected.includes(r.id)).length
    const landItems = [...LAND_CLUES, LAND_EVIDENCE]
    const landCount = landItems.filter(r => collected.includes(r.id)).length
    const economyCount = ECONOMY_EVIDENCE.filter(r => collected.includes(r.id)).length
    const setCount = (category: DiscoveryCategory, count: number, total: number) => {
      const el = this.root.querySelector<HTMLElement>(`[data-category-count="${category}"]`)
      if (el) el.textContent = `${count} / ${total}`
    }
    setCount('archive', archiveCount, EVIDENCE.length)
    setCount('economy', economyCount, ECONOMY_EVIDENCE.length)
    setCount('kingdom', Number(collected.includes(KINGDOM_EVIDENCE.id)), 1)
    setCount('land', landCount, landItems.length)
  }

  setLandNotebookEntries(entries: WorldEvidenceRecord[]): void {
    void entries
  }

  setEconomyNotebookEntries(entries: WorldEvidenceRecord[]): void {
    void entries
  }

  private renderTerms(terms: EvidenceTerm[], heading: string): string {
    const items = terms.map(item => `
      <div class="edu-term-item">
        <dt>${this.escape(item.term)}</dt>
        <dd>${this.escape(item.definition)}</dd>
      </div>`).join('')
    return `
      <section class="edu-section">
        <h3>${this.escape(heading)}</h3>
        <dl class="edu-terms">${items}</dl>
      </section>`
  }

  showDiscovery(record: WorldEvidenceRecord | undefined, world: 'archive' | 'land' | 'economy' | 'kingdom' = 'archive'): void {
    if (!record) return
    if (this.settingsOpen) this.closeSettings()
    this.inspectionOpen = true
    this.setInert(this.inspection, false)
    this.inspection.classList.remove('is-judgment')
    this.inspection.classList.add('is-open')
    this.inspection.setAttribute('aria-hidden', 'false')
    this.inspectionPanel.dataset.mode = 'discovery'
    this.inspectionModeBadge.textContent = 'اكتشاف جديد'
    this.inspectionSavedPill.textContent = world === 'land'
      ? 'تم الحفظ تلقائيًا في سجل الأرض'
      : world === 'economy'
        ? 'تم الحفظ تلقائيًا في سجل الاقتصاد'
        : world === 'kingdom'
          ? 'تم الحفظ تلقائيًا في سجل المملكة'
        : 'تم الحفظ تلقائيًا في الأرشيف'
    this.inspection.querySelector('.inspection-kicker')!.textContent = record.location
    this.inspection.querySelector('.inspection-title')!.textContent = record.title
    const d = record.discovery
    this.inspectionBody.innerHTML = `
      <p class="inspection-description">${this.escape(d.explanation)}</p>
      ${this.renderTerms(d.terms, 'تعاريف مبسطة')}
      <section class="edu-section edu-significance">
        <h3>الأهمية التاريخية</h3>
        <p>${this.escape(d.significance)}</p>
      </section>
      <section class="edu-section edu-reference">
        <h3>المرجع في الكتاب المدرسي</h3>
        <p>${this.escape(d.reference)}</p>
      </section>
      ${world === 'land' && record.id === LAND_EVIDENCE.id ? `
      <section class="edu-section edu-significance">
        <h3>البردية في حوزتك · الخطوة التالية</h3>
        <p>أصبحت البردية المفقودة الآن بحوزتك — ستحتفظ بها معك دون تسليمها لأي شخصية. عُد مباشرة إلى قاعة الأرشيف لاستكمال السجل التاريخي.</p>
      </section>` : ''}
      <div class="clue-card">
        <span>التمييز بين التاريخ واللعبة</span>
        <p class="inspection-fiction">${this.escape(d.fictionalNote)}</p>
      </div>`
    this.backToNotebookBtn.hidden = true
    this.inspectionPanel.scrollTop = 0
  }

  showEconomyBriefing(accept: () => void): void {
    this.economyBriefingAccept = accept
    if (this.settingsOpen) this.closeSettings()
    this.inspectionOpen = true
    this.setInert(this.inspection, false)
    this.inspection.classList.remove('is-judgment')
    this.inspection.classList.add('is-open')
    this.inspection.setAttribute('aria-hidden', 'false')
    this.inspectionPanel.dataset.mode = 'briefing'
    this.inspectionModeBadge.textContent = 'تكليف جديد'
    this.inspectionSavedPill.textContent = 'استمع إلى الكاتب ثم اقبل التحقيق'
    this.inspection.querySelector('.inspection-kicker')!.textContent = 'مخزن الحبوب — القرية'
    this.inspection.querySelector('.inspection-title')!.textContent = 'تكليف الكاتب'
    this.inspectionBody.innerHTML = '<p class="inspection-description">اختفى سجل الزراعة المفقود من مخزن الحبوب.</p><section class="edu-section"><h3>ما الذي كان في السجل؟</h3><p>كان يحتوي على معلومات عن المحاصيل والحصاد وكميات الحبوب المخزنة.</p></section><section class="edu-section edu-significance"><h3>لماذا يهم العثور عليه؟</h3><p>قد يكشف السجل مسار الحبوب ويصل بين الحقول والقنوات والمخزن، ويساعدنا على فهم القرينة الناقصة.</p></section><button type="button" class="quiet-button" data-action="accept-economy-briefing">أقبل التحقيق</button>'
    this.backToNotebookBtn.hidden = true
    this.inspectionPanel.scrollTop = 0
  }

  showEconomyStewardMapModal(accept: () => void): void {
    this.economyStewardAccept = accept
    if (this.settingsOpen) this.closeSettings()
    this.inspectionOpen = true
    this.setInert(this.inspection, false)
    this.inspection.classList.remove('is-judgment')
    this.inspection.classList.add('is-open')
    this.inspection.setAttribute('aria-hidden', 'false')
    this.inspectionPanel.dataset.mode = 'briefing'
    this.inspectionModeBadge.textContent = 'شرح خريطة الزراعة'
    this.inspectionSavedPill.textContent = 'المشرف الزراعي · مبنى الإدارة'
    this.inspection.querySelector('.inspection-kicker')!.textContent = 'ساحة مبنى الإدارة — خريطة تنظيم الزراعة والري'
    this.inspection.querySelector('.inspection-title')!.textContent = 'كيف تقرأ خريطة الاقتصاد؟'
    this.inspectionBody.innerHTML = `
      <p class="inspection-description">أهلًا بك أيها المحقق. تعرض هذه الخريطة الجدارية كيف تنظّم الدولة الري والزراعة والتخزين والنقل والتبادل عبر الوادي.</p>
      <section class="edu-section">
        <h3>المواقع الرئيسية على الخريطة</h3>
        <dl class="edu-terms">
          <div class="edu-term-item"><dt>نهر النيل ومرسى السوق</dt><dd>الممر المائي شرقًا حيث تنطلق القوارب من المرفأ وتدخل قناة السوق شمالًا لإفراغ الحبوب والسمك.</dd></div>
          <div class="edu-term-item"><dt>قنوات الري وبوابة الري</dt><dd>توزّع القنوات الثلاث ماء النيل من البوابة نحو حقول البذر والحصاد في غرب الوادي ووسطه.</dd></div>
          <div class="edu-term-item"><dt>السوق والميزان ومبنى الإدارة</dt><dd>في السوق تُوزن الحبوب ويُبادل السمك، وهنا في مبنى الإدارة تُراجع سجلات الدولة وتُقارن بسجل التجارة القديم.</dd></div>
          <div class="edu-term-item"><dt>المخزن والكاتب وبوابة العودة</dt><dd>يقع مخزن الحبوب جنوب شرق القرية حيث ينتظرك الكاتب أمام مدخل المخزن، وتعود من البوابة الجنوبية إلى الأرشيف بعد إتمام المهام.</dd></div>
        </dl>
      </section>
      <section class="edu-section">
        <h3>دليل الرموز والألوان</h3>
        <dl class="edu-terms">
          <div class="edu-term-item"><dt>الأزرق (نهر / قناة)</dt><dd>يشير إلى نهر النيل وقنوات الري الثلاث ومرسى السوق.</dd></div>
          <div class="edu-term-item"><dt>الأخضر والذهبي (حقول البذر والحصاد)</dt><dd>الأخضر لحقول الزراعة والبذر، والذهبي لحقول القمح الناضج الجاهزة للحصاد.</dd></div>
          <div class="edu-term-item"><dt>الحجري والبنّي (مبانٍ ومخزن)</dt><dd>يمثّل مبنى الإدارة والسوق ومخزن الحبوب وبيوت القرية والمرفأ.</dd></div>
          <div class="edu-term-item"><dt>النقطة المضيئة (◎ الهدف التالي)</dt><dd>تتحرك تلقائيًا على الخريطة المصغّرة لإرشادك إلى النشاط أو الشخصية التالية فور إتمام كل خطوة.</dd></div>
        </dl>
      </section>
      <section class="edu-section edu-significance">
        <h3>خطوتك التالية</h3>
        <p>تابع الآن إلى منضدتَي القراءة أسفل الرواق لمقارنة سجل السوق القديم بسجل الدولة واكتشاف فرق الكمية.</p>
      </section>
      <button type="button" class="quiet-button" data-action="accept-economy-steward-map">فهمت الخريطة · متابعة التحقيق</button>`
    this.backToNotebookBtn.hidden = true
    this.inspectionPanel.scrollTop = 0
  }

  showKingdomDialogue(
    missionId: KingdomMissionId,
    speaker: 'pharaoh' | 'vizier' | 'craftsman' | 'worker',
    stage: 'briefing' | 'progress' | 'complete',
    paletteInspection = false,
  ): void {
    const names = { pharaoh: 'الفرعون', vizier: 'الوزير', craftsman: 'الحرفي الماهر', worker: 'العامل الصناعي' } as const
    const classes = {
      pharaoh: 'الطبقة الأولى: الفرعون وأسرته. تمثل هذه الطبقة قمة المجتمع والسلطة الملكية في الدرس.',
      vizier: 'الطبقة الثانية: الوزير والحكام الإقليميون والكهنة. تشمل مسؤولياتها الإدارة المركزية وإدارة شؤون الدولة.',
      craftsman: 'الطبقة الثالثة: موظفو الحكومة والفنانون والحرفيون المهرة. تسهم هذه الفئات في الإدارة والفنون وصناعة الأدوات والمباني.',
      worker: 'الطبقة الرابعة: العمال الزراعيون والصناعيون والرعاة وعمال المناجم. تقوم هذه الفئات بأعمال الإنتاج والصناعة والرعي والتعدين.',
    } as const
    const missionText: Record<KingdomMissionId, string> = {
      'pharaoh-governor': 'مهمتك: اتجه إلى مكتب الحاكم الإقليمي (شمال غرب المدينة)، افحص الفوضى على المكتب، التقط «السجل الإداري غير المكتمل» بالضغط على (E)، ثم عد لتسليمه للفرعون.',
      'vizier-grain': 'مهمتك (٣ خطوات في مخزن الغلال): بعد قبول المهمة لن تتكرر هذه النافذة — نفّذ الخطوات مباشرة بالمفتاح (E): ١) عاين سجل المخزن، ٢) افحص الصوامع الثلاث (١/٣، ٢/٣، ٣/٣)، ٣) صحح السجل ثم عد لإبلاغ الوزير.',
      'craftsman-bricks': 'مهمتك (٣ خطوات في ورشة الطوب): لن تتكرر نافذة الشرح أثناء العمل — نفّذ مباشرة بالمفتاح (E): ١) اخلط طين النيل بالقش، ٢) اكبس ٣ لبنات من الطوب (١/٣، ٢/٣، ٣/٣)، ٣) رمّم الجدار المتضرر ثم أبلغ الحرفي.',
      'worker-textiles': 'مهمتك (٣ خطوات في دار النسيج): نفّذ العمل مباشرة بالمفتاح (E) دون توقف: ١) جهّز خيوط السدى على النول، ٢) مرّر المكوك ٣ مرات (١/٣، ٢/٣، ٣/٣)، ٣) أتمّ نسج الكتان ثم أبلغ العامل.',
    }
    const stageText = paletteInspection
      ? 'عاين الفرعون قطعة صلاية نعرمر المنحوتة التي احتفظت بها، وأكّد ارتباطها برموز توحيد مصر المبكر دون أن يتسلّمها أو يحتفظ بها.\n\nالقطعة المادية ما تزال بحوزتك وحدك. اتجه نحو بوابة العودة شمالًا واعبرها إلى قاعة الأرشيف لاستكمال صلاية نعرمر في الآلية المركزية.'
      : stage === 'briefing'
        ? `${classes[speaker]}\n\n${missionText[missionId]}`
        : stage === 'complete'
          ? 'أحسنت. اكتملت المهمة التعليمية بنجاح، وسُجل تقدمك تلقائيًا.'
          : 'تابع الخطوة التالية في الهدف الظاهر أعلى الشاشة.'
    if (this.settingsOpen) this.closeSettings()
    this.inspectionOpen = true
    this.setInert(this.inspection, false)
    this.inspection.classList.remove('is-judgment')
    this.inspection.classList.add('is-open')
    this.inspection.setAttribute('aria-hidden', 'false')
    this.inspectionPanel.dataset.mode = paletteInspection ? 'discovery' : 'briefing'
    this.inspectionModeBadge.textContent = paletteInspection
      ? 'معاينة ومناقشة تاريخية'
      : stage === 'complete' ? 'اكتملت المهمة' : 'حوار تعليمي'
    this.inspectionSavedPill.textContent = paletteInspection
      ? 'القطعة ما تزال بحوزتك · سجل المملكة'
      : 'يُحفظ التقدم تلقائيًا في سجل المملكة'
    this.inspection.querySelector('.inspection-kicker')!.textContent = paletteInspection
      ? 'القصر الملكي · الفرعون'
      : 'المملكة — الحياة الاجتماعية في مصر الفرعونية'
    this.inspection.querySelector('.inspection-title')!.textContent = paletteInspection
      ? 'مناقشة قطعة صلاية نعرمر مع الفرعون'
      : `${names[speaker]} · ${missionId === 'pharaoh-governor' ? 'الحاكم المهمل' : missionId === 'vizier-grain' ? 'مخازن الغلال' : missionId === 'craftsman-bricks' ? 'الطوب اللبن' : 'صناعة النسيج'}`
    const noteText = paletteInspection
      ? 'تستند فكرة صلاية نعرمر إلى أثر تاريخي حقيقي يوثّق توحيد مصر المبكر، بينما يظل هذا اللقاء الحواري والجزء المفقود عناصر قصصية متخيّلة داخل اللعبة.'
      : 'معلومات الطبقات مستندة إلى الدرس المدرسي، أما المهمة والأحداث المحددة فهي سيناريو تعليمي متخيّل داخل اللعبة.'
    this.inspectionBody.innerHTML = `<p class="inspection-description">${this.escape(stageText).replace(/\n/g, '<br><br>')}</p><div class="clue-card"><span>تمييز التاريخ عن اللعبة</span><p class="inspection-fiction">${this.escape(noteText)}</p></div>`
    this.backToNotebookBtn.hidden = true
    this.inspectionPanel.scrollTop = 0
  }

  showHandoverModal(config: {
    kicker: string
    title: string
    badge: string
    pill: string
    description: string
    nextStep: string
  }): void {
    if (this.settingsOpen) this.closeSettings()
    this.inspectionOpen = true
    this.setInert(this.inspection, false)
    this.inspection.classList.remove('is-judgment')
    this.inspection.classList.add('is-open')
    this.inspection.setAttribute('aria-hidden', 'false')
    this.inspectionPanel.dataset.mode = 'discovery'
    this.inspectionModeBadge.textContent = config.badge
    this.inspectionSavedPill.textContent = config.pill
    this.inspection.querySelector('.inspection-kicker')!.textContent = config.kicker
    this.inspection.querySelector('.inspection-title')!.textContent = config.title
    this.inspectionBody.innerHTML = `
      <p class="inspection-description">${this.escape(config.description)}</p>
      <section class="edu-section edu-significance">
        <h3>الخطوة التالية نحو قاعة الأرشيف</h3>
        <p>${this.escape(config.nextStep)}</p>
      </section>`
    this.backToNotebookBtn.hidden = true
    this.inspectionPanel.scrollTop = 0
  }

  showArchiveEntry(record: EvidenceRecord | undefined): void {
    if (!record) return
    if (this.settingsOpen) this.closeSettings()
    this.inspectionOpen = true
    this.setInert(this.inspection, false)
    this.inspection.classList.add('is-open')
    this.inspection.setAttribute('aria-hidden', 'false')
    this.inspectionPanel.dataset.mode = 'archive'
    this.inspectionModeBadge.textContent = 'سجل الأرشيف الكامل'
    this.inspectionSavedPill.textContent = 'محفوظ في الأرشيف التعليمي'
    this.inspection.querySelector('.inspection-kicker')!.textContent = record.location
    this.inspection.querySelector('.inspection-title')!.textContent = record.title
    const a = record.archive
    const detailSections = a.sections.map(sec => `
      <section class="edu-section edu-detail">
        <h3>${this.escape(sec.heading)}</h3>
        <p>${this.escape(sec.body)}</p>
      </section>`).join('')
    const limitationBlock = a.textbookLimitation
      ? `<div class="distinction-item is-scope"><b>حدود تغطية الكتاب المدرسي</b><p>${this.escape(a.textbookLimitation)}</p></div>`
      : ''
    this.inspectionBody.innerHTML = `
      <p class="inspection-description">${this.escape(a.intro)}</p>
      ${detailSections}
      ${this.renderTerms(a.terms, 'المصطلحات والمفاهيم الأساسية')}
      <section class="edu-section edu-significance">
        <h3>الأهمية التاريخية</h3>
        <p>${this.escape(a.significance)}</p>
      </section>
      <section class="edu-section edu-reference">
        <h3>المرجع في الكتاب المدرسي</h3>
        <p>${this.escape(a.reference)}</p>
      </section>
      <section class="distinction-block">
        <h3>التمييز بين حقائق الكتاب المدرسي وعناصر اللعبة</h3>
        <div class="distinction-item is-fact"><b>حقائق مدعومة بالكتاب المدرسي</b><p>${this.escape(a.textbookFacts)}</p></div>
        ${limitationBlock}
        <div class="distinction-item is-fiction"><b>عناصر متخيّلة خاصة باللعبة</b><p>${this.escape(a.fictionalElements)}</p></div>
      </section>`
    this.backToNotebookBtn.hidden = false
    this.inspectionPanel.scrollTop = 0
  }

  showStatueInfo(statue: StatueInfo | undefined): void {
    if (!statue) return
    if (this.settingsOpen) this.closeSettings()
    this.inspectionOpen = true
    this.setInert(this.inspection, false)
    this.inspection.classList.add('is-open')
    this.inspection.setAttribute('aria-hidden', 'false')
    this.inspectionPanel.dataset.mode = 'statue'
    this.inspectionModeBadge.textContent = statue.subtitle
    this.inspectionSavedPill.textContent = 'عرض تعليمي · خارج عدّاد الأدلة'
    this.inspection.querySelector('.inspection-kicker')!.textContent = statue.location
    this.inspection.querySelector('.inspection-title')!.textContent = statue.title
    this.inspectionBody.innerHTML = `
      <section class="edu-section statue-fact-section">
        <h3>المعلومة التاريخية</h3>
        <p class="inspection-description">${this.escape(statue.fact)}</p>
      </section>
      <section class="edu-section edu-reference">
        <h3>المرجع في الكتاب المدرسي</h3>
        <p>${this.escape(statue.reference)}</p>
      </section>`
    this.backToNotebookBtn.hidden = true
    this.inspectionPanel.scrollTop = 0
  }

  showJudgmentModal(
    initialAnswers: JudgmentAnswers,
    onAnswer: (stageId: string, optionId: string) => JudgmentAnswer | undefined,
    onComplete: () => boolean,
    onStageVisual?: (mood: 'idle' | 'tilted' | 'weighing' | 'balanced', focus?: JudgmentFocus) => void,
    onRetry?: () => boolean,
  ): void {
    if (this.settingsOpen) this.closeSettings()
    this.inspectionOpen = true
    this.setInert(this.inspection, false)
    this.inspection.classList.add('is-open', 'is-judgment')
    this.inspection.setAttribute('aria-hidden', 'false')
    this.inspectionPanel.dataset.mode = 'statue'
    this.inspectionModeBadge.textContent = 'تفاعل تعليمي · محاكمة الميت'
    this.inspection.querySelector('.inspection-kicker')!.textContent = 'قاعة الحساب وميزان ماعت · ٤٢ قاضيًا'
    this.inspection.querySelector('.inspection-title')!.textContent = JUDGMENT_CHALLENGE.title
    this.backToNotebookBtn.hidden = true

    const stages = JUDGMENT_CHALLENGE.stages
    let answers: JudgmentAnswers = Object.fromEntries(
      Object.entries(initialAnswers).map(([id, answer]) => [id, { ...answer }]),
    )
    const firstUnansweredIndex = () => {
      const index = stages.findIndex(stage => (stage.options?.length ?? 0) > 0 && !answers[stage.id])
      return index >= 0 ? index : stages.length - 1
    }
    let stageIndex = firstUnansweredIndex()
    let completionReported = false

    const renderStage = () => {
      const stage = stages[stageIndex]
      const options = stage.options ?? []
      const isFinalStage = options.length === 0
      const verdict = evaluateJudgmentVerdict(answers)
      const confirmedPassed = isFinalStage && verdict.passed
        ? (completionReported || (completionReported = onComplete(), completionReported))
        : false
      const effectivePassed = isFinalStage && verdict.passed && confirmedPassed
      const displayVerdict = isFinalStage && verdict.passed && !confirmedPassed
        ? {
            ...verdict,
            passed: false,
            gateUnlocked: false,
            headline: 'تعذّر تثبيت نتيجة المحاكمة — بوابة حقل القصب مغلقة',
            verdictMessage: 'تعذّر تثبيت نتيجة المحاكمة؛ بوابة حقل القصب ما زالت مغلقة.',
            buttonLabel: 'إغلاق المحاكمة',
          }
        : verdict

      const initialMood: 'idle' | 'tilted' | 'weighing' | 'balanced' =
        stage.id === 'anubis-weighing'
          ? 'weighing'
          : isFinalStage
            ? (effectivePassed ? 'balanced' : 'tilted')
            : 'idle'
      onStageVisual?.(initialMood, stage.focus)
      this.inspectionSavedPill.textContent = isFinalStage ? displayVerdict.stepLabel : stage.stepLabel

      const stagePills = stages.map((st, idx) => {
        if ((st.options?.length ?? 0) === 0) {
          const cls = isFinalStage && displayVerdict.allAnswered
            ? (effectivePassed ? 'is-done' : 'is-wrong')
            : idx === stageIndex
              ? 'is-active'
              : ''
          const state = isFinalStage && displayVerdict.allAnswered
            ? (effectivePassed ? 'تم اجتياز المحاكمة' : 'لم يتم اجتياز المحاكمة')
            : 'النتيجة النهائية'
          return `<span class="judgment-stage-pill ${cls}" aria-label="${state}" title="${state}">${idx + 1}</span>`
        }
        const answer = answers[st.id]
        const cls = answer ? (answer.correct ? 'is-done' : 'is-wrong') : idx === stageIndex ? 'is-active' : ''
        const state = answer ? (answer.correct ? 'تمت الإجابة الصحيحة' : 'تمت الإجابة الخاطئة') : 'لم تتم الإجابة'
        return `<span class="judgment-stage-pill ${cls}" aria-label="${state}" title="${state}">${idx + 1}</span>`
      }).join('')

      const optionsHtml = options.map(opt => `
        <button type="button" class="judgment-option-btn" data-judgment-option="${opt.id}">
          ${this.escape(opt.label)}
        </button>`).join('')

      const initialScaleClass = initialMood === 'balanced' ? 'is-balanced' : initialMood === 'tilted' ? 'is-tilted' : ''
      const stageTitle = isFinalStage ? displayVerdict.headline : stage.title
      const prompt = isFinalStage ? displayVerdict.verdictMessage : stage.prompt
      const historicalNote = isFinalStage ? displayVerdict.historicalNote : stage.historicalNote
      const feedback = isFinalStage ? displayVerdict.summaryLabel : ''
      const finalButtonLabel = isFinalStage ? displayVerdict.buttonLabel : stage.nextButtonLabel
      const canRetry = isFinalStage && displayVerdict.outcome === 'failed'
      const retryButtonHtml = canRetry
        ? '<button type="button" class="collect-button judgment-retry-btn" data-judgment-retry>إعادة المحاكمة</button>'
        : ''
      const nextButtonClass = canRetry ? 'quiet-button judgment-next-btn' : 'collect-button judgment-next-btn'

      this.inspectionBody.innerHTML = `
        <div class="judgment-stage-bar">
          <div class="judgment-stage-pills">${stagePills}</div>
          <span class="judgment-stage-title">${this.escape(stageTitle)}</span>
        </div>
        <p class="judgment-historical-note">${this.escape(historicalNote)}</p>
        <p class="inspection-description">${this.escape(prompt)}</p>
        <div class="judgment-scale-visual ${initialScaleClass}">
          <div class="judgment-pan"><span>القلب</span><b>⚖</b></div>
          <div class="judgment-beam"></div>
          <div class="judgment-pan"><span>ريشة ماعت</span><b>🪶</b></div>
        </div>
        ${options.length > 0 ? `<div class="judgment-options">${optionsHtml}</div>` : ''}
        <div class="judgment-feedback" role="status">${this.escape(feedback)}</div>
        <div class="judgment-next-wrap" ${isFinalStage ? '' : 'hidden'}>
          ${retryButtonHtml}
          <button type="button" class="${nextButtonClass}">${this.escape(finalButtonLabel)}</button>
        </div>
        <p class="judgment-disclaimer">${this.escape(JUDGMENT_CHALLENGE.reconstructionNote)}</p>`
      this.inspectionPanel.scrollTop = 0

      const buttons = this.inspectionBody.querySelectorAll<HTMLButtonElement>('[data-judgment-option]')
      const scaleEl = this.inspectionBody.querySelector<HTMLElement>('.judgment-scale-visual')
      const feedbackEl = this.inspectionBody.querySelector<HTMLElement>('.judgment-feedback')
      const nextWrap = this.inspectionBody.querySelector<HTMLElement>('.judgment-next-wrap')
      const nextBtn = this.inspectionBody.querySelector<HTMLButtonElement>('.judgment-next-btn')
      const retryBtn = this.inspectionBody.querySelector<HTMLButtonElement>('[data-judgment-retry]')

      if (isFinalStage && retryBtn) {
        retryBtn.onclick = () => {
          if (onRetry && !onRetry()) return
          answers = {}
          completionReported = false
          stageIndex = 0
          renderStage()
        }
      }

      if (isFinalStage && nextBtn) {
        nextBtn.onclick = () => {
          if (verdict.passed && !completionReported && !onComplete()) {
            if (feedbackEl) feedbackEl.textContent = 'تعذّر تثبيت نتيجة المحاكمة؛ بقيت البوابة مغلقة.'
            return
          }
          this.actions.closeInspection()
        }
      }

      buttons.forEach(btn => {
        btn.addEventListener('click', () => {
          if (answers[stage.id]) return
          const chosen = options.find(option => option.id === btn.dataset.judgmentOption)
          if (!chosen) return
          const recorded = onAnswer(stage.id, chosen.id)
          if (!recorded) return
          answers = { ...answers, [stage.id]: { ...recorded } }
          buttons.forEach(button => { button.disabled = true })
          btn.classList.add(recorded.correct ? 'is-correct' : 'is-wrong')
          if (recorded.correct) {
            scaleEl?.classList.remove('is-tilted')
            scaleEl?.classList.add('is-balanced')
            onStageVisual?.(stage.id === 'anubis-weighing' || stageIndex >= 2 ? 'balanced' : initialMood, stage.focus)
          } else {
            scaleEl?.classList.remove('is-balanced')
            scaleEl?.classList.add('is-tilted')
            onStageVisual?.('tilted', stage.focus)
          }
          if (feedbackEl) feedbackEl.textContent = chosen.feedback
          if (nextWrap && nextBtn) {
            nextWrap.hidden = false
            nextBtn.textContent = stage.nextButtonLabel
            nextBtn.onclick = () => {
              stageIndex = firstUnansweredIndex()
              renderStage()
            }
          }
        })
      })
    }

    renderStage()
  }

  openConfirmClearCategory(category: DiscoveryCategory): void {
    this.pendingClearCategory = category
    this.confirmOpen = true
    const label = CATEGORY_LABELS[category]
    this.confirmTitleEl.textContent = `مسح اكتشافات ${label}`
    this.confirmMessageEl.textContent = `سيتم مسح الاكتشافات والملاحظات المسجلة ضمن فئة «${label}» فقط لتتمكن من إعادة استكشافها. ستبقى المهام المكتملة والأنشطة وحالة الحساب وبوابات العوالم والفئات الثلاث الأخرى كما هي.`
    this.setInert(this.confirmModal, false)
    this.confirmModal.classList.add('is-open')
    this.confirmModal.setAttribute('aria-hidden', 'false')
  }

  closeConfirmModal(): void {
    if (!this.confirmOpen) return
    this.confirmOpen = false
    this.pendingClearCategory = null
    this.confirmModal.classList.remove('is-open')
    this.confirmModal.setAttribute('aria-hidden', 'true')
    this.setInert(this.confirmModal, true)
  }

  showGameOver(): void {
    this.closeInspection()
    this.closeNotebook()
    this.closeSettings()
    this.closeExpandedMap()
    this.inspectionOpen = false
    this.setFinaleSubtitle(null)
    this.setFinaleFade(1)
    this.root.querySelector('.game-over-screen')?.remove()
    const screen = document.createElement('section')
    screen.className = 'game-over-screen'
    screen.setAttribute('role', 'dialog')
    screen.setAttribute('aria-modal', 'true')
    screen.setAttribute('aria-label', 'نهاية اللعبة')
    screen.innerHTML = `
      <div class="game-over-card">
        <div class="game-over-kicker">THE MISSING RECORD</div>
        <h1>GAME OVER</h1>
        <p dir="rtl">تهانينا أيها المستكشف. لقد أكملت THE MISSING RECORD.</p>
        <div class="game-over-actions" dir="rtl">
          <button type="button" class="game-over-btn is-primary" data-action="replay-game">إعادة اللعب</button>
          <button type="button" class="game-over-btn" data-action="main-menu">العودة إلى القائمة الرئيسية</button>
        </div>
      </div>`
    this.root.append(screen)
  }

  hideGameOver(): void {
    this.root.querySelector('.game-over-screen')?.remove()
    this.setFinaleMode(false)
  }

  showRestorationBanner(message: string): void {
    const el = this.root.querySelector<HTMLElement>('.restoration-banner')
    if (!el) return
    el.textContent = message
    el.classList.add('is-visible')
    window.clearTimeout(this.bannerTimer)
    this.bannerTimer = window.setTimeout(() => {
      el.classList.remove('is-visible')
    }, 3600)
  }

  closeInspection(): void {
    this.inspectionOpen = false
    this.economyStewardAccept = undefined
    this.inspection.classList.remove('is-open', 'is-judgment')
    this.inspection.setAttribute('aria-hidden', 'true')
    this.setInert(this.inspection, true)
  }

  toggleSettings(): boolean {
    this.settingsOpen = !this.settingsOpen
    this.setInert(this.settingsPanel, !this.settingsOpen)
    this.settingsPanel.classList.toggle('is-open', this.settingsOpen)
    this.settingsPanel.setAttribute('aria-hidden', String(!this.settingsOpen))
    this.settingsButton.classList.toggle('is-active', this.settingsOpen)
    this.settingsButton.setAttribute('aria-expanded', String(this.settingsOpen))
    if (!this.settingsOpen && this.settingsControl.contains(document.activeElement)) {
      ;(document.activeElement as HTMLElement | null)?.blur?.()
    }
    return this.settingsOpen
  }

  closeSettings(): void {
    if (!this.settingsOpen) return
    this.settingsOpen = false
    this.setInert(this.settingsPanel, true)
    this.settingsPanel.classList.remove('is-open')
    this.settingsPanel.setAttribute('aria-hidden', 'true')
    this.settingsButton.classList.remove('is-active')
    this.settingsButton.setAttribute('aria-expanded', 'false')
    if (this.settingsControl.contains(document.activeElement)) {
      ;(document.activeElement as HTMLElement | null)?.blur?.()
    }
  }

  toggleNotebook(): boolean {
    if (this.inspectionOpen) this.closeInspection()
    if (this.settingsOpen) this.closeSettings()
    if (this.confirmOpen) this.closeConfirmModal()
    if (this.mapExpanded) this.closeExpandedMap()
    this.closeMobileMap()
    this.notebookOpen = !this.notebookOpen
    this.setInert(this.notebook, !this.notebookOpen)
    this.notebook.classList.toggle('is-open', this.notebookOpen)
    this.notebook.setAttribute('aria-hidden', String(!this.notebookOpen))
    this.root.querySelector('[data-action="notebook"]')?.classList.toggle('is-active', this.notebookOpen)
    return this.notebookOpen
  }

  closeNotebook(): void {
    this.closeConfirmModal()
    this.notebookOpen = false
    this.notebook.classList.remove('is-open')
    this.notebook.setAttribute('aria-hidden', 'true')
    this.setInert(this.notebook, true)
    this.root.querySelector('[data-action="notebook"]')?.classList.remove('is-active')
  }

  toggleExpandedMap(): boolean {
    if (this.inspectionOpen) this.closeInspection()
    if (this.notebookOpen) this.closeNotebook()
    if (this.settingsOpen) this.closeSettings()
    this.mapExpanded = !this.mapExpanded
    this.mapContainer.classList.toggle('is-expanded', this.mapExpanded)
    this.mapExpandButton.setAttribute('aria-expanded', String(this.mapExpanded))
    this.mapExpandButton.textContent = this.mapExpanded ? 'تصغير' : 'تكبير'
    this.actions.onToggleMap?.(this.mapExpanded)
    return this.mapExpanded
  }

  closeExpandedMap(): void {
    if (!this.mapExpanded) return
    this.mapExpanded = false
    this.mapContainer.classList.remove('is-expanded')
    this.mapExpandButton.setAttribute('aria-expanded', 'false')
    this.mapExpandButton.textContent = 'تكبير'
  }

  toggleMobileMap(): boolean {
    this.mobileMapOpen = !this.mobileMapOpen
    this.mapContainer.classList.toggle('mobile-map-open', this.mobileMapOpen)
    const toggle = this.root.querySelector<HTMLButtonElement>('[data-action="mobile-map"]')
    toggle?.setAttribute('aria-expanded', String(this.mobileMapOpen))
    if (toggle) toggle.textContent = this.mobileMapOpen ? 'إخفاء الخريطة' : 'الخريطة'
    return this.mobileMapOpen
  }

  closeMobileMap(): void {
    if (!this.mobileMapOpen) return
    this.mobileMapOpen = false
    this.mapContainer.classList.remove('mobile-map-open')
    const toggle = this.root.querySelector<HTMLButtonElement>('[data-action="mobile-map"]')
    toggle?.setAttribute('aria-expanded', 'false')
    if (toggle) toggle.textContent = 'الخريطة'
  }

  private syncKingdomMissions(completed: readonly KingdomMissionId[]): void {
    const key = completed.join(',')
    if (this.lastKingdomMissionsKey === key) return
    this.lastKingdomMissionsKey = key
    const doneSet = new Set(completed)
    const activeId = KINGDOM_MISSION_IDS.find(id => !doneSet.has(id))
    for (const id of KINGDOM_MISSION_IDS) {
      const el = this.root.querySelector<HTMLElement>(`[data-kingdom-mission="${id}"]`)
      if (!el) continue
      el.classList.toggle('is-done', doneSet.has(id))
      el.classList.toggle('is-active', id === activeId)
    }
  }

  private syncLandProgression(state: ArchiveUiState): void {
    const pinCollected = new Set(
      (state.map?.evidencePins ?? []).filter(pin => pin.collected).map(pin => pin.id),
    )
    const collected = new Set([...(state.collected ?? []), ...pinCollected])
    const clues = new Set([
      ...(state.clues ?? []),
      ...LAND_CLUES.filter(clue => pinCollected.has(clue.id)).map(clue => clue.id),
    ])
    const papyrusDone = collected.has(LAND_EVIDENCE.id) || state.progress >= 1
    const missionComplete = Boolean(state.missionComplete || papyrusDone)
    const judgmentPassed = Boolean(state.judgmentPassed || missionComplete || clues.size > 0)
    const clueCount = missionComplete ? 3 : clues.size
    const missionActive = Boolean(state.missionActive || clues.size > 0 || missionComplete)

    const key = `${judgmentPassed ? 1 : 0}|${missionActive ? 1 : 0}|${missionComplete ? 1 : 0}|${papyrusDone ? 1 : 0}|${[...clues].sort().join(',')}`
    if (this.lastLandStateKey === key) return
    this.lastLandStateKey = key

    type LandNodeStatus = 'done' | 'available' | 'locked'
    const clue1Done = clues.has('land-clue-bridge') || missionComplete
    const clue2Done = clues.has('land-clue-marsh') || missionComplete
    const clue3Done = clues.has('land-clue-stela') || missionComplete
    const allCluesDone = clue1Done && clue2Done && clue3Done

    const nodeStates: Record<string, LandNodeStatus> = {
      'land-scale': judgmentPassed ? 'done' : 'available',
      'land-clue-bridge': clue1Done ? 'done' : judgmentPassed ? 'available' : 'locked',
      'land-clue-marsh': clue2Done ? 'done' : judgmentPassed && clue1Done ? 'available' : 'locked',
      'land-clue-stela': clue3Done ? 'done' : judgmentPassed && clue2Done ? 'available' : 'locked',
      'land-seal-fragment': papyrusDone ? 'done' : judgmentPassed && allCluesDone ? 'available' : 'locked',
      'land-return': missionComplete ? 'available' : 'locked',
    }

    for (const [nodeId, status] of Object.entries(nodeStates)) {
      const el = this.root.querySelector<HTMLElement>(`[data-land-node="${nodeId}"]`)
      if (!el) continue
      el.classList.toggle('is-done', status === 'done')
      el.classList.toggle('is-available', status === 'available')
      el.classList.toggle('is-locked', status === 'locked')
      el.dataset.state = status
    }

    const routeStates: Array<[string, LandNodeStatus]> = [
      ['0', judgmentPassed ? 'done' : 'available'],
      ['1', clue1Done ? 'done' : judgmentPassed ? 'available' : 'locked'],
      ['2', clue2Done ? 'done' : judgmentPassed && clue1Done ? 'available' : 'locked'],
      ['3', clue3Done ? 'done' : judgmentPassed && clue2Done ? 'available' : 'locked'],
      ['4', papyrusDone ? 'done' : judgmentPassed && allCluesDone ? 'available' : 'locked'],
      ['5', missionComplete ? 'available' : 'locked'],
    ]
    for (const [segId, status] of routeStates) {
      const seg = this.root.querySelector<HTMLElement>(`[data-land-route="${segId}"]`)
      if (!seg) continue
      seg.classList.toggle('is-done', status === 'done')
      seg.classList.toggle('is-active', status === 'available')
      seg.classList.toggle('is-locked', status === 'locked')
      seg.setAttribute(
        'marker-end',
        status === 'done'
          ? 'url(#land-arrow-done)'
          : status === 'available'
            ? 'url(#land-arrow-active)'
            : 'url(#land-arrow-locked)',
      )
    }

    const stageStates: Record<'judgment' | 'clues' | 'papyrus' | 'return', LandNodeStatus> = {
      judgment: judgmentPassed ? 'done' : 'available',
      clues: allCluesDone || missionComplete ? 'done' : judgmentPassed ? 'available' : 'locked',
      papyrus: papyrusDone ? 'done' : judgmentPassed && allCluesDone ? 'available' : 'locked',
      return: missionComplete ? 'available' : 'locked',
    }
    for (const [stageId, status] of Object.entries(stageStates)) {
      const stageEl = this.root.querySelector<HTMLElement>(`[data-land-stage="${stageId}"]`)
      if (!stageEl) continue
      stageEl.classList.toggle('is-done', status === 'done')
      stageEl.classList.toggle('is-active', status === 'available')
      stageEl.classList.toggle('is-locked', status === 'locked')
    }
    const cluesCountEl = this.root.querySelector<HTMLElement>('[data-land-clues-count]')
    if (cluesCountEl) {
      cluesCountEl.textContent = `${clueCount}/3`
    }
  }

  private onClick(event: MouseEvent): void {
    const rawTarget = event.target as HTMLElement
    if (this.settingsOpen && !this.settingsControl.contains(rawTarget)) {
      this.closeSettings()
    }
    const target = rawTarget.closest<HTMLElement>('[data-action]')
    if (!target) return
    const action = target.dataset.action
    if (action === 'accept-economy-briefing') { this.economyBriefingAccept?.(); this.economyBriefingAccept = undefined; return }
    if (action === 'accept-economy-steward-map') { const cb = this.economyStewardAccept; this.economyStewardAccept = undefined; cb?.(); return }
    if (action === 'enter') this.actions.enter()
    if (action === 'camera') {
      this.closeSettings()
      this.actions.toggleCamera()
    }
    if (action === 'notebook') this.actions.toggleNotebook()
    if (action === 'settings') this.toggleSettings()
    if (action === 'quality') this.actions.toggleQuality?.()
    if (action === 'mute') this.actions.toggleMute?.()
    if (action === 'toggle-map') this.toggleExpandedMap()
    if (action === 'mobile-map') {
      this.closeSettings()
      this.toggleMobileMap()
    }
    if (action === 'return-archive') {
      this.closeSettings()
      this.actions.returnToArchive?.()
    }
    if (action === 'close-notebook') {
      if (this.actions.closeNotebook) this.actions.closeNotebook()
      else this.actions.closeInspection()
    }
    if (action === 'close-inspection') this.actions.closeInspection()
    if (action === 'back-to-notebook') this.actions.backToNotebook?.()
    if (action === 'inspect-collected') {
      const id = target.dataset.evidenceId
      if (id && target.classList.contains('is-collected')) {
        this.actions.inspectCollected?.(id)
      }
    }
    if (action === 'clear-category') {
      const cat = target.dataset.category as DiscoveryCategory | undefined
      if (cat && CATEGORY_LABELS[cat]) this.openConfirmClearCategory(cat)
    }
    if (action === 'cancel-clear-category') {
      this.closeConfirmModal()
    }
    if (action === 'confirm-clear-category') {
      const cat = this.pendingClearCategory
      this.closeConfirmModal()
      if (cat) this.actions.clearCategoryDiscoveries?.(cat)
    }
    if (action === 'reset-progress') {
      this.actions.resetProgress?.()
    }
    if (action === 'replay-game') {
      this.actions.replayGame?.()
    }
    if (action === 'main-menu') {
      this.actions.returnToMainMenu?.()
    }
  }

  private escape(value: string): string {
    return value.replace(/[<>&"']/g, character => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[character] ?? character)
  }

  syncWorld(state: WorldHudState, nearbyStatue?: StatueInfo, notebookCollected: string[] = state.collected): void {
    const world = state.world === 'archive' ? 'archive' : state.world === 'economy' ? 'economy' : state.world === 'kingdom' ? 'kingdom' : 'land'
    if (this.activeWorld !== world) {
      this.activeWorld = world
      this.root.dataset.world = world
      this.closeInspection()
      this.closeNotebook()
      this.closeExpandedMap()
      this.lastObjective = ''
      this.lastProgressKey = ''
      this.lastPromptKey = ''
      this.lastZone = ''
      this.lastMapPosKey = ''
      this.lastMapYawDeg = Number.NaN
      this.lastMapPinsKey = ''
      this.lastMapDynamicKey = ''
      this.lastMapNextKey = ''
      this.lastKingdomMissionsKey = ''
      this.lastLandStateKey = ''
    }
    const identity = state.identity.split('/')[0].trim()
    this.identityEl.textContent = identity
    this.brandIdentityEl.textContent = identity
    const nearbyInteractable = nearbyStatue ?? state.nearbyInspectable
    const collected = notebookCollected
    this.sync({
      world,
      objective: state.objective ?? '',
      nearby: nearbyInteractable ? undefined : state.nearbyEvidence,
      nearbyDeposit: state.nearbyDeposit,
      nearbyStatue: nearbyInteractable,
      nearbyGateway: state.nearbyGateway,
      nearbyActivity: state.nearbyActivity,
      landPortalOpen: state.landPortalOpen,
      economyPortalOpen: state.economyPortalOpen,
      kingdomPortalOpen: state.kingdomPortalOpen,
      zone: state.zone,
      progress: state.progress,
      total: state.total,
      clues: state.clues,
      judgmentPassed: state.judgmentPassed,
      missionActive: state.missionActive,
      missionComplete: state.missionComplete,
      map: state.map,
      collected,
      kingdomMissions: state.kingdomMissions,
      notebookEntries: state.notebookEntries,
    })
  }

  private renderRows(records: readonly WorldEvidenceRecord[]): string {
    return records.map((record, idx) => `
      <button type="button" class="evidence-row" data-notebook-evidence="${record.id}" data-action="inspect-collected" data-evidence-id="${record.id}" aria-disabled="true">
        <span class="evidence-row-index" dir="ltr">${String(idx + 1).padStart(2, '0')}</span>
        <span class="evidence-row-copy"><b>${record.title}</b><small>${record.location}</small></span>
        <span class="evidence-row-state">غير مكتشف</span>
      </button>`).join('')
  }

  private renderKingdomMapLayer(): string {
    const streetPaths = KINGDOM_STREETS.map(seg => {
      const d = seg.points
        .map(([wx, wz], idx) => {
          const p = projectKingdomPoint(wx, wz)
          return `${idx === 0 ? 'M' : 'L'}${(p.x * 100).toFixed(1)} ${(p.z * 100).toFixed(1)}`
        })
        .join(' ')
      return `<path d="${d}" class="map-road" />`
    }).join('')

    const rectClassMap: Record<string, string> = {
      'ordinary-home': 'map-house-ordinary',
      'middle-home': 'map-house-middle',
      'wealthy-estate': 'map-estate',
      palace: 'map-palace',
      office: 'map-structure',
      granary: 'map-structure',
      workshop: 'map-workshop',
      gate: 'map-gate',
    }
    const structureRects = KINGDOM_STRUCTURES.map(st => {
      const r = projectKingdomRect(st.x, st.z, st.w, st.d)
      return `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" class="${rectClassMap[st.kind] ?? 'map-structure'}" />`
    }).join('')

    // Three grain silo circles inside State Granary at (5, -16.7)
    const siloDots = [-3.45, 0, 3.45].map(dx => {
      const p = projectKingdomPoint(5 + dx, -16.7)
      return `<circle cx="${(p.x * 100).toFixed(1)}" cy="${(p.z * 100).toFixed(1)}" r="1.4" class="map-silo" />`
    }).join('')

    const structureTags = KINGDOM_STRUCTURES.filter(st => st.label).map(st => {
      const p = projectKingdomPoint(st.labelX ?? st.x, st.labelZ ?? st.z)
      const isExpandedOnly = st.kind === 'ordinary-home' || st.kind === 'middle-home' || st.id === 'official-villa'
      return `<span class="map-tag${isExpandedOnly ? ' map-tag-detail' : ''}" dir="rtl" style="left:${(p.x * 100).toFixed(1)}%;top:${(p.z * 100).toFixed(1)}%">${st.label}</span>`
    }).join('')

    const npcLabelOffsetZ: Record<keyof typeof KINGDOM_NPC_COORDS, number> = {
      pharaoh: -3.2,
      vizier: -2.8,
      craftsman: 3.2,
      worker: 3.0,
    }
    const npcEntries = Object.entries(KINGDOM_NPC_COORDS) as Array<
      [keyof typeof KINGDOM_NPC_COORDS, (typeof KINGDOM_NPC_COORDS)[keyof typeof KINGDOM_NPC_COORDS]]
    >
    const npcMarkers = npcEntries
      .map(([id, info]) => {
        const p = projectKingdomPoint(info.x, info.z)
        return `<i class="map-dynamic map-npc" data-map-dynamic="kingdom-${id}" title="${info.label}" style="left:${(p.x * 100).toFixed(1)}%;top:${(p.z * 100).toFixed(1)}%"></i>`
      })
      .join('')
    const npcLabels = npcEntries
      .map(([id, info]) => {
        const p = projectKingdomPoint(info.x, info.z + npcLabelOffsetZ[id])
        return `<span class="map-tag map-tag-detail map-npc-label" dir="rtl" style="left:${(p.x * 100).toFixed(1)}%;top:${(p.z * 100).toFixed(1)}%">${info.label}</span>`
      })
      .join('')

    const stationMarkers = [
      { dyn: 'kingdom-station-grain', pos: KINGDOM_STATION_COORDS.grainStore },
      { dyn: 'kingdom-station-brick', pos: KINGDOM_STATION_COORDS.brickStation },
      { dyn: 'kingdom-station-loom', pos: KINGDOM_STATION_COORDS.loomStation },
      { dyn: 'kingdom-return-gate', pos: KINGDOM_STATION_COORDS.returnGate },
    ].map(({ dyn, pos }) => {
      const p = projectKingdomPoint(pos.x, pos.z)
      return `<i class="map-dynamic map-station${dyn === 'kingdom-return-gate' ? ' map-station-gate' : ''}" data-map-dynamic="${dyn}" title="${pos.label}" style="left:${(p.x * 100).toFixed(1)}%;top:${(p.z * 100).toFixed(1)}%"></i>`
    }).join('')

    const evidencePt = projectKingdomPoint(KINGDOM_STATION_COORDS.office.x, KINGDOM_STATION_COORDS.office.z)
    const kingdomPin = `<i class="map-pin" data-map-pin="${KINGDOM_EVIDENCE.id}" title="${KINGDOM_EVIDENCE.title}" style="left:${(evidencePt.x * 100).toFixed(1)}%;top:${(evidencePt.z * 100).toFixed(1)}%"></i>`

    return `
      <div class="map-layer map-layer-kingdom">
        <svg class="map-svg map-svg-kingdom" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          ${streetPaths}
          ${structureRects}
          ${siloDots}
        </svg>
        <span class="map-compass" aria-hidden="true">ش ▲</span>
        ${structureTags}
        ${kingdomPin}
        ${stationMarkers}
        ${npcMarkers}
        ${npcLabels}
      </div>`
  }

  private renderLandNode(
    nodeId: string,
    xPct: number,
    yPct: number,
    title: string,
    options: { mapPinId?: string; stepNum?: string } = {},
  ): string {
    const pinAttr = options.mapPinId ? ` data-map-pin="${options.mapPinId}"` : ''
    const pinCls = options.mapPinId ? 'map-pin ' : ''
    const stepBadge = options.stepNum ? `<b class="land-node-step" dir="ltr">${options.stepNum}</b>` : ''
    return `
      <i class="${pinCls}land-node" data-land-node="${nodeId}"${pinAttr} data-state="locked" title="${title}" style="left:${xPct.toFixed(1)}%;top:${yPct.toFixed(1)}%">
        <svg class="land-node-svg land-node-done" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.3L4.9 8.7L9.5 3.4"/></svg>
        <svg class="land-node-svg land-node-avail" viewBox="0 0 12 12" aria-hidden="true"><polygon points="6,1.6 7.4,4.6 10.4,6 7.4,7.4 6,10.4 4.6,7.4 1.6,6 4.6,4.6"/></svg>
        <svg class="land-node-svg land-node-lock" viewBox="0 0 12 12" aria-hidden="true"><rect x="2.8" y="5.4" width="6.4" height="4.8" rx="0.9"/><path d="M4.1 5.4V4a1.9 1.9 0 0 1 3.8 0v1.4"/></svg>
        ${stepBadge}
      </i>`
  }

  private template(): string {
    const evidenceRows = this.renderRows(EVIDENCE as unknown as WorldEvidenceRecord[])
    const economyRows = this.renderRows(ECONOMY_EVIDENCE)
    const kingdomRows = this.renderRows([KINGDOM_EVIDENCE])
    const landRows = this.renderRows([...LAND_CLUES, LAND_EVIDENCE])
    const archiveMapPins = EVIDENCE.map(record => `<i class="map-pin" data-map-pin="${record.id}" title="${record.title}"></i>`).join('')
    const landNodes = [
      this.renderLandNode('land-scale', 44.2, 33.0, 'قاعة الحساب · ميزان ماعت', { stepNum: '١' }),
      this.renderLandNode('land-clue-bridge', 38.9, 21.3, LAND_CLUES[0].title, { mapPinId: LAND_CLUES[0].id, stepNum: '٢' }),
      this.renderLandNode('land-clue-marsh', 52.6, 16.2, LAND_CLUES[1].title, { mapPinId: LAND_CLUES[1].id, stepNum: '٣' }),
      this.renderLandNode('land-clue-stela', 36.8, 11.1, LAND_CLUES[2].title, { mapPinId: LAND_CLUES[2].id, stepNum: '٤' }),
      this.renderLandNode('land-seal-fragment', 53.7, 3.7, LAND_EVIDENCE.title, { mapPinId: LAND_EVIDENCE.id, stepNum: '٥' }),
      this.renderLandNode('land-return', 44.2, 97.0, 'بوابة العودة إلى الأرشيف', { stepNum: '٦' }),
    ].join('')
    const economyMapPins = ECONOMY_EVIDENCE.map(record => `<i class="map-pin" data-map-pin="${record.id}" title="${record.title}"></i>`).join('')
    const kingdomMapLayer = this.renderKingdomMapLayer()
    return `
      <section class="archive-boot">
        <div class="boot-seal"><span>𓂀</span></div>
        <div class="boot-kicker">قاعة الأرشيف / المدخل الميداني <span dir="ltr">01</span></div>
        <h1>السجل المفقود</h1>
        <div class="boot-progress"><i></i></div>
        <p>جارٍ تجهيز ملف التحقيق</p>
      </section>
      <section class="archive-intro">
        <div class="intro-card">
          <div class="eyebrow">السجل المفقود / قاعة الأرشيف</div>
          <h2>كل غياب<br>يترك <em>أثرًا.</em></h2>
          <p>ادخل أرشيفًا ملكيًا متخيّلًا، واستعد سجلًا ناقصًا، وتتبّع القرائن المخفية في أرجاء القاعة. هذا لغز أصيل ضمن اللعبة — وليس اكتشافًا تاريخيًا حقيقيًا.</p>
          <button class="enter-button" data-action="enter" disabled aria-disabled="true"><span class="enter-button-label">جارٍ تجهيز قاعة الأرشيف…</span><span class="enter-arrow" aria-hidden="true">←</span></button>
          <p class="gallery-load-status" role="status" aria-live="polite">جارٍ تجهيز النماذج الخمسة قبل الدخول.</p>
          <div class="intro-controls"><span dir="ltr">WASD</span> / الأسهم للحركة · الفأرة للنظر · <span dir="ltr">C</span> الكاميرا · <span dir="ltr">Shift</span> للجري · <span dir="ltr">Space</span> للقفز · <span dir="ltr">E</span> للفحص · <span dir="ltr">N</span> دفتر التحقيق</div>
        </div>
      </section>
      <div class="archive-shell" aria-hidden="true">
        <header class="archive-header">
          <div class="brand-lockup"><span class="brand-mark">𓂀</span><div><strong>السجل المفقود</strong><small>قاعة الأرشيف / مرحلة التحقيق <span dir="ltr">01</span></small></div></div>
          <div class="header-actions">
            <button type="button" class="hud-button return-archive-button" data-action="return-archive">العودة إلى الأرشيف</button>
            <button class="hud-button" data-action="notebook">دفتر التحقيق <span dir="ltr">N</span></button>
            <button class="hud-button camera-chip" data-action="camera"><span class="mode-label">منظور الشخص الأول</span><span dir="ltr">C</span></button>
            <div class="settings-control">
              <button type="button" class="hud-button settings-button" data-action="settings" aria-label="القائمة والإعدادات" aria-expanded="false" aria-haspopup="true"><span class="settings-gear" aria-hidden="true">⚙</span><span class="mobile-menu-icon" aria-hidden="true">☰</span></button>
              <div class="settings-panel" aria-hidden="true">
                <div class="settings-head"><span class="desktop-settings-title">الإعدادات</span><span class="mobile-menu-title">القائمة</span></div>
                <div class="mobile-menu-actions">
                  <button type="button" class="hud-button mobile-menu-action" data-action="notebook">دفتر التحقيق</button>
                  <button type="button" class="hud-button mobile-menu-action" data-action="camera">تبديل منظور الكاميرا</button>
                  <button type="button" class="hud-button mobile-menu-action" data-action="mobile-map" aria-expanded="false">الخريطة</button>
                  <button type="button" class="hud-button mobile-menu-action mobile-return-action" data-action="return-archive">العودة إلى الأرشيف</button>
                </div>
                <button type="button" class="hud-button quality-chip" data-action="quality"><span class="quality-label">الدقة: متوسطة</span></button>
                <button type="button" class="hud-button mute-chip" data-action="mute"><span class="mute-label">الصوت: مفعل</span></button>
              </div>
            </div>
          </div>
        </header>
        <section class="objective-card">
          <div class="world-identity">قاعة الأرشيف</div>
          <div class="eyebrow">الهدف الحالي</div>
          <p class="objective-copy">ادخل الأرشيف واعثر على السجل الناقص عند المنصة المركزية.</p>
          <div class="kingdom-missions-bar" aria-label="تقدم مهام الطبقات الاجتماعية">
            <span class="km-step" data-kingdom-mission="pharaoh-governor"><b>١</b> الفرعون</span>
            <span class="km-step" data-kingdom-mission="vizier-grain"><b>٢</b> الوزير</span>
            <span class="km-step" data-kingdom-mission="craftsman-bricks"><b>٣</b> الحرفي</span>
            <span class="km-step" data-kingdom-mission="worker-textiles"><b>٤</b> العامل</span>
          </div>
          <div class="land-stages-bar" aria-label="مراحل مهمة الأرض">
            <span class="land-stage is-active" data-land-stage="judgment"><b>١</b> الحساب</span>
            <span class="land-stage is-locked" data-land-stage="clues"><b>٢</b> القرائن <small data-land-clues-count dir="ltr">0/3</small></span>
            <span class="land-stage is-locked" data-land-stage="papyrus"><b>٣</b> البردية</span>
            <span class="land-stage is-locked" data-land-stage="return"><b>٤</b> العودة</span>
          </div>
          <div class="evidence-progress"><span class="evidence-progress-copy">تم استرجاع <span dir="ltr">0 / 3</span> من الأدلة</span><i></i></div>
        </section>
        <section class="archive-map" aria-label="خريطة العالم المصغرة">
          <div class="map-header">
            <div class="map-label"><span class="status-dot"></span> خريطة الأرشيف</div>
            <button type="button" class="map-expand-button" data-action="toggle-map" aria-expanded="false" title="تبديل حجم الخريطة (M)">تكبير</button>
          </div>
          <div class="map-viewport" dir="ltr">
            <div class="map-layer map-layer-archive">
              <span class="map-grid map-grid-a"></span><span class="map-grid map-grid-b"></span>
              <span class="map-section map-entrance" dir="rtl">المدخل</span>
              <span class="map-section map-hall" dir="rtl">القاعة المركزية</span>
              <span class="map-section map-statue" dir="rtl">ساحة التماثيل</span>
              <span class="map-section map-relief" dir="rtl">قاعة النقوش</span>
              <span class="map-gateway map-gateway-economy" dir="rtl">الاقتصاد</span><span class="map-gateway map-gateway-kingdom" dir="rtl">المملكة</span><span class="map-gateway map-gateway-land" dir="rtl">الأرض</span>
              ${archiveMapPins}
            </div>
            <div class="map-layer map-layer-land">
              <svg class="map-svg map-svg-land" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <marker id="land-arrow-done" viewBox="0 0 6 6" refX="4.5" refY="3" markerWidth="3.5" markerHeight="3.5" orient="auto">
                    <path d="M0.5 1L5 3L0.5 5Z" fill="#92d88b" />
                  </marker>
                  <marker id="land-arrow-active" viewBox="0 0 6 6" refX="4.5" refY="3" markerWidth="4" markerHeight="4" orient="auto">
                    <path d="M0.5 1L5 3L0.5 5Z" fill="#ffe594" />
                  </marker>
                  <marker id="land-arrow-locked" viewBox="0 0 6 6" refX="4.5" refY="3" markerWidth="3.2" markerHeight="3.2" orient="auto">
                    <path d="M0.5 1L5 3L0.5 5Z" fill="rgba(184,154,116,0.5)" />
                  </marker>
                </defs>
                <rect x="27.4" y="1.1" width="34.7" height="22.2" rx="1.4" class="map-water" />
                <ellipse cx="44.2" cy="11.5" rx="7.5" ry="3.8" class="map-island" />
                <ellipse cx="34.8" cy="16.5" rx="4.5" ry="2.5" class="map-island" />
                <ellipse cx="53.6" cy="15.0" rx="4.5" ry="2.5" class="map-island" />
                <rect x="50.8" y="1.7" width="5.8" height="4.0" class="map-chamber" />
                <path d="M44.2 98.0 V23.3 M49.5 86.9 H60.0 M88.4 81.8 V63.0 L72.6 63.0 V46.0 H44.2" class="map-road" />
                <rect x="38.9" y="77.8" width="10.5" height="9.9" class="map-structure" />
                <rect x="60.0" y="79.3" width="28.4" height="9.4" class="map-structure" />
                <rect x="38.5" y="28.1" width="11.4" height="8.5" class="map-temple-special" />
                <rect x="23.6" y="56.3" width="9.6" height="5.6" class="map-pyramid" />
                <path d="M23.6 56.3 L33.2 61.9 M33.2 56.3 L23.6 61.9" class="map-pyramid-lines" />
                <rect x="52.3" y="49.1" width="9.0" height="5.2" class="map-pyramid" />
                <path d="M52.3 49.1 L61.3 54.3 M61.3 49.1 L52.3 54.3" class="map-pyramid-lines" />
                <rect x="31.4" y="41.3" width="6.6" height="3.8" class="map-pyramid" />
                <path d="M31.4 41.3 L38.0 45.1 M38.0 41.3 L31.4 45.1" class="map-pyramid-lines" />
                <rect x="70.5" y="60.2" width="4.2" height="2.4" class="map-structure" />
                <rect x="70.5" y="55.1" width="4.2" height="2.4" class="map-structure" />
                <rect x="70.5" y="50.0" width="4.2" height="2.4" class="map-structure" />
                <rect x="41.2" y="95.4" width="6.0" height="2.6" class="map-gate" />
                <path d="M44.2 94.0 L44.2 35.4" class="land-route-seg is-active" data-land-route="0" marker-end="url(#land-arrow-active)" />
                <path d="M44.2 29.8 L39.8 23.0" class="land-route-seg is-locked" data-land-route="1" marker-end="url(#land-arrow-locked)" />
                <path d="M40.6 20.6 L50.8 16.9" class="land-route-seg is-locked" data-land-route="2" marker-end="url(#land-arrow-locked)" />
                <path d="M50.8 15.6 L38.7 11.7" class="land-route-seg is-locked" data-land-route="3" marker-end="url(#land-arrow-locked)" />
                <path d="M38.6 10.3 L51.8 4.4" class="land-route-seg is-locked" data-land-route="4" marker-end="url(#land-arrow-locked)" />
                <path d="M55.4 4.3 L59.4 7.8 L92.0 7.8 L92.0 97.0 L47.6 97.0" class="land-route-seg is-return is-locked" data-land-route="5" marker-end="url(#land-arrow-locked)" />
              </svg>
              <span class="map-compass" aria-hidden="true">ش ▲</span>
              <span class="map-tag" dir="rtl" style="left:14.2%;top:11.0%">حقل القصب</span>
              <span class="map-tag" dir="rtl" style="left:21.5%;top:32.5%">قاعة الحساب</span>
              <span class="map-tag" dir="rtl" style="left:13.0%;top:55.0%">الأهرامات</span>
              <span class="map-tag" dir="rtl" style="left:81.8%;top:55.5%">المصاطب</span>
              <span class="map-tag" dir="rtl" style="left:74.2%;top:84.0%">آتون</span>
              <span class="map-tag" dir="rtl" style="left:26.0%;top:82.5%">المعبد</span>
              <span class="map-tag" dir="rtl" style="left:44.2%;top:90.6%">بوابة العودة</span>
              <span class="map-tag map-tag-detail" dir="rtl" style="left:60.0%;top:32.5%">ميزان ماعت</span>
              <span class="map-tag map-tag-detail" dir="rtl" style="left:68.0%;top:15.5%">طريق العودة</span>
              <span class="map-tag map-tag-detail" dir="rtl" style="left:66.5%;top:3.8%">المخبأ</span>
              ${landNodes}
            </div>
            <div class="map-layer map-layer-economy">
              <svg class="map-svg map-svg-economy" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <rect x="16.5" y="0" width="60.5" height="100" class="map-valley" />
                <rect x="76.4" y="0" width="23.6" height="100" class="map-water" />
                <rect x="71.2" y="33.2" width="6.2" height="6.8" class="map-water" />
                <rect x="18.5" y="38.8" width="58.0" height="2.3" class="map-canal" />
                <rect x="18.5" y="54.2" width="58.0" height="2.3" class="map-canal" />
                <rect x="18.5" y="68.3" width="58.0" height="2.3" class="map-canal" />
                <path d="M50 22 V89 M22 27.7 H50 M55.6 33 V60 M48 64.6 H75 M63.8 33.0 H71.2" class="map-road" />
                <rect x="28.3" y="27.5" width="12.8" height="8.0" class="map-field" />
                <rect x="29.0" y="42.8" width="14.2" height="9.8" class="map-field" />
                <rect x="56.8" y="41.2" width="14.2" height="10.2" class="map-field" />
                <rect x="26.7" y="72.8" width="13.3" height="8.6" class="map-field" />
                <rect x="15.5" y="13.5" width="13.4" height="10.8" class="map-structure" />
                <rect x="47.5" y="27.8" width="16.2" height="6.0" class="map-structure" />
                <rect x="56.3" y="59.8" width="9.8" height="9.2" class="map-structure" />
                <rect x="38.5" y="60.3" width="6.9" height="6.2" class="map-structure" />
                <rect x="72.4" y="64.8" width="5.8" height="5.8" class="map-structure" />
                <rect x="36.2" y="76.9" width="6.7" height="6.2" class="map-house" />
                <rect x="59.9" y="77.1" width="6.7" height="6.5" class="map-house" />
                <rect x="19.9" y="77.1" width="6.1" height="5.8" class="map-house" />
                <rect x="59.3" y="87.7" width="6.9" height="6.2" class="map-house" />
                <rect x="44.8" y="71.0" width="10.4" height="2.8" class="map-gate" />
              </svg>
              <span class="map-tag" dir="rtl" style="left:22.2%;top:18.5%">الإدارة</span>
              <span class="map-tag" dir="rtl" style="left:55.6%;top:25.2%">السوق</span>
              <span class="map-tag" dir="rtl" style="left:36.1%;top:47.7%">الحقول</span>
              <span class="map-tag" dir="rtl" style="left:61.1%;top:64.5%">المخزن</span>
              <span class="map-tag" dir="rtl" style="left:88.0%;top:50.0%">النيل</span>
              <span class="map-tag" dir="rtl" style="left:80.5%;top:73.8%">المرفأ</span>
              <span class="map-tag" dir="rtl" style="left:50.0%;top:76.8%">العودة</span>
              ${economyMapPins}
              <i class="map-dynamic map-boat" data-map-dynamic="economy-boat" title="القارب"></i>
              <i class="map-dynamic map-donkeys" data-map-dynamic="economy-donkeys" title="قافلة الحمير"></i>
            </div>
            ${kingdomMapLayer}
            <div class="map-next-target" hidden>
              <i class="map-next-pulse" aria-hidden="true"></i>
              <span class="map-next-label" dir="rtl"></span>
            </div>
            <i class="map-player" aria-label="موقع اللاعب"></i>
          </div>
          <div class="map-foot"><span>● موقعك الحالي</span><span>وجهات مختومة</span></div>
        </section>
        <div class="archive-status"><span class="status-dot"></span><div><small>الموقع الحالي</small><b class="character-status">المدخل الملكي للأرشيف</b></div></div>
        <div class="interaction-prompt"><span class="prompt-muted">استكشف الأرشيف · يفتح المفتاح <span dir="ltr">N</span> دفتر التحقيق</span></div>
        <div class="archive-controls"><span class="control-key-group" dir="ltr"><span class="control-key">W</span><span class="control-key">A</span><span class="control-key">S</span><span class="control-key">D</span></span><span>للحركة</span><span class="control-divider"></span><span class="control-key wide">الفأرة</span><span>للنظر</span><span class="control-divider"></span><span class="control-key" dir="ltr">E</span><span>للفحص</span></div>
        <div class="restoration-banner" role="status" aria-live="polite"></div>
        <div class="touch" aria-hidden="true"><div class="touch-stick"><i></i></div><button data-touch="jump">قفز</button><button data-touch="interact">فحص</button></div>
      </div>
      <section class="inspection-modal" aria-hidden="true">
        <div class="inspection-panel" data-mode="discovery">
          <button class="overlay-close" data-action="close-inspection" aria-label="إغلاق الفحص">×</button>
          <div class="inspection-mode-bar">
            <span class="inspection-mode-badge">اكتشاف جديد</span>
            <span class="inspection-saved-pill">تم الحفظ تلقائيًا في الأرشيف</span>
          </div>
          <div class="inspection-kicker">منصة الأدلة المركزية</div>
          <h2 class="inspection-title">السجل الناقص</h2>
          <div class="inspection-body"></div>
          <div class="inspection-actions">
            <button type="button" class="quiet-button back-to-notebook-button" data-action="back-to-notebook" hidden>العودة إلى دفتر التحقيق</button>
            <button type="button" class="quiet-button" data-action="close-inspection">العودة إلى القاعة <span dir="ltr">Esc</span></button>
          </div>
        </div>
      </section>
      <aside class="notebook-drawer" aria-hidden="true">
        <div class="notebook-head"><div><div class="eyebrow">دفتر التحقيق</div><h2>سجل التحقيق</h2></div><button class="overlay-close" data-action="close-notebook" aria-label="إغلاق دفتر التحقيق">×</button></div>
        <p class="notebook-lede">تُحفظ الأدلة تلقائيًا عند فحصها؛ اختر أي دليل مؤرشف لعرض شرحه الكامل ومراجعه، أو امسح اكتشافات كل فصل على حدة لإعادة الاستكشاف.</p>
        <section class="notebook-category" data-category="archive">
          <div class="notebook-category-head">
            <div class="notebook-category-title"><h3>قاعة الأرشيف</h3><span class="notebook-category-count" data-category-count="archive" dir="ltr">0 / 3</span></div>
            <button type="button" class="category-clear-button" data-action="clear-category" data-category="archive">مسح الاكتشافات</button>
          </div>
          <div class="notebook-list">${evidenceRows}</div>
        </section>
        <section class="notebook-category notebook-economy-section" data-category="economy">
          <div class="notebook-category-head">
            <div class="notebook-category-title"><h3>الاقتصاد</h3><span class="notebook-category-count" data-category-count="economy" dir="ltr">0 / 5</span></div>
            <button type="button" class="category-clear-button" data-action="clear-category" data-category="economy">مسح الاكتشافات</button>
          </div>
          <div class="notebook-economy-list">${economyRows}</div>
        </section>
        <section class="notebook-category notebook-kingdom-section" data-category="kingdom">
          <div class="notebook-category-head">
            <div class="notebook-category-title"><h3>المملكة</h3><span class="notebook-category-count" data-category-count="kingdom" dir="ltr">0 / 1</span></div>
            <button type="button" class="category-clear-button" data-action="clear-category" data-category="kingdom">مسح الاكتشافات</button>
          </div>
          <div class="notebook-kingdom-list">${kingdomRows}</div>
        </section>
        <section class="notebook-category notebook-land-section" data-category="land">
          <div class="notebook-category-head">
            <div class="notebook-category-title"><h3>الأرض</h3><span class="notebook-category-count" data-category-count="land" dir="ltr">0 / 4</span></div>
            <button type="button" class="category-clear-button" data-action="clear-category" data-category="land">مسح الاكتشافات</button>
          </div>
          <div class="notebook-land-list">${landRows}</div>
        </section>
        <div class="notebook-footer"><b>حفظ التقدّم</b><span>أربعة فصول متصلة</span><small>تُحفظ الأدلة والمهام لكل عالم تلقائيًا في متصفحك.</small><button type="button" class="quiet-button reset-progress-button" data-action="reset-progress">إعادة تعيين اللعبة بالكامل</button></div>
      </aside>
      <section class="confirm-modal" aria-hidden="true" role="dialog" aria-modal="true">
        <div class="confirm-panel">
          <div class="eyebrow">إدارة الاكتشافات</div>
          <h3 class="confirm-title">مسح اكتشافات الفئة</h3>
          <p class="confirm-message"></p>
          <div class="confirm-actions">
            <button type="button" class="collect-button confirm-accept-button" data-action="confirm-clear-category">تأكيد المسح</button>
            <button type="button" class="quiet-button confirm-cancel-button" data-action="cancel-clear-category">إلغاء</button>
          </div>
        </div>
      </section>
      <div class="finale-subtitle" dir="rtl" aria-live="polite"></div>
      <div class="finale-curtain" aria-hidden="true"></div>`
  }
}
