// The order recorded events happened in, and which of their times to trust.
//
// What came before an event is known without clocks: its device's previous
// event, or the events it names in `after` (events.ts). Clocks decide only
// between events of which neither is known to have come first.
//
// A clock can be wrong. Each event and the ones before it, back to the first,
// form a chain in which times should never go backwards. Where they do, the
// largest set of times that agrees with the chain is trusted and the others
// are rejected (on a tie, the earlier times are trusted):
//
//   days 0, 365, 0.01, 0.02   ->  365 is rejected: it happened between
//                                 day 0 and day 0.01
//
// A rejected answer is placed just before the next trusted one, the latest it
// can have happened; merge.ts counts its due dates from the trusted time
// before it, the earliest. If its own time is earlier still, there is no
// telling which of the two is wrong (after a session on a fast clock, the
// first right time looks like the odd one out), so no earliest time is known.
// An event with nothing trusted after it keeps its recorded time. The
// recorded `at` never changes.
//
// Copied browser storage gives two devices one ID and one numbering. From the
// first number used twice, which copy recorded an event is not known: those
// events go by their times alone, and none is rejected.
//
// Not detectable: a wrong clock that nothing contradicts yet, and a first
// time in the past (year 2020, then today, is a possible history).

import type { ProgressEvent } from './events.ts'

/** An event whose time was rejected: it happened after `from` (null if not known: nothing trusted came before, or only a time later than its own) and before `until`. */
export interface RejectedTime {
  event: ProgressEvent
  from: number | null
  until: number
}

export interface History {
  ordered: ProgressEvent[]
  rejected: RejectedTime[] // in the same order
  missing: string[] // events that others say came before them, but that are not here
  /**
   * Whether an answer added after the last event, by the same device and no
   * earlier by its clock, leaves the order and every time judged as they are.
   * Not so after an answer whose own time is in doubt: 不 answered on a clock
   * set back a year is only rejected once a later answer contradicts it.
   */
  isSettled: boolean
  /** An event and others placed before it in; whether all of them are known to have come first, without relying on clocks. */
  isKnownAfter(event: ProgressEvent, others: readonly ProgressEvent[]): boolean
}

const byId = (a: ProgressEvent, b: ProgressEvent) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
/** Within one device: by sequence; the same sequence twice (copied browser storage) by ID. */
const bySequence = (a: ProgressEvent, b: ProgressEvent) => a.sequence - b.sequence || byId(a, b)

interface Links {
  before: Map<ProgressEvent, ProgressEvent[]> // the events known to come directly before each; its own device's first
  copied: Set<ProgressEvent> // events recorded after browser storage was copied: see the header
  missing: string[] // IDs, or "device event number", of predecessors that are not here
}

/**
 * Events with distinct IDs in; how they are linked. An event whose
 * predecessor is missing follows its device's nearest earlier event instead,
 * so a damaged history still replays in order.
 */
function linksOf(events: readonly ProgressEvent[]): Links {
  const known = new Map(events.map((event) => [event.id, event]))
  const devices = new Map<string, ProgressEvent[]>()
  for (const event of events) {
    const list = devices.get(event.device)
    if (list) list.push(event)
    else devices.set(event.device, [event])
  }
  const before = new Map<ProgressEvent, ProgressEvent[]>()
  const copied = new Set<ProgressEvent>()
  const missing = new Set<string>()
  for (const list of devices.values()) {
    list.sort(bySequence)
    let previous: ProgressEvent | undefined // the device's event before this one
    let diverged = false
    list.forEach((event, index) => {
      const named = (event.after ?? []).flatMap((id) => known.get(id) ?? [])
      for (const id of event.after ?? []) if (!known.has(id)) missing.add(id)
      const own = named.filter((each) => each.device === event.device)
      const others = named.filter((each) => each.device !== event.device).sort(byId)
      if (own.length > 0) {
        before.set(event, [...own.sort(bySequence), ...others]) // as in v1 logs, which copies share: `after` tells them apart
        previous = event
        return
      }
      if (named.length === (event.after?.length ?? 0) && event.sequence > 1 && (index === 0 || list[index - 1].sequence < event.sequence - 1)) {
        const twin = index > 0 && list[index - 1].sequence === event.sequence
        if (!twin) missing.add(`${event.device} event ${event.sequence - 1}`)
      }
      diverged ||= list[index + 1]?.sequence === event.sequence
      if (diverged) copied.add(event)
      before.set(event, previous ? [previous, ...others] : others)
      if (!diverged) previous = event
    })
  }
  return { before, copied, missing: [...missing].sort() }
}

/** Times in chain order in; whether each is trusted: the largest set that never goes backwards, the earliest-ending one on a tie. */
export function trustedTimes(times: readonly number[]): boolean[] {
  const ends: number[] = [] // ends[n]: index of the smallest time that ends a trusted run of n + 1
  const previous = times.map(() => -1)
  times.forEach((time, index) => {
    let low = 0
    let high = ends.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (times[ends[middle]] <= time) low = middle + 1
      else high = middle
    }
    if (low > 0) previous[index] = ends[low - 1]
    ends[low] = index
  })
  const trusted = times.map(() => false)
  for (let index = ends.at(-1) ?? -1; index >= 0; index = previous[index]) trusted[index] = true
  return trusted
}

