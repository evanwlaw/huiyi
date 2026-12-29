// Words the learner chose to skip (docs/learning-design.md, "Skipped words").
//
// A skipped word is not taught, asked or shown as an example until it is
// restored. Its cards, dates and past answers stay as they were. Characters
// are not skipped: if 不 is skipped, 不是 still needs the reading bù, so the
// lesson for 不 is replaced by one that teaches only that reading.

import { wordKey, type LearnerState } from './learner.ts'
import { readingKey, wordReadingKeys, type AppData, type Lesson, type LessonWord } from './types.ts'

/** The state and a word in; whether the learner skipped it, with this reading. */
export const isSkipped = (state: LearnerState, word: Pick<LessonWord, 'simplified' | 'pinyin'>): boolean => state.skipped.has(wordKey(word.simplified, word.pinyin))

const known = new WeakMap<LearnerState['skipped'], { data: AppData; readings: ReadonlySet<string> }>()

/** The state and the data in; the character readings used by at least one word that is not skipped. Worked out once per change to the skips. */
function usedReadings(state: LearnerState, data: AppData): ReadonlySet<string> {
  const found = known.get(state.skipped)
  if (found?.data === data) return found.readings
  const readings = new Set([...data.words.values()].filter((word) => !isSkipped(state, word)).flatMap(wordReadingKeys))
  known.set(state.skipped, { data, readings })
  return readings
}

/** The state, the data and a character reading in; whether a word that is not skipped uses it. If none does, it is neither taught nor asked. */
export const isReadingUsed = (state: LearnerState, data: AppData, reading: string): boolean => state.skipped.size === 0 || usedReadings(state, data).has(reading)

/**
 * The state, the data and a lesson not done yet in; what to teach of it: the
 * whole lesson, or if its word is skipped, only the readings other words
 * need and that are not introduced yet (none: nothing to teach).
 */
export function toTeach(state: LearnerState, data: AppData, lesson: Lesson): 'lesson' | string[] {
  if (!isSkipped(state, { simplified: lesson.word, pinyin: lesson.pinyin })) return 'lesson'
  return lesson.new.map((each) => readingKey(each.character, each.pinyin)).filter((reading) => !state.introduced.has(reading) && isReadingUsed(state, data, reading))
}

/** One row per active skip key, in dictionary order followed by unmatched historical readings. */
export function skippedWords(state: LearnerState, data: AppData) {
  const remaining = new Set(state.skipped.keys())
  const rows: (LessonWord | Pick<LessonWord, 'simplified' | 'pinyin'>)[] = []
  for (const word of data.words.values()) {
    if (!remaining.size) break
    if (remaining.delete(wordKey(word.simplified, word.pinyin))) rows.push(word)
  }
  for (const key of remaining) {
    const [simplified, pinyin] = key.split('|')
    rows.push({ simplified, pinyin })
  }
  return rows
}
