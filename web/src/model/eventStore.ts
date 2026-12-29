// Progress in the browser's database (IndexedDB): one learner history as
// recorded events (events.ts).
//
// Two tables: `events`, one record per event, and `about`, a single record
// about the history. Every change is one transaction: all of it is stored or
// none, and it is reported as saved only once the browser has completed it.
//
//   - An answer has its ID before it is first saved (stampEvents), so saving
//     it again after a save that seemed to fail stores it once. Stored twice,
//     不是 read right would come back in 16 days instead of 7.
//   - Its number is given inside the transaction, so two tabs saving at once
//     never use one twice.
//   - A save names the history it was made for. After a reset that history is
//     gone, and a late save from another tab is refused.
//
// Damaged data is reported, never repaired: readRaw returns it as it is, for
// a download. Only startOver and adopt, which the learner must confirm,
// remove it.

import { canonicalJson, isUnsaved, numberEvents, parseEvents, requireKnownRules, type ProgressEvent, type StampedEvent } from './events.ts'
import { hasReportNews, localReportAuthor, mergeReports, readReports, readStoredReports, reportCount, reportRevision, reviseReports, type PendingReports, type ReportHistory, type ReportSection } from './familiarity.ts'
import { headsOf } from './history.ts'

const DATABASE = 'huiyi'
const VERSION = 1 // of the database's tables; events carry their own rulesVersion
const TABLES = ['events', 'about']

/** What the database knows about the history it holds. */
export interface About {
  reports?: ReportSection
  previewKey?: string // follows a repeated migration, changes on every import and reset
  generation: string // identifies this history; a reset starts a new one
  device: string // the device ID of events saved here
  lastSequence: number // the number of this device's last event
  replaced: string[] // generations that were reset here, oldest first
  was: string[] // earlier generations that now mean this history: its own before it was copied again, or those of a copy the learner did not choose (moveProgress.ts)
  merged: string[] // generations and v1 log identities of imported histories that are now part of this one
  next: string[] // the IDs the next event saved here must name in `after`: what its number cannot show came before
  copied: Copied | null // the v1 log copied here, if any (moveProgress.ts); kept after a reset
}

/** Which v1 log was copied, how far and when: its identity (events.ts, legacyLine), the ID of its last event and the device's clock. */
export interface Copied {
  line: string
  last: string
  at: number
}

export interface Saved {
  about: About
  events: ProgressEvent[] // by device, then number
}

/**
 * Why the store refused:
 *   reload     a newer version of the app took over the database
 *   closed     the browser closed the database, as when site data is cleared
 *   newer      the saved progress is from a newer version of the app
 *   damaged    the saved progress cannot be read
 *   replaced   the history was reset since the caller read it
 *   conflict   an event with this ID is stored with different content, or
 *              the contents changed since the caller read them (replaceAll)
 *   invalid    an event to save is malformed
 *   failed     the browser could not do it (storage full or blocked); trying again may work
 *   slow       the browser did not answer in time (withTimeLimit)
 * Nothing was changed, except that a slow request may still be carried out
 * later. Saving the same events again is safe: they keep their IDs.
 */
export type StoreProblem = 'reload' | 'closed' | 'newer' | 'damaged' | 'replaced' | 'conflict' | 'invalid' | 'failed' | 'slow'

export class StoreError extends Error {
  readonly reason: StoreProblem
  constructor(reason: StoreProblem, message: string) {
    super(message)
    this.reason = reason
  }
}

/** Anything thrown in; it as a StoreError. */
const asStoreError = (error: unknown): StoreError =>
  error instanceof StoreError ? error : new StoreError('failed', `The browser could not do it (${error instanceof Error || error instanceof DOMException ? `${error.name}: ${error.message}` : 'unknown error'}).`)

/** A database request in; its result, once there. */
function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

