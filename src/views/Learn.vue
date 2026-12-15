<script setup lang="ts">
/**
 * 节奏课。
 *
 * 一件事只在这里发生：把示范听到的节奏，用手按回来。
 *   demo   听一遍（时间轴亮着，看得见哪里该弹）
 *   guided 看着时间轴跟练，对上了方块就点亮
 *   solo   时间轴收起，凭记忆再弹一遍
 *
 * 没有音高要记：整课只有一个音，注意力全在"什么时候弹、按多久"。
 * 没有失败：判分只用来给一句反馈。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  DEFAULT_PRECISION,
  LEAD_BEATS,
  LESSONS,
  PRECISIONS,
  evaluate,
  getLesson,
  matchTarget,
  nextLesson,
  sliceLesson,
  windowsOf,
  type Grade,
  type Lesson,
  type Precision,
  type Report,
  type RhythmNote,
} from '../core/rhythm'
import { RhythmSession } from '../core/session'
import { buildRecord, loadLearns, saveLearn } from '../data/rhythmLog'
import RatingPrompt from '../components/RatingPrompt.vue'
import bulbSticker from '../assets/stickers/bulb.webp'
import checkSticker from '../assets/stickers/check.webp'
import crossSticker from '../assets/stickers/cross.webp'
import thumbSticker from '../assets/stickers/thumb.webp'

type Phase = 'idle' | 'demo' | 'ready' | 'stopped' | 'guided' | 'solo' | 'done'

const route = useRoute()
const router = useRouter()

/** 全程只用一个音高。改它很容易，但改完就不是"只练节奏"了 */
const FREQ = 261.63
const TIMBRE = 'musicbox' as const

/**
 * 练习库在 data/lessons.json；这里存"整课"，再按 fromNote 截成"这一段"。
 * 卡在第 5 个音上，就只从那一个音开始练，不用从头再听四拍。
 * fromNote = 0 时 lesson 就是整课，行为和以前完全一样。
 */
const base = ref<Lesson>(getLesson(String(route.params.id || '')))
const fromNote = ref(0)
const lesson = computed(() => sliceLesson(base.value, fromNote.value))
/** 结果页里被点中的那一格；只选中、不立刻重练，防连点误触 */
const pickNote = ref<number | null>(null)
function pickAt(i: number) {
  pickNote.value = pickNote.value === i ? null : i
}

const phase = ref<Phase>('idle')
const nowBeat = ref(0)
const pressing = ref(false)
const holding = ref(false)
const attempt = ref(1)
const report = ref<Report | null>(null)
const guidedReport = ref<Report | null>(null)
/** 当前已保存轮次的 id，用于结果页补写评价 */
const lastRecId = ref('')
const litFlags = ref<boolean[]>([])
const flashing = ref(false)

const totalBeats = computed(() => LEAD_BEATS + lesson.value.beats)
const spb = computed(() => 60 / lesson.value.bpm)

/**
 * 判定宽容度：宽松 / 标准 / 严格，存在本地，跟着每轮记录一起上报。
 * 借鉴 a-rhythm-trainer：窗口是练习难度参数，不按 BPM 缩放，每轮开始取快照。
 */
const PREC_KEY = 'bubblemusic.precision'

function readPrecision(): Precision {
  try {
    const v = localStorage.getItem(PREC_KEY)
    return PRECISIONS.some((p) => p.id === v) ? (v as Precision) : DEFAULT_PRECISION
  } catch {
    return DEFAULT_PRECISION
  }
}

const precision = ref<Precision>(readPrecision())
/** 这一轮用的窗口，练习中途改档位不改变正在跑的这轮 */
const windows = computed(() => windowsOf(precision.value))

function setPrecision(p: Precision) {
  precision.value = p
  try {
    localStorage.setItem(PREC_KEY, p)
  } catch {
    /* 存不下就只在本次生效 */
  }
}

