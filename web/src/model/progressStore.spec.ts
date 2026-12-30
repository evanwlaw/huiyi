// Run in real browsers: npm run e2e:store (playwright.store.config.ts).
// The app's view of the storage (progressStore.ts): saves that meet a closed
// or changed database, and imports.

import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { transformWithOxc } from 'vite'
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
    const [eventStore, events, merge, testing, stores, transfer, journals, familiarity] = await Promise.all(['eventStore', 'events', 'merge', 'testing', 'progressStore', 'transfer', 'journal', 'familiarity'].map(load))
    const { DATA, START, lessonEvent, readEvent } = testing
    const DAY = 86_400_000
    const helpers = {
      transfer, familiarity, events, DATA, journals, stores,
      gradeKey: 'huiyi.unsaved.v1',
      reportKey: 'huiyi.unsaved-reports.v1',
      target: { word: '尷尬', pinyin: 'gan1 ga4', sense: 'awkward' },
      resolve: (target: unknown) => ({ status: 'active', target, ref: [] }),
      raw: async (action: (tx: IDBTransaction) => void) => new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('huiyi')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const tx = req.result.transaction(['events','about'], 'readwrite')
          tx.oncomplete = () => { req.result.close(); resolve() }
          tx.onabort = () => reject(tx.error)
          action(tx)
        }
      }),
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

test('a crash note recovers pending reports independently of grades and survives a repeated commit', async ({ context }) => {
  const page = await tab(context)
  const result = await page.evaluate(async () => {
    const store = lib.store()
    const loaded = await store.load('writer')
    const batch = {
      generation: loaded.reportContext.generation,
      revision: loaded.reportContext.revision,
      history: { version: 1, records: [
        { id: 'speech-1', author: 'local', target: { word: '尷尬', pinyin: 'gan1 ga4', sense: 'awkward' }, after: [], value: 'use' },
      ] },
    }
    const answers = lib.answers(['的', 1])
    store.note(answers)
    store.noteReports(batch)
    await store.appendReports(batch) // transaction completed, crash before note cleared
    const reopened = await lib.journal(lib.store())
    await reopened.saver.retry()
    return {
      reportIds: reopened.journal.reportContext.history.records.map((row: any) => row.id),
      grades: reopened.journal.events.length,
      note: localStorage.getItem('huiyi.unsaved.v1'),
      error: reopened.journal.error,
    }
  })
  expect(result).toEqual({ reportIds: ['speech-1'], grades: 1, note: null, error: null })
})

test('malformed report notes keep pending grades recoverable and re-export the quarantined data', async ({ context }) => {
  const page = await tab(context)
  const result = await page.evaluate(async () => {
    const store = lib.store()
    await store.load('writer')
    store.note(lib.answers(['的', 1]))
    const key = 'huiyi.unsaved.v1'
    const raw = JSON.parse(localStorage.getItem(key)!)
    const damaged = { generation: raw.generation, history: { version: 5, records: ['keep me'] } }
    localStorage.setItem(key, JSON.stringify({ ...raw, pendingReports: damaged }))
    const next = lib.store()
    const tab = await lib.journal(next)
    await tab.saver.retry()
    const file = await lib.transfer.readFile(next.exportText([]))
    return { grades: file.events.length, warnings: file.reportWarnings, note: localStorage.getItem(key), original: damaged.history }
  })
  expect(result.grades).toBe(1)
  expect(result.warnings).toEqual([{ reason: 'section', original: result.original }])
  expect(result.note).toBeNull()
})

test('report import preview is opt-in and Combine with an old copy preserves reports', async ({ context }) => {
  const page = await tab(context)
  const result = await page.evaluate(async () => {
    const app = lib.store()
    const loaded = await app.load('writer')
    const notes = { version: 1, records: [
      { id: 'report', author: 'another', target: { word: '后', pinyin: 'hou4', sense: 'queen' }, after: [], value: 'new' },
    ] }
    const text = JSON.stringify({ app: 'huiyi', schema: 2, names: [loaded.reportContext.generation], replaced: [], events: [], reports: notes })
    const gated = await lib.refused(app.plan(text))
    const ready = lib.store({ allowReportImport: true })
    await ready.load('writer')
    const plan = await ready.plan(text)
    await ready.import(plan, 'combine')
    const prior = await ready.load('writer')
    const old = await ready.plan(JSON.stringify(lib.log))
    await ready.import(old, 'combine')
    const both = await ready.load('writer')
    const replace = await ready.plan(JSON.stringify(lib.log))
    await ready.import(replace, 'replace')
    const after = await ready.load('writer')
    return {
      gated, added: plan.added, news: plan.hasNews, relation: replace.relation,
      reports: both.reportContext.history.records.length, grades: both.events.length,
      loss: replace.reportsOnlyHere, dropped: after.reportContext.history === undefined,
      reportOnly: prior.events.length === 0,
    }
  })
  expect(result).toEqual({
    gated: 'newer', added: 0, news: true, relation: 'same',
    reports: 1, grades: 2, loss: 1, dropped: true, reportOnly: true,
  })
})

