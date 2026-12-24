// Regression tests for progress lost between tabs or after a failed save.
// Tabs share one Storage and one lock manager, as tabs of one site share
// localStorage and navigator.locks.

import { describe, expect, it } from 'vitest'
import { claimWriter, journalEvents, openJournal, type Journal, type OpenJournal, type Role } from './journal.ts'
import { replay, cardKey, type LearnerEvent } from './learner.ts'
import { placementEvents } from './placement.ts'
import { localStore, type ProgressStore } from './progressStore.ts'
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

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

/** A tab: opens the journal and claims the writer role, as App.tsx does. */
async function openTab(storage: Storage, locks: LockManager) {
  const tab = { role: 'waiting' as Role, journal: null as unknown as Journal, saver: null as unknown as OpenJournal, close: () => {} }
  tab.saver = (await openJournal(localStore(() => storage), (journal) => (tab.journal = journal), (error) => { throw error }))!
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
    tab.saver.record(events)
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
    const kept = [...stored(storage), ...a.journal.pending, ...b.journal.pending]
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
    expect(journalEvents(b.journal)).toEqual([readEvent('的', 'got', START)])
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
    expect(journalEvents(tab.journal)).toEqual([readEvent('的', 'got', START)])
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
    expect(journalEvents(tab.journal)).toEqual([readEvent('的', 'got', START)])
  })
})

/** A store whose requests finish when the test says so, as a database's do. */
function slowStore() {
  let log: LearnerEvent[] = []
  const waiting: { name: string; finish: (error?: Error) => void }[] = []
  const request = <T>(name: string, work: () => T) =>
    new Promise<T>((resolve, reject) => waiting.push({ name, finish: (error) => (error ? reject(error) : resolve(work())) }))
  const store: ProgressStore = {
    load: () => {
      const read = [...log]
      return request('load', () => read)
    },
    append: (events) => request('append', () => (log = [...log, ...events])),
    reset: () => request('reset', () => void (log = [])),
    raw: async () => null,
    watch: () => () => {},
  }
  return { store, waiting, log: () => log }
}

/** A writing tab on a slow store. */
async function openSlowTab() {
  const slow = slowStore()
  const tab = { journal: null as unknown as Journal }
  const opening = openJournal(slow.store, (journal) => (tab.journal = journal), () => {})
  slow.waiting.shift()!.finish()
  const saver = (await opening)!
  const claimed = saver.setRole('writer')
  slow.waiting.shift()!.finish()
  await claimed
  return { ...slow, tab, saver }
}

describe('saving in the background', () => {
  const shi = readEvent('是', 'got', START)
  const le = readEvent('了', 'got', START + 1000)

  it('counts an answer at once, and stores answers given during a save exactly once, in order', async () => {
    const { tab, saver, waiting, log } = await openSlowTab()
    expect(journalEvents(saver.record([shi]))).toEqual([shi])
    expect(journalEvents(saver.record([le]))).toEqual([shi, le])
    expect(waiting.map(({ name }) => name)).toEqual(['append']) // the second waits for the first
    waiting.shift()!.finish()
    await settle()
    expect(tab.journal).toMatchObject({ stored: [shi], pending: [le] })
    waiting.shift()!.finish()
    await settle()
    expect(tab.journal).toMatchObject({ stored: [shi, le], pending: [] })
    expect(log()).toEqual([shi, le])
    expect(waiting).toEqual([])
  })

  it('reads and saves take turns, so an older read never hides a saved answer', async () => {
    const { tab, saver, waiting } = await openSlowTab()
    void saver.refresh()
    saver.record([shi])
    void saver.refresh()
    for (const name of ['load', 'append', 'load']) {
      expect(waiting.map((request) => request.name)).toEqual([name])
      waiting.shift()!.finish()
      await settle()
      expect(journalEvents(tab.journal)).toEqual([shi])
    }
  })

  it('an answer still waiting to be saved does not survive a reset', async () => {
    const { tab, saver, waiting, log } = await openSlowTab()
    saver.record([shi])
    saver.record([le])
    const reset = saver.reset()
    while (waiting.length > 0) {
      waiting.shift()!.finish()
      await settle()
    }
    await reset
    expect(log()).toEqual([])
    expect(tab.journal).toMatchObject({ stored: [], pending: [] })
  })

  it('an answer given while a reset is under way does not survive it', async () => {
    const { tab, saver, waiting, log } = await openSlowTab()
    const reset = saver.reset()
    saver.record([shi])
    waiting.shift()!.finish()
    await reset
    await settle()
    expect(waiting).toEqual([])
    expect(log()).toEqual([])
    expect(journalEvents(tab.journal)).toEqual([])
  })

  it('a tab taking over may not save until it has read the log', async () => {
    const slow = slowStore()
    let journal = null as unknown as Journal
    const opening = openJournal(slow.store, (next) => (journal = next), () => {})
    slow.waiting.shift()!.finish()
    const saver = (await opening)!
    const claimed = saver.setRole('writer')
    expect(journal.role).toBe('waiting')
    expect(() => saver.record([shi])).toThrow('another tab')
    slow.waiting.shift()!.finish()
    await claimed
    expect(journal.role).toBe('writer')
  })

  it('a refused save waits for the next answer instead of retrying forever', async () => {
    const { tab, saver, waiting } = await openSlowTab()
    saver.record([shi])
    waiting.shift()!.finish(new Error('full'))
    await settle()
    expect(tab.journal).toMatchObject({ stored: [], pending: [shi], error: 'full' })
    expect(waiting).toEqual([])
  })

  it('a refused reset changes nothing; a reset drops stored and pending answers', async () => {
    const { tab, saver, waiting } = await openSlowTab()
    saver.record([shi])
    waiting.shift()!.finish()
    await settle()
    saver.record([le])
    waiting.shift()!.finish(new Error('full'))
    await settle()
    const refused = saver.reset()
    waiting.shift()!.finish(new Error('blocked'))
    await expect(refused).rejects.toThrow('blocked')
    expect(journalEvents(tab.journal)).toEqual([shi, le])
    const reset = saver.reset()
    waiting.shift()!.finish()
    await reset
    expect(tab.journal).toMatchObject({ stored: [], pending: [], error: null })
  })
})
