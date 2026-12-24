// Run in real browsers: npm run e2e:store (playwright.store.config.ts).
// Each test has its own browser profile. "Closing the tab" closes the real
// page at a chosen step and opens a new one on the same storage.

import { expect, test, type BrowserContext, type Page } from '@playwright/test'

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const lib: any // the modules under test and the helpers below, in the page

test.setTimeout(15_000)

const KEY = 'huiyi.events.v1'

/** A page of the site, without the app, with the modules loaded. */
async function tab(context: BrowserContext): Promise<Page> {
  const page = await context.newPage()
  await page.route('**/blank', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>move</title>' }))
  await page.goto('/blank')
  await page.evaluate(async () => {
    const load = (name: string) => import(/* @vite-ignore */ `/src/model/${name}.ts`)
    const [eventStore, events, merge, testing, storage, moving] = await Promise.all(['eventStore', 'events', 'merge', 'testing', 'storage', 'moveProgress'].map(load))
    const { DATA, START, lessonEvent, readEvent } = testing
    const DAY = 24 * 60 * 60 * 1000
    const open = () => eventStore.openStore(() => {})
    const never = () => new Promise(() => {})
    const pause = () => ((window as any).paused = true) && never()
    /** The database opened with some of its calls replaced: { load: 2 } never finishes the second load. */
    const stopping = (at: Record<string, number>, first = false) => async () => {
      const store = await open()
      const calls: Record<string, number> = {}
      return new Proxy(store, {
        // Not every name: a `then` would make the store look like a promise.
        get: (target, name: string) => name in target ? (...args: unknown[]) => {
          calls[name] = (calls[name] ?? 0) + 1
          if (at[name] !== calls[name]) return target[name](...args)
          return first ? pause() : target[name](...args).then(pause)
        } : undefined,
      })
    }
    /** The database opened with the first call of one kind held until `go` is called. */
    const holding = (held: string) => async () => {
      const store = await open()
      const win = window as any
      return new Proxy(store, {
        get: (target, name: string) => name in target ? async (...args: unknown[]) => {
          if (name === held && !win.paused) await new Promise((resolve) => { win.go = resolve; win.paused = true })
          return target[name](...args)
        } : undefined,
      })
    }
    const helpers = {
      START, DAY, DATA, open, stopping, holding, lessonEvent,
      read: (word: string, day: number, first = false, answer = 'got') => readEvent(word, answer, START + day * DAY, first),
      recorded: (word: string, day: number) => events.stampEvents([{ kind: 'review', card: 'read', word, pinyin: DATA.words.get(word).pinyin, answer: 'got', first: false }], START + day * DAY),
      move: (opener = open) => moving.move(localStorage, opener, DATA),
      moveBack: (opener = open) => moving.moveBack(localStorage, opener),
      look: (opener = open) => moving.look(localStorage, opener),
      compare: () => moving.compareCopies(localStorage, open),
      choose: (copies: any, chosen: string, opener = open) => moving.chooseCopy(localStorage, opener, copies, chosen),
      /** The database opened as the app will, with a short limit, and `stopping` or `holding` underneath. */
      limited: (opener: any = open, ms = 300) => eventStore.withTimeLimit(opener, ms),
      /** What an outcome says, without the store. */
      says: ({ place, problem }: any) => ({ place, problem: problem === null ? null : String(problem) }),
      old: () => localStorage.getItem('huiyi.events.v1'),
      /** A new answer on the v1 log, as today's app saves it. */
      answerOld: (word: string, day: number) => storage.appendEvents([readEvent(word, 'got', START + day * DAY)]).length,
      async held() {
        const store = await open()
        const held = await store.load()
        store.close()
        return held
      },
      dueDay: (log: unknown[], word: string) => {
        const card = [...merge.replayEvents(log, DATA).state.cards].find(([key]: [string]) => key.startsWith(`read|${word}|`))![1]
        return Math.round((card.due - START) / DAY)
      },
    }
    Object.assign(window, { lib: { ...eventStore, ...events, ...storage, ...moving, ...helpers } })
  })
  return page
}

/** The learner's v1 log: the lesson for 不, then 不是 read right on days 0 and 3, so due on day 10. Its text out. */
const seed = (page: Page) =>
  page.evaluate(() => {
    lib.saveEvents([lib.lessonEvent(7, 'read_correct'), lib.read('不是', 0.001, true), lib.read('不是', 3.01)])
    return lib.old() as string
  })

const old = (page: Page) => page.evaluate(() => lib.old() as string | null)
const move = (page: Page) => page.evaluate(async () => lib.says(await lib.move()))
const moveBack = (page: Page) => page.evaluate(async () => lib.says(await lib.moveBack()))
const NEW = { place: 'new', problem: null }
const OLD = { place: 'old', problem: null }

/** Moves, then records 不是 in the database. */
const moveAndAnswer = (page: Page, day = 10.1) =>
  page.evaluate(async (day) => {
    const { store, generation } = await lib.move()
    await store.save(lib.recorded('不是', day), generation)
    store.close()
  }, day)

/** Starts something that pauses at a chosen step, then closes the tab there; a new tab out. */
async function closeDuring(page: Page, context: BrowserContext, start: () => void): Promise<Page> {
  await page.evaluate(start)
  await page.waitForFunction(() => (window as any).paused === true)
  await page.close()
  return tab(context)
}

test.describe('moving', () => {
  test('keeps every answer and due date, and the original inside the marker, byte for byte', async ({ context }) => {
    const page = await tab(context)
    const before = await seed(page)
    expect(await move(page)).toEqual(NEW)
    const after = await page.evaluate(async () => {
      const { about, events } = await lib.held()
      return { due: lib.dueDay(events, '不是'), count: events.length, generation: about.generation, original: lib.originalLog(lib.old()) }
    })
    expect(after).toMatchObject({ due: 10, count: 3, original: before })
    expect(await old(page)).toBe(`{"moved":"${after.generation}","log":${before}}`)
    // Older versions refuse the marker, to read or to add to.
    expect(await page.evaluate(() => { try { return lib.answerOld('他', 5) } catch { return 'refused' } })).toBe('refused')
    expect(await move(page)).toEqual(NEW) // found, not moved again
    expect(await page.evaluate(async () => (await lib.held()).events.length)).toBe(3)
  })

  test('the first new answer names the last copied one, so a clock set back cannot put it first', async ({ context }) => {
    const page = await tab(context)
    await seed(page)
    await moveAndAnswer(page, 1) // the clock says day 1; the last copied answer says day 3
    const { after, last, order } = await page.evaluate(async () => {
      const { events, about } = await lib.held()
      const merge = await import(/* @vite-ignore */ '/src/model/merge.ts' as string)
      const answer = events.find((event: any) => event.device === about.device)
      return { after: answer.after, last: about.copied.last, order: merge.replayOrder(events).at(-1).id === answer.id }
    })
    expect(after).toEqual([last])
    expect(order).toBe(true)
  })

  for (const [name, text] of [['no progress', null], ['a reset log', '[]']] as const) {
    test(`${name}: moved as empty, and the first answer is kept`, async ({ context }) => {
      const page = await tab(context)
      if (text) await page.evaluate(() => lib.saveEvents([]))
      expect(await move(page)).toEqual(NEW)
      await moveAndAnswer(page)
      expect(await page.evaluate(async () => (await lib.held()).events.map((event: any) => [event.word, event.after]))).toEqual([['不是', undefined]])
    })
  }

  test('two tabs without Web Locks moving at once end with one history', async ({ context }) => {
    for (const filled of [true, false]) {
      const [one, two] = [await tab(context), await tab(context)]
      await one.evaluate(() => { localStorage.clear(); indexedDB.deleteDatabase('huiyi') })
      if (filled) await seed(one)
      expect(await Promise.all([move(one), move(two)])).toEqual([NEW, NEW])
      const { marker, held } = await one.evaluate(async () => ({ marker: JSON.parse(lib.old()), held: await lib.held() }))
      expect(marker.moved).toBe(held.about.generation)
      expect(held.events).toHaveLength(filled ? 3 : 0)
      await Promise.all([one.close(), two.close()])
    }
  })
})

test.describe('a move that fails leaves the old progress as it was, able to take the next answer', () => {
  /** After a failure: the text unchanged, the next answer saved, and a later try moves all of it. */
  async function carriesOn(page: Page, before: string) {
    expect(await old(page)).toBe(before)
    expect(await page.evaluate(() => lib.answerOld('不是', 10.1))).toBe(JSON.parse(before).length + 1)
    expect(await old(page)).toContain(before.slice(0, -1))
  }

  test('when the check fails (不是 first read twice, by two tabs)', async ({ context }) => {
    const page = await tab(context)
    const before = await page.evaluate(() => {
      lib.saveEvents([lib.lessonEvent(7, 'read_correct'), lib.read('不是', 0.001, true), lib.read('不是', 0.002, true)])
      return lib.old()
    })
    const { place, problems } = await page.evaluate(async () => { const { place, report } = await lib.move(); return { place, problems: report.problems.length } })
    expect(place).toBe('old')
    expect(problems).toBeGreaterThan(0)
    expect(await page.evaluate(async () => (await lib.held()).events.length)).toBe(0)
    await carriesOn(page, before)
  })

  test('when the database is full', async ({ context }) => {
    const page = await tab(context)
    const before = await seed(page)
    const moved = await page.evaluate(async () => {
      const add = IDBObjectStore.prototype.add
      let writes = 0
      IDBObjectStore.prototype.add = function (...args: Parameters<typeof add>) {
        if (++writes === 2) throw new DOMException('full', 'QuotaExceededError')
        return add.apply(this, args)
      }
      const moved = lib.says(await lib.move())
      IDBObjectStore.prototype.add = add
      return moved
    })
    expect(moved.place).toBe('old')
    expect(moved.problem).toContain('QuotaExceededError')
    expect(await page.evaluate(async () => (await lib.held()).events.length)).toBe(0)
    await carriesOn(page, before)
    expect(await move(page)).toEqual(NEW)
    expect(await page.evaluate(async () => (await lib.held()).events.length)).toBe(4)
  })

  test('when the browser refuses to open the database', async ({ context }) => {
    const page = await tab(context)
    const before = await seed(page)
    const moved = await page.evaluate(async () => {
      const open = IDBFactory.prototype.open
      IDBFactory.prototype.open = () => { throw new DOMException('blocked', 'SecurityError') }
      const moved = lib.says(await lib.move())
      IDBFactory.prototype.open = open
      return moved
    })
    expect(moved.place).toBe('old')
    await carriesOn(page, before)
  })

  test('when the marker cannot be written, more than once', async ({ context }) => {
    const page = await tab(context)
    let before = await seed(page)
    for (let time = 0; time < 2; time++) {
      const moved = await page.evaluate(async () => {
        const setItem = Storage.prototype.setItem
        Storage.prototype.setItem = function (key: string, value: string) {
          if (value.startsWith('{')) throw new DOMException('full', 'QuotaExceededError')
          return setItem.call(this, key, value)
        }
        const moved = lib.says(await lib.move())
        Storage.prototype.setItem = setItem
        return moved
      })
      expect(moved.place).toBe('old')
      await carriesOn(page, before)
      before = (await old(page))!
    }
    expect(await move(page)).toEqual(NEW)
    expect(await page.evaluate(async () => (await lib.held()).events.length)).toBe(5)
  })

  test('when local storage is really full: unchanged, and moved once there is room', async ({ context }) => {
    const page = await tab(context)
    const before = await seed(page)
    await page.evaluate(() => {
      let size = 4 * 1024 * 1024
      for (let index = 0; size >= 1; index++) {
        try { localStorage.setItem(`filler${index}`, 'x'.repeat(size)) } catch { size = Math.floor(size / 2) }
      }
    })
    expect((await move(page)).place).toBe('old')
    expect(await old(page)).toBe(before)
    await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('filler')).forEach((key) => localStorage.removeItem(key)))
    await carriesOn(page, before)
    expect(await move(page)).toEqual(NEW)
  })

  test('when the old progress is damaged: nothing is touched', async ({ context }) => {
    const page = await tab(context)
    await page.evaluate((key) => localStorage.setItem(key, '[{"word":"不是'), KEY)
    expect((await move(page)).place).toBe('unreadable')
    expect(await old(page)).toBe('[{"word":"不是')
    expect(await page.evaluate(() => lib.readRaw())).toBeNull()
  })

  test('an answer saved by another tab during the move is not left out', async ({ context }) => {
    const [page, other] = [await tab(context), await tab(context)]
    await seed(page)
    await page.evaluate(() => {
      const win = window as any
      win.result = lib.move(async () => {
        const store = await lib.open()
        let loads = 0
        return new Proxy(store, { get: (target, name: string) => name in target ? async (...args: unknown[]) => {
          if (name === 'load' && ++loads === 2) { win.paused = true; await new Promise((resolve) => (win.go = resolve)) }
          return target[name](...args)
        } : undefined })
      })
    })
    await page.waitForFunction(() => (window as any).paused)
    await other.evaluate(() => lib.answerOld('不是', 10.1))
    expect(await page.evaluate(async () => ((window as any).go(), lib.says(await (window as any).result)))).toEqual(NEW)
    expect(await page.evaluate(async () => (await lib.held()).events.length)).toBe(4)
  })
})

