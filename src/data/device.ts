/**
 * 设备与输入方式的被动探测。
 *
 * 只监听，不拦截、不改练习行为。每次 buildRecord 时快照当前会话的
 * 探测结果；sid 变化时重新累积，保证「一次访问」的口径和 sid 一致。
 */

export type DeviceType = 'desktop' | 'tablet' | 'phone' | 'unknown'
export type InputMethod = 'mouse' | 'keyboard' | 'touch' | 'pen'

let boundSid = ''
const methods = new Set<InputMethod>()

/** 依据 UA、触摸点数量和主指针类型推断设备形态 */
export function detectDeviceType(): DeviceType {
  try {
    const ua = navigator.userAgent
    const touchPoints = navigator.maxTouchPoints || 0
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false
    if (/ipad|tablet|playbook|silk/i.test(ua) || (coarse && touchPoints > 1 && !/mobile/i.test(ua)))
      return 'tablet'
    if (/mobi|iphone|ipod|android/i.test(ua) || (coarse && touchPoints >= 1)) return 'phone'
    if (touchPoints > 0 || coarse) return 'tablet'
    if (ua) return 'desktop'
  } catch {
    /* 拿不到就当未知 */
  }
  return 'unknown'
}

function notePointer(e: PointerEvent): void {
  const map: Record<string, InputMethod> = { mouse: 'mouse', touch: 'touch', pen: 'pen' }
  const m = map[e.pointerType]
  if (m) methods.add(m)
}

function noteKey(): void {
  methods.add('keyboard')
}

let listening = false
/** 被动挂载一次全局监听；在 App.vue 里调用 */
export function startDeviceWatch(): void {
  if (listening) return
  listening = true
  window.addEventListener('pointerdown', notePointer, { passive: true })
  window.addEventListener('keydown', noteKey, { passive: true })
}

/** 会话切换时清空累积的输入方式 */
function resetIfNewSession(sid: string): void {
  if (boundSid === sid) return
  boundSid = sid
  methods.clear()
}

/** 快照当前会话的输入方式；sid 变化会先清空再返回 */
export function snapshotInputMethods(sid: string): InputMethod[] {
  resetIfNewSession(sid)
  return [...methods]
}
