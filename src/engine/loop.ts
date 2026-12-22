/**
 * Fixed-step simulation loop with interpolated rendering.
 *
 * Gameplay and physics advance in constant `stepSeconds` increments so behaviour is identical on
 * 30 Hz phones and 144 Hz monitors. Rendering happens once per animation frame and receives the
 * interpolation factor `alpha` (0..1) between the previous and current simulation state.
 */
export type LoopCallbacks = {
  /** Sample frame input before any simulation steps, including paused/zero-step frames. */
  beforeFrame?: (frameSeconds: number) => void
  /** Advance simulation by exactly one fixed step. */
  step: (stepSeconds: number) => void
  /** Draw the current frame; `alpha` blends the last two simulation states. `frameSeconds` is wall time. */
  render: (alpha: number, frameSeconds: number) => void
  /** Cleanup that must run after every simulation step, even when the step fails. */
  afterStep?: () => void
}

export class GameLoop {
  readonly stepSeconds: number
  private accumulator = 0
  private last = 0
  private handle = 0
  private running = false
  /** Simulation is paused (menus); rendering continues so UI and backgrounds stay alive. */
  paused = false
  /** Guards against the "spiral of death" after a tab was hidden or the device stalled. */
  private readonly maxFrameSeconds = 0.25

  constructor(private readonly callbacks: LoopCallbacks, stepHz = 60) {
    this.stepSeconds = 1 / stepHz
  }

  start(): void {
    if (this.running) return
    this.running = true
    this.last = performance.now()
    const frame = (now: number) => {
      if (!this.running) return
      // Keep the loop alive if a callback throws. Scheduling first also lets a
      // callback's stop() cancel the successor without leaving a second loop.
      this.handle = requestAnimationFrame(frame)
      const frameSeconds = Math.min((now - this.last) / 1000, this.maxFrameSeconds)
      this.last = now
      let frameFailed = false
      let frameError: unknown
      try {
        this.callbacks.beforeFrame?.(frameSeconds)
        if (!this.paused) {
          this.accumulator += frameSeconds
          while (this.accumulator >= this.stepSeconds) {
            let stepFailed = false
            let stepError: unknown
            try {
              this.callbacks.step(this.stepSeconds)
            } catch (error) {
              stepFailed = true
              stepError = error
            } finally {
              try {
                this.callbacks.afterStep?.()
              } catch (error) {
                // Cleanup errors must not hide the original simulation failure.
                if (!stepFailed) {
                  stepFailed = true
                  stepError = error
                }
              }
            }
            if (stepFailed) throw stepError
            this.accumulator -= this.stepSeconds
          }
        }
        this.callbacks.render(this.paused ? 1 : this.accumulator / this.stepSeconds, frameSeconds)
      } catch (error) {
        // Failed updates may have partially advanced gameplay. Do not replay
        // their accumulated time, and keep the original error observable.
        this.resetAccumulator()
        frameFailed = true
        frameError = error
      } finally {
        try {
          this.callbacks.afterFrame?.(frameSeconds)
        } catch (error) {
          // Cleanup errors must not hide the original frame failure.
          if (!frameFailed) {
            this.resetAccumulator()
            frameFailed = true
            frameError = error
          }
        }
      }
      if (frameFailed) throw frameError
    }
    this.handle = requestAnimationFrame(frame)
  }

  stop(): void {
    this.running = false
    cancelAnimationFrame(this.handle)
  }

  /** Drop pending simulation time, e.g. when resuming from pause so the world does not jump. */
  resetAccumulator(): void {
    this.accumulator = 0
    this.last = performance.now()
  }
}
