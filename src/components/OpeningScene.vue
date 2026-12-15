<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * 开场动画：幕布从中间向上下分开 → 雪花玻璃球音乐盒旋转落到木桌上 →
 * 桌子另一头摆着钢琴，画面飘出音符 → 淡出，露出首页。
 *
 * 全部用 CSS / SVG 画，不用 3D 模型与图片，体积只有几 KB。
 * 点击任意处或按 Esc 可以跳过；系统开了"减少动态效果"时直接略过。
 */

const emit = defineEmits<{ done: [] }>()

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
const leaving = ref(false)
const totalMs = reduced ? 500 : 3600

let closeTimer = 0
let leaveTimer = 0

function close() {
  if (leaving.value) return
  leaving.value = true
  window.clearTimeout(closeTimer)
  leaveTimer = window.setTimeout(() => emit('done'), 620)
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') close()
}

onMounted(() => {
  closeTimer = window.setTimeout(close, totalMs)
  window.addEventListener('keydown', onKey)
})

onBeforeUnmount(() => {
  window.clearTimeout(closeTimer)
  window.clearTimeout(leaveTimer)
  window.removeEventListener('keydown', onKey)
})

/** 玻璃球里下的雪：位置、大小、下落速度都随机，看起来才不整齐 */
const flakes = Array.from({ length: 30 }, (_, i) => ({
  id: i,
  left: 6 + Math.random() * 88,
  top: Math.random() * 90,
  size: 2 + Math.random() * 3.4,
  delay: Math.random() * 5,
  dur: 4 + Math.random() * 3.4,
  drift: Math.round(Math.random() * 18 - 9),
}))

/** 从音乐盒里飘出来的音符 */
const notes = [
  { id: 0, glyph: '♪', x: 38, delay: 1.9, dur: 7.2, size: 38, tilt: -12 },
  { id: 1, glyph: '♫', x: 46, delay: 3.4, dur: 8.4, size: 32, tilt: 8 },
  { id: 2, glyph: '♪', x: 31, delay: 4.6, dur: 6.6, size: 26, tilt: -20 },
  { id: 3, glyph: '♩', x: 52, delay: 2.6, dur: 9, size: 30, tilt: 14 },
  { id: 4, glyph: '♪', x: 42, delay: 5.8, dur: 7.8, size: 34, tilt: -6 },
]
</script>

