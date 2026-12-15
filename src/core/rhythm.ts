/**
 * 节奏课的内容与判分。
 *
 * 设计原则（改动前请先读）：
 *   1. 一个音 = 一次按下。不做双击，不做"点两下等于一个音"。
 *   2. 时值只由「按住多久」表达，所以长音是按住、短音是轻点。
 *   3. 音高固定成同一个，不让学习者同时记位置和节奏。
 *   4. 没有失败判定：判分只用来给反馈，不给及格线，不扣分。
 *   5. 跟练和复现用两套对齐方式：跟练逐个比偏差，复现先做整段平移再比残余。
 */

import library from '../data/lessons.json'

export interface RhythmNote {
  /** 起点，单位：拍 */
  b: number
  /** 时值，单位：拍 */
  d: number
}

export interface Lesson {
  id: string
  /** 教学层级，第 1 层 = 跟上节拍 */
  level: 1 | 2 | 3 | 4
  /** 给人看的难度口径，写在练习库里，方便按难度挑课 */
  difficulty: string
  title: string
  /** 这一课只解决什么，一句话 */
  goal: string
  stars: 1 | 2 | 3
  bpm: number
  /** 音乐长度（拍），不含开场的数拍 */
  beats: number
  notes: RhythmNote[]
}

/**
 * 练习库放在 data/lessons.json，加课改课不用动代码。
 * 这里只负责把它读成 Lesson：[起点拍, 时值拍] 的两元组换成 {b, d}。
 */
interface RawLesson {
  id: string
  level: number
  difficulty?: string
  title: string
  goal: string
  stars: number
  bpm: number
  beats: number
  notes: [number, number][]
}

function toLesson(r: RawLesson): Lesson {
  return {
    id: r.id,
    level: Math.min(4, Math.max(1, r.level)) as Lesson['level'],
    difficulty: r.difficulty ?? '',
    title: r.title,
    goal: r.goal,
    stars: Math.min(3, Math.max(1, r.stars)) as Lesson['stars'],
    bpm: r.bpm,
    beats: r.beats,
    notes: r.notes.map(([b, d]) => ({ b, d })),
  }
}

export const LESSONS: Lesson[] = (library.lessons as unknown as RawLesson[]).map(toLesson)

export function getLesson(id?: string | null): Lesson {
  return LESSONS.find((l) => l.id === id) || LESSONS[0]
}

export function nextLesson(id: string): Lesson | null {
  const i = LESSONS.findIndex((l) => l.id === id)
  return i >= 0 && i < LESSONS.length - 1 ? LESSONS[i + 1] : null
}

/** 开场数拍 */
export const LEAD_BEATS = 4

/**
 * 从第 fromNote 个目标音开始，截出后面那一段。
 *
 * 为什么需要它：卡在某一拍时，不必从头再听四拍、再弹一遍前面的。
 * 截出来的这一段，起点就是这一拍的 0 毫秒，判分、上传、复算的口径完全不变。
 * fromNote <= 0 时原样返回整课。
 */
export function sliceLesson(lesson: Lesson, fromNote: number): Lesson {
  if (fromNote <= 0 || lesson.notes.length === 0) return lesson
  const i = Math.min(fromNote, lesson.notes.length - 1)
  const startBeat = lesson.notes[i].b
  return {
    ...lesson,
    // 起点拍之前的都去掉，剩下的整体往前挪，让这一拍变成第 0 拍
    notes: lesson.notes
      .filter((n) => n.b >= startBeat)
      .map((n) => ({ b: n.b - startBeat, d: n.d })),
    beats: Math.max(1, lesson.beats - startBeat),
  }
}

/**
 * 判定宽容度：三个档位，新手到精修。
 *
 * 借鉴 a-rhythm-trainer 的做法：判定窗口是练习产品参数，不是音乐标准，
 * 而且**不许按 BPM 缩放**——同一档位在任何速度下都是同一个毫秒数。
 * 每轮开始前取一次快照，练习中途改不动（否则同一轮里前后判分标准不一致）。
 */
export type Precision = 'relaxed' | 'standard' | 'strict'

