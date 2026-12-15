import { EVIDENCE, type CameraMode, type EvidenceId, type EvidenceRecord, type EvidenceTerm, type StatueInfo } from '../game/archive'
import type { Quality } from '../engine/save'
import { JUDGMENT_CHALLENGE, type JudgmentFocus } from '../game/worlds/land/types'
import type { WorldHudState, WorldEvidenceRecord } from '../game/worlds/types'
import { ECONOMY_EVIDENCE } from '../game/worlds/economy'
import { LAND_EVIDENCE, LAND_CLUES } from '../game/worlds/land'
import { KINGDOM_BRIEFINGS, KINGDOM_EVIDENCE } from '../game/worlds/kingdom'
import type { KingdomMissionId } from '../game/worlds/kingdom-types'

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
  backToNotebook?(): void
  inspectCollected?(id: string): void
  resetProgress?(): void
}

export type ArchiveUiState = {
  world?: 'archive' | 'land' | 'economy' | 'kingdom'
  objective: string
  nearby?: Pick<WorldEvidenceRecord, 'id' | 'title'>
  nearbyStatue?: { id: string; title: string }
  nearbyInspectable?: WorldHudState['nearbyInspectable']
  nearbyGateway?: string
  nearbyActivity?: WorldHudState['nearbyActivity']
  landPortalOpen?: boolean
  economyPortalOpen?: boolean
  kingdomPortalOpen?: boolean
  zone?: string
  progress: number
  total: number
  map?: ArchiveMapState
  collected?: string[]
  notebookEntries?: WorldEvidenceRecord[]
}

export class ArchiveUi {
  private readonly root: HTMLElement
  private readonly boot: HTMLElement
  private readonly intro: HTMLElement
  private readonly shell: HTMLElement
  private readonly inspection: HTMLElement
  private readonly inspectionPanel: HTMLElement
  private readonly inspectionModeBadge: HTMLElement
  private readonly inspectionSavedPill: HTMLElement
  private readonly inspectionBody: HTMLElement
  private readonly backToNotebookBtn: HTMLButtonElement
  private readonly notebook: HTMLElement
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
  private readonly mapPlayer: HTMLElement
  private readonly characterStatusEl: HTMLElement
  private inspectionOpen = false
  private notebookOpen = false
  private settingsOpen = false

  private lastObjective = ''
  private lastProgressKey = ''
  private lastMapPosKey = ''
  private lastMapYawDeg = Number.NaN
  private lastMapPinsKey = ''
  private lastMode?: CameraMode
  private lastPromptKey = ''
  private lastZone = ''
  private lastCollectedKey = ''
  private activeWorld: 'archive' | 'land' | 'economy' | 'kingdom' = 'archive'
  private economyBriefingAccept?: () => void
  private kingdomBriefingAccept?: () => void
  private bannerTimer = 0

