// Anything showing pinyin or a meaning records it when it appears, when it
// goes away and on `pagehide`: the 30 minutes run from the last look
// (docs/learning-design.md, "Independent reading checks").
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { cueRecord, KEY, savedEvents } from './saved.ts'

const DAY = 864e5
const MINUTE = 6e4
const NOW = Date.UTC(2026, 11, 20, 12)
const LATER = NOW + 35 * MINUTE
const ago = (time: number) => new Date(time).toISOString()
/** A reading review that falls due while the thing under test is still on screen. */
const read = (word: string, pinyin: string, due = NOW + 20 * MINUTE) =>
  ({ kind: 'review', card: 'read', word, pinyin, answer: 'got', first: true, at: ago(due - 3 * DAY) })
const taught = (number: number, word: string, pinyin: string, reading: string, time: number) =>
  ({ kind: 'lesson', at: ago(time), lesson: number, word, pinyin, readings: [reading], recognition: 'read_correct' })
const unknownGe = { kind: 'vocab', word: '个', pinyin: 'ge4', answer: 'new', at: ago(NOW - 20 * DAY) }
// 多's character choice is due, its reading card is not; 的 only supplies a wrong option.
const choiceDue = [taught(65, '多', 'duo1', '多|duo1', NOW - 2 * DAY), taught(1, '的', 'de5', '的|de5', NOW - MINUTE)]

async function start(context: BrowserContext, page: Page, seed: object[], lessons?: string[]) {
  page.on('pageerror', error => { throw error })
  if (lessons) await context.route('**/lessons.json', async route => {
    const all = await (await route.fetch()).json() as { word: string }[]
    await route.fulfill({ json: all.filter(each => lessons.includes(each.word)) })
  })
  await context.clock.setFixedTime(NOW)
  await context.addInitScript(([key, value]) => {
    if (location.protocol === 'about:' || localStorage.getItem('test.seeded')) return
    localStorage.setItem('test.seeded', '1')
    localStorage.setItem(key, value)
  }, [KEY, JSON.stringify(seed)])
  await page.goto('/')
  await expect(page.locator('.cta')).toBeVisible()
}

const go = (page: Page, hash: string) => page.evaluate(hash => { location.hash = hash }, hash)
const show = (page: Page) => page.getByRole('button', { name: 'Show answer', exact: true }).click()
const review = (page: Page) => page.locator('.review-action').click()
const later = (page: Page) => page.clock.setFixedTime(LATER)
/** Leaves what is on screen, then starts the app afresh. A reload runs no cleanup, only `pagehide`. */
async function leave(page: Page, how: 'by link' | 'by reload') {
  if (how === 'by link') {
    await go(page, '#/about')
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/About/i)
  }
  await page.goto('about:blank')
  await page.goto('/#/')
  await expect(page.locator('.cta, [data-testid=placement]').first()).toBeVisible()
}
/** The due check: Home holds the review back. */
async function expectHeld(page: Page) {
  await expect(page.getByTestId('held')).toBeVisible()
  await expect(page.locator('.review-action')).toBeDisabled()
}
/** When the cue ending in `name` was last made. */
const stamped = async (page: Page, name: RegExp) =>
  Math.max(0, ...(await cueRecord(page)).filter(([key]) => name.test(key)).map(([, time]) => time))

async function quickCheck(page: Page) {
  await go(page, '#/placement')
  const flow = page.getByTestId('placement')
  await flow.getByRole('button', { name: 'Begin' }).click()
  await flow.locator('.word-toggle').first().click()
  await flow.getByRole('button', { name: 'Next' }).click()
  await flow.getByRole('button', { name: /Stop tapping/ }).click()
  await flow.getByRole('button', { name: 'Quick check first' }).click()
  await expect(page.getByTestId('placement-check')).toBeVisible()
  return (await flow.locator('.hanzi-large').textContent())!
}
const displayOf = (page: Page, word: string) => page.evaluate(async word =>
  (await (await fetch('/lesson_words.json')).json()).find((each: { simplified: string }) => each.simplified === word).display as string, word)
async function pick(page: Page, display: string) {
  await page.getByTestId('placement').locator('.choice').filter({ has: page.getByText(display, { exact: true }) }).click()
}

