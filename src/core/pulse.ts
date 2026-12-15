import type { Report } from './rhythm'

export const steps = [
  { title: '找到第一拍', bpm: 72, beats: 4, audible: 4, visual: true, goal: '听一组「强、弱、弱、弱」，从重音开始，每拍点一下。' },
  { title: '保持均匀', bpm: 80, beats: 8, audible: 8, visual: true, goal: '连续数两组四拍。第二组的第一拍也要保持原来的间隔。' },
  { title: '只听声音', bpm: 80, beats: 8, audible: 8, visual: false, goal: '收起画面提示，听着节拍器，连续点八下。' },
  { title: '独立保持节拍', bpm: 80, beats: 8, audible: 4, visual: false, goal: '前四拍跟着声音点，节拍器停下后，照原速再点四下。' },
  { title: '换个速度', bpm: 96, beats: 8, audible: 4, visual: false, goal: '这次稍快一点。听准新的间隔，再独立接完后四拍。' },
]

export function coach(r: Report) {
  const weight = r.grades.map(g => g === 'miss' ? 3 : g === 'perfect' ? 0 : 1)
  const sum = (a: number[]) => a.reduce((x,y) => x+y,0)
  const from = sum(weight.slice(4)) > sum(weight.slice(0,4)) ? 4 : 0
  const segment = r.total === 4 ? '四拍' : from ? '后四拍' : '前四拍'
  const grades = r.grades.slice(from, from+4)
  const early = grades.filter(g => g === 'early').length
  const late = grades.filter(g => g === 'late').length
  const advice = (issue: string, text: string) => ({ issue, text, from, segment })
  if (!r.hits) return advice('start', '先听完四声预备拍，倒数结束后，和下一声一起点。')
  if (grades.includes('miss')) return advice('miss', '第 ' + (r.grades.indexOf('miss',from)+1) + ' 拍附近没对上。跟着数「一、二、三、四」，每个数字点一次。')
  if (r.extras) return advice('extra', '多点了 ' + r.extras + ' 下。每点一次就松手，等下一拍再点。')
  if (early >= 2 && early > late) return advice('early', segment+'里有几下偏早。让手指稍等一下，和节拍声一起落下。')
  if (late >= 2 && late > early) return advice('late', segment+'里有几下偏晚。提前在心里数拍，试着和声音一起落下。')
  if (r.early + r.late >= 2) return advice('uneven', '拍子都找到了。再练一次，让每两下之间的距离一样长。')
  return advice('', r.perfect === r.total ? '每一下都踩准了，记住这个间隔。' : '整体很稳，只有一拍稍有偏差。')
}
