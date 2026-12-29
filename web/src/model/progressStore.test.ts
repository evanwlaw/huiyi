// The v1 log behind the storage interface. What is written must stay exactly
// what earlier versions wrote.

import { describe, expect, it } from 'vitest'
import type { LearnerEvent } from './learner.ts'
import { appStore } from './progressStore.ts'
import { DATA, memoryStorage } from './testing.ts'
import { answerIn } from './moveProgress.ts'
import type { StampedEvent } from './events.ts'

const localStore = (storage: () => Storage) => appStore({ data: DATA, storage, supported: () => false })

const KEY = 'huiyi.events.v1'
const LESSON = '{"kind":"lesson","lesson":7,"word":"不","pinyin":"bu4","readings":["不|bu4"],"recognition":"not_yet","at":"2026-12-18T09:14:03.000Z"}'
const READ = '{"kind":"review","card":"read","word":"不是","pinyin":"bu4 shi4","answer":"got","first":true,"at":"2026-12-18T09:14:20.000Z"}'
/** An answer as the app stamps it: with fields the v1 log must not get. */
const parse = (text: string) => ({ id: 'x-1', localDate: '2026-12-18', rulesVersion: 1, ...(JSON.parse(text) as LearnerEvent) }) as StampedEvent

describe('the v1 log', () => {
  it('is written byte for byte as before, before the call returns', async () => {
    const storage = memoryStorage()
    const store = localStore(() => storage)
    await store.load('writer')
    void store.append([parse(LESSON)])
    expect(storage.getItem(KEY)).toBe(`[${LESSON}]`) // nothing awaited: a tab closing now loses nothing
    void store.append([parse(READ)])
    expect(storage.getItem(KEY)).toBe(`[${LESSON},${READ}]`)
    void store.reset()
    expect(storage.getItem(KEY)).toBe('[]')
  })

  it('is not written by reading it', async () => {
    const storage = memoryStorage()
    const store = localStore(() => storage)
    expect((await store.load('writer')).events.map(answerIn)).toEqual([])
    expect(store.raw()).toBeNull()
    expect(storage.length).toBe(0)
  })

  it('that is damaged is refused, left as it is and available exactly as stored', async () => {
    const storage = memoryStorage()
    const damaged = `[${LESSON},{"kind":"review","word":"不`
    storage.setItem(KEY, damaged)
    const store = localStore(() => storage)
    await expect(store.load('writer')).rejects.toThrow()
    await expect(store.append([parse(READ)])).rejects.toThrow()
    expect(store.raw()).toBe(damaged)
    expect(storage.getItem(KEY)).toBe(damaged)
  })

  it('in blocked storage is an error to load, and nothing to download', async () => {
    const store = localStore(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    await expect(store.load('writer')).rejects.toThrow('blocked')
    expect(store.raw()).toBeNull()
  })
})

it('keeps the current event order when a report succeeds', async () => {
  const { newHistory } = await import('./eventStore.ts')
  const { numberEvents } = await import('./events.ts')
  const storage = memoryStorage()
  const about = newHistory([])
  storage.setItem(KEY, JSON.stringify({ moved: about.generation, log: [] }))
  const first = numberEvents([{ ...parse(LESSON), id: 'first' }], 'zzzz', 0)
  const second = numberEvents([{ ...parse(READ), id: 'second' }], about.device, 0)
  const report = { id: 'speech', author: 'local', target: { word: '不', pinyin: 'bu4', sense: 'negation' }, after: [], value: 'use' }
  const reports = { version: 1 as const, revision: 'r1', records: [report] }
  const open = async () => ({
    close() {},
    load: async () => ({ about, events: first }),
    save: async () => second,
    saveReports: async () => reports,
  } as unknown as import('./eventStore.ts').EventStore)
  const store = appStore({ data: DATA, storage: () => storage, open, supported: () => true })
  await store.load('reader')
  const before = await store.append([])
  const after = await store.appendReports({ generation: about.generation, revision: undefined, history: { version: 1, records: [report] } })
  expect(after.events).toEqual(before.events)
  expect(after.reportContext?.history?.records).toEqual([report])
})

it('a legacy-only reset does not discard a report crash note it cannot use', async () => {
  const storage = memoryStorage()
  const store = localStore(() => storage)
  await store.load('writer')
  const pendingReports = { generation: 'new-history', history: { version: 1, records: [{ id: 'recover-me' }] } }
  storage.setItem('huiyi.unsaved.v1', JSON.stringify({ generation: 'new-history', events: [], pendingReports }))
  await store.reset()
  expect(JSON.parse(storage.getItem('huiyi.unsaved.v1')!).pendingReports).toEqual(pendingReports)
})
