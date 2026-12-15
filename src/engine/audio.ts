/**
 * Web Audio mixer with music and SFX buses. Browsers only allow audio after a user gesture, so
 * call `unlock()` from the first click/key press (the title screen does this).
 *
 * The starter ships no audio files: SFX are synthesized and the music is a generative ambient
 * pad. To use recorded assets, `load(url)` an AudioBuffer and `playBuffer()` it on either bus.
 */
export type Sfx = 'pickup' | 'jump' | 'land' | 'hurt' | 'ui' | 'win' | 'lose' | 'dash' | 'snap'

export type AmbienceMode = 'archive' | 'temple' | 'desert' | 'interior' | 'reeds'

export function computeAudioEnvelope(buffer: AudioBuffer, fps = 30): number[] {
  const data = buffer.getChannelData(0)
  const step = Math.max(1, Math.floor(buffer.sampleRate / fps))
  const out: number[] = []
  let peak = 0.0001
  for (let start = 0; start < data.length; start += step) {
    const end = Math.min(data.length, start + step)
    let sum = 0
    for (let i = start; i < end; i += 1) sum += data[i] * data[i]
    const rms = Math.sqrt(sum / Math.max(1, end - start))
    if (rms > peak) peak = rms
    out.push(rms)
  }
  return out.map(v => Math.min(1, v / peak))
}

export class Audio {
  readonly ctx: AudioContext
  private master: GainNode
  private music: GainNode
  private sfx: GainNode
  private ambienceGain: GainNode
  private ambienceFilter?: BiquadFilterNode
  private ambienceSource?: AudioBufferSourceNode
  private ambienceLfo?: OscillatorNode
  private ambienceLfoGain?: GainNode
  private ambienceMode: AmbienceMode = 'archive'
  private musicTimer = 0
  private musicOn = false
  private buffers = new Map<string, AudioBuffer>()

  constructor() {
    this.ctx = new AudioContext()
    this.master = this.ctx.createGain()
    this.music = this.ctx.createGain()
    this.sfx = this.ctx.createGain()
    this.ambienceGain = this.ctx.createGain()
    this.ambienceGain.gain.value = 0.0
    this.music.connect(this.master)
    this.sfx.connect(this.master)
    this.ambienceGain.connect(this.music)
    this.master.connect(this.ctx.destination)
  }

  unlock(): void {
    if (this.ctx.state === 'suspended') void this.ctx.resume()
    this.ensureAmbienceBed()
  }

  /** Volumes in 0..1. */
  setVolumes(music: number, sfx: number, muted = false): void {
    const t = this.ctx.currentTime
    this.music.gain.setTargetAtTime(muted ? 0 : music * 0.55, t, 0.05)
    this.sfx.gain.setTargetAtTime(muted ? 0 : sfx * 0.8, t, 0.05)
  }

  private ensureAmbienceBed(): void {
    if (this.ambienceSource) return
    try {
      const length = this.ctx.sampleRate * 2
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate)
      const data = buffer.getChannelData(0)
      let last = 0
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1
        last = (last + 0.03 * white) / 1.03
        data[i] = last * 1.4
      }
      const src = this.ctx.createBufferSource()
      src.buffer = buffer
      src.loop = true
      const filter = this.ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.value = 260
      filter.Q.value = 0.7

      const lfo = this.ctx.createOscillator()
      const lfoGain = this.ctx.createGain()
      lfo.type = 'sine'
      lfo.frequency.value = 0.14
      lfoGain.gain.value = 50
      lfo.connect(lfoGain).connect(filter.frequency)
      lfo.start()

