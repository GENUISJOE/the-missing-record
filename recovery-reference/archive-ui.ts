import { EVIDENCE, type CameraMode, type EvidenceId } from '../game/archive'
import type { Quality } from '../engine/save'
import type { WorldEvidenceRecord, WorldHudState } from '../game/worlds/types'

export type ArchiveMapPin = {
  id: EvidenceId
  x: number
  z: number
  collected: boolean
}

export type ArchiveMapState = {
  x: number
  z: number
  yaw?: number
  cameraMode: CameraMode
  progress: number
  total: number
  evidencePins?: ArchiveMapPin[]
}

export type ArchiveUiActions = {
  enter(): void
  toggleCamera(): void
  toggleNotebook(): void
  toggleQuality?(): void
  toggleMute?(): void
  closeInspection(): void
  closeNotebook?(): void
  collectEvidence(id: string): void
  inspectCollected?(id: string): void
  resetProgress?(): void
}

export type ArchiveUiState = {
  objective: string
  nearby?: WorldEvidenceRecord
  nearbyGateway?: string
  zone?: string
  progress: number
  total: number
  map: ArchiveMapState
  collected: string[]
  world?: WorldHudState
}

export class ArchiveUi {
  private readonly root: HTMLElement
  private readonly boot: HTMLElement
  private readonly intro: HTMLElement
  private readonly shell: HTMLElement
  private readonly inspection: HTMLElement
  private readonly notebook: HTMLElement
  private readonly objectiveEl: HTMLElement
  private readonly promptEl: HTMLElement
  private readonly progressEl: HTMLElement
  private readonly progressBar: HTMLElement
  private readonly modeEl: HTMLElement
  private readonly qualityLabelEl: HTMLElement
  private readonly muteLabelEl: HTMLElement
  private readonly mapPlayer: HTMLElement
  private readonly characterStatusEl: HTMLElement
  private readonly worldIdentityEl: HTMLElement
  private activeEvidenceId?: string
  private inspectionOpen = false
  private notebookOpen = false
  private transitionOpen = false

  private lastObjective = ''
  private lastProgressKey = ''
  private lastMapPosKey = ''
  private lastMapYawDeg = Number.NaN
  private lastMapPinsKey = ''
  private lastMode?: CameraMode
  private lastPromptKey = ''
  private lastZone = ''
  private lastCollectedKey = ''

  constructor(private readonly actions: ArchiveUiActions) {
    this.root = document.getElementById('ui')!
    this.root.innerHTML = this.template()
    this.boot = this.root.querySelector('.archive-boot')!
    this.intro = this.root.querySelector('.archive-intro')!
    this.shell = this.root.querySelector('.archive-shell')!
    this.inspection = this.root.querySelector('.inspection-modal')!
    this.notebook = this.root.querySelector('.notebook-drawer')!
    this.objectiveEl = this.root.querySelector('.objective-copy')!
    this.promptEl = this.root.querySelector('.interaction-prompt')!
    this.progressEl = this.root.querySelector('.evidence-progress-copy')!
    this.progressBar = this.root.querySelector('.evidence-progress i')!
    this.modeEl = this.root.querySelector('.mode-label')!
    this.qualityLabelEl = this.root.querySelector('.quality-label')!
    this.muteLabelEl = this.root.querySelector('.mute-label')!
    this.mapPlayer = this.root.querySelector('.map-player')!
    this.characterStatusEl = this.root.querySelector('.character-status')!
    this.worldIdentityEl = this.root.querySelector('.world-identity')!
    this.setInert(this.inspection, true)
    this.setInert(this.notebook, true)
    this.root.addEventListener('click', event => this.onClick(event))
    this.root.addEventListener('pointerdown', event => event.stopPropagation())
  }

  get isBlockingInput(): boolean { return this.inspectionOpen || this.notebookOpen || this.transitionOpen }
  get isTransitionAnimating(): boolean { return this.transitionOpen }

  private setInert(el: HTMLElement, value: boolean): void {
    if ('inert' in el) (el as HTMLElement & { inert: boolean }).inert = value
  }

  setBootProgress(value: number): void {
    const bar = this.root.querySelector<HTMLElement>('.boot-progress i')
    if (bar) bar.style.transform = `scaleX(${Math.max(0.06, Math.min(1, value))})`
  }

  showReady(): void {
    this.boot.classList.add('is-hidden')
    this.intro.classList.add('is-active')
  }

