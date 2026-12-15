import type { Lesson, Report } from '../core/rhythm'
import { getExperience, type Experience } from './profile'
import { detectDeviceType, snapshotInputMethods, type DeviceType, type InputMethod } from './device'
import { enqueue, updateQueued } from './sync'

/** 主观评价；无提示模式 hintHelpful 为 null，跳过为 null */
export interface LearnRating {
  difficulty: 1 | 2 | 3 | 4 | 5
  hintHelpful: 1 | 2 | 3 | 4 | 5 | null
}

/**
 * 节奏练习的记录。
 *
 * 存的东西分两层：
 *   一层是每轮的结论（跟准率、偏差、长音误差），用来出图；
 *   一层是每一次按下的原始时刻，用来以后改判分规则时重算。
 * 时间一律是"相对于本轮第 0 拍的毫秒"，不是服务器时间。
 *
 * 字段对齐小组约定的交接格式：
 *   练习 = 编号 + 层级 + 速度 + 每个目标音的开始时间与持续时间
 *   操作 = 本轮编号 + 泡泡编号 + 按下/松开 + 相对本轮开始的时间
 *   结果 = 练习版本 + 提示条件 + 时间偏差 + 漏击 + 多击 + 时长误差
 */

const KEY = 'bubblemusic.learn.v1'
const PID_KEY = 'bubblemusic.pid'
const SID_KEY = 'bubblemusic.sid'

/** 判分规则或练习内容一改，这个版本号要跟着改，否则旧数据没法解释 */
export const LESSON_VERSION = 'r3'
/**
 * r1 → r2：判定窗口改成可调三档，结果是逐音等级而不是只有一个总数
 * r2 → r3：练习库改成 data/lessons.json，并支持从第几个音开始重练（记录多一个 from）
 */

export interface LearnEvent {
  /** 相对本轮第 0 拍的毫秒 */
  t: number
  /** 按住时长，毫秒 */
  d: number
  /** 泡泡编号，现在只有一个泡泡，恒为 0；以后加泡泡从 0 开始编号 */
  b: number
  /** 1=对上，0=没对上（多按或错位） */
  hit: number
  /** 匹配到的目标音下标（0-based，对应 targets）；多按为 null。补充 hit，不替代它 */
  ti: number | null
}

export interface LearnRecord {
  quickId?: string
  quickPhase?: 'pre' | 'practice' | 'post'
  quickStart?: number
  quickStep?: number
  intervalError?: number | null
  passed?: boolean
  onsetErrors?: (number|null)[]
  echoStep?: number
  replayCount?: number
  pulseStep?: number
  durationStep?: number
  backing?: string
  durationErrors?: (number|null)[]
  durationHits?: number
  startBeat?: number
  exercise?: 'full' | 'support' | 'listen' | 'recheck' | 'warmup'
  sourceRound?: string
  issue?: string
  audibleBeats?: number
  id: string
  pid: string
  sid: string
  at: number
  /** 练习编号，如 L1 */
  lesson: string
  /** 所属层级，第一层 = 1 */
  level: number
  title: string
  /** 练习版本 */
  version: string
  /** guided=带提示跟练，solo=撤掉提示后独立复现 */
  mode: 'guided' | 'solo'
  /** 提示条件，跟 mode 一一对应，单独存一份方便直接筛选 */
  hint: 'timeline' | 'none'
  bpm: number
  attempt: number
  /**
   * 这一轮是从第几个目标音开始的（0 = 整课从头）。
   * 中途重练的那一段，targets 里只有这一拍之后的音；
   * 后端按 lesson + from 才能知道这是半段，不会把它当成完整一轮去比。
   */
  from: number
  total: number
  hits: number
  misses: number
  extras: number
  avgOffset: number
  meanAbs: number
  shift: number
  early: number
  late: number
  /** 这一轮用哪一档判定窗口：relaxed / standard / strict。后端必须知道，否则同一分数没法比较 */
  precision: string
  /** 逐音判定，与 targets 同序，一位一个：P=准 E=偏早 L=偏晚 M=没弹 */
  grades: string
  durErr: number | null
  /** 这一轮的目标音，用来复算 */
  targets: { t: number; d: number }[]
  events: LearnEvent[]
  /** 参与者背景与访问环境，schemaVersion 2 新增；旧记录读时为默认值 */
  experience?: Experience
  deviceType?: DeviceType
  inputMethods?: InputMethod[]
  /** 练后主观评价，评价后补写；跳过为 null */
  rating?: LearnRating | null
}

function rand(n: number): string {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789'
  let s = ''
  for (let i = 0; i < n; i += 1) s += chars[Math.floor(Math.random() * chars.length)]
  return s
}

