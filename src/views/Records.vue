<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { learnCsvSection, loadLearns, participantId, learnBatch, progressByStep, correctRate, stepId, type LearnRecord } from '../data/rhythmLog'
import { syncStatus, retryFailed, enqueueRecords, uploadEnabled, type SyncStatus } from '../data/sync'
import waveSticker from '../assets/stickers/wave.webp'
import { quickReports, phaseNames } from '../core/quick'

/**
 * 练习记录页。
 *
 * 只做三件事：看自己练了多少轮、每轮表现如何、把原始数据导成 CSV 交给后端/报告。
 * 时间偏差一律是「相对本轮第 0 拍的毫秒」，不是绝对时间，导出来可以直接算。
 */

const rows = computed(() => loadLearns().slice().reverse())
const total = computed(() => rows.value.length)
const reports=computed(()=>quickReports(rows.value))
const progress=computed(()=>progressByStep(rows.value))
const score=(r:LearnRecord)=>Math.round(correctRate(r)*100)+'%'
const deviation=(r:LearnRecord)=>r.hits?r.meanAbs+' ms':'—'

/** 一页十条，多了翻页 */
const PAGE_SIZE = 10
const page = ref(0)
const pageCount = computed(() => Math.max(1, Math.ceil(rows.value.length / PAGE_SIZE)))
const paged = computed(() =>
  rows.value.slice(page.value * PAGE_SIZE, (page.value + 1) * PAGE_SIZE),
)

function prevPage() {
  if (page.value > 0) page.value -= 1
}

function nextPage() {
  if (page.value < pageCount.value - 1) page.value += 1
}

const meanAbsAvg = computed(() => {
  const hits=rows.value.reduce((n,r)=>n+r.hits,0)
  return hits ? Math.round(rows.value.reduce((n,r)=>n+r.meanAbs*r.hits,0)/hits) : '—'
})

const hitAvg = computed(() => {
  if (rows.value.length === 0) return null
  const h = rows.value.reduce((a, r) => a + r.hits, 0)
  // 多按也算出手，和老记录口径一致
  const t = rows.value.reduce((a, r) => a + r.total + r.extras, 0)
  return t > 0 ? Math.round((h / t) * 100) : null
})

const pid = participantId()
const sync = ref<SyncStatus>(syncStatus())
function refreshSync() { sync.value = syncStatus() }
function doRetry() { retryFailed(); window.setTimeout(refreshSync, 600) }
const canUpload = uploadEnabled()
const syncing = ref(false)
const syncMsg = ref('')
/** 把本机历史记录整批补传到云端（后端按 id 去重，重复点不会重复入库） */
function uploadAll() {
  if (syncing.value) return
  const records = learnBatch().records as Record<string, unknown>[]
  if (records.length === 0) { syncMsg.value = '本机还没有记录'; return }
  enqueueRecords(records)
  syncing.value = true
  syncMsg.value = '正在上传…'
  // 轮询队列直到清空或失败，给出可见反馈
  const until = Date.now() + 12000
  const tick = window.setInterval(() => {
    refreshSync()
    const done = sync.value.pending === 0 && sync.value.failed === 0
    if (done || Date.now() > until) {
      window.clearInterval(tick)
      syncing.value = false
      syncMsg.value = done ? '已同步到云端' : '部分待传，联网后会自动重试'
      refreshSync()
    }
  }, 600)
}

onMounted(() => {
  document.title = '练习记录 — BubbleMusic'
  refreshSync()
  window.addEventListener('online', refreshSync)
})
onBeforeUnmount(() => {
  window.removeEventListener('online', refreshSync)
})
onBeforeUnmount(() => {
  document.title = 'BubbleMusic · 听四拍，按回来'
})

function hitPct(r: { hits: number; total: number; extras: number }): number {
  const presses = r.total + r.extras
  return presses > 0 ? Math.round((r.hits / presses) * 100) : 0
}

function modeLabel(mode: string): string {
  return mode === 'guided' ? '跟提示' : '不看提示'
}

/** 记录里存的是档位 id；老数据没有这个字段，按标准档显示 */
function precisionLabel(p?: string): string {
  if (p === 'relaxed') return '宽松'
  if (p === 'strict') return '严格'
  return '标准'
}

function gradeName(g: string): string {
  return g === 'P' ? '准' : g === 'E' ? '早' : g === 'L' ? '晚' : '漏'
}

