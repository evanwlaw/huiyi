// Where progress is saved, as the app sees it: the browser's database
// (eventStore.ts), or the v1 log (storage.ts) while the progress cannot be
// moved there. The rest of the app only knows this interface and `mode`.

import { type LearnerEvent } from './learner.ts'
import { canonicalJson, isProgressEvent, numberEvents, type ProgressEvent, type StampedEvent } from './events.ts'
import { openStore, readSaved, StoreError, withTimeLimit, type EventStore, type Raw, type Saved } from './eventStore.ts'
import { chooseCopy, compareCopies, look, move, moveBack, resetMoved, startOver, type Copies, type Moved } from './moveProgress.ts'
import { appendEvents, loadEvents, saveEvents, STORAGE_KEY } from './storage.ts'
import { fileText, planImport, readFile, type ImportPlan } from './transfer.ts'
import type { AppData } from './types.ts'

/** waiting: asking for the lock; writer: this tab saves; reader: another tab does (journal.ts). */
export type Role = 'waiting' | 'writer' | 'reader'

/** How the next answer is numbered: numberEvents. */
export interface Next {
  device: string
  sequence: number // the device's last number so far
  after: string[]
}

export interface Loaded {
  historyKey?: string
  mode: 'old' | 'new' // old: the v1 log, which holds no skips and cannot be imported into
  events: ProgressEvent[]
  next: Next
  problem: string | null // why the progress is not where it should be; practice works all the same
}

/** Progress that cannot be used now. `place`: moveProgress.ts, Moved. */
export class ProgressError extends Error {
  readonly place: 'unclear' | 'unreachable' | 'unreadable'
  constructor(place: ProgressError['place'], message: string) {
    super(message)
    this.place = place
  }
}

export interface ProgressStore {
  /** The tab's role in; the whole log. A writer first moves it to where it belongs. Raises a ProgressError if it cannot be used. */
  load(role: Role): Promise<Loaded>
  /**
   * New events in; the whole log with them added, once saved. Raises an Error
   * if they are not known to be saved: giving the same ones again is safe. A
   * StoreError `replaced` means the history they belong to is gone.
   */
  append(events: readonly StampedEvent[]): Promise<Loaded>
  /**
   * All answers not saved yet in; writes them down at once, because the
   * database needs some milliseconds in which the page can be closed. None:
   * the note is deleted. The v1 log needs no note: it is written at once.
   */
  note(unsaved: readonly StampedEvent[]): void
  /** After loading; the noted answers that were never saved, and whether the history they belong to is gone. Null if there are none. */
  noted(): { events: StampedEvent[]; isGone: boolean } | null
  /** Deletes all progress. Raises an Error if nothing was deleted. */
  reset(): Promise<void>
  /** Answers not saved yet in; everything as a file's text, for a download. */
  exportText(unsaved: readonly StampedEvent[]): string
  /** A file's text in; what importing it would do. Raises a FileError if it is refused. */
  plan(text: string): Promise<ImportPlan>
  /** Imports a file as planned. Raises a StoreError `conflict` if the progress changed since: plan it again. */
  import(plan: ImportPlan, how: 'combine' | 'replace'): Promise<void>
  /** Both copies, for the learner to choose between; null if it is clear after all: load again. */
  copies(): Promise<Copies | null>
  /** The copies the learner was shown and the one they chose in; nothing, once the other is deleted. Load again. */
  choose(copies: Copies, chosen: 'old' | 'new'): Promise<void>
  /** Deletes everything, damaged or not. Load again. */
  startOver(): Promise<void>
  /** The v1 entry exactly as it is and unchecked, for a download when progress cannot be loaded; null if there is nothing, it cannot be read, or the progress was moved: then it lacks every answer since. */
  raw(): string | null
  /** Calls back when another tab changed the progress. Returns a function that stops this. */
  watch(onChange: () => void): () => void
}

const OLD_DEVICE = 'old'
const RESET_KEY = 'huiyi.reset.v1'
const oldHistory = (entry: Storage) => entry.getItem(RESET_KEY) ?? 'old'

function resetOld(entry: Storage) {
  const previous = entry.getItem(RESET_KEY)
  entry.setItem(RESET_KEY, crypto.getRandomValues(new Uint32Array(4)).join('-'))
  try {
    saveEvents([], entry)
  } catch (error) {
    if (previous === null) entry.removeItem(RESET_KEY)
    else entry.setItem(RESET_KEY, previous)
    throw error
  }
}

