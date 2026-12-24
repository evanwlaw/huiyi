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
// Damaged data is reported, never repaired or overwritten here: readRaw
// returns it as it is, for a download.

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
}

export interface Saved {
  about: About
  events: ProgressEvent[] // by device, then number
}

/**
 * Why the store refused:
 *   reload     a newer version of the app took over the database, or the browser closed it
 *   newer      the saved progress is from a newer version of the app
 *   damaged    the saved progress cannot be read
 *   replaced   the history was reset since the caller read it
 *   conflict   an event with this ID is stored with different content
 *   invalid    an event to save is malformed
 *   failed     the browser could not do it (storage full or blocked); trying again may work
 * Whatever the reason, nothing was changed.
 */
export type StoreProblem = 'reload' | 'newer' | 'damaged' | 'replaced' | 'conflict' | 'invalid' | 'failed'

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

const newHistory = (replaced: string[]): About => ({ generation: crypto.randomUUID(), device: crypto.randomUUID(), lastSequence: 0, replaced })

/** The `about` table's contents in; the record about the history. Raises an Error unless there is exactly one, and it is whole. */
function readAbout(records: unknown[]): About {
  const about = records[0] as Partial<About> | undefined
  const whole =
    records.length === 1 && typeof about?.generation === 'string' && typeof about.device === 'string' &&
    Number.isSafeInteger(about.lastSequence) && about.lastSequence! >= 0 && Array.isArray(about.replaced)
  if (!whole) throw new StoreError('damaged', 'The record about the saved progress is missing or damaged.')
  return about as About
}

const ABOUT_KEY = 'history'
const aboutIn = async (transaction: IDBTransaction) => readAbout(await result(transaction.objectStore('about').getAll()))

/** An event, stored or not, in; what the learner did and when, without what the store added: equal text means the same answer. */
function contentOf(event: StampedEvent | ProgressEvent): string {
  const { device: _device, sequence: _sequence, after: _after, ...content } = event as ProgressEvent
  return canonicalJson(content)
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
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, VERSION)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('events', { keyPath: 'id' })
      request.result.createObjectStore('about').put(newHistory([]), ABOUT_KEY)
    }
    request.onsuccess = () => {
      const stop = () => {
        if (!open) return
        open = false
        request.result.close() // a save already under way still completes
        onReloadNeeded()
      }
      request.result.onversionchange = stop
      request.result.onclose = stop // the browser closed it, as when site data is cleared
      resolve(request.result)
    }
    request.onerror = () =>
      reject(request.error?.name === 'VersionError' ? new StoreError('newer', 'The saved progress is from a newer version of HUIYI. Reload to update.') : asStoreError(request.error))
  })

  async function run<T>(mode: IDBTransactionMode, work: (transaction: IDBTransaction) => Promise<T>): Promise<T> {
    if (!open) throw new StoreError('reload', 'HUIYI was updated in another tab. Reload this page to continue.')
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

    save: (events, generation) =>
      run('readwrite', async (transaction) => {
        const about = await current(transaction, generation)
        const table = transaction.objectStore('events')
        const saved: ProgressEvent[] = []
        let last = about.lastSequence
        for (const event of events) {
          const known = (await result(table.get(event.id))) as ProgressEvent | undefined
          if (known) {
            if (contentOf(known) !== contentOf(event)) throw new StoreError('conflict', `A different answer is already saved with the ID ${event.id}.`)
            saved.push(known)
            continue
          }
          const [numbered] = numberEvents([event], about.device, last)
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
      }),

    reset: (generation) =>
      run('readwrite', async (transaction) => {
        const about = await current(transaction, generation)
        const fresh = newHistory([...about.replaced, about.generation])
        await result(transaction.objectStore('events').clear())
        await result(transaction.objectStore('about').put(fresh, ABOUT_KEY))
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
    const request = indexedDB.open(DATABASE) // whatever its version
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
