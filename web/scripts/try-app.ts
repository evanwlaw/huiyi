// Tries the real app on a copy of a downloaded progress file:
//
//   npm run try-app -- ~/Downloads/huiyi-progress.json
// Current-format downloads are imported, reloaded and exported without grading.
//   npm run try-app -- FILE --open [--stuck | --two-copies | --undo]
//
// Without --open it checks, in temporary Chromium and WebKit browsers: the
// move, a move that cannot finish, storage that stops answering after the
// move, choosing between two copies, undoing the move, skipping and restoring
// a word, a download, and importing that download and the file itself. After
// each step it compares every answer and every due date with the file.
//
// With --open it opens a temporary Chromium window on the copy, to look
// around. --stuck: the new storage never answers, so the move cannot finish.
// --two-copies: two copies that differ, to choose between. --undo: the version
// that moves progress back. Close the window to stop.
//
// The file is only read. The browsers have their own empty storage, deleted
// at the end; your normal browser is not used, nothing is sent anywhere and no
// server or port is used. Lesson data from HUIYI_DATA or ../data/build/mvp.
// Exits 1 if anything differs.

import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium, webkit, type Browser, type Page } from '@playwright/test'
import { build } from 'vite'
import { loadData } from './data.ts'
import { failSaves, KEY, savedEvents } from '../e2e/saved.ts'
import { reconcile } from '../src/model/curriculum.ts'
import { canonicalJson, isLearning, type ProgressEvent } from '../src/model/events.ts'
import { replay, type LearnerEvent } from '../src/model/learner.ts'
import { replayEvents } from '../src/model/merge.ts'
import { answerIn } from '../src/model/moveProgress.ts'
import { parseLog } from '../src/model/storage.ts'
import { readFile } from '../src/model/transfer.ts'

const [file, ...options] = process.argv.slice(2)
if (!file || file.startsWith('--')) {
  console.log('Give a huiyi-progress.json file: npm run try-app -- ~/Downloads/huiyi-progress.json')
  process.exit(1)
}
const text = readFileSync(file, 'utf-8')
const { events: given } = await readFile(text)
const legacy = text.trimStart().startsWith('[')
if (!legacy && options.includes('--open')) {
  console.log('This file is from after the move. Give one from before it, which holds a list.')
  process.exit(1)
}
const log = legacy ? parseLog(text) : []
const stored = JSON.stringify(log) // as the app stores it: the download is the same log, indented
const data = loadData()

const builds = { app: 'dist-e2e-try', undo: 'dist-e2e-try-undo' }
process.env.HUIYI_DATA = resolve(process.env.HUIYI_DATA ?? '../data/build/mvp')
for (const [name, outDir] of Object.entries(builds)) {
  if (name === 'undo') process.env.VITE_STORAGE = 'old'
  await build({ logLevel: 'error', build: { outDir, emptyOutDir: true } })
}

const ADDRESS = 'https://try-app.invalid/' // answered here, never sent: the browser needs a secure address for its storage
/** Serves one of the two builds at the address. Nothing else is reached. */
async function serve(page: Page, name: keyof typeof builds) {
  await page.unroute('**/*')
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    const path = join(builds[name], url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname))
    return url.origin + '/' === ADDRESS && existsSync(path) ? route.fulfill({ path }) : route.abort()
  })
}