test.describe('a tab closed during the move', () => {
  const STEPS: [string, () => void][] = [
    ['before the copy is written', () => void lib.move(lib.stopping({ replaceAll: 1 }, true))],
    ['after the copy, before the marker', () => void lib.move(lib.stopping({ replaceAll: 1 }))],
    ['after reading the copy back, before the marker', () => void lib.move(lib.stopping({ load: 2 }))],
  ]
  for (const [step, start] of STEPS) {
    test(`${step}: the next try moves everything once, with an answer given in between`, async ({ context }) => {
      const page = await tab(context)
      const before = await seed(page)
      const next = await closeDuring(page, context, start)
      expect(await old(next)).toBe(before)
      await next.evaluate(() => lib.answerOld('不是', 10.1))
      expect(await move(next)).toEqual(NEW)
      const { due, count } = await next.evaluate(async () => { const { events } = await lib.held(); return { due: lib.dueDay(events, '不是'), count: events.length } })
      expect({ due, count }).toEqual({ due: 26, count: 4 }) // read right three times: 3, 7, then 16 days
    })
  }

  test('a reset in between is not undone', async ({ context }) => {
    const page = await tab(context)
    await seed(page)
    const next = await closeDuring(page, context, () => void lib.move(lib.stopping({ load: 2 })))
    await next.evaluate(() => lib.saveEvents([]))
    expect(await move(next)).toEqual(NEW)
    expect(await next.evaluate(async () => (await lib.held()).events.length)).toBe(0)
  })

  test('a reset and new answers in between: only the new ones are moved', async ({ context }) => {
    const page = await tab(context)
    await seed(page)
    const next = await closeDuring(page, context, () => void lib.move(lib.stopping({ load: 2 })))
    await next.evaluate(() => lib.saveEvents([lib.read('他', 5, true)]))
    expect(await move(next)).toEqual(NEW)
    expect(await next.evaluate(async () => (await lib.held()).events.map((event: any) => event.word))).toEqual(['他'])
  })

  test('while 5,000 copies are being written: all or none, and the next try finishes', async ({ context }) => {
    const page = await tab(context)
    await page.evaluate(() => {
      lib.saveEvents(Array.from({ length: 5000 }, (_, index) => lib.read('他', index * 40, index === 0)))
      const add = IDBObjectStore.prototype.add
      let writes = 0
      IDBObjectStore.prototype.add = function (...args: Parameters<typeof add>) {
        const request = add.apply(this, args)
        if (++writes === 5000) (window as any).paused = true
        return request
      }
      void lib.move()
    })
    await page.waitForFunction(() => (window as any).paused === true)
    await page.close()
    const next = await tab(context)
    expect([0, 5000]).toContain(await next.evaluate(async () => (await lib.held()).events.length))
    expect(await move(next)).toEqual(NEW)
    expect(await next.evaluate(async () => (await lib.held()).events.length)).toBe(5000)
  })
})

