// Measures the app on emulated phones with a long history, the earlier
// storage beside the new one:
//
//   npm run phones -- FILE [old | new]     (a progress file of either format)
//
// The phones are a Pixel 7 and an iPhone 13 in Chromium with the processor
// slowed to a fourth and a sixth, and an iPhone 13 in WebKit, Safari's engine,
// at full speed (WebKit cannot be slowed). They stand in for real phones: they
// do not have a phone's storage chip, memory or Safari itself.
//
// For each it prints how long opening the app takes, the first opening (which
// moves the progress) and later ones; how long after an answer the next card
// shows and the answer is stored; and how many answers were kept when the
// page was closed right after the tap. Exits 1 if one is missing.
//
// Temporary browsers, no port, nothing sent. Lesson data from HUIYI_DATA or
// ../data/build/mvp.

import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium, devices, webkit, type Page } from '@playwright/test'
import { build } from 'vite'
import { KEY, savedEvents } from '../e2e/saved.ts'
import type { ProgressEvent } from '../src/model/events.ts'
import { answerIn } from '../src/model/moveProgress.ts'
import { readFile } from '../src/model/transfer.ts'

const file = process.argv[2]
if (!file) {
  console.log('Give a progress file: npm run phones -- FILE')
  process.exit(1)
}
const { events } = await readFile(readFileSync(file, 'utf-8'))
const log = JSON.stringify((events as ProgressEvent[]).map(answerIn))
const now = Math.max(...events.map((event) => Date.parse(event.at))) + 86_400_000
console.log(`${events.length} events, ${Math.round(log.length / 1024)} KB in the earlier storage`)

process.env.HUIYI_DATA = resolve(process.env.HUIYI_DATA ?? '../data/build/mvp')
const builds = { new: 'dist-e2e-phones', old: 'dist-e2e-phones-old' }
for (const [name, outDir] of Object.entries(builds)) {
  if (name === 'old') process.env.VITE_STORAGE = 'old'
  await build({ logLevel: 'error', build: { outDir, emptyOutDir: true } })
}

const ADDRESS = 'https://phones.invalid/' // answered here, never sent
const ANSWERS = 8
const CLOSINGS = 3
const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
const times = (values: number[]) => (values.length ? `${Math.round(middle(values))} ms (slowest ${Math.round(Math.max(...values))})` : 'none')
let failed = false

const ready = (page: Page) => page.getByTestId('progress').waitFor({ timeout: 120_000 })
const countSaved = async (page: Page, storage: string) =>
  storage === 'old' ? page.evaluate((key) => (JSON.parse(localStorage.getItem(key)!) as unknown[]).length, KEY) : (await savedEvents(page)).length

/** Brings the open card to the point where one tap answers it; returns that button. */
async function reveal(page: Page) {
  const card = page.locator('article.card')
  await card.waitFor()
  if ((await card.getAttribute('data-testid')) === 'choice-card') return page.locator('.choices.characters .choice').first()
  await page.locator('.choice.primary').click()
  const good = page.locator('.choice.good')
  await good.waitFor()
  return good
}

