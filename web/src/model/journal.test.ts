// Regression tests for progress lost between tabs or after a failed save.
// Tabs share one Storage and one lock manager, as tabs of one site share
// localStorage and navigator.locks.

import { describe, expect, it } from 'vitest'
import { claimWriter, journalEvents, openJournal, type Journal, type OpenJournal, type Role } from './journal.ts'
import { replay, cardKey, type LearnerEvent } from './learner.ts'
import { placementEvents } from './placement.ts'
import { answerIn } from './moveProgress.ts'
import { appStore, type Loaded, type ProgressStore } from './progressStore.ts'
import type { StampedEvent } from './events.ts'
import { DAY_MS, QUICK_CHECK_STEP } from './scheduler.ts'
import { STORAGE_KEY, parseLog } from './storage.ts'
import { DATA, memoryStorage, readEvent, START } from './testing.ts'

/** A minimal Web Locks manager (exclusive locks, ifAvailable, queued requests, abort), shared by "tabs". */
function memoryLocks(): LockManager {
  const held = new Set<string>()
  const queues = new Map<string, Array<() => void>>()
  const release = (name: string) => {
    held.delete(name)
    queues.get(name)?.shift()?.()
  }
  const request = (name: string, ...rest: unknown[]): Promise<unknown> => {
    const callback = rest.at(-1) as (lock: Lock | null) => Promise<unknown>
    const options = (rest.length > 1 ? rest[0] : {}) as LockOptions
    const run = async () => {
      held.add(name)
      try {
        return await callback({ name, mode: 'exclusive' } as Lock)
      } finally {
        release(name)
      }
    }
    if (!held.has(name)) return run()
    if (options.ifAvailable) return Promise.resolve(callback(null))
    return new Promise((resolve, reject) => {
      const start = () => run().then(resolve, reject)
      const queue = queues.get(name) ?? []
      queue.push(start)
      queues.set(name, queue)
      options.signal?.addEventListener('abort', () => {
        const index = queue.indexOf(start)
        if (index >= 0) queue.splice(index, 1)
        reject(new DOMException('aborted', 'AbortError'))
      })
    })
  }
  return { request, query: async () => ({ held: [], pending: [] }) } as unknown as LockManager
}

/** What the tab works from, without what the store adds to each answer. */
const answersOf = (journal: Journal) => journalEvents(journal).map(answerIn)
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

/** A tab: opens the journal and claims the writer role, as App.tsx does. */
async function openTab(storage: Storage, locks: LockManager) {
  const tab = { role: 'waiting' as Role, journal: null as unknown as Journal, saver: null as unknown as OpenJournal, close: () => {} }
  const store = appStore({ data: DATA, storage: () => storage, supported: () => false }) // the v1 log
  tab.saver = openJournal(store, (journal) => (tab.journal = journal), (error) => { throw error })
  tab.close = claimWriter(locks, (role) => {
    tab.role = role
    void tab.saver.setRole(role)
  })
  await settle()
  return tab
}

/** Records new events in a tab; false if the tab may not save them (its answer was not taken). */
function answer(tab: Awaited<ReturnType<typeof openTab>>, events: LearnerEvent[]): boolean {
  try {
    tab.saver.record(events as never)
    return true
  } catch {
    return false
  }
}

const stored = (storage: Storage) => parseLog(storage.getItem(STORAGE_KEY))

