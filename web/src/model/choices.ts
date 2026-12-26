// Choice cards: character recognition for one reading, graded by the app.
//
// The card shows a word with one character left blank, with the word's
// pinyin and meaning: 银 __ yín háng "bank". The learner picks the missing
// character from four. Knowing the sound is not enough; they have to
// recognise the written form.
//
// Wrong options come first from characters that look alike or share a sound
// component (Phase 4, when the data lists them), then from characters the
// learner has been introduced to around the same point in the lessons,
// which are of similar frequency.

import { cardKey, type LearnerState } from './learner.ts'
import { isSkipped } from './skips.ts'
import { wordReadingKeys, readingKey, type AppData, type LessonWord } from './types.ts'

export const OPTION_COUNT = 4

export interface ChoiceQuestion {
  character: string
  pinyin: string
  context: LessonWord // the word shown, with the character left blank
  position: number // index of the blank in context.simplified
  options: string[] // the character and the wrong options, shuffled
}

/** A string in; a 32-bit hash (FNV-1a), for seeding. */
export function hash(text: string): number {
  let value = 0x811c9dc5
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index)
    value = Math.imul(value, 0x01000193)
  }
  return value >>> 0
}

/** A seed in; a deterministic random number generator out (mulberry32). */
export function random(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

/** Items and a generator in; the items in a shuffled order (Fisher-Yates). */
export function shuffle<T>(items: T[], next: () => number): T[] {
  const result = [...items]
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(next() * (index + 1))
    ;[result[index], result[other]] = [result[other], result[index]]
  }
  return result
}

/** A word, a character and a reading in; the positions where the word uses that reading of it. */
export function positionsOf(word: LessonWord, character: string, pinyin: string): number[] {
  return Array.from(word.simplified).flatMap((each, index) =>
    each === character && word.character_readings[index] === pinyin ? [index] : [],
  )
}

// Index once so counting due cards does not scan the curriculum for every reading.
const contexts = new WeakMap<AppData, Map<string, LessonWord[]>>()

function wordsFor(data: AppData, reading: string) {
  let index = contexts.get(data)
  if (!index) {
    index = new Map<string, LessonWord[]>()
    for (const word of data.words.values()) {
      for (const key of wordReadingKeys(word)) {
        const group = index.get(key)
        if (group) group.push(word)
        else index.set(key, [word])
      }
    }
    contexts.set(data, index)
  }
  return index.get(reading) ?? []
}

function fairOption(data: AppData, word: LessonWord, position: number, character: string, candidate: string) {
  if (candidate === character) return false
  return word.simplified.length === 1 || data.words.get(replaced(word.simplified, position, candidate))?.pinyin !== word.pinyin
}

/** The same test for planning, due counts and choosing the actual prompt. */
function fairContext(state: LearnerState, data: AppData, word: LessonWord, character: string, pinyin: string) {
  if (isSkipped(state, word)) return false
  const position = positionsOf(word, character, pinyin)[0]
  for (const key of state.introduced.keys()) {
    if (fairOption(data, word, position, character, key.split('|')[0])) return true
  }
  return false
}

export function hasChoice(state: LearnerState, data: AppData, reading: string) {
  const [character, pinyin] = reading.split('|')
  return wordsFor(data, reading).some(word => fairContext(state, data, word, character, pinyin))
}

/**
 * The state, data, a character reading and a seed in; the word to show it
 * in and where. Words the learner has already met (they have a read card)
 * come first, most frequent first, two to four characters long; the seed
 * rotates among the top three so the card varies. Otherwise the word of the
 * lesson that taught it (行 hang2: 银行). Never a word the learner skipped.
 */
