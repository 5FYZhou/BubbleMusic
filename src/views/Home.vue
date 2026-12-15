<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { loadLearns } from '../data/rhythmLog'
import { steps } from '../core/pulse'
import { durationSteps } from '../core/duration'
import { echoSteps } from '../core/repertoire'
import scoreSlide from '../assets/scenes/slide-score.webp'
import cdSlide from '../assets/scenes/slide-cd.webp'

/**
 * 首页 = 一页封面 + 一个三张图的轮播。
 *
 * 轮播的三张卡分别对应三种练习目标，点图直接进对应课程：
 *   泡泡 → 跟着节拍均匀点击（第一层）
 *   乐谱 → 理解一拍 / 半拍 / 两拍（第二层）
 *   CD   → 复现听到的一小段节奏（第三层）
 */

const records = loadLearns()
const roundCount = computed(() => records.length)
const picker = ref<HTMLDialogElement>()
const choosing = ref(false)
const units = [
  { title: '跟上节拍', path: '/learn/L1', lessons: steps },
  { title: '认识时值', path: '/learn/L2', lessons: durationSteps },
  { title: '听音复现', path: '/learn/L3', lessons: echoSteps },
]
const latest = [...records].reverse().find(r => r.echoStep || r.durationStep || r.pulseStep)
const unitIndex = ref(latest?.echoStep ? 2 : latest?.durationStep ? 1 : 0)
const unit = computed(() => units[unitIndex.value]!)
function openPicker(catalog = false) {
  choosing.value = catalog
  picker.value?.showModal()
}

interface Slide {
  id: string
  label: string
  caption: string
  alt: string
  to: string
  img: string | null
}

const slides: Slide[] = [
  {
    id: 'bubble',
    label: '泡泡',
    caption: '跟着节拍均匀点击',
    alt: '泡泡：跟着节拍均匀点击',
    to: '/learn/L1',
    img: null,
  },
  {
    id: 'score',
    label: '乐谱',
    caption: '理解一拍、半拍、两拍的区别',
    alt: '乐谱：理解一拍、半拍、两拍的区别',
    to: '/learn/L2',
    img: scoreSlide,
  },
  {
    id: 'cd',
    label: 'CD',
    caption: '复现听到的一小段节奏',
    alt: 'CD：复现听到的一小段节奏',
    to: '/learn/L3',
    img: cdSlide,
  },
]

/** 支持 ?slide=1|2|3 直接打开某一张，方便演示与截图 */
const wanted = Number(new URLSearchParams(window.location.search).get('slide') ?? 1)
const index = ref(
  Number.isFinite(wanted) ? Math.min(slides.length - 1, Math.max(0, wanted - 1)) : 0,
)
const current = computed(() => slides[index.value] ?? slides[0]!)

function go(next: number) {
  index.value = (next + slides.length) % slides.length
}

function prev() {
  go(index.value - 1)
}

function next() {
  go(index.value + 1)
}

/* 滚动到哪，哪块淡入；只做一次 */
onMounted(() => {
  document.title = 'BubbleMusic · 听四拍，按回来'
  const items = document.querySelectorAll<HTMLElement>('[data-reveal]')
  if (!('IntersectionObserver' in window)) {
    items.forEach((el) => el.classList.add('is-in'))
    return
  }
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('is-in')
          io.unobserve(e.target)
        }
      })
    },
    { rootMargin: '0px 0px -12% 0px', threshold: 0.12 },
  )
  items.forEach((el) => io.observe(el))
  window.setTimeout(() => {
    items.forEach((el) => {
      if (el.getBoundingClientRect().top < window.innerHeight) el.classList.add('is-in')
    })
  }, 900)
})
</script>

