// Pronunciation cues must cross tabs and reloads, and each attempt freezes its own help.
// A due 尴尬 reading is seeded 4 days after a first success (due on day 3), then helped or not.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { onlyLessons } from './familiar.ts'
import { pressAndSettle } from './heard.ts'
import { replay, type LearnerEvent } from '../src/model/learner.ts'
import { cueKeys, savedEvents } from './saved.ts'

const DAY = 864e5
const MINUTE = 6e4
const now = Date.UTC(2026, 11, 20, 12)
const seed = { kind: 'review', card: 'read', word: '尴尬', pinyin: 'gan1 ga4', answer: 'got', first: true, at: new Date(now - 4 * DAY).toISOString() }
const KEY = '尴尬|gan1 ga4'

async function start(context: BrowserContext, log: object[] = [seed]): Promise<Page> {
  await context.clock.setFixedTime(now)
  await context.addInitScript(log => {
    if (localStorage.getItem('test.seeded')) return
    localStorage.setItem('test.seeded', '1')
    localStorage.setItem('huiyi.events.v1', JSON.stringify(log))
  }, log)
  const page = await context.newPage()
  await page.goto('/')
  await expect(page.locator(log.length ? '.review-action' : '.cta')).toBeEnabled()
  return page
}

const review = (page: Page) => pressAndSettle(page.locator('.review-action'))
const show = (page: Page) => page.getByRole('button', { name: 'Show answer', exact: true }).click()
const got = (page: Page) => page.getByRole('button', { name: /^Got it/ }).click()
const retries = async (page: Page) => (await savedEvents(page)).filter(event => event.word === '尴尬' && event.first === false)

/** What replaying the saved log says about the 尴尬 reading card. */
async function card(page: Page) {
  const log = (await savedEvents(page)) as unknown as LearnerEvent[]
  const state = replay(log).cards.get('read|' + KEY)
  return { step: state?.step, dueDay: state && Math.round((state.due - Date.parse(seed.at)) / DAY) }
}

async function lookup(tab: Page, source: 'dictionary' | 'progress') {
  if (source === 'dictionary') {
    await tab.goto('/#/word/尴尬')
    await expect(tab.getByTestId('word-page')).toContainText(/gān\s*gà/)
  } else {
    await tab.goto('/')
    await tab.locator('#wordsIntroduced').click()
    await expect(tab.locator('.breakdown li').first()).toContainText('尴尬')
    await expect(tab.locator('.breakdown li').first()).toContainText(/gān\s*gà/)
  }
}

for (const source of ['dictionary', 'progress'] as const) {
  test('a second tab previewing 尴尬 from ' + source + ' makes the open review assisted', async ({ context }) => {
    const first = await start(context)
    await review(first)
    await expect(first.getByTestId('read-card')).toBeVisible()
    const second = await context.newPage()
    await lookup(second, source)
    await show(first)
    await got(first)
    await expect.poll(async () => (await retries(first)).length).toBe(1)
    expect((await retries(first))[0]).toMatchObject({ answer: 'got', primed: true })
    expect(await card(first)).toEqual({ step: 1, dueDay: 3 })
  })
}

test('an abandoned reveal survives a reload and holds the still-due review', async ({ context }) => {
  const page = await start(context)
  await review(page)
  await show(page)
  await expect(page.getByTestId('read-card').locator('rt').first()).toBeVisible()
  await page.goto('/')
  await page.reload()
  await expect(page.locator('.review-action')).toBeDisabled()
  await expect(page.getByTestId('held')).toBeVisible()
  expect(await retries(page)).toHaveLength(0)
  await context.clock.setFixedTime(now + 30 * MINUTE - 1)
  await page.reload()
  await expect(page.locator('.review-action')).toBeDisabled()
  await context.clock.setFixedTime(now + 30 * MINUTE)
  await page.reload()
  await expect(page.locator('.review-action')).toBeEnabled()
  await review(page)
  await show(page)
  await got(page)
  await expect.poll(async () => (await retries(page)).length).toBe(1)
  expect((await retries(page))[0].primed).toBeUndefined()
  expect(await card(page)).toMatchObject({ step: 2, dueDay: 11 })
})

test('pausing after the reveal and resuming still grades as unaided', async ({ context }) => {
  const page = await start(context)
  await review(page)
  await show(page)
  await page.evaluate(() => { location.hash = '#/' })
  await review(page) // the paused session resumes at the same revealed card
  await expect(page.getByTestId('read-card').locator('.good')).toBeVisible()
  await got(page)
  await expect.poll(async () => (await retries(page)).length).toBe(1)
  expect((await retries(page))[0].primed).toBeUndefined()
  expect(await card(page)).toMatchObject({ step: 2, dueDay: 11 })
})