/**
 * The database, a mode and the work to do in one transaction in; the work's
 * result, once the transaction has completed. If the work throws or the
 * transaction fails, nothing is stored. The work may wait only for requests
 * of its own transaction: the browser ends a transaction left idle.
 */
function inTransaction<T>(database: IDBDatabase, mode: IDBTransactionMode, work: (transaction: IDBTransaction) => Promise<T>, timeout?: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(TABLES, mode, { durability: 'strict' }) // complete means on disk
    let value: T
    let problem: unknown
    // A timed-out decision must not commit later. Once commit has started,
    // abort throws and only the actual completion event can tell us the outcome.
    const timer = timeout === undefined ? undefined : setTimeout(() => {
      try {
        transaction.abort()
        problem = new StoreError('slow', 'The browser did not answer in time.')
      } catch {
        // Already committing or finished.
      }
    }, timeout)
    transaction.oncomplete = () => {
      clearTimeout(timer)
      resolve(value)
    }
    transaction.onabort = () => {
      clearTimeout(timer)
      reject(problem instanceof StoreError ? problem : (transaction.error ?? problem))
    }
    work(transaction).then(
      (done) => void (value = done),
      (error) => {
        if (problem) return // already aborted by the deadline
        problem = error
        try {
          transaction.abort() // then onabort rejects
        } catch {
          reject(error) // it had already ended
        }
      },
    )
  })
}

/** A new, empty history. */
export const newHistory = (replaced: string[], known: Partial<Pick<About, 'copied' | 'was' | 'merged' | 'next' | 'previewKey'>> = {}): About => ({ generation: crypto.randomUUID(), device: crypto.randomUUID(), lastSequence: 0, replaced, was: [], merged: [], next: [], copied: null, ...known })

/** The `about` table's contents in; the record about the history. Raises an Error unless there is exactly one, and it is whole. */
function readAbout(records: unknown[]): About {
  const about = records[0] as Partial<About> | undefined
  const whole =
    records.length === 1 && typeof about?.generation === 'string' && typeof about.device === 'string' && (about.previewKey === undefined || typeof about.previewKey === 'string') &&
    Number.isSafeInteger(about.lastSequence) && about.lastSequence! >= 0 && Array.isArray(about.replaced) && Array.isArray(about.was) &&
    Array.isArray(about.merged) && Array.isArray(about.next) &&
    (about.copied === null || (typeof about.copied?.line === 'string' && typeof about.copied.last === 'string' && typeof about.copied.at === 'number'))
  if (!whole) throw new StoreError('damaged', 'The record about the saved progress is missing or damaged.')
  return about as About
}

/** What is known of a history in; every generation to refuse once it is deleted, the copied v1 log's identity included. */
const retiredWith = (about: About): string[] => [...new Set([...about.replaced, ...namesOf(about)])]

/** What is known of a history in; every name an export of it can carry: its generations, those imported into it and the copied v1 log's identity. */
export const namesOf = (about: About): string[] => [...new Set([about.generation, ...about.was, ...about.merged, ...(about.copied && !about.replaced.includes(about.copied.line) ? [about.copied.line] : [])])]

/** The `about` table's contents, damaged or not, in; the generations it names: deleted ones, with the copied v1 log's identity, and those of the history itself. */
function generationsIn(records: unknown[]): { replaced: string[]; own: string[]; line: string[] } {
  const found = records.map((record) => (record ?? {}) as Partial<About>)
  const texts = (values: unknown[]) => values.flatMap((value) => (Array.isArray(value) ? value : [value])).filter((value): value is string => typeof value === 'string')
  return { replaced: texts(found.map((about) => about.replaced)), own: texts(found.flatMap((about) => [about.was, about.merged, about.generation])), line: texts(found.map((about) => about.copied?.line)) }
}

/** Everything stored, unchecked: the two tables. */
export interface Raw {
  about: unknown[]
  events: unknown[]
}

