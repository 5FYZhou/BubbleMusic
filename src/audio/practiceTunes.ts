// 每格一拍，空值延续上一音。每两拍配一个低音和五度。
export const tunes = {
  star: { title: '小星星', melody: [60,60,67,67,69,69,67,null], bass: [48,48,41,48] },
  joy: { title: '欢乐颂', melody: [64,64,65,67,67,65,64,62], bass: [48,43,48,43] },
}
export type Tune = keyof typeof tunes
export function frequency(midi:number) {
  return 440 * 2 ** ((midi-69)/12)
}
export function pitchAt(tune:Tune, beat:number) {
  const melody=tunes[tune].melody
  const i=Math.max(0,Math.min(7,Math.floor(beat)))
  return frequency(melody[i] ?? melody[i-1] ?? 60)
}