/** 播放、发声、计时全在 session 里，这个页面只管画和在什么时候调它 */
const session = new RhythmSession(lesson.value, { freq: FREQ, timbre: TIMBRE })
session.hooks = {
  onBeat: (b) => {
    nowBeat.value = b
  },
  onPress: () => {
    pressing.value = true
    flashing.value = true
    window.clearTimeout(flashTimer)
    flashTimer = window.setTimeout(() => (flashing.value = false), 220)
  },
  onHoldStart: () => {
    holding.value = true
  },
  onRelease: () => {
    pressing.value = false
    holding.value = false
  },
  onEnd: (m) => {
    if (m === 'demo') phase.value = 'ready'
    else finish(m)
  },
}

let flashTimer = 0

/** 一句临时提示：不占排版，浮在底部，自己消失 */
const notice = ref('')
let noticeTimer = 0
function say(text: string) {
  notice.value = text
  window.clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => (notice.value = ''), 3200)
}

/* 窗口标题跟着这一课走，切页时也能看出自己在哪儿 */
watch(
  () => lesson.value.title,
  (t) => {
    document.title = `节奏课 · ${t} — BubbleMusic`
  },
  { immediate: true },
)

const headPct = computed(() => Math.min(100, Math.max(0, (nowBeat.value / totalBeats.value) * 100)))
/** 预备拍占的那一段：在纸带上淡淡标出来，别让它空着 */
const leadPct = computed(
  () => ((LEAD_BEATS + (lesson.value.notes[0]?.b ?? 0)) / totalBeats.value) * 100,
)

const counting = computed(
  () =>
    (phase.value === 'demo' || phase.value === 'guided' || phase.value === 'solo') &&
    nowBeat.value < LEAD_BEATS,
)
/** 数拍数字：开跑前 leadSec 里 nb 还是负的，夹到 4，别先闪一个 5 */
const countNum = computed(() =>
  Math.min(LEAD_BEATS, Math.max(1, Math.ceil(LEAD_BEATS - nowBeat.value))),
)

const activeIndex = computed(() => {
  const nb = nowBeat.value
  return lesson.value.notes.findIndex(
    (n) => nb >= LEAD_BEATS + n.b - 0.03 && nb < LEAD_BEATS + n.b + Math.max(n.d, 0.3),
  )
})

const hitPct = computed(() => {
  const r = report.value
  if (!r || r.total === 0) return 0
  // 每按一下都算一次出手：多按会稀释命中率，狂点也换不来高分
  const presses = r.total + r.extras
  return Math.round((r.hits / presses) * 100)
})

const durText = computed(() => {
  const d = report.value?.durErr
  if (d === null || d === undefined) return '—'
  const v = Math.round(d)
  return (v > 0 ? '+' : '') + v
})

/** 跟练和复现都做完时，给一条变化 */
const compareText = computed(() => {
  const g = guidedReport.value
  const s = report.value
  if (!g || !s || g === s) return ''
  const d = Math.round(s.meanAbs) - Math.round(g.meanAbs)
  if (Math.abs(d) <= 12) return '和刚才跟练时差不多'
  return d < 0 ? `比跟练时更稳了 ${Math.abs(d)} 毫秒` : `比跟练时散了 ${d} 毫秒`
})

const runningText = computed(() => {
  if (phase.value === 'demo') return '先听一遍，数着拍子'
  if (phase.value === 'guided') return '跟着亮的方块弹，空着的地方不用点'
  if (phase.value === 'solo') return '凭记忆弹，不用管准不准'
  return ''
})

/** 逐音结果的四个档位怎么显示 */
function gradeText(g: Grade): string {
  return g === 'perfect' ? '准' : g === 'early' ? '早' : g === 'late' ? '晚' : '漏'
}

function gradeMark(g: Grade): string {
  return g === 'perfect' ? '✓' : g === 'early' ? '←' : g === 'late' ? '→' : '×'
}

function gradeClass(g: Grade): string {
  return 'g-' + g
}