for (const how of ['by link', 'by reload'] as const) {
  for (const [surface, hash, word, pinyin] of [
    ['word entry', '#/word/校长', '校长', 'xiao4 zhang3'],
    ['character entry', '#/character/他', '他', 'ta1'],
  ]) {
    test(`${surface}, left ${how}, holds ${word}`, async ({ context, page }) => {
      await start(context, page, [read(word, pinyin)])
      await go(page, hash)
      await expect(page.locator('.pinyin, rt').first()).toBeVisible()
      await later(page)
      await leave(page, how)
      await expectHeld(page)
    })
  }

  test(`sound clue on 请, left ${how}, holds 情`, async ({ context, page }) => {
    await start(context, page, [read('情', 'qing2')], ['请'])
    await page.locator('.cta').click()
    await show(page)
    await expect(page.getByTestId('sound-clue')).toContainText('情')
    await later(page)
    await leave(page, how)
    await expectHeld(page)
  })

  test(`revealed 银行 reading card, left ${how}, is held`, async ({ context, page }) => {
    await start(context, page, [read('银行', 'yin2 hang2', NOW - DAY)])
    await review(page)
    await show(page)
    await later(page)
    await leave(page, how)
    await expectHeld(page)
  })

  test(`revealed 请 lesson, left ${how}, is assisted the next time`, async ({ context, page }) => {
    await start(context, page, [], ['请'])
    await page.locator('.cta').click()
    await show(page)
    await later(page)
    await leave(page, how)
    await page.locator('.cta').click()
    await show(page)
    await expect(page.getByText('You saw this reading recently. This word stays in practice.')).toBeVisible()
  })

  test(`revealed 个 meaning card, left ${how}, is held`, async ({ context, page }) => {
    await start(context, page, [unknownGe], [])
    await review(page)
    await page.getByTestId('meaning-card').locator('.choice').click()
    await later(page)
    await leave(page, how)
    await expectHeld(page)
  })

  test(`a wrong 多 choice left on screen, left ${how}, holds the choice`, async ({ context, page }) => {
    await start(context, page, choiceDue, [])
    await review(page)
    const card = page.getByTestId('choice-card')
    await card.getByRole('button', { name: /的/ }).click()
    await expect(card).toHaveAttribute('data-picked', '的')
    await later(page)
    await leave(page, how)
    // The wrong answer was not continued, so it was not saved: the choice is still due.
    await expectHeld(page)
  })

  test(`an unanswered choice card, left ${how}, records its word’s pinyin again`, async ({ context, page }) => {
    await start(context, page, [...choiceDue, read('许多', 'xu3 duo1')], [])
    await review(page)
    await expect(page.getByTestId('choice-card').locator('.word-ruby')).toContainText('许')
    await later(page)
    await leave(page, how)
    expect(await stamped(page, /^a:w:许多\|/)).toBe(LATER)
    await expect(page.getByTestId('held')).toBeVisible()
  })

  test(`the closed Dictionary line on 多少, left ${how}, records 少 shǎo again`, async ({ context, page }) => {
    await start(context, page, [read('多少', 'duo1 shao5', NOW - DAY), read('少', 'shao3')])
    await review(page)
    await show(page)
    await expect(page.locator('.entries-also')).toBeVisible()
    await later(page)
    await leave(page, how)
    expect(await stamped(page, /^r:少\|shao3$/)).toBe(LATER)
    await expect(page.getByTestId('held')).toBeVisible()
  })

  test(`the open Dictionary panel on 银行, left ${how}, records 个 again`, async ({ context, page }) => {
    await start(context, page, [read('银行', 'yin2 hang2', NOW - DAY), read('个', 'ge4')])
    await review(page)
    await show(page)
    await page.locator('.entries > summary').click()
    await expect(page.locator('.entries[open]')).toContainText('[ge4]')
    await expect.poll(() => stamped(page, /^a:w:个\|ge4$/)).toBe(NOW)
    await later(page)
    await leave(page, how)
    expect(await stamped(page, /^a:w:个\|ge4$/)).toBe(LATER)
    await expect(page.getByTestId('held')).toBeVisible()
  })

  test(`a placement question, left ${how}, records its word again and stays unaided`, async ({ context, page }) => {
    await start(context, page, [])
    const word = await quickCheck(page)
    const display = await displayOf(page, word)
    await later(page)
    await leave(page, how)
    expect(await stamped(page, new RegExp(`^p:\\d+:w:${word}\\|`))).toBe(LATER)
    await go(page, '#/placement')
    await pick(page, display)
    await expect(page.getByTestId('placement-result')).toBeVisible()
    const draft = await page.evaluate(() => JSON.parse(sessionStorage.getItem('huiyi.placement.v1')!).draft)
    expect(Object.values(draft.answers)).toEqual([{ first: display, selected: display, assisted: false }])
  })

  test(`placement results, left ${how}, record their rows again`, async ({ context, page }) => {
    await start(context, page, [])
    const word = await quickCheck(page)
    await page.getByTestId('placement').locator('.choice').first().click()
    await expect(page.getByTestId('placement-result')).toBeVisible()
    const correct = page.locator('details.check-review > summary')
    if (await correct.count()) await correct.click()
    await expect(page.locator('.check-answer')).toContainText(word)
    await later(page)
    await leave(page, how)
    await expect.poll(() => stamped(page, new RegExp(`^p:result:w:${word}\\|`))).toBe(LATER)
  })
}

