import { expect, test, type Page } from '@playwright/test'
import { pressAndSettle } from './heard.ts'
import { clearCues, cueKeys, savedEvents } from './saved.ts'

// One entry for a single character, whichever address leads to it
// (docs/interface.md, "Dictionary entries"), on the real lesson data.

const now = Date.parse('2026-12-28T09:00:00.000Z')
const xing = { at: new Date(now - 8 * 86_400_000).toISOString(), kind: 'lesson', lesson: 88, word: '行', pinyin: 'xing2', readings: ['行|xing2'], recognition: 'read_correct' }

async function open(page: Page, hash: string, stored: Record<string, string> = {}) {
  await page.clock.setFixedTime(now)
  await page.addInitScript((values) => Object.entries(values).forEach(([key, value]) => localStorage.getItem(key) ?? localStorage.setItem(key, value)), stored)
  await page.goto('/' + hash)
}
const go = (page: Page, hash: string) => page.evaluate((value) => { location.hash = value }, hash)
const entry = (page: Page) => page.locator('article.character-page, article.word-page')
const lead = (page: Page) => entry(page).locator('.word-ruby rt')
const course = (page: Page) => entry(page).getByTestId('course-word')
const others = (page: Page) => entry(page).getByTestId('other-readings')
const cues = async (page: Page) => (await cueKeys(page)).sort()

