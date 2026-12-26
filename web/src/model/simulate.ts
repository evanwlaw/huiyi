// Simulated learners, for tuning the session limits and comparing schedulers
// (roadmap Phase 3). Not part of the app.
//
// The simulation drives the app's own session code (startSession,
// applyEvent, afterAnswer, with the pronunciations shown in the sitting)
// day by day. Its choice cards do not record the word they were asked in,
// so only the character's own reading counts as shown by them. Only the learner is simulated: each
// card has a hidden memory with a stability S in days, and the chance of
// recalling it t days after the last review is 0.9^(t / S), so 90% at
// t = S. A successful review multiplies S (more when the review comes late
// relative to S, the spacing effect); a failure cuts it. Each card also has
// its own difficulty. These are assumptions chosen to be plausible, not
// measurements of heritage learners: the results compare designs under the
// same assumptions, they do not predict real outcomes.

import { random } from './choices.ts'
import { recentExposure } from './exposure.ts'
import { applyEvent, cardKey, emptyState, lessonRecord, type LearnerEvent, type LearnerState, type UnstampedEvent } from './learner.ts'
import { DAY_MS, isMastered, LADDER, type Grade, type Scheduler } from './scheduler.ts'
import { afterAnswer, DEFAULT_SETTINGS, isPrimed, startSession, type Item, type Settings } from './session.ts'
import type { AppData } from './types.ts'

export interface Profile {
  name: string
  studyRate: number // share of days with a session
  readsLesson: number // chance of reading a lesson's word before seeing the answer
  newWord: number // chance a lesson word is new to them by ear
  firstTry: number // chance of reading an unlocked word right the first time
  stability: number // days a new card is remembered at 90%
  growth: number // how much a successful review multiplies stability, before difficulty
}

/** Three heritage learners; the numbers are assumptions (see the header). */
export const PROFILES: Profile[] = [
  { name: 'typical', studyRate: 0.85, readsLesson: 0.15, newWord: 0.05, firstTry: 0.6, stability: 1.5, growth: 2.2 },
  { name: 'struggling', studyRate: 0.7, readsLesson: 0.05, newWord: 0.15, firstTry: 0.4, stability: 0.8, growth: 1.6 },
  { name: 'strong', studyRate: 0.95, readsLesson: 0.35, newWord: 0.02, firstTry: 0.8, stability: 2.5, growth: 2.8 },
]

/** Estimated seconds per card, for the session-length estimate (assumptions, not measured). */
export const SECONDS = { lesson: 30, firstTry: 12, read: 8, meaning: 8, choose: 6 }

/** The daily session should take about this long once reviews have built up. */
export const SESSION_TARGET_MINUTES = 20

interface Memory {
  stability: number
  difficulty: number // 0.6 (easy) to 1.6 (hard): divides the growth
  last: number
}

export interface Day {
  day: number
  studied: boolean
  lessons: number
  firstTries: number
  reviews: number // read, meaning and choose cards that were already scheduled, relearning included
  minutes: number
  dueAtStart: number
}

export interface Result {
  profile: string
  scheduler: string
  days: Day[]
  lessonsDone: number
  readingsRecognized: number
  wordsMastered: number
  reviewAccuracy: number // share of scheduled reviews answered "Got it", as the pilot report counts it
  log: LearnerEvent[] // every event the simulated learner recorded, as the app would store them
}

function recall(memory: Memory, now: number): number {
  const days = Math.max(0, (now - memory.last) / DAY_MS)
  return Math.pow(0.9, days / memory.stability)
}

function strengthen(memory: Memory, now: number, growth: number): void {
  const days = Math.max(0, (now - memory.last) / DAY_MS)
  const spacing = 0.5 + 0.5 * Math.min(days / memory.stability, 2)
  memory.stability = memory.stability * (1 + (growth * spacing) / memory.difficulty)
  memory.last = now
}

function weaken(memory: Memory, now: number): void {
  memory.stability = Math.max(0.5, memory.stability * 0.35)
  memory.last = now
}

