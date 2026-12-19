// Regression tests for progress lost between tabs or after a failed save.
// Tabs share one Storage and one lock manager, as tabs of one site share
// localStorage and navigator.locks.

import { describe, expect, it } from 'vitest'
import { claimWriter, journalEvents, openJournal, record, refresh, type Journal, type Role } from './journal.ts'
import { replay, cardKey, type LearnerEvent } from './learner.ts'
import { placementEvents } from './placement.ts'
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

/** A tab: claims the writer role and opens the journal, as App.tsx does. */
async function openTab(storage: Storage, locks: LockManager) {
  const tab = { role: 'waiting' as Role, journal: null as unknown as Journal, close: () => {} }
  tab.close = claimWriter(locks, (role) => {
    tab.role = role
    if (tab.journal) tab.journal = { ...refresh(tab.journal, storage), role }
  })
  await settle()
  tab.journal = openJournal(storage, tab.role)
  return tab
}

/** Saves new events from a tab; false if the tab may not save them (its answer was not taken). */
function answer(tab: Awaited<ReturnType<typeof openTab>>, events: LearnerEvent[], storage: Storage): boolean {
  try {
    tab.journal = record(tab.journal, events, storage)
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
    storage.afterRead = () => (tookLe = answer(b, [le], storage)) // B answers while A is saving
    const tookDe = answer(a, [de], storage)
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
    answer(a, [readEvent('的', 'got', START)], storage)
    a.close()
    await settle()
    expect(b.role).toBe('writer')
    expect(journalEvents(b.journal)).toEqual([readEvent('的', 'got', START)])
    expect(answer(b, [readEvent('了', 'got', START + 1000)], storage)).toBe(true)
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
    answer(a, [readEvent('的', 'got', check)], storage)
    answer(b, [readEvent('的', 'got', check + 1000)], storage) // B's session was started before A answered
    const card = replay(stored(storage)).cards.get(cardKey('read', '的', 'de5'))!
    expect(card.step).toBe(QUICK_CHECK_STEP + 1)
  })
})

describe('a save that fails, then one that works', () => {
  it('keeps the answer that could not be saved and saves it with the next', async () => {
    const storage = memoryStorage()
    const tab = await openTab(storage, memoryLocks())
    storage.failNextSaves(1)
    answer(tab, [readEvent('的', 'got', START)], storage)
    expect(tab.journal.error).toMatch(/could not be saved/)
    expect(journalEvents(tab.journal)).toEqual([readEvent('的', 'got', START)])
    answer(tab, [readEvent('了', 'got', START + 1000)], storage)
    expect(tab.journal.error).toBeNull()
    expect(stored(storage)).toEqual([readEvent('的', 'got', START), readEvent('了', 'got', START + 1000)])
    expect(tab.journal.pending).toEqual([])
  })

  it('keeps unsaved answers when another tab\'s log is loaded', async () => {
    const storage = memoryStorage()
    const tab = await openTab(storage, memoryLocks())
    storage.failNextSaves(1)
    answer(tab, [readEvent('的', 'got', START)], storage)
    tab.journal = refresh(tab.journal, storage)
    expect(journalEvents(tab.journal)).toEqual([readEvent('的', 'got', START)])
  })
})
