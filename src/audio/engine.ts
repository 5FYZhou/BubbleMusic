import { playTimbre, startSustain, type SustainVoice, type Timbre } from './timbres'
import { clickAccent, clickTick } from './metronome'
import { frequency, tunes, type Tune } from './practiceTunes'

/**
 * 教学用的音频引擎。
 *
 * 只做两件事：
 *   1. 发声——练习泡泡的点击音、长按的持续音
 *   2. 打拍——节拍器的重拍和普通拍
 *
 * 不用 setTimeout 排程：所有声音都写在 AudioContext 的时间轴上，
 * 这样节拍器、示范音、视觉播放头共用同一个零点，时间差不会累积。
 *
 * 三条总线：旋律（泡泡音 + 混响）、节拍（节拍器）、练习（练习期间的临时闸门）。
 */
export class AudioEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private comp: DynamicsCompressorNode | null = null
  private melodyBus: GainNode | null = null
  private clickBus: GainNode | null = null
  private reverb: ConvolverNode | null = null
  private reverbWet: GainNode | null = null

  /**
   * 练习用的临时闸门。
   * 节拍器和示范音是提前几秒排进 AudioContext 时钟的，一旦排上去就停不掉；
   * 换课、重听、切模式时旧的那一串还会继续响。让练习期间的音都走这条总线，
   * 停止时直接断开它，已经排好的节点就全部哑掉，不需要逐个去追。
   */
  private practiceGain: GainNode | null = null

  timbre: Timbre = 'musicbox'

  get currentTime(): number {
    return this.ctx ? this.ctx.currentTime : 0
  }

  async init(): Promise<void> {
    if (!this.ctx) {
      this.ctx = new AudioContext()

      this.master = this.ctx.createGain()
      this.master.gain.value = 0.78
      this.master.connect(this.ctx.destination)

      // 防止多个音叠在一起时削波
      const comp = this.ctx.createDynamicsCompressor()
      comp.threshold.value = -10
      comp.knee.value = 12
      comp.ratio.value = 4
      comp.attack.value = 0.004
      comp.release.value = 0.25
      comp.connect(this.master)
      this.comp = comp

      this.melodyBus = this.ctx.createGain()
      this.melodyBus.gain.value = 0.85
      this.melodyBus.connect(comp)

      this.clickBus = this.ctx.createGain()
      this.clickBus.gain.value = 1
      this.clickBus.connect(comp)

      // 混响是「塑料感」的解药：所有合成音默认都是干声贴在耳膜上，
      // 加一层房间就会立刻从“电子音”变成“乐器”。
      this.reverb = this.buildReverb()
      this.reverbWet = this.ctx.createGain()
      this.reverbWet.gain.value = 0.34
      this.reverb.connect(this.reverbWet)
      this.reverbWet.connect(comp)
      this.melodyBus.connect(this.reverb)
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume()
    }
  }

  /** 用噪声衰减造一个房间脉冲响应，不依赖任何音频素材 */
  private buildReverb(): ConvolverNode {
    const ctx = this.ctx as AudioContext
    const seconds = 2.4
    const length = Math.floor(ctx.sampleRate * seconds)
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate)

    for (let ch = 0; ch < 2; ch += 1) {
      const data = buffer.getChannelData(ch)
      for (let i = 0; i < length; i += 1) {
        const t = i / length
        // 前 40ms 留白当作预延迟，之后指数衰减
        const attack = Math.min(1, t / 0.02)
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.8) * attack
      }
    }

    const conv = ctx.createConvolver()
    conv.buffer = buffer
    return conv
  }

  /**
   * 开始一轮练习：这一轮排进时钟的节拍器和示范音都挂到临时闸门上。
   * 音频里没有「撤销已排程节点」的接口，断开总线是唯一干净的做法。
   */
  beginPractice(): void {
    if (!this.ctx || !this.comp || this.practiceGain) return
    this.practiceGain = this.ctx.createGain()
    this.practiceGain.gain.value = 1
    this.practiceGain.connect(this.comp)
  }

  /** 柔和的琴音。基音保持，泛音较快衰减，松开时不突然抬高音量。 */
  noteVoice(freq: number, start = this.currentTime, duration?: number, volume = 0.092) {
    const ctx = this.ctx
    if (!ctx || !this.practiceGain) return null
    const bus = this.practiceGain
    const release = ctx.createGain()
    release.connect(bus)
    const voices = [1, 0.13, 0.035].map((weight,i)=>{
      const osc=ctx.createOscillator()
      osc.frequency.value=freq*(i+1)
      const envelope=ctx.createGain()
      const peak=volume*weight
      envelope.gain.setValueAtTime(0,start)
      envelope.gain.linearRampToValueAtTime(peak,start+0.025)
      envelope.gain.setTargetAtTime(peak*(i===0?0.58:0.06),start+0.025,i===0?0.38:0.12)
      osc.connect(envelope).connect(release)
      osc.start(start)
      return osc
    })
    function end(at: number) {
      release.gain.setValueAtTime(1,at)
      release.gain.exponentialRampToValueAtTime(0.0001,at+0.1)
      voices.forEach(osc=>osc.stop(at+0.105))
    }
    if (duration !== undefined) end(start + duration - 0.06)
    return { stop: () => end(Math.max(start + 0.025, ctx.currentTime)) }
  }

  playBacking(tune:Tune, start:number, spb:number, from:number, beats:number) {
    const {melody,bass}=tunes[tune]
    for(let i=0;i<beats;i++){
      const pos=from+i
      const at=start+i*spb
      const midi=melody[pos]
      if(midi!=null){
        const length=melody[pos+1]===null && i+1<beats ? 2 : 1
        this.noteVoice(frequency(midi-12),at,length*spb,0.026)
      }
      if(pos%2===0){
        const root=bass[pos/2]
        this.noteVoice(frequency(root-12),at,spb*1.95,0.021)
        this.noteVoice(frequency(root-5),at,spb*1.85,0.012)
      }
    }
  }

  /** 结束一轮：断开闸门，已经排在未来时刻的音也一起哑掉 */
  endPractice(): void {
    if (!this.practiceGain) return
    this.practiceGain.disconnect()
    this.practiceGain = null
  }

  /**
   * 弹一个音。
   * brightness 越高音色越亮（叠一层高八度泛音）；pan -1~1 是左右位置。
   */
  playTone(
    freq: number,
    when?: number,
    timbre?: Timbre,
    volumeScale = 1,
    brightness = 0,
    pan = 0,
  ): void {
    if (!this.ctx || !this.melodyBus) return

    const t = when ?? this.ctx.currentTime
    const bus = this.practiceGain ?? this.melodyBus
    let target: AudioNode = bus

    if (pan !== 0) {
      const panner = this.ctx.createStereoPanner()
      panner.pan.value = Math.max(-1, Math.min(1, pan))
      panner.connect(bus)
      target = panner
    }

    playTimbre(this.ctx, target, freq, t, timbre ?? this.timbre, volumeScale, brightness)
  }

  /** 节拍器。每一小节的第 1 拍用重音，其余用轻的嗒声 */
  click(when: number, accent = false): void {
    if (!this.ctx || !this.clickBus) return
    const bus = this.practiceGain ?? this.clickBus
    if (accent) {
      clickAccent(this.ctx, bus, when)
    } else {
      clickTick(this.ctx, bus, when, 0.022)
    }
  }

  /**
   * 长按用的持续音。按住多久就响多久，松手时调用返回句柄的 stop()。
   * 和 playTone 走同一条旋律总线，所以混响是一致的。
   */
  sustainTone(freq: number, timbre?: Timbre, volume = 0.62, pan = 0): SustainVoice | null {
    if (!this.ctx || !this.melodyBus) return null

    const bus = this.practiceGain ?? this.melodyBus
    let target: AudioNode = bus
    if (pan !== 0) {
      const panner = this.ctx.createStereoPanner()
      panner.pan.value = Math.max(-1, Math.min(1, pan))
      panner.connect(bus)
      target = panner
    }

    return startSustain(this.ctx, target, freq, timbre ?? this.timbre, volume)
  }
}
