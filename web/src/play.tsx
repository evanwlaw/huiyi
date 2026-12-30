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
import { CharacterShortcuts, key, useShortcut } from './keys.ts'
import { linkedReading } from './model/lookup.ts'
import { wordKey } from './model/learner.ts'
import { readingKey, type AppData, type LessonWord } from './model/types.ts'
import { playClip, stopClip } from './player.ts'
import { rememberReadings, rememberReveal } from './previewExposure.ts'

export const ClipContext = createContext<{ clips?: Clips; voice: string }>({ voice: '' })

export const PLAY_KEY = key('P')
const FAILURE_SHOWN_MS = 4000

/** The voice chosen, if it is still one of the clips' voices; else the first. */
export const chosenVoice = (clips: Clips, voice: string) => (clips.voices.some((each) => each.id === voice) ? voice : clips.voices[0].id)

/**
 * `pinyin`: the reading printed beside the button, the course's own or
 * another of the same spelling. No clip for exactly that, no button.
 * `compact`: the icon alone, named for its word. `shortcut`: P plays it.
 */
export function PlayButton({ data, word, pinyin, compact = false, shortcut = false }: {
  data: AppData
  word: LessonWord
  pinyin: string
  compact?: boolean
  shortcut?: boolean
}) {
  const { t, s } = useText()
  const { clips: loaded, voice } = useContext(ClipContext)
  // Fixed when the button's place appears: a list arriving later moves nothing under a finger.
  const [clips] = useState(loaded)
  const file = clips?.file(word.simplified, pinyin, chosenVoice(clips, voice))
  const [owner] = useState(() => ({}))
  const [isPlaying, setPlaying] = useState(false)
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

  const play = () => {
    if (!file) return
    setFailed(false)
    playClip(`${import.meta.env.BASE_URL}audio/${file}`, owner, {
      // At once, so the record is made while the sound is starting.
      onStart: () => flushSync(() => setPlaying(true)),
      onStop: () => setPlaying(false),
      onFail: () => setFailed(true),
    })
  }
  useShortcut(PLAY_KEY, play, shortcut && !!file)
  if (!file) return null
  return (
    <span className={compact ? 'play play-compact' : 'play'}>
      <button type="button" className="button play-button" data-testid="play" data-playing={isPlaying || undefined}
        aria-label={compact ? `${s('audio.play')} ${word.simplified}` : undefined}
        aria-keyshortcuts={shortcut && hasShortcuts ? PLAY_KEY.label : undefined}
        // The second tap of a double tap that brought the button here does nothing.
        onClick={(event) => { if (isSettled || event.detail === 0) play() }}>
        <Icon name="sound" size={18} />
        {!compact && <span>{t('audio.play')}</span>}
        {!compact && shortcut && hasShortcuts && <Keycap name={PLAY_KEY.label} decorative />}
      </button>
      {hasFailed && <span className="audio-toast" role="status">{t('audio.unavailable')}</span>}
    </span>
  )
}