/** Everything stored in; the history. Raises a StoreError if it is damaged or from a newer version. */
export function readSaved({ about: records, events: stored }: Raw): Saved {
  const events = checked(stored) // first: a newer version's progress must say so, even if the record about it is unreadable here
  const about = readAbout(records)
  const last = events.reduce((highest, event) => (event.device === about.device ? Math.max(highest, event.sequence) : highest), 0)
  if (last !== about.lastSequence) throw new StoreError('damaged', `The saved progress ends at answer ${last}, but its record says ${about.lastSequence}.`)
  return { about, events: [...events].sort((a, b) => (a.device < b.device ? -1 : a.device > b.device ? 1 : a.sequence - b.sequence)) }
}

const ABOUT_KEY = 'history'
const rawIn = async (transaction: IDBTransaction): Promise<Raw> => {
  const [about, events] = await Promise.all([result(transaction.objectStore('about').getAll()), result(transaction.objectStore('events').getAll())])
  return { about, events }
}
const aboutIn = async (transaction: IDBTransaction) => readAbout(await result(transaction.objectStore('about').getAll()))

/** An event, stored or not, in; what the learner did and when, without what the store added: equal text means the same answer. */
export function contentOf(event: StampedEvent | ProgressEvent): string {
  const { device: _device, sequence: _sequence, after: _after, ...content } = event as ProgressEvent
  return canonicalJson(content)
}

/** The events here and others in; the others to add: those not here, or here only as downloaded before they were saved. Raises a StoreError if one ID has two contents. */
export function notIn(here: readonly ProgressEvent[], others: readonly ProgressEvent[]): ProgressEvent[] {
  const known = new Map(here.map((event) => [event.id, event]))
  return others.filter((event) => {
    const same = known.get(event.id)
    if (!same) return true
    const provisional = isUnsaved(same) || isUnsaved(event)
    if (provisional ? contentOf(same) !== contentOf(event) : canonicalJson(same) !== canonicalJson(event)) throw new StoreError('conflict', `Two different answers have the ID ${event.id}.`)
    return isUnsaved(same) && !isUnsaved(event)
  })
}

/** What is stored, a checked file's events, the names of its history and what to do with them in; what is known of the history afterwards, and the events to store (importEvents). */
export function afterImport({ about, events: here }: Saved, events: readonly ProgressEvent[], names: readonly string[], how: 'combine' | 'replace'): { about: About; added: readonly ProgressEvent[] } {
  const isNamed = (each: string) => names.includes(each)
  if (how === 'replace') {
    const retired = retiredWith(about)
    const known = { copied: about.copied, was: retired.filter(isNamed), merged: names.filter((each) => !retired.includes(each)), next: headsOf(events) }
    return { about: newHistory(retired.filter((each) => !isNamed(each)), known), added: events }
  }
  const added = notIn(here, events)
  const replaced = new Set(added.map((event) => event.id))
  const next = {
    ...about,
    previewKey: crypto.randomUUID(),
    replaced: about.replaced.filter((each) => !isNamed(each)),
    merged: [...new Set([...about.merged, ...names])].filter((each) => each !== about.generation && !about.was.includes(each)),
    next: headsOf([...here.filter((event) => !replaced.has(event.id)), ...added]),
  }
  // The file knows answers of this device that are gone from here: number new ones as another device, or two answers could share a number.
  const isGone = added.some((event) => event.device === about.device)
  return { about: isGone ? { ...next, device: crypto.randomUUID(), lastSequence: 0 } : next, added }
}

/** Events to store in; raises a StoreError if any is malformed. */
function requireValid(events: readonly unknown[]): void {
  try {
    parseEvents(events)
  } catch (error) {
    throw new StoreError('invalid', (error as Error).message)
  }
}

/** The database's version (the current one if absent) in; the request to open it. Raises a StoreError if the browser refuses outright, as when storage is blocked. */
function requestDatabase(version?: number): IDBOpenDBRequest {
  try {
    return indexedDB.open(DATABASE, version)
  } catch (error) {
    throw asStoreError(error)
  }
}

