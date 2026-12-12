import { afterEach, describe, expect, it, vi } from 'vitest'
import { EVIDENCE, type EvidenceRecord } from '../src/game/archive'
import { LAND_EVIDENCE } from '../src/game/worlds/land'
import { ECONOMY_EVIDENCE } from '../src/game/worlds/economy'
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
  it('shows save feedback for the discovery world and never adds LAND evidence to the Archive notebook', () => {
    const root = new ElementStub()
    const ui = makeUi(root)

    ui.showDiscovery(EVIDENCE[0])
    expect(root.querySelector('.inspection-modal').querySelector('.inspection-saved-pill').textContent).toBe('تم الحفظ تلقائيًا في الأرشيف')

    ui.showDiscovery(LAND_EVIDENCE as unknown as EvidenceRecord, 'land')
    expect(root.querySelector('.inspection-modal').querySelector('.inspection-saved-pill').textContent).toBe('تم الحفظ تلقائيًا في سجل الأرض')
    expect(root.innerHTML).not.toContain('data-notebook-evidence="land-seal-fragment"')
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

  it('shows ECONOMY activity prompts, gateway state, and collected evidence without disturbing LAND UI', () => {
    const root = new ElementStub()
    const ui = makeUi(root)
    const economyState: WorldHudState = {
      world: 'economy',
      identity: 'الاقتصاد / ECONOMY',
      objective: 'ابدأ بمهمة الكاتب.',
      nearbyActivity: { id: 'scribe-briefing', label: 'تحدث إلى الكاتب لقبول التحقيق', completed: false },
      progress: 0,
      total: 12,
      collected: [],
      archiveControls: false,
    }

    ui.syncWorld(economyState)
    expect(root.dataset.world).toBe('economy')
    expect(root.querySelector('.world-identity').textContent).toBe('الاقتصاد')
    expect(root.querySelector('.evidence-progress-copy').innerHTML).toContain('أنشطة الاقتصاد الموثقة')
    expect(root.querySelector('.interaction-prompt').innerHTML).toContain('تحدث إلى الكاتب لقبول التحقيق')

    ui.setCollected([ECONOMY_EVIDENCE[0].id])
    expect(root.querySelector(`[data-notebook-evidence="${ECONOMY_EVIDENCE[0].id}"]`).classList.contains('is-collected')).toBe(true)

    ui.syncWorld({ ...economyState, nearbyActivity: undefined, nearbyGateway: 'الاقتصاد', economyGatewayOpen: true })
    expect(root.querySelector('.interaction-prompt').innerHTML).toContain('بوابة الاقتصاد مفتوحة')
    expect(root.querySelector('.interaction-prompt').innerHTML).toContain('اعبر البوابة للدخول إلى الاقتصاد')

    ui.syncWorld({ ...economyState, nearbyActivity: undefined, nearbyGateway: 'العودة إلى الأرشيف' })
    expect(root.querySelector('.interaction-prompt').innerHTML).toContain('>E</span>')
    expect(root.querySelector('.interaction-prompt').innerHTML).toContain('العودة إلى الأرشيف')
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

    ui.syncWorld({ ...archiveState, progress: 3, collected: ['record-fragment', 'stone-palette-fragment', 'missing-cartouche'], nearbyGateway: 'الأرض', landPortalOpen: false })
    expect(root.querySelector('.interaction-prompt').innerHTML).toContain('تُفتح بوابة')

    ui.syncWorld({ ...archiveState, progress: 3, collected: ['record-fragment', 'stone-palette-fragment', 'missing-cartouche'], nearbyGateway: 'الأرض', landPortalOpen: true })
    expect(root.querySelector('.interaction-prompt').innerHTML).toContain('بوابة الأرض مفتوحة —')
    expect(root.querySelector('.interaction-prompt').innerHTML).toContain('اعبر البوابة للدخول إلى الأرض')
    expect(root.querySelector('.interaction-prompt').innerHTML).not.toContain('class="prompt-key"')
    expect(root.querySelector('.interaction-prompt').innerHTML).not.toContain('>E</span>')

    ui.syncWorld({ ...archiveState, progress: 3, nearbyGateway: 'الاقتصاد' })
    expect(root.querySelector('.interaction-prompt').innerHTML).toContain('بوابة <b>الاقتصاد</b> المختومة')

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
    ui.syncWorld(archiveState, statue)

    expect(ui.isBlockingInput).toBe(false)
    expect(root.dataset.world).toBe('archive')
    expect(root.querySelector('.world-identity').textContent).toBe('قاعة الأرشيف')
    expect(root.querySelector('.evidence-progress-copy').innerHTML).toContain('1 / 3')
    expect(root.querySelector('.interaction-prompt').innerHTML).toContain('تمثال سنوسرت الثالث')
    expect(root.querySelector('[data-notebook-evidence="record-fragment"]').classList.contains('is-collected')).toBe(true)
  })
})
