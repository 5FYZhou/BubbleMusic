<script setup lang="ts">
import { computed, ref, onMounted, onBeforeUnmount } from 'vue'
import { useRoute } from 'vue-router'
import { songs, levels, echoSteps, echoPath } from '../core/repertoire'
import { RhythmSession, type RunMode } from '../core/session'
import { LEAD_BEATS, evaluate, windowsOf, PRECISIONS } from '../core/rhythm'
import { scoreCells, assessDuration } from '../core/duration'
import { scoreEcho } from '../core/echoScore'
import { loadLearns, buildRecord, saveLearn } from '../data/rhythmLog'
import DurationScore from '../components/DurationScore.vue'
import RatingPrompt from '../components/RatingPrompt.vue'

const requested=Number(useRoute().query.step)-1
const index=echoSteps[requested]?requested:0
const {song,phrase,part}=echoSteps[index]
const cells=scoreCells(phrase.pattern)
const next=index+1<echoSteps.length?echoPath(index+1):'/library'
const precision=PRECISIONS.find(p=>p.id===localStorage.getItem('bubblemusic.precision'))?.id ?? 'standard'
const session=new RhythmSession(phrase.lesson,{timbre:'musicbox',freq:261.63,leadSec:.25})
session.pitches=phrase.pitches
const records=ref(loadLearns())
const completed=computed(()=>new Set(records.value.filter(r=>r.echoStep && r.mode==='solo' && (r.passed ?? !r.issue)).map(r=>r.echoStep)))
const passed=ref(false)
let sourceRound:string|undefined
const mode=ref<RunMode>(), heard=ref(false), pressed=ref(false), beat=ref(-LEAD_BEATS)
const started=ref(false)
const feedback=ref<ReturnType<typeof assessDuration>>()
const ratingRec=ref<{id:string;solo:boolean}|null>(null)
const guided=ref(false), error=ref(''), tempo=ref(song.bpm)
const listening=computed(()=>mode.value==='demo')
const sounding=computed(()=>listening.value && phrase.lesson.notes.some(n=>beat.value>=n.b && beat.value<n.b+n.d-.1))
const instruction=computed(()=>{
  if(error.value)return error.value
  if(listening.value)return '听一听，记住每个音的长短和停顿。'
  if(mode.value==='guided')return '跟着竖线按住泡泡，走到音符末尾再松开。'
  if(mode.value==='solo')return started.value?'按住发声，松手停音。':'第一下按下就开始计时，按刚才的节奏弹。'
  if(heard.value)return '用泡泡或空格还原节奏，音高会自动变化。'
  return '先听一句，再用泡泡按出它的节奏。'
})
const count=computed(()=>{
  if(!mode.value)return '♫'
  if(mode.value==='solo'&&!started.value)return '♪'
  if(beat.value<0)return Math.min(LEAD_BEATS,Math.ceil(-beat.value))
  return listening.value?'♪':''
})
let replays=0
let input:number|'space'|null=null
function stop(){
  session.stop()
  input=null
  pressed.value=false
  started.value=false
  mode.value=undefined
}
async function play(run:RunMode){
  if(mode.value)return
  ratingRec.value=null
  feedback.value=undefined
  mode.value=run
  beat.value=-LEAD_BEATS
  started.value=false
  error.value=''
  tempo.value=run==='guided'?Math.round(song.bpm*.8):song.bpm
  session.lesson={...phrase.lesson,bpm:tempo.value}
  session.audibleBeats=run==='solo'?0:8
  // 独立复现：时间与预备拍无关，第一下按下才是第 0 拍
  try{await session.play(run,{startOnFirstPress:run==='solo'})}
  catch{stop();error.value='声音未能启动，请再试一次。'}
}
session.hooks={
  onBeat:b=>beat.value=b-LEAD_BEATS,
  onEnd:run=>{
    mode.value=undefined
    input=null
    pressed.value=false
    started.value=false
    if(run==='demo'){
      if(heard.value)replays++
      heard.value=true
      return
    }
    guided.value=run==='guided'
    const raw=session.snapshot()
    const memory=run==='solo'?scoreEcho(raw,session.lesson,cells):null
    const result=memory?.result ?? evaluate(raw,session.lesson,'guided',precision)
    const review=memory?.review ?? assessDuration(result,session.lesson,raw,cells)
    passed.value=memory?.passed ?? !review.issue
    if(!guided.value && review.issue){
      const i=review.labels.findIndex(label=>review.issue==='timing'?['早','晚'].includes(label):['漏','短','长'].includes(label))
      if(i>=0 && !['rest','extra'].includes(review.issue)){
        const n=phrase.lesson.notes[i]
        const duration=n.d===.5?'半拍':n.d+' 拍'
        const target='第 '+(i+1)+' 个音'
        if(review.issue==='miss')review.text=target+'漏掉了。再听听第 '+(Math.floor(n.b)+1)+' 拍'+(n.b%1?'的后半拍':'')+'。'
        else if(review.issue==='timing')review.text=target+'偏'+review.labels[i]+'，再听听它从哪一拍开始。'
        else review.text=target+(review.issue==='short'?'松早了':'按得太久了')+'，试着按满'+duration+'就松手。'
      }
    }
    if(memory && passed.value)review.text='已达标。'+review.text
    feedback.value=review
    const attempt=records.value.filter(r=>r.echoStep===index+1).length+1
    const rec=buildRecord(session.lesson,run,attempt,result,raw.map((e,i)=>({
      t:Math.round(e.t),d:Math.round(e.d),hit:result.marks[i]?1:0,b:0,ti:null
    })))
    rec.echoStep=index+1
    rec.version='echo-3'
    rec.passed=passed.value
    rec.sourceRound=sourceRound
    rec.exercise=guided.value?'support':sourceRound?'recheck':'full'
    if(!guided.value)sourceRound=rec.id
    rec.audibleBeats=session.audibleBeats
    rec.issue=review.issue
    rec.durationErrors=review.errors
    rec.durationHits=review.correct
    rec.replayCount=replays
    replays=0
    saveLearn(rec)
    records.value.push(rec)
    // 独立复现（full/recheck）才问评价；慢速跟练 support 不问
    if(!guided.value) ratingRec.value={id:rec.id,solo:true}
  }
}
function down(id:number|'space',stamp:number){
  if(input!==null || !mode.value || listening.value)return
  // 独立复现没有预备拍，第一下按下随时可开始；跟练仍需等预备窗口
  if(mode.value!=='solo' && session.musicMs < -windowsOf(precision).hitMs)return
  if(session.down(stamp)){input=id;started.value=true;pressed.value=true}
}
function release(id:number|'space',stamp:number){
  if(input!==id)return
  session.up(stamp)
  input=null
  pressed.value=false
}
function press(e:PointerEvent){
  if(e.button!==0)return
  down(e.pointerId,e.timeStamp)
  if(input===e.pointerId)(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function key(e:KeyboardEvent){
  if(!mode.value)return
  if(e.code==='Escape')stop()
  if(e.code==='Space'){
    e.preventDefault()
    if(!e.repeat)down('space',e.timeStamp)
  }
}
function up(e:KeyboardEvent){if(e.code==='Space')release('space',e.timeStamp)}
onMounted(()=>{
  document.title=phrase.lesson.title+' · 听音复现'
  window.addEventListener('keydown',key)
  window.addEventListener('keyup',up)
  window.addEventListener('blur',stop)
})
onBeforeUnmount(()=>{
  stop()
  window.removeEventListener('keydown',key)
  window.removeEventListener('keyup',up)
  window.removeEventListener('blur',stop)
})
</script>

<template>
  <main class="learn echo">
    <header class="bar">
      <router-link class="back" to="/" aria-label="首页">←</router-link>
      <div class="ttl"><div class="ttl-line"><b>听音复现</b></div></div>
      <router-link class="library" to="/library">乐库</router-link>
      <router-link to="/records">练习记录 ↗</router-link>
    </header>
    <aside class="rail">
      <nav class="chips" aria-label="曲目">
        <p class="rail-kicker">第三单元 · {{ completed.size }} / {{ echoSteps.length }} 已达标</p>
        <router-link v-for="(s,i) in songs" :key="s.id" class="chip" :class="{on:s===song}" :to="echoPath(i*2)">
          <span class="chip-no mono">{{ completed.has(i*2+1)&&completed.has(i*2+2)?'✓':s.id }}</span>
          <span class="chip-title">{{ s.title }}</span><span class="chip-bpm">{{ levels[s.level-1] }}</span>
        </router-link>
      </nav>
      <div class="side-note">
        <p class="rail-kicker">这一首练什么</p>
        <p class="sn-line">{{ song.focus }}</p>
        <div class="sn-sep"></div>
        <p class="sn-line">每句有 8 拍。音高由泡泡自动弹出，只看按下的时机和保持的时长。</p>
      </div>
    </aside>
    <section class="stage">
      <div class="goal">
        <small class="mono">PART 03　 /　 {{ levels[song.level-1] }}　·　{{ tempo }} BPM</small>
        <h1>{{ song.title }}</h1>
        <div class="parts">
          <router-link v-for="(name,i) in ['第一句','第二句']" :key="name" :to="echoPath(index-part+1+i)" :class="{chosen:part===i+1}">
            {{ name }}{{ completed.has(index-part+i+2)?' ✓':'' }}
          </router-link>
        </div>
        <p v-if="!feedback" aria-live="polite">{{ instruction }}</p>
      </div>
      <DurationScore v-if="mode==='guided'||feedback" :cells="cells" :beats="8" :at="beat" :moving="!!mode" :hits="[]" />
      <template v-if="feedback">
        <div class="review" aria-live="polite">
          <h2>{{ guided?'慢速跟练':'独立复现' }} · {{ feedback.correct }} / {{ feedback.labels.length }} 个音对上</h2>
          <div class="labels"><span v-for="(label,i) in feedback.labels" :key="i" :class="{good:label==='准'}"><small>{{ i+1 }}</small>{{ label }}</span></div>
          <p>{{ feedback.text }}</p>
          <RatingPrompt
            v-if="ratingRec"
            :key="ratingRec.id"
            :rec-id="ratingRec.id"
            :solo="ratingRec.solo"
          />
        </div>
        <footer class="acts">
          <button class="btn ghost" @click="play('demo')">再听一次</button>
          <button v-if="!passed" class="btn primary" @click="play('guided')">慢速跟练</button>
          <button class="btn" :class="guided&&passed?'primary':'ghost'" @click="play('solo')">{{ guided?'原速复现':'重新复现' }}</button>
          <router-link v-if="!guided&&passed" class="btn primary" :to="next">{{ index===echoSteps.length-1?'返回乐库':part===1?'听下一句':'下一首' }}</router-link>
        </footer>
      </template>
      <template v-else>
        <div class="pad" @pointerdown.prevent="press" @pointerup="release($event.pointerId,$event.timeStamp)" @pointercancel="release($event.pointerId,$event.timeStamp)" @lostpointercapture="release($event.pointerId,$event.timeStamp)">
          <div class="bubble-wrap">
            <span class="orbit orbit-a"></span><span class="orbit orbit-b"></span>
            <div class="bubble" :class="{press:pressed,pulseOn:sounding}">
              <span class="sheen"></span><span class="ring"></span>
              <span class="count serif">{{ count }}</span>
            </div>
          </div>
        </div>
        <footer class="acts">
          <button v-if="mode" class="btn ghost" @click="stop">停止 · Esc</button>
          <template v-else>
            <button class="btn" :class="heard?'ghost':'primary'" @click="play('demo')">{{ heard?'再听一次':'听示范' }}</button>
            <button v-if="heard" class="btn primary" @click="play('solo')">开始复现</button>
          </template>
        </footer>
      </template>
    </section>
  </main>
</template>

<style scoped src="./learn.css"></style>
<style scoped>
.learn.echo{height:auto;min-height:100dvh;overflow:visible;align-content:center}
.echo .stage{justify-content:center;gap:20px;min-width:0}
.echo .pad,.echo .acts{margin:0}
.echo .pad{padding:18px 0}
.bubble.pulseOn{transform:scale(1.055)}
.bubble.pulseOn .ring{opacity:1;transform:scale(1.1)}
.bar{font-size:14px}.library{margin-left:auto}
.goal,.review{text-align:center}
.goal small{color:var(--clay);letter-spacing:.12em}
.goal h1{font:400 clamp(30px,4vw,50px)/1.4 var(--font-serif);color:var(--ink);margin:6px 0}
.parts,.labels{display:flex;justify-content:center;flex-wrap:wrap;gap:8px;margin:12px auto}
.parts a{border-radius:20px;padding:6px 18px;background:var(--surface);border:1px solid var(--line);font-size:14px}
.parts .chosen{background:var(--clay);color:white}
.review{background:var(--surface);padding:22px;border-radius:24px;border:1px solid var(--line);width:min(100%,730px)}
.review h2{font:400 22px/1.5 var(--font-serif)}
.labels span{padding:6px 9px;background:var(--clay-wash);color:var(--clay);border-radius:10px}
.labels .good{background:var(--sage-wash);color:var(--sage)}
.labels small{display:block;font:12px var(--font-mono)}
@media(max-width:720px){.echo .stage{gap:12px}.echo .bar{gap:9px}.echo .bubble{width:160px}.goal p{font-size:14px}}
</style>