export interface EventStore {
  /** The whole history. Raises an Error if it is damaged or from a newer version. */
  load(): Promise<Saved>
  /** Everything stored, unchecked. */
  raw(): Promise<Raw>
  /**
   * Stamped events and the generation they were recorded for in; the same
   * events as stored, numbered, once they are safely stored. Events already
   * stored are not stored again.
   */
  save(events: readonly StampedEvent[], generation: string, timeout?: number): Promise<ProgressEvent[]>
  /** The generation to clear in; what is known of the new, empty history that replaced it. */
  reset(generation: string, timeout?: number, known?: Saved): Promise<About>
  /** Save a generation-scoped report batch. Retrying exact IDs is harmless. */
  saveReports(batch: PendingReports, timeout?: number): Promise<ReportSection | undefined>
  /**
   * Everything stored, as the caller read it, a v1 log's converted events and
   * identity (none for an empty history), and whether they continue the same
   * history in; what is known of the history that is now in place of what was
   * stored. It has a new generation, so a tab that still knows the old one
   * can no longer save; if it continues, `was` remembers the old one. Refused if anything was
   * stored or removed since the caller read it: the caller decides from what
   * it read whether that may go.
   */
  replaceAll(known: Saved, events: readonly ProgressEvent[], line: string | null, continues: boolean): Promise<About>
  /**
   * Everything stored, as the caller read it, a checked file's events and
   * the names of its history (transfer.ts), and what to do with them in;
   * nothing, once done in one step. `combine` adds the events that are not
   * here yet; `replace` puts the file's history in place of this one, which
   * then counts as deleted. Refused as replaceAll is.
   */
  importEvents(known: Saved, events: readonly ProgressEvent[], names: readonly string[], how: 'combine' | 'replace', timeout?: number, reports?: ReportHistory): Promise<void>
  /** Everything stored, as the caller read it, in; the copied log's date set to now. Refused as replaceAll is. */
  renewCopy(known: Saved): Promise<void>
  /**
   * Deletes everything, damaged or not, and starts an empty history. The
   * learner must have confirmed it. `retired` names generations to remember
   * as replaced, besides those that can still be read here, and `copied` a
   * v1 log deleted with them.
   */
  startOver(retired: readonly string[], copied: Copied | null, timeout?: number, recovery?: true | string): Promise<About>
  /**
   * Puts a v1 log the learner chose (moveProgress.ts, chooseCopy) in place of
   * everything stored, damaged or not: its converted events and identity in,
   * and the generation its marker names, if it has one, which then means this
   * copy. Refused if the contents are no longer `seen` (JSON of `raw`), what
   * the learner was shown.
   */
  adopt(seen: string, events: readonly ProgressEvent[], line: string, marker: string | null): Promise<About>
  close(): void
}

/**
 * Opens the store, creating an empty history the first time. When a newer
 * version of the app needs to upgrade the database, this tab closes its
 * connection, so as not to block it, and `onReloadNeeded` is called: from
 * then on every call is refused until the page is reloaded.
 */
