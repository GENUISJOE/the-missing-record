import { afterEach, describe, expect, it, vi } from 'vitest'
import { TouchControls } from '../src/ui/touch'

type Handler = (event: any) => void

function element(dataset: Record<string, string> = {}) {
  const listeners = new Map<string, Handler[]>()
  const classes = new Set<string>()
  const node = {
    dataset,
    style: {} as Record<string, string>,
    classList: {
      add: (name: string) => classes.add(name),
      remove: (name: string) => classes.delete(name),
      contains: (name: string) => classes.has(name),
    },
    addEventListener: (type: string, handler: Handler) => {
      listeners.set(type, [...(listeners.get(type) ?? []), handler])
    },
    querySelector: (_selector: string) => null as ReturnType<typeof element> | null,
    querySelectorAll: (_selector: string) => [] as ReturnType<typeof element>[],
    setPointerCapture: vi.fn(),
    dispatch: (type: string, event: any = {}) => {
      for (const handler of listeners.get(type) ?? []) handler(event)
    },
    hasClass: (name: string) => classes.has(name),
  }
  return node
}

let windowListeners: Map<string, Handler[]>
let documentListeners: Map<string, Handler[]>
afterEach(() => vi.unstubAllGlobals())

describe('touch controls focus lifecycle', () => {
  it('releases the joystick and touch buttons on blur so a new pointer can take over', () => {
    windowListeners = new Map()
    documentListeners = new Map()
    vi.stubGlobal('window', {
      innerWidth: 400,
      addEventListener: (type: string, handler: Handler) => {
        windowListeners.set(type, [...(windowListeners.get(type) ?? []), handler])
      },
    })
    vi.stubGlobal('matchMedia', () => ({ matches: true }))

    const knob = element()
    const stick = element()
    stick.querySelector = () => knob
    const jump = element({ touch: 'jump' })
    const layer = element()
    layer.querySelector = selector => selector === '.touch-stick' ? stick : null
    layer.querySelectorAll = () => [jump]
    const root = element()
    root.querySelector = selector => selector === '.touch' ? layer : null
    const canvas = element()
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener: (type: string, handler: Handler) => {
        documentListeners.set(type, [...(documentListeners.get(type) ?? []), handler])
      },
      removeEventListener: (type: string, handler: Handler) => {
        documentListeners.set(type, (documentListeners.get(type) ?? []).filter(item => item !== handler))
      },
      body: { classList: { add: vi.fn() } },
      querySelector: () => canvas,
    })

    const input = {
      method: 'keyboard',
      setTouchMove: vi.fn(),
      setTouchButton: vi.fn(),
      addTouchLook: vi.fn(),
    }
    new TouchControls(root as unknown as HTMLElement, input as any, () => true)

    canvas.dispatch('pointerdown', { pointerType: 'touch', pointerId: 1, clientX: 80, clientY: 90 })
    windowListeners.get('pointermove')?.forEach(handler => handler({ pointerId: 1, clientX: 110, clientY: 90 }))
    jump.dispatch('pointerdown', { pointerId: 1, preventDefault: vi.fn() })
    expect(stick.hasClass('is-active')).toBe(true)
    expect(jump.hasClass('is-down')).toBe(true)
    expect(input.setTouchButton).toHaveBeenLastCalledWith('jump', true)
    expect(input.setTouchMove.mock.lastCall?.[0]).toBeGreaterThan(0)
    expect(input.setTouchMove.mock.lastCall?.[1]).toBeCloseTo(0)

    windowListeners.get('blur')?.forEach(handler => handler({}))

    expect(stick.hasClass('is-active')).toBe(false)
    expect(jump.hasClass('is-down')).toBe(false)
    expect(stick.style.left).toBe('')
    expect(knob.style.transform).toBe('')
    expect(input.setTouchMove).toHaveBeenLastCalledWith(0, 0)
    expect(input.setTouchButton).toHaveBeenLastCalledWith('jump', false)

    canvas.dispatch('pointerdown', { pointerType: 'touch', pointerId: 2, clientX: 80, clientY: 90 })
    windowListeners.get('pointermove')?.forEach(handler => handler({ pointerId: 2, clientX: 110, clientY: 90 }))
    jump.dispatch('pointerdown', { pointerId: 2, preventDefault: vi.fn() })
    expect(stick.hasClass('is-active')).toBe(true)
    expect(jump.hasClass('is-down')).toBe(true)
    expect(input.setTouchMove.mock.lastCall?.[0]).toBeGreaterThan(0)
    expect(input.setTouchMove.mock.lastCall?.[1]).toBeCloseTo(0)

    ;(document as unknown as { visibilityState: string }).visibilityState = 'hidden'
    documentListeners.get('visibilitychange')?.forEach(handler => handler({}))
    expect(stick.hasClass('is-active')).toBe(false)
    expect(jump.hasClass('is-down')).toBe(false)
    expect(input.setTouchMove).toHaveBeenLastCalledWith(0, 0)
    expect(input.setTouchButton).toHaveBeenLastCalledWith('jump', false)

    // A new pointer can reclaim the stick after the page becomes visible again.
    ;(document as unknown as { visibilityState: string }).visibilityState = 'visible'
    canvas.dispatch('pointerdown', { pointerType: 'touch', pointerId: 3, clientX: 80, clientY: 90 })
    windowListeners.get('pointermove')?.forEach(handler => handler({ pointerId: 3, clientX: 110, clientY: 90 }))
    expect(stick.hasClass('is-active')).toBe(true)
    expect(input.setTouchMove.mock.lastCall?.[0]).toBeGreaterThan(0)
  })
})