describe('two tabs open at once', () => {
  it('no answer a tab took is lost when the saves overlap (A reads the log, B saves 了, A saves 的)', async () => {
    const storage = memoryStorage()
    const locks = memoryLocks()
    const a = await openTab(storage, locks)
    const b = await openTab(storage, locks)
    const le = readEvent('了', 'got', START)
    const de = readEvent('的', 'got', START + 1000)
    let tookLe = false
    storage.afterRead = () => (tookLe = answer(b, [le])) // B answers while A is saving
    const tookDe = answer(a, [de])
    await settle()
    const kept = [...stored(storage), ...a.journal.pending.map((event) => answerIn(event as never)), ...b.journal.pending.map((event) => answerIn(event as never))]
    expect(tookDe).toBe(true)
    expect(kept).toContainEqual(de)
    if (tookLe) expect(kept).toContainEqual(le) // taken, so it must not vanish
    expect(b.role).toBe('reader') // only one tab saves
  })

  it('the other tab takes over, with everything saved so far, when the writing tab closes', async () => {
    const storage = memoryStorage()
    const locks = memoryLocks()
    const a = await openTab(storage, locks)
    const b = await openTab(storage, locks)
    answer(a, [readEvent('的', 'got', START)])
    await settle()
    a.close()
    await settle()
    expect(b.role).toBe('writer')
    expect(answersOf(b.journal)).toEqual([readEvent('的', 'got', START)])
    expect(answer(b, [readEvent('了', 'got', START + 1000)])).toBe(true)
    await settle()
    expect(stored(storage)).toEqual([readEvent('的', 'got', START), readEvent('了', 'got', START + 1000)])
  })

  it('a placed quick check answered in both tabs moves one step, not two', async () => {
    const storage = memoryStorage()
    const locks = memoryLocks()
    const placed = placementEvents([1], DATA).map((event) => ({ ...event, at: new Date(START).toISOString() }) as LearnerEvent)
    storage.setItem(STORAGE_KEY, JSON.stringify(placed))
    const a = await openTab(storage, locks)
    const b = await openTab(storage, locks)
    const check = START + 3 * DAY_MS + 60_000
    answer(a, [readEvent('的', 'got', check)])
    await settle()
    answer(b, [readEvent('的', 'got', check + 1000)]) // B's session was started before A answered
    await settle()
    const card = replay(stored(storage)).cards.get(cardKey('read', '的', 'de5'))!
    expect(card.step).toBe(QUICK_CHECK_STEP + 1)
  })
})

describe('a save that fails, then one that works', () => {
  it('keeps the answer that could not be saved and saves it with the next', async () => {
    const storage = memoryStorage()
    const tab = await openTab(storage, memoryLocks())
    storage.failNextSaves(1)
    answer(tab, [readEvent('的', 'got', START)])
    await settle()
    expect(tab.journal.error).toMatch(/could not be saved/)
    expect(answersOf(tab.journal)).toEqual([readEvent('的', 'got', START)])
    answer(tab, [readEvent('了', 'got', START + 1000)])
    await settle()
    expect(tab.journal.error).toBeNull()
    expect(stored(storage)).toEqual([readEvent('的', 'got', START), readEvent('了', 'got', START + 1000)])
    expect(tab.journal.pending).toEqual([])
  })

  it('keeps unsaved answers when another tab\'s log is loaded', async () => {
    const storage = memoryStorage()
    const tab = await openTab(storage, memoryLocks())
    storage.failNextSaves(1)
    answer(tab, [readEvent('的', 'got', START)])
    await settle()
    await tab.saver.refresh()
    expect(answersOf(tab.journal)).toEqual([readEvent('的', 'got', START)])
  })
})

/** A store whose requests finish when the test says so, as a database's do. */
function slowStore(log: StampedEvent[] = [], note: { events: StampedEvent[]; isGone: boolean } | null = null) {
  const waiting: { name: string; finish: (error?: Error) => void }[] = []
  const request = <T>(name: string, work: () => T) =>
    new Promise<T>((resolve, reject) => waiting.push({ name, finish: (error) => (error ? reject(error) : resolve(work())) }))
  const loaded = (events: StampedEvent[]): Loaded => ({
    mode: 'new',
    events: events.map((event, index) => ({ ...event, device: 'A', sequence: index + 1 }) as Loaded['events'][number]),
    next: { device: 'A', sequence: events.length, after: [] },
    problem: null,
  })
  const store = {
    load: () => {
      const read = [...log]
      return request('load', () => loaded(read))
    },
    append: (events: readonly StampedEvent[]) => request('append', () => loaded((log = [...log, ...events]))),
    reset: () => request('reset', () => void (log = [])),
    note: (events: StampedEvent[]) => void (note = events.length > 0 ? { events: [...events], isGone: false } : null),
    noted: () => note,
  } as unknown as ProgressStore
  return { store, waiting, note: () => note, stored: () => log, log: () => log.map((event) => answerIn(event as never)), lose: () => (log = []) }
}

