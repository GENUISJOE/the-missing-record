import { afterEach, describe, expect, it, vi } from 'vitest'
import { EVIDENCE, type EvidenceRecord } from '../src/game/archive'
import { LAND_EVIDENCE } from '../src/game/worlds/land'
import type { WorldHudState } from '../src/game/worlds/types'
import { ArchiveUi } from '../src/ui/archive-ui'

class ClassListStub {
  private readonly values = new Set<string>()
  add(value: string): void { this.values.add(value) }
  remove(value: string): void { this.values.delete(value) }
  contains(value: string): boolean { return this.values.has(value) }
  toggle(value: string, force?: boolean): boolean {
    const next = force ?? !this.values.has(value)
    if (next) this.values.add(value)
    else this.values.delete(value)
    return next
  }
}

class ElementStub {
  innerHTML = ''
  textContent = ''
  style: Record<string, string> = {}
  dataset: Record<string, string> = {}
  classList = new ClassListStub()
  attributes = new Map<string, string>()
  inert = false
  hidden = false
  scrollTop = 0
  private readonly children = new Map<string, ElementStub>()

  querySelector<T extends ElementStub = ElementStub>(selector: string): T {
    let child = this.children.get(selector)
    if (!child) {
      child = new ElementStub()
      this.children.set(selector, child)
    }
    return child as T
  }

  addEventListener(): void {}
  contains(): boolean { return false }
  setAttribute(name: string, value: string): void { this.attributes.set(name, value) }
}

function makeUi(root: ElementStub): ArchiveUi {
  vi.stubGlobal('document', {
    getElementById: () => root,
    addEventListener: () => {},
  })
  return new ArchiveUi({
    enter: () => {},
    toggleCamera: () => {},
    toggleNotebook: () => {},
    closeInspection: () => {},
  })
}

afterEach(() => vi.unstubAllGlobals())