test('a report edit preserves the current grade order, even when loading the database would reorder it', async ({ context }) => {
  const page = await tab(context)
  const ids = await page.evaluate(async () => {
    const app = lib.store()
    const loaded = await app.load('writer')
    const foreign = { ...lib.answers(['的', 1])[0], device: 'zzzz', sequence: 1 }
    const text = JSON.stringify({ app: 'huiyi', schema: 1, names: [], replaced: [], events: [foreign] })
    await app.import(await app.plan(text), 'combine')
    await app.load('writer')
    const before = await app.append(lib.answers(['不是', 2]))
    const after = await app.appendReports({
      generation: loaded.reportContext.generation,
      revision: before.reportContext.revision,
      history: { version: 1, records: [
        { id: 'report', author: 'local', target: { word: '不是', pinyin: 'bu4 shi4', sense: 'test' }, after: [], value: 'use' },
      ] },
    })
    return [before.events.map((event: any) => event.id), after.events.map((event: any) => event.id)]
  })
  expect(ids[0]).toHaveLength(2)
  expect(ids[1]).toEqual(ids[0])
})

test('both report channels can fail without losing the live draft, which retries after reopening', async ({ context }) => {
  const page = await tab(context)
  const result = await page.evaluate(async () => {
    let blocked = false
    let connection: any
    const entry = new Proxy(localStorage, {
      get(target, prop) {
        if (prop === 'setItem' && blocked) return () => { throw new DOMException('blocked', 'QuotaExceededError') }
        const value = Reflect.get(target, prop)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
    const store = lib.store({
      storage: () => entry,
      open: async () => {
        if (blocked) throw new Error('failed reopen')
        return connection = await lib.open()
      },
    })
    const tab = await lib.journal(store)
    await store.append(lib.answers(['的', 1]))
    blocked = true
    connection.close()
    const target = { word: '尷尬', pinyin: 'gan1 ga4', sense: 'awkward' }
    const resolve = () => ({ status: 'active', ref: [], target })
    const status = await tab.saver.report(target, 'understand', resolve)
    const pending = tab.journal.pendingReports
    const failed = tab.journal.reportError
    const downloaded = await lib.transfer.readFile(store.exportText([], pending))
    blocked = false
    await tab.saver.retry()
    return {
      status, failed, pending: pending.history.records[0],
      downloaded: downloaded.reports.records[0], delivered: tab.journal.reportContext.history.records[0],
      grades: tab.journal.events.length, cleared: tab.journal.pendingReports === undefined,
    }
  })
  expect(result.status).toBe('unsaved')
  expect(result.failed).toContain('failed reopen')
  expect(result.delivered).toEqual(result.pending)
  expect(result.downloaded).toEqual(result.pending)
  expect(result.grades).toBe(1)
  expect(result.cleared).toBe(true)
})

test('the next writer recovers a report noted before its first transaction', async ({ context }) => {
  const first = await tab(context)
  const next = await tab(context)
  await first.evaluate(async () => {
    const { claimWriter } = await import(/* @vite-ignore */ '/src/model/journal.ts' as string)
    const store = lib.store()
    await new Promise<void>((resolve) => {
      claimWriter(navigator.locks, async (role: string) => {
        if (role !== 'writer') return
        const loaded = await store.load('writer')
        store.noteReports({
          generation: loaded.reportContext.generation,
          revision: loaded.reportContext.revision,
          history: { version: 1, records: [
            { id: 'handoff', author: 'local', target: { word: '行', pinyin: 'hang2', sense: 'business' }, after: [], value: 'use' },
          ] },
        })
        resolve()
      })
    })
  })
  await next.evaluate(async () => {
    const { openJournal, claimWriter } = await import(/* @vite-ignore */ '/src/model/journal.ts' as string)
    const store = lib.store()
    const state = window as any
    const journal = openJournal(store, (latest: any) => { state.journal = latest }, () => {})
    claimWriter(navigator.locks, (role: any) => void journal.setRole(role))
  })
  await expect.poll(() => next.evaluate(() => (window as any).journal?.role)).toBe('reader')
  await first.close()
  await expect.poll(() => next.evaluate(() => (window as any).journal?.reportContext?.history?.records[0]?.id)).toBe('handoff')
  expect(await next.evaluate(() => localStorage.getItem('huiyi.unsaved.v1'))).toBeNull()
})

for (const action of ['choose', 'start'] as const) {
  test('recovery F1 confirms the exact damaged snapshot to ' + action, async ({ context }) => {
    const page = await tab(context)
    const result = await page.evaluate(async (action) => {
      localStorage.setItem('huiyi.events.v1', JSON.stringify(lib.log))
      const store = lib.store({ allowReportImport: true })
      const tab = await lib.journal(store)
      await tab.saver.report(lib.target, 'use', lib.resolve)
      const grades = lib.answers(['不是', 9])
      await store.append(grades)
      const corrupt = (value: number) => lib.raw((tx: IDBTransaction) => {
        const table = tx.objectStore('events')
        const read = table.get(grades[0].id)
        read.onsuccess = () => table.put({ ...read.result, answer: value })
      })
      await corrupt(42)
      const reload = lib.store({ allowReportImport: true })
      const copies = await reload.copies()
      const raw = JSON.parse(copies.new.text)
      const use = (snapshot: any, confirmed: boolean) => action === 'choose'
        ? reload.choose(snapshot, 'old', confirmed)
        : reload.startOver(confirmed ? snapshot.seen : undefined)
      const def = lib.store()
      const refusals = [await lib.refused(action === 'choose' ? def.choose(copies,'old') : def.startOver()),
        await lib.refused(use(copies, false))]
      await corrupt(43)
      refusals.push(await lib.refused(use(copies, true)))
      const current = await reload.copies()
      const confirmed = await lib.refused(use(current, true))
      const reopened = confirmed ? null : (await lib.store().load('writer')).events.length
      return { evidence: raw.about[0].reports.records[0].value, refusals, confirmed, reopened }
    }, action)
    expect(result).toEqual({ evidence: 'use', refusals: ['conflict','conflict','conflict'], confirmed: null, reopened: action === 'choose' ? 2 : 0 })
  })
}

test('recovery F2 and F6 discard only the selected queue after an orphan or stale revision', async ({ context }) => {
  const page = await tab(context)
  const result = await page.evaluate(async () => {
    const durable = await lib.open()
    async function draft(store: any) {
      store.appendReports = async () => { throw Error('blocked report') }
      const tab = await lib.journal(store)
      await tab.saver.report(lib.target,'sounds',lib.resolve)
      return tab.journal.pendingReports
    }
    const orphan = await draft(lib.store())
    await durable.reset((await durable.load()).about.generation)
    const store = lib.store()
    const append = store.append
    store.append = async () => { throw Error('blocked grade') }
    const tab = await lib.journal(store)
    tab.saver.record(lib.log.slice(1))
    await tab.saver.retry()
    const id = tab.journal.pending[0].id
    const download = async (batch: any) => (await lib.transfer.readFile(store.exportPendingReports(batch))).reports.records[0]
    const orphanId = (await download(orphan)).id
    const refused = await lib.refused(tab.saver.discardReports?.() ?? Promise.reject(Error('no report discard')))
    const gradeNote = JSON.parse(localStorage.getItem(lib.gradeKey)!).events[0].id
    store.append = append
    await tab.saver.retry()
    const first = await durable.load()
    const reportKeyCleared = localStorage.getItem(lib.reportKey) === null

    // The inverse orphan case. Discard the old grade while a current report is waiting.
    const outdated = lib.answers(['不是',6])[0]
    store.note([outdated])
    await durable.reset(first.about.generation)
    const other = lib.store()
    const saveReport = other.appendReports
    other.appendReports = async () => { throw Error('blocked report') }
    const next = await lib.journal(other)
    const wasGone = next.journal.isGone
    await next.saver.report(lib.target,'understand',lib.resolve)
    const pending = next.journal.pendingReports.history.records[0]
    await next.saver.discard()
    const noteSurvives = other.notedReports()?.history.records[0].id === pending.id
    other.appendReports = saveReport
    await next.saver.retry()
    const second = await durable.load()
    if (second.events.length) throw Error('Discarded grade was written.')
    await next.saver.setRole('reader')
    const reader = await Promise.all([lib.refused(next.saver.discard()), lib.refused(next.saver.discardReports())])
    await next.saver.setRole('writer')

    // A stale revision can be recovered and discarded without touching a failed grade.
    const stale = lib.store()
    const staleTab = await lib.journal(stale)
    await next.saver.report(lib.target,'use',lib.resolve)
    const pendingStatus = await staleTab.saver.report(lib.target,'new',lib.resolve)
    await staleTab.saver.retry()
    const conflict = staleTab.journal.reportError
    const staleDownload = await download(staleTab.journal.pendingReports)
    const appendStale = stale.append
    stale.append = async () => { throw Error('blocked grade') }
    staleTab.saver.record(lib.log.slice(1))
    await staleTab.saver.retry()
    const lingering = staleTab.journal.pending[0].id
    await staleTab.saver.discardReports()
    const lingeringNote = JSON.parse(localStorage.getItem(lib.gradeKey)!).events[0].id
    stale.append = appendStale
    await staleTab.saver.retry()
    const end = await lib.store().load('writer')
    return {
      orphanId, orphanExpected: orphan.history.records[0].id, refused, id, gradeNote,
      first: first.events.map((row: any)=>row.id), reportKeyCleared, wasGone, noteSurvives,
      second: second.about.reports.records, pending, pendingStatus, conflict, reader,
      staleValue: staleDownload.value, lingering, lingeringNote, endGrades: end.events.map((row: any)=>row.id),
      endReports: end.reportContext.history.records.map((row: any)=>row.value),
    }
  })
  expect(result.orphanId).toBe(result.orphanExpected)
  expect(result.refused).toBeNull()
  expect(result.gradeNote).toBe(result.id)
  expect(result.first).toEqual([result.id])
  expect(result.reportKeyCleared && result.wasGone && result.noteSurvives).toBe(true)
  expect(result.second).toEqual([result.pending])
  for (const message of result.reader) expect(message).toMatch(/another tab/)
  expect(result.pendingStatus).toBe('pending')
  expect(result.conflict).toMatch(/changed/)
  expect(result.staleValue).toBe('new')
  expect(result.lingeringNote).toBe(result.lingering)
  expect(result.endGrades).toEqual([result.lingering])
  expect(result.endReports).toEqual(['understand', 'use'])
})

test('recovery F3 reset protects saved, noted and live-only reports', async ({ context }) => {
  const page = await tab(context)
  const result = await page.evaluate(async () => {
    const saveStates = []
    const resets = []
    const values = []
    for (const mode of ['live','noted','saved']) {
      const db = await lib.open()
      await db.reset((await db.load()).about.generation)
      const store = lib.store()
      const tab = await lib.journal(store)
      const { appendReports, noteReports } = store
      if (mode !== 'saved') store.appendReports = async () => { throw Error('blocked') }
      if (mode === 'live') store.noteReports = () => false
      saveStates.push(await tab.saver.report(lib.target,'understand',lib.resolve))
      resets.push(await lib.refused(tab.saver.reset()))
      const draft = tab.journal.pendingReports
      if (draft) values.push((await lib.transfer.readFile(store.exportText([],draft))).reports.records[0].value)
      store.appendReports = appendReports
      store.noteReports = noteReports
      await tab.saver.retry()
      values.push((await db.load()).about.reports?.records[0]?.value)
      db.close()
    }
    return { saveStates, resets, values }
  })
  expect(result).toEqual({ saveStates: ['unsaved','pending','saved'], resets: ['newer','newer','newer'], values: Array(5).fill('understand') })
})

/** The Step 4 commit: the last app version whose storage knows nothing of reports. Needs full Git history. */
const STEP_4 = '7be06be'

test('recovery F4 the real Step 4 writer keeps a pending report in its own key', async ({ context }) => {
  const page = await tab(context)
  await page.route('**/step4/*.ts', async (route) => {
    const name = new URL(route.request().url()).pathname.split('/').at(-1)!
    if (!/^[a-zA-Z]+\.ts$/.test(name)) return route.abort()
    const source = execFileSync('git', ['show', `${STEP_4}:./${name}`], { cwd: fileURLToPath(new URL('.', import.meta.url)), encoding: 'utf-8' })
    return route.fulfill({ contentType: 'application/javascript', body: (await transformWithOxc(source, name)).code })
  })
  const result = await page.evaluate(async () => {
    const store = lib.store()
    store.appendReports = async () => { throw Error('blocked report') }
    const draft = await lib.journal(store)
    await draft.saver.report(lib.target,'sounds',lib.resolve)
    const batch = draft.journal.pendingReports
    const key = localStorage.getItem(lib.reportKey)
    const { appStore } = await import('/step4/progressStore.ts' as string)
    const { openJournal } = await import('/step4/journal.ts' as string)
    const old = appStore({ data: lib.DATA })
    const saver = openJournal(old, () => {}, () => {})
    await saver.setRole('writer')
    const grade = saver.record(lib.log.slice(1)).pending[0]
    await saver.retry()
    const after = localStorage.getItem(lib.reportKey)
    const newer = await lib.journal(lib.store())
    await newer.saver.retry()
    return {
      noted: !!key && key === after,
      grade: grade.id, saved: newer.journal.events.map((row: any)=>row.id),
      pending: batch.history.records, reports: newer.journal.reportContext.history?.records,
    }
  })
  expect(result.noted).toBe(true)
  expect(result.saved).toEqual([result.grade])
  expect(result.reports).toEqual(result.pending)
})

for (const change of ['recopy','reset','replace'] as const) {
  test('recovery F5 pending report continuity after ' + change, async ({ context }) => {
    const page = await tab(context)
    const result = await page.evaluate(async change => {
      localStorage.setItem('huiyi.events.v1', JSON.stringify(lib.log.slice(0,1)))
      const store = lib.store()
      store.appendReports = async () => { throw Error('blocked report') }
      const draft = await lib.journal(store)
      await draft.saver.report(lib.target,'understand',lib.resolve)
      const pending = draft.journal.pendingReports
      if (change === 'recopy') localStorage.setItem('huiyi.events.v1', JSON.stringify(lib.log))
      if (change === 'reset') {
        const db = await lib.open()
        await db.reset(pending.generation)
        db.close()
      }
      if (change === 'replace') {
        const incoming = lib.store({ allowReportImport: true })
        await incoming.load('writer')
        await incoming.import(await incoming.plan(JSON.stringify(lib.log)), 'replace')
      }
      const newer = lib.store()
      const tab = await lib.journal(newer)
      await tab.saver.retry()
      const saved = tab.journal.reportContext.history?.records
      const error = tab.journal.reportError
      const reject = error ? await lib.refused(Promise.resolve().then(() => newer.exportText([],pending))) : null
      const recovered = error ? (await lib.transfer.readFile(newer.exportPendingReports(pending))).reports.records : saved
      const grades = JSON.parse(newer.exportText([])).events.length
      return { saved, error: !!error, reject, recovered, grades, intended: pending.history.records }
    }, change)
    expect(result.recovered).toEqual(result.intended)
    expect(result.saved).toEqual(change === 'recopy' ? result.intended : undefined)
    expect(result.error).toBe(change !== 'recopy')
    expect(result.reject).toBe(change === 'recopy' ? null : 'conflict')
    expect(result.grades).toBe(change === 'reset' ? 0 : 2)
  })
}

test('recovery F7 malformed local authors are replaced without gaining remote undo rights', async ({ context }) => {
  const page = await tab(context)
  const result = await page.evaluate(async () => {
    const grade = lib.answers(['的',2])
    const first = lib.store()
    await first.load('writer')
    await first.append(grade)
    const db = await lib.open()
    const { about } = await db.load()
    const remote = { id: 'old-author', author: about.device, target: lib.target, after: [], value: 'sounds' }
    await lib.raw((tx: IDBTransaction) => tx.objectStore('about').put({
      ...about, reports: { version: 1, revision: 'kept', author: 42, records: [remote] },
    }, 'history'))
    const tab = await lib.journal(lib.store())
    const refused = await lib.refused(tab.saver.undoReport(lib.target,lib.resolve))
    const status = await lib.refused(tab.saver.report(lib.target,'understand',lib.resolve))
    const after = await db.load()
    return { refused, status, grades: after.events.map((row: any)=>row.id), grade: grade[0].id, reports: after.about.reports, remote }
  })
  expect(result.refused).toMatch(/local edit/)
  expect(result.status).toBeNull()
  expect(result.grades).toEqual([result.grade])
  expect(result.reports.records[0]).toEqual(result.remote)
  expect(result.reports.records[1]).toMatchObject({ author: result.reports.author, value: 'understand', after: [result.remote.id] })
  expect(result.reports.author).not.toBe(result.remote.author)
})

test('recovery replay merges distinct grades and conflicting reports in both orders through IndexedDB', async ({ context }) => {
  const page = await tab(context)
  const results = await page.evaluate(async () => {
    const make = (name: string, word: string, day: number, value: string) => ({
      app: 'huiyi', schema: 2, names: [name], replaced: [],
      events: lib.events.numberEvents(lib.answers([word,day]), name, 0),
      reports: { version: 1, records: [{ id: name+'-report', author: name, target: lib.target, after: [], value }] },
    })
    const drafts = [make('branch-a', '的', 1, 'use'), make('branch-b', '不是', 2, 'new')]
    const answerIds = drafts.flatMap(file=>file.events.map((e: any)=>e.id)).sort()
    const out = []
    for (const order of [drafts, [...drafts].reverse()]) {
      for (const includeReports of [false,true]) {
        const backups = order.map(({ reports, ...grades }) => JSON.stringify(includeReports ? { ...grades, reports } : { ...grades, schema: 1 }))
        const store = lib.store({ allowReportImport: true })
        await store.load('writer')
        await store.import(await store.plan(backups[0]),'replace')
        await store.load('writer')
        const second = await store.plan(backups[1])
        await store.import(second,'combine')
        await store.load('writer')
        const again = await store.plan(backups[1])
        await store.import(again,'combine')
        const loaded = await lib.store().load('writer')
        const view = lib.familiarity.familiarityView(loaded.reportContext.history, lib.resolve)
        out.push({
          includeReports, answerIds, ids: loaded.events.map((e: any)=>e.id).sort(), due: lib.due(loaded.events),
          answer: view.answer(lib.target), added: second.added, hasNews: again.hasNews,
          reports: loaded.reportContext.history?.records.map((row: any)=>row.id).sort(),
        })
      }
    }
    return out
  })
  for (const result of results) {
    expect(result.ids).toEqual(result.answerIds)
    expect(result.added).toBe(1)
    expect(result.hasNews).toBe(false)
    expect(result.answer).toBeUndefined()
    expect(result.due).toEqual(results[0].due)
    expect(result.reports).toEqual(result.includeReports ? ['branch-a-report','branch-b-report'] : undefined)
  }
})

test('recovery F7 import does not restore ownership from a corrupt local author', async ({ context }) => {
  const page = await tab(context)
  const error = await page.evaluate(async () => {
    const db = await lib.open()
    const { about } = await db.load()
    const remote = { id: 'old-author', author: about.device, target: lib.target, after: [], value: 'sounds' }
    await lib.raw((tx: IDBTransaction) => tx.objectStore('about').put({
      ...about, reports: { version: 1, revision: 'kept', author: null, records: [remote] },
    }, 'history'))
    const importer = lib.store({ allowReportImport: true })
    await importer.load('writer')
    const backup = lib.transfer.unsavedText([], Date.now(), { version: 1, records: [
      { ...remote, id: 'elsewhere', author: 'remote', target: { word: '行', pinyin: 'xing2', sense: 'walk' } },
    ] })
    await importer.import(await importer.plan(backup), 'combine')
    const tab = await lib.journal(lib.store())
    return lib.refused(tab.saver.undoReport(lib.target, lib.resolve))
  })
  expect(error).toMatch(/local edit/)
})

for (const replacement of ['reset', 'replace'] as const) {
  for (const sequence of ['report then grade', 'grade already waiting', 'report retried before grade'] as const) {
    test(`R1 ${replacement}, ${sequence}: rejected reopen preserves the stale writer's history`, async ({ context }) => {
      const a = await tab(context)
      const b = await tab(context)
      const oldIds = await a.evaluate(async () => {
        const store = lib.store()
        const journal = await lib.journal(store)
        const saved = await journal.saver.recordNow(lib.log.slice(1))
        Object.assign(window, { stale: { store, journal } })
        return saved.events.map((event: any) => event.id)
      })
      await b.evaluate(async () => {
        const store = lib.store({ allowReportImport: true })
        await store.load('writer')
        Object.assign(window, { otherStore: store })
      })

      if (sequence === 'grade already waiting') {
        await a.evaluate(async () => {
          const { store, journal } = (window as any).stale
          const append = store.append
          store.append = async () => { throw new Error('Temporary write failure') }
          journal.saver.record(lib.log.slice(1))
          await journal.saver.retry()
          store.append = append
          if (journal.journal.pending.length !== 1) throw new Error('The grade must still be waiting.')
        })
      }

      // Both pages act as writers, as they can when the writer lock fails.
      // Hold A's change notice until the stale attempts have finished.
      const fresh = await b.evaluate(async (replacement) => {
        const store = (window as any).otherStore
        if (replacement === 'reset') await store.reset()
        else {
          const file = lib.transfer.unsavedText(lib.answers(['不是', 8]), Date.now())
          await store.import(await store.plan(file), 'replace')
        }
        await store.load('writer')
        await store.append(lib.answers(['不是', 9]))
        const writer = await lib.journal(store)
        const saved = await writer.saver.report(lib.target, 'understand', lib.resolve)
        return {
          saved,
          ids: writer.journal.events.map((event: any) => event.id),
          reports: writer.journal.reportContext.history.records,
        }
      }, replacement)
      expect(fresh.saved).toBe('saved')
      expect(fresh.reports).toHaveLength(1)
      expect(fresh.reports[0].value).toBe('understand')

      const refused = await a.evaluate(async (sequence) => {
        const { store, journal } = (window as any).stale
        const status = await journal.saver.report(lib.target, 'sounds', lib.resolve)
        if (sequence === 'report retried before grade') {
          await journal.saver.retry()
          await journal.saver.retry()
        }
        if (sequence !== 'grade already waiting') journal.saver.record(lib.log.slice(1))
        await journal.saver.retry()
        const { pending, pendingReports, isGone, reportError } = journal.journal
        const recovery = pending.length ? await lib.transfer.readFile(lib.transfer.unsavedText(pending, Date.now())) : { events: [] }
        return {
          status, reportError, isGone,
          held: pending.map((event: any) => event.id),
          recovered: recovery.events.map((event: any) => event.id),
          noted: JSON.parse(localStorage.getItem(lib.gradeKey) ?? 'null')?.events.map((event: any) => event.id),
          snapshot: JSON.parse(store.exportText([])).events.map((event: any) => event.id),
          draft: (await lib.transfer.readFile(store.exportPendingReports(pendingReports))).reports.records[0],
        }
      }, sequence)
      expect(refused.status).toBe('pending')
      expect(refused.reportError).toMatch(/reset or replaced/)
      expect(refused.isGone).toBe(true)
      expect(refused.held).toHaveLength(1)
      expect(refused.recovered).toEqual(refused.held)
      expect(refused.noted).toEqual(refused.held)
      expect(refused.snapshot).toEqual(oldIds)
      expect(refused.draft.value).toBe('sounds')

      // Read B's database directly, then check again after reopening the journal.
      const readB = () => b.evaluate(async () => {
        const connection = await lib.open()
        const { about, events } = await connection.load()
        connection.close()
        return { ids: events.map((event: any) => event.id).sort(), reports: about.reports.records }
      })
      const expected = { ids: [...fresh.ids].sort(), reports: fresh.reports }
      expect(await readB()).toEqual(expected)
      const reopened = await tab(context)
      expect(await reopened.evaluate(async () => {
        const writer = await lib.journal(lib.store())
        await writer.saver.retry()
        return { gone: writer.journal.isGone, held: writer.journal.pending.map((event: any) => event.id) }
      })).toEqual({ gone: true, held: refused.held })
      expect(await readB()).toEqual(expected)

      const legitimate = await a.evaluate(async () => {
        const { journal } = (window as any).stale
        await journal.saver.refresh()
        await journal.saver.discard()
        await journal.saver.discardReports()
        const prior = new Set(journal.journal.events.map((event: any) => event.id))
        const saved = await journal.saver.recordNow(lib.log.slice(1))
        return saved.events.filter((event: any) => !prior.has(event.id)).map((event: any) => event.id)
      })
      expect(legitimate).toHaveLength(1)
      expect(legitimate[0]).not.toBe(refused.held[0])
      expect(await readB()).toEqual({ ids: [...fresh.ids, ...legitimate].sort(), reports: fresh.reports })
    })
  }
}
