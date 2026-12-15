<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import DurationScore from '../components/DurationScore.vue'
import { phaseNames, phaseOrder, quickTask, finishQuick, type QuickRound } from '../core/quick'
import { RhythmSession } from '../core/session'
import { LEAD_BEATS } from '../core/rhythm'
import { newLearnId, saveLearn } from '../data/rhythmLog'

const router=useRouter()
const id=newLearnId()
let start=0
const index=ref(0),round=ref<QuickRound>('full'),heard=ref(false),pressed=ref(false)
const task=computed(()=>quickTask(index.value,round.value))
const session=new RhythmSession(task.value.lesson,{freq:261.63,timbre:'musicbox',leadSec:.25})
const beat=ref(-LEAD_BEATS),error=ref('')
const state=ref<'idle'|'demo'|'playing'|'review'>('idle')
const review=ref<ReturnType<typeof finishQuick>>()
const active=computed(()=>state.value==='demo'||state.value==='playing')
const demo=computed(()=>state.value==='demo')
const needsDemo=computed(()=>round.value!=='support' && !heard.value && (task.value.training || task.value.skill===2))
const showSheet=computed(()=>task.value.skill===1 || (task.value.skill===2 && task.value.guided))
const showBeat=computed(()=>active.value && beat.value>=0 && beat.value<8)
const cue=computed(()=>showBeat.value && (demo.value || task.value.guided || (task.value.training && task.value.skill===0 && beat.value<4))
  && task.value.cells.some(c=>beat.value>=c.b && beat.value<c.b+c.d-.14))
