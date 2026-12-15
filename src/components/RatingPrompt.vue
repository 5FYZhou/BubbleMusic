<script setup lang="ts">
/**
 * 练后主观评价：感知难度 + 提示是否有帮助，两个 5 档单选。
 * 记录先保存后补评价；提交调 updateLearnRating 用同一 id 幂等更新。
 * 无提示模式(solo)不显示“提示帮助”，该项记为 null。
 */
import { ref } from 'vue'
import { updateLearnRating, type LearnRating } from '../data/rhythmLog'

const props = defineProps<{
  /** 当前轮次的记录 id，用于补写 */
  recId: string
  /** 是否无提示模式；为 true 时不问“提示帮助” */
  solo?: boolean
}>()

const emit = defineEmits<{ (e: 'done'): void }>()

type Level = 1 | 2 | 3 | 4 | 5
const difficulty = ref<Level | 0>(0)
const helpful = ref<Level | 0>(0)
const submitted = ref(false)
const skipped = ref(false)

function submit() {
  if (!difficulty.value) return
  const rating: LearnRating = {
    difficulty: difficulty.value as Level,
    hintHelpful: props.solo ? null : helpful.value ? (helpful.value as Level) : null,
  }
  updateLearnRating(props.recId, rating)
  submitted.value = true
  emit('done')
}

function skip() {
  // 跳过 = rating: null，服务端不写评价字段
  updateLearnRating(props.recId, null)
  skipped.value = true
  submitted.value = true
  emit('done')
}
</script>

<template>
  <div v-if="!submitted" class="rating">
    <p class="r-kicker mono">一句话反馈 · 可选</p>
    <div class="row">
      <span class="label">这一课有多难？</span>
      <div class="stars" role="radiogroup" aria-label="感知难度">
        <button
          v-for="n in 5"
          :key="n"
          class="star"
          :class="{ on: n <= difficulty }"
          :aria-pressed="difficulty === n"
          @click="difficulty = n as Level"
        >{{ n }}</button>
      </div>
    </div>
    <div v-if="!solo" class="row">
      <span class="label">提示帮到忙了吗？</span>
      <div class="stars" role="radiogroup" aria-label="提示帮助程度">
        <button
          v-for="n in 5"
          :key="n"
          class="star"
          :class="{ on: n <= helpful }"
          :aria-pressed="helpful === n"
          @click="helpful = n as Level"
        >{{ n }}</button>
      </div>
    </div>
    <div class="acts">
      <button class="send" :disabled="!difficulty" @click="submit">提交评价</button>
      <button class="later" @click="skip">跳过</button>
    </div>
  </div>
  <p v-else class="thanks">{{ skipped ? '已跳过，随时可以在这里补评价' : '谢谢，评价已记录' }}</p>
</template>

<style scoped>
.rating{background:var(--surface);border:1px solid var(--line);border-radius:18px;padding:16px 20px;margin:14px auto;width:min(100%,560px)}
.r-kicker{font-size:11.5px;letter-spacing:.1em;color:var(--faint);margin:0 0 10px}
.row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:6px 0;flex-wrap:wrap}
.label{font-size:14px;color:var(--ink-soft)}
.stars{display:flex;gap:5px}
.star{width:30px;height:30px;border:1px solid var(--line-strong);border-radius:9px;background:var(--surface-2);font:inherit;font-size:13px;color:var(--muted);cursor:pointer;transition:all .18s}
.star:hover{border-color:var(--clay)}
.star.on{background:var(--clay);border-color:var(--clay);color:#fdf7ee}
.acts{display:flex;gap:10px;justify-content:flex-end;margin-top:12px}
.send,.later{padding:8px 18px;border-radius:var(--r-pill);font:inherit;font-size:13.5px;cursor:pointer}
.send{border:0;background:var(--clay);color:#fdf7ee}
.send:disabled{opacity:.45;cursor:not-allowed}
.later{border:1px solid var(--line-strong);background:transparent;color:var(--muted)}
.thanks{text-align:center;font-size:13px;color:var(--sage);margin:14px}
</style>
