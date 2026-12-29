// Run in real browsers: npm run e2e:store (playwright.store.config.ts).
// Each test has its own browser profile, so its own empty database.

import { expect, test, type Page } from '@playwright/test'

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const lib: any // the modules under test, in the page
declare let store: any // this tab's open store
declare let opened: any // what it held when opened

/** A page of the site, without the app, with the modules loaded and the store open. */
async function tab(page: Page, open = true): Promise<Page> {
  await page.route('**/blank', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>store</title>' }))
  await page.goto('/blank')
  await page.evaluate(async () => {
    const load = (name: string) => import(/* @vite-ignore */ `/src/model/${name}.ts`)
    const [eventStore, events, merge, testing] = await Promise.all(['eventStore', 'events', 'merge', 'testing'].map(load))
    const START = testing.START as number
    const DAY = 24 * 60 * 60 * 1000
    const answer = (word: string, day: number, extra: object = {}) =>
      events.stampEvents([{ kind: 'review', card: 'read', word, pinyin: testing.DATA.words.get(word).pinyin, answer: 'got', first: false, ...extra }], START + day * DAY)[0]
    const dueDay = (log: unknown[], word: string) => {
      const card = [...merge.replayEvents(log, testing.DATA).state.cards].find(([key]: [string]) => key.startsWith(`read|${word}|`))![1]
      return (card.due - START) / DAY
    }
    const reason = (promise: Promise<unknown>) => promise.then(() => 'saved', (error) => error.reason ?? String(error))
    /** Runs a change on the database directly, as damage or another version might. */
    const raw = (change: (transaction: IDBTransaction) => void) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('huiyi')
        request.onsuccess = () => {
          const transaction = request.result.transaction(['events', 'about'], 'readwrite')
          change(transaction)
          transaction.oncomplete = () => (request.result.close(), resolve())
          transaction.onabort = () => reject(transaction.error)
        }
      })
    Object.assign(window, { lib: { ...eventStore, ...events, answer, dueDay, reason, raw } })
  })
  if (open) {
    await page.evaluate(async () => {
      const page = window as any
      page.reloads = 0
      page.store = await lib.openStore(() => page.reloads++)
      page.opened = await page.store.load()
    })
  }
  return page
}

