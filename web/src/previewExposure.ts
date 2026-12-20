// Example words and dictionary visits can precede a grade, or have none.
// Keep that short-lived context in this tab, separate from the learner log.
import { addWords, EXPOSURE_WINDOW_MS, type Exposure } from './model/exposure.ts'
import { wordKey } from './model/learner.ts'
import { readingKey, type LessonCharacter, type LessonWord } from './model/types.ts'

const KEY = 'huiyi.preview-readings'

function restore(): Map<string, number> {
  try {
    const entries = new Map<string, number>(JSON.parse(sessionStorage.getItem(KEY) ?? '[]'))
    for (const [key, time] of entries) {
      if (typeof key !== 'string' || !Number.isFinite(time)) entries.delete(key)
    }
    return entries
  } catch {
    return new Map()
  }
}

const seen = restore()

function persist() {
  try {
    if (seen.size) sessionStorage.setItem(KEY, JSON.stringify([...seen]))
    else sessionStorage.removeItem(KEY)
  } catch {
    // The current page can still withhold readings if storage is unavailable.
  }
}

export function clearPreviews() {
  seen.clear()
  persist()
}

export function includePreviews(exposure: Exposure, now: number, ownDraft?: number | 'checks-only'): Exposure {
  for (const [key, time] of seen) {
    if (time > now || now - time >= EXPOSURE_WINDOW_MS) continue
    // A check includes its own answer among the options. Returning to
    // the same draft is still one diagnostic, never a new recall attempt.
    if (ownDraft === 'checks-only' && !key.startsWith('p:')) continue
    if (typeof ownDraft === 'number' && key.startsWith(`p:${ownDraft}:`)) continue
    const target = key.replace(/^p:(?:\d+|result):/, '')
    if (target.startsWith('w:')) exposure.words.add(target.slice(2))
    if (target.startsWith('r:')) exposure.readings.add(target.slice(2))
  }
  return exposure
}

/** Only the full word page displays the other dictionary readings. */
export function rememberPreviews(words: LessonWord[], fullEntry = false, now = Date.now()) {
  const shown = addWords({ words: new Set(), readings: new Set() }, words)
  if (fullEntry) {
    for (const word of words) {
      for (const entry of word.entries) {
        shown.words.add(wordKey(word.simplified, entry.pinyin))
        const syllables = entry.pinyin.split(' ')
        const characters = Array.from(word.simplified)
        if (characters.length !== syllables.length) continue
        characters.forEach((character, index) => shown.readings.add(readingKey(character, syllables[index])))
      }
    }
  }
  remember(shown, now)
}

/** The character page gives readings and sound clues, but its word links have no pinyin. */
export function rememberCharacter(record: LessonCharacter, now = Date.now()) {
  const readings = new Set<string>()
  for (const { pinyin, sound } of record.readings) {
    readings.add(readingKey(record.simplified, pinyin))
    if (sound) readings.add(readingKey(sound.component, sound.component_pinyin))
  }
  remember({ words: new Set(), readings }, now)
}

export function rememberCheck(word: LessonWord, seed: number | 'result', now = Date.now()) {
  remember(addWords({ words: new Set(), readings: new Set() }, [word]), now, `p:${seed}:`)
}

function remember(shown: Exposure, now: number, prefix = '') {
  for (const [key, time] of seen) {
    if (time > now || now - time >= EXPOSURE_WINDOW_MS) seen.delete(key)
  }
  for (const key of shown.words) seen.set(prefix + 'w:' + key, now)
  for (const key of shown.readings) seen.set(prefix + 'r:' + key, now)
  persist()
}