test.describe('an answer recorded in the new storage is never discarded', () => {
  /** Both copies, to compare before and after. */
  const both = (page: Page) => page.evaluate(async () => ({ old: lib.old(), raw: await lib.readRaw() }))

  test('the marker is gone and the old progress is what was copied: the marker is written again', async ({ context }) => {
    const page = await tab(context)
    const before = await seed(page)
    await moveAndAnswer(page)
    const held = await page.evaluate(() => lib.held())
    await page.evaluate(([key, text]) => localStorage.setItem(key, text), [KEY, before])
    expect(await move(page)).toEqual(NEW)
    expect(await page.evaluate(() => lib.held())).toEqual(held)
    expect(await page.evaluate(() => lib.originalLog(lib.old()))).toBe(before)
  })

  test('a new learner’s marker is gone: the answers are found', async ({ context }) => {
    const page = await tab(context)
    await moveAndAnswer(page)
    await page.evaluate(() => localStorage.clear())
    expect(await move(page)).toEqual(NEW)
    expect(await page.evaluate(async () => (await lib.held()).events.length)).toBe(1)
  })

  for (const [name, change] of [
    ['has one more answer', () => lib.saveEvents([...JSON.parse(lib.originalLog(lib.old())), lib.read('他', 11, true)])],
    ['lost its last answer', () => lib.saveEvents(JSON.parse(lib.originalLog(lib.old())).slice(0, -1))],
    ['was reset', () => lib.saveEvents([])],
    ['is another history', () => lib.saveEvents([lib.read('他', 11, true)])],
    ['is gone', () => localStorage.clear()],
  ] as [string, () => void][]) {
    test(`the marker is gone and the old progress ${name}: stops as unclear, both copies untouched`, async ({ context }) => {
      const page = await tab(context)
      await seed(page)
      await moveAndAnswer(page)
      await page.evaluate(change)
      const before = await both(page)
      expect(before.raw.events).toHaveLength(4)
      expect((await move(page)).place).toBe('unclear')
      expect((await moveBack(page)).place).toBe('unclear')
      expect(await both(page)).toEqual(before)
    })
  }

  test('one recorded between checking the copy and replacing it stops the replacement', async ({ context }) => {
    const [page, other] = [await tab(context), await tab(context)]
    await seed(page)
    const result = await page.evaluate(async () => {
      const store = await lib.open()
      const known = await store.load()
      return { store: void ((window as any).store = store), known }
    })
    await moveAndAnswer(other)
    const reason = await page.evaluate((known) => (window as any).store.replaceAll(known, [], null, false).then(() => 'replaced', (error: any) => error.reason), result.known)
    expect(reason).toBe('conflict')
    // Same generation, and only a new answer: also refused.
    const later = await page.evaluate(async () => {
      const store = (window as any).store
      const known = await store.load()
      await store.save(lib.recorded('他', 12), known.about.generation)
      return store.replaceAll(known, [], null, false).then(() => 'replaced', (error: any) => error.reason)
    })
    expect(later).toBe('conflict')
    expect(await page.evaluate(async () => (await lib.held()).events.length)).toBe(5)
  })

  test('an unfinished copy that has an answer the old progress lost is kept', async ({ context }) => {
    const page = await tab(context)
    await seed(page)
    const next = await closeDuring(page, context, () => void lib.move(lib.stopping({ load: 2 })))
    await next.evaluate(() => lib.saveEvents(JSON.parse(lib.old()).slice(0, -1)))
    const before = await both(next)
    expect((await move(next)).place).toBe('unclear')
    expect(await both(next)).toEqual(before)
  })

  test('the database is lost but the marker is there: unclear, and the original can still be read', async ({ context }) => {
    const page = await tab(context)
    const before = await seed(page)
    await moveAndAnswer(page)
    await page.evaluate(() => new Promise((resolve) => (indexedDB.deleteDatabase('huiyi').onsuccess = resolve)))
    expect((await move(page)).place).toBe('unclear')
    expect(await page.evaluate(() => lib.originalLog(lib.old()))).toBe(before)
  })

  for (const marked of [true, false]) {
    test(`the database is damaged, ${marked ? 'with' : 'without'} the marker: reported, both copies untouched`, async ({ context }) => {
      const page = await tab(context)
      const text = await seed(page)
      await moveAndAnswer(page)
      await page.evaluate(() => new Promise((resolve) => {
        indexedDB.open('huiyi').onsuccess = (event) => {
          const database = (event.target as IDBOpenDBRequest).result
          const transaction = database.transaction('about', 'readwrite')
          transaction.objectStore('about').clear()
          transaction.oncomplete = () => resolve(database.close())
        }
      }))
      if (!marked) await page.evaluate(([key, text]) => localStorage.setItem(key, text), [KEY, text])
      const before = await both(page)
      expect((await move(page)).place).toBe(marked ? 'unreadable' : 'unclear')
      expect((await moveBack(page)).place).toBe(marked ? 'unreadable' : 'unclear')
      expect(await both(page)).toEqual(before)
    })
  }
})

