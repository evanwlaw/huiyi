// What the learner knows, rebuilt from the review log.
//
// Three kinds of knowledge are kept apart (docs/learning-design.md):
//   pronunciation recall  per word and reading: "read" cards
//   vocabulary            per word and reading: whether the learner marked
//                         the word "new to me", and "meaning" cards for
//                         words new to them
//   character readings    introduced by lessons; "choose" cards (pick the
//                         character that completes a word), graded by the
//                         app; first attempts at unlocked words are kept as
//                         evidence about them
// A word made of introduced characters is still unlearned until it has its
// own card.

import { readingKey, type Lesson } from './types.ts'
import { DAY_MS, LADDER, QUICK_CHECK_STEP, type CardState, type Grade, type Scheduler } from './scheduler.ts'

/**
 * How the learner did on "Can you read it?", asked before the answer is
 * shown; or "placed": placement found they can already read the word.
 */
export type Recognition = 'read_correct' | 'read_wrong' | 'not_yet' | 'placed'
export type Vocabulary = 'known' | 'new'
export type CardKind = 'read' | 'meaning' | 'choose'

export type LearnerEvent =
  | {
      at: string
      kind: 'lesson'
      lesson: number
      word: string
      pinyin: string
      readings: string[] // the character readings it introduces: ["一|yi1", "个|ge4"]
      recognition: Recognition
      primed?: boolean // not_yet only: the pronunciation had been shown just before, so this is no miss. Absent before it was recorded
      check_in_days?: number // placed lessons: when the quick check is due, so they don't all fall on one day
    }
  | {
      at: string
      kind: 'introduction' // a reading-only lesson: its word is skipped, but other words need these readings
      lesson?: number // set by replay (curriculum.ts), never stored
      word: string // the word of the lesson it replaces
      pinyin: string
      readings: string[] // those taught
    }
  | { at: string; kind: 'vocab'; word: string; pinyin: string; answer: Vocabulary }
  | {
      at: string
      kind: 'review'
      card: CardKind // for "choose", word is the character and pinyin its reading
      word: string
      pinyin: string
      answer: Grade
      first: boolean // the learner's first attempt at an unlocked word
      primed?: boolean // read cards: the pronunciation had been shown in the previous 30 minutes, so the answer was not unaided
      chose?: string // choose cards: the character picked
      context?: string // choose cards: the word the character was asked in (its pinyin was shown)
    }

/** An event before it is time-stamped (each variant without "at"). */
export type UnstampedEvent = LearnerEvent extends infer Event ? (Event extends unknown ? Omit<Event, 'at'> : never) : never

/** The same lesson identity and reading keys are recorded by practice, placement and simulations. */
export function lessonRecord(lesson: Lesson, recognition: Recognition) {
  return {
    kind: 'lesson' as const,
    lesson: lesson.number,
    word: lesson.word,
    pinyin: lesson.pinyin,
    readings: lesson.new.map(reading => readingKey(reading.character, reading.pinyin)),
    recognition,
  }
}

export interface FirstAttempt {
  word: string
  pinyin: string
  answer: Grade
  at: string
  primed: boolean // the word's pinyin had just been shown: not independent evidence
}

export interface LearnerState {
  cards: Map<string, CardState> // cardKey -> state
  introduced: Map<string, number> // "行|hang2" -> lesson number
  lessons: Map<number, Recognition> // lessons done and how recognition went
  vocabulary: Map<string, Vocabulary> // wordKey -> answer
  firstAttempts: FirstAttempt[]
  lessonsByDay: Map<string, number> // local date -> lessons done that day
  newWordsByDay: Map<string, number> // local date -> unlocked words first tried that day
  skipped: ReadonlyMap<string, string[]> // wordKey -> the skips in force (merge.ts, activeSkips)
}

/** A word and its reading in; the key used for vocabulary ("银行|yin2 hang2"). */
export function wordKey(word: string, pinyin: string): string {
  return `${word}|${pinyin}`
}

/** A card kind, word (or character) and reading in; the card's key ("read|不是|bu4 shi4", "choose|行|hang2"). */
export function cardKey(kind: CardKind, word: string, pinyin: string): string {
  return `${kind}|${word}|${pinyin}`
}