  enter(): void {
    this.intro.classList.remove('is-active')
    this.shell.classList.add('is-live')
    this.shell.setAttribute('aria-hidden', 'false')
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

  setProgress(progress: number, total: number): void {
    const key = `${progress}/${total}`
    if (this.lastProgressKey === key) return
    this.lastProgressKey = key
    this.progressEl.innerHTML = `تم استرجاع <span dir="ltr">${progress} / ${total}</span> من الأدلة`
    this.progressBar.style.transform = `scaleX(${total ? progress / total : 0})`
  }

  sync(state: ArchiveUiState): void {
    if (this.isBlockingInput) return

    const world = state.world
    if (world) {
      this.root.classList.toggle('is-land-world', world.world === 'land')
      this.root.querySelector('[data-action="notebook"]')?.classList.toggle('is-hidden', !world.archiveControls)
      this.root.querySelector('.archive-map')?.classList.toggle('is-hidden', !world.archiveControls)
      this.root.querySelector('.evidence-progress')?.classList.toggle('is-hidden', world.world !== 'land' && !world.archiveControls)
      this.worldIdentityEl.textContent = world.identity
    }

    if (this.lastObjective !== state.objective) {
      this.lastObjective = state.objective
      this.objectiveEl.textContent = state.objective
    }

    this.setProgress(state.progress, state.total)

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
      const pinsKey = state.map.evidencePins.map(p => `${p.id}:${p.collected ? 1 : 0}`).join('|')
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

    this.setCameraMode(state.map.cameraMode)

    if (state.zone && this.lastZone !== state.zone) {
      this.lastZone = state.zone
      this.characterStatusEl.textContent = state.zone
    }

    const promptKey = state.nearby
      ? `ev:${state.nearby.id}`
      : state.nearbyGateway
        ? `gw:${state.nearbyGateway}`
        : 'idle'
    if (this.lastPromptKey !== promptKey) {
      this.lastPromptKey = promptKey
      this.promptEl.classList.toggle('is-visible', Boolean(state.nearby || state.nearbyGateway))
      if (state.nearby) {
        this.promptEl.innerHTML = `<span class="prompt-key" dir="ltr">E</span><span>فحص <b>${this.escape(state.nearby.title)}</b></span>`
      } else if (state.nearbyGateway) {
        this.promptEl.innerHTML = world?.world === 'land'
          ? `<span class="prompt-key" dir="ltr">E</span><span>العودة إلى <b>${this.escape(state.nearbyGateway)}</b></span>`
          : state.nearbyGateway === 'الأرض'
            ? '<span class="prompt-key" dir="ltr">E</span><span>دخول <b>الأرض / THE LAND</b></span>'
            : `<span class="prompt-muted">بوابة <b>${this.escape(state.nearbyGateway)}</b> المختومة — تفتح في الفصول القادمة</span>`
      } else {
        this.promptEl.innerHTML = '<span class="prompt-muted">استكشف الأرشيف · يفتح المفتاح <span dir="ltr">N</span> دفتر التحقيق</span>'
      }
    }

    const collectedKey = state.collected.slice().sort().join(',')
    if (this.lastCollectedKey !== collectedKey) {
      this.lastCollectedKey = collectedKey
      for (const record of EVIDENCE) {
        const has = state.collected.includes(record.id)
        const row = this.root.querySelector<HTMLElement>(`[data-notebook-evidence="${record.id}"]`)
        row?.classList.toggle('is-collected', has)
        const stateEl = row?.querySelector('.evidence-row-state')
        if (stateEl) stateEl.textContent = has ? 'مؤرشف' : 'غير مكتشف'
      }
    }
  }

  setWorldTransition(phase: 'opening' | 'fade-out' | 'loading' | 'fade-in' | 'complete' | 'error', world: 'archive' | 'land'): void {
    let overlay = this.root.querySelector<HTMLElement>('.world-transition')
    if (!overlay) {
      overlay = document.createElement('section')
      overlay.className = 'world-transition'
      overlay.innerHTML = '<div class="world-transition-card"><small></small><strong></strong><i></i></div>'
      this.root.appendChild(overlay)
    }
    overlay.querySelector('small')!.textContent = world === 'land' ? 'العالم الأول / WORLD 01' : 'قاعة الأرشيف / ARCHIVE HALL'
    overlay.querySelector('strong')!.textContent = world === 'land' ? 'الأرض / THE LAND' : 'العودة إلى الأرشيف / RETURN TO ARCHIVE'
    const visible = phase !== 'complete' && phase !== 'error'
    overlay.classList.toggle('is-visible', visible)
    overlay.classList.toggle('is-fading-in', phase === 'fade-in')
    this.transitionOpen = visible
    if (!visible) window.setTimeout(() => overlay?.classList.remove('is-visible'), 80)
  }

  showInspection(record: WorldEvidenceRecord | undefined, collected: boolean): void {
    if (!record) return
    this.activeEvidenceId = record.id
    this.inspectionOpen = true
    this.setInert(this.inspection, false)
    this.inspection.classList.add('is-open')
    this.inspection.setAttribute('aria-hidden', 'false')
    this.inspection.querySelector('.inspection-kicker')!.textContent = record.location
    this.inspection.querySelector('.inspection-title')!.textContent = record.title
    this.inspection.querySelector('.inspection-description')!.textContent = record.description
    this.inspection.querySelector('.inspection-clue')!.textContent = record.clue
    this.inspection.querySelector('.inspection-fiction')!.textContent = record.fictionalNote
    const collect = this.inspection.querySelector<HTMLButtonElement>('[data-action="collect-evidence"]')!
    collect.disabled = collected
    collect.textContent = collected ? 'تمت أرشفة الدليل' : 'أرشفة هذا الدليل'
  }

  closeInspection(): void {
    this.inspectionOpen = false
    this.activeEvidenceId = undefined
    this.inspection.classList.remove('is-open')
    this.inspection.setAttribute('aria-hidden', 'true')
    this.setInert(this.inspection, true)
  }

  toggleNotebook(): boolean {
    if (this.inspectionOpen) this.closeInspection()
    this.notebookOpen = !this.notebookOpen
    this.setInert(this.notebook, !this.notebookOpen)
    this.notebook.classList.toggle('is-open', this.notebookOpen)
    this.notebook.setAttribute('aria-hidden', String(!this.notebookOpen))
    this.root.querySelector('[data-action="notebook"]')?.classList.toggle('is-active', this.notebookOpen)
    return this.notebookOpen
  }

  closeNotebook(): void {
    this.notebookOpen = false
    this.notebook.classList.remove('is-open')
    this.notebook.setAttribute('aria-hidden', 'true')
    this.setInert(this.notebook, true)
    this.root.querySelector('[data-action="notebook"]')?.classList.remove('is-active')
  }

  private onClick(event: MouseEvent): void {
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-action]')
    if (!target) return
    const action = target.dataset.action
    if (action === 'enter') this.actions.enter()
    if (action === 'camera') this.actions.toggleCamera()
    if (action === 'notebook') this.actions.toggleNotebook()
    if (action === 'quality') this.actions.toggleQuality?.()
    if (action === 'mute') this.actions.toggleMute?.()
    if (action === 'close-notebook') {
      if (this.actions.closeNotebook) this.actions.closeNotebook()
      else this.actions.closeInspection()
    }
    if (action === 'close-inspection') this.actions.closeInspection()
    if (action === 'collect-evidence' && this.activeEvidenceId) this.actions.collectEvidence(this.activeEvidenceId)
    if (action === 'inspect-collected') {
      const id = target.dataset.evidenceId
      if (id && target.classList.contains('is-collected')) {
        this.actions.inspectCollected?.(id)
      }
    }
    if (action === 'reset-progress') {
      this.actions.resetProgress?.()
    }
  }

