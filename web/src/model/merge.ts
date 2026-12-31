// Combining recorded events (events.ts) from one or more devices, putting
// them in one order and replaying them into the learner's state.
//
// The same set of events gives the same order and the same state, whatever
// order the events arrived in and however often each arrived. One device's
// events replay as the app replays its log today. Rules 1-4 apply where two
// devices did overlapping work offline, rule 5 where a clock was wrong:
//
//   1. A lesson counts once. If two devices both taught (or placed) 不, the
//      later one adds only readings the earlier one did not teach, as when
//      the devices had different versions of the curriculum.
//   2. A repeated lesson that failed ("read wrong" or "not yet") is a miss
//      of that word's reading card at the time it happened, whether the word
//      was placed or taught before. Its choice cards keep their dates. After
//      a placement, which does not count as a day's lesson, it counts as one.
//   3. Only the earliest attempt at an unlocked word is a first attempt. If
//      both devices tried 不是 for the first time, the later try is an
//      ordinary review: transfer evidence is counted once.
//   4. "Got it" or "Close" does not move a card that is not yet due, unless
//      everything that moved the card is known to have come before it. Two
//      successes on the same day on unsynced devices promote 不是 once, not
//      twice. A miss always counts.
//   5. An answer whose time was rejected (history.ts) counts from the last
//      trusted time before it. A right answer does not move a card that
//      changed after that time, or was not due then. If no such time is
//      known, as for a device's first answer, a right answer does not change
//      an existing card's step. It leaves the date too, unless its device
//      had seen every change to the card: then the word is due no later than
//      the answer's recorded time, not hidden by a wrong date. A card it
//      creates is due at once without the step it would have earned. So a
//      correction never makes a word due later than leaving the time as
//      recorded.
//
// The app asks a card only once it is due by the device's clock, so an early
// answer normally means its device had not seen another's review. A clock set
// back during a session can also stamp an answer just before its card was
// due; its device had seen the last change, so it counts. One device's own
// events are unaffected (merge.test.ts checks simulated learners), except by
// rules 1-3, if two of its tabs saved overlapping work or a lesson was
// repeated, and rule 5.
//
// Known limitation: `primed` is what the recording device knew. A lesson on
// the phone that showed 不是 does not mark an answer given minutes later on
// an offline laptop, which counts as unaided.

import { applyEvent, cardKey, countLesson, emptyState, eventDay, introduceReadings, isLessonMiss, localDay, wordKey, type LearnerState, type Recognition } from './learner.ts'
import { reconcile, withCurrentReadings } from './curriculum.ts'
import { LADDER, type CardState, type Scheduler } from './scheduler.ts'
import { canonicalJson, isLearning, requireKnownRules, type LearningEvent, type ProgressEvent } from './events.ts'
import { historyOf, type RejectedTime } from './history.ts'
import type { AppData } from './types.ts'

/**
 * Collections of events in; every event once. Raises an Error if two
 * different events share an ID: that is damage, not something to choose
 * between.
 */
export function combine(...collections: readonly (readonly ProgressEvent[])[]): ProgressEvent[] {
  const byId = new Map<string, ProgressEvent>()
  for (const events of collections) {
    for (const event of events) {
      const known = byId.get(event.id)
      if (known === undefined) byId.set(event.id, event)
      else if (known !== event && canonicalJson(known) !== canonicalJson(event)) throw new Error(`Two different events share the ID ${event.id}.`)
    }
  }
  return [...byId.values()]
}

/** Events with distinct IDs in; the order to replay them (history.ts). */
export const replayOrder = (events: readonly ProgressEvent[]): ProgressEvent[] => historyOf(events).ordered

/**
 * Events in replay order in; the words skipped and not restored, by wordKey,
 * each with its skip IDs (a restore names these). A restore undoes only the
 * skips it names: the ones its device had seen. A skip made on another device
 * at the same time stays until it too is restored. Clocks play no part.
 */
export function activeSkips(events: readonly ProgressEvent[]): Map<string, string[]> {
  const restored = new Set(events.flatMap((event) => (event.kind === 'restore' ? event.skips.map((id) => `${wordKey(event.word, event.pinyin)}#${id}`) : [])))
  const active = new Map<string, string[]>()
  for (const event of events) {
    if (event.kind !== 'skip') continue
    const key = wordKey(event.word, event.pinyin)
    if (restored.has(`${key}#${event.id}`)) continue
    active.set(key, [...(active.get(key) ?? []), event.id])
  }
  return active
}

/** The cards an event can create or move. */
export function cardsOf(event: ProgressEvent): string[] {
  if (event.kind === 'skip' || event.kind === 'restore') return []
  if (event.kind === 'vocab') return [cardKey('meaning', event.word, event.pinyin)]
  if (event.kind === 'introduction') return event.readings.map((reading) => `choose|${reading}`)
  if (event.kind === 'review') return [cardKey(event.card, event.word, event.pinyin)]
  const readings = event.readings.map((reading) => {
    const [character, pinyin] = reading.split('|')
    return cardKey('choose', character, pinyin)
  })
  return [cardKey('read', event.word, event.pinyin), ...readings]
}

