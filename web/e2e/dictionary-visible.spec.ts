import { expect, test, type Page } from '@playwright/test'
import { pressAndSettle } from './heard.ts'
import { clearCues, cueKeys, KEY, savedEvents } from './saved.ts'

// Everything the dictionary says about a word is on its entry without a tap
// (docs/interface.md, "Dictionary entries"), on the real lesson data.

const now = Date.parse('2026-12-28T09:00:00.000Z')
const at = new Date(now - 8 * 86_400_000).toISOString()
const taught = (lesson: number, word: string, pinyin: string, readings: string[]) => ({ at, kind: 'lesson', lesson, word, pinyin, readings, recognition: 'read_correct' })
const xing = taught(88, '行', 'xing2', ['行|xing2'])

async function open(page: Page, hash: string, stored: Record<string, string> = {}) {
  await page.clock.setFixedTime(now)
  await page.addInitScript((values) => Object.entries(values).forEach(([key, value]) => localStorage.getItem(key) ?? localStorage.setItem(key, value)), stored)
  await page.goto('/' + hash)
}
const go = (page: Page, hash: string) => page.evaluate((value) => { location.hash = value }, hash)
const entry = (page: Page) => page.locator('article.character-page, article.word-page')
const lead = (page: Page) => entry(page).locator('.word-ruby rt')

/** On screen as it stands, in this order from top to bottom. */
async function expectShown(page: Page, texts: string[]) {
  let last = -1
  for (const text of texts) {
    const found = entry(page).getByText(text, { exact: true }).first()
    await expect(found, text).toBeVisible()
    const { y } = (await found.boundingBox())!
    expect(y, text + ' comes after the one before').toBeGreaterThanOrEqual(last)
    last = y
  }
  await expect(entry(page).locator('details:not(.familiarity-sense), summary:not(.familiarity-sense > summary), [aria-expanded]')).toHaveCount(0)
}

const HANG = ['(bound form) row; line', '(bound form) line of business; trade; profession', '(bound form) commercial firm', 'classifier for rows or lines']
const XING = ['(bound form) to walk; to go; to travel', 'capable; competent', 'behavior; conduct (Taiwan pr. xìng)', '(literary) about to; soon']

test('行 shows every definition of every reading without a tap, from both addresses', async ({ page }) => {
  for (const hash of ['#/word/行', '#/character/行']) {
    await open(page, hash)
    await expect(lead(page)).toHaveText('xíng')
    await expectShown(page, ['OK; all right; to walk; to go', ...XING, 'háng', ...HANG, 'héng', 'dào héng', 'Not met yet'])
  }
})

test('行 from 银行 reads háng, xíng, héng down the page; from 行动 xíng leads', async ({ page }) => {
  await open(page, '#/word/银行')
  await page.locator('.word-characters').getByRole('link', { name: '行' }).click()
  await expect(page).toHaveURL(/as=hang2/)
  await expect(page.locator('.character-page .word-ruby rt')).toHaveText('háng')
  const shown = ['line, trade, business (银行 “bank”)', ...HANG, 'xíng', 'OK; all right; to walk; to go', 'As in 行不行', ...XING, 'héng', 'dào héng', 'Not met yet']
  await expectShown(page, shown)
  await page.reload()
  await expectShown(page, shown)
  await page.goBack()
  await expect(lead(page)).toHaveText(['yín', 'háng'])
  await go(page, '#/word/行动')
  await page.locator('.word-characters').getByRole('link', { name: '行' }).click()
  await expect(page).toHaveURL(/as=xing2/)
  await expect(page.locator('.character-page .word-ruby rt')).toHaveText('xíng')
  await expectShown(page, [...XING, 'háng', ...HANG])
})

test('a word shows its other definitions and readings, and does not repeat its meaning', async ({ page }) => {
  await open(page, '#/word/银行')
  await expectShown(page, ['bank', 'Measure word: 家 jiā, 个/個 gè', '银行 yín háng', 'Taught in lesson 489'])
  await expect(entry(page).getByText('bank', { exact: true }).and(page.locator(':not(.familiarity-sense *)'))).toHaveCount(1)
  await go(page, '#/word/多少')
  await expect(lead(page)).toHaveText(['duō', 'shao'])
  await expectShown(page, ['how much?; how many?', '(phone number, student ID etc) what number?', 'duō shǎo', 'number; amount', 'somewhat'])
  await go(page, '#/word/尴尬')
  await expect(lead(page)).toHaveText(['gān', 'gà'])
  await expectShown(page, ['awkward; embarrassed', '尴尬 gān gà'])
  await expect(entry(page).locator('.definitions')).toHaveCount(0)
})