test.describe('saving', () => {
  test('不是 read right and saved twice is stored once: due in 7 days, not 16', async ({ page }) => {
    await tab(page)
    const result = await page.evaluate(async () => {
      const { generation } = opened.about
      await store.save([lib.answer('不是', 0, { first: true })], generation) // due day 3
      const right = lib.answer('不是', 3)
      const first = await store.save([right], generation)
      const again = await store.save([right], generation) // the app thought the first save had failed
      const { events, about } = await store.load()
      const twice = [...events, { ...lib.answer('不是', 3), device: about.device, sequence: 3 }] // what a second copy would do
      return { same: JSON.stringify(first) === JSON.stringify(again), count: events.length, last: about.lastSequence, due: lib.dueDay(events, '不是'), dueIfTwice: lib.dueDay(twice, '不是') }
    })
    expect(result).toEqual({ same: true, count: 2, last: 2, due: 10, dueIfTwice: 19 })
  })

  test('a retry together with new answers adds only the new ones', async ({ page }) => {
    await tab(page)
    const numbers = await page.evaluate(async () => {
      const [one, two, three] = [lib.answer('他', 0), lib.answer('不是', 0), lib.answer('我们', 0)]
      await store.save([one, two], opened.about.generation)
      const saved = await store.save([two, three, three], opened.about.generation)
      return [saved.map((event: any) => event.sequence), (await store.load()).events.map((event: any) => [event.word, event.sequence])]
    })
    expect(numbers).toEqual([[2, 3, 3], [['他', 1], ['不是', 2], ['我们', 3]]])
  })

  test('an ID already stored with different content refuses the whole save', async ({ page }) => {
    await tab(page)
    const result = await page.evaluate(async () => {
      const { generation } = opened.about
      const right = lib.answer('不是', 0)
      await store.save([right], generation)
      const before = JSON.stringify(await store.load())
      const stored = await lib.reason(store.save([lib.answer('他', 1), { ...right, answer: 'missed' }], generation))
      const sameSave = await lib.reason(store.save([{ ...right, id: 'x' }, { ...right, id: 'x', answer: 'missed' }], generation))
      return { stored, sameSave, unchanged: JSON.stringify(await store.load()) === before }
    })
    expect(result).toEqual({ stored: 'conflict', sameSave: 'conflict', unchanged: true })
  })

  test('reports success only once the transaction has completed', async ({ page }) => {
    await tab(page)
    const order = await page.evaluate(async () => {
      const order: string[] = []
      const add = IDBObjectStore.prototype.add
      IDBObjectStore.prototype.add = function (...args: Parameters<typeof add>) {
        const request = add.apply(this, args)
        request.addEventListener('success', () => order.push('written'))
        return request
      }
      const begin = IDBDatabase.prototype.transaction
      IDBDatabase.prototype.transaction = function (...args: Parameters<typeof begin>) {
        const transaction = begin.apply(this, args)
        transaction.addEventListener('complete', () => order.push('completed')) // before the store can listen
        return transaction
      }
      await store.save([lib.answer('不是', 0)], opened.about.generation)
      order.push('reported')
      return order
    })
    expect(order).toEqual(['written', 'completed', 'reported'])
  })

  test('every write succeeds but the transaction does not: reported as failed, nothing stored, and a retry works', async ({ page }) => {
    await tab(page)
    const result = await page.evaluate(async () => {
      const { generation } = opened.about
      const answers = [lib.answer('他', 0), lib.answer('不是', 0)]
      const put = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (...args: Parameters<typeof put>) {
        const request = put.apply(this, args) // the last write: the record about the history
        request.addEventListener('success', () => this.transaction.abort())
        return request
      }
      const failed = await lib.reason(store.save(answers, generation))
      IDBObjectStore.prototype.put = put
      const { events, about } = await store.load()
      const retried = (await store.save(answers, generation)).map((event: any) => event.sequence)
      return { failed, left: events.length, last: about.lastSequence, retried }
    })
    expect(result).toEqual({ failed: 'failed', left: 0, last: 0, retried: [1, 2] })
  })

  test('storage full partway through a save stores none of it', async ({ page }) => {
    await tab(page)
    const result = await page.evaluate(async () => {
      const add = IDBObjectStore.prototype.add
      let writes = 0
      IDBObjectStore.prototype.add = function (...args: Parameters<typeof add>) {
        if (++writes === 2) throw new DOMException('full', 'QuotaExceededError')
        return add.apply(this, args)
      }
      const failed = await store.save([lib.answer('他', 0), lib.answer('不是', 0)], opened.about.generation).catch((error: any) => [error.reason, error.message])
      IDBObjectStore.prototype.add = add
      return { failed, left: (await store.load()).events.length }
    })
    expect(result.failed[0]).toBe('failed')
    expect(result.failed[1]).toContain('QuotaExceededError')
    expect(result.left).toBe(0)
  })

  test('refuses an answer it could not load again', async ({ page }) => {
    await tab(page)
    expect(await page.evaluate(() => lib.reason(store.save([{ ...lib.answer('不是', 0), pinyin: 'bushi' }], opened.about.generation)))).toBe('invalid')
    expect(await page.evaluate(async () => (await store.load()).events.length)).toBe(0)
  })

  test('an answer with no ID is invalid, not something to try again', async ({ page }) => {
    await tab(page)
    expect(await page.evaluate(() => { const { id: _id, ...answer } = lib.answer('不是', 0); return lib.reason(store.save([answer], opened.about.generation)) })).toBe('invalid')
  })

  test('the same answer with its fields in another order is the same answer', async ({ page }) => {
    await tab(page)
    const count = await page.evaluate(async () => {
      const answer = lib.answer('不是', 0)
      await store.save([answer], opened.about.generation)
      await store.save([Object.fromEntries(Object.entries(answer).reverse())], opened.about.generation)
      return (await store.load()).events.length
    })
    expect(count).toBe(1)
  })

  test('changing the list after calling save does not change what is saved', async ({ page }) => {
    await tab(page)
    const words = await page.evaluate(async () => {
      const answers = [lib.answer('不是', 0), lib.answer('他', 0)]
      const saving = store.save(answers, opened.about.generation)
      answers.length = 0
      await saving
      return (await store.load()).events.map((event: any) => event.word)
    })
    expect(words).toEqual(['不是', '他'])
  })
})