  constructor(private readonly actions: ArchiveUiActions) {
    this.root = document.getElementById('ui')!
    this.root.innerHTML = this.template()
    this.boot = this.root.querySelector('.archive-boot')!
    this.intro = this.root.querySelector('.archive-intro')!
    this.shell = this.root.querySelector('.archive-shell')!
    this.inspection = this.root.querySelector('.inspection-modal')!
    this.inspectionPanel = this.inspection.querySelector('.inspection-panel')!
    this.inspectionModeBadge = this.inspection.querySelector('.inspection-mode-badge')!
    this.inspectionSavedPill = this.inspection.querySelector('.inspection-saved-pill')!
    this.inspectionBody = this.inspection.querySelector('.inspection-body')!
    this.backToNotebookBtn = this.inspection.querySelector<HTMLButtonElement>('[data-action="back-to-notebook"]')!
    this.notebook = this.root.querySelector('.notebook-drawer')!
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
    this.mapPlayer = this.root.querySelector('.map-player')!
    this.characterStatusEl = this.root.querySelector('.character-status')!
    this.setInert(this.inspection, true)
    this.setInert(this.notebook, true)
    this.setInert(this.settingsPanel, true)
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

  get isBlockingInput(): boolean { return this.inspectionOpen || this.notebookOpen }
  get isSettingsOpen(): boolean { return this.settingsOpen }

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

  setProgress(progress: number, total: number, world: 'archive' | 'land' | 'economy' | 'kingdom' = 'archive'): void {
    const key = `${world}:${progress}/${total}`
    if (this.lastProgressKey === key) return
    this.lastProgressKey = key
    this.progressEl.innerHTML = world === 'land'
      ? `قرائن الأرض الموثقة <span dir="ltr">${progress} / ${total}</span>`
      : world === 'kingdom'
        ? `مهام المملكة المنجزة <span dir="ltr">${progress} / ${total}</span>`
        : world === 'economy'
        ? `أنشطة الاقتصاد الموثقة <span dir="ltr">${progress} / ${total}</span>`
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
          ? '<span class="prompt-muted">استكشف المملكة وتحدث إلى أهلها</span>'
        : '<span class="prompt-muted">استكشف الأرشيف · يفتح المفتاح <span dir="ltr">N</span> دفتر التحقيق</span>'
  }

  sync(state: ArchiveUiState): void {
    if (this.isBlockingInput) return

    this.setObjective(state.objective)

    const world = state.world ?? 'archive'
    this.setProgress(state.progress, state.total, world)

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
    }

    if (state.zone && this.lastZone !== state.zone) {
      this.lastZone = state.zone
      this.characterStatusEl.textContent = state.zone
    }

    const archiveComplete = world === 'archive' && state.total > 0 && state.progress >= state.total
    const promptKey = state.nearby
      ? `ev:${state.nearby.id}`
      : state.nearbyStatue
        ? `st:${state.nearbyStatue.id}`
        : state.nearbyActivity
          ? `act:${state.nearbyActivity.id}:${state.nearbyActivity.label}`
          : state.nearbyInspectable
            ? `inspectable:${state.nearbyInspectable.id}:${state.nearbyInspectable.title}:${state.nearbyInspectable.actionLabel ?? ''}`
          : state.nearbyGateway
            ? `gw:${state.nearbyGateway}:${archiveComplete && state.nearbyGateway === 'الأرض' ? (state.landPortalOpen !== false ? 'open' : 'opening') : state.nearbyGateway === 'الاقتصاد' ? (state.economyPortalOpen ? 'open' : 'sealed') : state.nearbyGateway === 'المملكة' ? (state.kingdomPortalOpen ? 'open' : 'sealed') : 'sealed'}`
            : 'idle'
    if (this.lastPromptKey !== promptKey) {
      this.lastPromptKey = promptKey
      this.promptEl.classList.toggle('is-visible', Boolean(state.nearby || state.nearbyStatue || state.nearbyInspectable || state.nearbyActivity || state.nearbyGateway))
      if (state.nearby) {
        this.promptEl.innerHTML = `<span class="prompt-key" dir="ltr">E</span><span>فحص <b>${this.escape(state.nearby.title)}</b></span>`
      } else if (state.nearbyStatue) {
        const labelPrefix = world === 'archive' ? 'تمثال ' : ''
        this.promptEl.innerHTML = `<span class="prompt-key" dir="ltr">E</span><span>فحص <b>${labelPrefix}${this.escape(state.nearbyStatue.title)}</b></span>`
      } else if (state.nearbyInspectable) {
        this.promptEl.innerHTML = `<span class="prompt-key" dir="ltr">E</span><span>${this.escape(state.nearbyInspectable.actionLabel ?? 'تفاعل')} <b>${this.escape(state.nearbyInspectable.title)}</b></span>`
      } else if (state.nearbyActivity) {
        this.promptEl.innerHTML = `<span class="prompt-key" dir="ltr">E</span><span>${this.escape(state.nearbyActivity.label)}</span>`
      } else if (state.nearbyGateway) {
        this.promptEl.innerHTML = world === 'land' || world === 'kingdom'
          ? `<span class="prompt-key" dir="ltr">E</span><span><b>${this.escape(state.nearbyGateway)}</b></span>`
          : world === 'archive' && archiveComplete && state.nearbyGateway === 'الأرض'
            ? state.landPortalOpen !== false
              ? `<span class="prompt-portal">بوابة الأرض مفتوحة — <b>اعبر البوابة للدخول إلى الأرض</b></span>`
              : `<span class="prompt-muted">تُفتح بوابة <b>الأرض</b> وتتوهج البوابة — استعد للعبور</span>`
            : world === 'archive' && state.nearbyGateway === 'المملكة' && state.kingdomPortalOpen
              ? '<span class="prompt-portal">بوابة المملكة مفتوحة — <b>اعبر البوابة للدخول إلى المملكة</b></span>'
              : world === 'archive' && state.nearbyGateway === 'الاقتصاد' && state.economyPortalOpen
              ? `<span class="prompt-portal">بوابة الاقتصاد مفتوحة — <b>اعبر البوابة للدخول إلى الاقتصاد</b></span>`
              : world !== 'archive' ? `<span class="prompt-key" dir="ltr">E</span><span><b>${this.escape(state.nearbyGateway)}</b></span>` : `<span class="prompt-muted">بوابة <b>${this.escape(state.nearbyGateway)}</b> المختومة — تفتح في الفصول القادمة</span>`
      } else {
        this.promptEl.innerHTML = world === 'land'
          ? '<span class="prompt-muted">استكشف الأرض · يفتح المفتاح <span dir="ltr">N</span> سجل التحقيق</span>'
          : world === 'kingdom'
            ? '<span class="prompt-muted">استكشف المملكة وتحدث إلى أهلها</span>'
            : world === 'economy'
            ? '<span class="prompt-muted">تابع سجل الزراعة بين الحقول والسوق والمخزن</span>'
            : '<span class="prompt-muted">استكشف الأرشيف · يفتح المفتاح <span dir="ltr">N</span> دفتر التحقيق</span>'
      }
    }

    if (state.collected) this.setCollected(state.collected)
    if (state.notebookEntries) {
      this.setLandNotebookEntries(state.notebookEntries.filter(entry => !entry.id.startsWith('economy-')))
      this.setEconomyNotebookEntries(state.notebookEntries.filter(entry => entry.id.startsWith('economy-')))
      this.setKingdomNotebookEntries(state.notebookEntries.filter(entry => entry.id.startsWith('kingdom-')))
    }
  }

