// "Read the words you can already say": mark a word, read it without pinyin,
// and see Home count it after two days. Real characters and data.
import { expect, test, type Page } from '@playwright/test'
import { mark, row } from './familiar.ts'
import { card, DAY, events, got, heardButton, later, MINUTE, NOW, pressHeard, settle, show, start, twoTaps } from './heard.ts'

test.skip(!!process.env.VITE_HUIYI_FAMILIARITY_URL, 'A preview pack replaces the app’s own word list.')

test('a marked word waits, is read without pinyin, and counts after two days', async ({ context, page }) => {
  await start(context, page)
  await expect(heardButton(page)).toHaveCount(0)
  await expect(page.getByTestId('can-read')).toHaveCount(0)

  await mark(page, '学', { 学生: 'understand' })
  await expect(heardButton(page)).toBeDisabled()
  await expect(page.getByTestId('heard-ready')).toContainText('in 30 minutes')
  await expect(heardButton(page)).toHaveAccessibleDescription(/in 30 minutes/)
  await expect(page.getByTestId('can-read')).toHaveText('You can read 0 of the 1 word you know by ear.')
  await later(page, NOW + 29 * MINUTE)
  await expect(page.getByTestId('heard-ready')).toContainText('in 1 minute:')

  await later(page, NOW + 30 * MINUTE)
  await expect(heardButton(page)).toContainText('Read known words · 1')
  await pressHeard(page)
  await expect(card(page).locator('.word-ruby')).toHaveAttribute('data-word', '学生')
  await expect(card(page).locator('rt').filter({ hasText: /./ })).toHaveCount(0)
  // Its characters were never taught, and it is not a new word to this learner.
  await expect(card(page).getByRole('heading', { level: 1 })).toHaveText('Word you know by ear')
  await expect(card(page)).toContainText('You know this word by ear. Read it aloud, then check.')
  await show(page)
  await expect(card(page).getByLabel('New word to me')).toHaveCount(0) // the learner just said they know it
  await got(page)
  const saved = await events(page)
  expect(saved.map(({ kind, word, answer, first, primed }) => [kind, word, answer, first, primed])).toEqual([['review', '学生', 'got', true, undefined]])
  await expect(page.getByTestId('summary')).not.toContainText('new words')
  await expect(page.locator('#lessonsDone-count')).toContainText('0 of')
  await expect(page.locator('#readingsIntroduced-count')).toHaveText('0')
  await expect(page.getByTestId('can-read')).toContainText('0 of the 1')
  await expect(page.getByTestId('heard-none')).toBeVisible()

  await later(page, NOW + 4 * DAY) // its quick check is due
  await pressHeard(page)
  await expect(card(page).locator('rt').filter({ hasText: /./ })).toHaveCount(0)
  await show(page)
  await got(page)
  await expect(page.getByTestId('can-read')).toHaveText('You can read 1 of the 1 word you know by ear.')
  await page.goto('/#/known')
  await expect(page.getByText('This page shows pinyin, so reading checks for these words wait 30 minutes.')).toBeVisible()
  await expect(page.getByTestId('can-read')).toContainText('1 of the 1')
  await expect(page.locator('.read-status[data-status="readable"]')).toHaveCount(1)
})

test('leaving after the answer saves nothing, and the word waits again', async ({ context, page }) => {
  await start(context, page)
  await mark(page, '学', { 学生: 'use' })
  await later(page, NOW + 30 * MINUTE)
  await expect(heardButton(page)).toBeEnabled()
  await page.keyboard.press('r') // its key on Home
  await show(page)
  await page.reload()
  await expect(page.getByTestId('heard-ready')).toBeVisible()
  expect(await events(page)).toEqual([])
})

test('a paused word session blocks the others, and drops a word the learner unmarks', async ({ context, page }) => {
  await start(context, page)
  await mark(page, '学', { 学生: 'use', 学校: 'use' })
  await later(page, NOW + 30 * MINUTE)
  await expect(heardButton(page)).toContainText('· 2')
  await pressHeard(page)
  const first = await card(page).locator('.word-ruby').getAttribute('data-word')
  await page.goto('/#/')
  await expect(heardButton(page)).toContainText('Resume known words')
  await expect(page.locator('.cta')).toBeDisabled()
  await expect(page.locator('.review-action')).toBeDisabled()

  await page.goto('/#/familiar?group=10')
  await expect(row(page, '学生')).toBeVisible()
  await settle(page)
  await row(page, first!).getByRole('button', { name: 'New to me', exact: true }).click()
  await expect(row(page, first!)).toContainText('Saved · New to me')
  await page.goto('/#/')
  await pressHeard(page)
  await expect(card(page).locator('.word-ruby')).not.toHaveAttribute('data-word', first!)
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '1')
})

