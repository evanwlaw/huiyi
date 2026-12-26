// Run in real browsers: npm run e2e:store (playwright.store.config.ts).
// The app's view of the storage (progressStore.ts): saves that meet a closed
// or changed database, and imports.

import { expect, test, type BrowserContext, type Page } from '@playwright/test'

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const lib: any

test.setTimeout(20_000)

/** A page of the site, without the app, with the modules loaded. */
async function tab(context: BrowserContext): Promise<Page> {
  const page = await context.newPage()
  await page.route('**/blank', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>store</title>' }))
  await page.goto('/blank')
  await page.evaluate(async () => {
    const load = (name: string) => import(/* @vite-ignore */ `/src/model/${name}.ts`)
    const [eventStore, events, merge, testing, stores, transfer, journals] = await Promise.all(['eventStore', 'events', 'merge', 'testing', 'progressStore', 'transfer', 'journal'].map(load))
    const { DATA, START, lessonEvent, readEvent } = testing
    const DAY = 86_400_000
    const helpers = {
      transfer,
      /** The app's journal as the writing tab, on a store; its latest state, or the error that keeps it from loading. */
      journal: async (store: any) => {
        const tab: any = { journal: null, error: null }
        tab.saver = journals.openJournal(store, (next: any) => (tab.journal = next), (error: any) => (tab.error = error))
        await tab.saver.setRole('writer')
        return tab
      },
      open: () => eventStore.openStore(() => {}),
      store: (options = {}) => stores.appStore({ data: DATA, ...options }),
      answers: (...given: [string, number][]) => given.flatMap(([word, day]) => events.stampEvents([{ kind: 'review', card: 'read', word, pinyin: DATA.words.get(word).pinyin, answer: 'got', first: false }], START + day * DAY)),
      skip: (word: string, day: number) => events.stampEvents([{ kind: 'skip', word, pinyin: DATA.words.get(word).pinyin }], START + day * DAY),
      log: [lessonEvent(1), readEvent('的', 'got', START + DAY)],
      due: (all: any) => [...merge.replayEvents(all, DATA).state.cards].map(([key, card]: any) => [key, card.due]).sort(),
      missing: (all: any) => merge.replayEvents(all, DATA).missing,
      refused: (work: Promise<unknown>) => work.then(() => null, (error: any) => error.reason ?? error.message),
    }
    Object.assign(window, { lib: helpers })
  })
  return page
}

test('a save after the browser closed the database opens it again and stores the answer once', async ({ context }) => {
  const page = await tab(context)
  const result = await page.evaluate(async () => {
    const stores: any[] = []
    const store = lib.store({ open: async () => (stores.push(await lib.open()), stores.at(-1)) })
    await store.load('writer')
    await store.append(lib.answers(['的', 1]))
    stores.at(-1).close()
    const answers = lib.answers(['不是', 2])
    const first = await store.append(answers)
    const again = await store.append(answers)
    return { opened: stores.length > 1, count: first.events.length, again: again.events.length, sequences: again.events.map((event: any) => event.sequence) }
  })
  expect(result).toEqual({ opened: true, count: 2, again: 2, sequences: [1, 2] })
})

test('answers for progress that another tab reset are refused, not saved into the new progress', async ({ context }) => {
  const [mine, theirs] = [await tab(context), await tab(context)]
  await mine.evaluate(async () => {
    const store = ((window as any).store = lib.store())
    await store.load('writer')
    await store.append(lib.answers(['的', 1]))
  })
  await theirs.evaluate(async () => {
    const store = lib.store()
    await store.load('writer')
    await store.reset()
  })
  expect(await mine.evaluate(() => lib.refused((window as any).store.append(lib.answers(['不是', 2]))))).toBe('replaced')
  expect(await theirs.evaluate(async () => (await lib.store().load('reader')).events.length)).toBe(0)
})

test('an answer that timed out may still be stored; saving it again stores it once', async ({ context }) => {
  const page = await tab(context)
  const count = await page.evaluate(async () => {
    const { withTimeLimit } = await import(/* @vite-ignore */ '/src/model/eventStore.ts' as string)
    let slow = false
    const store = lib.store({
      open: withTimeLimit(async () => {
        const real = await lib.open()
        return { ...real, save: async (...given: unknown[]) => { const saved = await real.save(...given); if (slow) await new Promise((resolve) => setTimeout(resolve, 600)); return saved } }
      }, 300),
    })
    await store.load('writer')
    slow = true
    const answers = lib.answers(['的', 1])
    const reason = await lib.refused(store.append(answers))
    slow = false
    return [reason, (await store.append(answers)).events.length]
  })
  expect(count).toEqual(['slow', 1])
})

test('two devices exchange files both ways: the same events, dates and nothing missing on both, and later answers name what came before', async ({ browser }) => {
  const contexts = [await browser.newContext(), await browser.newContext()]
  const [a, b] = [await tab(contexts[0]), await tab(contexts[1])]
  const start = (page: Page, days: number[], withLog: boolean) => page.evaluate(async ([days, withLog]: any) => {
    if (withLog) localStorage.setItem('huiyi.events.v1', JSON.stringify(lib.log))
    const store = ((window as any).store = lib.store())
    await store.load('writer')
    await store.append(lib.answers(...days.map((day: number) => ['的', day])))
    await store.append(lib.skip(withLog ? '的' : '不是', 20))
    return store.exportText([])
  }, [days, withLog] as const)
  const take = (page: Page, text: string, answerAfter = true) => page.evaluate(async ([text, answerAfter]) => {
    const { store } = window as any
    const plan = await store.plan(text)
    await store.import(plan, 'combine')
    const { events } = await store.load('writer')
    if (!answerAfter) return { relation: plan.relation, file: '', missing: lib.missing(events), after: null }
    const [answer] = lib.answers(['不是', 30])
    const later = await store.append([answer])
    const after = later.events.find((event: any) => event.id === answer.id).after ?? null
    return { relation: plan.relation, file: store.exportText([]), missing: lib.missing(later.events), after }
  }, [text, answerAfter] as const)
  const fromA = await start(a, [8, 16], true)
  await start(b, [9, 17], false)
  const onB = await take(b, fromA)
  expect(onB).toMatchObject({ relation: 'other', missing: [] })
  expect(onB.after).toHaveLength(2) // B's last answer and A's last one
  const onA = await take(a, onB.file)
  expect(onA).toMatchObject({ relation: 'same', missing: [] }) // now one history
  const back = await take(b, onA.file, false)
  expect(back.relation).toBe('same')
  const state = (page: Page) => page.evaluate(async () => {
    const { events } = await (window as any).store.load('writer')
    return { due: lib.due(events), count: events.length }
  })
  expect(await state(b)).toEqual(await state(a))
  for (const context of contexts) await context.close()
})

test('importing a file with answers of this device that are gone here starts a new device number', async ({ context }) => {
  const page = await tab(context)
  const result = await page.evaluate(async () => {
    const store = lib.store()
    const { next } = await store.load('writer')
    await store.append(lib.answers(['的', 1], ['的', 9]))
    const file = JSON.parse(store.exportText([]))
    // As after an older copy of the browser's storage came back: only the first answer is here.
    const raw = await lib.open()
    raw.close()
    const database: IDBDatabase = await new Promise((resolve) => { const request = indexedDB.open('huiyi'); request.onsuccess = () => resolve(request.result) })
    await new Promise((resolve) => {
      const change = database.transaction(['events', 'about'], 'readwrite')
      change.objectStore('events').delete(file.events[1].id)
      change.objectStore('about').get('history').onsuccess = (event: any) => change.objectStore('about').put({ ...event.target.result, lastSequence: 1 }, 'history')
      change.oncomplete = resolve
    })
    database.close()
    await store.load('writer')
    const plan = await store.plan(JSON.stringify(file))
    await store.import(plan, 'combine')
    const after = await store.load('writer')
    const saved = await store.append(lib.answers(['不是', 10]))
    return { relation: plan.relation, count: after.events.length, newDevice: after.next.device !== next.device, sequence: saved.events.at(-1).sequence, missing: lib.missing(saved.events) }
  })
  expect(result).toEqual({ relation: 'same', count: 2, newDevice: true, sequence: 1, missing: [] })
})

test('replacing puts the file in place, refuses late saves of the old progress, and its backup combines again', async ({ context }) => {
  const page = await tab(context)
  const result = await page.evaluate(async () => {
    localStorage.setItem('huiyi.events.v1', JSON.stringify(lib.log))
    const store = lib.store()
    await store.load('writer')
    await store.append(lib.answers(['的', 9]))
    const backup = store.exportText([])
    const file = lib.transfer.unsavedText(lib.answers(['不是', 3]), Date.now())
    await store.import(await store.plan(file), 'replace')
    const late = await lib.refused(store.append(lib.answers(['的', 20])))
    const replaced = await store.load('writer')
    const plan = await store.plan(backup)
    await store.import(plan, 'combine')
    const both = await store.load('writer')
    return { late, replaced: replaced.events.length, relation: plan.relation, both: both.events.length, again: (await store.plan(backup)).relation, marker: localStorage.getItem('huiyi.events.v1')!.endsWith('"log":[]}') }
  })
  expect(result).toEqual({ late: 'replaced', replaced: 1, relation: 'deleted', both: 4, again: 'same', marker: true })
})

test('an import is refused if an answer was saved since the preview', async ({ context }) => {
  const page = await tab(context)
  const result = await page.evaluate(async () => {
    const store = lib.store()
    await store.load('writer')
    await store.append(lib.answers(['的', 1]))
    const plan = await store.plan(lib.transfer.unsavedText(lib.answers(['不是', 3]), Date.now()))
    await store.append(lib.answers(['的', 9]))
    return [await lib.refused(store.import(plan, 'replace')), (await store.load('writer')).events.length]
  })
  expect(result).toEqual(['conflict', 2])
})

test('after importing from another device the move cannot be undone: the progress stays where it is', async ({ context }) => {
  const page = await tab(context)
  const result = await page.evaluate(async () => {
    localStorage.setItem('huiyi.events.v1', JSON.stringify(lib.log))
    const store = lib.store()
    await store.load('writer')
    await store.import(await store.plan(lib.transfer.unsavedText(lib.answers(['不是', 3]), Date.now())), 'combine')
    const undone = await lib.store({ undo: true }).load('writer')
    return { mode: undone.mode, count: undone.events.length, said: undone.problem !== null }
  })
  expect(result).toEqual({ mode: 'new', count: 3, said: true })
})

test('without what the new storage needs, the earlier storage is used, and moved progress is not shown as old', async ({ context }) => {
  const page = await tab(context)
  const result = await page.evaluate(async () => {
    localStorage.setItem('huiyi.events.v1', JSON.stringify(lib.log))
    const old = await lib.store({ supported: () => false }).load('writer')
    await lib.store().load('writer')
    const after = await lib.store({ supported: () => false }).load('writer').then(() => 'loaded', (error: any) => error.place)
    return [old.mode, old.problem, old.events.length, after]
  })
  expect(result).toEqual(['old', null, 2, 'unreadable'])
})

test('noted answers come back only if they were never stored, and are known to be gone after a reset', async ({ context }) => {
  const page = await tab(context)
  const result = await page.evaluate(async () => {
    const store = lib.store()
    await store.load('writer')
    const [stored, not] = [lib.answers(['的', 1]), lib.answers(['不是', 2])]
    await store.append(stored)
    store.note([...stored, ...not])
    const reopened = lib.store()
    const before = reopened.noted()
    await reopened.load('writer')
    const words = reopened.noted().events.map((event: any) => event.word)
    localStorage.setItem('huiyi.unsaved.v1', '{"generation":"x","events":[{"kind":"other"}]}')
    const damaged = reopened.noted()
    reopened.note(not)
    await reopened.reset()
    await reopened.load('writer')
    const { isGone } = reopened.noted()
    reopened.note([])
    return { before, words, damaged, isGone, after: localStorage.getItem('huiyi.unsaved.v1') }
  })
  expect(result).toEqual({ before: null, words: ['不是'], damaged: null, isGone: true, after: null })
})

test('noted answers of deleted progress are offered at every reload, and never saved into the new progress', async ({ context }) => {
  const page = await tab(context)
  const result = await page.evaluate(async () => {
    const store = lib.store()
    await store.load('writer')
    await store.append(lib.answers(['的', 1]))
    store.note(lib.answers(['不是', 2])) // and the save failed
    const other = lib.store()
    await other.load('writer')
    await other.reset()
    const seen = []
    for (let reload = 0; reload < 3; reload++) {
      const { journal, saver } = await lib.journal(lib.store())
      await new Promise((resolve) => setTimeout(resolve, 50))
      seen.push([journal.isGone, journal.pending.length, journal.events.length])
      saver.close()
    }
    return seen
  })
  expect(result).toEqual([[true, 1, 0], [true, 1, 0], [true, 1, 0]])
})

test('undoing the move takes noted answers along', async ({ context }) => {
  const page = await tab(context)
  const result = await page.evaluate(async () => {
    const store = lib.store()
    await store.load('writer')
    const [stored, not] = [lib.answers(['的', 1]), lib.answers(['不是', 2])]
    await store.append(stored)
    store.note([...stored, ...not])
    const back = await lib.store({ undo: true }).load('writer')
    const again = await lib.store({ undo: true }).load('writer')
    const forward = await lib.journal(lib.store())
    return [back.mode, back.events.map((event: any) => event.word), again.events.length, forward.journal.mode, forward.journal.isGone, forward.journal.events.length]
  })
  expect(result).toEqual(['old', ['的', '不是'], 2, 'new', false, 2])
})

test('answers given while the database cannot be opened again are noted, and stored once it can', async ({ context }) => {
  const page = await tab(context)
  const result = await page.evaluate(async () => {
    let works = true
    const store = lib.store({ open: async () => { if (!works) throw new Error('no answer'); return lib.open() } })
    const tab = await lib.journal(store)
    const review = (word: string) => ({ kind: 'review', card: 'read', word, pinyin: word === '的' ? 'de5' : 'bu4 shi4', answer: 'got', first: false })
    tab.saver.record([review('的')])
    await tab.saver.retry()
    works = false
    await tab.saver.refresh()
    const failed = tab.error !== null
    tab.saver.record([review('不是')])
    await tab.saver.retry()
    const noted = JSON.parse(localStorage.getItem('huiyi.unsaved.v1')!).events.length
    works = true
    await tab.saver.retry()
    return { failed, noted, stored: tab.journal.events.length, pending: tab.journal.pending.length, note: localStorage.getItem('huiyi.unsaved.v1') }
  })
  expect(result).toEqual({ failed: true, noted: 1, stored: 2, pending: 0, note: null })
})

test('a damaged earlier log can be deleted where the database cannot be used, but never moved progress', async ({ context }) => {
  const page = await tab(context)
  const result = await page.evaluate(async () => {
    localStorage.setItem('huiyi.events.v1', '[{"kind":')
    const store = lib.store({ supported: () => false })
    const copies = await store.copies()
    await store.startOver()
    const after = (await store.load('writer')).events.length
    localStorage.setItem('huiyi.events.v1', '{"moved":"x","log":[]}')
    const refused = [await lib.refused(store.copies()), await lib.refused(store.startOver())]
    const blocked = await lib.refused(lib.store({ storage: () => { throw new Error('blocked') } }).copies())
    return { text: copies.old.text, usable: copies.old.usable || copies.new.usable, after, refused, blocked, raw: store.raw(), kept: localStorage.getItem('huiyi.events.v1') }
  })
  const message = 'This page cannot open the newer storage.'
  expect(result).toEqual({ text: '[{"kind":', usable: false, after: 0, refused: [message, message], blocked: 'blocked', raw: null, kept: '{"moved":"x","log":[]}' })
})

test('an undo cut short takes noted answers along the next time, once', async ({ context }) => {
  const page = await tab(context)
  const result = await page.evaluate(async () => {
    let day = 0
    const prepare = async () => {
      day += 10 // another history each time: a deleted one is not brought back
      await lib.store().startOver()
      localStorage.removeItem('huiyi.unsaved.v1')
      const fresh = lib.store()
      await fresh.load('writer')
      const [stored, not] = [lib.answers(['的', day]), lib.answers(['不是', day + 1])]
      await fresh.append(stored)
      fresh.note(not)
      return not
    }
    const undo = async (options = {}) => {
      const loaded = await lib.store({ undo: true, ...options }).load('writer')
      return [loaded.mode, loaded.events.map((event: any) => event.word).join(' '), loaded.problem !== null, localStorage.getItem('huiyi.unsaved.v1') !== null]
    }
    const results: Record<string, unknown> = {}

    await prepare()
    void lib.store({ undo: true, open: async () => ({ ...(await lib.open()), replaceAll: () => new Promise(() => {}) }) }).load('writer') // the page closes in the middle
    await new Promise((resolve) => setTimeout(resolve, 300))
    results.closed = await undo()

    await prepare()
    let opened = 0
    results.slow = await undo({ open: async () => { if (opened++ === 0) throw new Error('slow'); return lib.open() } })

    const not = await prepare()
    const real = Storage.prototype.setItem
    let writes = 0
    Storage.prototype.setItem = function (key, value) {
      if (key === 'huiyi.events.v1' && ++writes === 2) throw new DOMException('full', 'QuotaExceededError')
      real.call(this, key, value)
    }
    results.full = await undo()
    Storage.prototype.setItem = real
    results.fullAgain = await undo()

    const store = lib.store({ undo: true })
    await store.load('writer')
    results.twice = (await store.append(not)).events.length
    return results
  })
  const done = ['old', '的 不是', false, false]
  expect(result).toEqual({ closed: done, slow: done, full: ['old', '的', true, true], fullAgain: done, twice: 2 })
})

test('failed reopen retains the complete backup', async ({ context }) => {
  const page = await tab(context)
  const result = await page.evaluate(async () => {
    let db: any
    const store = lib.store({ open: async () => {
      if (db) throw new Error('unavailable')
      return db = await lib.open()
    } })
    await store.load('writer')
    const first = lib.answers(['的', 1])
    await store.append(first)
    db.close()
    const pending = lib.answers(['不是', 2])
    const failure = await lib.refused(store.append(pending))
    const file = JSON.parse(store.exportText(pending))
    return [!!failure, file.events?.map((e: any) => e.word)]
  })
  expect(result).toEqual([true, ['的', '不是']])
})