/** A writing tab on a slow store. */
async function openSlowTab(slow = slowStore()) {
  const tab = { journal: null as unknown as Journal }
  const saver = openJournal(slow.store, (journal) => (tab.journal = journal), () => {})
  const claimed = saver.setRole('writer')
  slow.waiting.shift()!.finish()
  await claimed
  return { ...slow, tab, saver }
}

/** The stored and pending answers of a journal, as the learner gave them. */
const parts = ({ events, pending, error }: Journal) => ({ stored: events.map(answerIn), pending: pending.map((event) => answerIn(event as never)), error })

describe('saving in the background', () => {
  const shi = readEvent('是', 'got', START)
  const le = readEvent('了', 'got', START + 1000)

  it('counts an answer at once, and stores answers given during a save exactly once, in order', async () => {
    const { tab, saver, waiting, log } = await openSlowTab()
    expect(answersOf(saver.record([shi as never]))).toEqual([shi])
    expect(answersOf(saver.record([le as never]))).toEqual([shi, le])
    expect(waiting.map(({ name }) => name)).toEqual(['append']) // the second waits for the first
    waiting.shift()!.finish()
    await settle()
    expect(parts(tab.journal)).toMatchObject({ stored: [shi], pending: [le] })
    waiting.shift()!.finish()
    await settle()
    expect(parts(tab.journal)).toMatchObject({ stored: [shi, le], pending: [] })
    expect(log()).toEqual([shi, le])
    expect(waiting).toEqual([])
  })

  it('reads and saves take turns, so an older read never hides a saved answer', async () => {
    const { tab, saver, waiting } = await openSlowTab()
    void saver.refresh()
    saver.record([shi as never])
    void saver.refresh()
    for (const name of ['load', 'append', 'load']) {
      expect(waiting.map((request) => request.name)).toEqual([name])
      waiting.shift()!.finish()
      await settle()
      expect(answersOf(tab.journal)).toEqual([shi])
    }
  })

  it('an answer still waiting to be saved does not survive a reset', async () => {
    const { tab, saver, waiting, log } = await openSlowTab()
    saver.record([shi as never])
    saver.record([le as never])
    const reset = saver.reset()
    while (waiting.length > 0) {
      waiting.shift()!.finish()
      await settle()
    }
    await reset
    expect(log()).toEqual([])
    expect(parts(tab.journal)).toMatchObject({ stored: [], pending: [] })
  })

  it('an answer given while a reset is under way does not survive it', async () => {
    const { tab, saver, waiting, log } = await openSlowTab()
    const reset = saver.reset()
    saver.record([shi as never])
    waiting.shift()!.finish()
    await settle()
    waiting.shift()!.finish() // the log is read again
    await reset
    await settle()
    expect(waiting).toEqual([])
    expect(log()).toEqual([])
    expect(answersOf(tab.journal)).toEqual([])
  })

  it('a tab taking over may not save until it has read the log', async () => {
    const slow = slowStore()
    let journal = null as unknown as Journal
    const saver = openJournal(slow.store, (next) => (journal = next), () => {})
    const reading = saver.setRole('reader')
    slow.waiting.shift()!.finish()
    await reading
    const claimed = saver.setRole('writer')
    expect(journal.role).toBe('reader')
    expect(() => saver.record([shi as never])).toThrow('another tab')
    slow.waiting.shift()!.finish()
    await claimed
    expect(journal.role).toBe('writer')
  })

  it('a refused save waits for the next answer instead of retrying forever', async () => {
    const { tab, saver, waiting } = await openSlowTab()
    saver.record([shi as never])
    waiting.shift()!.finish(new Error('full'))
    await settle()
    expect(parts(tab.journal)).toMatchObject({ stored: [], pending: [shi], error: 'full' })
    expect(waiting).toEqual([])
  })

  it('a refused reset changes nothing; a reset drops stored and pending answers', async () => {
    const { tab, saver, waiting } = await openSlowTab()
    saver.record([shi as never])
    waiting.shift()!.finish()
    await settle()
    saver.record([le as never])
    waiting.shift()!.finish(new Error('full'))
    await settle()
    const refused = saver.reset()
    waiting.shift()!.finish(new Error('blocked'))
    await expect(refused).rejects.toThrow('blocked')
    expect(answersOf(tab.journal)).toEqual([shi, le])
    const reset = saver.reset()
    waiting.shift()!.finish()
    await settle()
    waiting.shift()!.finish()
    await reset
    expect(parts(tab.journal)).toMatchObject({ stored: [], pending: [], error: null })
  })
  it('answers whose history another tab deleted are kept for a download, never saved into the new one', async () => {
    const { tab, saver, waiting, lose } = await openSlowTab()
    saver.record([shi as never])
    waiting.shift()!.finish()
    await settle()
    saver.record([le as never])
    waiting.shift()!.finish(new Error('full'))
    await settle()
    lose()
    void saver.refresh()
    waiting.shift()!.finish()
    await settle()
    expect(tab.journal.isGone).toBe(true)
    expect(parts(tab.journal).pending).toEqual([le])
    void saver.retry()
    await settle()
    expect(waiting).toEqual([])
    void saver.discard()
    waiting.shift()!.finish()
    await settle()
    expect(tab.journal).toMatchObject({ isGone: false, pending: [], events: [] })
  })

  it('an answer is noted as it is given, and a tab closed before it was stored saves it when next opened', async () => {
    const { saver, waiting, note, stored } = await openSlowTab()
    saver.record([shi as never])
    expect(note()!.events.map((event) => answerIn(event as never))).toEqual([shi])
    waiting.shift()!.finish()
    await settle()
    expect(note()).toBeNull()
    saver.record([le as never]) // and the page is closed
    const next = await openSlowTab(slowStore([...stored()], note()))
    expect(parts(next.tab.journal)).toMatchObject({ stored: [shi], pending: [le] })
    next.waiting.shift()!.finish()
    await settle()
    expect(parts(next.tab.journal)).toMatchObject({ stored: [shi, le], pending: [] })
    expect(next.note()).toBeNull()
  })

  it('noted answers of progress that was deleted meanwhile are offered, not saved', async () => {
    const { events } = await (async () => {
      const { saver, note } = await openSlowTab()
      saver.record([le as never])
      return note()!
    })()
    const { tab, waiting, note } = await openSlowTab(slowStore([], { events, isGone: true }))
    expect(tab.journal.isGone).toBe(true)
    expect(parts(tab.journal).pending).toEqual([le])
    expect(waiting).toEqual([])
    expect(note()).toEqual({ events, isGone: true }) // unchanged: the next reload must not take it for the new progress
  })

  it('a skip that cannot be saved is dropped, not left waiting', async () => {
    const { tab, saver, waiting } = await openSlowTab()
    const skipping = saver.recordNow([{ kind: 'skip', word: '不', pinyin: 'bu4' }])
    await settle()
    waiting.shift()!.finish(new Error('full'))
    await expect(skipping).rejects.toThrow('full')
    expect(tab.journal.pending).toEqual([])
  })
})

it.each([true, false])('rejects equal-length replacement before retry (refresh %s)', async (refresh) => {
  const storage = memoryStorage()
  storage.setItem(STORAGE_KEY, JSON.stringify([readEvent('不', 'got', START)]))
  const tab = await openTab(storage, memoryLocks())
  storage.failNextSaves(1)
  answer(tab, [readEvent('不', 'got', START + DAY_MS)])
  await settle()
  const replacement = [readEvent('的', 'got', START)]
  storage.setItem(STORAGE_KEY, JSON.stringify(replacement))
  if (refresh) await tab.saver.refresh()
  await tab.saver.retry()
  expect(stored(storage)).toEqual(replacement)
  expect(tab.journal.isGone).toBe(true)
})

it('a reset also separates two empty legacy histories', async () => {
  const storage = memoryStorage()
  const tab = await openTab(storage, memoryLocks())
  storage.failNextSaves(1)
  answer(tab, [readEvent('的', 'got', START)])
  await settle()
  const other = await openTab(storage, memoryLocks())
  await other.saver.reset()
  await tab.saver.retry()
  expect(tab.journal.isGone).toBe(true)
  expect(stored(storage)).toEqual([])
})