test('four words promised are four words asked, with no other word’s pinyin on the way', async ({ context, page }) => {
  await start(context, page)
  await mark(page, '学', { 学校: 'use', 学生: 'use', 大学: 'use', 同学: 'use' })
  await later(page, NOW + 30 * MINUTE)
  await expect(heardButton(page)).toContainText('· 4')
  await pressHeard(page)
  const asked: string[] = []
  for (let index = 0; index < 4; index++) {
    await expect(card(page).locator('.word-ruby rt').filter({ hasText: /./ })).toHaveCount(0)
    asked.push((await card(page).locator('.word-ruby').getAttribute('data-word'))!)
    await show(page)
    // 学校 anchors a lesson: an ordinary review would list the other 学 words here.
    await expect(page.getByTestId('familiar-words')).toHaveCount(0)
    await got(page)
  }
  expect(asked.sort()).toEqual(['同学', '大学', '学校', '学生'].sort())
  await expect(page.locator('article.card')).toHaveCount(0)
  expect(await events(page)).toHaveLength(4)
})

test('a word looked up while the session is open is not asked', async ({ context, page }) => {
  await start(context, page)
  await mark(page, '学', { 学生: 'use', 学校: 'use' })
  await later(page, NOW + 30 * MINUTE)
  await pressHeard(page)
  const first = (await card(page).locator('.word-ruby').getAttribute('data-word'))!
  await page.goto('/#/word/' + (first === '学生' ? '学校' : '学生'))
  await expect(page.getByTestId('word-page')).toBeVisible()
  await page.goto('/#/practice')
  await expect(card(page).locator('.word-ruby')).toHaveAttribute('data-word', first)
  await show(page)
  await got(page)
  await expect(page.getByTestId('summary')).toBeVisible()
  await expect(page.locator('article.card')).toHaveCount(0)
  expect(await events(page)).toHaveLength(1)
})

/** Two presses at one place, as a double tap makes them, seen by the page as 150 ms apart. */
async function tapTwiceThere(page: Page) {
  const box = (await heardButton(page).boundingBox())!
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  await twoTaps(page, async () => {
    await page.mouse.click(x, y)
    await expect(card(page)).toBeVisible()
  }, () => page.mouse.click(x, y, { clickCount: 2 }))
}

test('a double tap on Resume saves no grade', async ({ context, page }) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await start(context, page)
  await mark(page, '学', { 学生: 'use' })
  await later(page, NOW + 30 * MINUTE)
  await pressHeard(page)
  await show(page)
  await page.goto('/#/')
  await expect(heardButton(page)).toContainText('Resume known words')
  await tapTwiceThere(page)
  await expect(card(page).getByRole('button', { name: /^Got it/ })).toBeVisible()
  expect(await events(page)).toEqual([])
})

// `answerAt`: where the middle of Show answer is on the card at that width.
for (const [width, answerAt] of [[320, 467], [375, 481]]) {
  test(`a double tap on a scrolled Home does not show the answer, at ${width} px`, async ({ context, page }) => {
    await page.setViewportSize({ width, height: 568 })
    await start(context, page)
    await mark(page, '学', { 学生: 'use' })
    await later(page, NOW + 30 * MINUTE)
    await settle(page)
    // Scroll until the button sits where the card's Show answer will be.
    await heardButton(page).evaluate((each, at) => window.scrollBy(0, each.getBoundingClientRect().top + 22 - at), answerAt)
    const tapped = (await heardButton(page).boundingBox())!
    await tapTwiceThere(page)
    const answer = page.getByRole('button', { name: 'Show answer', exact: true })
    await expect(answer).toBeVisible()
    const box = (await answer.boundingBox())!
    expect(tapped.y + 22, 'the second tap was on Show answer').toBeGreaterThan(box.y)
    expect(tapped.y + 22).toBeLessThan(box.y + box.height)
  })
}

test('starting from the keyboard delays no press', async ({ context, page }) => {
  await start(context, page)
  await mark(page, '学', { 学生: 'use' })
  await later(page, NOW + 30 * MINUTE)
  await heardButton(page).focus()
  await page.keyboard.press('Enter')
  await show(page)
  await expect(card(page).getByRole('button', { name: /^Got it/ })).toBeVisible()
})
