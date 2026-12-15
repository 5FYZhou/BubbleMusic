<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { tunes, type Tune } from '../audio/practiceTunes'
import { RhythmSession } from '../core/session'
import { evaluate, LEAD_BEATS, PRECISIONS, windowsOf, type Lesson, type Precision, type Report } from '../core/rhythm'
import { steps as pulseSteps, coach } from '../core/pulse'
import { durationSteps, scoreCells, assessDuration } from '../core/duration'
import DurationScore from '../components/DurationScore.vue'
import RatingPrompt from '../components/RatingPrompt.vue'
import { buildRecord, loadLearns, saveLearn } from '../data/rhythmLog'
import bulb from '../assets/stickers/bulb.webp'

type Round = 'demo' | 'full' | 'model' | 'support' | 'listen' | 'recheck'
const router = useRouter()
const props=defineProps<{durationUnit?:boolean}>()
const duration=props.durationUnit
const steps=duration?durationSteps:pulseSteps
const timing=ref<ReturnType<typeof assessDuration>>()
const beforeCorrect=ref(0)
const requested=Number(useRoute().query.step)
const index=ref(Number.isInteger(requested) && requested>=1 && requested<=steps.length ? requested-1 : 0)
const savedTune=localStorage.getItem('bubblemusic.backing')
const backing=ref<Tune|'off'>(savedTune==='joy'||savedTune==='off'?savedTune:'star')
function rememberBacking(){
  localStorage.setItem('bubblemusic.backing',backing.value)
}
const step = computed(() => steps[index.value]!)
const phase = ref<'idle'|'running'|'ready'|'paused'|'result'>('idle')
const round = ref<Round>('demo')
const beat = ref(-1)
const pressed = ref(false)
const result = ref<Report>()
const baseline = ref<Report>()
const ratingRec = ref<{ id: string; solo: boolean } | null>(null)
const source = ref('')
const offset = ref(0)
const error = ref('')
const records = ref(loadLearns())
const completed = computed(() => records.value.filter(r => !r.issue && ['full','recheck'].includes(r.exercise ?? ''))
  .flatMap(r => (duration?r.durationStep:r.pulseStep) ?? []))
