// Settings (#/settings): the full, labelled language and appearance
// choices. The menu's quick row sets the same preferences and is hidden here.

import { ESCAPE, useShortcut } from './keys.ts'
import { navigate } from './route.ts'
import { useText } from './i18n.tsx'
import { Keycap, SchemePicker, vocabularyKey } from './keycaps.tsx'
import { Icon } from './icons.tsx'
import type { Preferences, PinyinPosition } from './prefs.ts'
import { APPEARANCES, LanguagePicker } from './shell.tsx'
import { useContext } from 'react'
import { chosenVoice, ClipContext, PLAY_KEY } from './play.tsx'
import type { MessageKey } from './messages.ts'

const POSITIONS: { value: PinyinPosition; label: MessageKey }[] = [
  { value: 'over', label: 'settings.above' },
  { value: 'under', label: 'settings.below' },
]

const VOICE_NAMES: Partial<Record<string, MessageKey>> = { female: 'audio.female', male: 'audio.male' }

export function SettingsPage({ preferences, onPreferences, onVoice }: { preferences: Preferences; onPreferences: (change: Partial<Preferences>) => void; onVoice: (voice: string) => void }) {
  const { clips, voice } = useContext(ClipContext)
  const { t, s, protectedCharacter } = useText()
  const sample = [['字', 'zì'], ['学', 'xué'], ['书', 'shū']].find(([character]) => !protectedCharacter(character))
  useShortcut(ESCAPE, () => navigate({ page: 'home' }))
  // Every shortcut the checkbox turns off (keys.ts, characterKey).
  const layouts = preferences.controls === 'both' ? (['arrows', 'wasd'] as const) : [preferences.controls]
  const singleKeys: [string[], MessageKey][] = [
    [layouts.map((layout) => vocabularyKey[layout]), 'settings.shortcutNewWord'],
    [['E'], 'settings.shortcutDictionary'],
    [['H'], 'settings.shortcutHelp'],
    [['/'], 'settings.shortcutSearch'],
    [['R'], 'settings.shortcutHeard'],
    ...(clips ? [[[PLAY_KEY.label], 'audio.play'] as [string[], MessageKey]] : []),
  ]
  return (
    <section className="settings" aria-labelledby="settings-title">
      <h1 id="settings-title" className="page-title">
        {t('settings.title')}
      </h1>
      <p className="lead">{t('settings.intro')}</p>
      <div className="settings-row">
        <div>
          <h2>{t('prefs.language')}</h2>
          <p>{t('settings.languageNote')}</p>
        </div>
        <LanguagePicker language={preferences.language} onChange={(language) => onPreferences({ language })} />
      </div>
      {/* Placement applies to card answers in every language, so it is always offered. */}
      <div className="settings-row">
        <div>
          <h2>{t('settings.position')}</h2>
          <p>{t('settings.positionNote')}</p>
        </div>
        <div className="segmented position-picker" role="group" aria-label={s('settings.position')}>
          {POSITIONS.map((each) => (
            <button
              key={each.value}
              type="button"
              aria-pressed={preferences.pinyinPosition === each.value}
              onClick={() => onPreferences({ pinyinPosition: each.value })}
            >
              {sample && (
                <span className="position-sample" lang="zh-CN" aria-hidden="true">
                  <ruby className={each.value}>{sample[0]}<rt>{sample[1]}</rt></ruby>
                </span>
              )}
              <span>{t(each.label)}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="settings-row">
        <div>
          <h2>{t('prefs.appearance')}</h2>
          <p>{t('settings.appearanceNote')}</p>
        </div>
        <div className="segmented" role="group" aria-label={s('prefs.appearance')}>
          {APPEARANCES.map((each) => (
            <button
              key={each.value}
              type="button"
              aria-pressed={preferences.appearance === each.value}
              onClick={() => onPreferences({ appearance: each.value })}
            >
              <Icon name={each.icon} size={16} />
              <span>{t(each.label)}</span>
            </button>
          ))}
        </div>
      </div>
      {clips && (
        <div className="settings-row">
          <div>
            <h2>{t('audio.voice')}</h2>
            <p>{t('audio.voiceNote')}</p>
          </div>
          <div className="segmented" role="group" aria-label={s('audio.voice')}>
            {clips.voices.map((each) => (
              <button key={each.id} type="button" aria-pressed={chosenVoice(clips, voice) === each.id} onClick={() => onVoice(each.id)}>
                <span>{VOICE_NAMES[each.label] ? t(VOICE_NAMES[each.label]!) : each.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="settings-row">
        <div>
          <h2 id="controls-label">{t('settings.controls')}</h2>
          <p>{t('settings.controlsNote')}</p>
        </div>
        <SchemePicker value={preferences.controls} onChange={controls => onPreferences({ controls })} />
      </div>
      <div className="settings-row">
        <div>
          <h2 id="shortcut-label">{t('settings.shortcuts')}</h2>
          <div id="shortcut-note">
            <p>{t('settings.shortcutNote')}</p>
            <dl className="shortcut-keys">
              {singleKeys.map(([names, action]) => (
                <div key={action}>
                  <dt>{names.map((name) => <Keycap key={name} name={name} />)}</dt>
                  <dd>{t(action)}</dd>
                </div>
              ))}
            </dl>
            <p>{t('settings.shortcutAlways')}</p>
          </div>
        </div>
        <label className="shortcut-setting">
          <input type="checkbox" aria-labelledby="shortcut-label" aria-describedby="shortcut-note"
            checked={preferences.shortcuts === 'on'}
            onChange={(event) => onPreferences({ shortcuts: event.target.checked ? 'on' : 'off' })} />
          {t(preferences.shortcuts === 'on' ? 'settings.on' : 'settings.off')}
        </label>
      </div>
    </section>
  )
}
