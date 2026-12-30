// Display preferences: appearance (light, dark or the system's), interface
// language (English, Simplified Chinese, or Chinese with pinyin) and where
// pinyin sits (above, the default, or below), on card answers and on
// interface text in the pinyin mode. Each is kept in its own localStorage key, so
// switching away from pinyin keeps the chosen placement. They never touch the
// learner's progress log.
//
// index.html applies the stored appearance before the first paint, with the
// same keys, so a dark page never flashes light.

import { useCallback, useEffect, useState } from 'react'

export type Appearance = 'light' | 'dark' | 'system'
export type Language = 'en' | 'zh' | 'zh-pinyin'
export type PinyinPosition = 'under' | 'over'

export type Controls = 'arrows' | 'wasd' | 'both'

export interface Preferences {
  controls: Controls
  appearance: Appearance
  shortcuts: 'on' | 'off'
  language: Language
  pinyinPosition: PinyinPosition
}

export const PREFERENCE_KEYS = {
  controls: 'huiyi.controls',
  appearance: 'huiyi.appearance',
  shortcuts: 'huiyi.shortcuts',
  language: 'huiyi.language',
  pinyinPosition: 'huiyi.pinyin-position',
} as const

/** Pinyin sits above the characters unless the learner chooses below (docs/interface.md). */
export const DEFAULT_PREFERENCES: Preferences = { controls: 'arrows', shortcuts: 'on', appearance: 'system', language: 'en', pinyinPosition: 'over' }

const ALLOWED = {
  controls: ['arrows', 'wasd', 'both'],
  shortcuts: ['on', 'off'],
  appearance: ['light', 'dark', 'system'],
  language: ['en', 'zh', 'zh-pinyin'],
  pinyinPosition: ['under', 'over'],
} as const

/** Stored values in (anything unreadable or unknown falls back); preferences out. */
export function readPreferences(get: (key: string) => string | null): Preferences {
  const pick = <K extends keyof Preferences>(name: K): Preferences[K] => {
    let value: string | null = null
    try {
      value = get(PREFERENCE_KEYS[name])
    } catch {
      value = null
    }
    return (ALLOWED[name] as readonly string[]).includes(value ?? '') ? (value as Preferences[K]) : DEFAULT_PREFERENCES[name]
  }
  return { controls: pick('controls'), shortcuts: pick('shortcuts'), appearance: pick('appearance'), language: pick('language'), pinyinPosition: pick('pinyinPosition') }
}

/** The page's language for screen readers and fonts. */
export function documentLanguage(language: Language): string {
  return language === 'en' ? 'en' : 'zh-CN'
}

/** Puts the preferences on the root element: theme, color-scheme, lang and pinyin placement. */
export function applyPreferences(preferences: Preferences, root: HTMLElement = document.documentElement): void {
  if (preferences.appearance === 'system') delete root.dataset.theme
  else root.dataset.theme = preferences.appearance
  root.lang = documentLanguage(preferences.language)
  // Placement applies to a card's answer in every language, and to interface text in the pinyin mode.
  root.dataset.pinyinPosition = preferences.pinyinPosition
  if (preferences.language === 'zh-pinyin') root.dataset.pinyin = preferences.pinyinPosition
  else delete root.dataset.pinyin
}

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

const VOICE_KEY = 'huiyi.voice'

/** The chosen voice's id, on this device; empty until one is chosen. Which ids exist is the clips' list, not the app's. */
export function useVoice(): [string, (voice: string) => void] {
  const [voice, setVoice] = useState(() => {
    try {
      return storage()?.getItem(VOICE_KEY) ?? ''
    } catch {
      return ''
    }
  })
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === VOICE_KEY) setVoice(event.newValue ?? '')
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])
  const choose = useCallback((next: string) => {
    setVoice(next)
    try {
      storage()?.setItem(VOICE_KEY, next)
    } catch {
      // The choice still applies to this page.
    }
  }, [])
  return [voice, choose]
}

/** The preferences, kept in step with localStorage and other tabs. */
export function usePreferences(): [Preferences, (change: Partial<Preferences>) => void] {
  const [preferences, setPreferences] = useState<Preferences>(() => readPreferences((key) => storage()?.getItem(key) ?? null))
  useEffect(() => applyPreferences(preferences), [preferences])
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && !Object.values(PREFERENCE_KEYS).includes(event.key as never)) return
      setPreferences(readPreferences((key) => storage()?.getItem(key) ?? null))
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])
  const update = useCallback((change: Partial<Preferences>) => {
    setPreferences((current) => {
      const next = { ...current, ...change }
      for (const name of Object.keys(change) as (keyof Preferences)[]) {
        try {
          storage()?.setItem(PREFERENCE_KEYS[name], next[name])
        } catch {
          // Private browsing or a full storage: the choice still applies to this page.
        }
      }
      return next
    })
  }, [])
  return [preferences, update]
}
