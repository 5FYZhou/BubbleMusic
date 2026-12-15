<script setup lang="ts">
import { computed, ref, onBeforeUnmount } from 'vue'
import { songs, levels, echoPath } from '../core/repertoire'
import { engine } from '../audio/instance'
import { frequency } from '../audio/practiceTunes'
import { loadLearns } from '../data/rhythmLog'

document.title='乐库 · BubbleMusic'
const filter=ref(0), selected=ref(0), elapsed=ref(0), playing=ref(false), error=ref('')
const completed=new Set(loadLearns().filter(r=>r.echoStep && r.mode==='solo' && (r.passed ?? !r.issue)).map(r=>r.echoStep))
const tracks=computed(()=>songs.map((song,i)=>({song,i})).filter(({song})=>!filter.value || song.level===filter.value))
const current=computed(()=>songs[selected.value])
const length=computed(()=>16*60/current.value.bpm)
const clock=(sec:number)=>'0:'+String(Math.floor(sec)).padStart(2,'0')
let frame=0, generation=0
function pause(){
  generation++
  cancelAnimationFrame(frame)
  engine.endPractice()
  playing.value=false
}
async function toggle(i:number){
  const resume=i===selected.value
  const stop=resume && playing.value
  pause()
  if(stop)return
  if(!resume)elapsed.value=0
  selected.value=i
  const token=generation
  error.value=''
  playing.value=true
  try{
    await engine.init()
    if(token!==generation)return
    engine.beginPractice()
    const song=current.value, spb=60/song.bpm
    const start=engine.currentTime+.04, offset=elapsed.value
    function schedule(midi:number,b:number,d:number,volume:number){
      const begin=Math.max(0,b*spb-offset)
      const duration=(b+d)*spb-offset-begin
      if(duration>.09)engine.noteVoice(frequency(midi),start+begin,duration,volume)
    }
    song.phrases.forEach(({lesson,pitches},part)=>lesson.notes.forEach((n,j)=>schedule(pitches[j],part*8+n.b,n.d,.087)))
    song.bass.forEach((root,j)=>{
      schedule(root,j*2,1.95,.029)
      schedule(root+7,j*2+1,.93,.017)
    })
    function tick(){
      elapsed.value=offset+Math.max(0,engine.currentTime-start)
      if(elapsed.value>=length.value){pause();elapsed.value=0;return}
      frame=requestAnimationFrame(tick)
    }
    tick()
  }catch{
    if(token===generation){pause();error.value='播放失败，请重新试听。'}
  }
}
function skip(dir:number){
  const list=tracks.value
  const j=list.findIndex(t=>t.i===selected.value)
  toggle(list[(j+dir+list.length)%list.length].i)
}
function choose(level:number){
  filter.value=level
  if(level && current.value.level!==level){
    pause()
    elapsed.value=0
    selected.value=tracks.value[0].i
  }
}
onBeforeUnmount(pause)
</script>

<template>
  <main class="library">
    <header><router-link to="/">← 首页</router-link><router-link to="/records">练习记录 ↗</router-link></header>
    <div class="layout">
      <section class="player" :style="{'--label':current.color}">
        <div class="disc" :class="{spin:playing}" aria-hidden="true"><span>BM　{{ current.id }}</span></div>
        <h2>{{ current.title }}</h2>
        <small>改编选段　·　{{ current.bpm }} BPM</small>
        <progress :value="elapsed" :max="length" aria-label="试听进度"></progress>
        <div class="times"><small>{{ clock(elapsed) }}</small><small>{{ clock(length) }}</small></div>
        <div class="controls">
          <button aria-label="上一首" @click="skip(-1)">|◀</button>
          <button class="play" :aria-label="playing?'暂停':'播放'" @click="toggle(selected)">{{ playing?'Ⅱ':'▶' }}</button>
          <button aria-label="下一首" @click="skip(1)">▶|</button>
        </div>
        <p role="alert" v-if="error">{{ error }}</p>
      </section>
      <section>
        <h1>乐库</h1>
        <p>试听旋律，选一句练习听音复现。每句 8 拍。</p>
        <nav aria-label="练习难度"><button v-for="(name,i) in ['全部',...levels]" :key="name" :aria-pressed="filter===i" @click="choose(i)">{{ name }}</button></nav>
        <article v-for="{song,i} in tracks" :key="song.id" :style="{'--label':song.color}" :class="{active:i===selected}">
          <button class="track" @click="toggle(i)" :aria-label="(playing&&selected===i?'暂停':'试听')+song.title">
            <span class="icon">{{ playing&&selected===i?'Ⅱ':'▶' }}</span>
            <span><strong>{{ song.title }}</strong><em>{{ levels[song.level-1] }}</em>
              <small>{{ song.bpm }} BPM　{{ song.focus }}</small></span>
          </button>
          <router-link v-for="(part,j) in ['第一句','第二句']" :key="part" :to="echoPath(i*2+j)" :aria-label="song.title+part">
            {{ completed.has(i*2+j+1)?'✓ ':'' }}{{ part }}
          </router-link>
        </article>
      </section>
    </div>
  </main>