<template>
  <main class="home">
    <header class="top">
      <router-link to="/" class="wordmark">
        <span class="mark-dot"></span>
        <span>Bubble<span class="thin">Music</span></span>
      </router-link>
      <nav class="top-nav">
        <button type="button" class="nav-link" @click="openPicker(true)">课程</button>
        <router-link class="nav-link" to="/library">乐库</router-link>
        <router-link to="/records" class="nav-link">
          记录<span v-if="roundCount" class="nav-count">{{ roundCount }}</span>
        </router-link>
      </nav>
    </header>

    <section class="hero">
      <div class="hero-copy">
        <h1>BubbleMusic</h1>
        <p class="lead-line">节奏感不强？不理解半拍、一拍、两拍？</p>
        <p class="lead-line">哪怕只是想演奏一小段音乐？</p>
        <div class="hero-actions">
          <button type="button" class="btn-clay" @click="openPicker()">
            开始学习 <span class="arr">→</span>
          </button>
        </div>
      </div>

      <div class="hero-art">
        <div class="carousel">
          <button type="button" class="arrow prev" aria-label="上一张" @click="prev">‹</button>

          <Transition name="swap" mode="out-in">
            <router-link :key="current.id" :to="current.to" class="slide" :aria-label="current.alt">
              <div class="slide-visual">
                <div v-if="!current.img" class="dial">
                  <span class="dial-ticks"></span>
                  <span class="dial-ring ring-a"></span>
                  <span class="dial-ring ring-b"></span>
                  <span class="sat sat-a"></span>
                  <span class="sat sat-b"></span>
                  <span class="sat sat-c"></span>
                  <span class="hero-bubble">
                    <span class="bubble-gloss"></span>
                    <span class="bubble-shade"></span>
                  </span>
                </div>
                <img v-else :src="current.img" :alt="current.alt" />
              </div>
              <p class="slide-caption">{{ current.caption }}</p>
            </router-link>
          </Transition>

          <button type="button" class="arrow next" aria-label="下一张" @click="next">›</button>
        </div>

        <div class="dots" role="tablist" aria-label="切换首页模块">
          <button
            v-for="(s, i) in slides"
            :key="s.id"
            type="button"
            class="dot"
            :class="{ active: i === index }"
            role="tab"
            :aria-selected="i === index"
            :aria-label="s.label"
            @click="go(i)"
          ></button>
        </div>
      </div>
    </section>
    <dialog ref="picker" aria-labelledby="picker-title" @click.self="picker?.close()">
      <div class="picker-body">
        <button class="close" aria-label="关闭" @click="picker?.close()">×</button>
        <small>BubbleMusic</small>
        <h2 id="picker-title">{{ choosing ? '选择想练的小节' : '今天想怎么练？' }}</h2>
        <template v-if="!choosing">
          <router-link class="choice quick" to="/quick"><div>快速体验 <small>约 5 分钟</small><p>先测再练，看看自己的前后变化</p></div><span>→</span></router-link>
          <router-link class="choice" to="/learn/L1"><div>从零开始<p>从第一课开始，循序渐进学节奏</p></div><span>→</span></router-link>
          <button class="choice" @click="choosing=true"><div>自由练习<p>按单元挑选想练的小节</p></div><span>→</span></button>
        </template>
        <template v-else>
          <div class="units">
            <button v-for="(u,i) in units" :key="u.path" :aria-pressed="unitIndex===i" @click="unitIndex=i">0{{ i+1 }}　{{ u.title }}</button>
          </div>
          <router-link v-for="(lesson,i) in unit.lessons" :key="lesson.title" class="lesson-link"
            :to="{path:unit.path,query:{step:i+1}}">
            <span class="mono">{{ String(i+1).padStart(2,'0') }}</span>{{ lesson.title }}
            <small v-if="(unitIndex===2 ? latest?.echoStep : unitIndex ? latest?.durationStep : latest?.pulseStep)===i+1">上次练习</small>
            <span>→</span>
          </router-link>
        </template>
      </div>
    </dialog>
  </main>
</template>

<style scoped>
dialog{margin:auto;width:min(440px,92vw);max-height:88dvh;border:1px solid var(--line);border-radius:24px;background:var(--surface);color:var(--ink);box-shadow:var(--shadow-lift)}
dialog::backdrop{background:rgba(44,33,23,.32);backdrop-filter:blur(5px)}
.picker-body{padding:clamp(20px,5vw,34px)}
.picker-body h2{font:400 26px/1.4 var(--font-serif);margin:5px 0 22px}
.picker-body small{color:var(--clay);letter-spacing:.06em}
.close{float:right;font-size:24px;line-height:1;width:32px;height:32px;color:var(--muted)}
.choice,.lesson-link,.units{display:flex;align-items:center;width:100%;gap:10px;font-size:16px;color:var(--ink-soft)}
.choice{border:1px solid var(--line-strong);border-radius:14px;padding:15px;margin-top:10px;background:var(--surface-2)}
.choice{text-align:left;font-weight:500}
.choice.quick{background:var(--clay-wash);border-color:var(--clay)}
.choice p{font-size:13px;font-weight:400;margin-top:4px;color:var(--ink-soft)}
.choice small{margin-left:6px;font-size:12px}
.choice span,.lesson-link span:last-child{margin-left:auto;color:var(--clay)}
.units{background:var(--bg-deep);border-radius:12px;padding:4px;margin-bottom:12px;gap:2px}
.units button{flex:1;padding:9px 0;border-radius:9px;font-size:14px}
.units button[aria-pressed=true]{background:var(--clay);color:white}
.lesson-link{padding:11px 3px;border-bottom:1px solid var(--line)}
.lesson-link .mono,.lesson-link small{font-size:12px}
.choice:hover,.lesson-link:hover{color:var(--clay);background:var(--clay-wash)}
.home {
  min-height: 100vh;
  padding: 0 clamp(20px, 4vw, 64px);
  max-width: 1520px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  background: transparent;
}

