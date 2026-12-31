// Missing evidence must never become an unaided answer. A due 尴尬 reading is
// revealed without a grade while cue storage fails in different ways. Afterwards
// the review is either held (no grade invented) or graded as assisted: the card
// keeps step 1, due on day 3, never step 2 on day 11.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { pressAndSettle } from './heard.ts'
import { replay, type LearnerEvent } from '../src/model/learner.ts'
import { cueKeys, savedEvents } from './saved.ts'

const DAY = 864e5
const now = Date.UTC(2026, 11, 20, 12)
const seed = { kind: 'review', card: 'read', word: '尴尬', pinyin: 'gan1 ga4', answer: 'got', first: true, at: new Date(now - 4 * DAY).toISOString() }

type Failure = 'getItem' | 'setItem'
/** Installs, on every later page load, a storage method that throws for the named keys. */
const failing = (context: BrowserContext, methods: Failure[], prefixes: string[]) =>
  context.addInitScript(([methods, prefixes]) => {
    for (const method of methods) {
      const real = Storage.prototype[method as Failure] as (...args: string[]) => string | null
      ;(Storage.prototype as unknown as Record<string, unknown>)[method] = function (this: Storage, key: string, ...rest: string[]) {
        if (prefixes.some(prefix => String(key).startsWith(prefix))) throw new DOMException('refused', 'SecurityError')
        return real.call(this, key, ...rest)
      }
    }
  }, [methods, prefixes] as [Failure[], string[]])

async function start(context: BrowserContext, event: object = seed): Promise<Page> {
  await context.clock.setFixedTime(now)
  await context.addInitScript(([event]) => {
    if (localStorage.getItem('test.seeded')) return
    localStorage.setItem('test.seeded', '1')
    localStorage.setItem('huiyi.events.v1', JSON.stringify([event]))
  }, [event])
  const page = await context.newPage()
  await page.goto('/')
  await expect(page.locator('.review-action')).toBeEnabled()
  return page
}

const review = (page: Page) => pressAndSettle(page.locator('.review-action'))
const show = (page: Page) => page.getByRole('button', { name: 'Show answer', exact: true }).click()
const got = (page: Page) => page.getByRole('button', { name: /^Got it/ }).click()
const retries = async (page: Page) => (await savedEvents(page)).filter(event => event.word === '尴尬' && event.first === false)

async function card(page: Page) {
  const state = replay((await savedEvents(page)) as unknown as LearnerEvent[]).cards.get('read|尴尬|gan1 ga4')
  return { step: state?.step, dueDay: state && Math.round((state.due - Date.parse(seed.at)) / DAY) }
}

/** After the reload, a held review has no grade; a graded one is assisted and advances nothing. */
async function expectNoUnaidedCredit(page: Page) {
  await page.reload()
  await page.waitForTimeout(300)
  if (await page.locator('.review-action').isEnabled()) {
    await review(page)
    await show(page)
    await got(page)
    await expect.poll(async () => (await retries(page)).length).toBe(1)
    expect((await retries(page))[0]).toMatchObject({ answer: 'got', primed: true })
  } else expect(await retries(page)).toHaveLength(0)
  expect(await card(page)).toEqual({ step: 1, dueDay: 3 })
}

async function abandonedReveal(page: Page) {
  await review(page)
  await show(page)
  await expect(page.getByTestId('read-card').locator('rt').first()).toBeVisible()
}

test('control: intact storage holds the review after an abandoned reveal and reload', async ({ context }) => {
  const page = await start(context)
  await abandonedReveal(page)
  await page.reload()
  await expect(page.locator('.review-action')).toBeDisabled()
  expect(await retries(page)).toHaveLength(0)
})

test('cue reads that throw after an abandoned reveal grant no unaided credit', async ({ context }) => {
  const page = await start(context)
  await abandonedReveal(page)
  await failing(context, ['getItem'], ['huiyi.cue'])
  await expectNoUnaidedCredit(page)
})

test('cue writes that always throw leave no unaided credit after reload', async ({ context }) => {
  await failing(context, ['setItem'], ['huiyi.cue'])
  const page = await start(context)
  await abandonedReveal(page)
  await expectNoUnaidedCredit(page)
})

test('every cue store failing leaves no unaided credit after reload', async ({ context }) => {
  await failing(context, ['setItem'], ['huiyi.cue', 'huiyi.tab'])
  const page = await start(context)
  await abandonedReveal(page)
  await expectNoUnaidedCredit(page)
})