      src.connect(filter).connect(this.ambienceGain)
      src.start()
      this.ambienceSource = src
      this.ambienceFilter = filter
      this.ambienceLfo = lfo
      this.ambienceLfoGain = lfoGain
      this.applyAmbienceParams(this.ambienceMode)
    } catch {
      // Blocked or headless AudioContext implementations may omit noise buffer nodes.
    }
  }

  private applyAmbienceParams(mode: AmbienceMode): void {
    if (!this.ambienceFilter) return
    const t = this.ctx.currentTime
    switch (mode) {
      case 'archive':
        this.ambienceFilter.type = 'lowpass'
        this.ambienceFilter.frequency.setTargetAtTime(190, t, 0.4)
        this.ambienceGain.gain.setTargetAtTime(0.05, t, 0.4)
        this.ambienceLfo?.frequency.setTargetAtTime(0.08, t, 0.5)
        this.ambienceLfoGain?.gain.setTargetAtTime(18, t, 0.5)
        break
      case 'temple':
        this.ambienceFilter.type = 'bandpass'
        this.ambienceFilter.frequency.setTargetAtTime(240, t, 0.5)
        this.ambienceFilter.Q.setTargetAtTime(1.1, t, 0.5)
        this.ambienceGain.gain.setTargetAtTime(0.08, t, 0.5)
        this.ambienceLfo?.frequency.setTargetAtTime(0.11, t, 0.5)
        this.ambienceLfoGain?.gain.setTargetAtTime(35, t, 0.5)
        break
      case 'desert':
        this.ambienceFilter.type = 'bandpass'
        this.ambienceFilter.frequency.setTargetAtTime(420, t, 0.6)
        this.ambienceFilter.Q.setTargetAtTime(0.7, t, 0.6)
        this.ambienceGain.gain.setTargetAtTime(0.11, t, 0.6)
        this.ambienceLfo?.frequency.setTargetAtTime(0.18, t, 0.6)
        this.ambienceLfoGain?.gain.setTargetAtTime(125, t, 0.6)
        break
      case 'interior':
        this.ambienceFilter.type = 'lowpass'
        this.ambienceFilter.frequency.setTargetAtTime(140, t, 0.4)
        this.ambienceGain.gain.setTargetAtTime(0.07, t, 0.4)
        this.ambienceLfo?.frequency.setTargetAtTime(0.07, t, 0.5)
        this.ambienceLfoGain?.gain.setTargetAtTime(12, t, 0.5)
        break
      case 'reeds':
        this.ambienceFilter.type = 'bandpass'
        this.ambienceFilter.frequency.setTargetAtTime(640, t, 0.6)
        this.ambienceFilter.Q.setTargetAtTime(0.8, t, 0.6)
        this.ambienceGain.gain.setTargetAtTime(0.12, t, 0.6)
        this.ambienceLfo?.frequency.setTargetAtTime(0.28, t, 0.6)
        this.ambienceLfoGain?.gain.setTargetAtTime(160, t, 0.6)
        break
    }
  }

  setAmbience(mode: AmbienceMode): void {
    if (this.ambienceMode === mode) return
    this.ambienceMode = mode
    this.applyAmbienceParams(mode)
  }

  async load(url: string): Promise<AudioBuffer> {
    const cached = this.buffers.get(url)
    if (cached) return cached
    const data = await (await fetch(url)).arrayBuffer()
    const buffer = await this.ctx.decodeAudioData(data)
    this.buffers.set(url, buffer)
    return buffer
  }

  playBuffer(buffer: AudioBuffer, bus: 'music' | 'sfx' = 'sfx', loop = false): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource()
    src.buffer = buffer
    src.loop = loop
    src.connect(bus === 'music' ? this.music : this.sfx)
    src.start()
    return src
  }

  play(name: Sfx): void {
    if (this.ctx.state !== 'running') return
    const t = this.ctx.currentTime
    const tone = (freq: number, end: number, dur: number, type: OscillatorType, vol: number, delay = 0) => {
      const o = this.ctx.createOscillator()
      const g = this.ctx.createGain()
      o.type = type
      o.frequency.setValueAtTime(freq, t + delay)
      o.frequency.exponentialRampToValueAtTime(Math.max(end, 20), t + delay + dur)
      g.gain.setValueAtTime(0.0001, t + delay)
      g.gain.exponentialRampToValueAtTime(vol, t + delay + 0.012)
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur)
      o.connect(g).connect(this.sfx)
      o.start(t + delay)
      o.stop(t + delay + dur + 0.05)
    }
    switch (name) {
      case 'pickup': tone(880, 1320, 0.12, 'triangle', 0.35); tone(1320, 1760, 0.16, 'sine', 0.25, 0.06); break
      case 'jump': tone(300, 620, 0.14, 'square', 0.12); break
      case 'land': tone(160, 70, 0.1, 'sine', 0.25); break
      case 'hurt': tone(220, 90, 0.28, 'sawtooth', 0.22); break
      case 'ui': tone(660, 700, 0.06, 'triangle', 0.18); break
      case 'dash': tone(500, 180, 0.18, 'sawtooth', 0.1); break
      case 'win': [523, 659, 784, 1047].forEach((f, i) => tone(f, f * 1.01, 0.3, 'triangle', 0.25, i * 0.11)); break
      case 'lose': [392, 330, 262].forEach((f, i) => tone(f, f * 0.98, 0.38, 'sine', 0.25, i * 0.16)); break
      case 'snap': {
        tone(2200, 720, 0.055, 'triangle', 0.5)
        tone(1450, 480, 0.045, 'square', 0.22, 0.004)
        tone(128, 36, 0.58, 'sine', 0.44, 0.01)
        try {
          const snapLen = Math.max(1, Math.floor(this.ctx.sampleRate * 0.08))
          const noiseBuf = this.ctx.createBuffer(1, snapLen, this.ctx.sampleRate)
          const ch = noiseBuf.getChannelData(0)
          for (let i = 0; i < snapLen; i += 1) {
            const env = Math.exp((-i / snapLen) * 8)
            ch[i] = (Math.random() * 2 - 1) * env
          }
          const src = this.ctx.createBufferSource()
          src.buffer = noiseBuf
          const bp = this.ctx.createBiquadFilter()
          bp.type = 'bandpass'
          bp.frequency.value = 2400
          bp.Q.value = 1.9
          const g = this.ctx.createGain()
          g.gain.setValueAtTime(0.65, t)
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.075)
          src.connect(bp).connect(g).connect(this.sfx)
          src.start(t)
        } catch {
          // Noise fallback already covered by dual oscillators above.
        }
        break
      }
    }
  }

  /** Generative ambient pad: slow chord changes on a pentatonic set, scheduled ahead of time. */
  startMusic(): void {
    if (this.musicOn) return
    this.musicOn = true
    const baseChords: Record<AmbienceMode, number[][]> = {
      archive: [[220, 277.2, 329.6], [196, 246.9, 293.7], [174.6, 220, 261.6], [196, 261.6, 329.6]],
      temple: [[220, 261.6, 329.6], [196, 246.9, 329.6], [174.6, 220, 293.7], [196, 261.6, 329.6]],
      desert: [[196, 246.9, 293.7], [220, 277.2, 329.6], [164.8, 220, 293.7], [196, 246.9, 329.6]],
      interior: [[164.8, 196, 246.9], [146.8, 196, 220], [164.8, 220, 261.6], [146.8, 196, 246.9]],
      reeds: [[261.6, 329.6, 392], [246.9, 293.7, 392], [220, 293.7, 349.2], [261.6, 329.6, 440]],
    }
    let bar = 0
    const schedule = () => {
      if (!this.musicOn) return
      const t = this.ctx.currentTime + 0.05
      const chords = baseChords[this.ambienceMode] ?? baseChords.archive
      const chord = chords[bar % chords.length]
      for (const f of chord) {
        for (const detune of [-6, 6]) {
          const o = this.ctx.createOscillator()
          const g = this.ctx.createGain()
          o.type = 'sine'
          o.frequency.value = f / 2
          o.detune.value = detune
          g.gain.setValueAtTime(0.0001, t)
          g.gain.linearRampToValueAtTime(0.045, t + 1.2)
          g.gain.linearRampToValueAtTime(0.0001, t + 4.2)
          o.connect(g).connect(this.music)
          o.start(t)
          o.stop(t + 4.4)
        }
      }
      bar += 1
      this.musicTimer = window.setTimeout(schedule, 3600)
    }
    schedule()
  }

  stopMusic(): void {
    this.musicOn = false
    clearTimeout(this.musicTimer)
  }
}