test.describe('one tab moving while another moves back', () => {
  test('finished in between: seen, not reported as unclear', async ({ context }) => {
    const [page, other] = [await tab(context), await tab(context)]
    await seed(page)
    await moveAndAnswer(page)
    await page.evaluate(() => void ((window as any).result = lib.move(lib.holding('load')))) // it has read the marker
    await page.waitForFunction(() => (window as any).paused)
    expect(await moveBack(other)).toEqual(OLD)
    expect(await page.evaluate(async () => ((window as any).go(), lib.says(await (window as any).result)))).toEqual(NEW)
    expect(await page.evaluate(async () => [(await lib.held()).events.length, JSON.parse(lib.originalLog(lib.old())).length])).toEqual([4, 4]) // moved again, marker and all
  })

  test('a longer log moved by another tab in between: seen, not reported as unclear', async ({ context }) => {
    const [page, other] = [await tab(context), await tab(context)]
    await seed(page)
    await page.evaluate(() => void ((window as any).result = lib.move(lib.holding('load')))) // it has read three answers
    await page.waitForFunction(() => (window as any).paused)
    await other.evaluate(() => lib.answerOld('不是', 10.1))
    expect(await move(other)).toEqual(NEW)
    expect(await page.evaluate(async () => ((window as any).go(), lib.says(await (window as any).result)))).toEqual(NEW)
    expect(await page.evaluate(async () => (await lib.held()).events.length)).toBe(4)
  })

  test('tidying up a copy that another tab has just finished moving: that tab’s move stands', async ({ context }) => {
    const [page, other] = [await tab(context), await tab(context)]
    await seed(page)
    await moveAndAnswer(page)
    const tidy = await closeDuring(page, context, () => void lib.moveBack(lib.stopping({ replaceAll: 1 }, true))) // the old format has all four
    await tidy.evaluate(() => void ((window as any).result = lib.moveBack(lib.holding('replaceAll'))))
    await tidy.waitForFunction(() => (window as any).paused)
    await moveAndAnswer(other, 27)
    expect(await tidy.evaluate(async () => ((window as any).go(), lib.says(await (window as any).result)))).toEqual(OLD)
    expect(JSON.parse((await old(tidy))!)).toHaveLength(5)
  })
})

test.describe('deleting progress', () => {
  test('a reset deletes both copies, and the old progress coming back does not undo it', async ({ context }) => {
    const page = await tab(context)
    const before = await seed(page)
    await page.evaluate(async () => {
      const { store } = await lib.move()
      await lib.resetMoved(localStorage, store, (await store.load()).about.generation)
    })
    expect(JSON.parse((await old(page))!).log).toEqual([])
    await page.evaluate(([key, text]) => localStorage.setItem(key, text), [KEY, before]) // as after a crash
    expect(await move(page)).toEqual(NEW)
    expect(await page.evaluate(async () => [(await lib.held()).events.length, lib.originalLog(lib.old())])).toEqual([0, '[]'])
    // With an answer that was never copied, it is not what was deleted.
    await page.evaluate(([key, text]) => (localStorage.setItem(key, text), lib.answerOld('不是', 10.1)), [KEY, before])
    expect((await move(page)).place).toBe('unclear')
  })

  test('closed during a reset: the original is dropped next time', async ({ context }) => {
    const page = await tab(context)
    await seed(page)
    const next = await closeDuring(page, context, () => void (async () => {
      const { store } = await lib.move(lib.stopping({ reset: 1 }))
      await lib.resetMoved(localStorage, store, (await store.load()).about.generation)
    })())
    expect(await move(next)).toEqual(NEW)
    expect(await next.evaluate(async () => [(await lib.held()).events.length, lib.originalLog(lib.old())])).toEqual([0, '[]'])
  })

  test('closed while starting over: the next move finishes it', async ({ context }) => {
    const page = await tab(context)
    await seed(page)
    await moveAndAnswer(page)
    await page.evaluate(() => (lib.saveEvents(JSON.parse(lib.originalLog(lib.old()))), lib.answerOld('他', 11)))
    expect((await move(page)).place).toBe('unclear')
    const next = await closeDuring(page, context, () => void (async () => lib.startOver(localStorage, await lib.stopping({ startOver: 1 })()))())
    expect(await move(next)).toEqual(NEW)
    expect(await next.evaluate(async () => [(await lib.held()).events.length, lib.originalLog(lib.old())])).toEqual([0, '[]'])
  })

  test('starting over works when the progress is damaged or unclear', async ({ context }) => {
    const page = await tab(context)
    await seed(page)
    await moveAndAnswer(page)
    await page.evaluate(() => lib.saveEvents([lib.read('他', 11, true)]))
    expect((await move(page)).place).toBe('unclear')
    await page.evaluate(async () => {
      const store = await lib.open()
      await lib.startOver(localStorage, store)
      store.close()
    })
    expect(await move(page)).toEqual(NEW)
    expect(await page.evaluate(async () => (await lib.held()).events.length)).toBe(0)
    await moveAndAnswer(page)
    expect(await page.evaluate(async () => (await lib.held()).events.length)).toBe(1)
  })
})