  setCollected(collected: string[]): void {
    const collectedKey = collected.slice().sort().join(',')
    if (this.lastCollectedKey === collectedKey) return
    this.lastCollectedKey = collectedKey
    for (const record of [...EVIDENCE, LAND_EVIDENCE, ...LAND_CLUES, ...ECONOMY_EVIDENCE, ...KINGDOM_EVIDENCE]) {
      const has = collected.includes(record.id)
      const row = this.root.querySelector<HTMLElement>(`[data-notebook-evidence="${record.id}"]`)
      row?.classList.toggle('is-collected', has)
      row?.setAttribute('aria-disabled', String(!has))
      const stateEl = row?.querySelector('.evidence-row-state')
      if (stateEl) stateEl.textContent = has ? 'مؤرشف · عرض السجل' : 'غير مكتشف'
    }
  }

  setLandNotebookEntries(entries: WorldEvidenceRecord[]): void {
    void entries
  }

  setEconomyNotebookEntries(entries: WorldEvidenceRecord[]): void { void entries }

  setKingdomNotebookEntries(entries: WorldEvidenceRecord[]): void { void entries }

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
    this.inspection.classList.remove('is-judgment')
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

  showKingdomBriefing(missionId: KingdomMissionId, onAccept: () => void): void {
    const briefing = KINGDOM_BRIEFINGS[missionId]
    if (!briefing) return
    this.kingdomBriefingAccept = onAccept
    if (this.settingsOpen) this.closeSettings()
    this.inspectionOpen = true
    this.setInert(this.inspection, false)
    this.inspection.classList.remove('is-judgment')
    this.inspection.classList.add('is-open')
    this.inspection.setAttribute('aria-hidden', 'false')
    this.inspectionPanel.dataset.mode = 'briefing'
    this.inspectionModeBadge.textContent = 'مهمة جديدة · المملكة'
    this.inspectionSavedPill.textContent = 'معلومات تاريخية وسيناريو قصصي منفصلان'
    const names: Record<string, string> = { pharaoh: 'الفرعون', vizier: 'الوزير', craftsman: 'الحرفي الماهر', 'industrial-worker': 'عامل النسيج' }
    this.inspection.querySelector('.inspection-kicker')!.textContent = `موجز ${names[briefing.characterId] ?? 'الشخصية'}`
    this.inspection.querySelector('.inspection-title')!.textContent = ({ 'neglectful-governor': 'مكتب الحاكم', 'organizing-grain-stores': 'مخزن الحبوب', 'sun-dried-bricks': 'ساحة البناء', 'textile-production': 'ورشة النسيج' } as Record<KingdomMissionId, string>)[missionId]
    const text = this.escape(briefing.text)
    const split = /(?:في سيناريو اللعبة الخيالي|في مهمتنا المتخيّلة|في حكايتنا الخيالية)/.exec(text)
    const historical = split ? text.slice(0, split.index).trim() : text
    const scenario = split ? text.slice(split.index).trim() : 'لا يوجد سيناريو إضافي.'
    this.inspectionBody.innerHTML = `<section class="edu-section"><h3>السياق التاريخي المدعوم بالكتب المدرسية</h3><p>${historical}</p></section><section class="edu-section edu-significance"><h3>سيناريو اللعبة الخيالي</h3><p>${scenario || text}</p></section><button type="button" class="quiet-button" data-action="accept-kingdom-briefing">تابع وابدأ المهمة</button>`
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
    onPass: () => void,
    onStageVisual?: (mood: 'idle' | 'tilted' | 'weighing' | 'balanced', focus?: JudgmentFocus) => void,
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
    let stageIndex = 0
    let unlocked = false

    const renderStage = () => {
      const stage = stages[stageIndex]
      const initialMood: 'idle' | 'weighing' | 'balanced' =
        stage.id === 'anubis-weighing'
          ? 'weighing'
          : stage.id === 'thoth-osiris' || stage.id === 'verdict-unlock'
            ? 'balanced'
            : 'idle'
      onStageVisual?.(initialMood, stage.focus)
      this.inspectionSavedPill.textContent = stage.stepLabel

      const stagePills = stages.map((_st, idx) => {
        const cls = idx < stageIndex ? 'is-done' : idx === stageIndex ? 'is-active' : ''
        return `<span class="judgment-stage-pill ${cls}">${idx + 1}</span>`
      }).join('')

      const options = stage.options ?? []
      const optionsHtml = options.map(opt => `
        <button type="button" class="judgment-option-btn" data-judgment-option="${opt.id}">
          ${this.escape(opt.label)}
        </button>`).join('')

      const initialScaleClass = initialMood === 'balanced' ? 'is-balanced' : ''
      const isFinalStage = stage.id === 'verdict-unlock' || options.length === 0

      if (isFinalStage && !unlocked) {
        unlocked = true
        onPass()
      }

      this.inspectionBody.innerHTML = `
        <div class="judgment-stage-bar">
          <div class="judgment-stage-pills">${stagePills}</div>
          <span class="judgment-stage-title">${this.escape(stage.title)}</span>
        </div>
        <p class="judgment-historical-note">${this.escape(stage.historicalNote)}</p>
        <p class="inspection-description">${this.escape(stage.prompt)}</p>
        <div class="judgment-scale-visual ${initialScaleClass}">
          <div class="judgment-pan"><span>القلب</span><b>⚖</b></div>
          <div class="judgment-beam"></div>
          <div class="judgment-pan"><span>ريشة ماعت</span><b>🪶</b></div>
        </div>
        ${options.length > 0 ? `<div class="judgment-options">${optionsHtml}</div>` : ''}
        <div class="judgment-feedback" role="status">${isFinalStage ? 'اكتمل الحساب بثبوت براءة المتوفى — تنزاح الآن البوابات البرونزية المؤدية إلى حقل القصب.' : ''}</div>
        <div class="judgment-next-wrap" ${isFinalStage ? '' : 'hidden'}>
          <button type="button" class="collect-button judgment-next-btn">${this.escape(stage.nextButtonLabel)}</button>
        </div>
        <p class="judgment-disclaimer">${this.escape(JUDGMENT_CHALLENGE.reconstructionNote)}</p>`
      this.inspectionPanel.scrollTop = 0

      const buttons = this.inspectionBody.querySelectorAll<HTMLButtonElement>('[data-judgment-option]')
      const scaleEl = this.inspectionBody.querySelector<HTMLElement>('.judgment-scale-visual')
      const feedbackEl = this.inspectionBody.querySelector<HTMLElement>('.judgment-feedback')
      const nextWrap = this.inspectionBody.querySelector<HTMLElement>('.judgment-next-wrap')
      const nextBtn = this.inspectionBody.querySelector<HTMLButtonElement>('.judgment-next-btn')

      if (isFinalStage && nextBtn) {
        nextBtn.onclick = () => {
          this.actions.closeInspection()
        }
      }

      buttons.forEach(btn => {
        btn.addEventListener('click', () => {
          const chosen = options.find(o => o.id === btn.dataset.judgmentOption)
          if (!chosen) return
          buttons.forEach(b => b.classList.remove('is-correct', 'is-wrong'))
          if (chosen.correct) {
            btn.classList.add('is-correct')
            scaleEl?.classList.remove('is-tilted')
            scaleEl?.classList.add('is-balanced')
            onStageVisual?.(stage.id === 'anubis-weighing' || stageIndex >= 2 ? 'balanced' : initialMood, stage.focus)
            if (feedbackEl) feedbackEl.textContent = chosen.feedback
            if (nextWrap && nextBtn) {
              nextWrap.hidden = false
              nextBtn.textContent = stage.nextButtonLabel
              nextBtn.onclick = () => {
                if (stageIndex < stages.length - 1) {
                  stageIndex += 1
                  renderStage()
                } else {
                  this.actions.closeInspection()
                }
              }
            }
          } else {
            btn.classList.add('is-wrong')
            scaleEl?.classList.remove('is-balanced')
            scaleEl?.classList.add('is-tilted')
            onStageVisual?.('tilted', stage.focus)
            if (nextWrap) nextWrap.hidden = true
            if (feedbackEl) feedbackEl.textContent = chosen.feedback
          }
        })
      })
    }

    renderStage()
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
    this.economyBriefingAccept = undefined
    this.kingdomBriefingAccept = undefined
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
  }

