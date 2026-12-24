// The review log as one browser tab sees it, and which tab may add to it.
//
// The log lives in localStorage, which tabs of a site share but cannot
// update atomically: if two tabs each read the log, add an answer and write
// it back, the later write drops the earlier answer. Two tabs could also
// each grade the same due card. So only one tab writes. It holds a Web Lock
// (navigator.locks, released by the browser when the tab closes or crashes);
// other tabs are readers that follow the log through storage events and take
// over, with the log as saved, when the writer goes away.
//
// Browsers without Web Locks (or a page not served over HTTPS or from
// localhost) cannot tell tabs apart: every tab writes. The app then ends an
// open session when another tab changes the log, but simultaneous saves can
// still overwrite each other.
//
// Saving happens in the background: an answer counts at once, as pending,
// and becomes stored when the storage says so. A save can also fail (storage
// full or blocked). Answers not yet saved stay pending in this tab and are
// saved with the next answer, so a temporary failure loses nothing while the
// page stays open.

import type { LearnerEvent } from './learner.ts'
import type { ProgressStore } from './progressStore.ts'

/** waiting: asking for the lock; writer: this tab saves; reader: another tab does. */
export type Role = 'waiting' | 'writer' | 'reader'

export interface Journal {
  role: Role
  stored: LearnerEvent[] // the log as last read from or written to storage
  pending: LearnerEvent[] // recorded in this tab, not saved yet
  error: string | null // why the last save failed
}

export const WRITER_LOCK = 'huiyi.writer'

/** A journal in; the log this tab works from: what is stored, then what is pending. */
export const journalEvents = (journal: Journal): LearnerEvent[] => [...journal.stored, ...journal.pending]

export interface OpenJournal {
  /** This tab's new role in; it takes effect with the log read again, as another tab may have saved: never a writer with an old log. */
  setRole(role: Role): Promise<void>
  /** Reads the log again, keeping pending events. */
  refresh(): Promise<void>
  /**
   * New events in; the journal with them pending. They are being saved, with
   * any that failed before. Raises an Error if this tab is not the writer:
   * the caller must not have offered the card.
   */
  record(events: readonly LearnerEvent[]): Journal
  /** Deletes all progress, pending events included. Raises an Error, with nothing changed, if the storage refuses. */
  reset(): Promise<void>
  /** Stops all reports: the page is going away. */
  close(): void
}

/**
 * The storage and two callbacks in; the journal once the log is read. Every
 * change is reported to `onChange`, starting with the first. If the log
 * cannot be read, then or later, `onUnreadable` is told and the last journal
 * stands; null is returned if that happens at the start.
 */
export async function openJournal(store: ProgressStore, onChange: (journal: Journal) => void, onUnreadable: (error: Error) => void): Promise<OpenJournal | null> {
  let journal: Journal = { role: 'waiting', stored: [], pending: [], error: null }
  let open = true
  let last: Promise<unknown> | null = null // the request that must finish before the next starts

  const change = (next: Partial<Journal>) => {
    journal = { ...journal, ...next }
    if (open) onChange(journal)
  }

  /**
   * One request to the storage in; its result, once the earlier requests have
   * finished. One at a time, so an old read cannot replace a newer log and
   * no save slips in behind a reset. With nothing under way it starts at
   * once: the v1 log is written before `record` returns.
   */
  function inTurn<T>(request: () => Promise<T>): Promise<T> {
    const run = last ? last.then(request, request) : request()
    const done = () => {
      if (last === run) last = null
    }
    last = run
    run.then(done, done)
    return run
  }

  /** Reads the log and applies it, together with a new role if given; false if it cannot be read. */
  const read = (role?: Role): Promise<boolean> =>
    inTurn(async () => {
      try {
        const stored = await store.load()
        change({ stored, role: role ?? journal.role })
        return true
      } catch (error) {
        if (open) onUnreadable(error as Error)
        return false
      }
    })

  /** Saves everything pending by the time its turn comes. */
  const save = (): Promise<void> =>
    inTurn(async () => {
      const batch = journal.pending
      if (batch.length === 0) return // an earlier turn saved it, or a reset dropped it
      try {
        const stored = await store.append(batch)
        change({ stored, pending: journal.pending.filter((event) => !batch.includes(event)), error: null })
      } catch (error) {
        change({ error: (error as Error).message })
      }
    })

  if (!(await read())) return null
  return {
    async setRole(role) {
      await read(role)
    },
    async refresh() {
      await read()
    },
    record(events) {
      if (journal.role !== 'writer') throw new Error('HUIYI is open in another tab; answers are saved there.')
      change({ pending: [...journal.pending, ...events] })
      void save()
      return journal
    },
    reset: () =>
      inTurn(async () => {
        await store.reset()
        change({ stored: [], pending: [], error: null })
      }),
    close() {
      open = false
    },
  }
}

/**
 * The browser's lock manager (undefined if it has none) and a callback in;
 * asks to be the writer and reports the role as it changes: writer at once
 * if no other tab is, otherwise reader until the writing tab goes away.
 * Without a lock manager every tab is a writer. Returns a function that
 * gives the role up (when the page closes, the browser does it).
 */
export function claimWriter(locks: LockManager | undefined, onRole: (role: Role) => void): () => void {
  if (!locks) {
    onRole('writer')
    return () => {}
  }
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  const waiting = new AbortController()
  const hold = async () => {
    onRole('writer')
    await held
  }
  locks
    .request(WRITER_LOCK, { ifAvailable: true }, async (lock) => {
      if (lock) return hold()
      onRole('reader')
      // Not inside this callback: it would keep the request open. Queue for the lock instead.
      locks.request(WRITER_LOCK, { signal: waiting.signal }, hold).catch(() => {})
    })
    .catch(() => onRole('writer'))
  return () => {
    release()
    waiting.abort()
  }
}
