// Which pronunciations the learner has just been shown.
//
// A reading card tests recall: can the learner say the word without help?
// If another card showed its pronunciation a few minutes earlier, a right
// answer may only be short-term memory. Every card shows some words with
// their pinyin once answered:
//
//   reading-only lesson    its readings and their examples
//   lesson    its word and the "You say 不 in" examples (不是 bú shì ...);
//             a lesson placed by placement showed nothing (no pinyin)
//   read      the word
//   meaning   the word, likewise
//   choose    the word the character was asked in and the
//             character's reading itself (看 kàn in 好看)
//
// A word counts as shown when that word was shown, or, for a single
// character, when any shown word used that reading of it: 一点 yìdiǎn shows
// how 点 is read. The session holds back reading checks shown within
// EXPOSURE_WINDOW_MS, and a first attempt at a word shown within it is
// recorded as primed (session.ts).

import type { LearnerEvent } from './learner.ts'
import { linkedReading } from './lookup.ts'
import { wordKey } from './learner.ts'
import { readingKey, wordReadingKeys, type AppData, type LessonWord } from './types.ts'

/** How long a pronunciation shown counts as fresh in memory: a sitting (as pilot.ts groups activity). */
export const EXPOSURE_WINDOW_MS = 30 * 60_000

/** Pronunciations shown: words ("好好|hao3 hao3") and character readings ("好|hao3"). */
export interface Exposure {
  words: Set<string>
  readings: Set<string>
  // Direct previews only. Routine practice does not hold these reviews.
  choices?: Set<string>
  meanings?: Set<string>
}

export const NO_EXPOSURE: Exposure = { words: new Set(), readings: new Set() }

/** An exposure and words in; the exposure with those words and their character readings added (in place). */
export function addWords(exposure: Exposure, data: AppData, words: LessonWord[]): Exposure {
  for (const word of words) {
    exposure.words.add(wordKey(word.simplified, word.pinyin))
    // A positional key can be a guess about a neutral syllable. Infer
    // only the same character links we can show in the dictionary.
    Array.from(word.simplified).forEach((character, index) => {
      const reading = linkedReading(word, index, data)
      if (reading) exposure.readings.add(readingKey(character, reading))
    })
  }
  return exposure
}

/** A word by its simplified form and reading in; the data's record of it if it is still taught with that reading. */
function current(data: AppData, simplified: string, pinyin: string): LessonWord | undefined {
  const word = data.words.get(simplified)
  return word?.pinyin === pinyin ? word : undefined
}

/**
 * A logged event (matched to the current curriculum) and the data in; the
 * pronunciations its card showed. Vocabulary answers show nothing new.
 */
export function shownBy(event: LearnerEvent, data: AppData): Exposure {
  const exposure: Exposure = { words: new Set(), readings: new Set() }
  if (event.kind === 'lesson') {
    if (event.recognition === 'placed') return exposure
    const lesson = data.lessonsByNumber.get(event.lesson)
    const words = [
      current(data, event.word, event.pinyin),
      ...(lesson?.say_it_in.flatMap((group) => group.words.map((word) => data.words.get(word))) ?? []),
    ].filter((word) => word !== undefined)
    addWords(exposure, data, words)
    for (const reading of event.readings) exposure.readings.add(reading)
  } else if (event.kind === 'introduction') {
    // Every example it may have shown: which were skipped at the time does not matter.
    const groups = data.lessonsByNumber.get(event.lesson ?? 0)?.say_it_in ?? []
    addWords(exposure, data, groups.filter((group) => event.readings.includes(readingKey(group.character, group.pinyin))).flatMap((group) => group.words.flatMap((word) => data.words.get(word) ?? [])))
    for (const reading of event.readings) exposure.readings.add(reading)
  } else if (event.kind === 'review') {
    if (event.card === 'choose') {
      exposure.readings.add(readingKey(event.word, event.pinyin))
      const context = event.context === undefined ? undefined : data.words.get(event.context)
      if (context) addWords(exposure, data, [context])
    } else {
      const word = current(data, event.word, event.pinyin)
      if (word) addWords(exposure, data, [word])
    }
  }
  return exposure
}

/**
 * The log (matched to the current curriculum), the data and a time in; the
 * pronunciations shown in the window before that time. The whole log is
 * looked at: where devices were combined or a clock was wrong, it is not in
 * time order.
 */
export function recentExposure(events: readonly LearnerEvent[], data: AppData, now: number, window = EXPOSURE_WINDOW_MS): Exposure {
  const exposure: Exposure = { words: new Set(), readings: new Set() }
  const from = Number.isFinite(window) ? new Date(now - window).toISOString() : ''
  for (const event of events) {
    if (event.at < from && event.at.length === from.length && event.at.endsWith('Z')) continue // quick, for a long log: times written alike sort as text
    const time = Date.parse(event.at)
    if (now - time >= window || time > now) continue
    const shown = shownBy(event, data)
    for (const key of shown.words) exposure.words.add(key)
    for (const key of shown.readings) exposure.readings.add(key)
  }
  return exposure
}

/** A word and a shown word ("女朋友|nv3 peng2 you5") in; whether the shown one spells and says the word somewhere inside it. */
function holds(shown: string, word: LessonWord): boolean {
  if (!shown.includes(word.simplified)) return false // quick, for most words
  const [text, pinyin] = shown.split('|')
  const characters = Array.from(text)
  const syllables = pinyin.toLowerCase().split(' ')
  if (syllables.length !== characters.length) return false
  const length = Array.from(word.simplified).length
  const said = word.pinyin.toLowerCase()
  return characters.some((_, start) =>
    characters.slice(start, start + length).join('') === word.simplified && syllables.slice(start, start + length).join(' ') === said)
}

/**
 * A word and an exposure in; whether its pronunciation was shown: the word
 * itself, the word inside a longer one (朋友 in 女朋友), or a single
 * character's reading inside another word.
 */
export function isExposed(word: LessonWord, exposure: Exposure): boolean {
  if (exposure.words.has(wordKey(word.simplified, word.pinyin))) return true
  // Seen just before an update corrected its reading.
  if (word.former_readings?.some((old) => exposure.words.has(wordKey(word.simplified, old)))) return true
  if (Array.from(word.simplified).length === 1 && wordReadingKeys(word).some((key) => exposure.readings.has(key))) return true
  return Array.from(exposure.words).some((shown) => holds(shown, word))
}