/* 顶栏 */
.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 26px 0 18px;
  border-bottom: 1px solid var(--line);
}
.wordmark {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-size: 18px;
  font-weight: 500;
  letter-spacing: 0.02em;
  color: var(--ink);
}
.wordmark .thin {
  color: var(--muted);
  font-weight: 300;
}
.mark-dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: radial-gradient(circle at 32% 30%, #fff 0%, #f0c9b4 42%, var(--clay-light) 100%);
  box-shadow: 0 0 0 1px rgba(180, 82, 47, 0.18);
}
.top-nav {
  display: flex;
  gap: 26px;
  font-size: 14.5px;
  color: var(--muted);
}
.nav-link {
  position: relative;
  padding-bottom: 3px;
  transition: color 0.25s var(--ease);
}
.nav-link::after {
  content: '';
  position: absolute;
  left: 0;
  right: 100%;
  bottom: 0;
  height: 1px;
  background: var(--clay);
  transition: right 0.3s var(--ease);
}
.nav-link:hover {
  color: var(--ink);
}
.nav-link:hover::after {
  right: 0;
}
.nav-link .nav-count {
  margin-left: 5px;
  font-size: 12.5px;
  color: var(--clay);
  font-variant-numeric: tabular-nums;
  vertical-align: 0.06em;
}

/* Hero */
.hero {
  flex: 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(400px, 1fr);
  gap: clamp(28px, 3.4vw, 64px);
  align-items: center;
  padding: clamp(28px, 4vh, 64px) 0 clamp(24px, 3vh, 48px);
}
.hero-copy {
  animation: rise 0.7s var(--ease) both;
}
h1 {
  margin: 0 0 26px;
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: clamp(40px, 4.4vw, 68px);
  line-height: 1.06;
  letter-spacing: -0.01em;
  color: var(--ink);
}
.lead-line {
  max-width: 30em;
  font-size: clamp(15.5px, 1.15vw, 18px);
  line-height: 1.95;
  color: var(--muted);
}
.lead-line + .lead-line {
  margin-top: 2px;
}
.hero-actions {
  display: flex;
  align-items: center;
  gap: 22px;
  margin-top: 30px;
  flex-wrap: wrap;
}
.btn-clay {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 14px 24px 14px 26px;
  border-radius: var(--r-pill);
  background: var(--clay);
  color: #fdf7ee;
  font-size: 16px;
  letter-spacing: 0.04em;
  box-shadow: 0 16px 30px -18px rgba(120, 52, 28, 0.85);
  transition: transform 0.28s var(--ease), box-shadow 0.28s var(--ease), background 0.2s;
}
.btn-clay .arr {
  transition: transform 0.3s var(--ease);
}
.btn-clay:hover {
  background: #a8482a;
  transform: translateY(-2px);
  box-shadow: 0 22px 36px -18px rgba(120, 52, 28, 0.9);
}
.btn-clay:hover .arr {
  transform: translateX(4px);
}

/* 右：三张卡的轮播 */
.hero-art {
  --art: clamp(250px, 21vw, 330px);
  animation: rise 0.9s var(--ease) 0.12s both;
}

.carousel {
  position: relative;
}