export const PRECISIONS: {
  id: Precision
  label: string
  /** |偏差| 不超过它算"准" */
  perfectMs: number
  /** |偏差| 不超过它算"对上"，也是命中窗口的半宽 */
  hitMs: number
  hint: string
}[] = [
  { id: 'relaxed', label: '宽松', perfectMs: 90, hitMs: 250, hint: '第一次上手，先求点满' },
  { id: 'standard', label: '标准', perfectMs: 60, hitMs: 200, hint: '默认，够新手练稳' },
  { id: 'strict', label: '严格', perfectMs: 40, hitMs: 140, hint: '已经稳了，想抠细节' },
]

export const DEFAULT_PRECISION: Precision = 'standard'

export function windowsOf(precision: Precision = DEFAULT_PRECISION): { perfectMs: number; hitMs: number } {
  const p = PRECISIONS.find((x) => x.id === precision) || PRECISIONS[1]
  return { perfectMs: p.perfectMs, hitMs: p.hitMs }
}

/** 兼容旧代码：标准档的命中窗口 */
export const TOL_MS = windowsOf('standard').hitMs
/** 早于 / 晚于多少毫秒才算"抢"或"拖"，中间的当作稳 */
export const BIAS_MS = 45

/** 一次按下：t 是从第 0 拍算起的毫秒，d 是按住时长 */
export interface RawEvent {
  t: number
  d: number
}

/** 每个目标音的判定结果：准 / 偏早 / 偏晚 / 没弹 */
export type Grade = 'perfect' | 'early' | 'late' | 'miss'

export interface Report {
  matched: number[]
  total: number
  hits: number
  misses: number
  extras: number
  /** 平均偏差，负数=整体偏早 */
  avgOffset: number
  meanAbs: number
  /** 复现时为了对齐整体平移了多少毫秒 */
  shift: number
  early: number
  late: number
  /** 落在完美窗口里的音数 */
  perfect: number
  /** 长音时长误差，毫秒；没有长音时为 null */
  durErr: number | null
  /** 这一轮用的宽容度，写进记录，后端口径才对得上 */
  precision: Precision
  /** 与 lesson.notes 同序：每个目标音判成了什么 */
  grades: Grade[]
  /** 与 lesson.notes 同序：命中时的偏差毫秒，漏掉为 null */
  errs: (number | null)[]
  /** 每一次按下是否对上了某个目标音，长度与 raw 一致 */
  marks: boolean[]
  comment: string
}