function formatDate(ms: number): string {
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return ''
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const mi = String(d.getMinutes()).padStart(2, '0')
  return `${mm}-${dd} ${hh}:${mi}`
}

function download(format:'csv'|'json') {
  const blob = format==='csv'
    ? new Blob(['\uFEFF' + learnCsvSection()], { type: 'text/csv;charset=utf-8' })
    : new Blob([JSON.stringify(learnBatch(),null,2)],{type:'application/json'})
  const url = URL.createObjectURL(blob)
  const d = new Date()
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(
    d.getDate(),
  ).padStart(2, '0')}`
  const a = document.createElement('a')
  a.href = url
  a.download = `bubblemusic-${pid}-${stamp}.${format}`
  a.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <main class="records">
    <header class="top">
      <router-link class="back" to="/">← 首页</router-link>
      <span class="pid mono">参与者 {{ pid }}</span>
    </header>

    <section class="head">
      <h1 class="page-title">练习记录</h1>

      <div v-if="total > 0" class="head-right">
        <div class="downloads">
          <button class="export-btn" @click="download('csv')">导出 CSV <span>↓</span></button>
          <button class="export-btn" @click="download('json')">导出 JSON <span>↓</span></button>
        </div>

        <div class="figures">
          <div class="fig">
            <b class="serif">{{ total }}</b>
            <span>轮练习</span>
          </div>
          <div class="fig">
            <b class="serif">{{ hitAvg }}<i>%</i></b>
            <span>起拍命中率</span>
          </div>
          <div class="fig">
            <b class="serif">{{ meanAbsAvg }}<i>ms</i></b>
            <span>平均偏差</span>
          </div>
        </div>
      </div>
    </section>

    <section v-if="sync.enabled" class="sync-bar" role="status">
      <span v-if="sync.pending > 0" class="sync-pending">{{ sync.pending }} 轮待上传，联网后会自动同步</span>
      <span v-else-if="sync.failed > 0" class="sync-failed">{{ sync.failed }} 轮上传失败，已保留在本机</span>
      <span v-else class="sync-ok">云端同步已开启</span>
      <button v-if="sync.failed > 0" class="sync-retry" @click="doRetry">重试</button>
      <button v-if="canUpload && total > 0" class="sync-retry" :disabled="syncing" @click="uploadAll">
        {{ syncing ? '上传中…' : '同步本机记录' }}
      </button>
      <span v-if="syncMsg" class="sync-msg">{{ syncMsg }}</span>
    </section>

    <details v-if="reports.length" class="progress" open>
      <summary>快速体验 · 学习报告</summary>
      <div class="comparisons">
        <router-link v-for="report in reports" :key="report.id" class="comparison" :to="'/quick/report/'+report.id">
          <b>{{ formatDate(report.at) }}　前后测对比</b>查看报告 →
        </router-link>
      </div>
    </details>
    <details v-if="progress.length" class="progress" open>
      <summary>小节进步 · 首次与最近一次</summary>
      <p>只比较相同条件下的整段练习。正确率计入多按，第二、三单元还看音的长短。偏差只统计命中的音。</p>
      <div class="comparisons">
        <div v-for="{first,last,count} in progress" :key="last.id" class="comparison">
          <b>{{ stepId(last) }}　{{ last.title }}</b>
          <span>{{ count }} 轮 · {{ last.bpm }} BPM · {{ precisionLabel(last.precision) }}</span>
          <span>正确率　{{ score(first) }}<template v-if="count>1"> → {{ score(last) }}</template></span>
          <span>偏差　{{ deviation(first) }}<template v-if="count>1"> → {{ deviation(last) }}</template></span>
          <small v-if="count===1">再练一轮可对比</small>
        </div>
      </div>
    </details>
    <section v-if="total > 0" class="sheet">
      <div class="sheet-head">
        <span>课程</span>
        <span>时间</span>
        <span>判定</span>
        <span>逐音</span>
        <span>对上</span>
        <span>偏差</span>
        <span>方式</span>
      </div>

      <ul class="list">
        <li v-for="(r, i) in paged" :key="r.id" class="item" :style="{ '--i': i }">
          <div class="col-lesson">
            <p class="item-title">
              <span class="mono lesson-id">{{ r.lesson }}</span>
              <b class="serif">{{ r.quickPhase?phaseNames[r.quickPhase]+' · ':'' }}{{ r.title }}</b>
            </p>
          </div>

          <div class="col-time mono">{{ formatDate(r.at) }}</div>

          <div class="col-prec">
            <span class="tag">{{ precisionLabel(r.precision) }}</span>
          </div>

          <div class="col-mini">
            <span v-if="r.grades" class="mini" :title="'逐音判定：P 准 / E 早 / L 晚 / M 漏'">
              <i
                v-for="(g, gi) in r.grades.split('')"
                :key="gi"
                :class="'m-' + g"
                :title="`第 ${gi + 1} 个音：${gradeName(g)}`"
              ></i>
            </span>
            <span v-else class="mini-empty">—</span>
          </div>

          <div class="col-hit serif">{{ hitPct(r) }}<i>%</i></div>

          <div class="col-dev">
            <span class="mono dev">{{ deviation(r) }}</span>
            <span v-if="r.extras > 0" class="extra mono">+{{ r.extras }} 多按</span>
            <span v-if="r.durationHits !== undefined" class="extra mono">时值 {{ r.durationHits }}/{{ r.total }}</span>
            <span v-else-if="r.durErr !== null" class="extra mono">长音 {{ r.durErr }}ms</span>
          </div>

          <div class="col-mode">
            <template v-if="r.exercise">{{ {warmup:'慢速跟练',full:'整段',support:'慢速带练',listen:'听声带练',recheck:'整段复测'}[r.exercise] }} &middot; </template>{{ modeLabel(r.mode) }} · 第 {{ r.attempt }} 遍 · {{ r.bpm }} BPM<template
              v-if="r.from > 0"
            >
              · 从第 {{ r.from + 1 }} 个音起</template
            >
          </div>
        </li>
      </ul>

      <div v-if="pageCount > 1" class="pager">
        <button type="button" class="pager-btn" :disabled="page === 0" @click="prevPage">
          上一页
        </button>
        <span class="pager-info mono">{{ page + 1 }} / {{ pageCount }}</span>
        <button
          type="button"
          class="pager-btn"
          :disabled="page >= pageCount - 1"
          @click="nextPage"
        >
          下一页
        </button>
      </div>
    </section>

    <section v-else class="empty">
      <img class="empty-sticker" :src="waveSticker" alt="贴纸：招手" />
      <p class="empty-title serif">还没有第一轮。</p>
      <p class="empty-sub">去上一节课，这里就会存下第一条记录，以后每一遍都能翻回来。</p>
      <router-link class="start" to="/learn/L1">去练第一课 →</router-link>
    </section>

    <footer class="foot">
      <span class="mono">BubbleMusic · 本机数据</span>
      <router-link to="/">回到首页</router-link>
    </footer>
  </main>
</template>

<style scoped>
.downloads,.comparison{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.sync-bar{display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:11px 16px;margin-bottom:18px;border-radius:14px;border:1px solid var(--line);background:var(--surface);font-size:13px;color:var(--muted)}
.sync-pending::before{content:'◌';margin-right:7px;color:var(--clay)}
.sync-failed::before{content:'!';margin-right:4px;color:var(--clay);font-weight:700}
.sync-ok::before{content:'✓';margin-right:7px;color:var(--sage)}
.sync-retry{margin-left:auto;padding:5px 14px;border:1px solid var(--line-strong);border-radius:var(--r-pill);background:transparent;color:var(--clay);font:inherit;font-size:13px;cursor:pointer}
.sync-retry:disabled{opacity:.5;cursor:default}
.sync-msg{color:var(--muted);font-size:12.5px}
.progress{margin:0 0 24px;padding:18px;background:var(--surface);border-radius:18px;border:1px solid var(--line)}
.progress summary{cursor:pointer;font-size:18px;color:var(--ink)}
.progress p,.comparison small{font-size:13px;color:var(--muted)}
.progress p{margin:10px 0}
.comparisons{max-height:240px;overflow:auto}
.comparison{font-size:14px;padding:12px 0;border-top:1px solid var(--line);color:var(--ink-soft)}
.comparison b{flex:1 0 220px;font-weight:500}
.comparison span{min-width:174px}
.comparison small{color:var(--clay)}
.records {
  min-height: 100vh;
  max-width: 1340px;
  margin: 0 auto;
  padding: 0 clamp(20px, 4vw, 64px) 48px;
  background: transparent;
}

.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 26px 0 20px;
  border-bottom: 1px solid var(--line);
}
.back {
  font-size: 14.5px;
  color: var(--muted);
  transition: color 0.2s;
}
.back:hover {
  color: var(--clay);
}
.pid {
  font-size: 13px;
  letter-spacing: 0.02em;
  color: var(--faint);
}

.head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 32px;
  padding: 20px 0 18px;
}
.page-title {
  margin: 0;
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: clamp(30px, 3.2vw, 44px);
  line-height: 1.1;
  letter-spacing: 0.01em;
  color: var(--ink);
}

.head-right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 16px;
}

.figures {
  display: flex;
  gap: 34px;
  padding-bottom: 6px;
}
.fig {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 76px;
}
.fig b {
  font-size: clamp(30px, 3vw, 42px);
  font-weight: 400;
  line-height: 1.05;
  color: var(--ink);
}
.fig i {
  font-style: normal;
  font-size: 13px;
  margin-left: 2px;
  color: var(--muted);
}
.fig span {
  font-size: 13.5px;
  letter-spacing: 0.03em;
  color: var(--faint);
}

/* 表 */
.sheet {
  border-top: 1px solid var(--line-strong);
}
.sheet-head,
.item {
  display: grid;
  grid-template-columns: 1.1fr 1.1fr 0.8fr 1.25fr 0.8fr 1fr 1.5fr;
  align-items: center;
  gap: 16px;
  text-align: center;
}
.sheet-head {
  padding: 12px 6px;
  font-size: 12.5px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--faint);
  border-bottom: 1px solid var(--line);
}

.list {
  list-style: none;
}
.item {
  padding: 18px 6px;
  border-bottom: 1px solid var(--line);
  transition: background 0.28s var(--ease);
}
.item:hover {
  background: linear-gradient(90deg, rgba(255, 253, 248, 0.92), rgba(255, 253, 248, 0));
}
.item-title {
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 10px;
  flex-wrap: wrap;
}
.lesson-id {
  font-size: 12px;
  letter-spacing: 0.06em;
  color: var(--faint);
}
.item-title b {
  font-size: 21px;
  font-weight: 400;
  color: var(--ink);
}
.item-meta {
  margin-top: 4px;
  font-size: 13.5px;
  color: var(--muted);
  letter-spacing: 0.01em;
}
.col-time {
  font-size: 13px;
  color: var(--muted);
}
.tag {
  display: inline-block;
  font-size: 12.5px;
  color: var(--muted);
  border: 1px solid var(--line);
  border-radius: var(--r-pill);
  padding: 2px 9px;
  background: rgba(255, 253, 248, 0.7);
}
.mini {
  display: flex;
  gap: 3px;
  flex-wrap: wrap;
  justify-content: center;
}
.mini i {
  width: 8px;
  height: 18px;
  border-radius: 3px;
  background: var(--stone-wash);
}
.mini .m-P {
  background: var(--sage);
}
.mini .m-E {
  background: #6f8a96;
}
.mini .m-L {
  background: var(--amber);
}
.mini .m-M {
  background: #cfc5b1;
}
.mini-empty {
  font-size: 12.5px;
  color: var(--faint);
}
.col-hit {
  text-align: center;
  font-size: 26px;
  line-height: 1.1;
  color: var(--ink);
}
.col-hit i {
  font-style: normal;
  font-size: 12.5px;
  color: var(--muted);
  margin-left: 2px;
}
.col-dev {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  text-align: center;
}
.col-mode {
  font-size: 13.5px;
  line-height: 1.5;
  color: var(--muted);
  letter-spacing: 0.01em;
}
.dev {
  font-size: 15px;
  color: var(--ink-soft);
}
.dev small {
  font-size: 12px;
  color: var(--faint);
  margin-left: 1px;
}
.extra {
  font-size: 12px;
  color: var(--faint);
}

/* 翻页 */
.pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 18px;
  padding: 22px 0 6px;
}
.pager-btn {
  padding: 9px 20px;
  border-radius: var(--r-pill);
  border: 1px solid var(--line-strong);
  background: var(--surface-2);
  font-size: 14px;
  color: var(--ink-soft);
  transition: all 0.22s var(--ease);
}
.pager-btn:hover:not(:disabled) {
  border-color: var(--clay);
  color: var(--clay);
}
.pager-btn:disabled {
  opacity: 0.38;
  cursor: not-allowed;
}
.pager-info {
  font-size: 13px;
  letter-spacing: 0.08em;
  color: var(--faint);
}

/* 导出 */
.export {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  margin-top: 34px;
  padding: 24px 28px;
  border-radius: var(--r-md);
  border: 1px solid var(--line);
  background: linear-gradient(120deg, rgba(255, 253, 248, 0.9), rgba(246, 236, 222, 0.65));
}
.export-title {
  font-size: 23px;
  color: var(--ink);
}
.export-note {
  margin-top: 4px;
  font-size: 13.5px;
  color: var(--muted);
}
.export-btn {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 12px 22px;
  border-radius: var(--r-pill);
  border: 1px solid var(--line-strong);
  background: var(--surface-2);
  font-size: 14.5px;
  color: var(--ink-soft);
  transition: all 0.25s var(--ease);
}
.export-btn:hover {
  background: var(--clay);
  border-color: var(--clay);
  color: #fdf7ee;
  transform: translateY(-1px);
}
.export-btn span {
  transition: transform 0.25s var(--ease);
}
.export-btn:hover span {
  transform: translateY(2px);
}

/* 空状态 */
.empty {
  margin-top: 10px;
  padding: clamp(40px, 8vh, 80px) 24px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  border-radius: var(--r-lg);
  border: 1px dashed var(--line-strong);
  background: rgba(255, 253, 248, 0.55);
}
.empty-sticker {
  width: 132px;
  transform: rotate(-5deg);
  filter: drop-shadow(0 14px 20px rgba(80, 58, 36, 0.18));
}
.empty-title {
  margin-top: 16px;
  font-size: clamp(26px, 2.6vw, 34px);
  color: var(--ink);
}
.empty-sub {
  margin-top: 8px;
  max-width: 30em;
  font-size: 16px;
  line-height: 1.85;
  color: var(--muted);
}
.start {
  margin-top: 26px;
  padding: 13px 26px;
  border-radius: var(--r-pill);
  background: var(--clay);
  color: #fdf7ee;
  font-size: 15px;
  letter-spacing: 0.03em;
  box-shadow: 0 18px 30px -20px rgba(120, 52, 28, 0.9);
  transition: transform 0.25s var(--ease), background 0.2s;
}
.start:hover {
  background: #a4482a;
  transform: translateY(-2px);
}

/* 页脚 */
.foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  margin-top: 40px;
  padding-top: 18px;
  border-top: 1px solid var(--line);
  font-size: 13px;
  color: var(--faint);
}
.foot .mono {
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
.foot a:hover {
  color: var(--clay);
}

/* 入场：一行一行往上浮，节奏轻一点 */
.item {
  animation: row 0.5s var(--ease) both;
  animation-delay: calc(min(var(--i), 12) * 40ms);
}

@keyframes row {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

/* —— 读得清：表头与行内说明抬一档 —— */
.sheet-head {
  font-size: 13.5px;
}
.item-meta {
  font-size: 14.5px;
}
.col-time {
  font-size: 14px;
}
.tag {
  font-size: 13.5px;
}
.mini-empty {
  font-size: 13px;
}
.col-hit i {
  font-size: 13px;
}
.dev small {
  font-size: 12.5px;
}
.extra {
  font-size: 13px;
}
.foot {
  font-size: 13.5px;
}
.eyebrow {
  font-size: 13px;
}

@media (max-width: 980px) {
  .head {
    flex-direction: column;
    align-items: flex-start;
    gap: 18px;
  }
  .head-right {
    align-items: flex-start;
    width: 100%;
  }
 .figures {
    gap: 26px;
  }
  .sheet-head {
    display: none;
  }
  .item {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      'lesson time'
      'mini hit'
      'dev dev'
      'mode mode';
    row-gap: 10px;
    padding: 18px 4px;
    text-align: left;
  }
  .col-lesson {
    grid-area: lesson;
  }
  .item-title {
    justify-content: flex-start;
  }
  .col-time {
    grid-area: time;
    text-align: right;
  }
  .col-prec {
    display: none;
  }
  .col-mini {
    grid-area: mini;
  }
  .col-hit {
    grid-area: hit;
    text-align: right;
  }
  .col-dev {
    grid-area: dev;
    flex-direction: row;
    align-items: baseline;
    justify-content: flex-end;
    gap: 10px;
  }
  .col-mode {
    grid-area: mode;
    text-align: left;
  }
  .mini i {
    width: 9px;
    height: 18px;
  }
  .export {
    flex-direction: column;
    align-items: flex-start;
  }
}
@media (max-width: 560px) {
  .figures {
    gap: 18px;
    flex-wrap: wrap;
  }
  .export {
    padding: 20px;
  }
  .empty-sticker {
    width: 104px;
  }
}
</style>



