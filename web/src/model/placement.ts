// Placement: skip what the learner can already read (roadmap Phase 5).
//
// Heritage knowledge is uneven: someone may read 饺子 but not 的确, so no
// level is assigned and nothing is inferred from one word to another.
//
//   1. Sweep. Screens of SCREEN_SIZE lesson words, each from one frequency
//      band, the bands taken in turn. The learner taps the words they can
//      read. Words within a band are drawn at random, so knowledge of one
//      topic shows up wherever it falls. A band closes when a screen has
//      fewer than CLOSE_BELOW of its words tapped, or runs out; the sweep
//      ends when every band is closed or after MAX_SCREENS screens.
//   2. Check. Up to CHECK_COUNT tapped words, spread over the bands, come
//      back as pinyin choices graded by the app. A band whose checks are
//      under TRUST right is not trusted: its taps are not used.
//   3. Place. Each tapped word in a trusted band (and not answered wrongly)
//      has its lesson recorded as placed: its readings are introduced and
//      the word gets a quick check instead of a lesson. Nothing is recorded
//      about vocabulary: the quick check asks "New word to me". Quick checks are
//      spread at QUICK_CHECKS_PER_DAY a day from day 3. Untapped words stay
//      ordinary lessons.

import { hash, random, shuffle } from './choices.ts'
import { LADDER_DAYS, QUICK_CHECK_STEP } from './scheduler.ts'
import { lessonRecord, type LearnerState, type UnstampedEvent } from './learner.ts'
import { isLessonDone } from './session.ts'
import { isSkipped } from './skips.ts'
import type { AppData, Lesson, LessonWord } from './types.ts'

/** Lesson-number ranges sampled separately: first by frequency, then rarer. */
export const BANDS: readonly (readonly [number, number])[] = [
  [1, 100],
  [101, 300],
  [301, 600],
  [601, 1000],
  [1001, Infinity],
]
export const SCREEN_SIZE = 12
export const MAX_SCREENS = 30
export const CLOSE_BELOW = 0.25
export const CHECK_COUNT = 16
export const TRUST = 0.75
export const QUICK_CHECKS_PER_DAY = 20
export const OPTION_COUNT = 4

export interface Sweep {
  remaining: number[][] // per band, lessons not yet shown, in the order they will be
  open: boolean[] // per band
  tapped: number[] // lessons whose word the learner can read
  shown: number[] // every lesson shown
  screens: number
  turn: number // the band to try next
}

export interface Screen {
  band: number
  lessons: number[]
}

export function bandOf(lesson: number): number {
  return BANDS.findIndex(([low, high]) => lesson >= low && lesson <= high)
}

/** The data, the learner's state and a seed in; a sweep over the lessons not yet done whose word is not skipped. */
export function startSweep(data: AppData, state: LearnerState, seed: number): Sweep {
  const chance = random(seed)
  const remaining = BANDS.map(([low, high]) =>
    shuffle(
      data.lessons.filter((lesson) => lesson.number >= low && lesson.number <= high && !isLessonDone(state, lesson) && !isSkipped(state, { simplified: lesson.word, pinyin: lesson.pinyin })).map((lesson) => lesson.number),
      chance,
    ),
  )
  return { remaining, open: remaining.map((lessons) => lessons.length > 0), tapped: [], shown: [], screens: 0, turn: 0 }
}

/** A sweep in; the next screen out, or null when the sweep is over. */
export function nextScreen(sweep: Sweep): Screen | null {
  if (sweep.screens >= MAX_SCREENS) return null
  for (let offset = 0; offset < BANDS.length; offset++) {
    const band = (sweep.turn + offset) % BANDS.length
    if (sweep.open[band] && sweep.remaining[band].length > 0) return { band, lessons: sweep.remaining[band].slice(0, SCREEN_SIZE) }
  }
  return null
}

/** A sweep, the screen shown and the lessons tapped on it in; the sweep after it. */
export function recordScreen(sweep: Sweep, screen: Screen, tapped: number[]): Sweep {
  const chosen = tapped.filter((lesson) => screen.lessons.includes(lesson))
  const remaining = sweep.remaining.map((lessons, band) => (band === screen.band ? lessons.slice(screen.lessons.length) : lessons))
  const open = sweep.open.map(
    (isOpen, band) => isOpen && (band !== screen.band || (chosen.length / screen.lessons.length >= CLOSE_BELOW && remaining[band].length > 0)),
  )
  return {
    remaining,
    open,
    tapped: [...sweep.tapped, ...chosen],
    shown: [...sweep.shown, ...screen.lessons],
    screens: sweep.screens + 1,
    turn: (screen.band + 1) % BANDS.length,
  }
}