const precision = ref<Precision>(PRECISIONS.find(p=>p.id===localStorage.getItem('bubblemusic.precision'))?.id ?? 'standard')
function choose(p:Precision) {
  precision.value=p
  localStorage.setItem('bubblemusic.precision',p)
}
const short = computed(()=>['model','support','listen'].includes(round.value))
const demo = computed(()=>round.value==='demo'||round.value==='model')
const visual = computed(()=>demo.value || round.value==='support' || (!short.value && step.value.visual))
const count = computed(()=>short.value ? 4 : step.value.beats)
const cells=computed(()=>duration ? scoreCells(durationSteps[index.value]!.pattern,short.value?offset.value:0,count.value) : [])
const tempo = computed(()=>short.value && round.value!=='listen' ? Math.max(60,step.value.bpm-12) : step.value.bpm)
const running = computed(()=>phase.value==='running')
const advice = computed(()=>duration?timing.value:result.value && coach(result.value))
const focus = computed(()=>step.value.beats===4?'四拍':offset.value?'后四拍':'前四拍')
const nextLabel = computed(()=>index.value===steps.length-1 ? (duration?'进入第三单元 · 听音复现':'进入第二单元 · 认识时值') : '继续练习 · '+steps[index.value+1]!.title)
const session = new RhythmSession(makeLesson(),{freq:261.63,timbre:'musicbox'})
function makeLesson():Lesson {
  if(duration) return {id:'L2',level:2,difficulty:'入门',stars:1,title:step.value.title,
    goal:step.value.goal,bpm:tempo.value,beats:count.value,
    notes:cells.value.filter(c=>!c.rest).map(({b,d})=>({b,d}))}
  return {id:'L1',level:1,difficulty:'入门',stars:1,title:step.value.title,
    goal:step.value.goal,bpm:tempo.value,beats:count.value,
    notes:Array.from({length:count.value},(_,b)=>({b,d:1}))}
}
const taps = ref<number[]>([])
function groupOf(i:number){
  return (duration?session.lesson.notes[i].b:i)>=4?4:0
}
const sounding=computed(()=>duration && showBeat.value && cells.value.some(c=>!c.rest && beat.value>=c.b && beat.value<c.b+c.d-.05))
const current = computed(()=>Math.floor(beat.value))
const counting = computed(()=>running.value && beat.value<0)
const showBeat = computed(()=>running.value && visual.value && !counting.value)
const progress = computed(()=>Math.max(0,Math.min(100,beat.value/count.value*100)))
const instruction = computed(()=>{
  if(error.value) return error.value
  if(phase.value==='paused') return '练习已暂停，这一遍不计入成绩。'
  if(duration){
    if(!running.value) return phase.value==='ready'?'轮到你了。按住泡泡或空格发声，松开就停。':step.value.goal
    if(demo.value) return '先听示范，看看竖线走过一个音符要多久。'
    if(counting.value) return '倒数结束后，按住泡泡或空格，走到音符末尾松开。'
    if(round.value==='listen') return '这次不看谱，按刚才的长短再弹一次。'
    if(short.value) return '跟着竖线慢练，按到每个音符的末尾。'
    return step.value.goal
  }
  if(phase.value==='ready') return '轮到你了。倒数结束后，轻点泡泡或按空格键。'
  if(!running.value) return step.value.goal
  if(demo.value) return short.value ? '先听'+focus.value+'的慢速示范，暂时不用点。' : '先听示范，留意每一下之间的距离。'
  if(counting.value) return (round.value==='recheck'?'整段复测 · ':'')+'倒数结束后，轻点泡泡或按空格键。'
  if(round.value==='support') return '跟着亮起的拍点，慢慢点四下。'
  if(round.value==='listen') return '回到原速，听着节拍器再点四下。'
  return step.value.goal
})
const bubbleNumber = computed(()=>{
  if(counting.value) return Math.min(4,-current.value)
  if(!duration && showBeat.value && current.value<count.value) return current.value%4+1
  return null
})
let pointer:number|null=null
function down(stamp:number) {
  if(!running.value || demo.value || session.musicMs < -windowsOf(precision.value).hitMs) return
  const event=session.down(stamp)
  if(!event) return
  pressed.value=true
  const pos=event.t*tempo.value/60000
  if(duration){
    const nearest=session.lesson.notes.filter(n=>!taps.value.includes(n.b))
      .sort((a,b)=>Math.abs(a.b-pos)-Math.abs(b.b-pos))[0]
    if(nearest && Math.abs(nearest.b-pos)*60000/tempo.value<=windowsOf(precision.value).hitMs) taps.value.push(nearest.b)
    return
  }
  if(Math.abs(pos-Math.round(pos))*60000/tempo.value<=windowsOf(precision.value).hitMs) taps.value.push(Math.round(pos))
}
function press(e:PointerEvent) {
  if(e.button!==0 || pointer!==null || !running.value || demo.value) return
  pointer=e.pointerId
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  down(e.timeStamp)
}
function release(e?:PointerEvent|KeyboardEvent) {
  if(e && 'pointerId' in e && e.pointerId!==pointer) return
  pointer=null
  session.up(e?.timeStamp)
  pressed.value=false
}
function pause(){
  if(!running.value)return
  release()
  session.stop()
  phase.value='paused'
}
function key(e:KeyboardEvent) {
  if(e.code==='Escape') pause()
  if(e.code!=='Space'||!running.value)return
  e.preventDefault()
  if(!e.repeat) down(e.timeStamp)
}
function up(e:KeyboardEvent){ if(e.code==='Space')release(e) }
function select(i:number) {
  pause()
  index.value=i
  router.replace({path:duration?'/learn/L2':'/learn/L1',query:{step:i+1}})
  phase.value='idle'
  round.value='demo'
  result.value=baseline.value=undefined
  offset.value=0
  error.value=''
}
function next(){
  if(index.value===steps.length-1) router.push(duration?'/learn/L3':'/learn/L2')
  else select(index.value+1)
}
async function play(kind:Round){
  ratingRec.value=null
  if(kind==='full'||kind==='demo') {
    baseline.value=undefined
    source.value=''
    offset.value=0
  }
  round.value=kind
  error.value=''
  beat.value=-LEAD_BEATS
  taps.value=[]
  phase.value='running'
  session.setLesson(makeLesson())
  session.tune=duration && backing.value!=='off'?backing.value:null
  session.startBeat=short.value?offset.value:0
  session.audibleBeats=short.value?4:step.value.audible
  try { await session.play(demo.value?'demo':visual.value?'guided':'solo') }
  catch { pause(); error.value='声音未能启动，请检查浏览器的声音权限后重试。' }
}
session.hooks={
  onBeat:b=>beat.value=b-LEAD_BEATS,
  onEnd:()=>{
    release()
    if(round.value==='demo'){phase.value='ready';return}
    if(round.value==='model'){play('support');return}
    const raw=session.snapshot()
    // Even when the display is hidden, the count-in anchors the first beat.
    const r=evaluate(raw,session.lesson,'guided',precision.value)
    timing.value=duration?assessDuration(r,session.lesson,raw,cells.value):undefined
    const feedback=timing.value??coach(r)
    const startBeat=short.value?offset.value:0
    const from=duration?scoreCells(durationSteps[index.value]!.pattern).filter(c=>!c.rest && c.b<startBeat).length:startBeat
    const rec=buildRecord(session.lesson,visual.value?'guided':'solo',
      records.value.filter(v=>(duration?v.durationStep:v.pulseStep)===index.value+1).length+1,r,
      raw.map((e,i)=>({t:Math.round(e.t),d:Math.round(e.d),b:0,hit:r.marks[i]?1:0,ti:null})),from)
    const exercise=round.value
    const item={...rec,exercise,...(duration?{version:'duration-2',backing:backing.value,durationStep:index.value+1,
      durationErrors:timing.value?.errors,durationHits:timing.value?.correct,startBeat}:
      {version:'pulse-1',pulseStep:index.value+1}),
      sourceRound:source.value,issue:feedback.issue,passed:!feedback.issue,audibleBeats:session.audibleBeats}
    saveLearn(item)
    records.value.push(item)
    // support/listen 是会立即自动进入下一轮的中间步骤，不在这里问评价
    if(!['support','listen'].includes(exercise)) ratingRec.value={id:item.id,solo:!visual.value}
    if(exercise==='support'){play('listen');return}
    if(exercise==='listen'){play('recheck');return}
    result.value=r
    source.value=rec.id
    offset.value=feedback.from
    phase.value='result'
  }
}
function drill(){
  beforeCorrect.value=timing.value?.correct??0
  baseline.value=result.value
  play('model')
}
onMounted(()=>{
  document.title=duration?'认识时值 · BubbleMusic':'跟上节拍 · BubbleMusic'
  window.addEventListener('keydown',key)
  window.addEventListener('keyup',up)
  window.addEventListener('blur',pause)
})
onBeforeUnmount(()=>{
  session.stop()
  window.removeEventListener('keydown',key)
  window.removeEventListener('keyup',up)
  window.removeEventListener('blur',pause)
})
</script>