async function measure(name: string, engine: 'chromium' | 'webkit', device: string, slowdown: number, storage: 'new' | 'old') {
  const browser = await { chromium, webkit }[engine].launch()
  const { defaultBrowserType: _, ...phone } = devices[device]
  const context = await browser.newContext({ ...phone, locale: 'en-US' })
  await context.clock.setFixedTime(new Date(now))
  // Event times come from the browser's own clock, which the fixed date leaves alone.
  await context.addInitScript(() => {
    const marks = { tap: 0, stored: 0, shown: 0 }
    Object.assign(window, { marks })
    const time = () => new Event('time').timeStamp
    addEventListener('click', () => {
      marks.tap = time()
      marks.stored = marks.shown = 0
      requestAnimationFrame(() => requestAnimationFrame(() => (marks.shown = time())))
    }, true)
    const transaction = IDBDatabase.prototype.transaction
    IDBDatabase.prototype.transaction = function (...given) {
      const made = transaction.apply(this, given)
      if (given[1] === 'readwrite') made.addEventListener('complete', () => (marks.stored = time()))
      return made
    }
    const setItem = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      setItem.call(this, key, value)
      if (key === 'huiyi.events.v1') marks.stored = time()
    }
  })
  await context.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url())
    const path = join(builds[storage], pathname === '/' ? 'index.html' : decodeURIComponent(pathname))
    return existsSync(path) ? route.fulfill({ path }) : pathname === '/blank' ? route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }) : route.abort()
  })
  const openPage = async () => {
    const page = await context.newPage()
    if (slowdown > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: slowdown })
    return page
  }
  let page = await openPage()
  await page.goto(`${ADDRESS}blank`)
  await page.evaluate(([key, value]) => localStorage.setItem(key!, value!), [KEY, log])
  const openings: number[] = []
  for (let time = 0; time < 3; time++) {
    const started = performance.now()
    await page.goto(ADDRESS)
    await ready(page)
    openings.push(performance.now() - started)
    if ((await countSaved(page, storage)) !== events.length) throw new Error('the saved progress differs')
    await page.goto(`${ADDRESS}blank`)
  }
  await page.goto(ADDRESS)
  await ready(page)
  await page.locator('.home-action:enabled').first().click()
  const shown: number[] = []
  const stored: number[] = []
  for (let answer = 0; answer < ANSWERS; answer++) {
    const button = await reveal(page)
    const isChoice = await button.evaluate((element) => element.closest('.characters') !== null)
    await button.click()
    if (isChoice) {
      const next = page.locator('.choice-card .choice.primary')
      await page.waitForTimeout(1200)
      if (await next.isVisible()) await next.click()
      await page.waitForTimeout(500)
      continue // stored after a pause, not after the tap
    }
    const marks = await page.waitForFunction(() => {
      const { marks } = window as unknown as { marks: { tap: number; stored: number; shown: number } }
      return marks.stored && marks.shown ? marks : null
    }, null, { polling: 20 }).then((handle) => handle.jsonValue())
    shown.push(marks!.shown - marks!.tap)
    stored.push(marks!.stored - marks!.tap)
    await page.waitForTimeout(150)
  }
  let kept = 0
  for (let closing = 0; closing < CLOSINGS; closing++) {
    const button = await reveal(page)
    const before = await countSaved(page, storage)
    await button.evaluate((element) => (element as HTMLElement).click())
    await page.close()
    page = await openPage()
    await page.goto(ADDRESS)
    await ready(page)
    await page.waitForTimeout(500) // an answer noted at the tap is stored once the app is open
    const after = await countSaved(page, storage)
    if (after > before) kept++
    else {
      failed = true
      console.log(`FAILED ${name}: ${before} events before the tap, ${after} after`)
    }
    await page.locator('.home-action:enabled').first().click()
  }
  console.log(`${name.padEnd(30)} ${storage} | first opening ${Math.round(openings[0])} ms, later ${times(openings.slice(1))} | next card ${times(shown)} | stored ${times(stored)} | closed right after the tap: ${kept} of ${CLOSINGS} kept`)
  await browser.close()
}

for (const storage of (['old', 'new'] as const).filter((each) => !process.argv[3] || process.argv[3] === each)) {
  await measure('Pixel 7, processor 1/4', 'chromium', 'Pixel 7', 4, storage)
  await measure('Pixel 7, processor 1/6', 'chromium', 'Pixel 7', 6, storage)
  await measure('iPhone 13 screen, 1/6', 'chromium', 'iPhone 13', 6, storage)
  await measure('iPhone 13, WebKit, full speed', 'webkit', 'iPhone 13', 1, storage)
}
if (failed) process.exit(1)