  private escape(value: string): string {
    return value.replace(/[<>&"']/g, character => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[character] ?? character)
  }

  private template(): string {
    const evidenceRows = EVIDENCE.map(record => `
      <button type="button" class="evidence-row" data-notebook-evidence="${record.id}" data-action="inspect-collected" data-evidence-id="${record.id}">
        <span class="evidence-row-index" dir="ltr">${String(EVIDENCE.indexOf(record) + 1).padStart(2, '0')}</span>
        <span class="evidence-row-copy"><b>${record.title}</b><small>${record.location}</small></span>
        <span class="evidence-row-state">غير مكتشف</span>
      </button>`).join('')
    const mapPins = EVIDENCE.map(record => `<i class="map-pin" data-map-pin="${record.id}" title="${record.title}"></i>`).join('')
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
          <button class="enter-button" data-action="enter">دخول قاعة الأرشيف <span aria-hidden="true">←</span></button>
          <div class="intro-controls"><span dir="ltr">WASD</span> / الأسهم للحركة · الفأرة للنظر · <span dir="ltr">C</span> الكاميرا · <span dir="ltr">Shift</span> للجري · <span dir="ltr">Space</span> للقفز · <span dir="ltr">E</span> للفحص · <span dir="ltr">N</span> دفتر التحقيق</div>
        </div>
      </section>
      <div class="archive-shell" aria-hidden="true">
        <header class="archive-header">
          <div class="brand-lockup"><span class="brand-mark">𓂀</span><div><strong>السجل المفقود</strong><small>قاعة الأرشيف / مرحلة التحقيق <span dir="ltr">01</span></small></div></div>
          <div class="world-identity">قاعة الأرشيف</div>
          <div class="header-actions">
            <button class="hud-button" data-action="notebook">دفتر التحقيق <span dir="ltr">N</span></button>
            <button class="hud-button camera-chip" data-action="camera"><span class="mode-label">منظور الشخص الأول</span><span dir="ltr">C</span></button>
            <button class="hud-button quality-chip" data-action="quality"><span class="quality-label">الدقة: متوسطة</span></button>
            <button class="hud-button mute-chip" data-action="mute"><span class="mute-label">الصوت: مفعل</span></button>
          </div>
        </header>
        <section class="objective-card">
          <div class="eyebrow">الهدف الحالي</div>
          <p class="objective-copy">ادخل الأرشيف واعثر على السجل الناقص عند المنصة المركزية.</p>
          <div class="evidence-progress"><span class="evidence-progress-copy">تم استرجاع <span dir="ltr">0 / 3</span> من الأدلة</span><i></i></div>
        </section>
        <section class="archive-map" aria-label="خريطة الأرشيف المصغرة">
          <div class="map-label"><span class="status-dot"></span> خريطة الأرشيف</div>
          <div class="map-viewport" dir="ltr">
            <span class="map-grid map-grid-a"></span><span class="map-grid map-grid-b"></span>
            <span class="map-section map-entrance" dir="rtl">المدخل</span>
            <span class="map-section map-hall" dir="rtl">القاعة المركزية</span>
            <span class="map-section map-statue" dir="rtl">ساحة التماثيل</span>
            <span class="map-section map-relief" dir="rtl">قاعة النقوش</span>
            <span class="map-gateway map-gateway-land" dir="rtl">الأرض</span><span class="map-gateway map-gateway-economy" dir="rtl">الاقتصاد</span><span class="map-gateway map-gateway-kingdom" dir="rtl">المملكة</span>
            ${mapPins}
            <i class="map-player" aria-label="موقع اللاعب"></i>
          </div>
          <div class="map-foot"><span>● موقعك الحالي</span><span>وجهات مختومة</span></div>
        </section>
        <div class="archive-status"><span class="status-dot"></span><div><small>الموقع الحالي</small><b class="character-status">المدخل الملكي للأرشيف</b></div></div>
        <div class="interaction-prompt"><span class="prompt-muted">استكشف الأرشيف · يفتح المفتاح <span dir="ltr">N</span> دفتر التحقيق</span></div>
        <div class="archive-controls"><span class="control-key-group" dir="ltr"><span class="control-key">W</span><span class="control-key">A</span><span class="control-key">S</span><span class="control-key">D</span></span><span>للحركة</span><span class="control-divider"></span><span class="control-key wide">الفأرة</span><span>للنظر</span><span class="control-divider"></span><span class="control-key" dir="ltr">E</span><span>للفحص</span></div>
        <div class="touch" aria-hidden="true"><div class="touch-stick"><i></i></div><button data-touch="jump">قفز</button><button data-touch="dash">فحص</button></div>
      </div>
      <section class="inspection-modal" aria-hidden="true">
        <div class="inspection-panel">
          <button class="overlay-close" data-action="close-inspection" aria-label="إغلاق الفحص">×</button>
          <div class="inspection-kicker">منصة الأدلة المركزية</div>
          <h2 class="inspection-title">السجل الناقص</h2>
          <p class="inspection-description"></p>
          <div class="clue-card"><span>ملاحظة ميدانية</span><p class="inspection-clue"></p></div>
          <p class="inspection-fiction"></p>
          <div class="inspection-actions"><button class="collect-button" data-action="collect-evidence">أرشفة هذا الدليل</button><button class="quiet-button" data-action="close-inspection">العودة إلى القاعة <span dir="ltr">Esc</span></button></div>
        </div>
      </section>
      <aside class="notebook-drawer" aria-hidden="true">
        <div class="notebook-head"><div><div class="eyebrow">دفتر التحقيق</div><h2>مدخل الأرشيف <span dir="ltr">01</span></h2></div><button class="overlay-close" data-action="close-notebook" aria-label="إغلاق دفتر التحقيق">×</button></div>
        <p class="notebook-lede">سجل عمل متخيّل. قد تفسّر القرائن الثلاث سبب إزالة السطر الأخير من لوح الأرشيف.</p>
        <div class="notebook-list">${evidenceRows}</div>
        <div class="notebook-footer"><b>الفصول القادمة</b><span>الأرض · الاقتصاد · المملكة</span><small>تبقى البوابات المختومة مقفلة في هذه المرحلة الأولى.</small><button type="button" class="quiet-button reset-progress-button" data-action="reset-progress">إعادة بدء التحقيق</button></div>
      </aside>`
  }
}