/** A time in; its local calendar date ("2026-12-18"). */
export function localDay(time: number): string {
  const date = new Date(time)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * An event in; the learner's calendar date when it happened. Recorded events
 * (events.ts) carry it, so a learner who flies from Toronto to Shanghai keeps
 * yesterday's lessons on yesterday. Events saved before that format have no
 * date: it is inferred from their time in this device's current time zone,
 * as the app always has.
 */
export function eventDay(event: { at: string; localDate?: string }): string {
  return event.localDate ?? localDay(Date.parse(event.at))
}

export function emptyState(): LearnerState {
  return {
    cards: new Map(),
    introduced: new Map(),
    lessons: new Map(),
    vocabulary: new Map(),
    firstAttempts: [],
    lessonsByDay: new Map(),
    newWordsByDay: new Map(),
    skipped: new Map(),
  }
}

function increment(counts: Map<string, number>, key: string): void {
  counts.set(key, (counts.get(key) ?? 0) + 1)
}

type LessonEvent = Extract<LearnerEvent, { kind: 'lesson' }>
type IntroductionEvent = Extract<LearnerEvent, { kind: 'introduction' }>

/** A lesson's quick check: 3 days later, or for a placed lesson `check_in_days` later. */
function quickCheck(event: LessonEvent, scheduler: Scheduler): CardState {
  const time = Date.parse(event.at)
  const card = scheduler.atStep(QUICK_CHECK_STEP, time)
  return event.recognition === 'placed' && event.check_in_days !== undefined ? { ...card, due: time + event.check_in_days * DAY_MS } : card
}

/**
 * A lesson in; whether it shows the learner could not read its word. Not so
 * if they had just seen its pinyin: like a review looked up first, that says
 * nothing either way.
 */
export function isLessonMiss(event: LessonEvent): boolean {
  return event.recognition === 'read_wrong' || (event.recognition === 'not_yet' && !event.primed)
}

/** A state and a lesson in; the readings it teaches that are not yet introduced are, each with its choose card. */
export function introduceReadings(state: LearnerState, event: LessonEvent | IntroductionEvent, scheduler: Scheduler = LADDER): void {
  for (const reading of event.readings) {
    if (!state.introduced.has(reading)) state.introduced.set(reading, event.lesson ?? 0)
    const [character, pinyin] = reading.split('|')
    const choose = cardKey('choose', character, pinyin)
    if (!state.cards.has(choose)) state.cards.set(choose, event.kind === 'lesson' && event.recognition === 'placed' ? quickCheck(event, scheduler) : scheduler.atStep(0, Date.parse(event.at)))
  }
}

/** A state and a lesson in; the lesson counted among its day's new lessons. */
export function countLesson(state: LearnerState, event: (LessonEvent | IntroductionEvent) & { localDate?: string }): void {
  increment(state.lessonsByDay, eventDay(event))
}

/**
 * A state and one event in; the state updated in place.
 *
 * Lesson: its readings become introduced, each with a choose card due the
 * next day, and the anchor word gets a read card. Read correctly before
 * seeing the answer: the read card starts with a quick check in 3 days.
 * Otherwise it is being learned and comes back later in the session.
 * A word read before its lesson, by ear, has a read card already: the lesson
 * leaves it alone, or counts as a missed review if the word was not read.
 * Vocabulary "new": a meaning card due the next day. Review: the card is
 * scheduled; a first attempt at an unlocked word creates its card and is
 * kept as evidence, and if it was right the card starts with a quick check
 * in 3 days, as for a lesson read correctly. A scheduled reading check
 * whose pronunciation was looked up before the answer (primed) does not move
 * up: it stays due, unless it was missed even so. A placed lesson is like one
 * read correctly, but its quick checks fall `check_in_days` later and it
 * does not count towards the day's new lessons. A reading-only lesson
 * introduces its readings and counts as one of the day's lessons, but says
 * nothing about its word. The scheduler is the app's
 * ladder unless another is given (the simulation compares them).
 */
export function applyEvent(state: LearnerState, event: LearnerEvent & { localDate?: string }, scheduler: Scheduler = LADDER): LearnerState {
  const time = Date.parse(event.at)
  if (event.kind === 'lesson') {
    const placed = event.recognition === 'placed'
    state.lessons.set(event.lesson, event.recognition)
    introduceReadings(state, event, scheduler)
    const key = cardKey('read', event.word, event.pinyin)
    const card = state.cards.get(key)
    if (!card) state.cards.set(key, event.recognition === 'read_correct' || placed ? quickCheck(event, scheduler) : scheduler.learning(time))
    else if (isLessonMiss(event)) state.cards.set(key, scheduler.next(card, 'missed', time))
    if (!placed) countLesson(state, event)
  } else if (event.kind === 'introduction') {
    if (event.readings.every((reading) => state.introduced.has(reading))) return state // taught elsewhere meanwhile
    introduceReadings(state, event, scheduler)
    countLesson(state, event)
  } else if (event.kind === 'vocab') {
    state.vocabulary.set(wordKey(event.word, event.pinyin), event.answer)
    const key = cardKey('meaning', event.word, event.pinyin)
    if (event.answer === 'new' && !state.cards.has(key)) state.cards.set(key, scheduler.atStep(0, time))
  } else {
    const key = cardKey(event.card, event.word, event.pinyin)
    const card = state.cards.get(key)
    if (event.first) {
      state.firstAttempts.push({ word: event.word, pinyin: event.pinyin, answer: event.answer, at: event.at, primed: event.primed === true })
      increment(state.newWordsByDay, eventDay(event))
    }
    // Looked up before answering: not an unaided read, so the check is still owed.
    if (card && event.card === 'read' && !event.first && event.primed && event.answer !== 'missed') return state
    if (event.first && !card && event.answer === 'got' && !event.primed) {
      // Read right before ever seeing the answer: like a lesson read correctly.
      state.cards.set(key, scheduler.atStep(QUICK_CHECK_STEP, time))
    } else {
      state.cards.set(key, scheduler.next(card ?? scheduler.learning(time), event.answer, time))
    }
  }
  return state
}

/** The review log in; the learner's state out. */
export function replay(events: LearnerEvent[], scheduler: Scheduler = LADDER): LearnerState {
  return events.reduce((state, event) => applyEvent(state, event, scheduler), emptyState())
}