test.describe('two tabs', () => {
  test('saving at once lose nothing and use no number twice', async ({ page, context }) => {
    const tabs = [await tab(page), await tab(await context.newPage())]
    await Promise.all(
      tabs.map((each) => each.evaluate(() => Promise.all(Array.from({ length: 40 }, (_, index) => store.save([lib.answer('他', index), lib.answer('不是', index)], opened.about.generation))))),
    )
    for (const each of tabs) {
      const numbers = await each.evaluate(async () => (await store.load()).events.map((event: any) => event.sequence))
      expect(numbers).toEqual(Array.from({ length: 160 }, (_, index) => index + 1))
    }
  })

  test('opening a new database at once share one history', async ({ page, context }) => {
    const tabs = [await tab(page, false), await tab(await context.newPage(), false)]
    const abouts = await Promise.all(tabs.map((each) => each.evaluate(async () => (await (await lib.openStore(() => {})).load()).about)))
    expect(abouts[0]).toEqual(abouts[1])
  })

  test('a late save after a reset in another tab is refused, so old answers do not come back', async ({ page, context }) => {
    await tab(page)
    await page.evaluate(() => store.save([lib.answer('不是', 0)], opened.about.generation))
    const other = await tab(await context.newPage())
    const fresh = await other.evaluate(() => store.reset(opened.about.generation))
    const late = await page.evaluate(async () => [
      await lib.reason(store.save([lib.answer('不是', 3)], opened.about.generation)),
      await lib.reason(store.reset(opened.about.generation)), // confirmed twice: the new history is not cleared
    ])
    expect(late).toEqual(['replaced', 'replaced'])
    const { before, after } = await page.evaluate(async () => ({ before: opened, after: await store.load() }))
    expect(after).toEqual({ events: [], about: fresh })
    expect(after.about).toMatchObject({ lastSequence: 0, replaced: [before.about.generation] })
    expect(after.about.generation).not.toBe(before.about.generation)
    expect(after.about.device).not.toBe(before.about.device)
  })

  test('a tab closes its connection when a newer version upgrades, and says it needs a reload', async ({ page, context }) => {
    await tab(page)
    const saving = page.evaluate(() => lib.reason(store.save([lib.answer('不是', 0)], opened.about.generation)))
    expect(await saving).toBe('saved')
    const newer = await tab(await context.newPage(), false)
    const upgraded = await newer.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const request = indexedDB.open('huiyi', 2)
          request.onblocked = () => reject(new Error('blocked by the old tab'))
          request.onsuccess = () => (request.result.close(), resolve(request.result.version))
        }),
    )
    expect(upgraded).toBe(2)
    expect(await page.evaluate(() => (window as any).reloads)).toBe(1)
    expect(await page.evaluate(() => lib.reason(store.save([lib.answer('他', 1)], opened.about.generation)))).toBe('reload')
    expect(await page.evaluate(() => lib.reason(store.load()))).toBe('reload')
    // The old version cannot open the newer database, but can still offer its contents as a download.
    expect(await newer.evaluate(() => lib.reason(lib.openStore(() => {})))).toBe('newer')
    expect((await newer.evaluate(() => lib.readRaw())).events).toHaveLength(1)
  })
})

test.describe('the database is refused, closed or reset', () => {
  test('refused outright by the browser: a reason, not a bare error', async ({ page }) => {
    await tab(page, false)
    const reasons = await page.evaluate(async () => {
      IDBFactory.prototype.open = () => { throw new DOMException('blocked', 'SecurityError') }
      return [await lib.reason(lib.openStore(() => {})), await lib.reason(lib.readRaw())]
    })
    expect(reasons).toEqual(['failed', 'failed'])
  })

  test('closed by the browser when site data is cleared: says so, not that HUIYI was updated', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'clearing site data from a test needs Chromium')
    await tab(page)
    const client = await context.newCDPSession(page)
    await client.send('Storage.clearDataForOrigin', { origin: new URL(page.url()).origin, storageTypes: 'indexeddb' })
    await page.waitForFunction(() => (window as any).reloads === 1)
    const error = await page.evaluate(() => store.load().catch((error: any) => [error.reason, error.message]))
    expect(error[0]).toBe('closed')
    expect(error[1]).not.toContain('updated')
  })

  test('several resets remember every history they replaced', async ({ page }) => {
    await tab(page)
    const { replaced, generations } = await page.evaluate(async () => {
      const generations = [opened.about.generation]
      for (let index = 0; index < 3; index++) generations.push((await store.reset(generations.at(-1))).generation)
      return { replaced: (await store.load()).about.replaced, generations }
    })
    expect(replaced).toEqual(generations.slice(0, 3))
  })
})