<template>
  <div class="opening" :class="{ leaving, reduced }" @click="close">
    <div class="stage">
      <div class="glow"></div>

      <!-- 木桌 -->
      <div class="table">
        <div class="table-top"></div>
        <div class="table-front"></div>
      </div>

      <!-- 桌子另一头的钢琴（立式，远看也认得出） -->
      <div class="piano" aria-hidden="true">
        <svg viewBox="0 0 300 250" fill="none">
          <defs>
            <linearGradient id="pianoBody" x1="0" y1="0" x2="0.75" y2="1">
              <stop offset="0" stop-color="#5d3c27" />
              <stop offset="0.6" stop-color="#3b2519" />
              <stop offset="1" stop-color="#211510" />
            </linearGradient>
            <linearGradient id="pianoLid" x1="0" y1="0" x2="1" y2="0.4">
              <stop offset="0" stop-color="#7d5236" />
              <stop offset="1" stop-color="#43291b" />
            </linearGradient>
          </defs>

          <!-- 顶部琴盖 -->
          <rect x="28" y="24" width="244" height="18" rx="5" fill="url(#pianoLid)" />
          <rect x="28" y="24" width="244" height="4" rx="2" fill="rgba(255, 214, 170, 0.32)" />

          <!-- 琴身 -->
          <rect x="36" y="42" width="228" height="170" rx="8" fill="url(#pianoBody)" />
          <rect x="44" y="52" width="212" height="52" rx="5" fill="rgba(255, 220, 180, 0.05)" />

          <!-- 谱架与谱纸 -->
          <rect x="84" y="86" width="132" height="9" rx="3" fill="#2a1911" />
          <rect x="98" y="95" width="104" height="30" rx="3" fill="#efe1c9" opacity="0.88" />
          <g stroke="#b7a68c" stroke-width="1.4" opacity="0.7">
            <line x1="108" y1="104" x2="192" y2="104" />
            <line x1="108" y1="111" x2="192" y2="111" />
            <line x1="108" y1="118" x2="176" y2="118" />
          </g>

          <!-- 键盘盖 + 键盘 -->
          <rect x="44" y="136" width="212" height="10" rx="3" fill="#33200f" />
          <rect x="46" y="146" width="208" height="28" rx="3" fill="#f6ead7" />
          <rect x="46" y="146" width="208" height="6" rx="2" fill="#d8c4a6" />
          <g fill="#241611">
            <rect x="66" y="146" width="7" height="17" />
            <rect x="88" y="146" width="7" height="17" />
            <rect x="110" y="146" width="7" height="17" />
            <rect x="140" y="146" width="7" height="17" />
            <rect x="162" y="146" width="7" height="17" />
            <rect x="184" y="146" width="7" height="17" />
            <rect x="206" y="146" width="7" height="17" />
            <rect x="228" y="146" width="7" height="17" />
          </g>

          <!-- 踏板 -->
          <g fill="#a06a30">
            <rect x="122" y="212" width="12" height="16" rx="2" />
            <rect x="144" y="212" width="12" height="16" rx="2" />
            <rect x="166" y="212" width="12" height="16" rx="2" />
          </g>

          <!-- 侧腿 -->
          <rect x="44" y="212" width="11" height="20" rx="2" fill="#241510" />
          <rect x="245" y="212" width="11" height="20" rx="2" fill="#241510" />
        </svg>
      </div>

      <!-- 雪花玻璃球音乐盒 -->
      <div class="globe-wrap">
        <div class="globe-shadow"></div>

        <div class="music-box">
          <div class="globe">
            <div class="globe-inner">
              <div class="scene-tree">
                <span class="tree-body"></span>
                <span class="tree-body s2"></span>
                <span class="tree-body s3"></span>
                <span class="tree-trunk"></span>
              </div>
              <div class="snow-floor"></div>
              <span
                v-for="f in flakes"
                :key="f.id"
                class="flake"
                :style="{
                  left: `${f.left}%`,
                  top: `${f.top}%`,
                  width: `${f.size}px`,
                  height: `${f.size}px`,
                  animationDelay: `${f.delay}s`,
                  animationDuration: `${f.dur}s`,
                  '--drift': `${f.drift}px`,
                }"
              ></span>
            </div>
            <span class="gloss"></span>
            <span class="gloss small"></span>
          </div>

          <div class="base">
            <span class="base-lip"></span>
            <span class="base-band"></span>
            <span class="wind-key"></span>
          </div>
        </div>
      </div>

      <!-- 飘出来的音符 -->
      <div class="notes" aria-hidden="true">
        <span
          v-for="n in notes"
          :key="n.id"
          class="note"
          :style="{
            left: `${n.x}%`,
            fontSize: `${n.size}px`,
            animationDelay: `${n.delay}s`,
            animationDuration: `${n.dur}s`,
            '--tilt': `${n.tilt}deg`,
          }"
          >{{ n.glyph }}</span
        >
      </div>
    </div>

    <div class="curtain top"><span class="curtain-edge"></span></div>
    <div class="curtain bottom"><span class="curtain-edge"></span></div>

    <button class="skip" type="button" @click.stop="close">跳过</button>
  </div>
</template>

<style scoped>
.opening {
  position: fixed;
  inset: 0;
  z-index: 80;
  overflow: hidden;
  background: #1b1210;
  transition: opacity 0.6s ease;
}

.opening.leaving {
  opacity: 0;
  pointer-events: none;
}

/* ---------- 舞台 ---------- */

.stage {
  position: absolute;
  inset: 0;
  perspective: 1300px;
  perspective-origin: 50% 62%;
  background:
    radial-gradient(60% 50% at 50% 42%, rgba(255, 214, 170, 0.22), transparent 70%),
    radial-gradient(90% 70% at 50% 110%, rgba(120, 62, 34, 0.55), transparent 65%),
    linear-gradient(180deg, #16100f 0%, #251714 46%, #3a231a 100%);
}

.glow {
  position: absolute;
  left: 50%;
  top: 34%;
  width: 62vmin;
  height: 62vmin;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255, 226, 186, 0.28), transparent 62%);
  filter: blur(6px);
  animation: glowIn 2.4s ease-out 0.6s both;
}

