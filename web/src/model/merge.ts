// Combining recorded events (events.ts) from one or more devices, putting
// them in one order and replaying them into the learner's state.
//
// The same set of events gives the same order and the same state, whatever
// order the events arrived in and however often each arrived. One device's
// events replay as the app replays its log today; four rules apply where two
// devices did overlapping work offline:
//
//   1. A lesson counts once. If two devices both taught (or placed) 不, the
//      later one adds only readings the earlier one did not teach, as when
//      the devices had different versions of the curriculum.
//   2. A failed lesson overrides an earlier placement. If placement found 不
//      readable and a later lesson was "read wrong" or "not yet", that is a
//      miss at the time it happened, and the lesson counts for that day.
//   3. Only the earliest attempt at an unlocked word is a first attempt. If
//      both devices tried 不是 for the first time, the later try is an
//      ordinary review: transfer evidence is counted once.
//   4. "Got it" or "Close" does not move a card that is not yet due. Two
//      successes on the same day promote 不是 once, not twice. A miss always
//      counts.
//
// The app asks a card only once it is due by the device's clock, so an early
// answer normally means its device had not seen another's review, whichever
// device moved the card last. One device's own events are unaffected
// (merge.test.ts checks simulated learners), with three exceptions: rule 2;
// two tabs that saved overlapping work; and a clock set back during a
// session, which can stamp an answer just before its card was due. That
// answer is ignored, so the card stays due and is asked again.
//
// Known limitation: `primed` is what the recording device knew. A lesson on
// the phone that showed 不是 does not mark an answer given minutes later on
// an offline laptop, which counts as unaided.

import { applyEvent, cardKey, countLesson, emptyState, introduceReadings, wordKey, type LearnerState, type Recognition } from './learner.ts'
import { reconcile } from './curriculum.ts'
import { LADDER, type Scheduler } from './scheduler.ts'
import { canonicalJson, isLearning, requireKnownRules, type LearningEvent, type ProgressEvent } from './events.ts'
import type { AppData } from './types.ts'

/**
 * Collections of events in; every event once. Raises an Error if two
 * different events share an ID: that is damage, not something to choose
 * between.
 */
export function combine(...collections: readonly (readonly ProgressEvent[])[]): ProgressEvent[] {
  const byId = new Map<string, ProgressEvent>()
  const content = new Map<string, string>()
  for (const events of collections) {
    for (const event of events) {
      const text = canonicalJson(event)
      const known = content.get(event.id)
      if (known === undefined) {
        byId.set(event.id, event)
        content.set(event.id, text)
      } else if (known !== text) {
        throw new Error(`Two different events share the ID ${event.id}.`)
      }
    }
  }
  return [...byId.values()]
}

/** Within one device: by sequence; the same sequence twice (copied browser storage) by ID. */
const bySequence = (a: ProgressEvent, b: ProgressEvent) => a.sequence - b.sequence || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/** Across devices: by time, then device, sequence and ID, so that no two events tie. */
function isBefore(a: ProgressEvent, b: ProgressEvent): boolean {
  const time = Date.parse(a.at) - Date.parse(b.at)
  if (time !== 0) return time < 0
  if (a.device !== b.device) return a.device < b.device
  return bySequence(a, b) < 0
}

/**
 * Events with distinct IDs in; the order to replay them. Each device's events
 * stay in sequence order. Across devices, the next event is the earliest of
 * the devices' next events (a k-way merge). Only each device's next event is
 * compared, so a clock corrected backwards cannot create a cycle: device A
 * records A1 at 10:10 and A2 at 10:00, device B records B1 at 10:05, and the
 * order is B1, A1, A2. Linear in the number of events for a few devices.
 */
export function replayOrder(events: readonly ProgressEvent[]): ProgressEvent[] {
  const queues = new Map<string, ProgressEvent[]>()
  for (const event of events) {
    const queue = queues.get(event.device)
    if (queue) queue.push(event)
    else queues.set(event.device, [event])
  }
  for (const queue of queues.values()) queue.sort(bySequence)
  const heads = [...queues.values()].map(() => 0)
  const lists = [...queues.values()]
  const ordered: ProgressEvent[] = []
  for (;;) {
    let next = -1
    for (let index = 0; index < lists.length; index++) {
      if (heads[index] < lists[index].length && (next < 0 || isBefore(lists[index][heads[index]], lists[next][heads[next]]))) next = index
    }
    if (next < 0) return ordered
    ordered.push(lists[next][heads[next]++])
  }
}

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

/**
 * The state, one event (in replay order), how each lesson anchor (wordKey)
 * was first recorded or has failed since, and the scheduler in; the state
 * and `lessons` updated in place by the event and rules 1-4.
 */
function applyRecorded(state: LearnerState, event: LearningEvent, lessons: Map<string, Recognition>, scheduler: Scheduler): void {
  if (event.kind === 'lesson') {
    const anchor = wordKey(event.word, event.pinyin)
    const earlier = lessons.get(anchor)
    if (earlier !== undefined) {
      introduceReadings(state, event, scheduler) // rule 1
      if (earlier !== 'placed' || (event.recognition !== 'read_wrong' && event.recognition !== 'not_yet')) return
      // rule 2: the placement was wrong, and this is the first time the lesson was taught
      const key = cardKey('read', event.word, event.pinyin)
      state.cards.set(key, scheduler.next(state.cards.get(key)!, 'missed', Date.parse(event.at)))
      state.lessons.set(event.lesson, event.recognition)
      countLesson(state, event)
      lessons.set(anchor, event.recognition)
      return
    }
    lessons.set(anchor, event.recognition)
  } else if (event.kind === 'review') {
    const card = state.cards.get(cardKey(event.card, event.word, event.pinyin))
    if (card && card.step >= 0 && card.due > Date.parse(event.at) && event.answer !== 'missed') return // rule 4
    if (event.first && card) {
      applyEvent(state, { ...event, first: false }, scheduler) // rule 3
      return
    }
  }
  applyEvent(state, event, scheduler)
}

export interface Replayed {
  state: LearnerState
  log: LearningEvent[] // the learning events in replay order, matched to the current curriculum
  skipped: Map<string, string[]> // see activeSkips
}

/**
 * Recorded events (any order, repeats allowed), the current data and the
 * scheduler in; the learner's state, the replayed log and the skipped words.
 * The state depends only on which events there are, the curriculum and the
 * rules each was recorded under. Raises an Error if any event, of whatever
 * kind, was recorded under rules this version does not have: applying it by
 * other rules, or ignoring it, would give a wrong state.
 */
export function replayEvents(events: readonly ProgressEvent[], data: AppData, scheduler: Scheduler = LADDER): Replayed {
  events.forEach(requireKnownRules)
  const ordered = replayOrder(combine(events))
  // reconcile keeps every field of an event; it only rematches lessons.
  const log = reconcile(ordered.filter(isLearning), data) as LearningEvent[]
  const state = emptyState()
  const lessons = new Map<string, Recognition>()
  for (const event of log) applyRecorded(state, event, lessons, scheduler)
  return { state, log, skipped: activeSkips(ordered) }
}