  toggleNotebook(): boolean {
    if (this.inspectionOpen) this.closeInspection()
    if (this.settingsOpen) this.closeSettings()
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
    const rawTarget = event.target as HTMLElement
    if (this.settingsOpen && !this.settingsControl.contains(rawTarget)) {
      this.closeSettings()
    }
    const target = rawTarget.closest<HTMLElement>('[data-action]')
    if (!target) return
    const action = target.dataset.action
    if (action === 'accept-economy-briefing') { this.economyBriefingAccept?.(); this.economyBriefingAccept = undefined; return }
    if (action === 'accept-kingdom-briefing') { this.kingdomBriefingAccept?.(); this.kingdomBriefingAccept = undefined; return }
    if (action === 'enter') this.actions.enter()
    if (action === 'camera') this.actions.toggleCamera()
    if (action === 'notebook') this.actions.toggleNotebook()
    if (action === 'settings') this.toggleSettings()
    if (action === 'quality') this.actions.toggleQuality?.()
    if (action === 'mute') this.actions.toggleMute?.()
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
    if (action === 'reset-progress') {
      this.actions.resetProgress?.()
    }
  }

  private escape(value: string): string {
    return value.replace(/[<>&"']/g, character => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[character] ?? character)
  }

  syncWorld(state: WorldHudState, nearbyStatue?: StatueInfo, notebookCollected: string[] = state.collected): void {
    const world = state.world ?? 'archive'
    if (this.activeWorld !== world) {
      this.activeWorld = world
      this.root.dataset.world = world
      this.closeInspection()
      this.closeNotebook()
      this.lastObjective = ''
      this.lastProgressKey = ''
      this.lastPromptKey = ''
      this.lastZone = ''
      this.lastMapPosKey = ''
      this.lastMapYawDeg = Number.NaN
      this.lastCollectedKey = ''
    }
    const fallbackIdentity: Record<string, string> = { archive: 'قاعة الأرشيف', land: 'الأرض', economy: 'الاقتصاد', kingdom: 'المملكة' }
    const identity = (state.identity || fallbackIdentity[world]).split('/')[0].trim()
    this.identityEl.textContent = identity
    this.brandIdentityEl.textContent = identity
    const collected = notebookCollected
    this.sync({
      world,
      objective: state.objective ?? '',
      nearby: nearbyStatue || state.nearbyInspectable ? undefined : state.nearbyEvidence,
      nearbyStatue: nearbyStatue ? { id: nearbyStatue.id, title: nearbyStatue.title } : undefined,
      nearbyInspectable: nearbyStatue ? undefined : state.nearbyInspectable,
      nearbyGateway: state.nearbyGateway,
      nearbyActivity: state.nearbyActivity,
      landPortalOpen: state.landPortalOpen,
      economyPortalOpen: state.economyPortalOpen,
      kingdomPortalOpen: state.kingdomPortalOpen,
      zone: state.zone,
      progress: state.progress,
      total: state.total,
      map: state.map,
      collected,
      notebookEntries: state.notebookEntries,
    })
  }

  private template(): string {
    const evidenceRows = EVIDENCE.map(record => `
      <button type="button" class="evidence-row" data-notebook-evidence="${record.id}" data-action="inspect-collected" data-evidence-id="${record.id}" aria-disabled="true">
        <span class="evidence-row-index" dir="ltr">${String(EVIDENCE.indexOf(record) + 1).padStart(2, '0')}</span>
        <span class="evidence-row-copy"><b>${record.title}</b><small>${record.location}</small></span>
        <span class="evidence-row-state">غير مكتشف</span>
      </button>`).join('')
    const landRows = [LAND_EVIDENCE, ...LAND_CLUES].map((record, idx) => `
      <button type="button" class="evidence-row" data-notebook-evidence="${record.id}" data-action="inspect-collected" data-evidence-id="${record.id}" aria-disabled="true">
        <span class="evidence-row-index" dir="ltr">${String(idx + 1).padStart(2, '0')}</span>
        <span class="evidence-row-copy"><b>${record.title}</b><small>${record.location}</small></span>
        <span class="evidence-row-state">غير مكتشف</span>
      </button>`).join('')
    const economyRows = ECONOMY_EVIDENCE.map((record, idx) => `
      <button type="button" class="evidence-row" data-notebook-evidence="${record.id}" data-action="inspect-collected" data-evidence-id="${record.id}" aria-disabled="true">
        <span class="evidence-row-index" dir="ltr">${String(idx + 1).padStart(2, '0')}</span>
        <span class="evidence-row-copy"><b>${record.title}</b><small>${record.location}</small></span>
        <span class="evidence-row-state">غير مكتشف</span>
      </button>`).join('')
    const kingdomRows = KINGDOM_EVIDENCE.map((record, idx) => `<button type="button" class="evidence-row" data-notebook-evidence="${record.id}" data-action="inspect-collected" data-evidence-id="${record.id}" aria-disabled="true"><span class="evidence-row-index" dir="ltr">${String(idx + 1).padStart(2, '0')}</span><span class="evidence-row-copy"><b>${record.title}</b><small>${record.location}</small></span><span class="evidence-row-state">غير مكتشف</span></button>`).join('')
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
          <div class="header-actions">
            <button class="hud-button" data-action="notebook">دفتر التحقيق <span dir="ltr">N</span></button>
            <button class="hud-button camera-chip" data-action="camera"><span class="mode-label">منظور الشخص الأول</span><span dir="ltr">C</span></button>
            <div class="settings-control">
              <button type="button" class="hud-button settings-button" data-action="settings" aria-label="الإعدادات" aria-expanded="false" aria-haspopup="true"><span class="settings-gear" aria-hidden="true">⚙</span></button>
              <div class="settings-panel" aria-hidden="true">
                <div class="settings-head">الإعدادات</div>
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
        <div class="restoration-banner" role="status" aria-live="polite"></div>
        <div class="touch" aria-hidden="true"><div class="touch-stick"><i></i></div><button data-touch="jump">قفز</button><button data-touch="dash">فحص</button></div>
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
        <p class="notebook-lede">تُحفظ الأدلة تلقائيًا عند فحصها؛ اختر أي دليل مؤرشف لعرض شرحه الكامل ومراجعه من الكتاب المدرسي.</p>
        <div class="notebook-list">${evidenceRows}</div>
        <div class="notebook-land-section">
          <div class="notebook-land-list">${landRows}</div>
        </div>
        <div class="notebook-economy-section">
          <div class="notebook-economy-heading">أدلة الاقتصاد</div>
          <div class="notebook-economy-list">${economyRows}</div>
        </div>
        <div class="notebook-kingdom-section"><div class="notebook-economy-heading">سجل المملكة</div><div class="notebook-kingdom-list">${kingdomRows}</div></div>
        <div class="notebook-footer"><b>الفصل التالي</b><span>المملكة</span><small>تظل بوابة المملكة مختومة حتى اكتمال هذا التحقيق.</small><button type="button" class="quiet-button reset-progress-button" data-action="reset-progress">إعادة بدء التحقيق</button></div>
      </aside>`
  }
}
