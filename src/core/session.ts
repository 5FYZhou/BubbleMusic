/**
 * 一轮节奏练习的播放、输入、计时。和界面无关，只认「拍」。
 *
 * 这一层是成员一交付之后要给后面的人复用的东西：
 *   - 播放：节拍器 + 示范的音，全部按 AudioContext 时钟排程，不用 setTimeout
 *   - 输入：按下 / 松开，一次按下记一条，不受双击干扰（没有双击判定）
 *   - 计时：所有时间都换算成「相对本轮第 0 拍的毫秒」，交给判分和后端都用这个
 *
 * 只要拿到一份 Lesson，任何页面（跟练、音游、鼓垫）都能用同一套逻辑跑。
 */
import { engine } from '../audio/instance'
import { frequency, pitchAt, type Tune } from '../audio/practiceTunes'
import type { Timbre } from '../audio/timbres'
import { LEAD_BEATS, type Lesson, type RawEvent } from './rhythm'

export type RunMode = 'demo' | 'guided' | 'solo'
export type SessionState = 'idle' | 'playing' | 'done'

/** 按住超过这个时长才起持续音，短于它算一次轻点 */
export const HOLD_DELAY_MS = 170

export interface SessionHooks {
  /** 每帧回调，参数是当前第几拍（从 0 开始，含开场数拍） */
  onBeat?(beat: number): void
  onPress?(): void
  onHoldStart?(): void
  onRelease?(durMs: number): void
  /** 一轮跑完（不含示范） */
  onEnd?(mode: RunMode): void
}

export interface SessionOptions {
  /** Only practice beats below this index are audible; count-in remains audible. */
  audibleBeats?: number
  freq: number
  timbre: Timbre
  /** 起跑前留多少秒给人准备 */
  leadSec?: number
}

export class RhythmSession {
  lesson: Lesson
  freq: number
  timbre: Timbre
  leadSec: number
  audibleBeats: number
  pitches: number[] = []
  private get sustained(){return this.pitches.length>0 || ['L2','Q2','QT2'].includes(this.lesson.id)}
  tune: Tune | null = null
  startBeat = 0

  private toneAt(beat:number) {
    if (this.pitches.length) {
      const i=this.lesson.notes.findIndex(n=>n.b===beat)
      return frequency(this.pitches[i])
    }
    return this.tune ? pitchAt(this.tune,this.startBeat+beat) : this.freq
  }

  state: SessionState = 'idle'
  mode: RunMode | null = null
  beat = 0
  pressing = false
  holding = false
  hooks: SessionHooks = {}

  /**
   * 听音复现专用：不从预备拍起算，第一下按下才是音乐第 0 拍。
   * 默认关闭，其他课仍沿用「预备拍结束 = 第 0 拍」的口径。
   */
  private startOnFirstPress = false

  private generation = 0
  private t0 = 0
  private raf = 0
  private holdTimer = 0
  private voice: { stop(fade?: number): void } | null = null
  private events: RawEvent[] = []

  constructor(lesson: Lesson, opts: SessionOptions) {
    this.lesson = lesson
    this.freq = opts.freq
    this.timbre = opts.timbre
    this.leadSec = opts.leadSec ?? 0.5
    this.audibleBeats = opts.audibleBeats ?? Infinity
  }

  get totalBeats(): number {
    return LEAD_BEATS + this.lesson.beats
  }

  /** 每拍多少秒 */
  get spb(): number {
    return 60 / this.lesson.bpm
  }

  /** 相对本轮第 0 拍的毫秒数——判分、上传、复算都用它，不要用服务器时间 */
  get elapsedMs(): number {
    return (engine.currentTime - this.t0) * 1000
  }

  /**
   * 相对「音乐第 0 拍」的毫秒数。
   * 开场的 4 拍数拍不算在里面：targets 里第 1 个音就是 0，
   * 这两个基准必须一致，否则前几个音永远判不到。
   */
  get musicMs(): number {
    return this.elapsedMs - LEAD_BEATS * this.spb * 1000
  }

  /**
   * 事件发生在什么时候，而不是处理函数被调用的时候。
   *
   * 借鉴 a-rhythm-trainer 的做法：用事件自带的 timeStamp 把"事件派发到主线程"
   * 的那几毫秒扣掉，否则网络/主线程忙的时候，用户明明踩准了也会被判成拖拍。
   * 只做事件延迟修正，不是硬件与声卡输出延迟校准；拿不到 timestamp 就退回当前时刻。
   */
  private lagMs(stamp?: number): number {
    if (stamp === undefined || !Number.isFinite(stamp)) return 0
    const nowMs = performance.now()
    const eventMs = stamp > 1e12 ? stamp - performance.timeOrigin : stamp
    const lag = nowMs - eventMs
    // 未来的时间戳、或者跨了几百毫秒才送到的事件，都不当证据
    return lag >= 0 && lag <= 400 ? lag : 0
  }

  setLesson(lesson: Lesson): void {
    this.stop()
    this.lesson = lesson
  }