function signed(v: number | null): string {
  if (v === null) return '—'
  const r = Math.round(v)
  return (r > 0 ? '+' : '') + r
}

/** 结果页一句话：准几个、早几个、晚几个、漏几个 */
const gradeSummary = computed(() => {
  const r = report.value
  if (!r) return ''
  const counts: Record<Grade, number> = { perfect: 0, early: 0, late: 0, miss: 0 }
  r.grades.forEach((g) => (counts[g] += 1))
  return `准确 ${counts.perfect} 个 · 偏早 ${counts.early} 个 · 偏晚 ${counts.late} 个 · 漏掉 ${counts.miss} 个`
})

const precisionLabel = computed(
  () => PRECISIONS.find((p) => p.id === precision.value)?.label ?? '标准',
)

/** 结果卡的抬头：说明这一轮是整课还是中途某一段 */
const resultTitle = computed(() => {
  const what = report.value === guidedReport.value ? '跟提示这一遍' : '不看提示这一遍'
  return fromNote.value > 0 ? `${what}（从第 ${fromNote.value + 1} 个音起）` : what
})

/** 结果卡角上贴哪一张，是这一轮的情绪，不是分数 */
const missCount = computed(() => report.value?.grades.filter((g) => g === 'miss').length ?? 0)
const resultSticker = computed(() => {
  if (hitPct.value >= 95 && missCount.value === 0) return thumbSticker
  if (hitPct.value >= 70) return checkSticker
  return crossSticker
})
const resultStickerAlt = computed(() =>
  resultSticker.value === thumbSticker ? '贴纸：比个赞' : resultSticker.value === checkSticker ? '贴纸：对上勾' : '贴纸：再来一次',
)

function noteStyle(n: RhythmNote) {
  return {
    left: ((LEAD_BEATS + n.b) / totalBeats.value) * 100 + '%',
    width: (n.d / totalBeats.value) * 100 + '%',
  }
}

/** 这一课已经练过几轮 = 本地存了几条；刷新页面也要接着往下数，别把编号冲回 1 */
function attemptSeed(): number {
  return loadLearns().filter((r) => r.lesson === lesson.value.id).length + 1
}

function reset() {
  session.stop()
  window.clearTimeout(flashTimer)
  pressing.value = false
  holding.value = false
  flashing.value = false
  litFlags.value = lesson.value.notes.map(() => false)
  nowBeat.value = 0
  report.value = null
  guidedReport.value = null
  pickNote.value = null
  lastRecId.value = ''
  attempt.value = attemptSeed()
  phase.value = 'idle'
}

async function start(mode: 'demo' | 'guided' | 'solo') {
  window.clearTimeout(flashTimer)
  pressing.value = false
  holding.value = false
  flashing.value = false
  litFlags.value = lesson.value.notes.map(() => false)
  report.value = null
  pickNote.value = null
  phase.value = mode
  try {
    await session.play(mode)
  } catch {
    phase.value = 'idle'
    say('这台电脑没让放声音。先看看系统音量，或者换个浏览器再试。')
  }
}

function finish(mode: 'guided' | 'solo') {
  const raw = session.getEvents()
  const r = evaluate(raw, lesson.value, mode, precision.value)
  report.value = r
  if (mode === 'guided') guidedReport.value = r

  const rec = buildRecord(
    lesson.value,
    mode,
    attempt.value,
    r,
    raw.map((e, i) => ({
      b: 0,
      t: Math.round(e.t),
      d: Math.round(e.d),
      hit: r.marks[i] ? 1 : 0,
      ti: null,
    })),
    fromNote.value,
  )
  saveLearn(rec)
  lastRecId.value = rec.id
  attempt.value += 1
  pickNote.value = null
  phase.value = 'done'
}

/**
 * 从第 i 个目标音开始重练：截出后面一段，先听一遍这段。
 * 正在弹的时候不响应（避免手指划过时间轴就把这一轮掐了）。
 */
