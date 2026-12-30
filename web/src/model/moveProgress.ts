// Moving a learner's progress from the v1 log (storage.ts) to the browser's
// database (eventStore.ts), and back.
//
// The v1 entry in local storage says which copy is real. While it holds the
// log, the log is. Once it holds a marker, the database is:
//
//   {"moved":"<generation>","log":[...the original log...]}
//
// Older versions of the app cannot read the marker as a log, so they stop
// instead of saving beside the new copy. The original stays inside it, out of
// reach of damage to the database.
//
// The browser writes local storage to disk some time after it says it is saved,
// but the database at once. After a crash, the v1 entry can be back at an
// earlier state. So the database never gives up an answer that only just
// reached the v1 log: after moving back, it keeps a copy for a day.
//
// A move that was cut short is not continued: the log is copied again, in
// place of what the first try left. So that this never loses an answer, a
// copy is replaced or removed only if every answer in it is in the log, or if
// it holds copied answers only and the log was reset since. Where the two
// copies differ in any other way, nothing is changed and `unclear` is
// returned: for the learner to decide.

import { readReports, reportCount } from './familiarity.ts'
import { canonicalJson, legacyEvents, legacyLine, type ProgressEvent } from './events.ts'
import { readSaved, StoreError, type Copied, type EventStore, type Raw, type Saved } from './eventStore.ts'
import { requireComplete } from './history.ts'
import type { LearnerEvent } from './learner.ts'
import { checkMigration, type MigrationReport } from './migrationCheck.ts'
import { parseLog, STORAGE_KEY } from './storage.ts'
import type { AppData } from './types.ts'

const EMPTY = '[]'
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/**
 * Where the learner's progress is after an attempt to move it:
 *   new         in the database: use `store`, and save with `generation`. Not
 *               with one loaded later, which could be of a copy that another
 *               tab has made since by moving back: it must be refused then
 *   old         in the v1 log, untouched and ready for more answers
 *   unclear     both hold progress, and which is right cannot be told: see
 *               compareCopies
 *   unreachable it has been moved, but the database does not answer now:
 *               offer to try again. Never the original in the marker, which
 *               lacks every answer given since
 *   unreadable  the real copy cannot be read; it is left as it is
 * `problem` says why it is not where it should be: null after a success.
 */
export type Moved =
  | { place: 'new'; store: EventStore; generation: string; problem: string | null }
  | { place: 'old'; problem: string | null; report?: MigrationReport }
  | { place: 'unclear' | 'unreachable' | 'unreadable'; problem: string }

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** The v1 entry: nothing, a log, or the marker left by a move. `text` is the log exactly as saved. */
type OldEntry = { kind: 'none' | 'log'; text: string; log: LearnerEvent[] } | { kind: 'marker'; text: string; generation: string }

const markerStart = (generation: string) => `{"moved":${JSON.stringify(generation)},"log":`
/** A generation and the original log's text in; the marker. */
const markerFor = (generation: string, original: string) => `${markerStart(generation)}${original}}`

/** The v1 entry's text in; what it is. Raises an Error if it is damaged. */
function parseEntry(text: string | null): OldEntry {
  if (text === null) return { kind: 'none', text: EMPTY, log: [] }
  const value: unknown = JSON.parse(text)
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { kind: 'log', text, log: parseLog(text) }
  const { moved } = value as { moved?: unknown }
  if (typeof moved !== 'string' || !text.startsWith(markerStart(moved))) throw new Error('The saved progress is not in the expected format.')
  return { kind: 'marker', generation: moved, text: text.slice(markerStart(moved).length, -1) }
}

/** The v1 entry's text in; the original log a marker keeps, exactly as it was saved, for a download; null if it is not a marker. */
export function originalLog(text: string | null): string | null {
  const entry = parseEntry(text)
  return entry.kind === 'marker' ? entry.text : null
}

/** Writes the v1 entry, in one step. Raises an Error, with the entry as it was, if the browser refuses (storage full or blocked). */
function writeEntry(storage: Storage, text: string): void {
  storage.setItem(STORAGE_KEY, text)
  if (storage.getItem(STORAGE_KEY) !== text) throw new Error('The browser did not keep what was saved.')
}