@keyframes glowIn {
  from {
    opacity: 0;
    transform: translate(-50%, -50%) scale(0.7);
  }
  to {
    opacity: 1;
    transform: translate(-50%, -50%) scale(1);
  }
}

/* ---------- 木桌 ---------- */

.table {
  position: absolute;
  left: -12%;
  right: -12%;
  bottom: -6%;
  height: 42%;
  perspective: 820px;
  perspective-origin: 50% 0%;
}

.table-top {
  position: absolute;
  inset: 0;
  transform: rotateX(64deg);
  transform-origin: 50% 0%;
  border-radius: 26px;
  background:
    repeating-linear-gradient(
      88deg,
      rgba(42, 23, 12, 0.28) 0 1px,
      rgba(0, 0, 0, 0) 1px 13px
    ),
    radial-gradient(70% 60% at 50% 22%, rgba(255, 214, 170, 0.22), transparent 72%),
    linear-gradient(180deg, #7f5230 0%, #684226 42%, #422917 100%);
  box-shadow:
    inset 0 40px 70px rgba(0, 0, 0, 0.4),
    inset 0 -30px 60px rgba(0, 0, 0, 0.35);
  animation: tableIn 1.1s ease-out 0.35s both;
}

.table-front {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 16%;
  background: linear-gradient(180deg, #4a2c19, #24140c);
}

@keyframes tableIn {
  from {
    opacity: 0;
    transform: rotateX(64deg) translateY(40px);
  }
  to {
    opacity: 1;
    transform: rotateX(64deg) translateY(0);
  }
}

/* ---------- 钢琴 ---------- */

.piano {
  position: absolute;
  right: 7%;
  bottom: 26%;
  width: min(21vw, 250px);
  transform-origin: 50% 100%;
  transform: rotateY(-12deg) rotateZ(1deg);
  filter: drop-shadow(0 20px 24px rgba(0, 0, 0, 0.5));
  animation: pianoIn 1.2s cubic-bezier(0.2, 0.9, 0.3, 1) 0.9s both;
}

@keyframes pianoIn {
  from {
    opacity: 0;
    transform: translateX(60px) rotateY(-12deg) rotateZ(1deg);
  }
  to {
    opacity: 1;
    transform: translateX(0) rotateY(-12deg) rotateZ(1deg);
  }
}

/* ---------- 玻璃球音乐盒 ---------- */

.globe-wrap {
  position: absolute;
  left: 47%;
  bottom: 25%;
  width: min(32vmin, 320px);
  transform-style: preserve-3d;
  transform: translateX(-50%);
  animation: drop 1.7s cubic-bezier(0.18, 0.92, 0.24, 1) 0.65s both;
}

@keyframes drop {
  0% {
    opacity: 0;
    transform: translateX(-50%) translateY(-72vh) rotateY(600deg) rotateZ(-12deg) scale(0.68);
  }
  10% {
    opacity: 1;
  }
  72% {
    transform: translateX(-50%) translateY(6px) rotateY(40deg) rotateZ(-2deg) scale(1.01);
  }
  86% {
    transform: translateX(-50%) translateY(-10px) rotateY(0deg) rotateZ(0deg) scale(1);
  }
  100% {
    transform: translateX(-50%) translateY(0) rotateY(0deg) rotateZ(0deg) scale(1);
  }
}

.globe-shadow {
  position: absolute;
  left: 50%;
  bottom: -14px;
  width: 78%;
  height: 26px;
  transform: translateX(-50%);
  border-radius: 50%;
  background: radial-gradient(ellipse, rgba(0, 0, 0, 0.55), transparent 72%);
  filter: blur(3px);
  opacity: 0;
  animation: shadowIn 1.7s ease-out 0.65s both;
}

@keyframes shadowIn {
  0% {
    opacity: 0;
    transform: translateX(-50%) scale(0.3);
  }
  72% {
    opacity: 0.55;
    transform: translateX(-50%) scale(1.05);
  }
  100% {
    opacity: 0.4;
    transform: translateX(-50%) scale(1);
  }
}

.music-box {
  position: relative;
  transform-origin: 50% 100%;
  animation: settle 0.5s ease-out 2.3s both;
}

@keyframes settle {
  0% {
    transform: scale(1, 1);
  }
  40% {
    transform: scale(1.06, 0.94);
  }
  100% {
    transform: scale(1, 1);
  }
}

.globe {
  position: relative;
  width: 100%;
  aspect-ratio: 1;
  border-radius: 50%;
  overflow: hidden;
  background:
    radial-gradient(circle at 34% 28%, rgba(255, 255, 255, 0.55), rgba(255, 255, 255, 0.06) 42%),
    radial-gradient(circle at 60% 78%, rgba(150, 190, 220, 0.28), transparent 62%),
    radial-gradient(circle at 50% 50%, rgba(255, 244, 226, 0.14), rgba(40, 60, 80, 0.24));
  box-shadow:
    inset 0 0 26px rgba(255, 255, 255, 0.45),
    inset 0 -18px 40px rgba(20, 40, 60, 0.35),
    0 0 40px rgba(255, 226, 186, 0.22);
  border: 1px solid rgba(255, 255, 255, 0.5);
}

.globe-inner {
  position: absolute;
  inset: 6%;
  border-radius: 50%;
  overflow: hidden;
  background:
    radial-gradient(80% 60% at 50% 24%, rgba(255, 250, 240, 0.22), transparent 70%),
    linear-gradient(180deg, rgba(60, 90, 120, 0.18), rgba(20, 40, 60, 0.32));
}

/* 球里的小雪松 */
.scene-tree {
  position: absolute;
  left: 50%;
  bottom: 12%;
  width: 46%;
  height: 62%;
  transform: translateX(-50%);
}

.tree-body,
.tree-trunk {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  border-radius: 2px;
}

.tree-body {
  bottom: 14%;
  width: 86%;
  height: 38%;
  background: linear-gradient(180deg, #2f6b4f, #1c4535);
  clip-path: polygon(50% 0, 100% 100%, 0 100%);
  filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.35));
}

.tree-body.s2 {
  bottom: 32%;
  width: 62%;
  height: 30%;
}

.tree-body.s3 {
  bottom: 50%;
  width: 40%;
  height: 24%;
}

.tree-trunk {
  bottom: 0;
  width: 10%;
  height: 16%;
  background: linear-gradient(180deg, #6b4326, #3a2418);
}

.snow-floor {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 18%;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.85), rgba(226, 236, 246, 0.9));
  border-radius: 50% 50% 0 0 / 40% 40% 0 0;
  filter: blur(0.6px);
}

