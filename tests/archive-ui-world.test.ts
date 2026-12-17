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
  private clickHandler?: (event: { target: unknown }) => void

  querySelector<T extends ElementStub = ElementStub>(selector: string): T {
    let child = this.children.get(selector)
    if (!child) {
      child = new ElementStub()
      this.children.set(selector, child)
    }
    return child as T
  }

  addEventListener(type: string, handler: (event: { target: unknown }) => void): void {
    if (type === 'click') this.clickHandler = handler
  }
  dispatchClick(action: string, dataset: Record<string, string> = {}): void {
    const target = {
      dataset: { action, ...dataset },
      classList: new ClassListStub(),
      closest: () => ({ dataset: { action, ...dataset }, classList: new ClassListStub() }),
    }
    this.clickHandler?.({ target })
  }
  contains(): boolean { return false }
  setAttribute(name: string, value: string): void { this.attributes.set(name, value) }
}

function makeUi(
  root: ElementStub,
  extraActions: Partial<ConstructorParameters<typeof ArchiveUi>[0]> = {},
): ArchiveUi {
  vi.stubGlobal('document', {
    getElementById: () => root,
    addEventListener: () => {},
  })
  return new ArchiveUi({
    enter: () => {},
    toggleCamera: () => {},
    toggleNotebook: () => {},
    closeInspection: () => {},
    ...extraActions,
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

  it('renders LAND and ECONOMY map layers, pins, dynamic markers, and early return button', () => {
    const root = new ElementStub()
    const returnToArchive = vi.fn()
    const ui = makeUi(root, { returnToArchive })

    expect(root.innerHTML).toContain('data-action="return-archive"')
    expect(root.innerHTML).toContain('map-layer-land')
    expect(root.innerHTML).toContain('map-layer-economy')

    ui.syncWorld({
      world: 'land',
      identity: 'الأرض / THE LAND',
      objective: 'استكشف الأرض.',
      progress: 0,
      total: 1,
      collected: [],
      map: {
        x: 0.442,
        z: 0.85,
        yaw: Math.PI,
        cameraMode: 'third',
        progress: 0,
        total: 1,
        evidencePins: [{ id: LAND_EVIDENCE.id, x: 0.537, z: 0.04, collected: false }],
      },
      archiveControls: false,
    })

    expect(root.querySelector('.map-label').innerHTML).toContain('خريطة الأرض')
    expect(root.querySelector('.map-player').style.left).toBe('44.2%')
    expect(root.querySelector(`[data-map-pin="${LAND_EVIDENCE.id}"]`).style.left).toBe('53.7%')

    ui.syncWorld({
      world: 'economy',
      identity: 'الاقتصاد / ECONOMY',
      objective: 'تابع الزراعة.',
      progress: 2,
      total: 5,
      collected: ['economy-broken-seal'],
      map: {
        x: 0.5,
        z: 0.72,
        yaw: 0,
        cameraMode: 'first',
        progress: 2,
        total: 5,
        evidencePins: [{ id: 'economy-broken-seal', x: 0.64, z: 0.46, collected: true }],
        dynamicMarkers: [
          { id: 'economy-boat', x: 0.75, z: 0.75, active: true },
          { id: 'economy-donkeys', x: 0.55, z: 0.58, active: false },
        ],
      },
      archiveControls: false,
    })

    expect(root.querySelector('.map-label').innerHTML).toContain('خريطة الاقتصاد')
    expect(root.querySelector('[data-map-pin="economy-broken-seal"]').classList.contains('is-collected')).toBe(true)
    expect(root.querySelector('[data-map-dynamic="economy-boat"]').classList.contains('is-active')).toBe(true)
    expect(parseFloat(root.querySelector('[data-map-dynamic="economy-donkeys"]').style.left)).toBeCloseTo(55, 2)

    root.dispatchClick('return-archive')
    expect(returnToArchive).toHaveBeenCalledTimes(1)
  })

  it('renders 4 notebook categories in narrative progression order without duplicates and clears a category only after confirmation', () => {
    const root = new ElementStub()
    const clearCategoryDiscoveries = vi.fn()
    const ui = makeUi(root, { clearCategoryDiscoveries })

    const catOrder = ['archive', 'economy', 'kingdom', 'land'].map(cat => root.innerHTML.indexOf(`data-category="${cat}"`))
    expect(catOrder.every(idx => idx > -1)).toBe(true)
    expect(catOrder).toEqual([...catOrder].sort((a, b) => a - b))

    const economyOrder = [
      'economy-canal-symbol',
      'economy-broken-seal',
      'economy-market-discrepancy',
      'economy-clay-tablet',
      'economy-missing-register',
    ].map(id => root.innerHTML.indexOf(`data-notebook-evidence="${id}"`))
    expect(economyOrder.every(idx => idx > -1)).toBe(true)
    expect(economyOrder).toEqual([...economyOrder].sort((a, b) => a - b))

    const landOrder = [
      'land-clue-bridge',
      'land-clue-marsh',
      'land-clue-stela',
      'land-seal-fragment',
    ].map(id => root.innerHTML.indexOf(`data-notebook-evidence="${id}"`))
    expect(landOrder.every(idx => idx > -1)).toBe(true)
    expect(landOrder).toEqual([...landOrder].sort((a, b) => a - b))

    const allRowMatches = [...root.innerHTML.matchAll(/data-notebook-evidence="([^"]+)"/g)].map(m => m[1])
    expect(new Set(allRowMatches).size).toBe(allRowMatches.length)
    expect(root.innerHTML).toContain('إعادة تعيين اللعبة بالكامل')

    ui.setCollected(['record-fragment', 'land-seal-fragment', 'economy-broken-seal'])
    expect(root.querySelector('[data-category-count="archive"]').textContent).toBe('1 / 3')
    expect(root.querySelector('[data-category-count="land"]').textContent).toBe('1 / 4')
    expect(root.querySelector('[data-category-count="economy"]').textContent).toBe('1 / 5')
    expect(root.querySelector('[data-category-count="kingdom"]').textContent).toBe('0 / 1')

    root.dispatchClick('clear-category', { category: 'land' })
    expect(ui.isConfirmOpen).toBe(true)
    expect(clearCategoryDiscoveries).not.toHaveBeenCalled()

    root.dispatchClick('cancel-clear-category')
    expect(ui.isConfirmOpen).toBe(false)
    expect(clearCategoryDiscoveries).not.toHaveBeenCalled()

    root.dispatchClick('clear-category', { category: 'economy' })
    expect(ui.isConfirmOpen).toBe(true)
    root.dispatchClick('confirm-clear-category')
    expect(ui.isConfirmOpen).toBe(false)
    expect(clearCategoryDiscoveries).toHaveBeenCalledTimes(1)
    expect(clearCategoryDiscoveries).toHaveBeenCalledWith('economy')

    ui.syncWorld({
      world: 'economy',
      identity: 'الاقتصاد / ECONOMY',
      objective: 'عد إلى الأرشيف.',
      progress: 12,
      total: 12,
      collected: ['economy-missing-register'],
      nearbyGateway: 'بوابة العودة مغلقة حتى اكتمال المهام والقرائن',
      archiveControls: false,
    })
    expect(root.querySelector('.interaction-prompt').innerHTML).toContain('prompt-muted')
    expect(root.querySelector('.interaction-prompt').innerHTML).not.toContain('الفصول القادمة')

    ui.syncWorld({
      world: 'kingdom',
      identity: 'المملكة / KINGDOM',
      objective: 'عد إلى الأرشيف.',
      progress: 4,
      total: 4,
      collected: ['kingdom-unfinished-record'],
      nearbyGateway: 'العودة إلى الأرشيف',
      archiveControls: false,
    })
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

    const economyIdx = root.innerHTML.indexOf('map-gateway-economy')
    const kingdomIdx = root.innerHTML.indexOf('map-gateway-kingdom')
    const landIdx = root.innerHTML.indexOf('map-gateway-land')
    expect(economyIdx).toBeGreaterThan(-1)
    expect(economyIdx).toBeLessThan(kingdomIdx)
    expect(kingdomIdx).toBeLessThan(landIdx)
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

  it('renders KINGDOM map layer, updates player pose & mission bar, and supports expandable map toggle', () => {
    const root = new ElementStub()
    const onToggleMap = vi.fn()
    const ui = makeUi(root, { onToggleMap })

    expect(root.innerHTML).toContain('map-layer-kingdom')
    expect(root.innerHTML).toContain('data-action="toggle-map"')
    expect(root.innerHTML).toContain('kingdom-missions-bar')

    ui.syncWorld({
      world: 'kingdom',
      identity: 'المملكة / KINGDOM',
      objective: 'تحدّث إلى الوزير',
      zone: 'ساحة الوزير والإدارة',
      progress: 1,
      total: 4,
      collected: ['kingdom-unfinished-record'],
      kingdomMissions: ['pharaoh-governor'],
      map: {
        x: 0.566,
        z: 0.47,
        yaw: Math.PI * 0.5,
        cameraMode: 'third',
        progress: 1,
        total: 4,
        evidencePins: [{ id: 'kingdom-unfinished-record', x: 0.263, z: 0.333, collected: true }],
        dynamicMarkers: [
          { id: 'kingdom-pharaoh', x: 0.737, z: 0.712, active: false },
          { id: 'kingdom-vizier', x: 0.566, z: 0.47, active: true },
        ],
      },
      archiveControls: false,
    })

    expect(root.dataset.world).toBe('kingdom')
    expect(root.querySelector('.map-label').innerHTML).toContain('خريطة المملكة')
    expect(parseFloat(root.querySelector('.map-player').style.left)).toBeCloseTo(56.6, 2)
    expect(root.querySelector('.map-player').style.top).toBe('47%')
    expect(root.querySelector('.map-player').style.transform).toContain('rotate(90deg)')
    expect(root.querySelector('[data-map-pin="kingdom-unfinished-record"]').classList.contains('is-collected')).toBe(true)
    expect(root.querySelector('[data-map-dynamic="kingdom-vizier"]').classList.contains('is-active')).toBe(true)
    expect(root.querySelector('[data-kingdom-mission="pharaoh-governor"]').classList.contains('is-done')).toBe(true)
    expect(root.querySelector('[data-kingdom-mission="vizier-grain"]').classList.contains('is-active')).toBe(true)

    root.dispatchClick('toggle-map')
    expect(ui.isMapExpanded).toBe(true)
    expect(ui.isBlockingInput).toBe(true)
    expect(root.querySelector('.archive-map').classList.contains('is-expanded')).toBe(true)
    expect(onToggleMap).toHaveBeenCalledWith(true)

    ui.closeExpandedMap()
    expect(ui.isMapExpanded).toBe(false)
    expect(ui.isBlockingInput).toBe(false)
  })

  it('shows Arabic Game Over screen with Replay and Main Menu buttons and routes both actions cleanly', () => {
    const root = new ElementStub() as ElementStub & { appended?: ElementStub[]; append?: (...els: ElementStub[]) => void }
    const replayGame = vi.fn()
    const returnToMainMenu = vi.fn()
    const created: ElementStub[] = []

    const originalQuery = root.querySelector.bind(root)
    ;(root as unknown as { append: (...els: ElementStub[]) => void }).append = (...els: ElementStub[]) => {
      created.push(...els)
    }
    ;(root as unknown as { querySelector: <T extends ElementStub>(sel: string) => T | null }).querySelector = <T extends ElementStub>(sel: string): T | null => {
      if (sel === '.game-over-screen') {
        const found = created.find(el => el.classList.contains('game-over-screen'))
        return (found as T | undefined) ?? null
      }
      return originalQuery(sel) as unknown as T
    }

    vi.stubGlobal('document', {
      getElementById: () => root,
      addEventListener: () => {},
      createElement: () => {
        const el = new ElementStub() as ElementStub & { remove?: () => void; className?: string }
        Object.defineProperty(el, 'className', {
          set(val: string) {
            for (const cls of val.split(/\s+/).filter(Boolean)) el.classList.add(cls)
          },
          get() { return '' },
        })
        el.remove = () => {
          const idx = created.indexOf(el)
          if (idx >= 0) created.splice(idx, 1)
        }
        return el
      },
    })

    const ui = new ArchiveUi({
      enter: () => {},
      toggleCamera: () => {},
      toggleNotebook: () => {},
      closeInspection: () => {},
      replayGame,
      returnToMainMenu,
    })

    ui.setFinaleMode(true)
    expect(root.classList.contains('is-finale')).toBe(true)
    ui.setFinaleSubtitle('«ما كان ينبغي لك أن تكون هنا.»')
    expect(root.querySelector('.finale-subtitle')!.textContent).toBe('«ما كان ينبغي لك أن تكون هنا.»')
    expect(root.querySelector('.finale-subtitle')!.classList.contains('is-visible')).toBe(true)
    ui.setFinaleFade(1)
    expect(root.querySelector('.finale-curtain')!.style.opacity).toBe('1.000')

    ui.showGameOver()
    expect(ui.isGameOverOpen).toBe(true)
    const screen = created.find(el => el.classList.contains('game-over-screen'))!
    expect(screen.innerHTML).toContain('GAME OVER')
    expect(screen.innerHTML).toContain('تهانينا أيها المستكشف. لقد أكملت THE MISSING RECORD.')
    expect(screen.innerHTML).toContain('data-action="replay-game"')
    expect(screen.innerHTML).toContain('إعادة اللعب')
    expect(screen.innerHTML).toContain('data-action="main-menu"')
    expect(screen.innerHTML).toContain('العودة إلى القائمة الرئيسية')

    root.dispatchClick('replay-game')
    expect(replayGame).toHaveBeenCalledTimes(1)

    root.dispatchClick('main-menu')
    expect(returnToMainMenu).toHaveBeenCalledTimes(1)

    ui.returnToMainMenuView()
    expect(ui.isGameOverOpen).toBe(false)
    expect(root.classList.contains('is-finale')).toBe(false)
    expect(root.querySelector('.archive-shell')!.classList.contains('is-live')).toBe(false)
    expect(root.querySelector('.archive-intro')!.classList.contains('is-active')).toBe(true)
  })

  it('renders the pulsing nextTarget map beacon with edge classes and opens the handover confirmation modal', () => {
    const root = new ElementStub()
    const ui = makeUi(root)

    ui.syncWorld({
      world: 'economy',
      identity: 'الاقتصاد / ECONOMY',
      objective: 'سلّم السجل للكاتب.',
      progress: 11,
      total: 12,
      collected: ['economy-missing-register'],
      map: {
        x: 0.5,
        z: 0.5,
        yaw: 0,
        cameraMode: 'first',
        progress: 11,
        total: 12,
        nextTarget: { x: 0.18, z: 0.14, label: 'بوابة العودة للأرشيف', kind: 'gate' },
      },
      archiveControls: false,
    })

    const nextEl = root.querySelector('.map-next-target')
    const nextLabel = nextEl.querySelector('.map-next-label')
    expect(nextEl.hidden).toBe(false)
    expect(nextEl.style.left).toBe('18.00%')
    expect(nextEl.style.top).toBe('14.00%')
    expect(nextEl.dataset.kind).toBe('gate')
    expect(nextEl.classList.contains('is-edge-left')).toBe(true)
    expect(nextEl.classList.contains('is-edge-top')).toBe(true)
    expect(nextEl.classList.contains('is-edge-right')).toBe(false)
    expect(nextLabel.textContent).toBe('بوابة العودة للأرشيف')

    ui.syncWorld({
      world: 'archive',
      identity: 'قاعة الأرشيف / ARCHIVE HALL',
      objective: 'اقترب من البوابة.',
      progress: 3,
      total: 3,
      collected: ['record-fragment', 'stone-palette-fragment', 'missing-cartouche'],
      map: {
        x: 0.5,
        z: 0.5,
        yaw: 0,
        cameraMode: 'first',
        progress: 3,
        total: 3,
      },
      archiveControls: true,
    })
    expect(nextEl.hidden).toBe(true)

    ui.showHandoverModal({
      kicker: 'المملكة — التسليم الملكي',
      title: 'تسليم قطعة صلاية نعرمر',
      badge: 'تسليم رسمي',
      pill: 'مكتمل · بوابة الأرشيف مفتوحة',
      description: 'تسلّم الفرعون القطعة بنجاح.',
      nextStep: 'توجه شمالًا عبر بوابة العودة لإيداعها في آلية الأرشيف.',
    })
    expect(ui.isBlockingInput).toBe(true)
    expect(root.querySelector('.inspection-modal').querySelector('.inspection-mode-badge').textContent).toBe('تسليم رسمي')
    expect(root.querySelector('.inspection-modal').querySelector('.inspection-title').textContent).toBe('تسليم قطعة صلاية نعرمر')
    expect(root.querySelector('.inspection-modal').querySelector('.inspection-body').innerHTML).toContain('توجه شمالًا عبر بوابة العودة')
  })
})