const RECORD_FIELDS = new Set(['id', 'device', 'sequence', 'after', 'localDate', 'rulesVersion'])
/** An event from either copy in; what the v1 log holds of it. */
export const answerIn = (event: LearnerEvent | ProgressEvent) => Object.fromEntries(Object.entries(event).filter(([field]) => !RECORD_FIELDS.has(field))) as unknown as LearnerEvent | ProgressEvent

/**
 * What the database holds in; the same answers as a v1 log, in the order this
 * browser saved them: the copied ones as they were, then those recorded here.
 * From the stored events, not the replayed ones, whose lesson numbers follow
 * the current curriculum. Raises an Error if the v1 log cannot hold them. Two
 * things the v1 log has no place for are lost: IDs, and the learner's date
 * for an answer, which is worked out from its time as for every v1 answer.
 */
export function asLog({ about, events }: Saved): LearnerEvent[] {
  const lines = [about.copied?.line, about.device]
  if (events.some(event => !lines.includes(event.device))) throw new Error('It holds answers from another device, which the old format cannot.')
  if (new Set(events.map((event) => `${event.device} ${event.sequence}`)).size < events.length) throw new Error('It holds two copies of a log that went on separately, which the old format cannot.')
  return [...events]
    .sort((a, b) => lines.indexOf(a.device) - lines.indexOf(b.device) || a.sequence - b.sequence)
    .map((event) => {
      if (event.kind === 'skip' || event.kind === 'restore' || event.kind === 'introduction' || (event.rulesVersion ?? 1) > 1) throw new Error('It holds something the old format cannot, such as a skipped word.')
      return answerIn(event) as LearnerEvent
    })
}

/** What the database holds and a v1 log in; whether the log has every one of those answers, in order: then nothing is lost without the database's copy. */
function isInLog(saved: Saved, log: readonly LearnerEvent[]): boolean {
  let answers: LearnerEvent[]
  try {
    answers = asLog(saved)
  } catch {
    return false
  }
  return answers.length <= log.length && answers.every((answer, index) => canonicalJson(answer) === canonicalJson(log[index]))
}

/** Whether every answer the database holds was copied from a v1 log: none was recorded there. */
function isOnlyCopied({ about, events }: Saved): boolean {
  return about.lastSequence === 0 && about.copied !== null && events.every((event) => event.device === about.copied!.line)
}

type Real = { real: 'old' } | { real: 'new'; original: string }

/**
 * The v1 entry and what the database holds in; which is real. For `new`, also
 * the original log its marker should keep.
 */
async function whichIsReal(old: OldEntry, saved: Saved): Promise<{ real: 'unclear' } | Real> {
  const { about, events } = saved
  if (old.kind === 'marker') {
    if ([about.generation, ...about.was, ...about.merged].includes(old.generation)) return { real: 'new', original: old.text }
    // Reset, but closed before the marker dropped the original.
    if (about.replaced.includes(old.generation)) return { real: 'new', original: EMPTY }
    return { real: 'unclear' } // the database was lost or replaced
  }
  const line = await legacyLine(old.log)
  const isCopied = line !== null && about.copied?.line === line && (await legacyEvents(old.log)).at(-1)!.id === about.copied.last // the same log, no longer and no shorter
  // Deleted by a reset, then back, as after a crash: do not bring it back.
  if (line !== null && about.replaced.includes(line)) return isCopied ? { real: 'new', original: EMPTY } : { real: 'unclear' }
  // An unfinished move, also if the learner went on with the log, or a move back that was not tidied up.
  if (reportCount(readReports(about.reports))) {
    if (old.kind === 'none' || isCopied) return { real: 'new', original: old.text }
    if (isInLog(saved, old.log)) return { real: 'old' } // recopy, preserving the report stream
    return { real: 'unclear' }
  }
  if (isInLog(saved, old.log)) return { real: 'old' }
  // An unfinished move, then a reset in the old version.
  if (old.kind === 'log' && line !== about.copied?.line && isOnlyCopied(saved)) return { real: 'old' }
  // Moved, but the marker is gone: the entry is what was copied, and the database has gone on from there.
  if (isCopied) return { real: 'new', original: old.text }
  // The same log was imported since, and the marker is gone.
  if (line !== null && about.merged.includes(line) && (await legacyEvents(old.log)).every((event) => events.some(({ id }) => id === event.id))) return { real: 'new', original: old.text }
  if (old.kind === 'none' && about.copied === null && events.length > 0) return { real: 'new', original: EMPTY }
  return { real: 'unclear' }
}