.flake {
  position: absolute;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 0 6px rgba(255, 255, 255, 0.9);
  animation-name: snowfall;
  animation-timing-function: linear;
  animation-iteration-count: infinite;
}

@keyframes snowfall {
  0% {
    transform: translate3d(0, -10%, 0);
    opacity: 0;
  }
  12% {
    opacity: 0.95;
  }
  80% {
    opacity: 0.85;
  }
  100% {
    transform: translate3d(var(--drift, 0px), 420%, 0);
    opacity: 0;
  }
}

.gloss {
  position: absolute;
  left: 12%;
  top: 8%;
  width: 40%;
  height: 26%;
  border-radius: 50%;
  background: linear-gradient(160deg, rgba(255, 255, 255, 0.85), rgba(255, 255, 255, 0));
  transform: rotate(-22deg);
  filter: blur(1px);
  opacity: 0.7;
}

.gloss.small {
  left: 20%;
  top: 16%;
  width: 12%;
  height: 8%;
  opacity: 0.85;
}

/* 音乐盒底座 */
/* 音乐盒底座：宽度定死、高度按比例，避免百分比高度塌陷 */
.base {
  position: relative;
  width: 64%;
  aspect-ratio: 4.6 / 1;
  margin: -6% auto 0;
  border-radius: 6px 6px 10px 10px;
  background:
    linear-gradient(180deg, #b8843f 0%, #8a5c2a 46%, #5d3a18 100%);
  box-shadow:
    inset 0 2px 2px rgba(255, 236, 200, 0.55),
    0 12px 20px rgba(0, 0, 0, 0.45);
}

.base-lip {
  position: absolute;
  left: -5%;
  right: -5%;
  top: -24%;
  height: 50%;
  border-radius: 6px;
  background: linear-gradient(180deg, #d9a75e, #9a6a30);
  box-shadow: inset 0 1px 1px rgba(255, 245, 220, 0.6);
}

.base-band {
  position: absolute;
  left: 8%;
  right: 8%;
  top: 46%;
  height: 2px;
  background: rgba(90, 56, 22, 0.6);
  box-shadow: 0 1px 0 rgba(255, 230, 190, 0.35);
}

.wind-key {
  position: absolute;
  right: -8%;
  top: 26%;
  width: 14%;
  height: 46%;
  border-radius: 3px;
  background: linear-gradient(180deg, #e0b46a, #8d5c26);
  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.35);
}

/* ---------- 音符 ---------- */

.notes {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.note {
  position: absolute;
  bottom: 34%;
  color: rgba(255, 236, 205, 0.92);
  text-shadow: 0 0 14px rgba(255, 210, 150, 0.55);
  font-family: 'DM Serif Display', Georgia, serif;
  opacity: 0;
  animation-name: float-note;
  animation-timing-function: cubic-bezier(0.4, 0.1, 0.5, 1);
  animation-iteration-count: infinite;
}

@keyframes float-note {
  0% {
    opacity: 0;
    transform: translate3d(0, 0, 0) rotate(var(--tilt, 0deg)) scale(0.9);
  }
  14% {
    opacity: 0.95;
  }
  70% {
    opacity: 0.7;
  }
  100% {
    opacity: 0;
    transform: translate3d(26px, -46vh, 0) rotate(calc(var(--tilt, 0deg) + 14deg)) scale(1.05);
  }
}

/* ---------- 幕布 ---------- */

.curtain {
  position: absolute;
  left: 0;
  right: 0;
  height: 50.4%;
  background:
    repeating-linear-gradient(
      90deg,
      rgba(255, 255, 255, 0.045) 0 3px,
      rgba(0, 0, 0, 0) 3px 46px
    ),
    linear-gradient(180deg, #f7efe2 0%, #ece0cd 100%);
  z-index: 5;
  will-change: transform;
}

.curtain.top {
  top: 0;
  transform: translateY(0);
  animation: liftTop 1.05s cubic-bezier(0.76, 0, 0.24, 1) 0.15s both;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.2);
}

.curtain.bottom {
  bottom: 0;
  transform: translateY(0);
  animation: liftBottom 1.05s cubic-bezier(0.76, 0, 0.24, 1) 0.15s both;
  box-shadow: 0 -12px 40px rgba(0, 0, 0, 0.2);
}

.curtain-edge {
  position: absolute;
  left: 0;
  right: 0;
  height: 2px;
  background: linear-gradient(90deg, transparent, rgba(176, 122, 62, 0.55), transparent);
}

.curtain.top .curtain-edge {
  bottom: 0;
}

.curtain.bottom .curtain-edge {
  top: 0;
}

@keyframes liftTop {
  from {
    transform: translateY(0);
  }
  to {
    transform: translateY(-102%);
  }
}

@keyframes liftBottom {
  from {
    transform: translateY(0);
  }
  to {
    transform: translateY(102%);
  }
}

/* ---------- 跳过 ---------- */

.skip {
  position: absolute;
  right: 24px;
  bottom: 20px;
  z-index: 6;
  padding: 8px 18px;
  border-radius: 999px;
  border: 1px solid rgba(255, 236, 205, 0.4);
  background: rgba(0, 0, 0, 0.18);
  color: rgba(255, 240, 218, 0.85);
  font-size: 12px;
  letter-spacing: 0.08em;
  cursor: pointer;
  backdrop-filter: blur(4px);
  transition: all 0.2s ease;
}

.skip:hover {
  background: rgba(0, 0, 0, 0.32);
  color: #ffeeda;
}

/* 系统开了"减少动态效果"：不做位移动画，只淡入 */
.opening.reduced .curtain {
  animation: none;
  opacity: 0;
  pointer-events: none;
}

.opening.reduced .globe-wrap,
.opening.reduced .piano,
.opening.reduced .table-top,
.opening.reduced .glow,
.opening.reduced .globe-shadow {
  animation: none;
  opacity: 1;
}

.opening.reduced .globe-shadow {
  transform: translateX(-50%);
  opacity: 0.4;
}

.opening.reduced .note {
  display: none;
}
</style>
