<script setup lang="ts">
import { useRoute } from 'vue-router'
import { quickReports } from '../core/quick'
import { correctRate,loadLearns,type LearnRecord } from '../data/rhythmLog'
import RatingPrompt from '../components/RatingPrompt.vue'

document.title='个人学习报告 · BubbleMusic'
const id=useRoute().params.id
const report=quickReports(loadLearns()).find(r=>r.id===id)
function value(row:LearnRecord){
  return row.level===1?(row.hits?row.meanAbs:null):Math.round(correctRate(row)*100)
}
function change(a:LearnRecord,b:LearnRecord){
  const x=value(a),y=value(b)
  if(x===null||y===null)return '暂无可比数据'
  if(a.level===1 && a.hits!==b.hits)return '命中数不同'
  if(x===y)return '持平'
  if(a.level===1)return (x>y?'减少 ':'增加 ')+Math.abs(y-x)+' ms'
  return (y>x?'提高 ':'下降 ')+Math.abs(y-x)+' 个百分点'
}
const cards=report?.pairs.map(({name,before,after},i)=>({
  name:i===0?'节拍偏差':name+'正确率',change:change(before,after),
  values:[before,after].map(r=>{
    const n=value(r)
    return {text:n===null?'—':n+(i===0?' ms':'%'),width:n===null?0:i===0?n/2:n,
      detail:i===0?'命中 '+r.hits+'/'+r.total:'正确 '+r.durationHits+'/'+r.total,
      extra:r.extras}
  })
}))
function advice(){
  const pairs=report!.pairs
  const beat=pairs[0].after
  if(!pairs.some(p=>p.after.hits))return '后测没有命中记录。请检查声音，等倒数结束再按下泡泡。'
  if(beat.hits<7 || beat.extras || beat.meanAbs>90)return '先练稳定节拍。前四拍轻声数拍，声音停下后保持同样的间隔。'
  if(correctRate(pairs[1].after)<.8)return '试试时值课。把两个半拍连起来数，遇到两拍长音时别急着松手。'
  if(correctRate(pairs[2].after)<.8)return '试试听音复现。先记住前四拍，再把后四拍的长音接上。'
  return '可以去乐库选一句没练过的旋律，试试能否把同样的节奏感用到新曲子里。'
}
</script>

<template>
  <main>
    <header><router-link to="/">← 首页</router-link><router-link to="/records">练习记录 ↗</router-link></header>
    <template v-if="report">
      <small class="mono">快速体验　 /　 {{ Math.floor(report.seconds/60) }} 分 {{ report.seconds%60 }} 秒</small>
      <h1>个人学习报告</h1>
      <p>节拍偏差越小越好，正确率越高越好。每项只比较本次体验的前后两轮。</p>
      <section>
        <article v-for="(card,i) in cards" :key="card.name">
          <h2>{{ card.name }}</h2>
          <strong>{{ card.change }}</strong>
          <div v-for="(v,j) in card.values" :key="j" class="metric">
            <div class="row"><span>{{ j?'后测':'前测' }}</span><b>{{ v.text }}</b></div>
            <div class="bar"><i :style="{width:v.width+'%'}" :class="{after:j}"></i></div>
            <small>{{ v.detail }} · 多按 {{ v.extra }} 次</small>
          </div>
          <p v-if="i===0">只计算命中的拍子，无命中时显示「—」。</p>
          <p v-else>起拍和时长都对才算正确，多按也计入总数。</p>
        </article>
      </section>
      <aside><b>下一步</b>　{{ advice() }}</aside>
      <RatingPrompt
        :rec-id="report.pairs[2].after.id"
        :solo="report.pairs[2].after.mode==='solo'"
      />
      <footer><router-link class="primary" to="/learn/L1">从零开始 →</router-link><router-link to="/library">去乐库</router-link></footer>
    </template>
    <p v-else>本机没有找到这次体验的完整记录。<router-link to="/quick">重新体验 →</router-link></p>
  </main>
</template>

<style scoped>
main{max-width:1120px;margin:auto;padding:24px clamp(16px,4vw,48px) 48px;text-align:center;color:var(--ink-soft)}
header,.row,footer{display:flex;align-items:center;justify-content:space-between}
header{border-bottom:1px solid var(--line);padding-bottom:18px;margin-bottom:5vh;font-size:14px}
main>small,strong,aside b,a:hover{color:var(--clay)}
h1,h2{font:400 clamp(32px,4vw,48px)/1.4 var(--font-serif);color:var(--ink);margin:10px 0}
p,.metric small{color:var(--muted);line-height:1.65;font-size:14px}
section{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin:32px auto 20px}
article{text-align:left;background:var(--surface);border:1px solid var(--line);padding:clamp(16px,2vw,28px);border-radius:24px;box-shadow:var(--shadow-soft)}
h2{font-size:22px;margin-top:0}
.metric{margin:20px 0}.metric small,article p{font-size:12px}
.bar{height:10px;margin:8px auto;border-radius:8px;background:var(--bg-deep)}
i{display:block;height:100%;border-radius:inherit;background:var(--clay)}.after{background:var(--sage)}
aside{background:var(--clay-wash);padding:16px 20px;border-radius:16px;line-height:1.7}
footer{justify-content:center;gap:26px;margin-top:28px}.primary{background:var(--clay);color:white;border-radius:36px;padding:14px 22px}
@media(max-width:760px){section{grid-template-columns:1fr}header{margin-bottom:22px}}
</style>