test.describe('moving back', () => {
  test('there and back keeps every answer, the old ones unchanged, and they can be moved again', async ({ context }) => {
    const page = await tab(context)
    const before = await seed(page)
    await moveAndAnswer(page)
    const due = await page.evaluate(async () => lib.dueDay((await lib.held()).events, '不是'))
    expect(await moveBack(page)).toEqual(OLD)
    const text = (await old(page))!
    expect(text.startsWith(before.slice(0, -1))).toBe(true)
    expect(JSON.parse(text)).toHaveLength(4)
    expect(await moveBack(page)).toEqual(OLD) // nothing left to do
    expect(await old(page)).toBe(text)
    await page.evaluate(() => lib.answerOld('他', 27))
    expect(await move(page)).toEqual(NEW)
    expect(await page.evaluate(async () => { const { events } = await lib.held(); return [events.length, lib.dueDay(events, '不是')] })).toEqual([5, due])
  })

  for (const [then, finish, place] of [['moving back again', moveBack, OLD], ['moving again', move, NEW]] as const) {
    for (const answered of [false, true]) {
      test(`closed after the old format is saved, before the new copy is removed${answered ? ', then answered on the old one' : ''}: ${then} finishes`, async ({ context }) => {
        const page = await tab(context)
        await seed(page)
        await moveAndAnswer(page)
        const next = await closeDuring(page, context, () => void lib.moveBack(lib.stopping({ replaceAll: 1 }, true)))
        const saved = JSON.parse((await old(next))!)
        expect(saved).toHaveLength(4) // the old format has every answer
        expect(await next.evaluate(async () => (await lib.held()).events.length)).toBe(4) // and the new copy is still there
        if (answered) await next.evaluate(() => lib.answerOld('他', 11))
        const count = answered ? 5 : 4
        expect(await finish(next)).toEqual(place)
        const text = await next.evaluate(() => lib.originalLog(lib.old()) ?? lib.old())
        expect(JSON.parse(text)).toHaveLength(count)
        expect(await next.evaluate(async () => (await lib.held()).events.length)).toBe(count) // all of them, as a copy or moved
      })
    }
  }

  // The browser writes local storage to disk later than the database, so a crash can undo its last change.
  for (const wasReset of [false, true]) {
    test(`the browser crashes and brings the marker back${wasReset ? ', after a reset in the new storage' : ''}: every answer is still in the new storage`, async ({ context }) => {
      const page = await tab(context)
      await seed(page)
      if (wasReset) {
        await page.evaluate(async () => {
          const { store } = await lib.move()
          await lib.resetMoved(localStorage, store, (await store.load()).about.generation)
          store.close()
        })
      }
      await moveAndAnswer(page)
      const marker = (await old(page))!
      expect(await moveBack(page)).toEqual(OLD)
      const text = await old(page)
      const count = JSON.parse(text!).length
      expect(count).toBe(wasReset ? 1 : 4)
      expect(await moveBack(page)).toEqual(OLD) // opened again at once
      await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, marker])
      expect(await move(page)).toEqual(NEW)
      expect(await page.evaluate(async () => (await lib.held()).events.length)).toBe(count)
      await moveAndAnswer(page, 27)
      expect(await moveBack(page)).toEqual(OLD)
      expect(JSON.parse((await old(page))!)).toHaveLength(count + 1)
    })
  }

  test('a tab still using the new storage is refused after moving back: no answer twice, none in two places, no reset', async ({ context }) => {
    const [page, stale] = [await tab(context), await tab(context)]
    await seed(page)
    await stale.evaluate(async () => {
      const win = window as any
      Object.assign(win, await lib.move())
      win.answer = lib.recorded('不是', 10.1)
      await win.store.save(win.answer, win.generation) // saved, but suppose the tab saw an error
    })
    const tries = () => stale.evaluate(async () => {
      const { store, answer, generation } = window as any
      const reason = (promise: Promise<unknown>) => promise.then(() => 'saved', (error) => error.reason)
      return [await reason(store.save(answer, generation)), await reason(store.save(lib.recorded('他', 11), generation)), await reason(store.reset(generation))]
    })
    expect(await moveBack(page)).toEqual(OLD)
    expect(await tries()).toEqual(['replaced', 'replaced', 'replaced'])
    expect(await moveBack(page)).toEqual(OLD)
    expect(JSON.parse((await old(page))!)).toHaveLength(4)
    expect(await move(page)).toEqual(NEW) // and still refused once moved again
    expect(await tries()).toEqual(['replaced', 'replaced', 'replaced'])
    expect(await page.evaluate(async () => (await lib.held()).events.length)).toBe(4)
  })

  test('another tab moves back before the first answer is given: that answer is refused, not saved in the wrong place', async ({ context }) => {
    const [page, other] = [await tab(context), await tab(context)]
    await seed(page)
    await moveAndAnswer(page)
    await page.evaluate(async () => { Object.assign(window, await lib.move()) })
    expect(await moveBack(other)).toEqual(OLD)
    await other.evaluate(() => lib.answerOld('他', 11))
    const saved = await page.evaluate(() => {
      const { store, generation } = window as any
      return store.save(lib.recorded('不是', 12), generation).then(() => 'saved', (error: any) => error.reason)
    })
    expect(saved).toBe('replaced')
    expect(await moveBack(page)).toEqual(OLD)
    expect(JSON.parse((await old(page))!)).toHaveLength(5)
  })

  test('another tab finishes moving back first: both use the old progress', async ({ context }) => {
    const [page, other] = [await tab(context), await tab(context)]
    await seed(page)
    expect(await move(page)).toEqual(NEW)
    for (const each of [page, other]) await each.evaluate(() => { const now = Date.now; Date.now = () => now() + 2 * 60 * 60 * 1000 }) // so the copy's date is renewed first
    await page.evaluate(() => { (window as any).result = lib.moveBack(lib.holding('renewCopy')) })
    await page.waitForFunction(() => (window as any).paused === true)
    expect(await moveBack(other)).toEqual(OLD)
    await other.evaluate(() => lib.answerOld('他', 11))
    const result = await page.evaluate(async () => {
      const win = window as any
      win.go()
      return lib.says(await win.result)
    })
    expect(result).toEqual(OLD)
    expect(JSON.parse((await old(page))!)).toHaveLength(4)
  })

  test('an old copy is not removed just after moving back, so two crashes days apart lose nothing', async ({ context }) => {
    const page = await tab(context)
    await seed(page)
    await moveAndAnswer(page)
    const marker = (await old(page))!
    const crash = (page: Page) => page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, marker])
    const later = (page: Page) => page.evaluate(() => { const now = Date.now; Date.now = () => now() + 48 * 60 * 60 * 1000 })
    expect(await moveBack(page)).toEqual(OLD)
    await crash(page)
    await later(page)
    const next = await closeDuring(page, context, () => void lib.moveBack(lib.stopping({ replaceAll: 1 }, true)))
    await later(next)
    expect(await moveBack(next)).toEqual(OLD)
    await crash(next)
    expect(await move(next)).toEqual(NEW)
    expect(await next.evaluate(async () => (await lib.held()).events.length)).toBe(4)
  })

  test('the copy left in the new storage goes after a day, or once the old progress is reset', async ({ context }) => {
    for (const reset of [false, true]) {
      const page = await tab(context)
      await seed(page)
      await moveAndAnswer(page)
      expect(await moveBack(page)).toEqual(OLD)
      const held = () => page.evaluate(async () => (await lib.held()).events.length)
      expect(await moveBack(page)).toEqual(OLD)
      expect(await held()).toBe(4)
      if (reset) await page.evaluate(() => lib.saveEvents([]))
      else await page.evaluate(() => { const now = Date.now; Date.now = () => now() + 25 * 60 * 60 * 1000 })
      const text = await old(page)
      expect(await moveBack(page)).toEqual(OLD)
      expect(await held()).toBe(0)
      expect(await old(page)).toBe(text)
      await page.close()
    }
  })

  test('closed before the old format is saved: still in the new storage, and the next try finishes', async ({ context }) => {
    const page = await tab(context)
    await seed(page)
    await moveAndAnswer(page)
    const next = await closeDuring(page, context, () => void lib.moveBack(lib.stopping({ load: 1 })))
    expect(await move(next)).toEqual(NEW)
    expect(await moveBack(next)).toEqual(OLD)
    expect(JSON.parse((await old(next))!)).toHaveLength(4)
  })

  test('when the old format does not fit, the progress stays in the new storage', async ({ context }) => {
    const page = await tab(context)
    await seed(page)
    await moveAndAnswer(page)
    const marker = await old(page)
    const moved = await page.evaluate(async () => {
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') }
      const moved = lib.says(await lib.moveBack())
      Storage.prototype.setItem = setItem
      return moved
    })
    expect(moved.place).toBe('new')
    expect(await old(page)).toBe(marker)
    expect(await page.evaluate(async () => (await lib.held()).events.length)).toBe(4)
  })

  test('an answer another tab saves in the new storage meanwhile comes along', async ({ context }) => {
    const [page, other] = [await tab(context), await tab(context)]
    await seed(page)
    await moveAndAnswer(page)
    await page.evaluate(() => void ((window as any).result = lib.moveBack(lib.holding('replaceAll'))))
    await page.waitForFunction(() => (window as any).paused)
    await other.evaluate(async () => {
      const store = await lib.open()
      await store.save(lib.recorded('他', 11), (await store.load()).about.generation)
    })
    expect(await page.evaluate(async () => ((window as any).go(), lib.says(await (window as any).result)))).toEqual(OLD)
    expect(JSON.parse((await old(page))!).map((event: any) => event.word)).toEqual(['不', '不是', '不是', '不是', '他'])
  })

  test('an old version’s answer is not overwritten when another tab changes the new storage too', async ({ context }) => {
    const [page, other] = [await tab(context), await tab(context)]
    await seed(page)
    await moveAndAnswer(page)
    await page.evaluate(() => void ((window as any).result = lib.moveBack(lib.holding('replaceAll'))))
    await page.waitForFunction(() => (window as any).paused)
    await other.evaluate(async () => {
      const store = await lib.open()
      await store.save(lib.recorded('他', 11), (await store.load()).about.generation)
      lib.answerOld('我们', 11.1)
    })
    const both = () => page.evaluate(async () => [lib.old().includes('我们'), JSON.stringify(await lib.held()).includes('他')])
    expect(await page.evaluate(async () => ((window as any).go(), lib.says(await (window as any).result)))).toMatchObject({ place: 'unclear' })
    expect(await both()).toEqual([true, true]) // each copy keeps the answer only it has
  })

  test('progress reset in another tab while moving back does not return', async ({ context }) => {
    const [page, other] = [await tab(context), await tab(context)]
    await seed(page)
    await moveAndAnswer(page)
    await page.evaluate(() => void ((window as any).result = lib.moveBack(lib.holding('replaceAll'))))
    await page.waitForFunction(() => (window as any).paused)
    await other.evaluate(async () => {
      const store = await lib.open()
      await store.reset((await store.load()).about.generation)
    })
    expect(await page.evaluate(async () => ((window as any).go(), lib.says(await (window as any).result)))).toEqual(OLD)
    expect(await old(page)).toBe('[]')
  })

  test('refuses a skipped word, which the old format cannot hold', async ({ context }) => {
    const page = await tab(context)
    await page.evaluate(async () => {
      const { store } = await lib.move()
      const { about } = await store.load()
      await store.save(lib.stampEvents([{ kind: 'skip', word: '不是', pinyin: 'bu4 shi4' }], lib.START), about.generation)
      store.close()
    })
    const marker = await old(page)
    expect((await moveBack(page)).place).toBe('new')
    expect(await old(page)).toBe(marker)
    expect(await page.evaluate(async () => (await lib.held()).events.length)).toBe(1)
  })
})