/** A sweep and a seed in; up to CHECK_COUNT tapped lessons to check, taken from each band in turn. */
export function pickChecks(sweep: Sweep, seed: number): number[] {
  const chance = random(seed)
  const byBand = BANDS.map((_, band) => shuffle(sweep.tapped.filter((lesson) => bandOf(lesson) === band), chance))
  const picked: number[] = []
  for (let round = 0; picked.length < CHECK_COUNT && byBand.some((lessons) => lessons.length > round); round++) {
    for (const lessons of byBand) if (lessons[round] !== undefined && picked.length < CHECK_COUNT) picked.push(lessons[round])
  }
  return picked
}

/**
 * A word and the data in; every way it can be read without context, lower
 * case: its taught display, each dictionary entry's, and for a single
 * character each of its readings (好: hǎo and hào).
 */
export function validReadings(word: LessonWord, data: AppData): Set<string> {
  const valid = new Set([word.display, ...(word.alternatives ?? []), ...word.entries.map((entry) => entry.display)].map((each) => each.toLowerCase()))
  if (Array.from(word.simplified).length === 1) {
    for (const reading of data.characters.get(word.simplified)?.readings ?? []) valid.add(reading.display.toLowerCase())
  }
  return valid
}

/**
 * A lesson, the data and a seed in; pinyin options for its word, the right
 * one included, in a shuffled order. Wrong options have the same number of
 * syllables, words that differ only in tone first (银行 yínháng: yǐnháng
 * would be one if a lesson word had it), then any. Another valid reading of
 * the word is never a wrong option: shown 好 alone, hào is as right as hǎo.
 */
export function pinyinOptions(lesson: Lesson, data: AppData, seed: number): string[] {
  const word = data.words.get(lesson.word)!
  const syllables = word.pinyin.split(' ').length
  const toneless = (pinyin: string) => pinyin.replace(/[0-9]/g, '').toLowerCase()
  const valid = validReadings(word, data)
  const others = [...data.words.values()].filter(
    (other) => other.pinyin.split(' ').length === syllables && !valid.has(other.display.toLowerCase()),
  )
  const chance = random(seed)
  const close = shuffle(
    others.filter((other) => toneless(other.pinyin) === toneless(word.pinyin)),
    chance,
  )
  const rest = shuffle(others, chance)
  const options = [word.display]
  for (const other of [...close, ...rest]) {
    if (options.length >= OPTION_COUNT) break
    if (!options.includes(other.display)) options.push(other.display)
  }
  return shuffle(options, chance)
}

/** The checked lessons and whether each was answered right, and the sweep, in; the bands whose taps are trusted. */
export function trustedBands(results: ReadonlyMap<number, boolean>, sweep: Sweep): Set<number> {
  const all = [...results.values()]
  const overall = all.length > 0 ? all.filter(Boolean).length / all.length : 0
  const trusted = new Set<number>()
  BANDS.forEach((_, band) => {
    const answers = [...results].filter(([lesson]) => bandOf(lesson) === band).map(([, right]) => right)
    const share = answers.length > 0 ? answers.filter(Boolean).length / answers.length : overall
    if (share >= TRUST && sweep.tapped.some((lesson) => bandOf(lesson) === band)) trusted.add(band)
  })
  return trusted
}

/** The sweep and the check results in; the lessons to place, in lesson order. */
export function placedLessons(sweep: Sweep, results: ReadonlyMap<number, boolean>): number[] {
  const trusted = trustedBands(results, sweep)
  return sweep.tapped.filter((lesson) => trusted.has(bandOf(lesson)) && results.get(lesson) !== false).sort((a, b) => a - b)
}

/** The lessons to place and the data in; the events that record them, quick checks spread from day QUICK_CHECK_DAYS on. */
export function placementEvents(lessons: number[], data: AppData): UnstampedEvent[] {
  return lessons.map((number, index): UnstampedEvent => ({
    ...lessonRecord(data.lessonsByNumber.get(number)!, 'placed'),
    check_in_days: QUICK_CHECK_DAYS + Math.floor(index / QUICK_CHECKS_PER_DAY),
  }))
}

/** The first quick check of a placed word, in days: the ladder's interval at QUICK_CHECK_STEP. */
export const QUICK_CHECK_DAYS = LADDER_DAYS[QUICK_CHECK_STEP]

/** A string in; a seed for the sweep's draws. */
export const placementSeed = (text: string): number => hash(`placement|${text}`)