/** 全局唯一 id，避免人一多时短随机串碰撞；老浏览器退回长随机串 */
function uuid(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID()
    }
  } catch {
    /* 非安全上下文下 randomUUID 不可用 */
  }
  return rand(8) + '-' + Date.now().toString(36) + '-' + rand(8)
}

/** 匿名编号：第一次打开时生成，只用来把同一个人的多轮练习串起来 */
export function participantId(): string {
  let v = localStorage.getItem(PID_KEY)
  if (!v) {
    v = 'bm-' + uuid()
    localStorage.setItem(PID_KEY, v)
  }
  return v
}

/** 一次访问 = 一个会话，刷新页面不算新会话 */
export function sessionId(): string {
  let v = sessionStorage.getItem(SID_KEY)
  if (!v) {
    v = 's-' + uuid()
    sessionStorage.setItem(SID_KEY, v)
  }
  return v
}

export function loadLearns(): LearnRecord[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? (arr as LearnRecord[]) : []
  } catch {
    return []
  }
}

export function saveLearn(rec: LearnRecord): void {
  const all = loadLearns()
  all.push(rec)
  // 只留最近 400 条，避免 localStorage 撑爆
  const trimmed = all.slice(-400)
  try {
    localStorage.setItem(KEY, JSON.stringify(trimmed))
  } catch {
    /* 存不下就算了，不阻断练习 */
  }
  // 本地写入与上传队列相互独立：本地裁剪到 400 条不影响待传数据
  enqueue(learnBatch([rec]).records[0] as Record<string, unknown>)
}

/**
 * 评价补写：更新本地记录，并用同一 id 的新快照覆盖队列后重发。
 * 服务端按 (pid,id) 幂等更新 rating 字段，不新增记录。
 */
export function updateLearnRating(id: string, rating: LearnRating | null): boolean {
  const all = loadLearns()
  const at = all.findIndex((r) => r.id === id)
  if (at < 0) return false
  all[at] = { ...all[at], rating }
  try {
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    /* 存不下就算了 */
  }
  updateQueued(learnBatch([all[at]]).records[0] as Record<string, unknown>)
  return true
}

export function newLearnId(): string {
  return uuid()
}

export function buildRecord(
  lesson: Lesson,
  mode: 'guided' | 'solo',
  attempt: number,
  report: Report,
  events: LearnEvent[],
  from = 0,
  rating: LearnRating | null = null,
): LearnRecord {
  const spb = 60000 / lesson.bpm
  // 从 report.matched 反推每次按下匹配到第几个目标音：
  // matched[ti]=事件下标，多按的事件不在其中，记为 null。
  const tiOfEvent = new Map<number, number>()
  report.matched.forEach((evIdx, targetIdx) => {
    if (evIdx >= 0) tiOfEvent.set(evIdx, targetIdx)
  })
  const sid = sessionId()
  const stamped = events.map((e, i) => ({ ...e, ti: tiOfEvent.get(i) ?? null }))
  return {
    id: newLearnId(),
    pid: participantId(),
    sid: sessionId(),
    at: Date.now(),
    lesson: lesson.id,
    level: lesson.level,
    title: lesson.title,
    version: LESSON_VERSION,
    mode,
    hint: mode === 'guided' ? 'timeline' : 'none',
    bpm: lesson.bpm,
    attempt,
    from,
    total: report.total,
    hits: report.hits,
    misses: report.misses,
    extras: report.extras,
    avgOffset: Math.round(report.avgOffset),
    meanAbs: Math.round(report.meanAbs),
    shift: Math.round(report.shift),
    onsetErrors: report.errs.map(e=>e===null?null:Math.round(e)),
    early: report.early,
    late: report.late,
    precision: report.precision,
    grades: report.grades
      .map((g) => (g === 'perfect' ? 'P' : g === 'early' ? 'E' : g === 'late' ? 'L' : 'M'))
      .join(''),
    durErr: report.durErr === null ? null : Math.round(report.durErr),
    targets: lesson.notes.map((n) => ({ t: Math.round(n.b * spb), d: Math.round(n.d * spb) })),
    events: stamped,
    experience: getExperience(),
    deviceType: detectDeviceType(),
    inputMethods: snapshotInputMethods(sid),
    rating,
  }
}

export function stepId(r:LearnRecord){
  if(r.quickId)return r.lesson
  return r.pulseStep ? 'L1-'+r.pulseStep : r.durationStep ? 'L2-'+r.durationStep : r.echoStep ? r.lesson : null
}

export function correctRate(r:LearnRecord){
  return (r.durationHits ?? r.hits)/(r.total+r.extras)
}