/** What replay remembers between events. */
interface Seen {
  lessons: Map<string, Recognition> // wordKey of each lesson anchor -> the result that counts
  changed: Map<string, number> // cardKey -> when it last changed; -Infinity if not known
  movedBy: Map<string, ProgressEvent[]> // cardKey -> the events that changed it
}

/** A new card created by an answer at an unknown time, and when it is due in; the same card one step lower, due then. */
function withoutStep(card: CardState, due: number, scheduler: Scheduler): CardState {
  const start = card.step > 0 ? scheduler.atStep(card.step - 1, due) : scheduler.learning(due)
  return { ...start, due, reviews: card.reviews, lapses: card.lapses }
}

/**
 * The state, one event at the time it counts from, `seen`, whether a right
 * answer to a card counts before the card is due, and the scheduler in; the
 * state and `seen.lessons` updated in place by the event and rules 1-4.
 */
function applyRules(state: LearnerState, event: LearningEvent, seen: Seen, countsEarly: (key: string) => boolean, scheduler: Scheduler): void {
  if (event.kind === 'lesson') {
    const anchor = wordKey(event.word, event.pinyin)
    const earlier = seen.lessons.get(anchor)
    if (earlier !== undefined) {
      introduceReadings(state, event, scheduler) // rule 1
      if (!isLessonMiss(event)) return
      const key = cardKey('read', event.word, event.pinyin)
      state.cards.set(key, scheduler.next(state.cards.get(key)!, 'missed', Date.parse(event.at))) // rule 2
      if (earlier !== 'placed') return
      state.lessons.set(event.lesson, event.recognition)
      countLesson(state, event)
      seen.lessons.set(anchor, event.recognition)
      return
    }
    seen.lessons.set(anchor, event.recognition)
  } else if (event.kind === 'review') {
    const key = cardKey(event.card, event.word, event.pinyin)
    const card = state.cards.get(key)
    if (card && card.step >= 0 && card.due > Date.parse(event.at) && event.answer !== 'missed' && !countsEarly(key)) return // rule 4
    if (event.first && card) {
      applyEvent(state, { ...event, first: false }, scheduler) // rule 3
      return
    }
  }
  applyEvent(state, event, scheduler)
}

/** An event whose time was rejected in; the event at the time it counts from, on its recorded date if it can have happened then. */
function corrected(event: LearningEvent, { from, until }: RejectedTime): LearningEvent {
  const time = from ?? Math.min(until, Date.parse(event.at))
  const day = eventDay(event)
  const possible = day <= localDay(until) && (from === null || day >= localDay(from))
  return { ...event, at: new Date(time).toISOString(), localDate: possible ? day : localDay(time) }
}

/**
 * The state, one event (in replay order), its bounds if its time was
 * rejected, `seen`, the history and the scheduler in; the state and `seen`
 * updated in place by the event, rules 1-4 and rule 5.
 */
function applyRecorded(state: LearnerState, event: LearningEvent, rejected: RejectedTime | undefined, seen: Seen, isKnownAfter: (event: LearningEvent, others: ProgressEvent[]) => boolean, scheduler: Scheduler): void {
  const keys = cardsOf(event)
  const since = rejected ? (rejected.from ?? -Infinity) : Date.parse(event.at)
  if (rejected && event.kind === 'review' && event.answer !== 'missed' && state.cards.has(keys[0])) {
    if (rejected.from === null || (seen.changed.get(keys[0]) ?? -Infinity) > since) { // rule 5
      const card = state.cards.get(keys[0])!
      const time = Date.parse(event.at)
      // Its own device had set the card's date, perhaps by the wrong clock: do not leave the word hidden until then.
      if (card.due > time && isKnownAfter(event, seen.movedBy.get(keys[0]) ?? [])) state.cards.set(keys[0], { ...card, due: time })
      return
    }
  }
  const before = keys.map((key) => state.cards.get(key))
  const counted = rejected ? corrected(event, rejected) : event
  applyRules(state, counted, seen, (key) => !rejected && isKnownAfter(event, seen.movedBy.get(key) ?? []), scheduler)
  keys.forEach((key, index) => {
    const card = state.cards.get(key)
    if (!card || card === before[index]) return
    if (rejected?.from === null && !before[index]) state.cards.set(key, withoutStep(card, Date.parse(counted.at), scheduler)) // rule 5
    seen.changed.set(key, since)
    const movers = seen.movedBy.get(key)
    if (movers) movers.push(event)
    else seen.movedBy.set(key, [event])
  })
}