const UNCLEAR = 'Progress was found in two places in this browser, and HUIYI cannot tell which is right. Nothing was changed.'

/** What an attempt found: both copies, and which is real. */
interface Found {
  text: string | null // the v1 entry, exactly
  old: OldEntry
  store: EventStore
  saved: Saved
}

/**
 * The storage, how to open the database and what to do with what they hold
 * in; the outcome. The work is done only when it is clear which copy is real;
 * it may ask to look again, if another tab changed something meanwhile.
 */
async function attempt(storage: Storage, open: () => Promise<EventStore>, work: (found: Found, real: Real) => Promise<Moved | 'again'>): Promise<Moved> {
  let store: EventStore | null = null
  const finish = (moved: Moved): Moved => {
    if (moved.place !== 'new') store?.close()
    return moved
  }
  for (let tries = 0; tries < 5; tries++) {
    let old: OldEntry
    let text: string | null
    try {
      text = storage.getItem(STORAGE_KEY)
      old = parseEntry(text)
    } catch (error) {
      return finish({ place: 'unreadable', problem: messageOf(error) })
    }
    const changed = () => storage.getItem(STORAGE_KEY) !== text // by another tab, since it was read
    try {
      store ??= await open()
      const saved = await store.load()
      const real = await whichIsReal(old, saved)
      if (real.real === 'unclear') {
        if (changed()) continue
        return finish({ place: 'unclear', problem: UNCLEAR })
      }
      const moved = await work({ text, old, store, saved }, real)
      if (moved !== 'again') return finish(moved)
    } catch (error) {
      if (changed() || (error instanceof StoreError && error.reason === 'conflict')) continue
      const cannotBeRead = error instanceof StoreError && (error.reason === 'damaged' || error.reason === 'newer')
      if (old.kind === 'marker') return finish({ place: error instanceof StoreError && !cannotBeRead ? 'unreachable' : 'unreadable', problem: messageOf(error) })
      // The database holds something that cannot be read: perhaps newer answers.
      if (cannotBeRead) return finish({ place: 'unclear', problem: `${UNCLEAR} (${error.message})` })
      return finish({ place: 'old', problem: messageOf(error) })
    }
  }
  return finish({ place: 'unclear', problem: 'Progress keeps changing in another tab. Close the other tabs, then reload.' })
}

/**
 * The storage, how to open the database (openStore) and the app's data in;
 * where the progress is now. Moves the v1 log to the database if it has not
 * been moved, or finds that it has. To be run while this tab is the writer
 * (journal.ts, claimWriter), before any answer is taken.
 */
export function move(storage: Storage, open: () => Promise<EventStore>, data: AppData): Promise<Moved> {
  return attempt(storage, open, async ({ text, old, store, saved }, real) => {
    if (old.kind === 'marker' || real.real === 'new') {
      const marker = markerFor(saved.about.generation, real.real === 'new' ? real.original : EMPTY)
      if (storage.getItem(STORAGE_KEY) !== text) return 'again'
      if (text === marker) return { place: 'new', store, generation: saved.about.generation, problem: null }
      try {
        writeEntry(storage, marker)
      } catch (error) {
        // The database is real, with or without its marker. Next time, the same is found and tried again.
        return { place: 'new', store, generation: saved.about.generation, problem: messageOf(error) }
      }
      return { place: 'new', store, generation: saved.about.generation, problem: null }
    }
    const report = await checkMigration(old.log, data)
    if (!report.passed) return { place: 'old', problem: 'The moved progress would not match today’s.', report }
    const events = await legacyEvents(old.log)
    let { generation } = saved.about
    // An empty log needs no copy. A new history here would cut off a tab that has just moved one.
    if (events.length > 0 || saved.events.length > 0 || reportCount(readReports(saved.about.reports))) {
      const line = await legacyLine(old.log)
      if (storage.getItem(STORAGE_KEY) !== text) return 'again'
      generation = (await store.replaceAll(saved, events, line, isInLog(saved, old.log))).generation
      const copy = await store.load()
      if (copy.about.generation !== generation) return 'again'
      const byId = new Map(copy.events.map((event) => [event.id, canonicalJson(event)]))
      if (byId.size !== events.length || !events.every((event) => byId.get(event.id) === canonicalJson(event))) throw new Error('The browser did not keep the moved progress as it was written.')
    }
    // Nothing waits between this check and the write, so no answer can slip in from this tab.
    if (storage.getItem(STORAGE_KEY) !== text) return 'again'
    writeEntry(storage, markerFor(generation, old.text))
    return { place: 'new', store, generation, problem: null }
  })
}

