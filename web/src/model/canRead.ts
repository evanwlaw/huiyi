// "You can read 1 of the 12 words you know by ear": which marked words the
// saved events show the learner can read without help
// (docs/learning-design.md, "Words you can read").
import { eventDay, wordKey, type LearnerEvent, type LearnerState } from './learner.ts'
import type { HeardWord } from './session.ts'

/** How many different days a word must have been read right. */
export const DAYS_TO_READ = 2

/** right, wrong: the day's unaided attempt. spent: the answer was given away, so nothing later that day counts. */
type Attempt = 'right' | 'wrong' | 'spent'

function attemptOf(event: LearnerEvent): Attempt | null {
  if (event.kind === 'lesson') {
    if (event.recognition === 'read_correct') return 'right'
    if (event.recognition === 'read_wrong') return 'wrong'
    return event.recognition === 'not_yet' ? 'spent' : null // placement asked nothing about this word
  }
  if (event.kind !== 'review' || event.card !== 'read') return null
  // Looked up first: neither a right nor a wrong day. A miss shows the answer all the same.
  if (event.primed) return event.answer === 'missed' ? 'spent' : null
  return event.answer === 'got' ? 'right' : 'wrong'
}

/**
 * The log in; the words ("银行|yin2 hang2") read right without help on at
 * least two days, and right on the latest such day. Only each day's first
 * attempt counts, and a right answer straight after a miss or "Not yet" does
 * not count, however much later: the learner may have looked at the answer.
 */
export function readableWords(log: readonly (LearnerEvent & { localDate?: string })[]): Set<string> {
  // Per word, each local date's first attempt; dates stay in the order they happened.
  const days = new Map<string, Map<string, Attempt>>()
  const previous = new Map<string, Attempt>()
  // Combined logs are not in time order.
  for (const event of [...log].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    const attempt = attemptOf(event)
    if (!attempt || event.kind === 'introduction') continue
    const key = wordKey(event.word, event.pinyin)
    const attempts = days.get(key) ?? new Map<string, Attempt>()
    const day = eventDay(event)
    const sawAnswer = attempt === 'right' && (previous.get(key) ?? 'right') !== 'right'
    if (!attempts.has(day)) days.set(key, attempts.set(day, sawAnswer ? 'spent' : attempt))
    previous.set(key, attempt)
  }
  const readable = new Set<string>()
  for (const [key, attempts] of days) {
    const counted = [...attempts.values()].filter((attempt) => attempt !== 'spent')
    if (counted.filter((attempt) => attempt === 'right').length >= DAYS_TO_READ && counted.at(-1) === 'right') readable.add(key)
  }
  return readable
}

/** unlisted: a reading the course has no card for (行 háng), so practice cannot ask it. */
export type ReadStatus = 'readable' | 'practice' | 'unlisted' | 'skipped'

/**
 * The state, the log, the marked words and the course's reading of a spelling
 * in; each word's status, how many can be read and how many are counted. A
 * skipped word is left out of both numbers unless it can be read.
 */
export function readingSummary(
  state: LearnerState,
  log: readonly LearnerEvent[],
  marked: readonly HeardWord[],
  courseReading: (word: string) => string | undefined,
): { status: Map<string, ReadStatus>; readable: number; total: number } {
  const read = readableWords(log)
  const status = new Map<string, ReadStatus>()
  let readable = 0
  let total = 0
  for (const { word, pinyin } of marked) {
    const key = wordKey(word, pinyin)
    const value: ReadStatus = read.has(key) ? 'readable' : state.skipped.has(key) ? 'skipped'
      : courseReading(word) === pinyin ? 'practice' : 'unlisted'
    status.set(key, value)
    if (value === 'readable') readable++
    if (value !== 'skipped') total++
  }
  return { status, readable, total }
}