<template>
  <main class="learn pulse" :class="{'is-done':phase==='result'}">
    <header class="bar">
      <router-link class="back" to="/" aria-label="返回首页">←</router-link>
      <div class="ttl"><div class="ttl-line"><b>{{ duration?'认识时值':'跟上节拍' }}</b><span class="lv mono">{{ tempo }} BPM</span></div></div>
      <label v-if="duration" class="backing">伴奏
        <select v-model="backing" :disabled="running || phase==='paused'" @change="rememberBacking">
          <option v-for="(song,id) in tunes" :key="id" :value="id">{{ song.title }}</option>
          <option value="off">关闭</option>
        </select>
      </label>
      <router-link class="records" to="/records">练习记录 ↗</router-link>
    </header>
    <aside class="rail">
      <nav class="chips" aria-label="节拍课程">
        <p class="rail-kicker">{{ duration?'第二':'第一' }}单元 · {{ new Set(completed).size }} / {{ steps.length }} 已达标</p>
        <button v-for="(s,i) in steps" :key="s.title" class="chip" :class="{on:index===i}" :aria-current="index===i?'step':undefined" @click="select(i)">
          <span class="chip-no mono">{{ completed.includes(i+1)?'✓':'0'+(i+1) }}</span>
          <span class="chip-title">{{ s.title }}</span><span class="chip-bpm mono">{{ s.bpm }} BPM</span>
        </button>
      </nav>
      <div class="side-note">
        <div class="sn-head"><p class="rail-kicker">听一听</p><img class="sn-sticker" :src="bulb" alt=""></div>
        <p v-if="duration" class="sn-line">{{ durationSteps[index].tip }}</p>
        <p v-else class="sn-line">每组第一声更重。跟着它数<br><b>一</b>　 二　 三　 四</p>
        <p class="sn-line">每分钟 {{ tempo }} 拍，每拍相隔 {{ Math.round(60000/tempo) }} 毫秒。</p>
        <div class="sn-sep"></div>
        <p class="rail-kicker">判定宽容度</p>
        <div class="prec"><button v-for="p in PRECISIONS" :key="p.id" class="prec-btn" :class="{on:precision===p.id}" :disabled="running||phase==='paused'" @click="choose(p.id)">{{ p.label }}<small class="mono">±{{ p.hitMs }}ms</small></button></div>
      </div>
    </aside>
    <section class="stage">
      <div class="goal">
        <small class="mono">PART {{ duration?'02':'01' }}　 /　 0{{ index+1 }} — 0{{ steps.length }}</small>
        <h1>{{ step.title }}</h1>
        <p v-if="phase!=='result'" aria-live="polite">{{ instruction }}</p>
      </div>
      <template v-if="phase==='result' && result && advice">
        <div class="result">
          <p class="r-title serif">{{ baseline?'整段复测':'本轮表现' }} · {{ advice.issue?'再练一小段':duration?'时值达标':'节拍达标' }}</p>
          <div class="r-stats">
            <div class="stat"><b>{{ result.hits }}/{{ result.total }}</b><span>对上拍点</span></div>
            <div v-if="timing" class="stat"><b>{{ timing.correct }}/{{ result.total }}</b><span>时值准确</span></div>
            <div v-else class="stat"><b>{{ result.hits?Math.round(result.meanAbs):'—' }}</b><span>平均偏差 / ms</span></div>
            <div class="stat"><b>{{ result.extras }}</b><span>多点次数</span></div>
          </div>
          <div class="marks">
            <button v-for="(g,i) in result.grades" :key="i" :class="[timing?.labels[i]==='短'?'early':timing?.labels[i]==='长'?'late':g,{focus:groupOf(i)===offset}]" @click="offset=groupOf(i)">
              <small>{{ i+1 }}</small>{{ timing?.labels[i] ?? {perfect:'准',early:'早',late:'晚',miss:'漏'}[g] }}
            </button>
          </div>
          <p class="r-comment">{{ advice.text }}</p>
          <p v-if="baseline && timing" class="comparison">带练前 → 复测　时值准确 {{ beforeCorrect }} → {{ timing.correct }} 个　踩准 {{ baseline.perfect }} → {{ result.perfect }} 个</p>
          <p v-else-if="baseline" class="comparison">带练前 → 复测　踩准 {{ baseline.perfect }} → {{ result.perfect }} 拍　漏拍 {{ baseline.misses }} → {{ result.misses }}　多点 {{ baseline.extras }} → {{ result.extras }}</p>
          <RatingPrompt
            v-if="ratingRec"
            :key="ratingRec.id"
            :rec-id="ratingRec.id"
            :solo="ratingRec.solo"
          />
        </div>
        <footer class="acts result-actions">
          <button v-if="advice.issue" class="btn primary" @click="drill">跟着练{{ focus }} →</button>
          <button v-else class="btn primary" @click="next">{{ nextLabel }} →</button>
          <details>
            <summary>其他选择</summary>
            <div class="alternatives">
              <button @click="play('full')">从头再练本节</button>
              <button v-if="advice.issue" @click="next">{{ index===steps.length-1?(duration?'跳过，进入第三单元':'跳过，进入第二单元'):'跳过，进入下一节' }}</button>
              <button v-else @click="drill">跟着练{{ focus }}</button>
            </div>
          </details>
        </footer>
      </template>
      <template v-else>
        <DurationScore v-if="duration" :style="{visibility:running&&!visual?'hidden':'visible'}" :cells="cells" :beats="count" :at="beat" :moving="showBeat" :hits="running?taps:[]" />
        <div v-else class="strip">
          <div v-if="running ? visual : step.visual" class="beats">
            <div v-for="n in count" :key="n" :class="{accent:n%4===1,now:showBeat && current===n-1,hit:taps.includes(n-1)&&running}">
              {{ (n-1)%4+1 }}
            </div>
            <i v-if="showBeat" :style="{left:progress+'%'}"></i>
          </div>
        </div>
        <div class="pad" @pointerdown.prevent="press" @pointerup="release" @pointercancel="release">
          <div class="bubble-wrap">
            <span class="orbit orbit-a"></span><span class="orbit orbit-b"></span>
            <div class="bubble" :class="{press:pressed, pulseOn:duration?sounding:showBeat && beat-current<0.19 && current<count}">
              <span class="sheen"></span><span class="ring"></span>
              <span v-if="bubbleNumber!==null" class="count serif">{{ bubbleNumber }}</span>
            </div>
          </div>
        </div>
        <footer class="acts">
          <button v-if="running" class="btn ghost" @click="pause">暂停 · Esc</button>
          <template v-else-if="phase==='paused'">
            <button class="btn ghost" @click="select(index)">退出本轮</button>
            <button class="btn primary" @click="play(round)">重新开始这一步</button>
          </template>
          <template v-else>
            <button class="btn" :class="phase==='idle'?'primary':'ghost'" @click="play('demo')">{{ phase==='idle'?'先听示范':'再听一次' }}</button>
            <button class="btn" :class="phase==='idle'?'ghost':'primary'" @click="play('full')">开始练习 · {{ count }} 拍</button>
          </template>
        </footer>
      </template>
    </section>
  </main>