/**
 * The storage and how to open the database in; where the progress is now,
 * without moving it: for a tab that only reads, because another is the writer.
 */
export const look = (storage: Storage, open: () => Promise<EventStore>): Promise<Moved> =>
  attempt(storage, open, async ({ store, saved }, { real }) => (real === 'new' ? { place: 'new', store, generation: saved.about.generation, problem: null } : { place: 'old', problem: null }))

/**
 * The storage and how to open the database in; where the progress is now.
 * Undoes a move: writes every answer back as a v1 log, those given since the
 * move included. The database then holds a copy of that log, as after an
 * unfinished move, until the log has been saved for a day (see the header).
 * If it is closed at any point, the next try finishes. To be run on every
 * start, as `move` is: while this tab is the writer, before any answer.
 */
export function moveBack(storage: Storage, open: () => Promise<EventStore>): Promise<Moved> {
  return attempt(storage, open, async ({ text, old, store, saved }, real) => {
    const { generation } = saved.about
    /** Makes the database a copy of the log. Tabs still using the database are refused from then on; a marker that a crash brings back still fits. */
    const keepCopyOf = async (log: LearnerEvent[], expected: string | null) => {
      const [events, line] = [await legacyEvents(log), await legacyLine(log)]
      if (storage.getItem(STORAGE_KEY) !== expected) throw new StoreError('conflict', 'The progress changed in another tab.')
      await store.replaceAll(saved, events, line, true)
    }
    if (reportCount(readReports(saved.about.reports)))
      return { place: 'new', store, generation, problem: 'The old format cannot hold spoken reports.' }
    if (old.kind !== 'marker' && real.real === 'old') {
      if (saved.events.length === 0) return { place: 'old', problem: null }
      const isReset = !isInLog(saved, old.log)
      if (isReset || (isOnlyCopied(saved) && Date.now() - saved.about.copied!.at > DAY_MS)) {
        if (storage.getItem(STORAGE_KEY) !== text) return 'again'
        await store.replaceAll(saved, [], null, false)
      } else if (!isOnlyCopied(saved)) await keepCopyOf(old.log, text)
      return { place: 'old', problem: null }
    }
    let answers: LearnerEvent[]
    let log: string
    try {
      requireComplete(saved.events)
      answers = asLog(saved)
      log = JSON.stringify(answers)
      parseLog(log)
      if (isOnlyCopied(saved) && Math.abs(Date.now() - saved.about.copied!.at) > HOUR_MS) {
        // The copy must not look a day old when the log is only just written: it could be removed too soon.
        await store.renewCopy(saved)
        return 'again'
      }
      if (storage.getItem(STORAGE_KEY) !== text) return 'again'
      writeEntry(storage, log)
    } catch (error) {
      if (error instanceof StoreError && error.reason === 'conflict') return 'again' // another tab may have finished moving back
      return { place: 'new', store, generation, problem: messageOf(error) }
    }
    try {
      await keepCopyOf(answers, log)
    } catch (error) {
      if (!(error instanceof StoreError && error.reason === 'conflict')) return { place: 'old', problem: messageOf(error) } // the log has every answer; the rest is done next time
      // Another tab changed one of the copies meanwhile. If the database is still the real one, put its marker back.
      const now = await store.load()
      if (storage.getItem(STORAGE_KEY) === log) {
        if (now.about.replaced.includes(generation)) writeEntry(storage, markerFor(now.about.generation, EMPTY))
        else if (now.about.generation === generation && !isInLog(now, answers)) writeEntry(storage, markerFor(generation, real.real === 'new' ? real.original : EMPTY))
      }
      return 'again'
    }
    return { place: 'old', problem: null }
  })
}

