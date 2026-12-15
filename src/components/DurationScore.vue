<script setup lang="ts">
import type {scoreCells} from '../core/duration'
defineProps<{cells:ReturnType<typeof scoreCells>, beats:number, at:number, moving:boolean, hits:number[]}>()
</script>
<template>
  <div class="sheet" aria-label="四四拍节奏谱">
    <div v-for="start in beats/4" :key="start" class="measure">
      <div class="counts"><span v-for="i in 4" :key="i">{{ i }}</span></div>
      <div class="notes">
        <div v-for="cell in cells.filter(c=>Math.floor(c.b/4)===start-1)" :key="cell.b"
          class="cell" :class="{rest:cell.rest,active:moving&&at>=cell.b&&at<cell.b+cell.d,hit:hits.includes(cell.b)}"
          :style="{width:cell.d*25+'%'}">
          <svg viewBox="0 0 30 42" aria-hidden="true">
            <path v-if="cell.rest" fill="currentColor" d="M10 2 L21 15 L15 21 L21 30 Q8 25 15 40 Q1 30 12 26 L17 27 L8 17 L14 11 Z"/>
            <g v-else stroke="currentColor" stroke-width="2.2">
              <ellipse cx="11" cy="32" rx="6.3" ry="4.3" transform="rotate(-24 11 32)" :fill="cell.d===2?'none':'currentColor'"/>
              <path d="M16.7 31V4"/>
              <path v-if="cell.d===.5" fill="currentColor" stroke="none" d="M16 4H18C19 12 32 14 23 27C27 15 18 17 16 13Z"/>
            </g>
          </svg>
          <span>{{ cell.rest?'休':cell.d===.5?'半拍':cell.d===1?'一拍':'两拍' }}</span>
        </div>
        <i v-if="moving && at>=(start-1)*4 && at<start*4" :style="{left:at%4*25+'%'}"></i>
      </div>
    </div>
  </div>
</template>
<style scoped>
.sheet{display:flex;gap:14px;width:min(100%,830px);color:var(--ink-soft);user-select:none}
.measure{flex:1;min-width:0}
.counts,.notes{display:flex;position:relative}
.counts span{flex:1;font:13px var(--font-mono);border-left:1px solid var(--line-strong);padding:0 0 5px 7px;color:var(--muted)}
.cell{display:grid;place-items:center;padding:8px 0 5px;border:1px solid var(--line);border-radius:9px;background:var(--surface-2);font-size:13px}
.cell svg{height:38px;width:26px}
.rest{background:var(--stone-wash);color:var(--muted)}
.active{background:var(--clay-wash);color:var(--clay)}
.hit{background:var(--sage-wash);color:var(--sage)}
.notes i{position:absolute;top:-6px;bottom:-6px;width:2px;background:var(--clay);border-radius:2px}
@media(max-width:720px){.sheet{flex-direction:column;gap:8px}.cell{padding:3px 0;font-size:12px}.cell svg{height:28px}}
</style>