export async function openStore(onReloadNeeded: () => void): Promise<EventStore> {
  let open = true
  let closed: StoreError | null = null // why the connection is gone
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = requestDatabase(VERSION)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('events', { keyPath: 'id' })
      request.result.createObjectStore('about').put(newHistory([]), ABOUT_KEY)
    }
    request.onsuccess = () => {
      const stop = (reason: StoreError) => {
        if (!open) return
        open = false
        closed = reason
        request.result.close() // a save already under way still completes
        onReloadNeeded()
      }
      request.result.onversionchange = () => stop(new StoreError('reload', 'HUIYI was updated in another tab. Reload this page to continue.'))
      request.result.onclose = () => stop(new StoreError('closed', 'The browser closed the saved progress, for example because site data was cleared. Reload this page to continue.'))
      resolve(request.result)
    }
    request.onerror = () =>
      reject(request.error?.name === 'VersionError' ? new StoreError('newer', 'The saved progress is from a newer version of HUIYI. Reload to update.') : asStoreError(request.error))
  })

  async function run<T>(mode: IDBTransactionMode, work: (transaction: IDBTransaction) => Promise<T>, timeout?: number): Promise<T> {
    if (!open) throw closed ?? new StoreError('closed', 'The saved progress was closed. Reload this page to continue.')
    try {
      return await inTransaction(database, mode, work, timeout)
    } catch (error) {
      throw asStoreError(error)
    }
  }

  /** A transaction and the generation the caller knows in; what is known of the history, if it is still that one. */
  async function current(transaction: IDBTransaction, generation: string): Promise<About> {
    const about = await aboutIn(transaction)
    if (about.generation !== generation) throw new StoreError('replaced', 'Progress was reset in another tab.')
    return about
  }

  /** A transaction and what the caller read in; what is known of the history, if nothing was stored or removed since. */
  async function unchanged(transaction: IDBTransaction, known: Saved): Promise<About> {
    const about = await aboutIn(transaction)
    const ids = await result(transaction.objectStore('events').getAllKeys())
    const expected = new Set<IDBValidKey>(known.events.map((event) => event.id))
    const same = about.generation === known.about.generation && about.lastSequence === known.about.lastSequence &&
      reportRevision(about.reports) === reportRevision(known.about.reports) && ids.length === expected.size && ids.every((id) => expected.has(id))
    if (!same) throw new StoreError('conflict', 'The saved progress changed in another tab.')
    return about
  }

  return {
    load: async () => readSaved(await run('readonly', rawIn)),
    raw: () => run('readonly', rawIn),

    async save(added, generation, timeout) {
      const events = [...added] // the caller may change its array while this waits
      return run('readwrite', async (transaction) => {
        const about = await current(transaction, generation)
        const table = transaction.objectStore('events')
        const saved: ProgressEvent[] = []
        let last = about.lastSequence
        for (const event of events) {
          if (typeof event?.id !== 'string') throw new StoreError('invalid', 'An answer to save has no ID.')
          const known = (await result(table.get(event.id))) as ProgressEvent | undefined
          if (known) {
            if (contentOf(known) !== contentOf(event)) throw new StoreError('conflict', `A different answer is already saved with the ID ${event.id}.`)
            saved.push(known)
            continue
          }
          const [numbered] = numberEvents([event], about.device, last, last === about.lastSequence && about.next.length > 0 ? about.next : undefined)
          requireValid([numbered])
          await result(table.add(numbered))
          saved.push(numbered)
          last++
        }
        if (last > about.lastSequence) await result(transaction.objectStore('about').put({ ...about, lastSequence: last, next: [] }, ABOUT_KEY))
        return saved
      }, timeout)
    },

    saveReports(batch, timeout) {
      const { generation, revision, history, author } = structuredClone(batch)
      return run('readwrite', async (transaction) => {
        const about = await current(transaction, generation)
        const existing = readStoredReports(about.reports)
        const incoming = readReports(history)
        if (!hasReportNews(existing, incoming)) return about.reports
        if (reportRevision(about.reports) !== revision) throw new StoreError('conflict', 'Spoken reports changed in another tab.')
        const reports = { ...reviseReports(mergeReports(existing, incoming))!, author: localReportAuthor(about.reports?.author, about.device, author) }
        await result(transaction.objectStore('about').put({ ...about, reports }, ABOUT_KEY))
        return reports
      }, timeout)
    },

    reset: (generation, timeout, known) =>
      run('readwrite', async (transaction) => {
        const about = await current(transaction, generation)
        if (known && reportRevision(about.reports) !== reportRevision(known.about.reports)) throw new StoreError('conflict', 'Spoken reports changed in another tab.')
        const fresh = newHistory(retiredWith(about), { copied: about.copied })
        await result(transaction.objectStore('events').clear())
        await result(transaction.objectStore('about').put(fresh, ABOUT_KEY))
        return fresh
      }, timeout),

    replaceAll: (known, events, line, continues) =>
      run('readwrite', async (transaction) => {
        const about = await unchanged(transaction, known)
        const table = transaction.objectStore('events')
        requireValid(events)
        if (!continues && reportCount(readStoredReports(about.reports))) throw new StoreError('conflict', 'The saved spoken reports must be recovered first.')
        const last = events.at(-1)
        const fresh = newHistory(about.replaced, {
          copied: line && last ? { line, last: last.id, at: Date.now() } : null,
          next: last ? [last.id] : [],
          // Recopying the same v1 log changes the writer generation only.
          ...(continues ? {
            was: [...about.was, about.generation],
            merged: about.merged,
            previewKey: about.previewKey ?? about.generation,
          } : {}),
        })
        if (continues && about.reports !== undefined) fresh.reports = about.reports
        await result(table.clear())
        await Promise.all(events.map((event) => result(table.add(event))))
        await result(transaction.objectStore('about').put(fresh, ABOUT_KEY))
        return fresh
      }),

    importEvents: (known, events, names, how, timeout, reports) =>
      run('readwrite', async (transaction) => {
        const about = await unchanged(transaction, known)
        requireValid(events)
        const next = afterImport({ about, events: known.events }, events, names, how)
        const existing = readStoredReports(about.reports)
        if (how === 'replace') {
          const imported = reviseReports(mergeReports(undefined, reports))
          if (imported) next.about.reports = imported
        } else if (hasReportNews(existing, reports)) {
          next.about.reports = { ...reviseReports(mergeReports(existing, reports))!, author: localReportAuthor(about.reports?.author, about.device) }
        }
        const table = transaction.objectStore('events')
        if (how === 'replace') await result(table.clear())
        await Promise.all(next.added.map((event) => result(table.put(event))))
        await result(transaction.objectStore('about').put(next.about, ABOUT_KEY))
      }, timeout),

    renewCopy: (known) =>
      run('readwrite', async (transaction) => {
        const about = await unchanged(transaction, known)
        if (about.copied) await result(transaction.objectStore('about').put({ ...about, copied: { ...about.copied, at: Date.now() } }, ABOUT_KEY))
      }),

    startOver: (retired, copied, timeout, recovery) =>
      run('readwrite', async (transaction) => {
        const table = transaction.objectStore('about')
        const snapshot = typeof recovery === 'string' ? await rawIn(transaction) : undefined
        if (snapshot && JSON.stringify(snapshot) !== recovery) throw new StoreError('conflict', 'The saved progress changed in another tab.')
        const records = snapshot?.about ?? await result(table.getAll())
        if (recovery === true && records.some((row) => reportCount(readStoredReports(row?.reports)))) throw new StoreError('conflict', 'The saved spoken reports must be recovered first.')
        const { replaced: earlier, own, line } = generationsIn(records)
        const replaced = [...new Set([...earlier, ...own, ...line, ...retired])]
        const fresh = newHistory(replaced, { copied })
        await result(transaction.objectStore('events').clear())
        await result(table.clear())
        await result(table.put(fresh, ABOUT_KEY))
        return fresh
      }, timeout),

    adopt: (seen, events, line, marker) =>
      run('readwrite', async (transaction) => {
        const raw = await rawIn(transaction)
        if (JSON.stringify(raw) !== seen) throw new StoreError('conflict', 'The saved progress changed in another tab.')
        requireValid(events)
        const { replaced, own } = generationsIn(raw.about)
        const copied = { line, last: events.at(-1)!.id, at: Date.now() }
        // Chosen, so no longer deleted, even if a reset had deleted it before.
        const fresh = newHistory(replaced.filter((each) => each !== line && each !== marker), { copied, was: [...new Set([...own, ...(marker ? [marker] : [])])], next: [copied.last] })
        const [table, about] = [transaction.objectStore('events'), transaction.objectStore('about')]
        await Promise.all([result(table.clear()), result(about.clear())])
        await Promise.all(events.map((event) => result(table.add(event))))
        await result(about.put(fresh, ABOUT_KEY))
        return fresh
      }),

    close() {
      open = false
      database.close()
    },
  }
}