test('a character-only entry and a reference without a known reading stay plain', async ({ page }) => {
  await open(page, '#/character/采')
  await expectShown(page, ['to pick; to pluck', 'cài', '采邑', '采地'])
  await expect(entry(page)).not.toContainText(/[a-z][1-5]|\[/)
  await expect(entry(page).getByTestId('course-word')).toHaveCount(0)
  await expect(entry(page).locator('.facts')).toContainText('采 cǎi')
  await expect(entry(page).locator('.facts')).toContainText('Outside the course')
})

test('status and Skip follow all meanings and name the word and reading they change', async ({ page }) => {
  for (const [hash, name] of [['#/word/银行', '银行 yín háng'], ['#/character/行?as=hang2', '行 xíng'], ['#/word/尴尬', '尴尬 gān gà']]) {
    await open(page, hash)
    const course = entry(page).getByTestId('course-word')
    await expect(course).toContainText(name)
    await expect(course.getByRole('button')).toHaveAccessibleName('Skip this word ' + name)
    const bottoms = await entry(page).locator('.meaning, .definitions li').evaluateAll((all) => Math.max(...all.map((each) => each.getBoundingClientRect().bottom)))
    expect((await course.boundingBox())!.y).toBeGreaterThan(bottoms - 1)
  }
})

test('pinyin written in a definition counts as seen, without its meaning or any tap', async ({ page }) => {
  await open(page, '#/word/银行')
  const cues = () => cueKeys(page)
  await expect.poll(cues).toEqual(expect.arrayContaining(['r:家|jia1', 'r:个|ge4', 'a:w:个|ge4']))
  expect(await cues()).not.toContain('m:个|ge4') // only its pinyin is there
  await clearCues(page)
  await page.goto('/#/word/种')
  await page.reload()
  await expect.poll(cues).toEqual(expect.arrayContaining(['r:种|zhong4', 'r:中|zhong4']))
  expect((await cues()).filter((key) => /种子/.test(key)), 'listed without pinyin').toEqual([])
})

for (const looked of ['before', 'after']) {
  test(`a definition read ${looked} the reveal ${looked === 'before' ? 'assists' : 'does not change'} a review of 个`, async ({ page }) => {
    const ge = taught(12, '个', 'ge4', ['个|ge4'])
    await open(page, '', { [KEY]: JSON.stringify([ge]) })
    await pressAndSettle(page.locator('.review-action'))
    await expect(page.locator('.read-card .word-ruby')).toHaveAttribute('data-word', '个')
    if (looked === 'after') await page.locator('.choice.primary').click()
    await go(page, '#/word/银行') // Measure word: 个 gè
    await expect(entry(page)).toContainText('gè')
    await pressAndSettle(page.getByTestId('resume-session'))
    if (looked === 'before') await page.locator('.choice.primary').click()
    await page.locator('.good').click()
    const review = async () => (await savedEvents(page)).find((event) => event.kind === 'review')
    await expect.poll(review).toMatchObject({ word: '个', answer: 'got' })
    expect((await review())!.primed === true).toBe(looked === 'before')
  })
}

test('a review whose answer was only in a definition stays due until the window ends', async ({ page }) => {
  const ge = taught(12, '个', 'ge4', ['个|ge4'])
  await open(page, '#/word/银行', { [KEY]: JSON.stringify([ge]) })
  await expect(entry(page)).toContainText('gè')
  await go(page, '#/')
  await expect(page.locator('.review-action')).toBeDisabled()
  expect((await savedEvents(page)).map((event) => event.kind)).toEqual(['lesson'])
  await page.clock.setFixedTime(now + 31 * 60_000)
  await page.reload()
  await expect(page.locator('.review-action')).toBeEnabled()
})

test('a paused 行 question leaks no reading before its entry is opened', async ({ page }) => {
  await open(page, '', { [KEY]: JSON.stringify([xing]), 'huiyi.language': 'zh-pinyin' })
  await pressAndSettle(page.locator('.review-action'))
  await expect(page.locator('.read-card .word-ruby')).toHaveAttribute('data-word', '行')
  for (const hash of ['#/search', '#/word/行国', '#/about']) {
    await go(page, hash)
    await expect(page.getByTestId('resume-session')).toBeVisible()
    const readings = (await page.locator('body').innerHTML()).match(/.{0,60}(?<![a-zü])(xíng|xing2|háng|hang2).{0,20}/g)
    expect(readings, hash).toBeNull()
  }
  expect((await cueKeys(page)).filter((key) => key.includes('行'))).toEqual([])
})

for (const width of [320, 390, 1440]) {
  for (const [language, position] of [['en', 'over'], ['en', 'under'], ['zh', 'over'], ['zh-pinyin', 'over'], ['zh-pinyin', 'under']]) {
    test(`open entries fit at ${width} in ${language}, pinyin ${position}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await open(page, '#/', { 'huiyi.language': language, 'huiyi.pinyin-position': position })
      for (const hash of ['#/character/行?as=hang2', '#/word/当', '#/word/银行', '#/word/除了', '#/character/参', '#/word/尴尬']) {
        await go(page, hash)
        await expect(lead(page).first()).toBeVisible()
        await expect(entry(page).locator('.word-ruby')).toHaveAttribute('data-word', hash.split('/')[2].split('?')[0])
        // Check the compact entry first, then exercise every control with the prompts open.
        const fits = () => entry(page).evaluate(card => card.scrollWidth <= card.clientWidth && document.documentElement.scrollWidth <= innerWidth)
        expect(await fits(), hash).toBe(true)
        for (const summary of await entry(page).locator('.familiarity-sense > summary').all()) {
          await summary.click()
        }
        for (const control of await entry(page).locator('a, button, summary').all()) {
          const box = (await control.boundingBox())!
          expect(box.height, hash + ' ' + await control.textContent()).toBeGreaterThanOrEqual(44)
          expect(box.width).toBeGreaterThanOrEqual(44)
          await control.focus()
          await expect(control).toBeFocused()
        }
        expect(await fits(), hash).toBe(true)
      }
    })
  }
}
