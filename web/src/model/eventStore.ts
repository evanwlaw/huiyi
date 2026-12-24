// Progress in the browser's database (IndexedDB): one learner history as
// recorded events (events.ts). Not yet used by the app, which still saves the
// v1 log (storage.ts); see docs/roadmap.md, Step 3B.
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
// a download. Only startOver, which the learner must confirm, removes it.

import { canonicalJson, numberEvents, parseEvents, requireKnownRules, type ProgressEvent, type StampedEvent } from './events.ts'

const DATABASE = 'huiyi'
const VERSION = 1 // of the database's tables; events carry their own rulesVersion
const TABLES = ['events', 'about']

/** What the database knows about the history it holds. */
export interface About {
  generation: string // identifies this history; a reset starts a new one
  device: string // the device ID of events saved here
  lastSequence: number // the number of this device's last event
  replaced: string[] // generations that were reset here, oldest first
  was: string[] // generations this same history had before it was copied again (moveProgress.ts)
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
 * Whatever the reason, nothing was changed.
 */
export type StoreProblem = 'reload' | 'closed' | 'newer' | 'damaged' | 'replaced' | 'conflict' | 'invalid' | 'failed'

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
function inTransaction<T>(database: IDBDatabase, mode: IDBTransactionMode, work: (transaction: IDBTransaction) => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(TABLES, mode, { durability: 'strict' }) // complete means on disk
    let value: T
    let problem: unknown
    transaction.oncomplete = () => resolve(value)
    transaction.onabort = () => reject(problem instanceof StoreError ? problem : (transaction.error ?? problem))
    work(transaction).then(
      (done) => void (value = done),
      (error) => {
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

const newHistory = (replaced: string[], copied: Copied | null = null, was: string[] = []): About => ({ generation: crypto.randomUUID(), device: crypto.randomUUID(), lastSequence: 0, replaced, was, copied })

/** The `about` table's contents in; the record about the history. Raises an Error unless there is exactly one, and it is whole. */
function readAbout(records: unknown[]): About {
  const about = records[0] as Partial<About> | undefined
  const whole =
    records.length === 1 && typeof about?.generation === 'string' && typeof about.device === 'string' &&
    Number.isSafeInteger(about.lastSequence) && about.lastSequence! >= 0 && Array.isArray(about.replaced) && Array.isArray(about.was) &&
    (about.copied === null || (typeof about.copied?.line === 'string' && typeof about.copied.last === 'string' && typeof about.copied.at === 'number'))
  if (!whole) throw new StoreError('damaged', 'The record about the saved progress is missing or damaged.')
  return about as About
}

/** What is known of a history in; every generation to refuse once it is deleted, the copied v1 log's identity included. */
const retiredWith = (about: About): string[] => [...new Set([...about.replaced, ...about.was, about.generation, ...(about.copied ? [about.copied.line] : [])])]

const ABOUT_KEY = 'history'
const aboutIn = async (transaction: IDBTransaction) => readAbout(await result(transaction.objectStore('about').getAll()))

/** An event, stored or not, in; what the learner did and when, without what the store added: equal text means the same answer. */
function contentOf(event: StampedEvent | ProgressEvent): string {
  const { device: _device, sequence: _sequence, after: _after, ...content } = event as ProgressEvent
  return canonicalJson(content)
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
  /**
   * Stamped events and the generation they were recorded for in; the same
   * events as stored, numbered, once they are safely stored. Events already
   * stored are not stored again.
   */
  save(events: readonly StampedEvent[], generation: string): Promise<ProgressEvent[]>
  /** The generation to clear in; what is known of the new, empty history that replaced it. */
  reset(generation: string): Promise<About>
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
  /** Everything stored, as the caller read it, in; the copied log's date set to now. Refused as replaceAll is. */
  renewCopy(known: Saved): Promise<void>
  /**
   * Deletes everything, damaged or not, and starts an empty history. The
   * learner must have confirmed it. `retired` names generations to remember
   * as replaced, besides those that can still be read here, and `copied` a
   * v1 log deleted with them.
   */
  startOver(retired: readonly string[], copied: Copied | null): Promise<About>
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

  async function run<T>(mode: IDBTransactionMode, work: (transaction: IDBTransaction) => Promise<T>): Promise<T> {
    if (!open) throw closed ?? new StoreError('closed', 'The saved progress was closed. Reload this page to continue.')
    try {
      return await inTransaction(database, mode, work)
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
    const same = about.generation === known.about.generation && about.lastSequence === known.about.lastSequence && ids.length === expected.size && ids.every((id) => expected.has(id))
    if (!same) throw new StoreError('conflict', 'The saved progress changed in another tab.')
    return about
  }

  return {
    async load() {
      const [records, stored] = await run('readonly', (transaction) =>
        Promise.all([result(transaction.objectStore('about').getAll()), result(transaction.objectStore('events').getAll())]),
      )
      const about = readAbout(records)
      const events = checked(stored)
      const last = events.reduce((highest, event) => (event.device === about.device ? Math.max(highest, event.sequence) : highest), 0)
      if (last !== about.lastSequence) throw new StoreError('damaged', `The saved progress ends at answer ${last}, but its record says ${about.lastSequence}.`)
      return { about, events: events.sort((a, b) => (a.device < b.device ? -1 : a.device > b.device ? 1 : a.sequence - b.sequence)) }
    },

    async save(added, generation) {
      const events = [...added] // the caller may change its array while this waits
      return run('readwrite', async (transaction) => {
        const about = await current(transaction, generation)
        const table = transaction.objectStore('events')
        const saved: ProgressEvent[] = []
        let last = about.lastSequence
        // The first answer after a copied v1 log names the log's last one: the numbering cannot show that it came later.
        const after = about.copied && !about.replaced.includes(about.copied.line) ? [about.copied.last] : undefined
        for (const event of events) {
          if (typeof event?.id !== 'string') throw new StoreError('invalid', 'An answer to save has no ID.')
          const known = (await result(table.get(event.id))) as ProgressEvent | undefined
          if (known) {
            if (contentOf(known) !== contentOf(event)) throw new StoreError('conflict', `A different answer is already saved with the ID ${event.id}.`)
            saved.push(known)
            continue
          }
          const [numbered] = numberEvents([event], about.device, last, last === 0 ? after : undefined)
          try {
            parseEvents([numbered])
          } catch (error) {
            throw new StoreError('invalid', (error as Error).message)
          }
          await result(table.add(numbered))
          saved.push(numbered)
          last++
        }
        if (last > about.lastSequence) await result(transaction.objectStore('about').put({ ...about, lastSequence: last }, ABOUT_KEY))
        return saved
      })
    },

    reset: (generation) =>
      run('readwrite', async (transaction) => {
        const about = await current(transaction, generation)
        const fresh = newHistory(retiredWith(about), about.copied)
        await result(transaction.objectStore('events').clear())
        await result(transaction.objectStore('about').put(fresh, ABOUT_KEY))
        return fresh
      }),

    replaceAll: (known, events, line, continues) =>
      run('readwrite', async (transaction) => {
        const about = await unchanged(transaction, known)
        const table = transaction.objectStore('events')
        try {
          parseEvents(events)
        } catch (error) {
          throw new StoreError('invalid', (error as Error).message)
        }
        const last = events.at(-1)
        const fresh = newHistory(about.replaced, line && last ? { line, last: last.id, at: Date.now() } : null, continues ? [...about.was, about.generation] : [])
        await result(table.clear())
        await Promise.all(events.map((event) => result(table.add(event))))
        await result(transaction.objectStore('about').put(fresh, ABOUT_KEY))
        return fresh
      }),

    renewCopy: (known) =>
      run('readwrite', async (transaction) => {
        const about = await unchanged(transaction, known)
        if (about.copied) await result(transaction.objectStore('about').put({ ...about, copied: { ...about.copied, at: Date.now() } }, ABOUT_KEY))
      }),

    startOver: (retired, copied) =>
      run('readwrite', async (transaction) => {
        const table = transaction.objectStore('about')
        const old = (await result(table.getAll())).flatMap((record) => {
          const { generation, replaced, was, copied } = (record ?? {}) as Partial<About>
          return [replaced, was].flatMap((list) => (Array.isArray(list) ? list : [])).concat(generation ?? [], copied?.line ?? [])
        })
        const replaced = [...new Set([...old, ...retired].filter((each) => typeof each === 'string'))]
        const fresh = newHistory(replaced, copied)
        await result(transaction.objectStore('events').clear())
        await result(table.clear())
        await result(table.put(fresh, ABOUT_KEY))
        return fresh
      }),

    close() {
      open = false
      database.close()
    },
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
