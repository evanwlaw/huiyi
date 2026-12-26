// Progress as recorded events: the format that combines across devices
// (docs/roadmap.md, Step 3). history.ts orders them and merge.ts replays them.
//
// Every lesson, answer and placement is an event that is never changed or
// deleted. Besides what the learner did (learner.ts), each event records:
//
//   id            unique: a random UUID, or for an event saved in the older
//                 format ("v1"), one derived from that log (legacyEvents)
//   device        the browser storage that recorded it, as a random ID
//                 (Safari and Chrome on one phone are two devices)
//   sequence      its place among that device's events: 1, 2, 3...
//   after         only where the sequence cannot show what came before: the
//                 IDs of the events directly before this one. Used by the
//                 first event after a migrated v1 log, the first after an
//                 import or sync (this device's last event and the last
//                 imported ones), and every v1 event
//   at            when it happened, by that device's clock, never adjusted
//   localDate     the learner's calendar date at that moment, 2027-03-01;
//                 absent on v1 events, whose date is inferred (eventDay)
//   rulesVersion  the learning rules it was recorded under; absent means 1
//
// A device's own events keep their sequence order even if its clock is
// corrected backwards. Combining copies of the same event (a repeated import,
// a retried sync) adds nothing, because they share an ID.

import { localDay, type LearnerEvent, type UnstampedEvent } from './learner.ts'
import { isEvent, isReadings, isWord, isWordPinyin } from './storage.ts'

/**
 * The learning rules new events are recorded under. Replay applies each
 * event by the rules it was recorded under, so a deliberate change to how
 * answers move cards takes a new version and keeps the old rules for old
 * events. A fix for behavior that was wrong may change the current version
 * in place, with a report of the cards it moves (scripts/compat.ts,
 * scripts/simulate.ts). Session planning (session.ts) decides only what
 * comes next and is not versioned.
 */
export const RULES_VERSION = 1

/** Learner-chosen exclusion of a word (wordKey target), until restored. */
export type SkipEvent = { at: string; kind: 'skip'; word: string; pinyin: string }
/** Undoes the skips of the word it names: those the recording device had seen. */
export type RestoreEvent = { at: string; kind: 'restore'; word: string; pinyin: string; skips: string[] }

export interface Recorded {
  id: string
  device: string
  sequence: number
  after?: string[]
  localDate?: string
  rulesVersion?: number
}

export type ProgressEvent = (LearnerEvent | SkipEvent | RestoreEvent) & Recorded
export type LearningEvent = LearnerEvent & Recorded
/** An event before it is recorded (each variant without its time and record fields). */
export type UnrecordedEvent = UnstampedEvent | Omit<SkipEvent, 'at'> | Omit<RestoreEvent, 'at'>

/** Event IDs and device IDs: UUIDs, "v1-" + 32 hex digits, or other short tokens without spaces. */
const ID = /^[A-Za-z0-9-]{1,64}$/
const LOCAL_DATE = /^\d{4}-\d{2}-\d{2}$/

const isId = (value: unknown): value is string => typeof value === 'string' && ID.test(value)

/** An event's `after` and its ID in; true if it names one or more other events, each once. */
const isAfter = (value: unknown, id: string) =>
  Array.isArray(value) && value.length > 0 && value.every(isId) && new Set(value).size === value.length && !value.includes(id)

/** A string in; true if it is a real calendar date written as 2027-03-01. */
export function isLocalDate(value: unknown): value is string {
  if (typeof value !== 'string' || !LOCAL_DATE.test(value)) return false
  const time = Date.parse(`${value}T00:00:00Z`)
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value
}

/** An event in; true for the kinds replayed into learner state (not skips and restores). */
export const isLearning = (event: ProgressEvent): event is LearningEvent =>
  event.kind === 'lesson' || event.kind === 'introduction' || event.kind === 'vocab' || event.kind === 'review'

/** Anything in; true if it is a time exactly as the app writes it, in UTC: "2027-03-01T10:00:00.000Z". Without a zone, it would be a different moment on each device. */
function isUtcTime(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const time = Date.parse(value)
  return !Number.isNaN(time) && new Date(time).toISOString() === value
}

/** Anything in; raises an Error if it is an event recorded under rules this version does not have. */
export function requireKnownRules(value: unknown): void {
  const rules = (value as { rulesVersion?: unknown } | null | undefined)?.rulesVersion
  if (typeof rules === 'number' && Number.isSafeInteger(rules) && rules > RULES_VERSION) {
    throw new Error(`This progress was recorded by a newer version of HUIYI (rules ${rules}). Update the app to continue.`)
  }
}

/**
 * Parsed JSON in; the recorded events out. Raises an Error if any was
 * recorded by a newer version (checked first: its kinds and fields may be
 * unknown here without being damaged) or if anything is malformed.
 */
export function parseEvents(value: unknown): ProgressEvent[] {
  if (Array.isArray(value)) {
    value.forEach(requireKnownRules)
    if (value.every(isProgressEvent)) return value
  }
  throw new Error('The progress is not in the expected format.')
}

