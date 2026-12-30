// What the app saved, read from the browser's storage as it is.

import type { Page } from '@playwright/test'

export const KEY = 'huiyi.events.v1'

export interface SavedEvent {
  id: string
  device: string
  sequence: number
  kind: string
  word: string
  answer?: string
  recognition?: string
  first?: boolean
  primed?: boolean
  at: string
}

/** Every event in the database, the moved ones first, in the order they were saved. */
export function savedEvents(page: Page): Promise<SavedEvent[]> {
  return page.evaluate(async () => {
    const wait = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const opening = indexedDB.open('huiyi')
    let isNew = false // the app has not made it yet: leave that to the app
    opening.onupgradeneeded = () => {
      isNew = true
      opening.transaction!.abort()
    }
    const database = await wait(opening).catch((error) => {
      if (isNew) return null
      throw error
    })
    if (!database) return []
    try {
      const events = await wait(database.transaction('events').objectStore('events').getAll())
      const old = (event: { device: string }) => (event.device.startsWith('v1-') ? 0 : 1)
      return events.sort((a, b) => old(a) - old(b) || a.sequence - b.sequence)
    } finally {
      database.close()
    }
  })
}

/** Makes every save to the database fail, as when storage is full, or work again. */
export const failSaves = (page: Page, fail: boolean) =>
  page.evaluate((fail) => {
    const holder = window as unknown as { realTransaction?: typeof IDBDatabase.prototype.transaction }
    const real = (holder.realTransaction ??= IDBDatabase.prototype.transaction)
    IDBDatabase.prototype.transaction = fail
      ? function (this: IDBDatabase, names, mode, options) {
          if (mode === 'readwrite') throw new DOMException('quota', 'QuotaExceededError')
          return real.call(this, names, mode, options)
        }
      : real
  }, fail)

/** From the next page load on, the database never answers while the local storage key `test.hang` is set. */
export const allowHanging = (page: Page) =>
  page.addInitScript(() => {
    if (localStorage.getItem('test.hang') === null) return
    IDBFactory.prototype.open = () => ({}) as IDBOpenDBRequest
  })

/** The pronunciation cues kept for this browser (previewExposure.ts) and when each was made, without their learner history. */
export const cueRecord = (page: Page) =>
  page.evaluate(() => Object.entries(localStorage)
    .filter(([name]) => name.startsWith('huiyi.cue.'))
    .map(([name, time]): [string, number] => [name.slice(name.indexOf('/') + 1), Number(time)]))

export const cueKeys = async (page: Page) => (await cueRecord(page)).map(([key]) => key)

/** Forgets every stored cue, as when the browser's storage is cleared. */
export const clearCues = (page: Page) =>
  page.evaluate(() => {
    for (const store of [localStorage, sessionStorage]) {
      Object.keys(store).filter(name => /^huiyi\.(tab)?cue\./.test(name)).forEach(name => store.removeItem(name))
    }
  })