/** Where an event goes among events not known to come before or after it, and its bounds if its time was rejected. */
interface Placing {
  time: number
  rejected?: RejectedTime
}

/**
 * Events in an order that respects what came before, and each one's direct
 * predecessors, in; where each goes in time. Copies of one history that
 * diverged share the start of their chains: a shared event is judged by the
 * longest chain it is in. Copied events are in no chain. Also returns
 * whether an event ends its chain so that adding to it changes nothing
 * (History.isSettled): its time is trusted, and its chain is already the
 * one each event before it is judged by.
 */
function placings(sorted: readonly ProgressEvent[], { before, copied }: Links): { placed: Map<ProgressEvent, Placing>; isSettled: (last: ProgressEvent) => boolean } {
  const parent = (event: ProgressEvent): ProgressEvent | undefined => {
    const previous = before.get(event)![0]
    return previous && !copied.has(previous) ? previous : undefined
  }
  const length = new Map<ProgressEvent, number>() // of the longest chain from each event onwards
  const next = new Map<ProgressEvent, ProgressEvent>() // the event after it on that chain
  for (let index = sorted.length - 1; index >= 0; index--) {
    const event = sorted[index]
    if (copied.has(event)) continue
    const own = (length.get(event) ?? 0) + 1
    length.set(event, own)
    const previous = parent(event)
    if (!previous) continue
    const best = length.get(previous) ?? 0
    if (own > best || (own === best && byId(event, next.get(previous)!) < 0)) {
      length.set(previous, own)
      next.set(previous, event)
    }
  }
  const placed = new Map<ProgressEvent, Placing>([...copied].map((event) => [event, { time: Date.parse(event.at) }]))
  for (const head of sorted) {
    if (placed.has(head)) continue
    const shared: ProgressEvent[] = []
    for (let event = parent(head); event; event = parent(event)) shared.push(event)
    const chain = shared.reverse()
    const start = chain.length
    for (let event: ProgressEvent | undefined = head; event; event = next.get(event)) chain.push(event)
    const times = chain.map((event) => Date.parse(event.at))
    const trusted = trustedTimes(times)
    const until: (number | null)[] = []
    for (let index = chain.length - 1, following: number | null = null; index >= 0; index--) {
      if (trusted[index]) following = times[index]
      until[index] = following
    }
    let from: number | null = null
    chain.forEach((event, index) => {
      if (trusted[index]) from = times[index]
      if (index < start) return
      const end = until[index]
      if (trusted[index]) placed.set(event, { time: times[index] })
      else if (end === null) placed.set(event, { time: from! })
      else placed.set(event, { time: end, rejected: { event, from: from !== null && from <= times[index] ? from : null, until: end } })
    })
  }
  const isSettled = (last: ProgressEvent) => {
    const { time, rejected } = placed.get(last)!
    if (copied.has(last) || rejected || time !== Date.parse(last.at)) return false
    for (let event = last, previous = parent(event); previous; event = previous, previous = parent(event)) if (next.get(previous) !== event) return false
    return true
  }
  return { placed, isSettled }
}

/** Items added in any order come out smallest first, each in time proportional to the logarithm of how many wait. */
class Queue<Item> {
  private readonly items: Item[] = []
  private readonly isBefore: (a: Item, b: Item) => boolean
  constructor(isBefore: (a: Item, b: Item) => boolean) {
    this.isBefore = isBefore
  }

  add(item: Item): void {
    const { items } = this
    let index = items.push(item) - 1
    while (index > 0) {
      const above = (index - 1) >> 1
      if (!this.isBefore(item, items[above])) break
      items[index] = items[above]
      index = above
    }
    items[index] = item
  }

  next(): Item | undefined {
    const { items } = this
    const first = items[0]
    const last = items.pop()
    if (last === undefined || items.length === 0) return first
    let index = 0
    for (;;) {
      let below = 2 * index + 1
      if (below >= items.length) break
      if (below + 1 < items.length && this.isBefore(items[below + 1], items[below])) below++
      if (!this.isBefore(items[below], last)) break
      items[index] = items[below]
      index = below
    }
    items[index] = last
    return first
  }
}

/**
 * Events in, and where each goes in time; the events in order. The next event
 * is always the earliest of those whose predecessors have all been placed;
 * equal times go by device, sequence and ID, so that no two events tie.
 * Raises an Error if events follow each other in a circle, which only damage
 * can cause.
 */