test('both addresses of 行 show the same entry', async ({ page }) => {
  // Without a preview pack, compare the entry as it is when the app has no word list.
  if (!process.env.VITE_HUIYI_FAMILIARITY_URL) await page.route('**/spoken_senses.json', route => route.fulfill({ status: 404 }))
  await open(page, '#/word/行')
  await expect(lead(page)).toHaveText('xíng')
  // The local pack loads after the headword. Compare both routes in the same state.
  const prompts = process.env.HUIYI_FAMILIARITY_FIXTURE && process.env.VITE_HUIYI_FAMILIARITY_URL ? 2 : 0
  await expect(entry(page).getByTestId('familiarity-sense')).toHaveCount(prompts)
  // React assigns new IDs on remount. Keep the label relationships in the comparison.
  const markup = async () => {
    const ids = new Map<string, number>()
    return (await entry(page).innerHTML()).replace(/_r_[0-9a-z]+_/g, id => {
      if (!ids.has(id)) ids.set(id, ids.size)
      return `_r_${ids.get(id)}_`
    })
  }
  const word = await markup()
  await go(page, '#/character/行')
  await expect(page).toHaveURL(/#\/character\//)
  await expect(lead(page)).toHaveText('xíng')
  await expect(entry(page).getByTestId('familiarity-sense')).toHaveCount(prompts)
  await expect.poll(markup).toBe(word)
  await expect(page.locator('h1')).toHaveCount(1)
  // Everything either page used to have, and no link from the entry to itself.
  await expect(entry(page)).toContainText('Unlocked by lesson 88')
  await expect(entry(page)).toContainText('Looks like:')
  await expect(entry(page).getByTestId('skip-word')).toHaveCount(1)
  await expect(entry(page).getByRole('link', { name: '行', exact: true })).toHaveCount(0)
  await page.reload()
  await expect(page).toHaveURL(/#\/character\//)
  await expect(lead(page)).toHaveText('xíng')
})

test('行 opened from 银行 puts háng and its meaning first, through reload and Back', async ({ page }) => {
  await open(page, '#/search')
  await page.getByRole('searchbox').fill('银行')
  await page.locator('.results a').first().click()
  await page.locator('.word-characters').getByRole('link', { name: '行' }).click()
  const isHang = async () => {
    await expect(page).toHaveURL(/#\/character\//)
    await expect(lead(page)).toHaveCount(1)
    await expect(lead(page)).toHaveText('háng')
    await expect(entry(page).locator('.meaning').first()).toContainText('line, trade, business')
    await expect(course(page).locator('.facts').first()).toContainText('行 hángTaught in lesson 489')
    // 行不行 is xíng: only under that reading.
    await expect(entry(page).locator('.context')).toHaveCount(1)
    await expect(entry(page).locator('[data-reading-row=xing2] .context')).toHaveText('As in 行不行')
    await expect(course(page).locator('h3')).toHaveText('行 xíng')
    await expect(others(page).locator('h3')).toHaveText(['xíng', 'héng'])
  }
  await isHang()
  await page.reload()
  await isHang()
  await page.locator('.reading-words').first().getByRole('link', { name: '银行' }).click()
  await expect(page).toHaveURL(/#\/word\//)
  await expect(lead(page)).toHaveText(['yín', 'háng'])
  await page.goBack()
  await isHang()
  await page.locator('.back-link').click()
  await expect(page).toHaveURL(/#\/search/)
})

test('行 opened from 行动 puts xíng first', async ({ page }) => {
  await open(page, '#/word/行动')
  await page.locator('.word-characters').getByRole('link', { name: '行' }).click()
  await expect(page).toHaveURL(/#\/character\//)
  await expect(lead(page)).toHaveCount(1)
  await expect(lead(page)).toHaveText('xíng')
  await expect(others(page)).toContainText('háng')
})

test('an unknown or misplaced reading hint is ignored', async ({ page }) => {
  await open(page, '#/word/行?as=hao3')
  await expect(lead(page)).toHaveText('xíng')
  for (const hint of ['<b>', 'HANG2', 'hang', '']) {
    await go(page, '#/character/行?as=' + encodeURIComponent(hint))
    await expect(page).toHaveURL(/#\/character\//)
    await expect(lead(page)).toHaveText('xíng')
  }
  await go(page, '#/word/银行?as=hang2')
  await expect(lead(page)).toHaveText(['yín', 'háng'])
  await expect(page.locator('.meaning')).toHaveText('bank')
})

test('发 follows fā from 发展 and makes no guess from neutral 头发', async ({ page }) => {
  await open(page, '#/word/发展')
  await expect(page.locator('.word-characters a').first()).toHaveAttribute('href', /as=fa1/)
  await go(page, '#/word/头发')
  const link = page.locator('.word-characters').getByRole('link', { name: '发' })
  await expect(link).toHaveAttribute('href', /^[^?]*$/)
  await link.click()
  await expect(page).toHaveURL(/#\/character\//)
  await expect(lead(page)).toHaveCount(1)
  await expect(lead(page)).toHaveText('fā')
  await expect(others(page)).toContainText('fà')
  await expect(others(page)).toContainText('hair')
})

test('héng explains 道行 and is marked as outside the course', async ({ page }) => {
  await open(page, '#/character/行?as=heng2')
  await expect(lead(page)).toHaveText('héng')
  await expect(entry(page).locator('.meaning').first()).toHaveText('Used in 道行 dào héng · skill or ability, originally through religious practice')
  await expect(course(page).locator('.facts').first()).toContainText('行 héngOutside the course')
  for (const hash of ['#/word/行', '#/character/行']) {
    await go(page, hash)
    await expect(lead(page)).toHaveText('xíng')
    const explained = entry(page).locator('[data-reading-row=heng2]')
    await expect(explained).toContainText('Used in 道行 dào héng · skill or ability, originally through religious practice')
    await expect(course(page).locator('.facts').first()).toContainText('行 héngOutside the course')
    await expect(explained).not.toContainText(/[a-z][1-5]|\[/)
    // 道行 has no entry here, so nothing pretends to open one.
    await expect(entry(page).getByRole('link', { name: '道行' })).toHaveCount(0)
  }
  await page.addInitScript(() => localStorage.setItem('huiyi.language', 'zh'))
  await page.reload()
  await expect(course(page).locator('.facts').first()).toContainText('行 héng课程外')
  await expect(entry(page).locator('[data-reading-row=heng2]')).toContainText('用于 道行 dào héng · 能力、本事')
})

test('a reference to a course word links to it, with its meaning', async ({ page }) => {
  await open(page, '#/character/便?as=pian2')
  await expect(lead(page)).toHaveText('pián')
  const meaning = entry(page).locator('.meaning').first()
  await expect(meaning).toContainText('Used in 便宜 pián yi ·')
  await meaning.getByRole('link', { name: '便宜' }).click()
  await expect(lead(page)).toHaveText(['pián', 'yi'])
})

test('an exact search for one character offers one destination', async ({ page }) => {
  await open(page, '#/search?q=行')
  await expect(page.locator('.results li[data-word="行"]')).toHaveCount(1)
  await expect(page.locator('main .note')).toHaveCount(0)
  // 采 is only taught inside words: its own entry is still offered.
  await page.getByRole('searchbox').fill('采')
  await page.locator('main .note a').click()
  await expect(lead(page)).toHaveText('cǎi')
  await expect(entry(page).getByTestId('skip-word')).toHaveCount(0)
  await go(page, '#/word/采')
  await expect(page).toHaveURL(/#\/word\//)
  await expect(lead(page)).toHaveText('cǎi')
})

test('skip, status and restore stay with 行 xíng whichever reading is first', async ({ page }) => {
  await open(page, '#/character/行?as=hang2', { 'huiyi.events.v1': JSON.stringify([xing]) })
  await expect(lead(page)).toHaveText('háng')
  await expect(course(page).locator('.facts').last()).toHaveText('Reading itLearning')
  await expect(entry(page).getByText('Learning', { exact: true })).toHaveCount(1)
  const skip = course(page).getByTestId('skip-word')
  await expect(course(page).locator('h3')).toHaveText('行 xíng')
  await expect(skip).toHaveAccessibleName('Skip this word 行 xíng')
  await skip.click()
  await expect(course(page).locator('.facts').last()).toContainText('Skipped')
  await expect(lead(page)).toHaveText('háng')
  await expect(skip).toHaveAccessibleName('Restore 行 xíng')
  await skip.click()
  await expect(course(page).locator('.facts').last()).toContainText('Learning')
  const changes = (await savedEvents(page)).filter((event) => event.kind !== 'lesson') as unknown as { kind: string; word: string; pinyin: string }[]
  expect(changes.map(({ kind, word, pinyin }) => [kind, word, pinyin])).toEqual([['skip', '行', 'xing2'], ['restore', '行', 'xing2']])
})

test('an entry records the answers on screen', async ({ page }) => {
  await open(page, '#/word/行')
  await expect(lead(page)).toHaveText('xíng')
  // Meaning, every reading named, and both syllables of 道行 dào héng.
  await expect.poll(() => cues(page)).toEqual(expect.arrayContaining(['m:行|xing2', 'r:行|hang2', 'r:行|heng2', 'r:行|xing2', 'r:道|dao4', 'w:行|xing2']))
  expect(await cues(page), 'words listed without pinyin').not.toEqual(expect.arrayContaining([expect.stringMatching(/银行|行动/)]))

  // 便宜 is shown with its pinyin and meaning.
  await clearCues(page)
  await page.goto('/#/character/便')
  await page.reload()
  await expect.poll(() => cues(page)).toEqual(expect.arrayContaining(['w:便宜|pian2 yi5', 'm:便宜|pian2 yi5']))

  // Both readings of 种 are open, each with its clue: 中 zhōng and 中 zhòng.
  await page.goto('/#/word/种')
  await clearCues(page)
  await page.reload()
  await expect.poll(() => cues(page)).toEqual(expect.arrayContaining(['r:种|zhong4', 'r:中|zhong1', 'r:中|zhong4']))
})

test('a paused question shows its answer nowhere until an entry is opened, then is assisted', async ({ page }) => {
  await open(page, '', { 'huiyi.events.v1': JSON.stringify([xing]), 'huiyi.language': 'zh-pinyin' })
  await pressAndSettle(page.locator('.review-action'))
  await expect(page.locator('.read-card .word-ruby')).toHaveAttribute('data-word', '行')
  await go(page, '#/word/行国')
  await expect(page.locator('.lookalikes a')).toHaveCount(2)
  const html = await page.locator('body').innerHTML()
  expect(html).not.toMatch(/xíng|xing2|háng|hang2/)
  await go(page, '#/character/行?as=hang2')
  await expect(lead(page)).toHaveText('háng')
  await pressAndSettle(page.getByTestId('resume-session'))
  await page.locator('.choice.primary').click()
  await page.locator('.good').click()
  await expect.poll(async () => (await savedEvents(page)).find((event) => event.kind === 'review')).toMatchObject({ word: '行', primed: true })
})

test('credit fixed at the reveal survives a later look at the entry', async ({ page }) => {
  await open(page, '', { 'huiyi.events.v1': JSON.stringify([xing]) })
  await pressAndSettle(page.locator('.review-action'))
  await page.locator('.choice.primary').click()
  await go(page, '#/character/行?as=hang2')
  await expect(lead(page)).toHaveText('háng')
  await pressAndSettle(page.getByTestId('resume-session'))
  await page.locator('.good').click()
  await expect.poll(async () => (await savedEvents(page)).some((event) => event.kind === 'review')).toBe(true)
  expect((await savedEvents(page)).find((event) => event.kind === 'review')!.primed).not.toBe(true)
})

for (const width of [320, 1440]) {
  for (const language of ['en', 'zh', 'zh-pinyin']) {
    test(`unified entries fit at ${width} in ${language}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await open(page, '#/', { 'huiyi.language': language, 'huiyi.pinyin-position': language === 'zh' ? 'over' : 'under' })
      for (const hash of ['#/word/行', '#/character/行?as=hang2', '#/character/行?as=heng2', '#/character/参', '#/word/累', '#/word/了?as=liao3']) {
        await go(page, hash)
        await expect(lead(page)).toHaveCount(1)
        for (const link of await entry(page).locator('a').all()) {
          const box = (await link.boundingBox())!
          expect(box.height, hash + ' ' + await link.textContent()).toBeGreaterThanOrEqual(44)
          expect(box.width).toBeGreaterThanOrEqual(44)
        }
        expect(await entry(page).evaluate((card) => card.scrollWidth <= card.clientWidth && document.documentElement.scrollWidth <= innerWidth), hash).toBe(true)
      }
    })
  }
}