test('a write that fails only at the reveal, then recovers on reload, is still remembered', async ({ context }) => {
  const page = await start(context)
  await review(page)
  await page.evaluate(() => {
    const real = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (String(key).startsWith('huiyi.cue')) throw new DOMException('full', 'QuotaExceededError')
      return real.call(this, key, value)
    }
  })
  await show(page)
  await expectNoUnaidedCredit(page)
})

test('a successful cue write followed by failing reads cannot make the planned question unaided', async ({ context }) => {
  const first = await start(context)
  await review(first)
  const second = await context.newPage()
  await second.goto('/#/word/尴尬')
  await expect(second.getByTestId('word-page')).toContainText(/gān\s*gà/)
  await first.evaluate(() => {
    const real = Storage.prototype.getItem
    Storage.prototype.getItem = function (key) {
      if (String(key).startsWith('huiyi.cue')) throw new DOMException('refused', 'SecurityError')
      return real.call(this, key)
    }
  })
  await show(first)
  await got(first)
  await expect.poll(async () => (await retries(first)).length).toBe(1)
  expect((await retries(first))[0]).toMatchObject({ answer: 'got', primed: true })
  expect(await card(first)).toEqual({ step: 1, dueDay: 3 })
})

test('same-tab cues survive temporarily failing reads', async ({ context }) => {
  const page = await start(context)
  await page.goto('/#/word/尴尬')
  await expect(page.getByTestId('word-page')).toContainText(/gān\s*gà/)
  await page.evaluate(() => {
    const real = Storage.prototype.getItem
    Storage.prototype.getItem = function (key) {
      if (String(key).startsWith('huiyi.cue')) throw new DOMException('refused', 'SecurityError')
      return real.call(this, key)
    }
    location.hash = '#/progress'
    location.hash = '#/'
  })
  await expect(page.locator('.review-action')).toBeDisabled()
})

/** An unrelated preview in another tab, so that a cue item exists whose read can then fail. */
async function unrelatedCue(context: BrowserContext, page: Page) {
  const other = await context.newPage()
  await other.goto('/#/word/他')
  await expect.poll(() => cueKeys(page)).toContain('w:他|ta1')
}

const failReads = (page: Page) =>
  page.evaluate(() => {
    const real = Storage.prototype.getItem
    Storage.prototype.getItem = function (key) {
      if (String(key).startsWith('huiyi.cue')) throw new DOMException('refused', 'SecurityError')
      return real.call(this, key)
    }
  })

test('a localStorage getter that throws after reads worked cannot make the planned question unaided', async ({ context }) => {
  const first = await start(context)
  await review(first)
  const second = await context.newPage()
  await second.goto('/#/word/尴尬')
  await expect(second.getByTestId('word-page')).toContainText(/gān\s*gà/)
  await first.evaluate(() => Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('refused', 'SecurityError') } }))
  await show(first)
  await got(first)
  await expect.poll(async () => (await retries(first)).length).toBe(1)
  expect((await retries(first))[0]).toMatchObject({ answer: 'got', primed: true })
  expect(await card(first)).toEqual({ step: 1, dueDay: 3 })
})

test('a relearning question stays usable and earns no independent credit when cue reads fail', async ({ context }) => {
  const missed = { ...seed, answer: 'missed', at: new Date(now - 60_000).toISOString() }
  const page = await start(context, missed)
  expect((await card(page)).step).toBe(-1)
  await review(page)
  await unrelatedCue(context, page)
  await failReads(page)
  await show(page)
  await got(page)
  await expect.poll(async () => (await retries(page)).length).toBe(1)
  expect((await retries(page))[0].primed).toBeUndefined() // relearning is never primed
  expect((await card(page)).step).toBeGreaterThanOrEqual(0) // so it leaves relearning
})

test('persistently failing reads do not restart the 30-minute window forever', async ({ context }) => {
  const page = await start(context)
  await review(page)
  await unrelatedCue(context, page)
  await failReads(page)
  await page.evaluate(() => { location.hash = '#/progress' })
  await page.evaluate(() => { location.hash = '#/practice' }) // a failed read is seen now
  await context.clock.setFixedTime(now + 31 * 60_000)
  await show(page)
  await got(page)
  await expect.poll(async () => (await retries(page)).length).toBe(1)
  expect((await retries(page))[0].primed).toBeUndefined()
  expect(await card(page)).toMatchObject({ step: 2, dueDay: 11 })
})