export function samePrefix(before: readonly unknown[], after: readonly unknown[]) {
  return before.length <= after.length && before.every((event, i) => canonicalJson(event) === canonicalJson(after[i]))
}
/** A v1 log in; its events numbered for replay in the app. Unlike legacyEvents, this is not a lasting identity. */
const numbered = (log: readonly LearnerEvent[], historyKey: string): Loaded => ({
  historyKey,
  mode: 'old',
  events: log.map((event, index) => ({ ...event, id: `old-${index + 1}`, device: OLD_DEVICE, sequence: index + 1 })),
  next: { device: OLD_DEVICE, sequence: log.length, after: [] },
  problem: null,
})

/** A stamped event in; it exactly as earlier versions of the app wrote it to the v1 log. Raises an Error for one the log cannot hold. */
function asOld({ id: _id, localDate: _date, rulesVersion: _rules, at, ...event }: StampedEvent): LearnerEvent {
  if (event.kind === 'skip' || event.kind === 'restore' || event.kind === 'introduction') throw new Error('Words can be skipped once progress is saved the new way.')
  return { ...event, at } as LearnerEvent
}

const loadedFrom = ({ about, events }: Saved, problem: string | null): Loaded => ({
  mode: 'new',
  historyKey: about.previewKey ?? about.generation,
  events,
  next: { device: about.device, sequence: about.lastSequence, after: about.next },
  problem,
})

/** Whether this page has what the database needs. A page not served over HTTPS or from localhost does not, and keeps the v1 log. */
const isSupported = () => typeof indexedDB !== 'undefined' && typeof navigator.locks !== 'undefined' && typeof crypto.randomUUID === 'function' && typeof crypto.subtle !== 'undefined'

const CHANNEL = 'huiyi.progress'
/** Whether the v1 entry says that the progress was moved (moveProgress.ts). */
const isMarker = (text: string) => text.startsWith('{"moved":')
export const NOTE_KEY = 'huiyi.unsaved.v1'

export interface StoreOptions {
  data: AppData
  /** Move progress back to the v1 log instead (config.ts). */
  undo?: boolean
  /** A function, because a browser that blocks storage raises an Error as soon as it is asked for. */
  storage?: () => Storage
  open?: () => Promise<EventStore>
  supported?: () => boolean
}