/** A page of a new, empty browser with the given v1 entry, before the app has started. */
async function pageWith(browser: Browser, entry: string | null): Promise<Page> {
  const page = await (await browser.newContext({ locale: 'en-US', viewport: null })).newPage()
  page.setDefaultTimeout(20_000)
  await page.route('**/*', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>try-app</title>' }))
  await page.goto(ADDRESS)
  await page.evaluate(([key, value]) => {
    if (value !== null) localStorage.setItem(key!, value!)
  }, [KEY, entry])
  await page.addInitScript(() => {
    if (localStorage.getItem('test.hang') !== null) IDBFactory.prototype.open = () => ({}) as IDBOpenDBRequest
  })
  await serve(page, 'app')
  return page
}
const hang = (page: Page, on: boolean) => page.evaluate((on) => (on ? localStorage.setItem('test.hang', '1') : localStorage.removeItem('test.hang')), on)
const entryOf = (page: Page) => page.evaluate((key) => localStorage.getItem(key), KEY)
const ready = (page: Page) => page.getByTestId('progress').waitFor()
const saved = async (page: Page) => (await savedEvents(page)) as unknown as ProgressEvent[]

type Dues = Map<string, number>
const duesOf = (state: { cards: ReadonlyMap<string, { due: number }> }): Dues => new Map([...state.cards].map(([key, card]) => [key, card.due]))
const expected = duesOf(replay(reconcile(log, data)))
const duesNew = (events: ProgressEvent[]) => duesOf(replayEvents(events, data).state)
const sameDues = (a: Dues, b: Dues) => canonicalJson([...a].sort()) === canonicalJson([...b].sort())
/** Whether every answer of the file is among the events, unchanged. */
const holdsFile = (events: readonly (ProgressEvent | LearnerEvent)[]) => {
  const here = new Set(events.map((event) => canonicalJson(answerIn(event as ProgressEvent))))
  return log.every((event) => here.has(canonicalJson(event)))
}

/** Does one lesson, answer or choice, whichever card comes first, and leaves. False if there is nothing to do now. */
async function answerOne(page: Page): Promise<boolean> {
  const start = page.locator('.home-action:enabled').first()
  if ((await page.locator('.home-action:enabled').count()) === 0) return false
  await start.click()
  const card = page.locator('article.card')
  await card.waitFor()
  if ((await card.getAttribute('data-testid')) === 'choice-card') {
    await page.locator('.choices.characters .choice').first().click()
    await page.waitForTimeout(1500)
    const next = page.locator('.choice-card .choice.primary')
    if (await next.isVisible()) await next.click()
  } else {
    await page.locator('.choice.primary').click()
    await page.locator('.choice.good').click()
  }
  await page.waitForTimeout(300)
  if (await page.locator('.session-end').isVisible()) await page.locator('.session-end').click()
  await ready(page)
  return true
}

async function download(page: Page, name: string): Promise<string> {
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name }).click()
  return readFileSync((await (await waiting).path())!, 'utf-8')
}
async function choose(page: Page, content: string) {
  await page.goto(`${ADDRESS}#/import`)
  await page.locator('input[type=file]').setInputFiles({ name: 'huiyi-progress.json', mimeType: 'application/json', buffer: Buffer.from(content) })
  await page.getByTestId('import-preview').waitFor()
}

let failed = false
const check = (name: string, passed: boolean, detail = '') => {
  if (!passed) failed = true
  console.log(`  ${passed ? 'ok    ' : 'FAILED'} ${name}${detail && `: ${detail}`}`)
}

async function tryRecorded(browser: Browser) {
  const page = await pageWith(browser, null)
  await page.goto(ADDRESS)
  await ready(page)
  await choose(page, text)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await page.getByText('Imported.').waitFor()
  await page.goto(ADDRESS)
  await page.reload()
  await ready(page)
  const dues = duesNew(given)
  const contents = (events: ProgressEvent[]) => canonicalJson(events.map(canonicalJson).sort())
  const verify = (stage: string, events: ProgressEvent[]) => {
    check(stage, contents(events) === contents(given) && sameDues(duesNew(events), dues),
      `${events.length} events, ${dues.size} card dates compared`)
  }
  verify('import and reload', await saved(page))
  verify('download', (await readFile(await download(page, 'Download progress'))).events)
  await page.context().close()
}