const hits=ref<number[]>([])
const now=computed(()=>Math.floor(beat.value))
const stageLabel=computed(()=>{
  if(demo.value || needsDemo.value)return '听示范'
  return {warmup:'第一轮 · 慢速跟练',full:'第二轮 · 自己试',support:'纠错跟练'}[round.value]
})
const tip=computed(()=>{
  const {skill,training}=task.value
  if(error.value)return error.value
  if(state.value==='review')return review.value?.text
  if(demo.value || needsDemo.value)return ['听一遍，留意每两声之间的间隔。','两个半拍合成一拍。遇到两拍长音，数完「一、二」再松手。','只听一遍，记住每个音的长短。'][skill]
  if(task.value.guided){
    const second=showBeat.value && beat.value>=(skill===1?3:4)
    return [
      second?'再数一次「一、二、三、四」，每一下都隔一样久。':'每亮一格轻点一下，跟着数「一、二、三、四」。',
      second?'后四拍从两个半拍开始，快按两次，再接一拍和两拍。':'先按两个一拍。第三个音按住，数完第三、四拍再松开。',
      second?'再按两次，最后一个音按住两拍再松开。':'跟着《小星星》按，前四个音各占一拍。'
    ][skill]
  }
  if(training && skill===1)return '这次没有示范琴音。跟着竖线按，两个半拍平分一拍。'
  if(training && skill===2)return '收起谱面，凭记忆按出刚才的《小星星》。'
  if(skill===0)return training?'前四拍跟着光和声音点，后四拍自己保持原速。':'倒数后点八下。前四拍跟着声音，后四拍保持原速。'
  if(skill===1)return '竖线进入一格就按住，到末尾松开。每个音重新按一次。'
  return '倒数结束后，按出刚才的节奏。按住发声，松手停音。'
})
const button=computed(()=>needsDemo.value?'听示范':round.value==='support'?'重新带练':round.value==='warmup'?'跟着练一遍':task.value.skill===2?'开始复现':task.value.training?'开始练习':index.value===0?'开始前测':index.value===6?'开始后测':'开始测试')
let input:string|number|null=null
function resetInput(){input=null;pressed.value=false}
function stop(){
  if(!active.value)return
  session.stop()
  hits.value=[]
  resetInput()
  state.value='idle'
  beat.value=-LEAD_BEATS
}
async function begin(){
  if(active.value)return
  if(!start)start=Date.now()
  const t=task.value
  hits.value=[]
  error.value=''
  beat.value=-LEAD_BEATS
  state.value=needsDemo.value?'demo':'playing'
  session.lesson=t.lesson
  session.pitches=t.pitches
  session.audibleBeats=t.audible
  try{await session.play(demo.value?'demo':t.visual?'guided':'solo')}
  catch{stop();error.value='声音未能启动，请检查浏览器声音权限后重试。'}
}
function trainAgain(){
  round.value=round.value==='warmup'?'full':'support'
  return begin()
}
function next(){
  if(index.value===8){router.replace('/quick/report/'+id);return}
  index.value++
  state.value='idle'
  beat.value=-LEAD_BEATS
  round.value=index.value>=3 && index.value<=5?'warmup':'full'
  heard.value=false
  hits.value=[]
  review.value=undefined
}
session.hooks={
  onBeat:b=>beat.value=b-LEAD_BEATS,
  onEnd:mode=>{
    resetInput()
    if(mode==='demo'){heard.value=true;state.value='idle';return}
    const result=finishQuick(task.value,session.snapshot(),id,start,review.value?.rec.id)
    saveLearn(result.rec)
    if(!task.value.training){next();return}
    review.value=result
    state.value='review'
  }
}
function down(key:string|number,stamp:number){
  if(state.value!=='playing' || input!==null || session.musicMs < (task.value.skill===2 && !task.value.guided?-300:-200))return
  const event=session.down(stamp)
  if(!event)return
  input=key
  pressed.value=true
  if(task.value.guided){
    const pos=event.t/(session.spb*1000)
    const n=task.value.cells.find(c=>!hits.value.includes(c.b) && Math.abs(c.b-pos)*session.spb<=.2)
    if(n)hits.value.push(n.b)
  }
}
function release(key:string|number,stamp:number){
  if(input!==key)return
  session.up(stamp)
  resetInput()
}
function press(e:PointerEvent){
  if(e.button!==0)return
  down(e.pointerId,e.timeStamp)
  if(input===e.pointerId)(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function up(e:PointerEvent){release(e.pointerId,e.timeStamp)}
function keydown(e:KeyboardEvent){
  if(!active.value)return
  if(e.code==='Escape')stop()
  if(e.code==='Space'){e.preventDefault();if(!e.repeat)down('space',e.timeStamp)}
}
function keyup(e:KeyboardEvent){if(e.code==='Space')release('space',e.timeStamp)}
onMounted(()=>{
  document.title='快速体验 · BubbleMusic'
  window.addEventListener('keydown',keydown)
  window.addEventListener('keyup',keyup)
  window.addEventListener('blur',stop)
})
onBeforeUnmount(()=>{
  stop()
  window.removeEventListener('keydown',keydown)
  window.removeEventListener('keyup',keyup)
  window.removeEventListener('blur',stop)
})
</script>
<template>
  <main class="quick">
    <header><router-link to="/">← 首页</router-link><b>快速体验</b><span class="mono">{{ index+1 }} / 9</span></header>
    <nav aria-label="体验进度">
      <div v-for="(phase,i) in phaseOrder" :key="phase" :class="{current:phase===task.phase}">
        {{ phaseNames[phase] }}
        <div class="track-row"><i v-for="j in 3" :key="j" :class="{done:i*3+j<=index,now:i*3+j===index+1}"></i></div>
      </div>
    </nav>
    <section>
      <small class="mono">{{ task.training?stageLabel:phaseNames[task.phase]+' · '+(task.skill+1)+' / 3' }}　 {{ task.lesson.bpm }} BPM</small>
      <h1>{{ task.lesson.title }}</h1>
      <p class="tip" aria-live="polite">{{ tip }}</p>
      <div v-if="task.training && state==='review' && review" class="marks" aria-label="逐音反馈">
        <span v-for="(label,i) in review.labels" :key="i" :class="{good:label==='准'}"><small>{{ i+1 }}</small>{{ label }}</span>
      </div>
      <div v-else-if="task.training && task.skill===0" class="counts" aria-label="两组四拍">
        <span v-for="n in 8" :key="n" :class="{hit:hits.includes(n-1),lit:showBeat && now===n-1 && n<=task.audible}">{{ n<=task.audible?(n-1)%4+1:'·' }}</span>
      </div>
      <DurationScore v-else-if="showSheet" :cells="task.cells" :beats="8" :at="beat" :moving="showBeat" :hits="hits"/>
      <div class="pad" @pointerdown.prevent="press" @pointerup="up" @pointercancel="up" @lostpointercapture="up">
        <div class="bubble-wrap">
          <span class="orbit orbit-a"></span><span class="orbit orbit-b"></span>
          <div class="bubble" :class="{press:pressed,cue}">
            <span class="sheen"></span><span class="ring"></span>
            <span class="count serif">{{ active&&beat<0?Math.min(4,Math.ceil(-beat)):demo?'♪':state==='review'&&review?.rec.passed?'✓':'' }}</span>
          </div>
        </div>
      </div>
      <footer class="acts">
        <button v-if="active" class="btn ghost" @click="stop">停止 · Esc</button>
        <template v-else-if="state==='review'">
          <button v-if="round==='warmup'" class="btn primary" @click="trainAgain">下一轮 · 自己试</button>
          <template v-else-if="round==='full'&&!review?.rec.passed">
            <button class="btn primary" @click="trainAgain">慢速纠错</button>
            <button class="skip" @click="next">跳过，继续 →</button>
          </template>
          <button v-else class="btn primary" @click="next">{{ index===5?'进入后测':'下一项练习' }}</button>
        </template>
        <button v-else class="btn primary" @click="begin">{{ button }}</button>
      </footer>
      <small v-if="index===0&&!active">约 5 分钟 · 点击泡泡或按空格 · 练习记录保存在本机</small>
      <small v-else-if="state!=='review'">{{ demo||needsDemo?'这一遍只听，不用按':'点击泡泡或按空格' }}</small>
    </section>
  </main>
</template>
<style scoped src="./learn.css"></style>
<style scoped>
.quick{max-width:1180px;margin:auto;padding:24px clamp(14px,4vw,44px);color:var(--ink-soft);min-height:100dvh}
header{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;font-size:14px;color:var(--muted);border-bottom:1px solid var(--line);padding-bottom:18px}
header b{font:400 22px var(--font-serif);color:var(--ink)}header span{text-align:right}
nav{display:grid;grid-template-columns:repeat(3,1fr);max-width:590px;margin:clamp(18px,4vh,40px) auto;gap:14px;text-align:center;font-size:14px;color:var(--muted)}
.current,section>small:first-child,.skip,header a:hover{color:var(--clay)}
.track-row{display:flex;gap:3px;margin-top:10px}
i{height:5px;flex:1;background:var(--bg-deep);border-radius:8px}
.done{background:var(--sage)}.now{background:var(--clay)}
section{display:flex;flex-direction:column;align-items:center;text-align:center;gap:10px}
h1{font:400 clamp(30px,4vw,48px)/1.3 var(--font-serif);color:var(--ink)}
.tip{line-height:1.6;margin-bottom:6px}
.marks,.counts{display:flex;justify-content:center;gap:clamp(4px,1vw,10px)}
.marks span,.counts span{width:clamp(28px,8vw,52px);padding:6px 0;border-radius:12px;background:var(--clay-wash);color:var(--clay)}
.marks small{display:block;font:12px var(--font-mono)}
.counts span{background:var(--surface);border:1px solid var(--line);color:var(--ink-soft)}
.counts span:nth-child(5){margin-left:10px}
.marks .good,.counts .hit{background:var(--sage-wash);color:var(--sage)}
.counts .lit{background:var(--clay);color:white}
.quick .pad{margin:0;padding:clamp(28px,5vh,54px) 0}
.quick .bubble{width:clamp(135px,23vh,218px)}
.quick .bubble.cue,.quick .bubble.press{animation:none}
.cue{transform:scale(1.06)}.cue .ring{opacity:1;transform:scale(1.1)}
.quick .acts{margin:0;padding:0;gap:18px}
small{font-size:13px;color:var(--muted)}
@media(max-width:600px){.quick{padding-top:12px}.tip{font-size:14px}.quick .bubble{width:144px}.quick .pad{padding:26px 0}small{font-size:12px}}
@media(max-height:800px){.quick{padding-top:12px}header{padding-bottom:10px}nav{margin:14px auto}section{gap:6px}.quick .pad{padding:24px 0}.quick .bubble{width:clamp(120px,20vh,160px)}h1{font-size:32px}}
</style>