</template>

<style scoped src="./learn.css"></style>
<style scoped>
.learn.pulse{height:auto;min-height:100dvh;overflow:visible;align-content:center}
.records{margin-left:auto;color:var(--muted);font-size:14px}
.pulse .bar{flex-wrap:wrap}
.backing{display:flex;align-items:center;gap:7px;font-size:14px;color:var(--muted)}
.backing select{font:inherit;color:var(--ink-soft);background:var(--surface);border:1px solid var(--line-strong);border-radius:20px;padding:6px 10px;cursor:pointer}
.backing select:disabled{opacity:.72;cursor:default}
@media(max-width:560px){.backing{order:3;width:100%;justify-content:center}}
.pulse .stage{justify-content:center;gap:clamp(12px,2.4vh,26px);padding:12px 0}
.goal,.strip,.comparison{text-align:center;color:var(--muted)}
.goal small{color:var(--clay);letter-spacing:.14em}
h1{font:400 clamp(26px,3.5vw,42px)/1.5 var(--font-serif);color:var(--ink)}
.strip{width:min(100%,680px);height:48px;display:grid;align-items:center}
.beats,.marks{display:flex;gap:5px;position:relative}
.beats div,.marks button{flex:1;background:var(--stone-wash);border-radius:10px;padding:8px 0;min-width:0}
.beats .accent{background:var(--clay-wash);color:var(--clay);font-weight:700}
.beats .now{background:var(--clay);color:white}
.beats .hit,.marks .perfect{background:var(--sage-wash);color:#41573a}
.beats i{position:absolute;top:-5px;bottom:-5px;width:2px;background:var(--clay)}
.pulse .pad{margin:14px 0;cursor:pointer}
.pulse .bubble.pulseOn{transform:scale(1.07)}
.pulse .bubble.press{transform:scale(.94)}
.comparison{font-size:14px}
.marks small{display:block;font:12px var(--font-mono);margin-bottom:5px}
.marks .early{background:#dfebef;color:#325667}
.marks .late{background:var(--amber-wash);color:#805012}
.marks .focus{box-shadow:inset 0 -3px var(--clay)}
.pulse .r-comment{margin:20px auto 10px;font-size:17px}
.result-actions{flex-direction:column;gap:8px;text-align:center}
.result-actions details{font-size:14px;color:var(--muted)}
.result-actions summary{cursor:pointer;padding:4px 12px}
.alternatives{display:flex;justify-content:center;flex-wrap:wrap;gap:6px 20px}
.alternatives button{font-size:14px;color:var(--clay);padding:6px;text-decoration:underline;text-underline-offset:4px}
.pulse .rail{max-height:none}
@media(max-width:1099px){.pulse .stage{flex:0}.pulse .chips{padding-bottom:6px}.pulse .side-note{display:none}}
@media(max-width:600px){.goal p{font-size:14px}.pulse .result{padding:16px 10px}.marks{gap:3px}.pulse .btn{font-size:14px;padding:11px 14px}.stat b{font-size:23px}.stat span{font-size:11px}}
</style>