test.describe('loading', () => {
  test('keeps everything after the browser page is closed and opened again', async ({ page, context }) => {
    await tab(page)
    const saved = await page.evaluate(async () => (await store.save([lib.answer('不是', 0, { first: true }), lib.answer('他', 0)], opened.about.generation), store.load()))
    await page.close()
    const reopened = await tab(await context.newPage())
    expect(await reopened.evaluate(() => opened)).toEqual(saved)
  })

  for (const [name, damage, reason] of [
    ['a damaged answer', (transaction: IDBTransaction) => transaction.objectStore('events').put({ id: 'bad', device: 'x', sequence: 1, kind: 'review' }), 'damaged'],
    ['a lost record about the history', (transaction: IDBTransaction) => transaction.objectStore('about').clear(), 'damaged'],
    ['a last number behind the answers', (transaction: IDBTransaction) => { const about = transaction.objectStore('about'); const all = about.getAll(); all.onsuccess = () => about.put({ ...all.result[0], lastSequence: 0 }, 'history') }, 'damaged'],
    ['a lost last answer', (transaction: IDBTransaction) => { const events = transaction.objectStore('events'); const all = events.getAll(); all.onsuccess = () => events.delete(all.result.find((event) => event.sequence === 2).id) }, 'damaged'],
    ['an answer from newer rules', (transaction: IDBTransaction) => { const events = transaction.objectStore('events'); const all = events.getAll(); all.onsuccess = () => events.put({ ...all.result[0], rulesVersion: 99 }) }, 'newer'],
  ] as const) {
    test(`${name} is reported, never overwritten, and can still be read raw`, async ({ page }) => {
      await tab(page)
      await page.evaluate(() => store.save([lib.answer('不是', 0), lib.answer('他', 0)], opened.about.generation))
      await page.evaluate(`lib.raw(${damage.toString()})`)
      const before = await page.evaluate(() => lib.readRaw())
      expect(await page.evaluate(() => lib.reason(store.load()))).toBe(reason)
      expect(await page.evaluate(() => lib.readRaw())).toEqual(before)
      expect(before.events.length).toBeGreaterThan(0)
    })
  }

  test('reading raw does not keep the database open, which would block an upgrade', async ({ page }) => {
    await tab(page)
    const upgraded = await page.evaluate(async () => {
      store.close()
      await lib.readRaw()
      return new Promise((resolve) => {
        const request = indexedDB.open('huiyi', 2)
        // It may wait a moment for the read to end ("blocked"), but not for good.
        request.onsuccess = () => (request.result.close(), resolve(request.result.version))
        setTimeout(() => resolve('still blocked'), 3000)
      })
    })
    expect(upgraded).toBe(2)
  })

  test('reading raw does not create a database', async ({ page }) => {
    await tab(page, false)
    expect(await page.evaluate(() => lib.readRaw())).toBeNull()
    expect(await page.evaluate(async () => (await indexedDB.databases()).length)).toBe(0)
  })

  test('15,000 answers: saving one more and loading all', async ({ page }, info) => {
    await tab(page)
    const times = await page.evaluate(async () => {
      const { generation } = opened.about
      await store.save(Array.from({ length: 15_000 }, (_, index) => lib.answer('他', index / 100)), generation)
      const timed = async (work: () => Promise<unknown>) => {
        const begun = performance.now()
        await work()
        return performance.now() - begun
      }
      const saves: number[] = []
      for (let index = 0; index < 20; index++) saves.push(await timed(() => store.save([lib.answer('不是', 200 + index)], generation)))
      const load = await timed(() => store.load())
      return { save: saves.sort((a, b) => a - b)[10], load, count: (await store.load()).events.length }
    })
    console.log(`${info.project.name}: save ${times.save.toFixed(1)} ms (median), load ${times.load.toFixed(0)} ms`)
    expect(times.count).toBe(15_020)
    expect(times.save).toBeLessThan(200)
    expect(times.load).toBeLessThan(5000)
  })
})

