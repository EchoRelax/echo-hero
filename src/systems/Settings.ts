import type { Language } from '../i18n'
import { gameStorage, platform } from '../platform'
export type Quality = 'auto' | 'low' | 'high'
export interface Settings {
  muted: boolean
  master: number
  music: number
  effects: number
  quality: Quality
  language: Language
  languageManual?: boolean
}
const key = 'echo-hunt-settings'
const cisLocales = new Set(['ru', 'be', 'kk', 'uk', 'uz'])
export const defaultSettings: Settings = { muted: false, master: 0.7, music: 0.3, effects: 0.8, quality: 'auto', language: 'ru' }
export function loadSettings(): Settings {
  const target = import.meta.env.VITE_GAME_PLATFORM
  const yandexBuild = target === 'yandex' || platform.id === 'yandex'
  const crazyBuild = target === 'crazygames' || target === 'crazygames-basic'
  const locale = platform.locale?.toLowerCase().split(/[-_]/)[0]
  const initialLanguage: Language = yandexBuild
    ? (locale ? (cisLocales.has(locale) ? 'ru' : 'en') : 'ru')
    : (platform.enabled || crazyBuild)
      ? (locale === 'ru' ? 'ru' : 'en')
      : defaultSettings.language
  try {
    const data = JSON.parse(gameStorage.getItem(key) ?? '{}')
    const volume = (value: unknown, fallback: number) => typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback
    const savedLanguage = data?.language === 'en' || data?.language === 'ru' ? data.language : undefined
    const language = yandexBuild
      ? (data?.languageManual === true && savedLanguage ? savedLanguage : initialLanguage)
      : (savedLanguage ?? initialLanguage)
    return {
      language,
      languageManual: data?.languageManual === true ? true : undefined,
      muted: typeof data?.muted === 'boolean' ? data.muted : false,
      master: volume(data?.master, defaultSettings.master),
      music: volume(data?.music, defaultSettings.music),
      effects: volume(data?.effects, defaultSettings.effects),
      quality: ['auto', 'low', 'high'].includes(data?.quality) ? data.quality : 'auto',
    }
  } catch { return { ...defaultSettings, language: initialLanguage } }
}
export function storeSettings(settings: Settings) {
  try { gameStorage.setItem(key, JSON.stringify(settings)); return true } catch { return false }
}
