// The v1 log behind the storage interface. What is written must stay exactly
// what earlier versions wrote.

import { describe, expect, it } from 'vitest'
import type { LearnerEvent } from './learner.ts'
import { localStore } from './progressStore.ts'
import { memoryStorage } from './testing.ts'

const KEY = 'huiyi.events.v1'
const LESSON = '{"kind":"lesson","lesson":7,"word":"不","pinyin":"bu4","readings":["不|bu4"],"recognition":"not_yet","at":"2026-12-18T09:14:03.000Z"}'
const READ = '{"kind":"review","card":"read","word":"不是","pinyin":"bu4 shi4","answer":"got","first":true,"at":"2026-12-18T09:14:20.000Z"}'
const parse = (text: string) => JSON.parse(text) as LearnerEvent

describe('the v1 log', () => {
  it('is written byte for byte as before, before the call returns', () => {
    const storage = memoryStorage()
    const store = localStore(() => storage)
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
    expect(await store.load()).toEqual([])
    expect(await store.raw()).toBeNull()
    expect(storage.length).toBe(0)
  })

  it('that is damaged is refused, left as it is and available exactly as stored', async () => {
    const storage = memoryStorage()
    const damaged = `[${LESSON},{"kind":"review","word":"不`
    storage.setItem(KEY, damaged)
    const store = localStore(() => storage)
    await expect(store.load()).rejects.toThrow()
    await expect(store.append([parse(READ)])).rejects.toThrow()
    expect(await store.raw()).toBe(damaged)
    expect(storage.getItem(KEY)).toBe(damaged)
  })

  it('in blocked storage is an error to load, and nothing to download', async () => {
    const store = localStore(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    await expect(store.load()).rejects.toThrow('blocked')
    expect(await store.raw()).toBeNull()
  })
})