/** The app's data and how to reach the browser's storage in; the progress as the app uses it. */
export function appStore({ data, undo = false, storage = () => localStorage, open = withTimeLimit(() => openStore(() => {})), supported = isSupported }: StoreOptions): ProgressStore {
  let current: { place: 'old'; log: LearnerEvent[]; historyKey: string } | { place: 'new'; store: EventStore; saved: Saved; broken: boolean } | null = null
  const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL)
  const tellOthers = () => channel?.postMessage('changed')

  /** Closes the database if it is open. */
  const leave = () => {
    if (current?.place === 'new') current.store.close()
    current = null
  }

  /** The tab's role in; where the progress is, moved first if this tab writes. */
  async function locate(role: Role): Promise<Moved> {
    let entry: Storage
    try {
      entry = storage()
      if (!supported()) {
        loadEvents(entry)
        return { place: 'old', problem: null }
      }
    } catch (error) {
      return { place: 'unreadable', problem: (error as Error).message }
    }
    if (role !== 'writer') return look(entry, open)
    return undo ? moveBackAll(entry) : move(entry, open, data)
  }

  const readNote = (entry: Storage): { generation: string; events: StampedEvent[] } | null => {
    try {
      const note = JSON.parse(entry.getItem(NOTE_KEY) ?? 'null') as { generation: string; events: StampedEvent[] } | null
      return note && numberEvents(note.events, 'note', 0).every(isProgressEvent) ? note : null
    } catch {
      return null // not one of ours
    }
  }

  /** A note in; whether the database says that its answers belong to the progress here: null if it does not answer. */
  async function isOurs({ generation }: { generation: string }): Promise<boolean | null> {
    try {
      const store = await open()
      try {
        const { about } = await store.load()
        return about.generation === generation || (about.was.includes(generation) && !about.replaced.includes(generation))
      } finally {
        store.close()
      }
    } catch {
      return null
    }
  }

  /**
   * Moves progress back to the v1 log, answers that were noted but never
   * stored included: the database may be what refused them. Can be repeated
   * at any point: the note goes only once its answers are in the log, and
   * those already there are not added again.
   */
  async function moveBackAll(entry: Storage): Promise<Moved> {
    const note = readNote(entry)
    const before = note && (await isOurs(note)) // moveBack may empty the database
    const moved = await moveBack(entry, open)
    if (!note || moved.place !== 'old') return moved
    const ours = before || (await isOurs(note))
    if (ours === false) return moved // of deleted progress: offered as a file once the database is used again
    try {
      if (ours === null) throw new Error('The storage did not answer.')
      addToLog(note.events, entry)
      entry.removeItem(NOTE_KEY)
      return moved
    } catch (error) {
      const { length } = note.events.filter((event) => event.kind !== 'vocab')
      return { ...moved, problem: `${length} ${length === 1 ? 'answer is' : 'answers are'} not in it yet. ${(error as Error).message}` }
    }
  }

  /** New events in; the v1 log with them added, except those it has: it keeps no IDs, but the same answer at the same moment is the same one. */
  function addToLog(events: readonly StampedEvent[], entry: Storage, expected?: { log: LearnerEvent[]; historyKey: string }): LearnerEvent[] {
    const times = new Set(events.map((event) => event.at))
    const log = loadEvents(entry)
    if (expected && (expected.historyKey !== oldHistory(entry) || !samePrefix(expected.log, log))) {
      throw new StoreError('replaced', 'Progress was reset or replaced in another tab.')
    }
    const here = new Set(log.filter((event) => times.has(event.at)).map(canonicalJson))
    return appendEvents(events.map(asOld).filter((event) => !here.has(canonicalJson(event))), entry, log)
  }

  async function load(role: Role): Promise<Loaded> {
    // Keep the snapshot available to Download while reconnecting, even on failure.
    if (current?.place === 'new') {
      current.broken = true
      current.store.close()
    } else leave()
    for (let tries = 0; ; tries++) {
      const found = await locate(role)
      if (found.place === 'old') {
        try {
          const log = loadEvents(storage())
          const historyKey = oldHistory(storage())
          current = { place: 'old', log, historyKey }
          return { ...numbered(log, historyKey), problem: found.problem }
        } catch (error) {
          // Another tab moved it in between.
          if (tries < 3) continue
          throw new ProgressError('unreadable', (error as Error).message)
        }
      }
      if (found.place !== 'new') throw new ProgressError(found.place, found.problem)
      try {
        const saved = await found.store.load()
        if (saved.about.generation === found.generation) {
          current = { place: 'new', store: found.store, saved, broken: false }
          return loadedFrom(saved, undo ? found.problem : null) // without its marker, the database is still found
        }
      } catch (error) {
        found.store.close()
        const isDamaged = error instanceof StoreError && (error.reason === 'damaged' || error.reason === 'newer')
        throw new ProgressError(isDamaged ? 'unreadable' : 'unreachable', (error as Error).message)
      }
      found.store.close()
      if (tries >= 3) throw new ProgressError('unreachable', 'Progress keeps changing in another tab.')
    }
  }

  /** Opens the database again after it was closed or failed, as Safari does to pages in the background. Raises an Error unless it holds the same history. */
  async function reopen(generation: string): Promise<EventStore> {
    const loaded = await load('reader')
    const now = current as typeof current | null
    if (loaded.mode === 'old' || now?.place !== 'new' || now.saved.about.generation !== generation) throw new StoreError('replaced', 'Progress was reset or replaced in another tab.')
    return now.store
  }

  return {
    load,

    async append(events) {
      if (current?.place === 'old') {
        const entry = storage()
        const { historyKey } = current
        const log = addToLog(events, entry, current)
        current = { place: 'old', log, historyKey }
        tellOthers()
        return numbered(log, historyKey)
      }
      if (!current) throw new Error('The progress is not loaded.')
      const generation = current.saved.about.generation
      const save = async (store: EventStore) => store.save(events, generation)
      let stored: ProgressEvent[]
      try {
        if (!current.broken) {
          try {
            stored = await save(current.store)
          } catch (error) {
            if (!(error instanceof StoreError) || (error.reason !== 'closed' && error.reason !== 'failed')) throw error
            stored = await save(await reopen(generation))
          }
        } else stored = await save(await reopen(generation))
      } catch (error) {
        if (current?.place === 'new') current.broken = true // try a new connection next time
        throw error
      }
      const now = current as Extract<typeof current, { place: 'new' }>
      const known = new Set(now.saved.events.map((event) => event.id))
      const { about } = now.saved
      const lastSequence = stored.reduce((last, event) => (event.device === about.device ? Math.max(last, event.sequence) : last), about.lastSequence)
      now.saved = { about: { ...about, lastSequence, next: lastSequence > about.lastSequence ? [] : about.next }, events: [...now.saved.events, ...stored.filter((event) => !known.has(event.id))] }
      tellOthers()
      return loadedFrom(now.saved, null)
    },

    note(unsaved) {
      const generation = current?.place === 'new' ? current.saved.about.generation : null
      if (generation === null) return
      try {
        if (unsaved.length === 0) storage().removeItem(NOTE_KEY)
        else storage().setItem(NOTE_KEY, JSON.stringify({ generation, events: unsaved }))
      } catch {
        // Full or blocked: the answers are still saved in the database, only not at once.
      }
    },

    noted() {
      if (current?.place !== 'new') return null
      const note = readNote(storage())
      const saved = new Set(current.saved.events.map((event) => event.id))
      const left = note?.events.filter((event) => !saved.has(event.id)) ?? []
      return left.length > 0 ? { events: left, isGone: note!.generation !== current.saved.about.generation } : null
    },

    async reset() {
      if (current?.place === 'new') await resetMoved(storage(), current.store, current.saved.about.generation)
      else if (current?.place === 'old') {
        resetOld(storage())
        storage().removeItem(NOTE_KEY) // or moving back would add its answers
      } else throw new Error('The progress is not loaded.')
      tellOthers()
    },

    exportText(unsaved) {
      if (current?.place === 'new') return fileText(current.saved, unsaved, Date.now())
      return JSON.stringify([...(current?.log ?? []), ...unsaved.map(asOld)], null, 1)
    },

    async plan(text) {
      const file = await readFile(text)
      if (current?.place !== 'new') throw new Error('The progress is not loaded.')
      return planImport(await current.store.load(), file)
    },

    async import({ saved, file }, how) {
      if (current?.place !== 'new') throw new Error('The progress is not loaded.')
      if (saved.about.generation !== current.saved.about.generation) throw new StoreError('conflict', 'The saved progress changed.')
      await current.store.importEvents(saved, file.events, file.names, how)
      tellOthers()
    },

    async copies() {
      const entry = storage()
      if (supported()) return compareCopies(entry, open)
      const text = entry.getItem(STORAGE_KEY)
      if (text === null || isMarker(text)) throw new Error('This page cannot open the newer storage.')
      // Only the v1 log can be used here, and it is damaged.
      const none = { answers: 0, last: null, onlyHere: 0, usable: false, text: null }
      return { old: { ...none, answers: null, onlyHere: null, text }, new: none, isOriginal: false, suggested: null, seen: { entry: text, database: '' } }
    },
    async choose(copies, chosen) {
      leave()
      await chooseCopy(storage(), open, copies, chosen)
    },
    async startOver() {
      leave()
      if (!supported()) {
        if (isMarker(storage().getItem(STORAGE_KEY) ?? '')) throw new Error('This page cannot open the newer storage.')
        resetOld(storage())
        return
      }
      const store = await open()
      try {
        await startOver(storage(), store) // answers still noted are offered when it loads
      } finally {
        store.close()
      }
      tellOthers()
    },

    raw() {
      try {
        const text = storage().getItem(STORAGE_KEY)
        return text !== null && isMarker(text) ? null : text
      } catch {
        return null
      }
    },

    watch(onChange) {
      const onStorage = (event: StorageEvent) => {
        if (event.key === STORAGE_KEY || event.key === RESET_KEY || event.key === null) onChange() // null: all storage was cleared
      }
      channel?.addEventListener('message', onChange)
      window.addEventListener('storage', onStorage)
      return () => {
        channel?.removeEventListener('message', onChange)
        window.removeEventListener('storage', onStorage)
      }
    },
  }
}

/** The database's contents as compareCopies gives them in; a file that can be imported, or if it is damaged, the same text. */
export function copyText(database: string): string {
  try {
    return fileText(readSaved(JSON.parse(database) as Raw), [], Date.now())
  } catch {
    return database
  }
}

/** The log and answers not saved yet in; both as one, the latter numbered as they will be once saved. */
export const withUnsaved = ({ events, next }: Pick<Loaded, 'events' | 'next'>, unsaved: readonly StampedEvent[]): ProgressEvent[] =>
  unsaved.length === 0 ? events : [...events, ...numberEvents(unsaved, next.device, next.sequence, next.after.length > 0 ? next.after : undefined)]