function median(xs: number[]): number {
  if (xs.length === 0) return 0
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/**
 * 判分。
 * guided：目标和节拍器是同一个钟，直接逐个比偏差。
 * solo：用户可能整体晚一拍才开始，所以先找一个整体位移，让对上的音最多，
 *       再看平移之后还剩多少偏差。否则一个整体延迟会把所有分都吃掉。
 *
 * 每个目标音只会对上一个按下（越近越优先，等距取靠前的按），
 * 没对上的按下算"多按"。宽容度按档位取窗口，不按 BPM 缩放。
 */
export function evaluate(
  raw: RawEvent[],
  lesson: Lesson,
  mode: 'guided' | 'solo',
  precision: Precision = DEFAULT_PRECISION,
): Report {
  const { perfectMs, hitMs } = windowsOf(precision)
  const spb = 60000 / lesson.bpm
  const tar = lesson.notes.map((n) => ({ t: n.b * spb, dur: n.d * spb }))

  let shift = 0
  if (mode === 'solo' && raw.length > 0) {
    let bestScore = -1
    let bestShift = 0
    for (let s = -1500; s <= 1500; s += 10) {
      let c = 0
      for (const n of tar) {
        if (raw.some((e) => Math.abs(e.t - (n.t + s)) <= hitMs)) c += 1
      }
      if (c > bestScore || (c === bestScore && Math.abs(s) < Math.abs(bestShift))) {
        bestScore = c
        bestShift = s
      }
    }
    shift = bestScore > 0 ? bestShift : 0
  }

  const used = new Array(raw.length).fill(false)
  const marks = new Array(raw.length).fill(false)
  const matched = tar.map(() => -1)
  const grades: Grade[] = tar.map(() => 'miss')
  const errs: (number | null)[] = tar.map(() => null)
  const offsets: number[] = []
  let hits = 0
  let perfect = 0
  let durSum = 0
  let durCount = 0

  for (let ti = 0; ti < tar.length; ti += 1) {
    const n = tar[ti]
    let pick = -1
    let pickDiff = 1e9
    for (let i = 0; i < raw.length; i += 1) {
      if (used[i]) continue
      const diff = Math.abs(raw[i].t - (n.t + shift))
      // 先到先得会出错：等距时取更早的那一次按，避免把节奏判到后一拍
      if (diff < pickDiff && diff <= hitMs) {
        pickDiff = diff
        pick = i
      }
    }
    if (pick >= 0) {
      used[pick] = true
      matched[ti] = pick
      marks[pick] = true
      hits += 1
      const offset = raw[pick].t - (n.t + shift)
      offsets.push(offset)
      errs[ti] = offset
      if (Math.abs(offset) <= perfectMs) {
        grades[ti] = 'perfect'
        perfect += 1
      } else {
        grades[ti] = offset < 0 ? 'early' : 'late'
      }
      // 只有够长的音才检查"撑没撑住"，半拍短音不查
      if (n.dur >= spb * 1.5) {
        durSum += raw[pick].d - n.dur
        durCount += 1
      }
    }
  }

  const extras = used.filter((u) => !u).length
  const avgOffset = offsets.length ? median(offsets) : 0
  const meanAbs = offsets.length ? offsets.reduce((a, b) => a + Math.abs(b), 0) / offsets.length : 0
  const early = grades.filter((g) => g === 'early').length
  const late = grades.filter((g) => g === 'late').length
  const durErr = durCount > 0 ? durSum / durCount : null

  const total = tar.length
  const base = {
    total,
    hits,
    misses: total - hits,
    extras,
    avgOffset,
    meanAbs,
    early,
    late,
    durErr,
  }
  return {
    ...base,
    matched,
    shift,
    perfect,
    precision,
    grades,
    errs,
    marks,
    comment: commentOf({ ...base, perfect }),
  }
}

/**
 * 跟练时给出"这一次按下最像是弹哪个目标"。
 * 返回第一个还没亮起来、且落在命中窗口内、误差最小的目标下标；都不像就返回 -1。
 * 和学习者一样：屏幕上离手指最近的那个方块才该亮，不能因为顺序靠前就把远的那点亮了。
 */
export function matchTarget(
  notes: RhythmNote[],
  done: boolean[],
  tMs: number,
  spbMs: number,
  hitMs: number = TOL_MS,
): number {
  let pick = -1
  let best = 1e9
  for (let i = 0; i < notes.length; i += 1) {
    if (done[i]) continue
    const diff = Math.abs(tMs - notes[i].b * spbMs)
    if (diff < best && diff <= hitMs) {
      best = diff
      pick = i
    }
  }
  return pick
}

/** 一次只给一条，多了记不住也改不了 */
function commentOf(p: {
  total: number
  hits: number
  misses: number
  extras: number
  avgOffset: number
  meanAbs: number
  early: number
  late: number
  perfect: number
  durErr: number | null
}): string {
  if (p.hits === 0) return '一个音都没对上，先听一遍示范，把节奏念出来再弹'
  if (p.misses >= Math.ceil(p.total * 0.34)) return '漏了几个音，先不管准不准，把该点的地方都点上'
  if (p.extras >= 2) return '多按了几下。空着的地方不用点，等亮起来再点'
  if (p.durErr !== null && p.durErr < -260) return '长音没撑住，按住再多待一会儿'
  if (p.durErr !== null && p.durErr > 320) return '长音拖太久了，松手可以早一点'
  if (p.perfect === p.total) return '每一拍都落在正中间，这一课可以往下走了'
  if (p.early > p.late + 1) return '整体在抢，比节拍器早了一点'
  if (p.late > p.early + 1) return '整体在拖，下一拍早一点点起手'
  if (p.meanAbs <= 90) return '很稳，长短也分得清'
  return '节奏对了，就是每次落点还有点散，再跟着节拍器走一遍'
}