for (const action of ['skip', 'restore', 'reset', 'import']) {
  test('timeout cannot commit a late ' + action, async ({ page }) => {
    await tab(page)
    const result = await page.evaluate(async (action) => {
      const limited = await lib.withTimeLimit(async () => store, 50)()
      const skip = lib.stampEvents([{ kind: 'skip', word: '的', pinyin: 'de5' }], Date.now())
      const generation = opened.about.generation
      await store.save(action === 'restore' ? skip : [lib.answer('的', 1)], generation)
      const before = await store.load()
      // Hold a competing transaction open past the deadline.
      let started!: () => void
      const ready = new Promise<void>((resolve) => { started = resolve })
      const held = lib.raw((tx: IDBTransaction) => {
        const end = performance.now() + 250
        const hold = () => {
          started()
          if (performance.now() < end) tx.objectStore('events').count().onsuccess = hold
        }
        hold()
      })
      await ready
      const restore = lib.stampEvents([{ kind: 'restore', word: '的', pinyin: 'de5', skips: [skip[0].id] }], Date.now())
      const status = await lib.reason(action === 'reset' ? limited.reset(generation)
        : action === 'import' ? limited.importEvents(before, lib.numberEvents(skip, 'other', 0), ['other'], 'replace')
        : limited.save(action === 'skip' ? skip : restore, generation))
      await held
      return [status, JSON.stringify(before) === JSON.stringify(await store.load())]
    }, action)
    expect(result).toEqual(['slow', true])
  })
}

test('report commits are idempotent, preserve grades and invalidate stale destructive plans', async ({ page }) => {
  await tab(page)
  const result = await page.evaluate(async () => {
    const generation = opened.about.generation
    const history = { version: 1, records: [
      { id: 'first', author: 'local', target: { word: '尷尬', pinyin: 'gan1 ga4', sense: 'awkward' }, after: [], value: 'sounds' },
    ] }
    const batch = { generation, revision: undefined, history }
    const old = await store.load()
    await store.saveReports(batch)
    const current = await store.load()
    await store.saveReports(batch)
    const stale = await lib.reason(store.importEvents(old, [], [], 'replace'))
    const staleReset = await lib.reason(store.reset(generation, undefined, old))
    await store.save([lib.answer('不是', 0)], generation)
    const withGrade = await store.load()
    const recopy = await store.replaceAll(withGrade, withGrade.events, null, true)
    const afterCopy = await store.load()
    await store.reset(recopy.generation)
    const late = await lib.reason(store.saveReports(batch))
    return {
      stale, staleReset, late,
      revision: typeof current.about.reports.revision,
      retained: JSON.stringify(current.about.reports) === JSON.stringify(afterCopy.about.reports),
      grades: afterCopy.events.length,
    }
  })
  expect(result).toEqual({ stale: 'conflict', staleReset: 'conflict', late: 'replaced', revision: 'string', retained: true, grades: 1 })
})

test('a timed-out report transaction aborts before a retry stores its stable ID', async ({ page }) => {
  await tab(page)
  const after = await page.evaluate(async () => {
    const { generation } = opened.about
    const limited = await lib.withTimeLimit(async () => store, 50)()
    let busy!: () => void
    const waiting = new Promise<void>((resolve) => { busy = resolve })
    const held = lib.raw((tx: IDBTransaction) => {
      const until = performance.now() + 250
      const hold = () => {
        busy()
        if (performance.now() < until) tx.objectStore('events').count().onsuccess = hold
      }
      hold()
    })
    await waiting
    const batch = { generation, history: { version: 1, records: [
      { id: 'report-1', author: 'writer', target: { word: '行', pinyin: 'xing2', sense: 'walk' }, after: [], value: 'use' },
    ] } }
    const status = await lib.reason(limited.saveReports(batch))
    await held
    const before = await store.load()
    const one = await store.saveReports(batch)
    const again = await store.saveReports(batch)
    return [status, before.about.reports, one.records.length, one.revision === again.revision]
  })
  expect(after).toEqual(['slow', undefined, 1, true])
})