export interface Replayed {
  state: LearnerState
  log: LearningEvent[] // the learning events in replay order, as recorded, matched to the current curriculum
  skipped: Map<string, string[]> // see activeSkips
  rejected: RejectedTime[] // events whose time was not trusted
  missing: string[] // events known to be missing: the app should say so and offer a download
  /** The result with more events, or null if they need a full replay. */
  extend(added: readonly ProgressEvent[]): Replayed | null
}

/**
 * Recorded events (any order, repeats allowed), the current data and the
 * scheduler in; the learner's state, the replayed log and the skipped words.
 * The state depends only on which events there are, the curriculum and the
 * rules each was recorded under. Raises an Error if any event, of whatever
 * kind, was recorded under rules this version does not have: applying it by
 * other rules, or ignoring it, would give a wrong state. With `trustClocks`,
 * no time is rejected (migrationCheck.ts).
 */
export function replayEvents(events: readonly ProgressEvent[], data: AppData, scheduler: Scheduler = LADDER, trustClocks = false): Replayed {
  events.forEach(requireKnownRules)
  // Combined first: two copies of an event must match as they were saved.
  const { ordered, rejected, missing, isSettled, isKnownAfter } = historyOf(withCurrentReadings(combine(events), data), trustClocks)
  const recorded = new Map(ordered.map((event) => [event.id, event])) // reconcile copies events
  // One at a time: the first that is not known settles it, and a much-reviewed card has thousands.
  const known = (event: LearningEvent, others: ProgressEvent[]) => others.every((other) => isKnownAfter(recorded.get(event.id)!, [recorded.get(other.id)!]))
  const bounds = new Map(rejected.map((each) => [each.event.id, each]))
  // reconcile keeps every field of an event; it only rematches lessons.
  const log = reconcile(ordered.filter(isLearning), data) as LearningEvent[]
  const state = emptyState()
  const seen: Seen = { lessons: new Map(), changed: new Map(), movedBy: new Map() }
  for (const event of log) applyRecorded(state, event, bounds.get(event.id), seen, known, scheduler)
  const skipped = activeSkips(ordered)
  state.skipped = skipped
  const last = ordered.at(-1)
  // Can the next event of the device that recorded the last one only come last, whatever else is known?
  const isOneLine = isSettled && last !== undefined && isKnownAfter(last, ordered.slice(0, -1))
  const extend = isOneLine ? (added: readonly ProgressEvent[]) => extended(replayed, seen.lessons, last, added, data, scheduler) : () => null
  const replayed: Replayed = { state, log, skipped, rejected, missing, extend }
  return replayed
}

/**
 * A result, the lessons it had, its last event and events recorded since in;
 * the new result, the old one left as it was. Replaying months of answers for
 * each new one would make a phone wait. Each event must simply follow the last
 * one: the same device, the next number and no earlier a time. Then every other
 * event is known to have come before it, and rules 4 and 5 do not arise.
 * Null otherwise.
 */
function extended(before: Replayed, lessons: Seen['lessons'], last: ProgressEvent, saved: readonly ProgressEvent[], data: AppData, scheduler: Scheduler): Replayed | null {
  const added = withCurrentReadings(saved, data)
  let previous = last
  for (const event of added) {
    if (event.device !== previous.device || event.sequence !== previous.sequence + 1 || event.after || Date.parse(event.at) < Date.parse(previous.at)) return null
    requireKnownRules(event)
    previous = event
  }
  const { state: old } = before
  const state: LearnerState = {
    ...old,
    cards: new Map(old.cards),
    introduced: new Map(old.introduced),
    lessons: new Map(old.lessons),
    vocabulary: new Map(old.vocabulary),
    firstAttempts: [...old.firstAttempts],
    lessonsByDay: new Map(old.lessonsByDay),
    newWordsByDay: new Map(old.newWordsByDay),
  }
  const seen: Seen = { lessons: new Map(lessons), changed: new Map(), movedBy: new Map() }
  const log = reconcile(added.filter(isLearning), data) as LearningEvent[]
  for (const event of log) applyRules(state, event, seen, () => true, scheduler)
  let { skipped } = before
  if (added.some((event) => !isLearning(event))) {
    skipped = new Map(skipped)
    for (const event of added) {
      if (event.kind !== 'skip' && event.kind !== 'restore') continue
      const key = wordKey(event.word, event.pinyin)
      const left = event.kind === 'skip' ? [...(skipped.get(key) ?? []), event.id] : (skipped.get(key) ?? []).filter((id) => !event.skips.includes(id))
      if (left.length > 0) skipped.set(key, left)
      else skipped.delete(key)
    }
    state.skipped = skipped
  }
  const after: Replayed = { ...before, state, log: [...before.log, ...log], skipped, extend: (more) => extended(after, seen.lessons, previous, more, data, scheduler) }
  return after
}
