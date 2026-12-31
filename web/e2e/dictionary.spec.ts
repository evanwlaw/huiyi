import { expect, test, type Locator, type Page } from '@playwright/test'
import { pressAndSettle } from './heard.ts'

// Dictionary entries (docs/interface.md, "Dictionary entries") and the marks
// under linked hanzi, on the real build and the real lesson data.

const at = '2026-12-28T09:00:00.000Z'
const lessons = [['的', 'de5'], ['了', 'le5']].map(([word, pinyin], index) => ({
  at, kind: 'lesson', lesson: index + 1, word, pinyin, readings: [`${word}|${pinyin}`], recognition: 'read_correct',
}))

// Forty minutes later: nothing is due and nothing was just seen, so 我 (lesson 3) comes next.
const NOW = new Date(at).getTime() + 40 * 60_000

async function prefer(page: Page, stored: Record<string, string>) {
  await page.addInitScript((values) => Object.entries(values).forEach(([key, value]) => localStorage.setItem(key, value)), stored)
}

/**
 * Where a link's line is actually painted, against its hanzi (rt excluded).
 * Reads pixels, so it sees a border and a text underline alike. Positions are
 * CSS pixels: `left` and `right` past the hanzi, `below` its em box.
 */
async function mark(page: Page, link: Locator) {
  await link.scrollIntoViewIfNeeded()
  const area = await link.evaluate((element) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    const glyph = { left: Infinity, right: -Infinity, top: 0, bottom: 0 }
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.parentElement!.closest('rt')) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      const box = range.getBoundingClientRect()
      const em = parseFloat(getComputedStyle(node.parentElement!).fontSize)
      glyph.left = Math.min(glyph.left, box.left)
      glyph.right = Math.max(glyph.right, box.right)
      glyph.bottom = (box.top + box.bottom) / 2 + em / 2
    }
    const box = element.getBoundingClientRect()
    return { glyph, box: { left: box.left, right: box.right, bottom: box.bottom, width: box.width, height: box.height } }
  })
  const clip = { x: Math.floor(area.box.left) - 4, y: Math.floor(area.glyph.bottom), width: Math.ceil(area.box.width) + 8, height: Math.ceil(area.box.bottom - area.glyph.bottom) + 4 }
  const image = (await page.screenshot({ clip })).toString('base64')
  const line = await page.evaluate(async ({ image, clip }) => {
    // Not an <img>: the app's security headers refuse a picture given as text.
    const picture = await createImageBitmap(new Blob([Uint8Array.from(atob(image), (each) => each.charCodeAt(0))], { type: 'image/png' }))
    const canvas = document.createElement('canvas')
    canvas.width = picture.width
    canvas.height = picture.height
    const context = canvas.getContext('2d')!
    context.drawImage(picture, 0, 0)
    const { data } = context.getImageData(0, 0, picture.width, picture.height)
    const scale = picture.width / clip.width
    const painted = (x: number, y: number) => {
      const at = (y * picture.width + x) * 4
      return Math.abs(data[at] - data[0]) + Math.abs(data[at + 1] - data[1]) + Math.abs(data[at + 2] - data[2]) > 60
    }
    let best = { from: 0, to: 0, y: 0 }
    for (let y = 0; y < picture.height; y++) {
      for (let x = 0; x < picture.width; x++) {
        const from = x
        while (x < picture.width && painted(x, y)) x++
        if (x - from > best.to - best.from) best = { from, to: x, y }
      }
    }
    return { left: clip.x + best.from / scale, right: clip.x + best.to / scale, y: clip.y + best.y / scale }
  }, { image, clip })
  return {
    text: (await link.textContent())!, box: area.box, width: line.right - line.left, hanzi: area.glyph.right - area.glyph.left,
    left: area.glyph.left - line.left, right: line.right - area.glyph.right, below: line.y - area.glyph.bottom,
  }
}

async function expectOwnMark(page: Page, link: Locator) {
  const found = await mark(page, link)
  const about = JSON.stringify(found)
  expect(found.width, 'a line is drawn: ' + about).toBeGreaterThan(found.hanzi * 0.8)
  expect(found.left, 'no wider than its hanzi: ' + about).toBeLessThanOrEqual(1.5)
  expect(found.right, 'no wider than its hanzi: ' + about).toBeLessThanOrEqual(1.5)
  expect(found.below, 'close to its hanzi: ' + about).toBeLessThanOrEqual(8)
  expect(found.box.width, 'touch width: ' + about).toBeGreaterThanOrEqual(44)
  expect(found.box.height, 'touch height: ' + about).toBeGreaterThanOrEqual(44)
}