test('a lookup after the reveal cannot erase unaided credit', async ({ context }) => {
  const first = await start(context)
  await review(first)
  await show(first)
  const second = await context.newPage()
  await lookup(second, 'dictionary')
  await got(first)
  await expect.poll(async () => (await retries(first)).length).toBe(1)
  expect((await retries(first))[0].primed).toBeUndefined()
  expect(await card(first)).toMatchObject({ step: 2, dueDay: 11 })
})

test('a lookup before the reveal in the same tab still assists', async ({ context }) => {
  const page = await start(context)
  await review(page)
  await page.evaluate(() => { location.hash = '#/word/尴尬' })
  await expect(page.getByTestId('word-page')).toContainText(/gān\s*gà/)
  await page.evaluate(() => { location.hash = '#/practice' })
  await show(page)
  await got(page)
  await expect.poll(async () => (await retries(page)).length).toBe(1)
  expect((await retries(page))[0]).toMatchObject({ primed: true })
})

test('an unrelated word in a second tab does not assist', async ({ context }) => {
  const first = await start(context)
  await review(first)
  const second = await context.newPage()
  await second.goto('/#/word/他')
  await expect(second.getByTestId('word-page')).toBeVisible()
  await show(first)
  await got(first)
  await expect.poll(async () => (await retries(first)).length).toBe(1)
  expect((await retries(first))[0].primed).toBeUndefined()
  expect(await card(first)).toMatchObject({ step: 2, dueDay: 11 })
})

test('two tabs previewing different words do not overwrite each other', async ({ context }) => {
  const writer = await start(context)
  const [second, third] = await Promise.all([context.newPage(), context.newPage()])
  await Promise.all([second.goto('/#/word/尴尬'), third.goto('/#/word/他')])
  await expect(second.getByTestId('word-page')).toContainText(/gān\s*gà/)
  await expect(third.getByTestId('word-page')).toBeVisible()
  await writer.evaluate(() => { location.hash = '#/progress' })
  await writer.evaluate(() => { location.hash = '#/' })
  await expect(writer.locator('.review-action')).toBeDisabled()
})

test('a reset in the writing tab clears previews made in another tab', async ({ context }) => {
  const writer = await start(context)
  const other = await context.newPage()
  await other.goto('/#/word/尴尬')
  await expect(other.getByTestId('word-page')).toContainText(/gān\s*gà/)
  const cues = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('huiyi.cue')).length)
  await expect.poll(() => cues(writer)).toBeGreaterThan(0)
  writer.on('dialog', dialog => dialog.accept())
  await writer.getByRole('button', { name: 'Reset progress' }).click()
  await expect.poll(async () => (await savedEvents(writer)).length).toBe(0)
  await expect.poll(() => cues(other)).toBe(0)
})

for (const isReset of [true, false]) {
  test(isReset ? 'what a tab closed during a reset leaves behind does not count: the new learner’s answer is unaided' : 'without the reset, the same look makes the same answer assisted', async ({ context }) => {
    await onlyLessons(context, ['不'])
    const page = await start(context, [])
    await page.evaluate(() => { location.hash = '#/word/不' })
    await expect.poll(() => cueKeys(page)).toContain('w:不|bu4')
    await page.evaluate(() => { location.hash = '#/' })
    if (isReset) {
      const kept = () => page.evaluate(() => Object.entries(localStorage).filter(([name]) => name.startsWith('huiyi.cue.')))
      const old = await kept()
      page.on('dialog', dialog => dialog.accept())
      await page.getByRole('button', { name: 'Reset progress' }).click()
      await expect.poll(kept).toEqual([])
      await page.evaluate(entries => entries.forEach(([name, time]) => localStorage.setItem(name, time)), old) // as if closed before they went
      expect(old.map(([name]) => name).join()).toContain('w:不|bu4')
    }
    await page.reload()
    await pressAndSettle(page.locator('.cta'))
    await show(page)
    await expect(page.getByText('You saw this reading recently.', { exact: false })).toHaveCount(isReset ? 0 : 1)
    await page.getByRole('button', { name: isReset ? /^Got it/ : 'Continue', exact: !isReset }).click()
    await expect.poll(async () => (await savedEvents(page)).filter(event => event.kind === 'lesson').map(({ recognition, primed }) => [recognition, primed]))
      .toEqual([isReset ? ['read_correct', undefined] : ['not_yet', true]])
  })
}

test('blocked local storage keeps this tab’s cue and never invents an unaided answer', async ({ context }) => {
  await context.addInitScript(() => {
    // Only the cue keys fail; the app's own saves keep working.
    const real = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (String(key).startsWith('huiyi.cue')) throw new DOMException('blocked', 'SecurityError')
      return real.call(this, key, value)
    }
  })
  const page = await start(context)
  await page.goto('/#/word/尴尬')
  await expect(page.getByTestId('word-page')).toContainText(/gān\s*gà/)
  await page.evaluate(() => { location.hash = '#/' })
  await expect(page.locator('.review-action')).toBeDisabled()
})