describe('ArchiveUi multi-world presentation', () => {
  it('shows save feedback for Archive and LAND discoveries and includes both in the shared notebook', () => {
    const root = new ElementStub()
    const ui = makeUi(root)

    ui.showDiscovery(EVIDENCE[0])
    expect(root.querySelector('.inspection-modal').querySelector('.inspection-saved-pill').textContent).toBe('تم الحفظ تلقائيًا في الأرشيف')

    ui.showDiscovery(LAND_EVIDENCE as unknown as EvidenceRecord, 'land')
    expect(root.querySelector('.inspection-modal').querySelector('.inspection-saved-pill').textContent).toBe('تم الحفظ تلقائيًا في سجل الأرض')
    expect(root.innerHTML).toContain('data-notebook-evidence="land-seal-fragment"')
  })

  it('shows Arabic-first Kingdom HUD, interactive prompts, gate state and four separate notebook records', () => {
    const root = new ElementStub()
    const ui = makeUi(root)
    const kingdom: WorldHudState = {
      world: 'kingdom', identity: 'المملكة / KINGDOM', objective: 'استمع إلى شرح الفرعون.',
      nearbyInspectable: { id: 'brief-pharaoh', title: 'استمع إلى شرح الفرعون', actionLabel: 'تحدث' },
      nearbyGateway: 'العودة إلى الأرشيف', kingdomPortalOpen: true,
      progress: 0, total: 4, collected: ['kingdom-governor-report'], archiveControls: false,
    }
    ui.syncWorld(kingdom)
    expect(root.dataset.world).toBe('kingdom')
    expect(root.querySelector('.world-identity').textContent).toBe('المملكة')
    expect(root.querySelector('.evidence-progress-copy').innerHTML).toContain('مهام المملكة المنجزة')
    expect(root.querySelector('.interaction-prompt').innerHTML).toContain('تحدث')
    expect(root.innerHTML.match(/data-notebook-evidence="kingdom-/g)).toHaveLength(4)
    expect(root.querySelector('[data-notebook-evidence="kingdom-governor-report"]').classList.contains('is-collected')).toBe(true)
    expect(root.querySelector('[data-notebook-evidence="record-fragment"]').classList.contains('is-collected')).toBe(false)

    ui.syncWorld({ ...kingdom, nearbyInspectable: undefined, nearbyGateway: undefined, objective: 'اكتملت المهام.' })
    expect(root.querySelector('.interaction-prompt').innerHTML).toContain('استكشف المملكة')
    ui.syncWorld({ ...kingdom, world: 'archive', identity: 'قاعة الأرشيف / ARCHIVE', objective: 'افحص السجل.', nearbyInspectable: undefined, nearbyGateway: 'المملكة', progress: 3, total: 3, kingdomPortalOpen: true, collected: [] })
    expect(root.dataset.world).toBe('archive')
    expect(root.querySelector('.world-identity').textContent).toBe('قاعة الأرشيف')
    expect(root.querySelector('.interaction-prompt').innerHTML).toContain('بوابة المملكة مفتوحة')
  })

  it('presents Kingdom briefing with a distinct historical/game split and explicit accept action', () => {
    const root = new ElementStub()
    const ui = makeUi(root)
    const accept = vi.fn()
    ui.showKingdomBriefing('sun-dried-bricks', accept)
    expect(ui.isBlockingInput).toBe(true)
    const body = root.querySelector('.inspection-modal').querySelector('.inspection-body')
    expect(body.innerHTML).toContain('السياق التاريخي المدعوم بالكتب المدرسية')
    expect(body.innerHTML).toContain('سيناريو اللعبة الخيالي')
    expect(body.innerHTML).toContain('تابع وابدأ المهمة')
  })

  it('shows LAND identity, objective, LAND progress, evidence and return gateway copy', () => {
    const root = new ElementStub()
    const ui = makeUi(root)
    const landState: WorldHudState = {
      world: 'land',
      identity: 'الأرض / THE LAND',
      objective: 'اعثر على شظية ختم الأرض.',
      nearbyGateway: 'العودة إلى الأرشيف',
      zone: 'مصطبة الأرض الأولى',
      progress: 0,
      total: 1,
      collected: [],
      archiveControls: false,
    }

    ui.syncWorld(landState)

    expect(root.dataset.world).toBe('land')
    expect(root.querySelector('.world-identity').textContent).toBe('الأرض')
    expect(root.querySelector('.objective-copy').textContent).toBe('اعثر على شظية ختم الأرض.')
    expect(root.querySelector('.evidence-progress-copy').innerHTML).toContain('قرائن الأرض الموثقة')
    expect(root.querySelector('.evidence-progress-copy').innerHTML).toContain('0 / 1')
    expect(root.querySelector('.interaction-prompt').innerHTML).toContain('العودة إلى الأرشيف')

    ui.syncWorld({ ...landState, nearbyEvidence: LAND_EVIDENCE, nearbyGateway: undefined })
    expect(root.querySelector('.interaction-prompt').innerHTML).toContain(LAND_EVIDENCE.title)
  })

  it('updates the nearby LAND gateway prompt at 3/3 while keeping other Archive gates sealed', () => {
    const root = new ElementStub()
    const ui = makeUi(root)
    const archiveState: WorldHudState = {
      world: 'archive',
      identity: 'قاعة الأرشيف / ARCHIVE HALL',
      objective: 'اتجه إلى البوابة.',
      progress: 2,
      total: 3,
      collected: [],
      archiveControls: true,
    }

    ui.syncWorld({ ...archiveState, nearbyGateway: 'الأرض' })
    expect(root.querySelector('.interaction-prompt').innerHTML).toContain('بوابة <b>الأرض</b> المختومة')
    expect(root.querySelector('.interaction-prompt').innerHTML).not.toContain('مفتوحة')

    ui.syncWorld({ ...archiveState, progress: 3, collected: ['record-fragment', 'stone-palette-fragment', 'missing-cartouche'], nearbyGateway: 'الأرض' })
    expect(root.querySelector('.interaction-prompt').innerHTML).toContain('بوابة الأرض مفتوحة —')
    expect(root.querySelector('.interaction-prompt').innerHTML).toContain('اعبر البوابة للدخول إلى الأرض')
    expect(root.querySelector('.interaction-prompt').innerHTML).not.toContain('>E</span>')

    ui.syncWorld({ ...archiveState, progress: 3, nearbyGateway: 'الاقتصاد' })
    expect(root.querySelector('.interaction-prompt').innerHTML).toContain('بوابة <b>الاقتصاد</b> المختومة')

    ui.syncWorld({ ...archiveState, progress: 3, nearbyGateway: 'الاقتصاد', economyPortalOpen: true })
    expect(root.querySelector('.interaction-prompt').innerHTML).toContain('بوابة الاقتصاد مفتوحة')

    ui.syncWorld({ ...archiveState, progress: 3, nearbyGateway: 'المملكة' })
    expect(root.querySelector('.interaction-prompt').innerHTML).toContain('بوابة <b>المملكة</b> المختومة')
  })

  it('closes a blocking notebook on return, restores Archive evidence state and keeps statue prompt priority', () => {
    const root = new ElementStub()
    const ui = makeUi(root)
    const landState: WorldHudState = {
      world: 'land',
      identity: 'الأرض / THE LAND',
      objective: 'عد إلى بوابة الأرشيف.',
      progress: 0,
      total: 1,
      collected: [],
      archiveControls: false,
    }
    ui.syncWorld(landState)
    ui.syncWorld({ ...landState, progress: 1, collected: ['land-seal-fragment'] })
    expect(root.querySelector('.evidence-progress-copy').innerHTML).toContain('1 / 1')
    expect(root.querySelector('[data-notebook-evidence="record-fragment"]').classList.contains('is-collected')).toBe(false)
    ui.toggleNotebook()
    expect(ui.isBlockingInput).toBe(true)

    const archiveState: WorldHudState = {
      world: 'archive',
      identity: 'قاعة الأرشيف / ARCHIVE HALL',
      objective: 'افحص السجل الناقص.',
      nearbyEvidence: EVIDENCE[0],
      zone: 'القاعة المركزية',
      progress: 1,
      total: 3,
      map: { x: 0.5, z: 0.5, yaw: Math.PI, cameraMode: 'first', progress: 1, total: 3 },
      collected: ['record-fragment'],
      archiveControls: true,
    }
    const statue = {
      id: 'statue-test',
      title: 'سنوسرت الثالث',
      subtitle: 'معلومة تاريخية',
      location: 'القاعة المركزية',
      fact: 'معلومة اختبارية',
      reference: 'مرجع اختباري',
    } as unknown as Parameters<ArchiveUi['syncWorld']>[1]
    ui.syncWorld(archiveState, statue, ['record-fragment', 'land-seal-fragment', 'economy-broken-seal'])

    expect(ui.isBlockingInput).toBe(false)
    expect(root.dataset.world).toBe('archive')
    expect(root.querySelector('.world-identity').textContent).toBe('قاعة الأرشيف')
    expect(root.querySelector('.evidence-progress-copy').innerHTML).toContain('1 / 3')
    expect(root.querySelector('.interaction-prompt').innerHTML).toContain('تمثال سنوسرت الثالث')
    expect(root.querySelector('[data-notebook-evidence="record-fragment"]').classList.contains('is-collected')).toBe(true)
    expect(root.querySelector('[data-notebook-evidence="land-seal-fragment"]').classList.contains('is-collected')).toBe(true)
    expect(root.querySelector('[data-notebook-evidence="economy-broken-seal"]').classList.contains('is-collected')).toBe(true)
  })

  it('keeps unique cross-world evidence synchronized on Archive reload and return', () => {
    const root = new ElementStub()
    const ui = makeUi(root)
    const archiveState: WorldHudState = {
      world: 'archive', identity: 'قاعة الأرشيف / ARCHIVE HALL', objective: 'افحص الأدلة.', progress: 1, total: 3,
      collected: ['record-fragment'], archiveControls: true,
    }
    const collected = ['record-fragment', 'land-seal-fragment', 'economy-broken-seal', 'economy-broken-seal']
    ui.syncWorld(archiveState, undefined, collected)
    ui.syncWorld({ ...archiveState, collected: ['record-fragment'] }, undefined, collected)
    for (const id of ['record-fragment', 'land-seal-fragment', 'economy-broken-seal']) {
      expect(root.querySelector(`[data-notebook-evidence="${id}"]`).classList.contains('is-collected')).toBe(true)
    }
    expect(root.innerHTML.match(/data-notebook-evidence="economy-broken-seal"/g)).toHaveLength(1)
  })
})