/** Removes the record about the history, so that the database cannot be read. */
const damage = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => {
    indexedDB.open('huiyi').onsuccess = (event) => {
      const database = (event.target as IDBOpenDBRequest).result
      const transaction = database.transaction('about', 'readwrite')
      transaction.objectStore('about').clear()
      transaction.oncomplete = () => resolve(database.close())
    }
  }))

const setOld = (page: Page, text: string) => page.evaluate(([key, text]) => localStorage.setItem(key, text), [KEY, text])
const words = (page: Page) => page.evaluate(async () => (await lib.held()).events.map((event: any) => event.word).sort())

test.describe('a database that does not answer in time', () => {
  for (const held of ['load', 'replaceAll'] as const) {
    test(`the move never finished (${held}): the old progress is used, and the move does not finish later by itself`, async ({ context }) => {
      const page = await tab(context)
      const before = await seed(page)
      const moved = await page.evaluate(async (held) => lib.says(await lib.move(lib.limited(lib.holding(held)))), held)
      expect(moved).toEqual({ place: 'old', problem: 'The browser did not answer in time.' })
      expect(await old(page)).toBe(before)
      await page.evaluate(() => lib.answerOld('不是', 10.1))
      const text = await old(page)
      await page.evaluate(async () => { (window as any).go(); await new Promise((resolve) => setTimeout(resolve, 300)) }) // the database answers after all
      expect(await old(page)).toBe(text)
      expect(await move(page)).toEqual(NEW)
      expect(await words(page)).toEqual(['不', '不是', '不是', '不是'])
    })
  }

  test('opening it never finishes: the old progress is used, and a late database is closed', async ({ context }) => {
    const page = await tab(context)
    const before = await seed(page)
    const { moved, closed } = await page.evaluate(async () => {
      let answer: (store: unknown) => void = () => {}
      const moved = lib.says(await lib.move(lib.limited(() => new Promise((resolve) => (answer = resolve)))))
      let closed = false
      answer({ close: () => (closed = true) })
      await new Promise((resolve) => setTimeout(resolve))
      return { moved, closed }
    })
    expect(moved.place).toBe('old')
    expect(closed).toBe(true)
    expect(await old(page)).toBe(before)
  })

  test('already moved, with answers given since: never the original in the marker, and trying again finds them all', async ({ context }) => {
    const page = await tab(context)
    await seed(page)
    await moveAndAnswer(page)
    const marker = await old(page)
    for (const run of ['move', 'moveBack', 'look']) {
      const places = await page.evaluate(async (run) => [
        await lib[run](lib.limited(() => new Promise(() => {}))),
        await lib[run](lib.limited(lib.stopping({ load: 1 }, true))),
        await lib[run](async () => { throw new lib.StoreError('failed', 'blocked') }),
      ].map(({ place }: any) => place), run)
      expect(places).toEqual(['unreachable', 'unreachable', 'unreachable'])
      expect(await old(page)).toBe(marker)
    }
    expect(await move(page)).toEqual(NEW)
    expect(await words(page)).toEqual(['不', '不是', '不是', '不是'])
  })

  test('another tab finishes the move while this one waits: not the old progress', async ({ context }) => {
    const [page, other] = [await tab(context), await tab(context)]
    await seed(page)
    await page.evaluate(() => { (window as any).result = lib.move(lib.limited(lib.stopping({ load: 1 }, true), 1500)) })
    await page.waitForFunction(() => (window as any).paused === true)
    await moveAndAnswer(other)
    expect((await page.evaluate(async () => lib.says(await (window as any).result))).place).toBe('new')
  })

  test('a save that seemed to fail and finishes later is stored once', async ({ context }) => {
    const page = await tab(context)
    await seed(page)
    const { first, count } = await page.evaluate(async () => {
      const { store, generation } = await lib.move(lib.limited(lib.holding('save')))
      const answer = lib.recorded('不是', 10.1)
      const first = await store.save(answer, generation).then(() => 'saved', (error: any) => error.reason)
      await store.save(answer, generation) // with the next answer, or by itself
      ;(window as any).go()
      await new Promise((resolve) => setTimeout(resolve, 300))
      return { first, count: (await lib.held()).events.length }
    })
    expect(first).toBe('slow')
    expect(count).toBe(4)
  })
})