.slide {
  display: block;
  padding: 22px 24px 20px;
  border-radius: 30px;
  background: linear-gradient(170deg, #fffdf7 0%, #f8f1e2 58%, #f0e3ce 100%);
  border: 1px solid rgba(211, 199, 178, 0.6);
  box-shadow: var(--shadow-soft);
  text-align: center;
  color: inherit;
  transition: transform 0.35s var(--ease), box-shadow 0.35s var(--ease);
}

.slide:hover {
  transform: translateY(-4px);
  box-shadow: 0 30px 50px -34px rgba(96, 66, 44, 0.6);
}

/* 三张卡高度一致：图形区用同一个固定高度，图片在框内缩放 */
.slide-visual {
  display: grid;
  place-items: center;
  height: var(--art);
}

.slide-visual img {
  max-height: calc(var(--art) - 8px);
  max-width: 90%;
  width: auto;
  filter: drop-shadow(0 20px 26px rgba(110, 82, 56, 0.22));
  transition: transform 0.4s var(--ease);
}

.slide:hover .slide-visual img {
  transform: scale(1.03) rotate(-1deg);
}

.slide-caption {
  margin-top: 6px;
  font-size: 15px;
  letter-spacing: 0.02em;
  color: var(--ink-soft);
}

.slide:hover .slide-caption {
  color: var(--clay);
}

/* 左右箭头 */
.arrow {
  position: absolute;
  top: 50%;
  z-index: 2;
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  padding-bottom: 3px;
  border-radius: 50%;
  border: 1px solid rgba(211, 199, 178, 0.9);
  background: rgba(255, 253, 247, 0.94);
  color: var(--ink);
  font-size: 24px;
  line-height: 1;
  cursor: pointer;
  transform: translateY(-50%);
  box-shadow: 0 10px 22px -14px rgba(96, 66, 44, 0.7);
  transition: all 0.22s var(--ease);
}

.arrow:hover {
  background: #fff;
  color: var(--clay);
  transform: translateY(-50%) scale(1.08);
}

.arrow.prev {
  left: -22px;
}

.arrow.next {
  right: -22px;
}

/* 下方的圆点 */
.dots {
  display: flex;
  justify-content: center;
  gap: 10px;
  margin-top: 18px;
}

.dot {
  width: 9px;
  height: 9px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: rgba(150, 130, 110, 0.3);
  cursor: pointer;
  transition: all 0.25s var(--ease);
}

.dot:hover {
  background: rgba(150, 130, 110, 0.55);
}

.dot.active {
  background: var(--clay);
  transform: scale(1.28);
}

/* 切卡动画 */
.swap-enter-active,
.swap-leave-active {
  transition: opacity 0.22s ease, transform 0.22s ease;
}

.swap-enter-from {
  opacity: 0;
  transform: translateX(14px);
}

.swap-leave-to {
  opacity: 0;
  transform: translateX(-14px);
}
.dial {
  position: relative;
  width: min(100%, var(--art));
  aspect-ratio: 1;
  margin: 0 auto;
  display: grid;
  place-items: center;
}
.dial-ticks {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: repeating-conic-gradient(
    from 0deg,
    rgba(140, 124, 100, 0.5) 0deg 0.9deg,
    transparent 0.9deg 10deg
  );
  -webkit-mask: radial-gradient(circle, transparent 87.5%, #000 88.5%, #000 92%, transparent 93%);
  mask: radial-gradient(circle, transparent 87.5%, #000 88.5%, #000 92%, transparent 93%);
  opacity: 0.75;
}
.dial-ring {
  position: absolute;
  border-radius: 50%;
  border: 1px dashed rgba(180, 82, 47, 0.22);
}
.ring-a {
  inset: 12%;
}
.ring-b {
  inset: 26%;
  border-style: solid;
  border-color: rgba(120, 110, 92, 0.14);
}

/* 气泡边上飘着的几颗小泡：让这张卡像活的，而不是一张插图 */
.sat {
  position: absolute;
  border-radius: 50%;
  background:
    radial-gradient(circle at 34% 28%, #fffdf7 0%, rgba(255, 253, 247, 0) 48%),
    radial-gradient(circle at 70% 80%, #f4cdb9, #d38763);
  box-shadow: 0 6px 14px -8px rgba(120, 52, 28, 0.55), inset 0 0 0 1px rgba(255, 255, 255, 0.35);
  pointer-events: none;
  opacity: 0.85;
}
.sat-a {
  width: 26px;
  height: 26px;
  top: 13%;
  right: 17%;
  animation: drift 9s ease-in-out infinite;
}
.sat-b {
  width: 14px;
  height: 14px;
  top: 27%;
  left: 15%;
  animation: drift 11s ease-in-out 1.4s infinite reverse;
}
.sat-c {
  width: 9px;
  height: 9px;
  bottom: 21%;
  left: 23%;
  animation: drift 7.5s ease-in-out 0.6s infinite;
}
.hero-bubble {
  position: relative;
  width: 64%;
  aspect-ratio: 1;
  border-radius: 50%;
  background:
    radial-gradient(34% 22% at 30% 23%, rgba(255, 255, 255, 0.96) 0%, rgba(255, 255, 255, 0) 72%),
    radial-gradient(circle at 34% 26%, #fffaf3 0%, rgba(255, 250, 243, 0) 46%),
    radial-gradient(circle at 68% 78%, #f5cdba 0%, #e5a184 44%, #c5643e 100%);
  box-shadow:
    0 30px 50px -26px rgba(120, 52, 28, 0.55),
    inset 0 0 0 1px rgba(255, 255, 255, 0.42),
    inset 0 -22px 38px rgba(140, 66, 40, 0.3),
    inset 0 12px 22px rgba(255, 255, 255, 0.55);
  transition: transform 0.24s var(--ease), box-shadow 0.24s var(--ease);
  animation: breathe 5.2s ease-in-out infinite;
}
.hero-bubble::after {
  content: '';
  position: absolute;
  top: 30%;
  right: 24%;
  width: 8%;
  aspect-ratio: 1;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.85);
  filter: blur(1px);
}
.hero-bubble:hover {
  transform: scale(1.03);
}
.hero-bubble:active {
  transform: scale(0.94);
}
.dial.ringing .hero-bubble {
  animation: none;
  box-shadow:
    0 30px 54px -22px rgba(120, 52, 28, 0.6),
    0 0 0 10px rgba(217, 119, 87, 0.16),
    inset 0 -14px 26px rgba(140, 66, 40, 0.2);
}
.bubble-gloss {
  position: absolute;
  inset: 13% 16% 54% 15%;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.68);
  filter: blur(8px);
}
.bubble-shade {
  position: absolute;
  inset: 58% 18% 12% 26%;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(150, 62, 34, 0.28), transparent 68%);
  filter: blur(10px);
}
.ripple {
  position: absolute;
  width: 56%;
  aspect-ratio: 1;
  border-radius: 50%;
  border: 1.5px solid rgba(180, 82, 47, 0.45);
  animation: ripple 0.9s var(--ease) forwards;
  pointer-events: none;
}

/* 数字带 */
.band {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
  padding: 26px 0;
}
.band-item {
  display: flex;
  align-items: baseline;
  gap: 14px;
  padding: 0 22px;
  border-left: 1px solid var(--line);
}
.band-item:first-child {
  border-left: none;
  padding-left: 0;
}
.band-item b {
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: clamp(30px, 3vw, 42px);
  line-height: 1;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}
.band-item span {
  font-size: 14px;
  line-height: 1.5;
  color: var(--muted);
}

/* 四课 */
.path {
  padding: clamp(52px, 7vh, 86px) 0 clamp(30px, 4vh, 48px);
}
.sec-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 32px;
  margin-bottom: 28px;
}
.sec-head h2 {
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: clamp(30px, 3.2vw, 44px);
  letter-spacing: -0.01em;
  color: var(--ink);
}
.sec-head p {
  max-width: 36em;
  font-size: 15.5px;
  line-height: 1.8;
  color: var(--muted);
  text-align: right;
}
.path-list {
  list-style: none;
  border-top: 1px solid var(--line);
}
.path-row {
  position: relative;
  display: grid;
  grid-template-columns: 80px minmax(0, 1fr) 210px 112px;
  align-items: center;
  gap: 24px;
  padding: 28px 18px 28px 8px;
  border-bottom: 1px solid var(--line);
  transition: background 0.3s var(--ease), padding 0.3s var(--ease);
}
.path-row:hover {
  background: linear-gradient(90deg, rgba(255, 253, 247, 0.9), rgba(255, 253, 247, 0));
  padding-left: 20px;
}
.idx {
  font-size: 14px;
  letter-spacing: 0.08em;
  color: var(--faint);
}
.path-row.done .idx {
  color: var(--clay);
}
.row-head {
  display: flex;
  align-items: baseline;
  gap: 18px;
  flex-wrap: wrap;
}
.row-head h3 {
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: clamp(21px, 2vw, 27px);
  color: var(--ink);
  letter-spacing: 0.01em;
}
.row-meta {
  font-size: 13px;
  letter-spacing: 0.06em;
  color: var(--faint);
}
.row-goal {
  margin-top: 6px;
  font-size: 15.5px;
  line-height: 1.7;
  color: var(--muted);
  max-width: 48em;
}
.row-state {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-start;
}
.pct {
  font-family: var(--font-serif);
  font-size: 28px;
  line-height: 1.1;
  color: var(--sage);
  font-variant-numeric: tabular-nums;
}
.state-note {
  font-size: 13px;
  color: var(--faint);
  letter-spacing: 0.03em;
}
.row-go {
  justify-self: end;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 14.5px;
  color: var(--ink-soft);
  padding: 9px 16px;
  border: 1px solid var(--line-strong);
  border-radius: var(--r-pill);
  transition: all 0.28s var(--ease);
  white-space: nowrap;
}
.row-go:hover {
  background: var(--clay);
  border-color: var(--clay);
  color: #fdf7ee;
}
.row-go:hover .arr {
  transform: translateX(3px);
}
.row-go .arr {
  transition: transform 0.28s var(--ease);
}

/* 五步 */
.steps {
  padding: 26px 0 clamp(46px, 6vh, 72px);
}
.steps-kicker {
  font-size: 12.5px;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: var(--faint);
  margin-bottom: 18px;
}
.step-list {
  list-style: none;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 1px;
  background: var(--line);
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  overflow: hidden;
}
.step-list li {
  background: rgba(251, 248, 240, 0.86);
  padding: 20px 18px 22px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.step-no {
  font-size: 12.5px;
  color: var(--faint);
}
.step-list b {
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: 19px;
  color: var(--ink);
}
.step-v {
  font-size: 14px;
  line-height: 1.65;
  color: var(--muted);
}

/* 夜空段 */
.night {
  position: relative;
  margin: 0 calc(-1 * clamp(20px, 4vw, 64px));
  min-height: clamp(360px, 46vh, 520px);
  display: flex;
  align-items: center;
  overflow: hidden;
  background: var(--night);
}
.night-bg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 14%;
  transform: scaleX(-1);
  opacity: 0.92;
  filter: brightness(0.92) saturate(0.94);
}
.night-scrim {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(90deg, rgba(18, 16, 12, 0.94) 0%, rgba(18, 16, 12, 0.66) 46%, rgba(18, 16, 12, 0.28) 100%),
    linear-gradient(0deg, rgba(18, 16, 12, 0.6), rgba(18, 16, 12, 0) 55%);
}
.night-inner {
  position: relative;
  width: 100%;
  max-width: 1520px;
  margin: 0 auto;
  padding: clamp(40px, 6vh, 64px) clamp(20px, 4vw, 64px);
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(260px, 0.72fr);
  gap: 40px;
  align-items: center;
}
.night-copy {
  position: relative;
  z-index: 1;
  color: #f5efe2;
  max-width: 30em;
}
.eyebrow.light {
  color: rgba(245, 239, 226, 0.62);
}
.eyebrow.light::before {
  background: var(--clay-light);
}
.night-copy h2 {
  margin: 18px 0 16px;
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: clamp(36px, 3.8vw, 56px);
  line-height: 1.12;
  letter-spacing: -0.01em;
}
.night-lede {
  font-size: 16px;
  line-height: 1.9;
  color: rgba(245, 239, 226, 0.7);
  max-width: 30em;
}
.night-go {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  margin-top: 28px;
  padding-bottom: 4px;
  font-size: 15px;
  color: #f5efe2;
  border-bottom: 1px solid rgba(245, 239, 226, 0.4);
  transition: gap 0.3s var(--ease), border-color 0.3s;
}
.night-go:hover {
  gap: 16px;
  border-color: var(--clay-light);
  color: #ffd9c6;
}
/* 页脚 */
.foot {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 24px;
  padding: 30px 0 38px;
  border-top: 1px solid var(--line);
  margin-top: 0;
}
.foot-left .mono {
  font-size: 12px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--faint);
}
.foot-left p {
  margin-top: 8px;
  font-size: 13.5px;
  color: var(--muted);
}
.foot-left .credit {
  margin-top: 3px;
  font-size: 12px;
  color: var(--faint);
}
.foot-right {
  display: flex;
  gap: 24px;
  font-size: 13.5px;
  color: var(--muted);
}
.foot-right a:hover {
  color: var(--clay);
}

/* 动效 */
@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(18px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@keyframes breathe {
  0%,
  100% {
    transform: scale(1);
  }
  50% {
    transform: scale(1.018);
  }
}
@keyframes ripple {
  from {
    transform: scale(0.9);
    opacity: 0.7;
  }
  to {
    transform: scale(1.55);
    opacity: 0;
  }
}
@keyframes drift {
  0%,
  100% {
    transform: translate(0, 0);
  }
  33% {
    transform: translate(5px, -8px);
  }
  66% {
    transform: translate(-4px, 4px);
  }
}

[data-reveal] {
  opacity: 0;
  transform: translateY(22px);
  transition: opacity 0.7s var(--ease), transform 0.7s var(--ease);
  transition-delay: calc(var(--i, 0) * 60ms);
}
[data-reveal].is-in {
  opacity: 1;
  transform: none;
}

/* 窄屏 */
/* —— 读得清：首页的小字也抬一档 —— */
.eyebrow {
  font-size: 13px;
}
.disc-label {
  font-size: 13.5px;
}
.disc-foot {
  font-size: 14px;
}
.row-meta {
  font-size: 14px;
}
.state-note {
  font-size: 14px;
}
.steps-kicker {
  font-size: 13px;
}
.step-no {
  font-size: 13px;
}

@media (max-width: 1080px) {
  .hero {
    grid-template-columns: minmax(0, 1fr) minmax(220px, 300px);
    gap: clamp(18px, 3vw, 32px);
    padding: clamp(26px, 5vh, 52px) 0 clamp(28px, 4vh, 48px);
  }
  h1 {
    font-size: clamp(34px, 6vw, 60px);
    margin: 14px 0 16px;
  }
  .lede {
    font-size: 16px;
    line-height: 1.72;
  }
  .hero-actions {
    margin-top: 22px;
    gap: 18px;
  }
  .disc-card {
    max-width: none;
    margin: 0;
    padding: 14px 12px 12px;
    border-radius: 22px;
  }
  .disc-label {
    font-size: 11px;
    letter-spacing: 0.14em;
  }
  .dial {
    width: 100%;
  }
  .disc-foot {
    font-size: 11.5px;
  }
  .art-sticker {
    display: none;
  }
  .band {
    grid-template-columns: repeat(2, 1fr);
    gap: 20px 0;
  }
  .band-item:nth-child(3) {
    border-left: none;
    padding-left: 0;
  }
  .sec-head {
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
  }
  .sec-head p {
    text-align: left;
  }
  .path-row {
    grid-template-columns: 52px minmax(0, 1fr) 120px;
    row-gap: 14px;
  }
  .row-go {
    grid-column: 2 / 4;
    justify-self: start;
  }
  .step-list {
    grid-template-columns: repeat(3, 1fr);
  }
  .night-inner {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 840px) {
  .hero {
    grid-template-columns: 1fr;
    gap: 26px;
  }
  .disc-card {
    max-width: 420px;
    margin: 0 auto;
    padding: 18px 16px 16px;
    border-radius: 26px;
  }
  .disc-label {
    font-size: 12px;
  }
  .disc-foot {
    font-size: 12.5px;
  }
  .art-sticker {
    display: block;
    width: 96px;
  }
}

@media (max-width: 680px) {
  .home {
    padding: 0 20px;
  }
  h1 {
    font-size: 42px;
  }
  .path-row {
    grid-template-columns: 40px minmax(0, 1fr);
    gap: 12px;
    padding: 20px 8px 20px 4px;
  }
  .row-go {
    grid-column: 2;
  }
  .row-state {
    grid-column: 2;
    flex-direction: row;
    align-items: baseline;
    gap: 10px;
  }
  .step-list {
    grid-template-columns: 1fr 1fr;
  }
  .band-item {
    padding: 0 14px;
  }
  .art-sticker {
    width: 92px;
    left: -14px;
    bottom: -22px;
  }
  .disc-card {
    padding: 20px 18px 18px;
    border-radius: 24px;
  }
  .dial {
    width: min(100%, 300px);
  }
  .foot {
    flex-direction: column;
    align-items: flex-start;
  }
}
@media(max-width:480px){
  .top{gap:10px;flex-wrap:wrap}
  .top-nav{gap:12px;white-space:nowrap}
  .wordmark{font-size:16px;gap:6px}
  .units button{font-size:12px}
  .lesson-link{font-size:14px;gap:6px}
}
</style>