export function learnBatch(rows=loadLearns()){
  return {schemaVersion:2,records:rows.map(r=>({
    ...r,
    // 旧记录缺字段按默认值补齐，不用当前人资料回填
    experience:r.experience ?? 'unknown',
    deviceType:r.deviceType ?? 'unknown',
    inputMethods:r.inputMethods ?? [],
    rating:r.rating ?? null,
    events:(r.events ?? []).map(e=>({ ...e, ti:e.ti ?? null })),
    stepId:stepId(r),correctRate:correctRate(r),passed:r.passed ?? (r.issue===undefined?null:!r.issue)
  }))}
}

// 每节展示最近一轮的练习条件，只和相同条件的最早整段比较。
export function progressByStep(rows:LearnRecord[]){
  const groups=new Map<string,{first:LearnRecord,last:LearnRecord,count:number}>()
  const latest=new Map<string,string>()
  for(const r of [...rows].sort((a,b)=>a.at-b.at)){
    const step=stepId(r)
    if(r.quickId || !step || r.from!==0 || (r.exercise!=='full' && r.exercise!=='recheck'))continue
    const id=JSON.stringify([r.pid,step])
    const key=JSON.stringify([id,r.version,r.bpm,r.mode,r.precision,r.audibleBeats,r.backing,r.targets])
    const group=groups.get(key) ?? {first:r,last:r,count:0}
    group.count++
    group.last=r
    groups.set(key,group)
    latest.set(id,key)
  }
  return [...latest.values()].map(key=>groups.get(key)!).sort((a,b)=>b.last.at-a.last.at)
}

export function learnCsvSection(): string {
  const rows = loadLearns()
  const head = [
    'id',
    'pid',
    'sid',
    'at',
    'lesson',
    'level',
    'title',
    'version',
    'mode',
    'hint',
    'bpm',
    'attempt',
    'from',
    'total',
    'hits',
    'misses',
    'extras',
    'avg_offset_ms',
    'mean_abs_ms',
    'shift_ms',
    'early',
    'late',
    'precision',
    'grades',
    'dur_err_ms',
    'targets',
    'events', 'pulse_step', 'exercise', 'source_round', 'issue', 'audible_beats',
    'duration_step', 'duration_errors_ms', 'duration_hits', 'start_beat', 'backing', 'echo_step', 'replay_count',
    'step_id','passed','correct_rate','onset_errors_ms',
    'quick_id','quick_phase','quick_step','quick_start_ms','interval_error_ms',
    'experience','device_type','input_methods','rating_difficulty','rating_hint_helpful','event_targets',
  ].join(',')
  const body = rows.map((r) =>
    [
      r.id,
      r.pid,
      r.sid,
      new Date(r.at).toISOString(),
      r.lesson,
      r.level ?? '',
      r.title,
      r.version ?? '',
      r.mode,
      r.hint ?? (r.mode === 'guided' ? 'timeline' : 'none'),
      r.bpm,
      r.attempt,
      r.from ?? 0,
      r.total,
      r.hits,
      r.misses,
      r.extras,
      r.avgOffset,
      r.meanAbs,
      r.shift,
      r.early,
      r.late,
      r.precision ?? 'standard',
      r.grades ?? '',
      r.durErr ?? '',
      '"' + (r.targets || []).map((t) => `${t.t}:${t.d}`).join(' ') + '"',
      '"' +
        r.events
          .map((e) => `${e.b ?? 0}:${Math.round(e.t)}:${Math.round(e.d)}:${e.hit}`)
          .join(' ') +
        '"',
      r.pulseStep ?? '', r.exercise ?? '', r.sourceRound ?? '', r.issue ?? '', r.audibleBeats ?? '',
      r.durationStep ?? '', r.durationErrors?.map(e=>e??'M').join(' ') ?? '', r.durationHits ?? '', r.startBeat ?? '', r.backing ?? '', r.echoStep ?? '', r.replayCount ?? '',
      stepId(r) ?? '', r.passed ?? (r.issue===undefined?'':!r.issue),correctRate(r).toFixed(4),
      r.onsetErrors?.map(e=>e??'M').join(' ') ?? '',
      r.quickId ?? '',r.quickPhase ?? '',r.quickStep ?? '',r.quickStart ?? '',r.intervalError ?? '',
      r.experience ?? 'unknown',r.deviceType ?? 'unknown','"'+(r.inputMethods ?? []).join(' ')+'"',
      r.rating?.difficulty ?? '',r.rating?.hintHelpful ?? '',
      '"'+(r.events ?? []).map(e=>e.ti===null||e.ti===undefined?'M':e.ti).join(' ')+'"',
    ].join(','),
  )
  return [head, ...body].join('\n')
}
