// The end of a session: what the summary counts, and the second tap of a
// double tap on the button that leaves or returns to a session.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { onlyLessons } from './familiar.ts'
import { card, DAY, doubleTap, events, got, NOW, settle, show, start, pressAndSettle } from './heard.ts'
import { KEY } from './saved.ts'

const lesson = (number: number, word: string, pinyin: string, reading: string) =>
  ({ kind: 'lesson', lesson: number, word, pinyin, readings: [reading], recognition: 'read_correct', at: new Date(NOW - 4 * DAY).toISOString() })
const SHI = lesson(5, '是', 'shi4', '是|shi4')

async function open(context: BrowserContext, page: Page, seed: object[], lessons: string[]) {
  await page.setViewportSize({ width: 390, height: 664 })
  await onlyLessons(context, lessons)
  await context.addInitScript(([key, log]) => {
    if (location.protocol === 'about:' || localStorage.getItem('test.seeded')) return
    localStorage.setItem('test.seeded', '1')
    localStorage.setItem(key, log)
  }, [KEY, JSON.stringify(seed)])
  await start(context, page)
}

test('the first-try line leaves out a new word whose answer was just on screen', async ({ context, page }) => {
  await open(context, page, [SHI], ['是', '不'])
  await pressAndSettle(page.locator('.cta'))
  while (await card(page).count()) { // the lesson 不 shows 不是 with its pinyin; other words are asked cold
    await show(page)
    await got(page)
  }
  const tries = (await events(page)).filter(event => event.first)
  const assisted = tries.filter(event => event.primed).length
  expect(assisted, 'the case under test happened').toBeGreaterThan(0)
  const cold = tries.length - assisted
  await expect(page.getByTestId('summary')).toContainText(`${cold} of ${cold} new words right on the first try`)
})

test('a double tap on the last grade does nothing on Home', async ({ context, page }) => {
  await open(context, page, [SHI], ['是', '不'])
  await pressAndSettle(page.locator('.review-action'))
  await show(page)
  await doubleTap(page, page.getByRole('button', { name: /^Got it/ }), page.locator('.cta'))
  await expect(page.getByTestId('summary')).toBeVisible()
  await expect(card(page)).toHaveCount(0)
  await pressAndSettle(page.locator('.cta')) // a press a learner means still works
  await expect(card(page)).toBeVisible()
})

test('nor does one on End session', async ({ context, page }) => {
  await open(context, page, [SHI], ['是', '不'])
  await pressAndSettle(page.locator('.review-action'))
  await doubleTap(page, page.locator('.session-end'), page.locator('.cta'))
  await expect(page.locator('.cta')).toBeVisible()
  await expect(card(page)).toHaveCount(0)
})

test('a double tap on the bar that resumes a session does not end it or answer', async ({ context, page }) => {
  await open(context, page, [SHI], ['是'])
  await pressAndSettle(page.locator('.review-action'))
  await show(page)
  await page.goto('/#/about')
  await settle(page)
  await doubleTap(page, page.getByTestId('resume-session'), page.locator('.session-end'))
  await expect(card(page).getByRole('button', { name: /^Got it/ })).toBeVisible()
  expect(await events(page)).toHaveLength(1)
})

test('a lesson whose answer was just seen says so in its record', async ({ context, page }) => {
  await open(context, page, [], ['是'])
  await pressAndSettle(page.locator('.cta'))
  await show(page)
  await page.reload() // the answer was shown and nothing was saved
  await pressAndSettle(page.locator('.cta'))
  await show(page)
  await expect(page.getByText('You saw this reading recently.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect.poll(async () => (await events(page))[0]).toMatchObject({ kind: 'lesson', recognition: 'not_yet', primed: true })
})

for (const [name, button, isPaused] of [
  ['Start practice', '.cta', false],
  ['Resume practice', '.cta', true],
  ['Review only', '.review-action', false],
  ['Resume review', '.review-action', true],
] as const) {
  test(`a double tap on ${name} shows the card and does not answer it; a key does not wait`, async ({ context, page }) => {
    await open(context, page, [SHI], ['是'])
    const showAnswer = card(page).getByRole('button', { name: 'Show answer', exact: true })
    if (isPaused) {
      await pressAndSettle(page.locator(button))
      await page.goto('/#/')
    }
    await doubleTap(page, page.locator(button), showAnswer)
    await expect(showAnswer).toBeVisible() // still hidden, so nothing was graded
    await pressAndSettle(page.locator('.session-end'))
    await page.locator(button).click()
    await expect(showAnswer).toBeVisible()
    await page.keyboard.press(' ') // at once: only pointer presses are ignored
    await expect(card(page).getByRole('button', { name: /^Got it/ })).toBeVisible({ timeout: 400 })
  })
}

test('after End session by key, the next press counts at once', async ({ context, page }) => {
  await open(context, page, [SHI], ['是'])
  await pressAndSettle(page.locator('.review-action'))
  await page.keyboard.press('Escape')
  await page.locator('.review-action').click({ timeout: 400 })
  await expect(card(page)).toBeVisible({ timeout: 1000 })
})