export const TIME_LIMIT_MS = 10_000

/** A request in; its result, or a StoreError if it takes longer than the limit. What comes too late is given to `late`. */
function inTime<T>(request: Promise<T>, ms: number, late: (value: T) => void = () => {}): Promise<T> {
  return new Promise((resolve, reject) => {
    let over = false
    const timer = setTimeout(() => {
      over = true
      reject(new StoreError('slow', 'The browser did not answer in time.'))
    }, ms)
    request.then(
      (value) => (clearTimeout(timer), over ? late(value) : resolve(value)),
      (error) => (clearTimeout(timer), reject(error)),
    )
  })
}

/**
 * Bound waits for reads and retryable operations. For learner decisions the
 * transaction itself handles the deadline, including a commit already in flight.
 */
export const withTimeLimit = (open: () => Promise<EventStore>, ms = TIME_LIMIT_MS) => async (): Promise<EventStore> => {
  const store = await inTime(open(), ms, (late) => late.close())
  return {
    load: () => inTime(store.load(), ms),
    raw: () => inTime(store.raw(), ms),
    // Background answers can be retried by ID. Decisions require a definite outcome.
    save: (events, generation) => events.some(event => event.kind === 'skip' || event.kind === 'restore')
      ? store.save(events, generation, ms)
      : inTime(store.save(events, generation), ms),
    saveReports: (batch) => store.saveReports(batch, ms),
    reset: (generation, _timeout, known) => store.reset(generation, ms, known),
    replaceAll: (...given) => inTime(store.replaceAll(...given), ms),
    importEvents: (known, events, names, how, _timeout, reports) => store.importEvents(known, events, names, how, ms, reports),
    renewCopy: (...given) => inTime(store.renewCopy(...given), ms),
    startOver: (retired, copied, _timeout, recovery) => store.startOver(retired, copied, ms, recovery),
    adopt: (...given) => inTime(store.adopt(...given), ms),
    close: () => store.close(),
  }
}