for (const position of ['over', 'under']) {
  for (const zoom of [1, 2]) {
    test(`linked hanzi keep their own underline when rows wrap, pinyin ${position}, text ×${zoom}`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 900 })
      await page.clock.setFixedTime(NOW)
      await prefer(page, { 'huiyi.pinyin-position': position, 'huiyi.appearance': 'light', 'huiyi.events.v1': JSON.stringify(lessons) })
      const enlarge = () => page.evaluate((size) => { document.documentElement.style.fontSize = size * 100 + '%' }, zoom)
      await page.goto('/#/word/我国')
      await enlarge()
      const characters = page.locator('.word-characters a')
      await expect(characters).toHaveText(['我', '国'])
      for (const link of await characters.all()) await expectOwnMark(page, link)
      // 国 has six look-alikes, which wrap at this width.
      await page.goto('/#/character/国')
      const similar = page.locator('.lookalikes a')
      await expect(similar.first()).toBeVisible()
      const rows = new Set(await similar.evaluateAll((links) => links.map((link) => Math.round(link.getBoundingClientRect().top))))
      expect(rows.size).toBeGreaterThan(1)
      for (const link of await similar.all()) await expectOwnMark(page, link)
      // 我国 as an example on the 我 card.
      await page.goto('/')
      await pressAndSettle(page.locator('.cta'))
      await expect(page.locator('.word-ruby')).toHaveAttribute('data-word', '我')
      await page.locator('.choice.primary').click()
      const examples = page.locator('button.example')
      await expect(examples).toHaveCount(3)
      for (const link of await examples.all()) await expectOwnMark(page, link)
      const example = page.getByRole('button', { name: '我国', exact: true })
      await example.focus()
      await expect(page.getByRole('tooltip')).toBeVisible()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('dialog')).toContainText('our country')
    })
  }
}

const openWord = async (page: Page, word: string) => {
  await page.goto('/#/word/' + word)
  await expect(page.getByTestId('word-page').locator('.word-ruby')).toHaveAttribute('data-word', word)
  return page.getByTestId('word-page')
}

test('银行 shows its reading, meaning and script first, without a Dictionary label or an E key', async ({ page }) => {
  await page.goto('/#/search')
  await page.getByRole('searchbox').fill('银行')
  await page.locator('.results a').first().click()
  const entry = page.getByTestId('word-page')
  await expect(entry.locator('.word-ruby rt')).toHaveText(['yín', 'háng'])
  for (const part of ['.word-ruby', '.meaning', '.traditional-line', '.definitions', '.word-characters']) {
    await expect(entry.locator(part)).toBeInViewport({ ratio: 1 })
  }
  await expect(entry.locator('p.visually-hidden[lang=zh-Latn-pinyin]')).toHaveText('yín háng') // whole, for screen readers
  await expect(entry.locator('.meaning')).toHaveText('bank')
  await expect(entry.locator('.traditional-line')).toHaveText('Traditional 銀行')
  await expect(entry.locator('.facts').first()).toContainText('Taught in lesson 489')
  await expect(entry).not.toContainText(/Dictionary|All definitions/)
  await expect(entry.locator('kbd:not([data-testid=play] kbd), [aria-keyshortcuts]:not([data-testid=play]), .full-entry')).toHaveCount(0)
  await expect(entry.getByTestId('other-readings')).toHaveCount(0)
  // The rest of the record is there without any activation.
  await expect(entry.getByTestId('definitions')).toHaveText('Measure word: 家 jiā, 个/個 gè')
  await expect(entry.locator('details:not(.familiarity-sense), summary:not(.familiarity-sense > summary)')).toHaveCount(0)
})

