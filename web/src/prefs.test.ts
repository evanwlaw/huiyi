import { describe, expect, it } from 'vitest'
import { applyPreferences, DEFAULT_PREFERENCES, PREFERENCE_KEYS, readPreferences } from './prefs.ts'

describe('preferences', () => {
  it('default to System appearance, English and pinyin above', () => {
    expect(readPreferences(() => null)).toEqual({ controls: 'arrows', shortcuts: 'on', appearance: 'system', language: 'en', pinyinPosition: 'over' })
    expect(DEFAULT_PREFERENCES.appearance).toBe('system')
  })

  it('read each stored choice on its own, ignoring unknown or unreadable values', () => {
    const stored: Record<string, string> = {
      [PREFERENCE_KEYS.shortcuts]: 'off',
      [PREFERENCE_KEYS.appearance]: 'dark',
      [PREFERENCE_KEYS.language]: 'klingon',
      [PREFERENCE_KEYS.pinyinPosition]: 'under',
    }
    // A learner who chose below keeps it: the default only fills in a missing choice.
    expect(readPreferences((key) => stored[key] ?? null)).toEqual({ controls: 'arrows', shortcuts: 'off', appearance: 'dark', language: 'en', pinyinPosition: 'under' })
    expect(
      readPreferences(() => {
        throw new Error('storage blocked')
      }),
    ).toEqual(DEFAULT_PREFERENCES)
  })

  it('put theme, language and pinyin placement on the root element', () => {
    const root = { dataset: {} as Record<string, string>, lang: '' } as unknown as HTMLElement
    applyPreferences({ controls: 'arrows', shortcuts: 'on', appearance: 'dark', language: 'zh-pinyin', pinyinPosition: 'over' }, root)
    expect(root.dataset).toEqual({ theme: 'dark', pinyin: 'over', pinyinPosition: 'over' })
    expect(root.lang).toBe('zh-CN')
    // Leaving the pinyin mode removes interface pinyin; the placement stays for card answers. System removes the override.
    applyPreferences({ controls: 'arrows', shortcuts: 'on', appearance: 'system', language: 'en', pinyinPosition: 'under' }, root)
    expect(root.dataset).toEqual({ pinyinPosition: 'under' })
    expect(root.lang).toBe('en')
  })
})