function sortEvents(events: readonly ProgressEvent[], before: Map<ProgressEvent, ProgressEvent[]>, timeOf: (event: ProgressEvent) => number): ProgressEvent[] {
  const isBefore = (a: ProgressEvent, b: ProgressEvent) =>
    (timeOf(a) - timeOf(b) || (a.device < b.device ? -1 : a.device > b.device ? 1 : bySequence(a, b))) < 0
  const waiting = new Map<ProgressEvent, number>()
  const followers = new Map<ProgressEvent, ProgressEvent[]>()
  const ready = new Queue(isBefore)
  for (const event of events) {
    const previous = before.get(event)!
    waiting.set(event, previous.length)
    if (previous.length === 0) ready.add(event)
    for (const each of previous) {
      const list = followers.get(each)
      if (list) list.push(event)
      else followers.set(each, [event])
    }
  }
  const ordered: ProgressEvent[] = []
  for (let event = ready.next(); event; event = ready.next()) {
    ordered.push(event)
    for (const follower of followers.get(event) ?? []) {
      const left = waiting.get(follower)! - 1
      waiting.set(follower, left)
      if (left === 0) ready.add(follower)
    }
  }
  if (ordered.length < events.length) throw new Error('The progress is damaged: some events each follow each other.')
  return ordered
}

/**
 * Events with distinct IDs, in any order, in; their history. With
 * `trustClocks`, no time is rejected (to see what rejecting changes).
 */
export function historyOf(events: readonly ProgressEvent[], trustClocks = false): History {
  const links = linksOf(events)
  const { before, missing } = links
  const recorded = new Map(events.map((event) => [event, Date.parse(event.at)]))
  const sorted = sortEvents(events, before, (event) => recorded.get(event)!)
  const isKnownAfter = knownOrder(sorted, before)
  if (trustClocks) return { ordered: sorted, rejected: [], missing, isSettled: false, isKnownAfter }
  const { placed, isSettled } = placings(sorted, links)
  const ordered = sortEvents(events, before, (event) => placed.get(event)!.time)
  return { ordered, rejected: ordered.flatMap((event) => placed.get(event)!.rejected ?? []), missing, isSettled: ordered.length > 0 && isSettled(ordered.at(-1)!), isKnownAfter }
}

/** Where an event is among the events known to come before each other: its place on one chain, and how far along every other chain is known to come before it. */
interface Known {
  chain: number
  index: number
  outside: ReadonlyMap<number, number> // chain -> the last index on it known to come first; shared by events that follow each other
}

/**
 * Events in an order that respects what came before, and what came directly
 * before each, in; History.isKnownAfter. Events that follow each other form
 * chains: usually one per device, and another where copies of a history
 * diverged. An event then knows, for each chain, how far it had seen, so a
 * question takes the same time however long the history is.
 */
function knownOrder(sorted: readonly ProgressEvent[], before: Map<ProgressEvent, ProgressEvent[]>): History['isKnownAfter'] {
  const known = new Map<ProgressEvent, Known>()
  const ends: number[] = [] // chain -> the index of its last event so far
  for (const event of sorted) {
    const previous = before.get(event)!.map((each) => known.get(each)!)
    const direct = previous.find(({ chain, index }) => ends[chain] === index)
    const chain = direct ? direct.chain : ends.push(-1) - 1
    const others = previous.filter((each) => each !== direct)
    let outside = direct ? direct.outside : NOTHING
    if (others.length > 0) {
      const reach = new Map(outside)
      const add = (from: number, index: number) => {
        if (from !== chain && index > (reach.get(from) ?? -1)) reach.set(from, index)
      }
      for (const other of others) {
        other.outside.forEach((index, from) => add(from, index))
        add(other.chain, other.index)
      }
      outside = reach
    }
    known.set(event, { chain, index: ++ends[chain], outside })
  }
  return (event, others) => {
    const own = known.get(event)!
    return others.every((other) => {
      const { chain, index } = known.get(other)!
      return chain === own.chain ? index < own.index : index <= (own.outside.get(chain) ?? -1)
    })
  }
}

const NOTHING: ReadonlyMap<number, number> = new Map()

/** Events with distinct IDs in; those that nothing here is known to follow: what an event recorded now comes after. */
export function headsOf(events: readonly ProgressEvent[]): string[] {
  const followed = new Set([...linksOf(events).before.values()].flat())
  return events.filter((event) => !followed.has(event)).map((event) => event.id)
}

/** Events in; what is known to be missing from them (History.missing). Raises an Error if events follow each other in a circle. */
export const missingFrom = (events: readonly ProgressEvent[]): string[] => historyOf(events, true).missing

/**
 * An imported history in; raises an Error if any event is missing or events
 * follow each other in a circle, so that nothing of it is written. Saved progress is not refused: it replays
 * without the missing events, and the app says so (Replayed.missing).
 */
export function requireComplete(events: readonly ProgressEvent[]): void {
  const missing = missingFrom(events)
  if (missing.length > 0) throw new Error(`The progress is incomplete: ${missing.length} ${missing.length === 1 ? 'event is' : 'events are'} missing.`)
}
