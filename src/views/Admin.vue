<script setup lang="ts">
/**
 * 管理报告页：口令由用户输入并只放在请求体，不进前端构建产物。
 * 提供汇总、筛选、明细分页和 CSV 导出。
 */
import { onMounted, ref } from 'vue'
import {
  adminApi, adminAvailable, getAdminToken, setAdminToken,
  type RoundRow, type Summary,
} from '../data/adminApi'

const token = ref(getAdminToken())
const authed = ref(!!token.value)
const error = ref('')
const loading = ref(false)
const summary = ref<Summary | null>(null)
const rows = ref<RoundRow[]>([])
const page = ref(0)
const size = 50
const range = ref('')
const filters = ref({ pid: '', lesson: '', level: '', version: '', quick: '' })

const levelNames: Record<number, string> = { 1: '跟上节拍', 2: '认识时值', 3: '听音复现', 4: '拓展' }

async function auth() {
  error.value = ''
  setAdminToken(token.value.trim())
  authed.value = false
  await load()
}

async function load() {
  if (!token.value.trim()) { error.value = '请输入管理口令'; return }
  loading.value = true
  error.value = ''
  try {
    const [s, r] = await Promise.all([
      adminApi.summary(),
      adminApi.rounds(page.value, size, filters.value),
    ])
    summary.value = s
    rows.value = r.rows
    range.value = r.range || ''
    authed.value = true
  } catch (e) {
    error.value = (e as Error).message === 'unauthorized' ? '口令不正确' : (e as Error).message
    authed.value = false
  } finally {
    loading.value = false
  }
}

function applyFilters() { page.value = 0; load() }
function prev() { if (page.value > 0) { page.value--; load() } }
function next() { if (rows.value.length === size) { page.value++; load() } }

