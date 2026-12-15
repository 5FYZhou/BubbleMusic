/**
 * 参与者的匿名背景信息。
 *
 * 只在首次打开时问一次，选择存 localStorage；换浏览器/设备会重新问，
 * 这与匿名 pid 的现状一致（pid 本来就是浏览器级的）。
 */

export type Experience = 'none' | 'basic' | 'formal' | 'unknown'

const KEY = 'bubblemusic.experience'

export const EXPERIENCE_OPTIONS: { id: Exclude<Experience, 'unknown'>; label: string }[] = [
  { id: 'none', label: '没学过' },
  { id: 'basic', label: '学过一点' },
  { id: 'formal', label: '系统学过' },
]

export function experienceChosen(): boolean {
  try {
    return localStorage.getItem(KEY) !== null
  } catch {
    return false
  }
}

export function getExperience(): Experience {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'none' || v === 'basic' || v === 'formal' ? v : 'unknown'
  } catch {
    return 'unknown'
  }
}

export function setExperience(v: Exclude<Experience, 'unknown'>): void {
  try {
    localStorage.setItem(KEY, v)
  } catch {
    /* 存不下就只在本次生效 */
  }
}