test('looking says where the progress is, and moves nothing', async ({ context }) => {
  const page = await tab(context)
  const before = await seed(page)
  const look = () => page.evaluate(async () => { const { place, store, generation } = await lib.look(); return [place, store ? (await store.load()).about.generation === generation : null] })
  expect(await look()).toEqual(['old', null])
  expect(await old(page)).toBe(before)
  expect(await words(page)).toEqual([])
  await moveAndAnswer(page)
  const marker = await old(page)
  expect(await look()).toEqual(['new', true])
  expect(await old(page)).toBe(marker)
})

test.describe('choosing a copy', () => {
  /** Unclear: the database has 不是 read on day 10, the old log 他 and 她 on days 11 and 12. */
  async function apart(page: Page) {
    const before = await seed(page)
    await moveAndAnswer(page)
    await setOld(page, before)
    await page.evaluate(() => { lib.answerOld('他', 11); lib.answerOld('她', 12) })
    expect((await move(page)).place).toBe('unclear')
  }
  const compare = (page: Page) => page.evaluate(() => lib.compare())
  const both = (page: Page) => page.evaluate(async () => ({ old: lib.old(), raw: await lib.readRaw() }))
  const choose = (page: Page, chosen: string) => page.evaluate(async (chosen) => lib.choose(await lib.compare(), chosen), chosen)
  /** The learner goes on: moved, and the next answer is kept with the rest. */
  async function goesOn(page: Page, expected: string[]) {
    expect(await move(page)).toEqual(NEW)
    await moveAndAnswer(page, 20)
    expect(await words(page)).toEqual([...expected, '不是'].sort())
    expect(await move(page)).toEqual(NEW)
  }
  const OLD_WORDS = ['不', '不是', '不是', '他', '她']
  const NEW_WORDS = ['不', '不是', '不是', '不是']

  test('says what each copy has and how many answers only it has, and changes nothing', async ({ context }) => {
    const page = await tab(context)
    await apart(page)
    const before = await both(page)
    const copies = await compare(page)
    expect(copies.old).toMatchObject({ answers: 5, onlyHere: 2, usable: true, last: { word: '她' }, text: before.old })
    expect(copies.new).toMatchObject({ answers: 4, onlyHere: 1, usable: true, last: { word: '不是' } })
    expect(JSON.parse(copies.new.text).events).toHaveLength(4)
    expect(copies).toMatchObject({ suggested: null, isOriginal: false })
    expect(await both(page)).toEqual(before)
  })

  for (const [chosen, expected] of [['old', OLD_WORDS], ['new', NEW_WORDS]] as const) {
    test(`the ${chosen} copy: practice goes on with it, and a browser crash cannot bring the other back in its place`, async ({ context }) => {
      const page = await tab(context)
      await apart(page)
      const entry = (await old(page))!
      await choose(page, chosen)
      expect(await move(page)).toEqual(NEW)
      expect(await words(page)).toEqual([...expected].sort())
      await setOld(page, entry) // local storage as before the choice
      const { place } = await move(page)
      if (place === 'unclear') await choose(page, chosen)
      await goesOn(page, [...expected])
    })

    test(`the ${chosen} copy, with the tab closed on the way: chosen, or both still there`, async ({ context }) => {
      for (const [first, step] of [[true, chosen === 'old' ? 'adopt' : 'raw'], [false, chosen === 'old' ? 'adopt' : 'raw']] as const) {
        const page = await tab(context)
        await page.evaluate(() => { localStorage.clear(); return new Promise((resolve) => (indexedDB.deleteDatabase('huiyi').onsuccess = resolve)) })
        await apart(page)
        const before = await both(page)
        await page.evaluate(async ([chosen, step, first]: any) => { const copies = await lib.compare(); void lib.choose(copies, chosen, lib.stopping({ [step]: 1 }, first)) }, [chosen, step, first])
        await page.waitForFunction(() => (window as any).paused === true)
        await page.close()
        const next = await tab(context)
        if ((await move(next)).place === 'unclear') {
          expect(await both(next)).toEqual(before)
          await choose(next, chosen)
        }
        await goesOn(next, [...expected])
        await next.close()
      }
    })
  }

  test('counts answers, not events: a lesson and its “new word” mark are one', async ({ context }) => {
    const page = await tab(context)
    const before = await seed(page)
    await moveAndAnswer(page)
    await setOld(page, before)
    await page.evaluate(() => {
      const { at, word, pinyin } = lib.read('他', 11)
      lib.appendEvents([lib.read('他', 11), { at, kind: 'vocab', word, pinyin, answer: 'new' }])
    })
    expect(await compare(page)).toMatchObject({ suggested: null, old: { answers: 4, onlyHere: 1, last: { word: '他' } }, new: { answers: 4, onlyHere: 1 } })
  })

  test('after choosing the old copy, a crash that brings back the marker of the other finds the chosen one', async ({ context }) => {
    const page = await tab(context)
    const before = await seed(page)
    await moveAndAnswer(page)
    const marker = (await old(page))!
    await setOld(page, before)
    await page.evaluate(() => lib.answerOld('他', 11))
    await choose(page, 'old')
    await setOld(page, marker)
    await goesOn(page, ['不', '不是', '不是', '他'])
  })

  test('a copy that changed since it was shown: nothing is deleted', async ({ context }) => {
    const page = await tab(context)
    await apart(page)
    const refused = (change: string, chosen: string) => page.evaluate(async ([change, chosen]) => {
      const copies = await lib.compare()
      if (change === 'old') lib.answerOld('他', 13)
      else {
        const store = await lib.open()
        await store.save(lib.recorded('他', 13), (await store.load()).about.generation)
        store.close()
      }
      const before = JSON.stringify([lib.old(), await lib.readRaw()])
      const reason = await lib.choose(copies, chosen).then(() => 'chosen', (error: any) => error.reason)
      return [reason, JSON.stringify([lib.old(), await lib.readRaw()]) === before]
    }, [change, chosen])
    for (const change of ['old', 'new']) for (const chosen of ['old', 'new']) expect(await refused(change, chosen)).toEqual(['conflict', true])
  })

  test('a crash brought back a shorter old log: the new copy has everything, and is suggested', async ({ context }) => {
    const page = await tab(context)
    await seed(page)
    await moveAndAnswer(page)
    await page.evaluate(() => lib.saveEvents([lib.lessonEvent(7, 'read_correct'), lib.read('不是', 0.001, true)]))
    expect((await move(page)).place).toBe('unclear')
    expect(await compare(page)).toMatchObject({ suggested: 'new', old: { answers: 2, onlyHere: 0 }, new: { answers: 4, onlyHere: 2 } })
  })

  test('the database is lost: the original can be used', async ({ context }) => {
    const page = await tab(context)
    await seed(page)
    await moveAndAnswer(page)
    await page.evaluate(() => new Promise((resolve) => (indexedDB.deleteDatabase('huiyi').onsuccess = resolve)))
    expect((await move(page)).place).toBe('unclear')
    expect(await compare(page)).toMatchObject({ suggested: 'old', isOriginal: true, old: { answers: 3 }, new: { answers: 0, usable: false } })
    await choose(page, 'old')
    await goesOn(page, ['不', '不是', '不是'])
  })

  for (const marked of [true, false]) {
    test(`the database is damaged, ${marked ? 'with' : 'without'} the marker: the old copy can be used, after saying that what is lost cannot be counted`, async ({ context }) => {
      const page = await tab(context)
      const before = await seed(page)
      await moveAndAnswer(page)
      await damage(page)
      if (!marked) await setOld(page, before)
      const copies = await compare(page)
      expect(copies).toMatchObject({ suggested: null, isOriginal: marked, old: { answers: 3, onlyHere: null, usable: true }, new: { answers: null, onlyHere: null, usable: false } })
      expect(JSON.parse(copies.new.text).events).toHaveLength(4) // still in the download
      expect(await page.evaluate(async () => lib.choose(await lib.compare(), 'new').then(() => 'chosen', () => 'refused'))).toBe('refused')
      await choose(page, 'old')
      await goesOn(page, ['不', '不是', '不是'])
    })
  }

  test('the old progress is damaged: the new copy can be used', async ({ context }) => {
    const page = await tab(context)
    await seed(page)
    await moveAndAnswer(page)
    await setOld(page, '[{"word":"不是')
    expect((await move(page)).place).toBe('unreadable')
    expect(await compare(page)).toMatchObject({ suggested: null, old: { answers: null, usable: false, text: '[{"word":"不是' }, new: { answers: 4, onlyHere: null, usable: true } })
    await choose(page, 'new')
    await goesOn(page, NEW_WORDS)
  })

  test('a log deleted by a reset came back and is chosen: it is no longer treated as deleted', async ({ context }) => {
    const page = await tab(context)
    const before = await seed(page)
    await page.evaluate(async () => {
      const { store, generation } = await lib.move()
      await lib.resetMoved(localStorage, store, generation)
      await store.save(lib.recorded('他', 11), (await store.load()).about.generation)
      store.close()
    })
    await setOld(page, before)
    await page.evaluate(() => lib.answerOld('她', 12))
    expect((await move(page)).place).toBe('unclear')
    await choose(page, 'old')
    await page.evaluate(() => lib.answerOld('他', 13)) // the tab closed there, and an old version went on
    await goesOn(page, ['不', '不是', '不是', '她', '他'])
  })

  test('not offered when it is clear, when the database does not answer or when it is from a newer version', async ({ context }) => {
    const page = await tab(context)
    await seed(page)
    expect(await compare(page)).toBeNull()
    await moveAndAnswer(page)
    expect(await compare(page)).toBeNull()
    const reasons = async () => page.evaluate(async () => {
      const reason = (opener: unknown) => lib.compareCopies(localStorage, opener).then(() => 'compared', (error: any) => error.reason)
      const slow = await reason(lib.limited(lib.stopping({ raw: 1 }, true)))
      const database = await new Promise<IDBDatabase>((resolve) => { const request = indexedDB.open('huiyi'); request.onsuccess = () => resolve(request.result) })
      const table = database.transaction('events', 'readwrite').objectStore('events')
      const [event] = await new Promise<any[]>((resolve) => { const request = table.getAll(); request.onsuccess = () => resolve(request.result) })
      await new Promise((resolve) => (table.put({ ...event, rulesVersion: 99 }).onsuccess = resolve))
      database.close()
      return [slow, await reason(lib.open)]
    })
    expect(await reasons()).toEqual(['slow', 'newer'])
    await damage(page) // newer, and its record cannot be read either
    expect(await reasons()).toEqual(['slow', 'newer'])
  })
})