async function tryAll(browser: Browser) {
  const page = await pageWith(browser, stored)
  await page.goto(ADDRESS)
  await ready(page)
  let events = await saved(page)
  check('normal move', holdsFile(events) && events.length === log.length && sameDues(duesNew(events), expected), `${events.length} of ${log.length} events, ${expected.size} cards due when they were`)
  check('original kept byte for byte', (await entryOf(page))!.endsWith(`"log":${stored}}`))
  const answered = await answerOne(page)
  events = await saved(page)
  check('practice after the move', answered ? events.length > log.length : events.length === log.length, answered ? `${events.length - log.length} more events` : 'nothing to practice now')

  await hang(page, true)
  await page.reload()
  await page.getByTestId('progress-problem').waitFor()
  check('storage stops answering after the move', (await page.getByTestId('progress-problem').getAttribute('data-place')) === 'unreachable' && (await page.getByTestId('progress').count()) === 0, 'an error, not the earlier progress')
  await hang(page, false)
  await page.reload()
  await ready(page)
  check('and answers again', (await saved(page)).length === events.length, `${events.length} events`)

  // An earlier version saved something else: one answer fewer, and the marker is gone.
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify([...log.slice(0, -1), { ...log.at(-1)!, at: new Date(Date.parse(log.at(-1)!.at) + 1000).toISOString() }])] as const)
  await page.reload()
  await page.getByTestId('copy-new').waitFor()
  await page.getByTestId('copy-new').getByRole('button', { name: 'Keep this copy' }).click()
  const warning = await page.getByTestId('copy-confirm').locator('[role=alert]').textContent()
  const other = parseLog(await download(page, 'Download the other copy'))
  await page.getByRole('button', { name: 'Keep this and delete the other' }).click()
  await ready(page)
  check('choosing a copy', other.length === log.length && holdsFile(await saved(page)), `said “${warning}”`)

  await serve(page, 'undo')
  await page.reload()
  await ready(page)
  const back = parseLog(await entryOf(page))
  check('undo before any skip', back.length === events.length && holdsFile(back) && sameDues(duesOf(replay(reconcile(back, data))), duesNew(events)), `${back.length} of ${events.length} events back in the earlier format`)
  await serve(page, 'app')
  await page.reload()
  await ready(page)
  events = await saved(page)
  const dues = duesNew(events)

  await page.goto(`${ADDRESS}#/word/${encodeURIComponent('不是')}`)
  await page.getByTestId('skip-word').click()
  await page.getByText('Restore').waitFor()
  const skipped = replayEvents(await saved(page), data).state
  await page.goto(`${ADDRESS}#/skipped`)
  await page.getByTestId('skipped-words').getByRole('button', { name: 'Restore' }).click()
  await page.getByText('No skipped words').waitFor()
  events = await saved(page)
  const restored = replayEvents(events, data).state
  check('skip and restore', skipped.skipped.size === 1 && restored.skipped.size === 0 && sameDues(duesOf(skipped), dues) && sameDues(duesOf(restored), dues), 'no date moved')

  await page.goto(`${ADDRESS}#/`)
  await ready(page)
  await failSaves(page, false)
  const exported = await download(page, 'Download progress')
  const parsed = await readFile(exported)
  check('export', canonicalJson(parsed.events.map(({ id }) => id).sort()) === canonicalJson(events.map(({ id }) => id).sort()), `${parsed.events.length} events, ${(exported.length / 1024).toFixed(0)} KB`)
  await choose(page, text)
  check('the file itself, imported where it was moved', (await page.getByTestId('import-preview').textContent())!.includes('already here'), 'nothing to add')

  for (const [name, content, count] of [['import of the export', exported, events.length], ['import of the old file after the switch', text, log.length]] as const) {
    const elsewhere = await pageWith(browser, null)
    await elsewhere.goto(ADDRESS)
    await ready(elsewhere)
    await choose(elsewhere, content)
    await elsewhere.getByRole('button', { name: 'Import', exact: true }).click()
    await elsewhere.getByText('Imported.').waitFor()
    await elsewhere.goto(`${ADDRESS}#/`)
    await elsewhere.reload()
    await ready(elsewhere)
    const there = await saved(elsewhere)
    check(name, there.length === count && holdsFile(there) && sameDues(duesNew(there), content === text ? expected : dues), `${there.filter(isLearning).length} answers, every due date the same`)
    await elsewhere.context().close()
  }
  await page.context().close()

  const stuck = await pageWith(browser, stored)
  await hang(stuck, true)
  await stuck.goto(ADDRESS)
  await ready(stuck)
  const untouched = (await entryOf(stuck)) === stored
  const more = await answerOne(stuck)
  const old = parseLog(await entryOf(stuck))
  check('a move that cannot finish', untouched && (await stuck.getByTestId('storage-note').isVisible()) && holdsFile(old) && (!more || old.length > log.length), 'practice goes on in the earlier storage')
  await hang(stuck, false)
  await stuck.reload()
  await ready(stuck)
  check('and is made the next time', (await saved(stuck)).length === old.length, `${old.length} events`)
  await stuck.context().close()
}

const NAME = file.split('/').pop()
if (options.includes('--open')) {
  const browser = await chromium.launch({ headless: false })
  const page = await pageWith(browser, stored)
  if (options.includes('--stuck')) await hang(page, true)
  if (options.includes('--two-copies') || options.includes('--undo')) {
    await page.goto(ADDRESS)
    await ready(page)
  }
  if (options.includes('--two-copies')) {
    const [first] = log
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify([...log.slice(0, -1), { ...first, at: new Date().toISOString() }])] as const)
  }
  if (options.includes('--undo')) await serve(page, 'undo')
  await page.goto(ADDRESS)
  await page.reload()
  console.log(`A copy of ${NAME} is open in a temporary window. Close it to stop.`)
  await page.waitForEvent('close', { timeout: 0 })
  await browser.close()
} else {
  console.log(`${NAME}: ${given.length} events (${legacy ? 'v1' : 'current'})`)
  for (const type of [chromium, webkit]) {
    const browser = await type.launch()
    console.log(`\n${type.name()}`)
    try {
      if (legacy) await tryAll(browser)
      else await tryRecorded(browser)
    } catch (error) {
      check('it ran to the end', false, (error as Error).message.split('\n')[0])
    } finally {
      await browser.close()
    }
  }
  console.log(failed ? '\nSomething differs.' : '\nEverything as expected.')
  if (failed) process.exit(1)
}