  /**
   * 听音课的慢速跟练保留轻声示范，独立复现默认只给预备拍。
   *
   * startOnFirstPress 只给听音复现用：不排预备拍、不跑循环，等第一下按下
   * 时再把第 0 拍锚到那一次事件。其余页面不传这个参数，行为完全不变。
   */
  async play(mode: RunMode, opts: { startOnFirstPress?: boolean } = {}): Promise<void> {
    const generation = ++this.generation
    await engine.init()
    if (generation !== this.generation) return
    this.stop()
    engine.beginPractice()
    this.mode = mode
    this.state = 'playing'
    this.events = []
    this.beat = 0
    this.t0 = engine.currentTime + this.leadSec
    this.startOnFirstPress = !!opts.startOnFirstPress && mode === 'solo'

    if (this.startOnFirstPress) return

    const spb = this.spb
    if(this.lesson.id==='L2' && this.tune){
      engine.playBacking(this.tune,this.t0+LEAD_BEATS*spb,spb,this.startBeat,this.lesson.beats)
    }
    for (let b = 0; b < this.totalBeats; b += 1) {
      if (mode !== 'demo' && b >= LEAD_BEATS + this.audibleBeats) continue
      engine.click(this.t0 + b * spb, b % 4 === 0)
    }

    if (mode === 'demo' || (mode === 'guided' && this.pitches.length)) {
      this.lesson.notes.forEach((n) => {
        const at = this.t0 + (LEAD_BEATS + n.b) * spb
        if (this.sustained) {
          engine.noteVoice(this.toneAt(n.b), at, n.d * spb, mode==='guided' ? .032 : .092)
          return
        }
        engine.playTone(this.freq, at, this.timbre, 0.9, 0.35)
        // 长音再补一声轻的，耳朵才听得出来"这个音还撑着"
        if (n.d >= 1.5) {
          engine.playTone(this.freq, at + n.d * spb * 0.55, this.timbre, 0.42, 0.3)
        }
      })
    }

    this.loop()
  }

  private loop = (): void => {
    const nb = (engine.currentTime - this.t0) / this.spb
    this.beat = nb
    this.hooks.onBeat?.(nb)
    const tail = this.sustained && this.mode !== 'demo' ? 0.42 / this.spb : 0.15
    if (nb >= this.totalBeats + tail) {
      this.up()
      this.stop()
      this.state = 'done'
      this.hooks.onEnd?.(this.mode as RunMode)
      return
    }
    this.raf = requestAnimationFrame(this.loop)
  }

  /** 停下手上所有东西，不留残响、不留计时器 */
  stop(): void {
    this.generation++
    cancelAnimationFrame(this.raf)
    this.raf = 0
    window.clearTimeout(this.holdTimer)
    if (this.voice) {
      this.voice.stop(0.1)
      this.voice = null
    }
    // 已经排进 AudioContext 时钟的节拍器和示范音停不掉，只能整条总线断开
    engine.endPractice()
    this.pressing = false
    this.holding = false
    this.startOnFirstPress = false
    this.state = 'idle'
  }

  /** 按下。只在 guided / solo 记数，一次按下就是一次发声，不做双击 */
  down(stamp?: number): RawEvent | null {
    if (this.state !== 'playing') return null
    if (this.mode !== 'guided' && this.mode !== 'solo') return null
    if (this.pressing) return null

    this.pressing = true
    const lag = this.lagMs(stamp)
    if (this.startOnFirstPress) {
      // 后台把音乐第 0 拍锚到这一次按下：t0 = 事件时刻 - 开场数拍。
      // 之后 musicMs / onBeat / 结束判定仍按原口径跑，只是零点由用户决定。
      this.t0 = engine.currentTime - lag / 1000 - LEAD_BEATS * this.spb
      this.startOnFirstPress = false
      this.loop()
    }
    const ev: RawEvent = { t: this.musicMs - lag, d: 0 }
    this.events.push(ev)

    if (this.sustained) {
      const beat=ev.t/(1000*this.spb)
      const nearest=this.lesson.notes.reduce((a,b)=>Math.abs(a.b-beat)<=Math.abs(b.b-beat)?a:b)
      this.voice = engine.noteVoice(this.toneAt(nearest.b))
      this.hooks.onPress?.()
      return ev
    }

    engine.playTone(this.freq, undefined, this.timbre, 0.95, 0.45)
    this.hooks.onPress?.()

    this.holdTimer = window.setTimeout(() => {
      if (!this.pressing) return
      this.voice = engine.sustainTone(this.freq, this.timbre, 0.5, 0)
      this.holding = true
      this.hooks.onHoldStart?.()
    }, HOLD_DELAY_MS)

    return ev
  }

  /** 松开，把按住时长补回这一条记录 */
  up(stamp?: number): void {
    if (!this.pressing) return
    this.pressing = false
    this.holding = false
    window.clearTimeout(this.holdTimer)
    if (this.voice) {
      this.voice.stop(0.28)
      this.voice = null
    }
    const rel = this.musicMs - this.lagMs(stamp)
    const last = this.events[this.events.length - 1]
    if (last) last.d = Math.max(0, rel - last.t)
    this.hooks.onRelease?.(last ? last.d : 0)
  }

  /** 这一轮原始操作记录，t / d 都是毫秒 */
  getEvents(): RawEvent[] {
    return this.events
  }

  /** 打到一半走了也要能拿到（例如刷新前） */
  snapshot(): RawEvent[] {
    return this.events.map((e) => ({ t: e.t, d: e.d }))
  }
}
