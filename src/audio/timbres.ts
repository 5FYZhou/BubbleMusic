/**
 * 音色合成。
 * 设计原则：音色随音高分区变化（低音厚、中音实、高音亮），
 * 这样一段旋律下来听起来像一支乐队，而不是一个人在按同一个键。
 */
export type Timbre = 'cello' | 'marimba' | 'epiano' | 'musicbox' | 'bell' | 'pizz'

interface Partial {
  wave: OscillatorType
  ratio: number
  gain: number
}

interface TimbreSpec {
  partials: Partial[]
  decay: number
  vol: number
  attack: number
  /** 有值时挂一个低通滤波器 */
  lowpass?: number
}

const SPECS: Record<Timbre, TimbreSpec> = {
  // 大提琴：锯齿波 + 低通，起音慢一点，负责低音区
  cello: {
    partials: [
      { wave: 'sawtooth', ratio: 1, gain: 1 },
      { wave: 'sawtooth', ratio: 1.004, gain: 0.6 },
      { wave: 'sine', ratio: 2, gain: 0.18 },
    ],
    decay: 1.15,
    vol: 0.16,
    attack: 0.045,
    lowpass: 1100,
  },
  // 马林巴：木头味
  marimba: {
    partials: [
      { wave: 'sine', ratio: 1, gain: 1 },
      { wave: 'sine', ratio: 2, gain: 0.3 },
      { wave: 'sine', ratio: 3.9, gain: 0.11 },
    ],
    decay: 0.78,
    vol: 0.24,
    attack: 0.006,
  },
  // 电钢琴：中频厚
  epiano: {
    partials: [
      { wave: 'sine', ratio: 1, gain: 1 },
      { wave: 'sine', ratio: 2, gain: 0.36 },
      { wave: 'sine', ratio: 3, gain: 0.13 },
    ],
    decay: 0.95,
    vol: 0.22,
    attack: 0.008,
  },
  // 八音盒：清亮
  musicbox: {
    partials: [
      { wave: 'sine', ratio: 1, gain: 1 },
      { wave: 'sine', ratio: 2, gain: 0.42 },
      { wave: 'sine', ratio: 3.02, gain: 0.2 },
      { wave: 'sine', ratio: 5.4, gain: 0.07 },
    ],
    decay: 1.25,
    vol: 0.19,
    attack: 0.005,
  },
  // 钟琴：非谐泛音，敲击感
  bell: {
    partials: [
      { wave: 'sine', ratio: 1, gain: 1 },
      { wave: 'sine', ratio: 2.76, gain: 0.34 },
      { wave: 'sine', ratio: 5.4, gain: 0.16 },
      { wave: 'sine', ratio: 8.9, gain: 0.06 },
    ],
    decay: 1.5,
    vol: 0.15,
    attack: 0.004,
  },
  // 拨弦：短促，颗粒感
  pizz: {
    partials: [
      { wave: 'sawtooth', ratio: 1, gain: 1 },
      { wave: 'sine', ratio: 2, gain: 0.25 },
    ],
    decay: 0.34,
    vol: 0.2,
    attack: 0.004,
    lowpass: 2600,
  },
}

export function playTimbre(
  ctx: AudioContext,
  out: AudioNode,
  freq: number,
  when: number,
  timbre: Timbre,
  volumeScale = 1,
  brightness = 0,
): void {  const spec = SPECS[timbre]

  // 连击越高，滤波器开得越亮（只加奖励，不扣分）
  let dest: AudioNode = out
  const filter = ctx.createBiquadFilter()
  if (spec.lowpass) {
    filter.type = 'lowpass'
    filter.frequency.value = spec.lowpass * (1 + brightness * 1.4)
    filter.Q.value = 0.7
    filter.connect(out)
    dest = filter
  }

  for (const p of spec.partials) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()

    osc.type = p.wave
    osc.frequency.value = freq * p.ratio

    const peak = Math.max(0.0002, spec.vol * p.gain * volumeScale)
    gain.gain.setValueAtTime(0.0001, when)
    gain.gain.exponentialRampToValueAtTime(peak, when + spec.attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, when + spec.decay)

    osc.connect(gain)
    gain.connect(dest)
    osc.start(when)
    osc.stop(when + spec.decay + 0.06)
  }

  // 连击奖励：叠一层高八度的轻泛音，让声音“变亮”
  if (brightness > 0.01) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq * 2
    gain.gain.setValueAtTime(0.0001, when)
    gain.gain.exponentialRampToValueAtTime(0.055 * brightness, when + spec.attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, when + spec.decay * 0.6)
    osc.connect(gain)
    gain.connect(dest)
    osc.start(when)
    osc.stop(when + spec.decay)
  }
}

export interface SustainVoice {
  /** 松手时调用，带一小段收尾，不会“咔”一下断掉 */
  stop(fadeSec?: number): void
  /** 0~1，按住越久越亮：滤波器慢慢打开，音色从闷变透 */
  setIntensity(v: number): void
}

/**
 * 持续音（长按用）。
 * 和 playTimbre 的区别是这里不衰减——振荡器一直保持，
 * 直到外部调用 stop()，所以按住多久就响多久。
 */
export function startSustain(
  ctx: AudioContext,
  out: AudioNode,
  freq: number,
  timbre: Timbre,
  volumeScale = 1,
): SustainVoice {
  const spec = SPECS[timbre]
  const t = ctx.currentTime
  const baseCut = spec.lowpass ?? 3400

  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(Math.max(400, baseCut * 0.28), t)
  filter.frequency.linearRampToValueAtTime(baseCut * 0.85, t + 0.6)
  filter.Q.value = 0.8
  filter.connect(out)

  const master = ctx.createGain()
  const peak = Math.max(0.03, spec.vol * volumeScale * 1.15)
  master.gain.setValueAtTime(0.0001, t)
  master.gain.exponentialRampToValueAtTime(peak, t + 0.06)
  master.connect(filter)

  const oscs: OscillatorNode[] = []
  for (const p of spec.partials) {
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = p.wave
    osc.frequency.value = freq * p.ratio
    // 每个泛音轻微失谐，持续音之间会缓慢干涉，听起来是“活的”而不是电子长音
    osc.detune.value = (Math.random() - 0.5) * 10
    g.gain.value = p.gain * 0.72
    osc.connect(g)
    g.connect(master)
    osc.start(t)
    oscs.push(osc)
  }

  let stopped = false
  return {
    stop(fadeSec = 0.45) {
      if (stopped) return
      stopped = true
      const now = ctx.currentTime
      master.gain.cancelScheduledValues(now)
      master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), now)
      master.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec)
      for (const o of oscs) {
        try {
          o.stop(now + fadeSec + 0.05)
        } catch {
          // 已经停过，忽略
        }
      }
    },
    setIntensity(v: number) {
      if (stopped) return
      const now = ctx.currentTime
      const target = Math.max(400, baseCut * (0.85 + Math.min(1, v) * 0.9))
      filter.frequency.cancelScheduledValues(now)
      filter.frequency.linearRampToValueAtTime(target, now + 0.2)
    },
  }
}
