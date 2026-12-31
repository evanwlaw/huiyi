// The line on Home that tells a first-time visitor what HUIYI is for: until
// something is saved, and never appearing or going away in an open page.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { mark } from './familiar.ts'
import { NOW, pressAndSettle, settle, start } from './heard.ts'
import { KEY, savedEvents } from './saved.ts'

const LINE = 'Learn to read the Chinese you already understand.'
const line = (page: Page) => page.getByTestId('purpose')

/** Records whether the line was ever on the page, and where the button below it was. */
async function watch(context: BrowserContext) {
  await context.addInitScript(() => {
    const seen = { line: [] as boolean[], top: [] as number[] }
    ;(window as unknown as { seen: typeof seen }).seen = seen
    const look = () => {
      const button = document.querySelector('.cta')
      if (button) {
        seen.line.push(!!document.querySelector('[data-testid=purpose]'))
        seen.top.push(Math.round(button.getBoundingClientRect().top + scrollY))
      }
      requestAnimationFrame(look)
    }
    look()
  })
}
const seen = (page: Page) => page.evaluate(() => {
  const { line, top } = (window as unknown as { seen: { line: boolean[]; top: number[] } }).seen
  return { line: [...new Set(line)], places: new Set(top).size }
})

test('it shows until the first answer is saved, also after a reload, and the page never jumps', async ({ context, page }) => {
  await watch(context)
  await start(context, page)
  await expect(line(page)).toHaveText(LINE)
  await page.waitForTimeout(1500) // the word list and the clips arrive
  expect(await seen(page)).toEqual({ line: [true], places: 1 })
  await page.reload()
  await expect(line(page)).toBeVisible()
  await pressAndSettle(page.locator('.cta'))
  await pressAndSettle(page.locator('.session-end'))
  await expect(line(page)).toBeVisible() // looked, and answered nothing
  await pressAndSettle(page.locator('.cta'))
  await page.getByRole('button', { name: 'Not yet', exact: true }).click()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect.poll(async () => (await savedEvents(page)).length).toBeGreaterThan(0)
  await settle(page)
  await pressAndSettle(page.locator('.session-end'))
  await expect(page.locator('.cta')).toBeVisible()
  await expect(line(page)).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.cta')).toBeVisible()
  await page.waitForTimeout(1500)
  expect(await seen(page)).toEqual({ line: [false], places: 1 })
})

test('one marked word is saved progress too', async ({ context, page }) => {
  test.skip(!!process.env.VITE_HUIYI_FAMILIARITY_URL, 'A preview pack replaces the app’s own word list.')
  await watch(context)
  await start(context, page)
  await expect(line(page)).toBeVisible()
  await mark(page, '学', { 学校: 'use' })
  await expect(page.locator('.cta')).toBeVisible()
  await expect(line(page)).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.cta')).toBeVisible()
  await page.waitForTimeout(1500)
  expect(await seen(page)).toMatchObject({ line: [false] })
})

test('it fits a small phone in every language', async ({ context, page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await start(context, page)
  for (const [language, text] of [['en', LINE], ['zh', '学会读你已经听得懂的中文。'], ['zh-pinyin', '学会读你已经听得懂的中文。']]) {
    await page.evaluate((language) => localStorage.setItem('huiyi.language', language), language)
    await page.reload()
    await expect(line(page)).toBeVisible()
    const shown = await line(page).evaluate((each) => {
      const copy = each.cloneNode(true) as Element
      const pinyin = [...copy.querySelectorAll('rt')].map((rt) => rt.textContent).join(' ')
      copy.querySelectorAll('rt, rp').forEach((extra) => extra.remove())
      const box = each.getBoundingClientRect()
      return { text: copy.textContent?.slice(0, copy.textContent.search(/[.。]/) + 1), pinyin, fits: box.left >= 0 && box.right <= innerWidth && each.scrollWidth <= each.clientWidth && document.documentElement.scrollWidth <= innerWidth }
    })
    expect(shown).toEqual({ text, pinyin: language === 'zh-pinyin' ? 'xué huì dú nǐ yǐ jīng tīng de dǒng de zhōng wén' : '', fits: true })
  }
})

test('an old learner whose progress moves in on this visit never sees it', async ({ context, page }) => {
  await watch(context)
  await context.addInitScript(([key, log]) => { if (!localStorage.getItem('test.seeded')) { localStorage.setItem('test.seeded', '1'); localStorage.setItem(key, log) } },
    [KEY, JSON.stringify([{ kind: 'lesson', lesson: 5, word: '是', pinyin: 'shi4', readings: ['是|shi4'], recognition: 'read_correct', at: new Date(NOW - 4 * 864e5).toISOString() }])])
  await start(context, page)
  await page.waitForTimeout(500)
  expect((await seen(page)).line).toEqual([false])
})

test('an answer saved in another tab takes the line away the next time Home opens, not under the reader', async ({ context, page }) => {
  await start(context, page)
  const other = await context.newPage()
  await other.goto('/')
  await expect(line(other)).toBeVisible()
  await pressAndSettle(page.locator('.cta'))
  await page.getByRole('button', { name: 'Not yet', exact: true }).click()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect.poll(async () => (await savedEvents(page)).length).toBeGreaterThan(0)
  await expect(other.locator('.stat-lead')).toContainText('1 of') // it has heard of the answer
  await expect(line(other)).toBeVisible()
  await other.reload()
  await expect(other.locator('.stat-lead')).toContainText('1 of')
  await expect(line(other)).toHaveCount(0)
})
