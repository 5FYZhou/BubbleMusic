/**
 * 上传队列：saveLearn 之后把记录异步送到后端。
 *
 * 原则：
 *   - 队列独立于 400 条本地历史，裁剪历史不会丢待传数据；
 *   - 一轮结束只入队一次，不在每次按键时请求；
 *   - 失败退避重试，校验失败(4xx)标记 failed 保留本地、不死循环；
 *   - VITE_API_BASE 为空时整段禁用，本地离线演示不报错；
 *   - 页码离开用 sendBeacon 兜底，评价补写按同一 id 幂等更新。
 */

const QUEUE_KEY = 'bubblemusic.sync.queue.v1'

export interface QueueItem {
  /** 轮次 id，用于评价补写时定位同一条 */
  id: string
  /** 完整记录快照（learnBatch 的单条结构） */
  record: Record<string, unknown>
  retries: number
  /** 下次允许发送的时间戳，0 表示立刻 */
  nextAt: number
  status: 'pending' | 'failed'
}

const API_BASE = String(import.meta.env.VITE_API_BASE ?? '').replace(/\/+$/, '')
const ENDPOINT = API_BASE ? `${API_BASE}/api` : ''

export function uploadEnabled(): boolean {
  return ENDPOINT.length > 0
}

function load(): QueueItem[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY)
    if (!raw) return []
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? (arr as QueueItem[]) : []
  } catch {
    return []
  }
}

let queue: QueueItem[] = load()

function persist(): void {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue))
  } catch {
    /* 存不下就不阻断练习 */
  }
}

export interface SyncStatus {
  enabled: boolean
  pending: number
  failed: number
}

export function syncStatus(): SyncStatus {
  return {
    enabled: uploadEnabled(),
    pending: queue.filter((q) => q.status === 'pending').length,
    failed: queue.filter((q) => q.status === 'failed').length,
  }
}

let sending = false

/** 入队并尝试发送；record 已是 learnBatch 的单条结构 */
export function enqueue(record: Record<string, unknown>): void {
  if (!uploadEnabled()) return
  const id = String(record.id ?? '')
  if (!id) return
  // 同一 id 再次入队（评价补写）：替换快照并重置为可发
  const at = queue.findIndex((q) => q.id === id)
  const item: QueueItem = { id, record, retries: 0, nextAt: 0, status: 'pending' }
  if (at >= 0) queue[at] = item
  else queue.push(item)
  persist()
  void flush()
}

/** 评价补写：用同一 id 的新快照覆盖，等待重发 */
export function updateQueued(record: Record<string, unknown>): void {
  enqueue(record)
}

/**
 * 补传：把浏览器本地历史记录整批重新入队。
 * 用于修复早期版本未上传、或队列被清空但本地记录仍在的情况。
 * 服务端按 (pid,id) 去重，重复入队不会产生重复数据。
 * 返回本次新入队的条数（已成功发送过的会被后端判重，安全）。
 */
export function enqueueRecords(records: Record<string, unknown>[]): number {
  if (!uploadEnabled()) return 0
  let added = 0
  for (const record of records) {
    const id = String(record.id ?? '')
    if (!id) continue
    const at = queue.findIndex((q) => q.id === id)
    const item: QueueItem = { id, record, retries: 0, nextAt: 0, status: 'pending' }
    if (at >= 0) queue[at] = item
    else { queue.push(item); added += 1 }
  }
  if (queue.length > 0) {
    persist()
    void flush()
  }
  return added
}

/** 把失败项重置为可发，供手动重试 */
export function retryFailed(): void {
  let changed = false
  for (const q of queue) {
    if (q.status === 'failed') {
      q.status = 'pending'
      q.retries = 0
      q.nextAt = 0
      changed = true
    }
  }
  if (changed) {
    persist()
    void flush()
  }
}

async function flush(): Promise<void> {
  if (sending || !uploadEnabled() || !navigator.onLine) return
  const now = Date.now()
  const next = queue.find((q) => q.status === 'pending' && q.nextAt <= now)
  if (!next) return

  sending = true
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'batch', schemaVersion: 2, records: [next.record] }),
    })
    if (res.ok) {
      queue = queue.filter((q) => q !== next)
    } else if (res.status >= 400 && res.status < 500) {
      // 校验失败：保留本地，标记 failed，不再自动重试
      next.status = 'failed'
      next.nextAt = 0
    } else {
      throw new Error(`HTTP ${res.status}`)
    }
  } catch {
    next.retries += 1
    next.nextAt = Date.now() + Math.min(60000, 1000 * 2 ** Math.min(next.retries, 6))
  } finally {
    sending = false
    persist()
  }
  // 还有可发的就继续，一次一条便于观察失败原因
  if (queue.some((q) => q.status === 'pending' && q.nextAt <= Date.now())) void flush()
}

/** 页面隐藏/关闭时用 sendBeacon 兜底，把到期项尽量发出去 */
function beaconFlush(): void {
  if (!uploadEnabled() || queue.length === 0) return
  const due = queue.filter((q) => q.status === 'pending')
  if (due.length === 0) return
  try {
    const ok = navigator.sendBeacon(
      ENDPOINT,
      new Blob([JSON.stringify({ action: 'batch', schemaVersion: 2, records: due.map((q) => q.record) })], {
        type: 'application/json',
      }),
    )
    // sendBeacon 返回 false 表示连入队都失败，必须保留待下次重试；
    // 返回 true 只代表已交给浏览器，无法确认服务端结果——但后端按 id 幂等，
    // 保守起见这里也保留，等下次 flush 收到确认再移除，避免"假成功"丢数据。
    if (!ok) {
      for (const q of due) { q.retries += 1; q.nextAt = Date.now() + 1000 }
      persist()
    }
  } catch {
    /* 发不出去就留到下次 */
  }
}

let mounted = false
/** 在 App.vue 挂载一次：网络恢复 / 页面重新可见 / 关闭时触发 */
export function startSync(): void {
  if (mounted) return
  mounted = true
  window.addEventListener('online', () => void flush())
  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void flush()
    else beaconFlush()
  })
  window.addEventListener('pagehide', beaconFlush)
  void flush()
}