export function contextFor(
  state: LearnerState,
  data: AppData,
  character: string,
  pinyin: string,
  seed: number,
): { word: LessonWord; position: number } {
  const words = wordsFor(data, readingKey(character, pinyin)).filter(word => fairContext(state, data, word, character, pinyin))
  const met = words
    .filter(
      (word) =>
        word.simplified.length >= 2 &&
        word.simplified.length <= 4 &&
        state.cards.has(cardKey('read', word.simplified, word.pinyin)),
    )
    .sort((a, b) => (a.frequency_rank ?? Infinity) - (b.frequency_rank ?? Infinity))
  if (met.length > 0) {
    const word = met[seed % Math.min(3, met.length)]
    return { word, position: positionsOf(word, character, pinyin)[0] }
  }
  const lessonNumber = state.introduced.get(readingKey(character, pinyin))
  const lesson = lessonNumber === undefined ? undefined : data.lessonsByNumber.get(lessonNumber)
  const anchor = lesson && data.words.get(lesson.word)
  if (anchor && words.includes(anchor)) {
    return { word: anchor, position: positionsOf(anchor, character, pinyin)[0] }
  }
  const any = words[0]
  if (!any) throw new Error(`no word uses ${character} ${pinyin}`)
  return { word: any, position: positionsOf(any, character, pinyin)[0] }
}

/** The word with one position replaced; "" if the position is out of range. */
function replaced(word: string, position: number, character: string): string {
  const characters = Array.from(word)
  if (position >= characters.length) return ''
  characters[position] = character
  return characters.join('')
}

/**
 * Wrong options for a choice card, best first. A candidate is left out if
 * putting it in the blank makes another word with the same pinyin (他们 and
 * 她们 are both tā men): the card would have two right answers. A single
 * character is different: its meaning tells 他 "he" from 她 "she", so
 * homophones are kept there, and they are the most useful wrong answers.
 *   1. characters listed as similar to it (lookalikes, same sound component)
 *      that the learner has been introduced to
 *   2. other characters the learner has been introduced to, nearest lesson first
 */
export function distractors(
  state: LearnerState,
  data: AppData,
  character: string,
  context: LessonWord,
  position: number,
  count = OPTION_COUNT - 1,
): string[] {
  const lessonOf = new Map<string, number>()
  for (const [key, lesson] of state.introduced) {
    const [each] = key.split('|')
    lessonOf.set(each, Math.min(lessonOf.get(each) ?? Infinity, lesson))
  }
  const target = lessonOf.get(character) ?? 0
  const similar = (data.characters.get(character)?.similar ?? []).filter((each) => lessonOf.has(each))
  const near = [...lessonOf.keys()].sort(
    (a, b) => Math.abs(lessonOf.get(a)! - target) - Math.abs(lessonOf.get(b)! - target) || lessonOf.get(a)! - lessonOf.get(b)!,
  )
  const result: string[] = []
  for (const candidate of [...similar, ...near]) {
    if (result.length >= count) break
    if (result.includes(candidate) || !fairOption(data, context, position, character, candidate)) continue
    result.push(candidate)
  }
  return result
}

/** The state, data, a character reading and the card's review count in; the question to show. */
export function choiceQuestion(state: LearnerState, data: AppData, character: string, pinyin: string): ChoiceQuestion {
  const key = cardKey('choose', character, pinyin)
  const seed = hash(key) + (state.cards.get(key)?.reviews ?? 0)
  const { word, position } = contextFor(state, data, character, pinyin, seed)
  const wrong = distractors(state, data, character, word, position)
  return { character, pinyin, context: word, position, options: shuffle([character, ...wrong], random(seed)) }
}

/** Whether the learner has met enough characters for a choice card to have a wrong option. */
export function canAsk(state: LearnerState): boolean {
  let first: string | undefined
  for (const key of state.introduced.keys()) {
    const [character] = key.split('|')
    if (first === undefined) first = character
    else if (character !== first) return true
  }
  return false
}

/** The blank shown in place of the character asked for. */
export const BLANK = '＿'

/**
 * A meaning and the character asked for in; the meaning with that character
 * blanked, so a hint such as 'as in 我的 "my"' does not give away 的.
 */
export function maskedMeaning(meaning: string, character: string): string {
  return meaning.split(character).join(BLANK)
}
