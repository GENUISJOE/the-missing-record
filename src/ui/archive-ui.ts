import { EVIDENCE, type CameraMode, type EvidenceId, type EvidenceRecord } from '../game/archive'

export type ArchiveMapState = {
  x: number
  z: number
  cameraMode: CameraMode
  progress: number
  total: number
}

export type ArchiveUiActions = {
  enter(): void
  toggleCamera(): void
  toggleNotebook(): void
  closeInspection(): void
  collectEvidence(id: EvidenceId): void
}

export type ArchiveUiState = {
  objective: string
  nearby?: EvidenceRecord
  progress: number
  total: number
  map: ArchiveMapState
  collected: EvidenceId[]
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
  private readonly mapPlayer: HTMLElement
  private readonly characterStatusEl: HTMLElement
  private activeEvidenceId?: EvidenceId
  private inspectionOpen = false
  private notebookOpen = false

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
    this.mapPlayer = this.root.querySelector('.map-player')!
    this.characterStatusEl = this.root.querySelector('.character-status')!
    this.root.addEventListener('click', event => this.onClick(event))
    this.root.addEventListener('pointerdown', event => event.stopPropagation())
  }

  get isBlockingInput(): boolean { return this.inspectionOpen || this.notebookOpen }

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
    this.modeEl.textContent = mode === 'first' ? 'منظور الشخص الأول' : 'منظور الشخص الثالث'
    this.root.querySelector('.camera-chip')?.classList.toggle('is-third', mode === 'third')
  }

  setCharacterStatus(status: string): void {
    this.characterStatusEl.textContent = status
  }

  setProgress(progress: number, total: number): void {
    this.progressEl.innerHTML = `تم استرجاع <span dir="ltr">${progress} / ${total}</span> من الأدلة`
    this.progressBar.style.transform = `scaleX(${total ? progress / total : 0})`
  }

  sync(state: ArchiveUiState): void {
    if (this.isBlockingInput) return
    this.objectiveEl.textContent = state.objective
    this.setProgress(state.progress, state.total)
    this.mapPlayer.style.left = `${state.map.x * 100}%`
    this.mapPlayer.style.top = `${state.map.z * 100}%`
    this.setCameraMode(state.map.cameraMode)
    this.promptEl.classList.toggle('is-visible', Boolean(state.nearby))
    this.promptEl.innerHTML = state.nearby
      ? `<span class="prompt-key" dir="ltr">E</span><span>فحص <b>${this.escape(state.nearby.title)}</b></span>`
      : '<span class="prompt-muted">استكشف الأرشيف · يفتح المفتاح <span dir="ltr">N</span> دفتر التحقيق</span>'
    for (const record of EVIDENCE) {
      const row = this.root.querySelector<HTMLElement>(`[data-notebook-evidence="${record.id}"]`)
      row?.classList.toggle('is-collected', state.collected.includes(record.id))
      const stateEl = row?.querySelector('.evidence-row-state')
      if (stateEl) stateEl.textContent = state.collected.includes(record.id) ? 'مؤرشف' : 'غير مكتشف'
    }
  }

  showInspection(record: EvidenceRecord | undefined, collected: boolean): void {
    if (!record) return
    this.activeEvidenceId = record.id
    this.inspectionOpen = true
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
  }

  toggleNotebook(): boolean {
    if (this.inspectionOpen) this.closeInspection()
    this.notebookOpen = !this.notebookOpen
    this.notebook.classList.toggle('is-open', this.notebookOpen)
    this.notebook.setAttribute('aria-hidden', String(!this.notebookOpen))
    this.root.querySelector('[data-action="notebook"]')?.classList.toggle('is-active', this.notebookOpen)
    return this.notebookOpen
  }

  closeNotebook(): void {
    this.notebookOpen = false
    this.notebook.classList.remove('is-open')
    this.notebook.setAttribute('aria-hidden', 'true')
    this.root.querySelector('[data-action="notebook"]')?.classList.remove('is-active')
  }

  private onClick(event: MouseEvent): void {
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-action]')
    if (!target) return
    const action = target.dataset.action
    if (action === 'enter') this.actions.enter()
    if (action === 'camera') this.actions.toggleCamera()
    if (action === 'notebook') this.actions.toggleNotebook()
    if (action === 'close-notebook') this.closeNotebook()
    if (action === 'close-inspection') this.actions.closeInspection()
    if (action === 'collect-evidence' && this.activeEvidenceId) this.actions.collectEvidence(this.activeEvidenceId)
  }

  private escape(value: string): string {
    return value.replace(/[<>&"']/g, character => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[character] ?? character)
  }

  private template(): string {
    const evidenceRows = EVIDENCE.map(record => `
      <div class="evidence-row" data-notebook-evidence="${record.id}">
        <span class="evidence-row-index" dir="ltr">${String(EVIDENCE.indexOf(record) + 1).padStart(2, '0')}</span>
        <span class="evidence-row-copy"><b>${record.title}</b><small>${record.location}</small></span>
        <span class="evidence-row-state">غير مكتشف</span>
      </div>`).join('')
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
          <div class="header-actions">
            <button class="hud-button" data-action="notebook">دفتر التحقيق <span dir="ltr">N</span></button>
            <button class="hud-button camera-chip" data-action="camera"><span class="mode-label">منظور الشخص الأول</span><span dir="ltr">C</span></button>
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
            <i class="map-player" aria-label="موقع اللاعب"></i>
          </div>
          <div class="map-foot"><span>● موقعك الحالي</span><span>وجهات مختومة</span></div>
        </section>
        <div class="archive-status"><span class="status-dot"></span><div><small>حالة الميدان المتخيّلة</small><b class="character-status">مستكشف إجرائي بديل · النموذج ثلاثي الأبعاد مؤجل</b></div></div>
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
        <div class="notebook-footer"><b>الفصول القادمة</b><span>الأرض · الاقتصاد · المملكة</span><small>تبقى البوابات المختومة مقفلة في هذه المرحلة الأولى.</small></div>
      </aside>`
  }
}
