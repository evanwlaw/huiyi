// The review log as one browser tab sees it, and which tab may add to it.
//
// Two tabs could each grade the same due card, so only one tab writes. It
// holds a Web Lock (navigator.locks, released by the browser when the tab
// closes or crashes); other tabs are readers that follow the log and take
// over, with the log as saved, when the writer goes away.
//
// Browsers without Web Locks (or a page not served over HTTPS or from
// localhost) cannot tell tabs apart: every tab writes, to the v1 log. The app
// then ends an open session when another tab changes the log, but simultaneous
// saves can still overwrite each other.
//
// Saving happens in the background: an answer counts at once, as pending,
// and becomes stored when the storage says so. A save can also fail (storage
// full or blocked). Answers not yet saved stay pending in this tab and are
// saved with the next answer or on request, so a temporary failure loses
// nothing while the page stays open. They are also noted in local storage as
// they are given (progressStore.ts, `note`): a tab closed right after an
// answer, or reloaded after a failed save, saves them when the app next opens.

import { stampEvents, type ProgressEvent, type StampedEvent, type UnrecordedEvent } from './events.ts'
import { familiarityView, type Familiarity, type PendingReports, type ResolveSense } from './familiarity.ts'
import type { SenseTarget } from './dictionaryIdentity.ts'
import { StoreError } from './eventStore.ts'
import { samePrefix, withUnsaved, type Loaded, type ProgressStore, type Role } from './progressStore.ts'
import type { ImportPlan } from './transfer.ts'

export type { Role } from './progressStore.ts'

export interface Journal extends Loaded {
  role: Role
  pendingReports?: PendingReports
  reportError?: string
  pending: StampedEvent[] // recorded in this tab, not saved yet
  error: string | null // why the last save failed
  isGone: boolean // the history the pending answers belong to was deleted or replaced: they can only be downloaded
}

export const WRITER_LOCK = 'huiyi.writer'

/** A journal in; the log this tab works from: what is stored, then what is pending. */
export const journalEvents = (journal: Journal): ProgressEvent[] => withUnsaved(journal, journal.pending)

/** The log before and after reading it again in; whether nothing of it is gone. The v1 log only grows, and its events have no lasting IDs. */
function goesOn(before: Loaded, after: Loaded): boolean {
  if (before.mode !== after.mode) return false
  if (before.mode === 'old') return before.historyKey === after.historyKey && samePrefix(before.events, after.events)
  const ids = new Set(after.events.map((event) => event.id))
  return before.events.every((event) => ids.has(event.id))
}

export type ReportSave = 'skipped' | 'saved' | 'pending' | 'unsaved'

export interface OpenJournal {
  report(target: SenseTarget, value: Familiarity | null | undefined, resolve: ResolveSense): Promise<ReportSave>
  undoReport(target: SenseTarget, resolve: ResolveSense): Promise<ReportSave>
  /** This tab's new role in; it takes effect with the log read again, as another tab may have saved: never a writer with an old log. */
  setRole(role: Role): Promise<void>
  /** Reads the log again, keeping pending events; also to try again after it could not be read. */
  refresh(): Promise<void>
  /**
   * New events in; the journal with them pending. They are being saved, with
   * any that failed before. Raises an Error if this tab is not the writer:
   * the caller must not have offered the card.
   */
  record(events: readonly UnrecordedEvent[]): Journal
  /** Tries again to save what is pending. */
  retry(): Promise<void>
  /** New events in; the journal, once they are saved. If that fails they are dropped and an Error is raised: for a choice the learner can simply repeat, not for an answer. */
  recordNow(events: readonly UnrecordedEvent[]): Promise<Journal>
  /** Deletes all progress, pending events included. Raises an Error, with nothing changed, if the storage refuses. */
  reset(): Promise<void>
  /** Imports a file as the learner chose. Raises an Error, with nothing changed, if answers are still pending or the storage refuses. */
  importFile(plan: ImportPlan, how: 'combine' | 'replace'): Promise<void>
  /** Drops pending answers whose history is gone, and reads the log again. */
  discard(): Promise<void>
  /** Discards only the pending spoken report, after the caller confirms. */
  discardReports(): Promise<void>
  /** Stops all reports: the page is going away. */
  close(): void
}

/**
 * The storage and two callbacks in; the journal, which reads the log once it
 * is given a role. Every change is reported to `onChange`. If the log cannot
 * be read, `onUnreadable` is told and the last journal stands.
 */
