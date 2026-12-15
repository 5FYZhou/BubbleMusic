/**
 * 管理端 API 客户端。
 *
 * token 由用户在页面上输入，存 sessionStorage，只放进请求 body，不写进构建产物。
 * 后端网关把 HTTP body 直接作为 event，路由走 action 字段。
 */

import { syncStatus } from './sync'

const API_BASE = String(import.meta.env.VITE_API_BASE ?? '').replace(/\/+$/, '')
const ENDPOINT = API_BASE ? `${API_BASE}/api` : ''
const TOKEN_KEY = 'bubblemusic.admin.token'

export function getAdminToken(): string {
  try { return sessionStorage.getItem(TOKEN_KEY) || '' } catch { return '' }
}
export function setAdminToken(t: string): void {
  try { t ? sessionStorage.setItem(TOKEN_KEY, t) : sessionStorage.removeItem(TOKEN_KEY) } catch { /* ignore */ }
}
export function adminAvailable(): boolean {
  return ENDPOINT.length > 0
}

async function call<T = any>(action: string, extra: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, token: getAdminToken(), ...extra }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `HTTP ${res.status}`)
  }
  return data as T
}

export interface RoundRow {
  id: string
  pid: string
  lesson: string
  level: number
  step_id: string | null
  at: number
  hits: number
  total: number
  extras: number
  correct_rate: number | null
  mean_abs: number | null
  exercise: string | null
  mode: string
  version: string
  experience: string
  device_type: string
  [k: string]: unknown
}

export interface Summary {
  participants: number
  rounds: number
  avgCorrectRate: number | null
  avgMeanAbs: number | null
  avgDifficulty: number | null
  avgHintHelpful: number | null
  byLevel: Record<string, { rounds: number; avgCorrectRate: number | null }>
}

export const adminApi = {
  summary: () => call<Summary>('admin.summary'),
  rounds: (page: number, size: number, filters: Record<string, string>) =>
    call<{ ok: boolean; rows: RoundRow[]; page: number; size: number; range: string | null }>('admin.rounds', { page, size, ...filters }),
  exportUrl: () => ENDPOINT,
  exportFields: (filters: Record<string, string>) => ({ action: 'admin.export', token: getAdminToken(), ...filters }),
  sync: syncStatus,
}