test('the search and its focus survive a visit to a character', async ({ page }) => {
  await page.goto('/#/search')
  const box = page.getByRole('searchbox')
  await box.fill('银行')
  await page.locator('.results a').first().click()
  await page.getByTestId('word-page').getByRole('link', { name: '行' }).click()
  await expect(page).toHaveURL(/#\/character\//)
  await expect(page.locator('.character-page .word-ruby rt')).toHaveText('háng')
  await expect(page.locator('.character-page .other-readings h3')).toHaveText(['xíng', 'héng'])
  await page.goBack()
  await expect(page.getByTestId('word-page').locator('.meaning')).toHaveText('bank')
  await page.goForward()
  await page.locator('.back-link').click()
  await expect(box).toHaveValue('银行')
  await expect(box).toBeFocused()
  await expect(page.locator('.results a').first()).toContainText('银行')
})

test('行 lists its other readings in full under their own names', async ({ page }) => {
  const entry = await openWord(page, '行')
  await expect(entry.locator('.word-ruby rt')).toHaveText('xíng')
  await expect(entry.locator('.context')).toHaveText('As in 行不行')
  const others = entry.getByTestId('other-readings').locator('.reading')
  await expect(others.locator('h3')).toHaveText(['háng', 'héng'])
  await expect(others.first().locator('.meaning')).toContainText('line, trade, business')
  await expect(others.first().locator('.definitions li')).toHaveCount(6)
  await expect(others.first()).toContainText('line of business')
  await expect(others.last().locator('.meaning')).toContainText('Used in 道行 dào héng')
  await expect(others.last().locator('.definitions')).toHaveCount(0) // the meaning says it all
})

test('an entry omits what it has no data for', async ({ page }) => {
  // One definition, the same as the meaning: nothing left to list.
  const country = await openWord(page, '我国')
  await expect(country.locator('.definitions')).toHaveCount(0)
  await expect(country.getByTestId('other-readings')).toHaveCount(0)
  const some = await openWord(page, '有些')
  await expect(some.locator('.traditional-line, .context')).toHaveCount(0)
  // 中国 is a name, which only the record says.
  const china = await openWord(page, '中国')
  await expect(china.locator('.entry-tags')).toContainText('name')
})

test('发 is tied to fā in 发展 and left unread in 头发', async ({ page }) => {
  const develop = await openWord(page, '发展')
  await expect(develop.locator('.word-characters li').first()).toContainText('fā')
  const hair = await openWord(page, '头发')
  await expect(hair.locator('.word-ruby rt')).toHaveText(['tóu', 'fa'])
  await expect(hair.locator('.word-characters a')).toHaveText(['头', '发'])
  await expect(hair.locator('.word-characters')).not.toContainText('fā')
})

test('a word outside the lessons still leads to search and its characters', async ({ page }) => {
  await page.goto('/#/word/行国')
  await expect(page.getByText("is not one of HUIYI's lesson words")).toBeVisible()
  await expect(page.getByRole('link', { name: 'Search for it' })).toHaveAttribute('href', /#\/search\?q=/)
  await expect(page.locator('.lookalikes a')).toHaveText(['行', '国'])
  // No reading is shown, so none is recorded or announced.
  await expect(page.locator('main')).not.toContainText(/háng|xíng|guó/)
  await page.locator('.lookalikes a').first().click()
  await expect(page.locator('.character-page .word-ruby')).toHaveAttribute('data-word', '行')
})

for (const shortcuts of ['on', 'off']) {
  test(`E opens the dictionary on a card and does nothing on a full entry, shortcuts ${shortcuts}`, async ({ page }) => {
    await page.clock.setFixedTime(NOW)
    await prefer(page, { 'huiyi.shortcuts': shortcuts, 'huiyi.events.v1': JSON.stringify(lessons) })
    await page.goto('/')
    await pressAndSettle(page.locator('.cta'))
    const card = page.getByTestId('lesson-card')
    await page.keyboard.press('e')
    await expect(card.locator('.entries')).toHaveCount(0) // nothing before the answer
    await page.locator('.choice.primary').click()
    await page.keyboard.press('e')
    const open = card.locator('.entries[open]')
    await expect(open).toHaveCount(shortcuts === 'on' ? 1 : 0)
    await expect(card.locator('.entries kbd')).toHaveCount(shortcuts === 'on' ? 1 : 0)
    // The paused card keeps its state: E on the entry reaches neither page.
    await page.evaluate(() => { location.hash = '#/word/行' })
    const entry = page.getByTestId('word-page')
    await expect(entry).toBeVisible()
    await page.keyboard.press('e')
    await expect(entry.locator('details:not(.familiarity-sense), [aria-keyshortcuts]:not([data-testid=play])')).toHaveCount(0)
    await expect(entry.getByText('capable; competent')).toBeVisible()
    await page.goto('/#/search')
    await page.getByRole('searchbox').fill('')
    await page.keyboard.type('here')
    await expect(page.getByRole('searchbox')).toHaveValue('here')
    await pressAndSettle(page.getByTestId('resume-session'))
    await expect(open).toHaveCount(shortcuts === 'on' ? 1 : 0)
  })
}

test('skip and restore work from the entry', async ({ page }) => {
  const entry = await openWord(page, '银行')
  await entry.getByTestId('skip-word').click()
  await expect(entry.locator('.facts').last()).toContainText('Skipped')
  await expect(entry.getByTestId('skip-word')).toHaveText('Restore')
  await entry.getByTestId('skip-word').click()
  await expect(entry.locator('.facts').last()).toContainText('Not met yet')
})

for (const width of [320, 1440]) {
  for (const language of ['en', 'zh', 'zh-pinyin']) {
    test(`entries fit at ${width} in ${language}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await prefer(page, { 'huiyi.language': language, 'huiyi.pinyin-position': 'under' })
      for (const word of ['行', '江南', '了']) {
        const entry = await openWord(page, word)
        await expect(entry.locator('.definitions').first()).toBeVisible()
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
        expect(await entry.evaluate((card) => card.scrollWidth <= card.clientWidth)).toBe(true)
      }
    })
  }
}
