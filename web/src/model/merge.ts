// Combining recorded events (events.ts) from one or more devices, putting
// them in one order and replaying them into the learner's state.
//
// The same set of events gives the same order and the same state, whatever
// order the events arrived in and however often each arrived. One device's
// events replay exactly as the app replays its log today; three rules apply
// only where two devices did overlapping work offline:
//
//   1. A lesson counts once. If two devices both taught (or placed) 不, the
//      later one changes nothing.
//   2. Only the earliest attempt at an unlocked word is a first attempt. If
//      both devices tried 不是 for the first time, the later try is an
//      ordinary review: transfer evidence is counted once.
//   3. "Got it" or "Close" does not move a card again that is not yet due,
//      when its last change came from another device. Two successes on the
//      same day promote 不是 once, not twice. A miss always counts.
//
// A device never asks a card before it is due, so rules 1-3 never apply to
// one device's own events (merge.test.ts checks simulated learners).

import { applyEvent, cardKey, emptyState, wordKey, type LearnerEvent, type LearnerState } from './learner.ts'
import { reconcile } from './curriculum.ts'
import { LADDER, type Scheduler } from './scheduler.ts'
import { canonicalJson, isLearning, RULES_VERSION, type LearningEvent, type ProgressEvent } from './events.ts'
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

/** The cards an event can create or move. */
function cardsOf(event: LearnerEvent): string[] {
  if (event.kind === 'lesson') {
    const readings = event.readings.map((reading) => {
      const [character, pinyin] = reading.split('|')
      return cardKey('choose', character, pinyin)
    })
    return [cardKey('read', event.word, event.pinyin), ...readings]
  }
  if (event.kind === 'vocab') return [cardKey('meaning', event.word, event.pinyin)]
  return [cardKey(event.card, event.word, event.pinyin)]
}

/** What replay remembers between events for rules 1-3. */
interface Seen {
  lessons: Set<string> // wordKey of lesson anchors applied
  changedBy: Map<string, string> // cardKey -> device whose event last created or moved it
}

/**
 * The state, one event (in replay order), what replay has seen and the
 * scheduler in; the state updated in place by the event and rules 1-3.
 * Raises an Error for an event recorded under rules this version does not
 * have: applying it by other rules would give wrong dates.
 */
function applyRecorded(state: LearnerState, event: LearningEvent, seen: Seen, scheduler: Scheduler): void {
  const rules = event.rulesVersion ?? 1
  if (rules > RULES_VERSION) {
    throw new Error(`This progress was recorded by a newer version of HUIYI (rules ${rules}). Update the app to continue.`)
  }
  let applied: LearnerEvent = event
  if (event.kind === 'lesson') {
    const anchor = wordKey(event.word, event.pinyin)
    if (seen.lessons.has(anchor)) return // rule 1
    seen.lessons.add(anchor)
  } else if (event.kind === 'review') {
    const key = cardKey(event.card, event.word, event.pinyin)
    const card = state.cards.get(key)
    if (event.first && card) applied = { ...event, first: false } // rule 2
    const early = card !== undefined && card.step >= 0 && card.due > Date.parse(event.at)
    if (early && event.answer !== 'missed' && seen.changedBy.get(key) !== event.device) return // rule 3
  }
  const keys = cardsOf(applied)
  const before = keys.map((key) => state.cards.get(key))
  applyEvent(state, applied, scheduler)
  keys.forEach((key, index) => {
    if (state.cards.get(key) !== before[index]) seen.changedBy.set(key, event.device)
  })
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
 * rules each was recorded under.
 */
export function replayEvents(events: readonly ProgressEvent[], data: AppData, scheduler: Scheduler = LADDER): Replayed {
  const ordered = replayOrder(combine(events))
  // reconcile keeps every field of an event; it only rematches lessons.
  const log = reconcile(ordered.filter(isLearning), data) as LearningEvent[]
  const state = emptyState()
  const seen: Seen = { lessons: new Set(), changedBy: new Map() }
  for (const event of log) applyRecorded(state, event, seen, scheduler)
  return { state, log, skipped: activeSkips(ordered) }
}
