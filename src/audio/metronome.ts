/**
 * 节拍器的两个音：重拍（每小节第一拍）和普通拍。
 *
 * 只用振荡器和噪声，不依赖任何音频素材。
 * 关键不在音色好不好听，而在于它和示范音排在同一根 AudioContext 时钟上——
 * 视觉播放头、耳朵听到的拍点、记录下来的时间，三者必须是同一个零点。
 */

/** 重拍：低沉的“咚”，把每一小节的第一拍咬住 */
export function clickAccent(ctx: AudioContext, out: AudioNode, when: number): void {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()

  osc.type = 'sine'
  osc.frequency.setValueAtTime(132, when)
  osc.frequency.exponentialRampToValueAtTime(46, when + 0.13)

  gain.gain.setValueAtTime(0.0001, when)
  gain.gain.exponentialRampToValueAtTime(0.3, when + 0.008)
  gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.24)

  osc.connect(gain)
  gain.connect(out)
  osc.start(when)
  osc.stop(when + 0.3)
}

/** 普通拍：短促的高频“嗒”，要轻，不能盖住示范音 */
export function clickTick(ctx: AudioContext, out: AudioNode, when: number, volume = 0.022): void {
  const length = Math.floor(ctx.sampleRate * 0.05)
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i += 1) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / length)
  }

  const src = ctx.createBufferSource()
  src.buffer = buffer

  const hp = ctx.createBiquadFilter()
  hp.type = 'highpass'
  hp.frequency.value = 7200

  const gain = ctx.createGain()
  gain.gain.value = volume

  src.connect(hp)
  hp.connect(gain)
  gain.connect(out)
  src.start(when)
}