test('one entry followed by another holds the first, 校长', async ({ context, page }) => {
  await start(context, page, [read('校长', 'xiao4 zhang3')])
  await go(page, '#/word/校长')
  await expect(page.getByTestId('word-page')).toBeVisible()
  await later(page)
  await go(page, '#/word/好')
  await expect(page.getByTestId('word-page')).toContainText('hǎo')
  await leave(page, 'by reload')
  await expectHeld(page)
})

for (const how of ['by a new query', 'by reload'] as const) {
  test(`search results for yinhang, removed ${how}, hold 银行`, async ({ context, page }) => {
    await start(context, page, [read('银行', 'yin2 hang2')])
    await go(page, '#/search')
    await page.getByRole('searchbox').fill('yinhang')
    await expect.poll(() => stamped(page, /^w:银行\|/)).toBe(NOW)
    await later(page)
    if (how === 'by a new query') {
      await page.getByRole('searchbox').fill('')
      await expect(page.locator('.results li')).toHaveCount(0)
    }
    await leave(page, 'by reload')
    await expectHeld(page)
  })
}

// Recording on leaving never changes how the attempt in progress counts.
// Going Home records the card again just before the grade, the moment it could.
const pause = async (page: Page) => {
  await go(page, '#/')
  await later(page)
  await go(page, '#/practice')
}

test('a revealed 银行 card paused on Home for 35 minutes is graded unaided', async ({ context, page }) => {
  await start(context, page, [read('银行', 'yin2 hang2', NOW - DAY)])
  await review(page)
  await show(page)
  await page.locator('.entries > summary').click()
  await pause(page)
  await page.getByRole('button', { name: /^Got it/ }).click()
  const graded = async () => (await savedEvents(page)).filter(each => each.kind === 'review' && !each.first)
  await expect.poll(async () => (await graded()).length).toBe(1)
  expect((await graded())[0]).not.toHaveProperty('primed')
})

test('a revealed 请 lesson paused on Home for 35 minutes is graded unaided', async ({ context, page }) => {
  await start(context, page, [], ['请'])
  await page.locator('.cta').click()
  await show(page)
  await pause(page)
  await page.getByRole('button', { name: /^Got it/ }).click()
  await expect.poll(async () => (await savedEvents(page)).filter(each => each.kind === 'lesson')).toMatchObject([{ recognition: 'read_correct' }])
})

test('an unanswered choice question paused on Home for 35 minutes is not assisted', async ({ context, page }) => {
  await start(context, page, choiceDue, [])
  await review(page)
  await expect(page.getByTestId('choice-card')).toBeVisible()
  await pause(page)
  await page.getByTestId('choice-card').getByRole('button', { name: /多/ }).click()
  await expect.poll(async () => (await savedEvents(page)).filter(each => each.kind === 'review')).toMatchObject([{ card: 'choose', answer: 'got' }])
})

test('an unanswered meaning question paused on Home for 35 minutes is not assisted', async ({ context, page }) => {
  await start(context, page, [unknownGe], [])
  await review(page)
  const card = page.getByTestId('meaning-card')
  await expect(card).toBeVisible()
  await pause(page)
  await card.locator('.choice').click()
  await expect(card.getByText('recently')).toHaveCount(0)
  await card.locator('.choice').last().click()
  await expect.poll(async () => (await savedEvents(page)).filter(each => each.kind === 'review')).toMatchObject([{ card: 'meaning' }])
})

for (const how of ['by link', 'by reload'] as const) {
  // Hundreds of lessons, such as 亚洲, have no example word to record the reading for them.
  test(`a 亚 introduction not continued, left ${how}, records 亚 yà`, async ({ context, page }) => {
    await start(context, page, [], ['亚洲', '澳大利亚'])
    await go(page, '#/word/亚洲')
    await page.getByTestId('skip-word').click()
    await expect(page.getByTestId('skip-word')).toHaveText('Restore')
    await go(page, '#/')
    await page.locator('.cta').click()
    await expect(page.getByTestId('introduction-card')).toContainText('亚')
    await later(page)
    await leave(page, how)
    expect(await stamped(page, /^e:r:亚\|ya4$/)).toBe(LATER)
  })
}