</template>

<style scoped>
.library{max-width:1140px;margin:auto;padding:26px 4%;color:var(--ink)}
header,.times,.controls,nav,article,.track{display:flex;align-items:center;gap:10px}
header,.times{justify-content:space-between}
header,p,small{color:var(--muted);font-size:14px}
.layout{display:grid;grid-template-columns:33% 1fr;gap:6%;align-items:center;margin:6vh auto}
.player{background:var(--surface);border:1px solid var(--line);border-radius:28px;padding:12% 10%;text-align:center;box-shadow:var(--shadow-soft)}
.disc,.disc span,.disc:after,.play,.icon{border-radius:50%;display:grid;place-items:center;aspect-ratio:1}
.disc{position:relative;background:repeating-radial-gradient(circle,transparent 0 3px,#ffffff14 3px 4px),conic-gradient(#262728,#545452,#252628,#333,#55534e,#262728);box-shadow:0 12px 22px #321a1026;animation:turn 9s linear infinite paused}
.spin{animation-play-state:running}
@keyframes turn{to{transform:rotate(360deg)}}
.disc span{width:40%;background:var(--label);color:white;font:12px var(--font-mono);padding-bottom:14%;box-shadow:0 0 0 5px #191918}
.disc:after{content:'';position:absolute;width:5%;background:var(--surface)}
h1,h2{font:400 42px/1.5 var(--font-serif)}
h2{font-size:23px;margin:28px auto 4px}
progress{display:block;width:100%;height:6px;margin:24px 0 6px;accent-color:var(--label)}
.controls{justify-content:center;gap:24px}
.play,.icon{width:52px;background:var(--label);color:white}
nav{margin:24px 0 12px}
nav button,article a{border-radius:30px;border:1px solid var(--line-strong);padding:7px 15px;font-size:14px;white-space:nowrap}
nav [aria-pressed=true],nav button:hover,article a:hover{background:var(--clay);color:white}
article{padding:16px 0;border-top:1px solid var(--line)}
.track{flex:1;text-align:left;gap:16px}
.icon{width:36px;font-size:12px;flex:none}
strong{font-size:18px;font-weight:500}
em{font:12px var(--font-mono);border:1px solid currentColor;border-radius:6px;padding:2px 5px;margin-left:8px}
em,.active strong,.track:hover,header a:hover{color:var(--label,var(--clay))}
small{display:block;font-size:13px;margin-top:5px}
@media(max-width:840px){
.layout{display:flex;flex-direction:column;align-items:stretch;margin:22px 0;gap:18px}
.player{padding:16px;display:grid;grid-template-columns:24% 1fr;column-gap:20px}
.disc{grid-row:1/6;align-self:center}.disc span{font-size:0}
h2{margin:0;font-size:18px}progress{margin:8px 0 0}.play{width:40px}
article{flex-wrap:wrap;gap:8px}article a,nav button{padding:7px 11px}
}
@media(max-width:560px){.track{flex-basis:100%}article a:first-of-type{margin-left:52px}}
@media(prefers-reduced-motion:reduce){.disc{animation:none}}
</style>