function startFromNote(i: number) {
  if (phase.value !== 'idle' && phase.value !== 'ready' && phase.value !== 'stopped' && phase.value !== 'done') return
  fromNote.value = i > 0 ? i : 0
  session.setLesson(lesson.value)
  reset()
  start('demo')
}

function onDown(stamp?: number) {
  const ev = session.down(stamp)
  if (!ev) return

  // 只有跟练能当场知道对不对（目标就在眼前）；复现要等整段结束做平移才判
  if (phase.value === 'guided') {
    // 离这一刻最近、且还没亮的那个目标才算对上——不能因为顺序靠前就点亮远处的那块
    const pick = matchTarget(
      lesson.value.notes,
      litFlags.value,
      ev.t,
      spb.value * 1000,
      windows.value.hitMs,
    )
    if (pick >= 0) litFlags.value[pick] = true
  }
}

function onUp(stamp?: number) {
  session.up(stamp)
}

function stopRun() {
  if (phase.value === 'idle' || phase.value === 'done' || phase.value === 'ready' || phase.value === 'stopped') return
  reset()
  phase.value = 'stopped'
  say('停下了，这一遍不记。')
}

function onKeyDown(e: KeyboardEvent) {
  if (e.code === 'Escape') {
    if (pickNote.value !== null) {
      pickNote.value = null
      return
    }
    stopRun()
    return
  }
  if (e.code !== 'Space') return
  e.preventDefault()
  if (e.repeat) return
  onDown(e.timeStamp)
}

function onKeyUp(e: KeyboardEvent) {
  if (e.code !== 'Space') return
  e.preventDefault()
  onUp(e.timeStamp)
}

function pickLesson(id: string) {
  if (id === lesson.value.id) return
  reset()
  router.replace(`/learn/${id}`)
}

function goNext() {
  const n = nextLesson(lesson.value.id)
  const target = n ? n.id : LESSONS[0].id
  reset()
  router.replace(`/learn/${target}`)
}

watch(
  () => route.params.id,
  (id) => {
    const want = String(id || '')
    base.value = getLesson(want)
    if (want && !LESSONS.some((l) => l.id === want)) say('没有这一课，先按第一节练。')
    fromNote.value = 0
    session.setLesson(lesson.value)
    reset()
  },
)

onMounted(() => {
  litFlags.value = lesson.value.notes.map(() => false)
  attempt.value = attemptSeed()
  if (route.params.id && !LESSONS.some((l) => l.id === String(route.params.id))) {
    say('没有这一课，先按第一节练。')
  }
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
})

onBeforeUnmount(() => {
  session.stop()
  window.clearTimeout(flashTimer)
  window.clearTimeout(noticeTimer)
  document.title = 'BubbleMusic · 听四拍，按回来'
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
})
</script>

