<script setup lang="ts">
/**
 * 首次打开时问一次音乐学习经验，附匿名数据说明。
 * 选择存 localStorage，之后不再问；换浏览器/设备会重新问，与匿名 pid 现状一致。
 */
import { ref } from 'vue'
import {
  EXPERIENCE_OPTIONS,
  experienceChosen,
  setExperience,
  type Experience,
} from '../data/profile'

const visible = ref(!experienceChosen())
const picked = ref<Exclude<Experience, 'unknown'> | null>(null)

function choose(id: Exclude<Experience, 'unknown'>) {
  picked.value = id
}

function confirm() {
  if (!picked.value) return
  setExperience(picked.value)
  visible.value = false
}
</script>

<template>
  <div v-if="visible" class="veil" role="dialog" aria-modal="true" aria-labelledby="exp-title">
    <div class="card">
      <p class="kicker mono">开始前 · 一个匿名问题</p>
      <h2 id="exp-title" class="serif">你学过音乐吗？</h2>
      <p class="lead">这只影响分组分析，不会改变你要练的内容。</p>

      <div class="options" role="radiogroup" aria-label="音乐学习经验">
        <button
          v-for="opt in EXPERIENCE_OPTIONS"
          :key="opt.id"
          class="option"
          :class="{ on: picked === opt.id }"
          :aria-pressed="picked === opt.id"
          @click="choose(opt.id)"
        >
          <span class="dot"></span>{{ opt.label }}
        </button>
      </div>

      <p class="note">
        本页只记录匿名编号、练习操作和作答时间，用于课堂数据分析；不含姓名等身份信息，也不会对外公开个人明细。
      </p>
      <button class="confirm" :disabled="!picked" @click="confirm">开始练习</button>
    </div>
  </div>
</template>

<style scoped>
.veil{position:fixed;inset:0;z-index:60;display:grid;place-items:center;padding:20px;background:rgba(40,28,18,.42)}
.card{width:min(100%,430px);background:var(--surface,#fdf7ee);border:1px solid var(--line);border-radius:22px;padding:28px;box-shadow:0 24px 60px -30px rgba(60,40,20,.6)}
.kicker{font-size:12px;letter-spacing:.12em;color:var(--clay);margin:0 0 8px}
h2{font-size:27px;font-weight:400;color:var(--ink);margin:0 0 6px}
.lead{font-size:14px;color:var(--muted);margin:0 0 20px}
.options{display:flex;flex-direction:column;gap:10px}
.option{display:flex;align-items:center;gap:12px;width:100%;padding:13px 16px;border:1px solid var(--line-strong);border-radius:14px;background:var(--surface-2);font:inherit;font-size:15px;color:var(--ink-soft);cursor:pointer;transition:all .2s}
.option:hover{border-color:var(--clay)}
.option.on{border-color:var(--clay);background:var(--clay-wash);color:var(--clay)}
.dot{width:14px;height:14px;border-radius:50%;border:2px solid var(--line-strong);flex:0 0 auto}
.option.on .dot{border-color:var(--clay);background:var(--clay);box-shadow:inset 0 0 0 3px var(--surface)}
.note{font-size:12.5px;line-height:1.7;color:var(--faint);margin:18px 0}
.confirm{width:100%;padding:13px;border:0;border-radius:var(--r-pill);background:var(--clay);color:#fdf7ee;font:inherit;font-size:15px;cursor:pointer;transition:opacity .2s}
.confirm:disabled{opacity:.45;cursor:not-allowed}
</style>
