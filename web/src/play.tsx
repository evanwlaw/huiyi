// The Play button. It appears only where its reading is already printed and
// no answer is being asked for (the caller's part). Hearing is recorded like
// seeing, when sound starts and when it stops.
import { createContext, useContext, useEffect, useLayoutEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { useSettled } from './careful.ts'
import type { Clips } from './clips.ts'
import { useShownRecord } from './components.tsx'
import { useText } from './i18n.tsx'
import { Icon } from './icons.tsx'
import { Keycap } from './keycaps.tsx'
import { CharacterShortcuts, key, onHeldKey, useShortcut } from './keys.ts'
import { linkedReading } from './model/lookup.ts'
import { wordKey } from './model/learner.ts'
import { readingKey, type AppData, type LessonWord } from './model/types.ts'
import { keepClip } from './offline/offline.ts'
import { playClip, stopClip } from './player.ts'
import { rememberReadings, rememberReveal } from './previewExposure.ts'

export const ClipContext = createContext<Clips | undefined>(undefined)

export const PLAY_KEY = key('P')
const FAILURE_SHOWN_MS = 4000
/** A clip that starts sooner says nothing about loading. */
const LOADING_SHOWN_AFTER_MS = 400

/**
 * `pinyin`: the reading printed beside the button, the course's own or
 * another of the same spelling. No clip for exactly that, no button.
 * `compact`: the icon alone, named for its word. `shortcut`: P plays it.
 * A clip made of joined syllables says so: beside the button, or, where
 * there is no room, when it is played.
 */
export function PlayButton({ data, word, pinyin, compact = false, shortcut = false }: {
  data: AppData
  word: LessonWord
  pinyin: string
  compact?: boolean
  shortcut?: boolean
}) {
  const { t, s } = useText()
  const loaded = useContext(ClipContext)
  // Fixed when the button's place appears: a list arriving later moves nothing under a finger.
  const [clips] = useState(() => loaded)
  const clip = clips?.(word.simplified, pinyin)
  const [owner] = useState(() => ({}))
  const [isPlaying, setPlaying] = useState(false)
  const [isLoading, setLoading] = useState(false)
  const [isSlow, setSlow] = useState(false)
  const [hasFailed, setFailed] = useState(false)
  const isSettled = useSettled()
  const hasShortcuts = useContext(CharacterShortcuts)

  useShownRecord(isPlaying ? wordKey(word.simplified, pinyin) : '', () => {
    if (pinyin === word.pinyin) return rememberReveal(data, { word, shows: 'reading' })
    // Another reading of the spelling: only its character readings are known.
    const syllables = pinyin.toLowerCase().split(' ')
    rememberReadings(Array.from(word.simplified).flatMap((character, index, all) =>
      all.length === syllables.length ? [readingKey(character, syllables[index])] : linkedReading(word, index, data) ?? []))
  })
  // Leaving, a new card or a hidden page stops it, loading or playing.
  useLayoutEffect(() => () => stopClip(owner), [owner])
  useEffect(() => {
    if (!hasFailed) return
    const timer = setTimeout(() => setFailed(false), FAILURE_SHOWN_MS)
    return () => clearTimeout(timer)
  }, [hasFailed])

  useEffect(() => {
    if (!isLoading) return
    const timer = setTimeout(() => setSlow(true), LOADING_SHOWN_AFTER_MS)
    return () => { clearTimeout(timer); setSlow(false) }
  }, [isLoading])

  const play = () => {
    if (!clip) return
    setFailed(false)
    const url = `${import.meta.env.BASE_URL}audio/${clip.file}`
    playClip(url, owner, {
      // At once, so the record is made while the sound is starting.
      onStart: () => {
        flushSync(() => { setLoading(false); setPlaying(true) })
        void keepClip(url)
      },
      onStop: () => { setLoading(false); setPlaying(false) },
      onFail: () => { setLoading(false); setFailed(true) },
    })
    setLoading(true)
  }
  useShortcut(PLAY_KEY, play, shortcut && !!clip)
  if (!clip) return null
  const message = hasFailed ? t('audio.unavailable') : isSlow ? t('audio.loading') : compact && clip.isJoined && isPlaying ? t('audio.joined') : null
  return (
    <span className={compact ? 'play play-compact' : 'play'}>
      <button type="button" className="button play-button" data-testid="play" data-playing={isPlaying || undefined}
        aria-label={compact ? `${s('audio.play')} ${word.simplified}` : undefined}
        aria-keyshortcuts={shortcut && hasShortcuts ? PLAY_KEY.label : undefined}
        onKeyDown={onHeldKey}
        // The second tap of a double tap that brought the button here does nothing.
        onClick={(event) => { if (isSettled || event.detail === 0) play() }}>
        <Icon name="sound" size={18} />
        {!compact && <span>{t('audio.play')}</span>}
        {!compact && shortcut && hasShortcuts && <Keycap name={PLAY_KEY.label} decorative />}
      </button>
      {!compact && clip.isJoined && <span className="play-note">{t('audio.joined')}</span>}
      {message && <span className="audio-toast" role="status">{message}</span>}
    </span>
  )
}
