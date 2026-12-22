import { afterEach, describe, expect, it, vi } from 'vitest'
import { Ui } from '../src/ui/ui'

afterEach(() => vi.unstubAllGlobals())
describe('menu confirmation', () => {
  it('confirms the new focus when direction and confirm arrive together', () => {
    const previous = { click: vi.fn() }
    const next = { click: vi.fn() }
    const document = { activeElement: previous }
    vi.stubGlobal('document', document)
    const ui = Object.assign(Object.create(Ui.prototype), {
      screen: 'settings', lastMethod: 'gamepad', navRepeat: 0,
      input: { method: 'gamepad', move: { x: 0, y: -1 }, consume: (action: string) => action === 'confirm' },
      moveFocus: () => { document.activeElement = next },
    }) as Ui
    ui.frame(1 / 60)
    expect(previous.click).not.toHaveBeenCalled()
    expect(next.click).toHaveBeenCalledOnce()
  })
})


describe('keyboard navigation', () => {
  it('does not steal arrow keys while a text control is focused', () => {
    const moveFocus = vi.fn()
    const back = vi.fn()
    const ui = Object.assign(Object.create(Ui.prototype), {
      screen: 'settings',
      input: { consume: vi.fn(() => false) },
      moveFocus,
      back,
    }) as Ui
    const target = {
      isContentEditable: false,
      closest: (selector: string) => selector.includes('textarea') ? {} : null,
    }
    const event = { target, code: 'ArrowDown', preventDefault: vi.fn() } as unknown as KeyboardEvent
    ;(ui as unknown as { onKey: (event: KeyboardEvent) => void }).onKey(event)
    expect(moveFocus).not.toHaveBeenCalled()
    expect(event.preventDefault).not.toHaveBeenCalled()
  })
})
  it('keeps arrow navigation working when a menu button is focused', () => {
    const moveFocus = vi.fn()
    const ui = Object.assign(Object.create(Ui.prototype), {
      screen: 'settings',
      input: { consume: vi.fn(() => false) },
      moveFocus,
      back: vi.fn(),
    }) as Ui
    const target = {
      isContentEditable: false,
      closest: (selector: string) => selector.includes('button') ? {} : null,
    }
    const event = { target, code: 'ArrowDown', preventDefault: vi.fn() } as unknown as KeyboardEvent
    ;(ui as unknown as { onKey: (event: KeyboardEvent) => void }).onKey(event)
    expect(moveFocus).toHaveBeenCalledWith(1)
    expect(event.preventDefault).toHaveBeenCalledOnce()
  })