/**
 * The app's data, a learner profile, a scheduler, a number of days and a seed
 * in; day-by-day figures out. Deterministic for a given seed. `initial`
 * events are in the log before the first day, such as a placement.
 */
export function simulate(
  data: AppData,
  profile: Profile,
  scheduler: Scheduler = LADDER,
  days = 120,
  seed = 1,
  settings: Settings = DEFAULT_SETTINGS,
  start = Date.parse('2027-01-04T09:00:00'),
  initial: readonly LearnerEvent[] = [],
): Result {
  const chance = random(seed)
  const state: LearnerState = emptyState()
  const memories = new Map<string, Memory>()
  const newMemory = (key: string, now: number, stability: number) => {
    if (!memories.has(key)) memories.set(key, { stability, difficulty: 0.6 + chance(), last: now })
    return memories.get(key)!
  }
  const result: Day[] = []
  const log: LearnerEvent[] = [...initial]
  for (const event of initial) applyEvent(state, event, scheduler)
  let reviewed = 0
  let reviewedRight = 0

  for (let day = 0; day < days; day++) {
    let now = start + day * DAY_MS
    const figures: Day = { day, studied: false, lessons: 0, firstTries: 0, reviews: 0, minutes: 0, dueAtStart: 0 }
    let session = startSession(state, data, now, settings, recentExposure(log, data, now))
    figures.dueAtStart = session.queue.filter((item) => item.type !== 'lesson' && !(item.type === 'read' && item.first)).length
    if (chance() < profile.studyRate) {
      figures.studied = true
      for (let guard = 0; session.queue.length > 0 && guard < 2000; guard++) {
        const item = session.queue[0]
        const at = new Date(now).toISOString()
        const primed = isPrimed(item, data, recentExposure(log, data, now))
        const { events, result: answer, seconds } = answerItem(item, primed, state, data, profile, now, chance, newMemory, memories)
        for (const event of events) {
          const stamped = { ...event, at } as LearnerEvent
          log.push(stamped)
          applyEvent(state, stamped, scheduler)
        }
        if (item.type === 'lesson') figures.lessons++
        else if (item.type === 'read' && item.first) figures.firstTries++
        else {
          figures.reviews++
          reviewed++
          if (answer === 'got') reviewedRight++
        }
        figures.minutes += seconds / 60
        now += seconds * 1000
        session = afterAnswer(session, state, data, item, answer, recentExposure(log, data, now))
      }
    }
    result.push(figures)
  }
  return {
    profile: profile.name,
    scheduler: scheduler.name,
    days: result,
    lessonsDone: state.lessons.size,
    readingsRecognized: [...state.cards].filter(([key, card]) => key.startsWith('choose|') && isMastered(card)).length,
    wordsMastered: [...state.cards].filter(([key, card]) => key.startsWith('read|') && isMastered(card)).length,
    reviewAccuracy: reviewed ? reviewedRight / reviewed : 0,
    log,
  }
}