async function exportCsv() {
  error.value = ''
  try {
    const res = await fetch(adminApi.exportUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(adminApi.exportFields(filters.value)),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    const d = new Date()
    a.download = `bubblemusic-rounds-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.csv`
    a.click()
    URL.revokeObjectURL(url)
  } catch (e) { error.value = (e as Error).message }
}

function logout() { setAdminToken(''); token.value = ''; authed.value = false; summary.value = null; rows.value = [] }
function fmtTime(ms: number) {
  const d = new Date(ms)
  return Number.isNaN(d.getTime()) ? '' : `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
function pct(v: number | null) { return v == null ? '—' : Math.round(v * 100) + '%' }
function ms(v: number | null) { return v == null ? '—' : Math.round(v) + 'ms' }

onMounted(() => { document.title = '管理报告 · BubbleMusic' })
</script>

<template>
  <main class="admin">
    <header>
      <router-link to="/">← 首页</router-link>
      <b>管理报告</b>
      <button v-if="authed" class="tiny" @click="logout">退出</button>
    </header>

    <section v-if="!authed" class="gate">
      <p class="serif">输入管理口令查看汇总数据</p>
      <input v-model="token" type="password" placeholder="管理口令" @keyup.enter="auth" />
      <button class="primary" :disabled="loading" @click="auth">{{ loading ? '验证中…' : '进入' }}</button>
      <p v-if="error" class="err">{{ error }}</p>
      <p class="hint">未配置后端时不可用。口令只保存在本次会话，不会写入网页文件。</p>
    </section>

    <template v-else>
      <p v-if="!adminAvailable" class="err">当前构建未配置 API 地址。</p>

      <section v-if="summary" class="cards">
        <div class="card"><b>{{ summary.participants }}</b><span>参与者</span></div>
        <div class="card"><b>{{ summary.rounds }}</b><span>练习轮次</span></div>
        <div class="card"><b>{{ pct(summary.avgCorrectRate) }}</b><span>平均正确率</span></div>
        <div class="card"><b>{{ ms(summary.avgMeanAbs) }}</b><span>平均偏差</span></div>
        <div class="card"><b>{{ summary.avgDifficulty ?? '—' }}</b><span>感知难度</span></div>
        <div class="card"><b>{{ summary.avgHintHelpful ?? '—' }}</b><span>提示帮助</span></div>
      </section>

      <section v-if="summary && summary.byLevel" class="levels">
        <span v-for="(v, k) in summary.byLevel" :key="k" class="lv">
          {{ levelNames[Number(k)] || '第' + k + '层' }} · {{ v.rounds }} 轮 · {{ pct(v.avgCorrectRate) }}
        </span>
      </section>

      <section class="filters">
        <input v-model="filters.pid" placeholder="参与者 pid" />
        <input v-model="filters.lesson" placeholder="课程 L1/L2" />
        <select v-model="filters.level"><option value="">全部层级</option><option value="1">第一层</option><option value="2">第二层</option><option value="3">第三层</option></select>
        <select v-model="filters.quick"><option value="">全部</option><option value="1">仅快速体验</option><option value="0">非快速体验</option></select>
        <button class="primary" @click="applyFilters">筛选</button>
        <button @click="exportCsv">导出 CSV ↓</button>
      </section>

      <p v-if="error" class="err">{{ error }}</p>

      <section class="table-wrap">
        <table>
          <thead><tr><th>时间</th><th>参与者</th><th>课程</th><th>正确率</th><th>偏差</th><th>多按</th><th>经验</th><th>设备</th></tr></thead>
          <tbody>
            <tr v-for="r in rows" :key="r.id">
              <td class="mono">{{ fmtTime(r.at) }}</td>
              <td class="mono">{{ r.pid }}</td>
              <td>{{ r.lesson }}<small v-if="r.step_id"> · {{ r.step_id }}</small></td>
              <td>{{ pct(r.correct_rate) }}</td>
              <td>{{ ms(r.mean_abs) }}</td>
              <td>{{ r.extras }}</td>
              <td>{{ r.experience }}</td>
              <td>{{ r.device_type }}</td>
            </tr>
          </tbody>
        </table>
        <p v-if="rows.length === 0" class="empty">当前筛选没有记录。</p>
      </section>

      <div class="pager">
        <button :disabled="page === 0" @click="prev">上一页</button>
        <span class="mono">第 {{ page + 1 }} 页</span>
        <button :disabled="rows.length < size" @click="next">下一页</button>
        <span v-if="range" class="mono range">{{ range }}</span>
      </div>
    </template>
  </main>
</template>

<style scoped>
.admin{max-width:1180px;margin:auto;padding:24px clamp(16px,4vw,48px) 60px;color:var(--ink-soft)}
header{display:flex;align-items:center;gap:18px;border-bottom:1px solid var(--line);padding-bottom:16px;margin-bottom:24px;font-size:14px;color:var(--muted)}
header b{font:400 22px var(--font-serif);color:var(--ink)}
header a:hover{color:var(--clay)}
.tiny{margin-left:auto;font:inherit;font-size:13px;background:none;border:1px solid var(--line);border-radius:20px;padding:5px 14px;cursor:pointer;color:var(--muted)}
.gate{max-width:380px;margin:10vh auto;text-align:center;display:flex;flex-direction:column;gap:14px}
.gate p.serif{font-size:24px;color:var(--ink);margin:0}
.gate input,.filters input,.filters select{font:inherit;font-size:14px;padding:10px 14px;border:1px solid var(--line-strong);border-radius:12px;background:var(--surface);color:var(--ink)}
.gate button,.filters button{font:inherit;font-size:14px;padding:10px 20px;border-radius:22px;border:1px solid var(--line-strong);background:var(--surface);cursor:pointer;color:var(--ink-soft)}
.primary{background:var(--clay)!important;color:#fdf7ee!important;border-color:var(--clay)!important}
.primary:disabled{opacity:.6;cursor:wait}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px;margin-bottom:16px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:18px;padding:18px;text-align:center}
.card b{display:block;font:400 30px var(--font-serif);color:var(--clay)}
.card span{font-size:13px;color:var(--muted)}
.levels{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:20px}
.lv{font-size:13px;background:var(--clay-wash);color:var(--clay);padding:6px 12px;border-radius:20px}
.filters{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px}
.table-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:16px}
table{width:100%;border-collapse:collapse;font-size:13.5px}
th,td{text-align:left;padding:11px 14px;border-bottom:1px solid var(--line);white-space:nowrap}
th{font-size:12px;color:var(--faint);letter-spacing:.04em;background:var(--surface)}
td small{color:var(--faint)}
tr:last-child td{border-bottom:0}
.mono{font-family:var(--font-mono);font-size:12.5px}
.pager{display:flex;align-items:center;gap:14px;margin-top:18px;font-size:13px;color:var(--muted)}
.pager button{padding:7px 18px;border:1px solid var(--line-strong);border-radius:20px;background:transparent;color:var(--ink-soft);font:inherit;font-size:13px;cursor:pointer}
.pager button:disabled{opacity:.4;cursor:not-allowed}
.range{margin-left:auto}
.err{color:#b23;background:#fff0f0;padding:10px 14px;border-radius:12px;font-size:13.5px}
.hint{font-size:12.5px;color:var(--faint);line-height:1.6}
.empty{text-align:center;padding:30px;color:var(--muted)}
</style>
