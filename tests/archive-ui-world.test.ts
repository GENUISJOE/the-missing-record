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
  it('binds the mobile inspect button to the interact action, not dash', () => {
    const root = new ElementStub()
    makeUi(root)
    expect(root.innerHTML).toContain('data-touch="interact">فحص</button>')
    expect(root.innerHTML).not.toContain('data-touch="dash">فحص</button>')
  })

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
      kicker: 'مقر الكاتب · القرية',
      title: 'اعتماد وتسليم سجل الزراعة المفقود',
      badge: 'تسليم الكاتب',
      pill: 'افتُتحت بوابة العودة إلى الأرشيف',
      description: 'عاين الكاتب سجل الزراعة المفقود وقارنه بأختام المخزن.',
      nextStep: 'توجه نحو بوابة العودة لإيداع سجل الزراعة في آلية الأرشيف.',
    })
    expect(ui.isBlockingInput).toBe(true)
    expect(root.querySelector('.inspection-modal').querySelector('.inspection-mode-badge').textContent).toBe('تسليم الكاتب')
    expect(root.querySelector('.inspection-modal').querySelector('.inspection-title').textContent).toBe('اعتماد وتسليم سجل الزراعة المفقود')
    expect(root.querySelector('.inspection-modal').querySelector('.inspection-body').innerHTML).toContain('توجه نحو بوابة العودة')
  })

  it('synchronizes LAND map nodes, routes, legend, and objective stages across progression states', () => {
    const root = new ElementStub()
    const ui = makeUi(root)

    // Pre-judgment: Judgment is available; clues, papyrus, and return are locked
    ui.syncWorld({
      world: 'land',
      identity: 'الأرض / THE LAND',
      objective: 'استكشف المعابد وصولًا إلى قاعة الحساب.',
      progress: 0,
      total: 1,
      collected: [],
      clues: [],
      judgmentPassed: false,
      missionActive: false,
      missionComplete: false,
      archiveControls: false,
    })

    expect(root.querySelector('.map-foot').innerHTML).toContain('مكتمل')
    expect(root.querySelector('.map-foot').innerHTML).toContain('متاح الآن')
    expect(root.querySelector('.map-foot').innerHTML).toContain('مغلق')
    expect(root.querySelector('.map-foot').innerHTML).toContain('موقعك')
    expect(root.querySelector('[data-land-node="land-scale"]').classList.contains('is-available')).toBe(true)
    expect(root.querySelector('[data-land-node="land-clue-bridge"]').classList.contains('is-locked')).toBe(true)
    expect(root.querySelector('[data-land-node="land-seal-fragment"]').classList.contains('is-locked')).toBe(true)
    expect(root.querySelector('[data-land-node="land-return"]').classList.contains('is-locked')).toBe(true)
    expect(root.querySelector('[data-land-stage="judgment"]').classList.contains('is-active')).toBe(true)
    expect(root.querySelector('[data-land-stage="clues"]').classList.contains('is-locked')).toBe(true)
    expect(root.querySelector('[data-land-clues-count]').textContent).toBe('0/3')

    // Post-judgment + 2 clues found: Scale & 2 clues done, 3rd clue available, papyrus locked
    ui.syncWorld({
      world: 'land',
      identity: 'الأرض / THE LAND',
      objective: 'تتبّع الأدلة الثلاثة.',
      progress: 0,
      total: 1,
      collected: [],
      clues: ['land-clue-bridge', 'land-clue-marsh'],
      judgmentPassed: true,
      missionActive: true,
      missionComplete: false,
      archiveControls: false,
    })

    expect(root.querySelector('[data-land-node="land-scale"]').classList.contains('is-done')).toBe(true)
    expect(root.querySelector('[data-land-node="land-clue-bridge"]').classList.contains('is-done')).toBe(true)
    expect(root.querySelector('[data-land-node="land-clue-marsh"]').classList.contains('is-done')).toBe(true)
    expect(root.querySelector('[data-land-node="land-clue-stela"]').classList.contains('is-available')).toBe(true)
    expect(root.querySelector('[data-land-node="land-seal-fragment"]').classList.contains('is-locked')).toBe(true)
    expect(root.querySelector('[data-land-stage="judgment"]').classList.contains('is-done')).toBe(true)
    expect(root.querySelector('[data-land-stage="clues"]').classList.contains('is-active')).toBe(true)
    expect(root.querySelector('[data-land-clues-count]').textContent).toBe('2/3')

    // Mission complete: Papyrus done, Return gate available
    ui.syncWorld({
      world: 'land',
      identity: 'الأرض / THE LAND',
      objective: 'عد عبر البوابة.',
      progress: 1,
      total: 1,
      collected: [LAND_EVIDENCE.id],
      clues: ['land-clue-bridge', 'land-clue-marsh', 'land-clue-stela'],
      judgmentPassed: true,
      missionActive: true,
      missionComplete: true,
      archiveControls: false,
    })

    expect(root.querySelector('[data-land-node="land-seal-fragment"]').classList.contains('is-done')).toBe(true)
    expect(root.querySelector('[data-land-node="land-return"]').classList.contains('is-available')).toBe(true)
    expect(root.querySelector('[data-land-stage="papyrus"]').classList.contains('is-done')).toBe(true)
    expect(root.querySelector('[data-land-stage="return"]').classList.contains('is-active')).toBe(true)
    expect(root.querySelector('[data-land-clues-count]').textContent).toBe('3/3')
  })

  it('displays إعادة المحاكمة only on a failed verdict, resets to meaning with unanswered indicators, and completes a passing retry', async () => {
    const { JUDGMENT_CHALLENGE } = await import('../src/game/worlds/land/types')
    const questions = JUDGMENT_CHALLENGE.stages.filter(stage => (stage.options?.length ?? 0) > 0)

    const root = new ElementStub()
    // Upgrade inspection-body stub to expose rendered option/retry/next buttons cleanly
    const inspection = root.querySelector('.inspection-modal')
    const body = inspection.querySelector('.inspection-body') as ElementStub & {
      querySelectorAll: (sel: string) => Array<ElementStub & { onclick?: (() => void) | null; disabled: boolean; click: () => void }>
    }
    const renderedButtons = new Map<string, Array<ElementStub & { onclick?: (() => void) | null; disabled: boolean; click: () => void }>>()
    const parseButtons = (html: string) => {
      renderedButtons.clear()
      const optionBtns: Array<ElementStub & { onclick?: (() => void) | null; disabled: boolean; click: () => void }> = []
      for (const match of html.matchAll(/data-judgment-option="([^"]+)"/g)) {
        const btn = new ElementStub() as ElementStub & { onclick?: (() => void) | null; disabled: boolean; click: () => void }
        let clickCb: (() => void) | undefined
        btn.disabled = false
        btn.dataset.judgmentOption = match[1]
        btn.addEventListener = ((_type: string, handler: () => void) => { clickCb = handler }) as unknown as ElementStub['addEventListener']
        btn.click = () => {
          btn.onclick?.()
          clickCb?.()
        }
        optionBtns.push(btn)
      }
      renderedButtons.set('[data-judgment-option]', optionBtns)

      const nextBtn = new ElementStub() as ElementStub & { onclick?: (() => void) | null; disabled: boolean; click: () => void }
      nextBtn.disabled = false
      nextBtn.click = () => { nextBtn.onclick?.() }
      renderedButtons.set('.judgment-next-btn', [nextBtn])

      if (html.includes('data-judgment-retry')) {
        const retryBtn = new ElementStub() as ElementStub & { onclick?: (() => void) | null; disabled: boolean; click: () => void }
        retryBtn.disabled = false
        retryBtn.click = () => { retryBtn.onclick?.() }
        renderedButtons.set('[data-judgment-retry]', [retryBtn])
      }
    }

    let currentHtml = ''
    Object.defineProperty(body, 'innerHTML', {
      get: () => currentHtml,
      set: (val: string) => {
        currentHtml = val
        parseButtons(val)
      },
    })
    const origBodyQuery = body.querySelector.bind(body)
    body.querySelector = ((sel: string) => {
      const list = renderedButtons.get(sel)
      if (list) return list[0]
      if (sel === '[data-judgment-retry]') return null as unknown as ElementStub
      return origBodyQuery(sel)
    }) as ElementStub['querySelector']
    body.querySelectorAll = (sel: string) => renderedButtons.get(sel) ?? []

    const { evaluateJudgmentVerdict } = await import('../src/game/worlds/land/judgment-verdict')
    const closeInspection = vi.fn()
    const ui = makeUi(root, { closeInspection })

    let storedAnswers: Record<string, { optionId: string; correct: boolean }> = {
      [questions[0].id]: { optionId: questions[0].options!.find(o => !o.correct)!.id, correct: false },
      [questions[1].id]: { optionId: questions[1].options!.find(o => !o.correct)!.id, correct: false },
      [questions[2].id]: { optionId: questions[2].options!.find(o => o.correct)!.id, correct: true },
      [questions[3].id]: { optionId: questions[3].options!.find(o => o.correct)!.id, correct: true },
    }
    const onAnswer = vi.fn((stageId: string, optionId: string) => {
      const stage = questions.find(q => q.id === stageId)!
      const opt = stage.options!.find(o => o.id === optionId)!
      const res = { optionId: opt.id, correct: opt.correct }
      storedAnswers = { ...storedAnswers, [stageId]: res }
      return res
    })
    const onComplete = vi.fn(() => evaluateJudgmentVerdict(storedAnswers).passed)
    const onStageVisual = vi.fn()
    const onRetry = vi.fn(() => {
      storedAnswers = {}
      return true
    })

    // 1. Failed verdict (2/4) displays consistent failure headline/message, إعادة المحاكمة, and no passing gate copy
    ui.showJudgmentModal(storedAnswers, onAnswer, onComplete, onStageVisual, onRetry)
    expect(body.innerHTML).toContain('data-judgment-retry')
    expect(body.innerHTML).toContain('إعادة المحاكمة')
    expect(body.innerHTML).toContain('لم يُقبل المتوفّى في المحاكمة. بوابة حقل القصب ما زالت مغلقة. يمكنك إعادة المحاكمة.')
    expect(body.innerHTML).not.toContain('بوابة حقل القصب تفتح الآن')
    expect(body.innerHTML).not.toContain('بوابة حقل القصب مفتوحة الآن')
    expect(body.innerHTML).toContain('is-wrong')
    expect(onStageVisual).toHaveBeenLastCalledWith('tilted', 'door')
    expect(onComplete).not.toHaveBeenCalled()

    // 2. Clicking إعادة المحاكمة invokes onRetry, closes verdict, and resets UI cleanly to stage 1 (meaning)
    const retryBtn = body.querySelector('[data-judgment-retry]') as unknown as { click: () => void }
    retryBtn.click()
    expect(onRetry).toHaveBeenCalledTimes(1)
    expect(storedAnswers).toEqual({})
    expect(onStageVisual).toHaveBeenLastCalledWith('idle', 'overview')
    expect(inspection.querySelector('.inspection-saved-pill').textContent).toBe(questions[0].stepLabel)
    expect(body.innerHTML).toContain(questions[0].prompt)
    expect(body.innerHTML).not.toContain('data-judgment-retry')
    expect(body.innerHTML).not.toContain('is-wrong')
    expect(body.innerHTML).not.toContain('is-done')
    expect(body.innerHTML).not.toContain('تمت الإجابة')
    expect(body.innerHTML).toContain('لم تتم الإجابة')

    // 3. Complete 3/4 (Q1 wrong, Q2..Q4 right) -> accepted verdict unlocks gate, displays 3/4 copy, hides retry button
    for (let i = 0; i < questions.length; i += 1) {
      const q = questions[i]
      const chosenOpt = i === 0 ? q.options!.find(o => !o.correct)! : q.options!.find(o => o.correct)!
      const btn = body.querySelectorAll('[data-judgment-option]').find(b => b.dataset.judgmentOption === chosenOpt.id)!
      btn.click()
      expect(onComplete).not.toHaveBeenCalled()
      body.querySelectorAll('.judgment-next-btn')[0].click()
    }
    expect(onStageVisual).toHaveBeenLastCalledWith('balanced', 'door')
    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(body.innerHTML).toContain('قُبِل المتوفّى في المحاكمة رغم وجود إجابة واحدة غير صحيحة. بوابة حقل القصب مفتوحة الآن.')
    expect(body.innerHTML).not.toContain('data-judgment-retry')
    expect(body.innerHTML).not.toContain('إعادة المحاكمة')

    body.querySelectorAll('.judgment-next-btn')[0].click()
    expect(closeInspection).toHaveBeenCalledTimes(1)

    // 4. 4/4 perfect verdict displays exact perfect Arabic message and no retry button
    storedAnswers = Object.fromEntries(
      questions.map(q => [q.id, { optionId: q.options!.find(o => o.correct)!.id, correct: true }]),
    )
    ui.showJudgmentModal(storedAnswers, onAnswer, onComplete, onStageVisual, onRetry)
    expect(body.innerHTML).toContain('اجتاز المتوفّى المحاكمة بنجاح كامل. بوابة حقل القصب مفتوحة الآن.')
    expect(body.innerHTML).not.toContain('data-judgment-retry')
  })

  it('shows LAND missing papyrus ownership and direct return to Archive inside the discovery panel without handover wording', () => {
    const root = new ElementStub()
    const ui = makeUi(root)

    ui.showDiscovery(LAND_EVIDENCE, 'land')
    const modal = root.querySelector('.inspection-modal')
    const panel = modal.querySelector('.inspection-panel')
    const body = modal.querySelector('.inspection-body')

    expect(panel.dataset.mode).toBe('discovery')
    expect(modal.querySelector('.inspection-mode-badge').textContent).toBe('اكتشاف جديد')
    expect(modal.querySelector('.inspection-saved-pill').textContent).toBe('تم الحفظ تلقائيًا في سجل الأرض')
    expect(body.innerHTML).toContain('البردية في حوزتك')
    expect(body.innerHTML).toContain('دون تسليمها لأي شخصية')
    expect(body.innerHTML).toContain('قاعة الأرشيف')
    expect(body.innerHTML).not.toContain('تسليم البردية المفقودة')

    ui.showDiscovery(EVIDENCE[0], 'archive')
    expect(modal.querySelector('.inspection-body').innerHTML).not.toContain('البردية في حوزتك')
  })

  it('shows Pharaoh Narmer Palette inspection dialogue clarifying player retains ownership without royal handover wording', () => {
    const root = new ElementStub()
    const ui = makeUi(root)

    ui.showKingdomDialogue('worker-textiles', 'pharaoh', 'complete', true)
    const modal = root.querySelector('.inspection-modal')
    const body = modal.querySelector('.inspection-body')

    expect(ui.isBlockingInput).toBe(true)
    expect(modal.querySelector('.inspection-mode-badge').textContent).toBe('معاينة ومناقشة تاريخية')
    expect(modal.querySelector('.inspection-saved-pill').textContent).toContain('القطعة ما تزال بحوزتك')
    expect(modal.querySelector('.inspection-title').textContent).toBe('مناقشة قطعة صلاية نعرمر مع الفرعون')
    expect(body.innerHTML).toContain('دون أن يتسلّمها أو يحتفظ بها')
    expect(body.innerHTML).toContain('ما تزال بحوزتك وحدك')
    expect(modal.querySelector('.inspection-mode-badge').textContent).not.toContain('تسليم ملكي')
    expect(body.innerHTML).not.toContain('أعادها إليك')
  })
})