export function answerItem(
  item: Item,
  primed: boolean,
  state: LearnerState,
  data: AppData,
  profile: Profile,
  now: number,
  chance: () => number,
  newMemory: (key: string, now: number, stability: number) => Memory,
  memories: Map<string, Memory>,
): { events: UnstampedEvent[]; result: Grade | 'lesson'; seconds: number } {
  if (item.type === 'introduction') {
    const lesson = data.lessonsByNumber.get(item.lesson)!
    for (const reading of item.readings) newMemory(`choose|${reading}`, now, profile.stability)
    return { events: [{ kind: 'introduction', word: lesson.word, pinyin: lesson.pinyin, readings: item.readings }], result: 'lesson', seconds: SECONDS.lesson }
  }
  if (item.type === 'lesson') {
    const lesson = data.lessonsByNumber.get(item.lesson)!
    const word = data.words.get(lesson.word)!
    const read = chance() < profile.readsLesson
    newMemory(cardKey('read', word.simplified, word.pinyin), now, read ? profile.stability * 4 : profile.stability)
    for (const reading of lesson.new) newMemory(cardKey('choose', reading.character, reading.pinyin), now, profile.stability * 1.5)
    const isNew = chance() < profile.newWord
    if (isNew) newMemory(cardKey('meaning', word.simplified, word.pinyin), now, profile.stability)
    return {
      events: [
        lessonRecord(lesson, read ? 'read_correct' : 'not_yet'),
        { kind: 'vocab', word: word.simplified, pinyin: word.pinyin, answer: isNew ? 'new' : 'known' },
      ],
      result: 'lesson',
      seconds: SECONDS.lesson,
    }
  }
  if (item.type === 'read' && item.first) {
    const word = data.words.get(item.word)!
    const right = chance() < profile.firstTry
    newMemory(cardKey('read', word.simplified, word.pinyin), now, right ? profile.stability * 1.5 : profile.stability * 0.6)
    const answer: Grade = right ? 'got' : 'missed'
    // As the reading card does: the attempt, whether the sitting showed the
    // word (primed), and "New word to me".
    const isNew = chance() < profile.newWord
    if (isNew) newMemory(cardKey('meaning', word.simplified, word.pinyin), now, profile.stability)
    return {
      events: [
        { kind: 'review', card: 'read', word: word.simplified, pinyin: word.pinyin, answer, first: true, ...(primed ? { primed: true } : {}) },
        { kind: 'vocab', word: word.simplified, pinyin: word.pinyin, answer: isNew ? 'new' : 'known' },
      ],
      result: answer,
      seconds: SECONDS.firstTry,
    }
  }
  const [kind, word, pinyin] =
    item.type === 'choose' ? (['choose', item.character, item.pinyin] as const) : ([item.type, item.word, data.words.get(item.word)!.pinyin] as const)
  const key = cardKey(kind, word, pinyin)
  const memory = memories.get(key) ?? newMemory(key, now, profile.stability)
  const card = state.cards.get(key)
  // Seen earlier in this session (relearning): most learners get it now.
  const relearning = card !== undefined && card.step < 0 && now - memory.last < DAY_MS / 2
  let probability = relearning ? 0.85 : recall(memory, now)
  if (kind === 'choose') probability += (1 - probability) * 0.25 // a guess among four
  const right = chance() < probability
  // Recognition (choose) is assumed to consolidate a little faster than recall.
  if (right && relearning) memory.last = now
  else if (right) strengthen(memory, now, profile.growth * (kind === 'choose' ? 1.2 : 1))
  else weaken(memory, now)
  // Close exists only on reading cards: meaning cards offer Missed and Got it, and choice cards are graded by the app.
  const answer: Grade = !right ? 'missed' : kind === 'read' && chance() < 0.1 ? 'close' : 'got'
  return {
    events: [{ kind: 'review', card: kind, word, pinyin, answer, first: false }],
    result: answer,
    seconds: SECONDS[kind],
  }
}

export interface Summary {
  profile: string
  scheduler: string
  lessonsDone: number
  readingsRecognized: number
  wordsMastered: number
  reviewAccuracy: number
  steadyMinutes: number // mean minutes per study day over the last 30 days
  steadyReviews: number // mean reviews per study day over the last 30 days
  steadyLessons: number // mean lessons per study day over the last 30 days
  maxMinutes: number // the longest day
}

/** A result in; its summary, the steady state taken over the last 30 days. */
export function summarize(result: Result): Summary {
  const recent = result.days.slice(-30).filter((day) => day.studied)
  const mean = (values: number[]) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0)
  return {
    profile: result.profile,
    scheduler: result.scheduler,
    lessonsDone: result.lessonsDone,
    readingsRecognized: result.readingsRecognized,
    wordsMastered: result.wordsMastered,
    reviewAccuracy: result.reviewAccuracy,
    steadyMinutes: mean(recent.map((day) => day.minutes)),
    steadyReviews: mean(recent.map((day) => day.reviews)),
    steadyLessons: mean(recent.map((day) => day.lessons)),
    maxMinutes: Math.max(...result.days.map((day) => day.minutes)),
  }
}