/**
 * The storage, the open database and the generation to delete in; nothing, once
 * all progress is deleted, the original kept in the marker included. If it is
 * closed in between, `move` drops the original the next time.
 */
export async function resetMoved(storage: Storage, store: EventStore, generation: string, known?: Saved): Promise<void> {
  const about = await store.reset(generation, undefined, known)
  try {
    writeEntry(storage, markerFor(about.generation, EMPTY))
  } catch {
    // The progress is deleted. Only the original is left, and `move` drops it.
  }
}

/**
 * As resetMoved, when the progress is damaged or it is unclear which copy is
 * right. Deletes both copies: offer downloads of both and ask first. If it is
 * closed in between, or the v1 entry cannot be written, the database is empty
 * and `move` finishes the next time.
 */
export async function startOver(storage: Storage, store: EventStore, recovery?: true | Copies['seen']): Promise<void> {
  const retired: string[] = []
  let copied: Copied | null = null
  try {
    const entry = parseEntry(storage.getItem(STORAGE_KEY))
    if (entry.kind === 'marker') retired.push(entry.generation)
    else if (entry.log.length > 0) {
      copied = { line: (await legacyLine(entry.log))!, last: (await legacyEvents(entry.log)).at(-1)!.id, at: Date.now() }
      retired.push(copied.line)
    }
  } catch {
    // Damaged: there is nothing in it to recognize later.
  }
  if (recovery && recovery !== true && storage.getItem(STORAGE_KEY) !== recovery.entry)
    throw new StoreError('conflict', 'The progress changed in another tab.')
  const about = await store.startOver(retired, copied, undefined, recovery === true ? true : recovery?.database)
  writeEntry(storage, markerFor(about.generation, EMPTY))
}

/** One of two copies, for the learner to choose between. */
export interface Copy {
  answers: number | null // how many; null if it is damaged
  last: { word: string; at: string } | null // the latest answer
  onlyHere: number | null // how many the other copy lacks; null if either is damaged, so it cannot be told
  usable: boolean // it can be read and is not empty
  text: string | null // exactly as stored, for a download; null if there is nothing
}

export interface Copies {
  old: Copy
  new: Copy
  isOriginal: boolean // the old copy is the log kept in the marker: as it was before a move
  suggested: 'old' | 'new' | null // the copy that has every answer of the other
  seen: { entry: string | null; database: string } // both as they were, so that nothing else is deleted
}

export type AnyEvent = LearnerEvent | ProgressEvent

/** Two copies' events in; those of the first that the second lacks. An event recorded twice in one must be there twice in the other. */
export function lacking(events: readonly AnyEvent[], other: readonly AnyEvent[]): AnyEvent[] {
  const key = (event: AnyEvent) => canonicalJson(answerIn(event))
  const count = new Map<string, number>()
  for (const event of other) count.set(key(event), (count.get(key(event)) ?? 0) + 1)
  return events.filter((event) => {
    const left = count.get(key(event)) ?? 0
    count.set(key(event), left - 1)
    return left <= 0
  })
}

/** A copy's events (null if damaged), the other's and its text in; what the learner needs to know of it. */
function describe(events: readonly AnyEvent[] | null, other: readonly AnyEvent[] | null, text: string | null): Copy {
  if (events === null) return { answers: null, last: null, onlyHere: null, usable: false, text }
  // Whether a word was new is saved beside the lesson or answer it was asked with: one answer, two events.
  // A skip counts too: deleting the copy deletes it.
  const answers = (all: readonly AnyEvent[]) => all.filter((event) => event.kind !== 'vocab')
  const last = answers(events).reduce<AnyEvent | null>((latest, event) => (latest === null || Date.parse(event.at) >= Date.parse(latest.at) ? event : latest), null)
  return {
    answers: answers(events).length,
    last: last && { word: last.word, at: last.at },
    onlyHere: other && answers(lacking(events, other)).length,
    usable: events.length > 0,
    text,
  }
}