<template>
  <main class="learn" :class="{ 'is-done': phase === 'done' }">
    <header class="bar">
      <router-link to="/" class="back" aria-label="返回首页">←</router-link>
      <div class="ttl">
        <div class="ttl-line">
          <b>{{ lesson.title }}</b>
          <span class="lv mono">{{ lesson.bpm }} BPM</span>
        </div>
        <p v-if="fromNote > 0" class="ttl-sub from">
          只从第 {{ fromNote + 1 }} 个音开始 ·
          <button class="from-reset" @click="startFromNote(0)">回到整段</button>
        </p>
      </div>
    </header>

    <aside class="rail">
      <nav class="chips" aria-label="课程目录">
        <p class="rail-kicker">课程目录</p>
        <button
          v-for="(l, i) in LESSONS"
          :key="l.id"
          class="chip"
          :class="{ on: l.id === lesson.id }"
          @click="pickLesson(l.id)"
        >
          <span class="chip-no mono">0{{ i + 1 }}</span>
          <span class="chip-title">{{ l.title }}</span>
          <span class="chip-bpm mono">{{ l.bpm }} BPM</span>
        </button>
      </nav>

      <div class="side-note">
        <div class="sn-head">
          <p class="rail-kicker">
            <span class="rail-q">?</span>
            怎么弹
          </p>
          <img class="sn-sticker" :src="bulbSticker" alt="贴纸：小提示" />
        </div>
        <p class="sn-line">点泡泡，或者按<b>空格键</b></p>
        <p class="sn-line">短音轻点一下，长音按住不放</p>
        <p class="sn-line">先听，再跟练，最后不看提示</p>

        <div class="sn-sep"></div>
        <p class="rail-kicker">判定宽容度</p>
        <div class="prec" role="group" aria-label="判定宽容度">
          <button
            v-for="p in PRECISIONS"
            :key="p.id"
            class="prec-btn"
            :class="{ on: p.id === precision }"
            :aria-pressed="p.id === precision"
            @click="setPrecision(p.id)"
          >
            {{ p.label }}
            <small class="mono">{{ p.hitMs }}ms</small>
          </button>
        </div>
      </div>
    </aside>

    <section class="stage">
      <div v-if="phase !== 'solo'" class="timeline">
        <div class="track">
          <div class="lane"></div>
          <div class="lead-zone" :style="{ width: leadPct + '%' }">
            <span class="lead-tag mono">{{
              fromNote > 0 ? `从第 ${fromNote + 1} 个音起` : `预备 ${LEAD_BEATS} 拍`
            }}</span>
          </div>
          <div
            v-for="(n, i) in lesson.notes"
            :key="i"
            class="note"
            :class="[
              { hit: litFlags[i], active: activeIndex === i, long: n.d >= 1.5, tap: phase === 'idle' || phase === 'stopped' || phase === 'done' },
              phase === 'done' && report ? gradeClass(report.grades[i]) : '',
            ]"
            :style="noteStyle(n)"
            :title="phase === 'idle' || phase === 'stopped' || phase === 'done' ? `点一下，从第 ${i + 1} 个音开始练` : ''"
            @click="startFromNote(i)"
          >
            <span class="note-no mono">{{ fromNote + i + 1 }}</span>
          </div>
          <div class="head" :style="{ left: headPct + '%' }"></div>
        </div>
      </div>

      <div v-else class="solo-hint">
        <p>时间轴收起来了，凭刚才的记忆弹</p>
      </div>

      <div
        v-if="phase !== 'done'"
        class="pad"
        @pointerdown.prevent="onDown($event.timeStamp)"
        @pointerup="onUp($event.timeStamp)"
        @pointercancel="onUp($event.timeStamp)"
      >
        <div class="bubble-wrap">
          <span class="orbit orbit-a"></span>
          <span class="orbit orbit-b"></span>
          <div class="bubble" :class="{ press: pressing, hold: holding, flash: flashing }">
            <span class="sheen"></span>
            <span class="ring"></span>
            <span v-if="counting" class="count serif">{{ countNum }}</span>
            <span v-else class="bubble-tip" :class="{ 'tip-idle': phase === 'idle' }">
              <template v-if="phase === 'idle'">点一下＝一个音<br />按住＝长音</template>
              <template v-else-if="phase === 'demo'">先听，别急着弹</template>
              <template v-else-if="phase === 'ready'">照刚才听到的弹</template>
              <template v-else-if="phase === 'guided'">跟着亮的方块弹</template>
              <template v-else-if="phase === 'solo'">凭记忆弹</template>
              <template v-else-if="phase === 'stopped'">停下后选一个</template>
              <template v-else>这一遍弹完了</template>
            </span>
          </div>
          <template v-if="phase === 'idle'">
            <img class="hint-sticker" :src="bulbSticker" alt="" aria-hidden="true" />
          </template>
        </div>
      </div>

      <div v-if="phase === 'done' && report" class="result">
        <img class="result-sticker" :src="resultSticker" :alt="resultStickerAlt" />

        <div class="r-head">
          <p class="r-title serif">{{ resultTitle }}</p>
          <span class="r-tag mono">{{ precisionLabel }}</span>
        </div>

        <div class="r-stats">
          <div class="stat">
            <b class="serif">{{ hitPct }}<i>%</i></b>
            <span>对上</span>
          </div>
          <div class="stat">
            <b class="serif">{{ Math.round(report.meanAbs) }}<i>ms</i></b>
            <span>平均偏差</span>
          </div>
          <div class="stat">
            <b class="serif">{{ report.durErr !== null ? durText : report.total }}<i>{{ report.durErr !== null ? 'ms' : '个音' }}</i></b>
            <span>{{ report.durErr !== null ? '长音误差' : '这一段' }}</span>
          </div>
        </div>

        <!-- 逐音对照：哪一拍早了、哪一拍晚了、哪一拍没弹，一眼看到具体位置。
             点一格只是选中，确认后才从那一拍重练——免得连点时手滑把这一遍丢掉 -->
        <div class="r-grid">
          <button
            v-for="(g, i) in report.grades"
            :key="i"
            class="r-cell"
            :class="[gradeClass(g), { sel: pickNote === i }]"
            :title="`第 ${fromNote + i + 1} 个音：${gradeText(g)}${pickNote === i ? '。再按“重练这一段”就从这里开始' : '。点一下先选中'}`"
            :aria-pressed="pickNote === i"
            @click="pickAt(i)"
          >
            <b>{{ gradeMark(g) }}</b>
            <span class="r-cell-err mono">{{ signed(report.errs[i]) }}</span>
            <span class="r-cell-no mono">{{ fromNote + i + 1 }}</span>
          </button>
        </div>
        <p class="r-sum">{{ gradeSummary }}</p>
        <p v-if="pickNote !== null" class="r-tip">
          选了第 {{ fromNote + pickNote + 1 }} 个音
          <button class="r-go" @click="startFromNote(fromNote + pickNote)">重练这一段</button>
          <button class="r-cancel" @click="pickNote = null">算了</button>
        </p>

        <p class="r-comment serif">{{ report.comment }}</p>
        <p v-if="compareText" class="r-compare">{{ compareText }}</p>
        <RatingPrompt
          v-if="lastRecId"
          :key="lastRecId"
          :rec-id="lastRecId"
          :solo="report !== guidedReport"
        />
      </div>

      <footer class="acts">
      <template v-if="phase === 'idle'">
        <button class="btn primary" @click="start('demo')">先听一遍</button>
      </template>

      <template v-else-if="phase === 'ready' || phase === 'stopped'">
        <button class="btn ghost" @click="start('demo')">再听一遍</button>
        <button class="btn primary" @click="start('guided')">跟着提示弹</button>
        <button class="btn ghost" @click="start('solo')">不看提示弹</button>
      </template>

      <template v-else-if="phase === 'done'">
        <button v-if="fromNote > 0" class="btn ghost" @click="startFromNote(0)">整段重来</button>
        <template v-if="report === guidedReport">
          <button class="btn ghost" @click="start('demo')">再听一遍</button>
          <button class="btn ghost" @click="start('guided')">跟着提示弹</button>
          <button class="btn primary" @click="start('solo')">不看提示弹</button>
        </template>
        <template v-else>
          <button class="btn ghost" @click="start('guided')">跟着提示弹</button>
          <button class="btn ghost" @click="start('solo')">不看提示弹</button>
          <button class="btn primary" @click="goNext">下一课</button>
        </template>
      </template>

      <template v-else>
        <p class="running">
          {{ runningText }}
          <button class="stop-link" type="button" @click="stopRun">停一下（Esc）</button>
        </p>
      </template>
      </footer>

      <p class="m-note">按错了也没关系 · 一轮只记一句反馈</p>
    </section>

    <p v-if="notice" class="toast" role="status">{{ notice }}</p>
  </main>
</template>

<style scoped src="./learn.css"></style>