export function openJournal(store: ProgressStore, onChange: (journal: Journal) => void, onUnreadable: (error: Error) => void): OpenJournal {
  let journal: Journal | null = null
  let wanted: Role = 'waiting'
  let open = true
  let last: Promise<unknown> | null = null // the request that must finish before the next starts

  const change = (next: Partial<Journal>) => {
    journal = { ...journal!, ...next }
    if (next.pending && !journal.isGone) store.note(next.pending) // the note of a deleted history keeps that history's name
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

  /** Reads the log and applies it, with the role wanted by then. */
  const readNow = async () => {
    const role = wanted
    if (!open) return
    try {
      const loaded = await store.load(role)
      const isGone = journal !== null && journal.pending.length > 0 && !goesOn(journal, loaded)
      journal ??= { ...loaded, role, pending: [], error: null, isGone: false }
      const left = role === 'writer' && journal.pending.length === 0 ? store.noted() : null
      change({ ...loaded, role, isGone: left ? left.isGone : journal.isGone || isGone, ...(left && { pending: left.events }) })
      if (role === 'writer' && loaded.reportContext) {
        const pending = journal.pendingReports ?? store.notedReports(true)
        if (pending) {
          change({ pendingReports: pending })
          void saveReports()
        }
      }
      if (left && !left.isGone) void save()
    } catch (error) {
      if (open) onUnreadable(error as Error)
    }
  }
  const read = () => inTurn(readNow)

  /** Saves everything pending by the time its turn comes. */
  const save = (): Promise<void> =>
    inTurn(async () => {
      const batch = journal!.pending
      if (batch.length === 0 || journal!.isGone) return // an earlier turn saved it, or a reset dropped it
      try {
        const loaded = await store.append(batch)
        change({ ...loaded, problem: journal!.problem, pending: journal!.pending.filter((event) => !batch.includes(event)), error: null })
      } catch (error) {
        change({ error: (error as Error).message, isGone: error instanceof StoreError && error.reason === 'replaced' })
      }
    })

  const requireWriter = () => {
    if (journal?.role !== 'writer') throw new Error('HUIYI is open in another tab; answers are saved there.')
    return journal
  }

  const saveReports = () => inTurn(saveReportNow)

  async function saveReportNow(): Promise<boolean> {
    const batch = journal?.pendingReports
    if (!batch || journal?.role !== 'writer') return false
    try {
      const loaded = await store.appendReports(batch)
      store.clearNotedReports(batch)
      change({ ...loaded, problem: journal.problem, pendingReports: undefined, reportError: undefined })
      return true
    } catch (error) {
      change({ reportError: (error as Error).message })
      return false
    }
  }

  function submitReport(target: SenseTarget, resolve: ResolveSense, action: Familiarity | null | 'undo'): Promise<ReportSave> {
    return inTurn(async () => {
      const current = requireWriter()
      const context = current.reportContext
      if (!context) throw new StoreError('invalid', 'Spoken reports need the newer progress storage.')
      if (current.pendingReports) throw new StoreError('conflict', 'Recover the pending spoken report first.')
      const view = familiarityView(context.history, resolve)
      const report = action === 'undo' ? view.undo(context.author, target) : view.edit(context.author, target, action)!
      const batch = { generation: context.generation, revision: context.revision, historyKey: current.historyKey, author: context.author, history: { version: 1 as const, records: [report] } }
      const noted = store.noteReports(batch)
      change({ pendingReports: batch })
      if (await saveReportNow()) return 'saved'
      return noted ? 'pending' : 'unsaved'
    })
  }

  return {
    report: (target, value, resolve) => value === undefined ? Promise.resolve('skipped') : submitReport(target, resolve, value),
    undoReport: (target, resolve) => submitReport(target, resolve, 'undo'),
    setRole(role) {
      wanted = role
      return read()
    },
    refresh: read,
    record(events) {
      const { pending } = requireWriter()
      change({ pending: [...pending, ...stampEvents(events, Date.now())] })
      void save()
      return journal!
    },
    async retry() {
      await save()
      await saveReports()
    },
    async recordNow(events) {
      requireWriter()
      const stamped = stampEvents(events, Date.now())
      await save() // first, what happened before
      await inTurn(async () => {
        if (journal!.pending.length > 0) throw new Error(journal!.error ?? 'Earlier answers are not saved yet.')
        const loaded = await store.append(stamped)
        change({ ...loaded, problem: journal!.problem })
      })
      return journal!
    },
    reset: () =>
      inTurn(async () => {
        requireWriter()
        const pendingReports = journal!.pendingReports
        await store.reset(pendingReports !== undefined)
        if (pendingReports) store.clearNotedReports(pendingReports)
        change({ pendingReports: undefined, reportError: undefined, pending: [], error: null, isGone: false })
        await readNow()
      }),
    async importFile(plan, how) {
      requireWriter()
      await save()
      await inTurn(async () => {
        if (journal!.pending.length > 0) throw new Error(journal!.error ?? 'Earlier answers are not saved yet.')
        if (journal!.pendingReports) throw new Error(journal!.reportError ?? 'Recover the pending spoken report first.')
        await store.import(plan, how)
        await readNow()
      })
    },
    discard: () =>
      inTurn(async () => {
        requireWriter()
        change({ pending: [], error: null, isGone: false })
        await readNow()
      }),
    discardReports: () =>
      inTurn(async () => {
        const batch = requireWriter().pendingReports
        if (batch) store.clearNotedReports(batch, true)
        change({ pendingReports: undefined, reportError: undefined })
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