/** Something to read in; it, or null if it is damaged. An Error with another cause, such as a newer version, is raised. */
function ifWhole<T>(read: () => T): T | null {
  try {
    return read()
  } catch (error) {
    if (error instanceof StoreError && error.reason !== 'damaged') throw error
    return null
  }
}

/**
 * The storage and how to open the database in; both copies, when `move` says
 * it is unclear which is right, or that the real one is unreadable. Changes
 * nothing. Null if it is clear after all, as when another tab settled it: run
 * `move` again. Raises a StoreError if the database does not answer or is
 * from a newer version: then neither copy may be deleted.
 */
export async function compareCopies(storage: Storage, open: () => Promise<EventStore>): Promise<Copies | null> {
  const store = await open()
  let raw: Raw
  let entry: string | null
  try {
    raw = await store.raw()
    entry = storage.getItem(STORAGE_KEY)
  } finally {
    store.close()
  }
  const saved = ifWhole(() => readSaved(raw))
  const old = ifWhole(() => parseEntry(entry))
  if (old && saved && (await whichIsReal(old, saved)).real !== 'unclear') return null
  const log = old && ifWhole(() => parseLog(old.text))
  const database = JSON.stringify(raw)
  const events = saved && saved.events
  const copies = { old: describe(log, events, old === null ? entry : old.kind === 'none' ? null : old.text), new: describe(events, log, database) }
  if (saved && reportCount(readReports(saved.about.reports))) copies.new.usable = true
  const hasAll = (copy: readonly AnyEvent[] | null, other: readonly AnyEvent[] | null) => copy !== null && other !== null && copy.length > 0 && lacking(other, copy).length === 0
  const suggested = hasAll(events, log) ? 'new' : !reportCount(readReports(saved?.about.reports)) && hasAll(log, events) ? 'old' : null
  return { ...copies, isOriginal: old?.kind === 'marker', suggested, seen: { entry, database } }
}

/**
 * The storage, how to open the database, the copies the learner was shown and
 * the one they chose in; nothing, once the other is deleted. Say first how many
 * answers only the other has, and offer its download. Run `move` next: it
 * finds the chosen copy. The choice is one step, so if the tab closes, either
 * it is done or both copies are still there. Raises a StoreError, with nothing
 * deleted, if either copy changed since it was shown (`conflict`: compare them
 * again). To be run while this tab is the writer.
 */
export async function chooseCopy(storage: Storage, open: () => Promise<EventStore>, { seen, ...copies }: Copies, chosen: 'old' | 'new', confirmReportLoss = false): Promise<void> {
  if (!copies[chosen].usable) throw new Error('This copy cannot be used.')
  const requireSame = (same: boolean) => {
    if (!same) throw new StoreError('conflict', 'The progress changed in another tab.')
  }
  const store = await open()
  try {
    if (chosen === 'new') {
      const { about } = readSaved(JSON.parse(seen.database) as Raw)
      requireSame(JSON.stringify(await store.raw()) === seen.database)
      requireSame(storage.getItem(STORAGE_KEY) === seen.entry)
      writeEntry(storage, markerFor(about.generation, EMPTY))
      return
    }
    // The database becomes a copy of the old log, as after an unfinished move; `move` does the rest.
    const old = parseEntry(seen.entry)
    const log = parseLog(old.text)
    const [events, line] = [await legacyEvents(log), await legacyLine(log)]
    requireSame(storage.getItem(STORAGE_KEY) === seen.entry)
    const previous = JSON.parse(seen.database) as Raw
    if (!confirmReportLoss && previous.about.some((row) => row && typeof row === 'object' && 'reports' in row && reportCount(readReports(row.reports))))
      throw new StoreError('conflict', 'The saved spoken reports must be recovered first.')
    await store.adopt(seen.database, events, line!, old.kind === 'marker' ? old.generation : null)
  } finally {
    store.close()
  }
}