/** Stored records in; the events. Raises a StoreError saying whether they are from a newer version or damaged. */
function checked(records: unknown[]): ProgressEvent[] {
  try {
    records.forEach(requireKnownRules)
  } catch (error) {
    throw new StoreError('newer', (error as Error).message)
  }
  try {
    return parseEvents(records)
  } catch (error) {
    throw new StoreError('damaged', (error as Error).message)
  }
}

/**
 * Everything in the database by table, unchecked, whatever version of the app
 * wrote it: for a download when the progress cannot be loaded. Null if there
 * is no database.
 */
export async function readRaw(): Promise<Record<string, unknown[]> | null> {
  const database = await new Promise<IDBDatabase | null>((resolve, reject) => {
    const request = requestDatabase() // whatever its version
    let missing = false
    request.onupgradeneeded = () => {
      missing = true
      request.transaction!.abort() // do not create it
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => (missing ? resolve(null) : reject(asStoreError(request.error)))
  })
  if (!database) return null
  try {
    const names = [...database.objectStoreNames]
    const transaction = database.transaction(names)
    const tables = await Promise.all(names.map(async (name) => [name, await result(transaction.objectStore(name).getAll())] as const))
    return Object.fromEntries(tables)
  } catch (error) {
    throw asStoreError(error)
  } finally {
    database.close()
  }
}
