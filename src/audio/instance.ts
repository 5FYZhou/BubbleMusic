import { AudioEngine } from './engine'

/**
 * 全局唯一的音频引擎。
 *
 * 必须是单例，因为背景音乐要跨页面活着——游戏 60 秒结束时歌很可能才放到四分之一，
 * 硬切会非常突兀。用同一个引擎，音乐就能一直响到用户离开或者自己按停。
 */
export const engine = new AudioEngine()