/** Anything in; true if it is a recorded event that replay can use, from this or an earlier version. */
export function isProgressEvent(value: unknown): value is ProgressEvent {
  if (typeof value !== 'object' || value === null) return false
  const event = value as Record<string, unknown>
  if (!isId(event.id) || !isId(event.device)) return false
  if (!Number.isSafeInteger(event.sequence) || (event.sequence as number) < 1) return false
  if (event.after !== undefined && !isAfter(event.after, event.id)) return false
  if (event.localDate !== undefined && !isLocalDate(event.localDate)) return false
  if (event.rulesVersion !== undefined && (!Number.isSafeInteger(event.rulesVersion) || (event.rulesVersion as number) < 1 || (event.rulesVersion as number) > RULES_VERSION)) return false
  if (!isUtcTime(event.at)) return false
  if (event.kind === 'introduction') return isWord(event.word) && isWordPinyin(event.pinyin) && isReadings(event.readings) && event.readings.length > 0
  if (event.kind === 'skip' || event.kind === 'restore') {
    if (!isWord(event.word) || !isWordPinyin(event.pinyin)) return false
    return event.kind === 'skip' || (Array.isArray(event.skips) && event.skips.length > 0 && event.skips.every(isId))
  }
  return isEvent(value)
}

/** A new ID. A page not served over HTTPS has no randomUUID. */
const randomId = (): string => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')

/** An event with its ID and time, before the store gives it a device and a number (eventStore.ts). */
export type StampedEvent = UnrecordedEvent & { id: string; at: string; localDate: string; rulesVersion: number }

/**
 * Events as the app creates them and the time in; the events as they
 * happened: an ID each, the time, its local date and the rules version. `at`
 * is the device's clock as it is, even if earlier than events it already
 * holds: order comes from the sequence (history.ts). `newId` is for tests.
 */
export function stampEvents(events: readonly UnrecordedEvent[], now: number, newId: () => string = randomId): StampedEvent[] {
  const at = new Date(now).toISOString()
  const localDate = localDay(now)
  return events.map((event) => ({ id: newId(), at, localDate, rulesVersion: RULES_VERSION, ...event }))
}

/**
 * Stamped events, the recording device and its last sequence number in; the
 * events as recorded, numbered in order. `after` names what came before the
 * first of them, where the sequence cannot.
 */
export function numberEvents(events: readonly StampedEvent[], device: string, lastSequence: number, after?: readonly string[]): ProgressEvent[] {
  return events.map(
    (event, index) => ({ ...event, device, sequence: lastSequence + index + 1, ...(after && index === 0 ? { after: [...after] } : {}) }) as ProgressEvent,
  )
}

const UNSAVED = 'unsaved-'
/** An event in; whether it was downloaded before it was saved (unsavedEvents). */
export const isUnsaved = (event: ProgressEvent): boolean => event.device === UNSAVED + event.id && event.sequence === 1

/**
 * Answers not saved yet and the IDs of what came before them in; the answers
 * as events for a download. Each counts as a device of its own: the browser
 * has not numbered them, and may still save some of them itself.
 */
export function unsavedEvents(events: readonly StampedEvent[], after: readonly string[]): ProgressEvent[] {
  return events.map((event, index) => {
    const before = index > 0 ? [events[index - 1].id] : after
    return { ...event, device: `${UNSAVED}${event.id}`, sequence: 1, ...(before.length > 0 ? { after: [...before] } : {}) } as ProgressEvent
  })
}

/** stampEvents and numberEvents in one step. */
export const recordEvents = (
  events: readonly UnrecordedEvent[],
  device: string,
  lastSequence: number,
  now: number,
  newId?: () => string,
  after?: readonly string[],
): ProgressEvent[] => numberEvents(stampEvents(events, now, newId), device, lastSequence, after)

/** Any JSON value in; its JSON with object keys sorted, so equal content gives equal text. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record)
      .sort()
      .filter((key) => record[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(',')}}`
  }
  return JSON.stringify(value)
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * A v1 log (the array saved before this format) in; its identity, from its
 * first event, or null if empty. Used as the device of its events, and kept
 * beside a migrated history (eventStore.ts, Copied), so a download of the
 * same log is recognized as the same history.
 */
export async function legacyLine(log: readonly LearnerEvent[]): Promise<string | null> {
  return log.length === 0 ? null : `v1-${(await sha256(canonicalJson(log[0]))).slice(0, 32)}`
}

/**
 * A v1 log in; its events as recorded events, in the same order. Each ID
 * comes from the event's content and the ID before it, so migrating the same
 * log twice, or importing a download of it taken earlier, gives the same IDs
 * (v1 logs only grow at the end), and repeated events with identical content
 * stay separate events. Two copies of a log that diverged share IDs up to
 * that point and none after it. They also share a device and sequence
 * numbers, so each event names the one before it in `after`. Nothing else is
 * added: no local date (replay infers it as before, learner.ts eventDay) and
 * no rules version (absent means 1), so a log migrated twice is identical,
 * byte for byte.
 */
export async function legacyEvents(log: readonly LearnerEvent[]): Promise<ProgressEvent[]> {
  const line = await legacyLine(log)
  if (line === null) return []
  const events: ProgressEvent[] = []
  let previous = line
  for (const [index, event] of log.entries()) {
    const id = `v1-${(await sha256(`${previous}|${canonicalJson(event)}`)).slice(0, 32)}`
    events.push({ id, device: line, sequence: index + 1, ...(index > 0 ? { after: [previous] } : {}), ...event })
    previous = id
  }
  return events
}
