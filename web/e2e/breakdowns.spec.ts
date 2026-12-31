import { expect, test } from '@playwright/test'
import { pressAndSettle } from './heard.ts'
import { loadData } from '../scripts/data.ts'
import { cueKeys, cueRecord, KEY, savedEvents } from './saved.ts'

const lessons = loadData().lessons.map(({ number, word, pinyin, new: readings }) => ({
  kind: 'lesson', lesson: number, word, pinyin, readings: readings.map(r => r.character + '|' + r.pinyin),
  recognition: 'placed', at: new Date(Date.UTC(2025, 0, 1) + number * 1000).toISOString(),
}))

// The private fixture of the enabled build has no words to mark, so no list of them.
const marking = process.env.HUIYI_FAMILIARITY_FIXTURE ? 0 : 1

test('named Home links explain even empty totals and return focus', async ({ page }) => {
  await page.goto('/')
  const links = page.getByTestId('progress').getByRole('link')
  await expect(links).toHaveCount(7 + marking)
  if (marking) await expect(links.nth(6)).toHaveAccessibleName('Words you know by ear 0') // its list: familiar-words.spec.ts
  const notes = new Set()
  for (const link of (await links.all()).slice(0, 6)) {
    await expect(link).toHaveAccessibleName(/.+0/)
    await link.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('status').filter({ hasText: 'Nothing here yet' })).toBeVisible()
    notes.add(await page.locator('.page > .note').first().innerText())
    await page.goBack()
    await expect(link).toBeFocused()
  }
  expect(notes.size).toBe(6)
  const skipped = links.last()
  await expect(skipped).toHaveAccessibleName('Skipped words (0)')
  await skipped.press('Enter')
  await expect(page.locator('.page')).toContainText('You can skip any word from its dictionary page')
  await page.goBack()
  await expect(skipped).toBeFocused()
  expect(await savedEvents(page)).toHaveLength(0)
})

test('placement lists page through anchors, preserve dictionary context and expose only displayed readings', async ({ page }) => {
  const log = lessons.slice(0, 500)
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify(log)])
  await page.goto('/')
  const home = page.getByTestId('progress')
  await expect(home.getByRole('link', { name: /Words introduced.*500/ })).toBeVisible()
  await home.getByRole('link', { name: /Words introduced.*500/ }).click()
  await expect(page.locator('.results li').first()).toContainText('de')
  const seen = async () => (await cueKeys(page)).join('\n')
  await expect.poll(seen).toContain('w:的|de5')
  expect(await seen()).not.toContain('w:银行|yin2 hang2')
  expect(await seen()).not.toContain('w:' + lessons[39].word + '|')
  await page.goBack()
  await home.getByRole('link', { name: /Lessons done.*500/ }).click()
  await expect(page.locator('.results li').first()).toContainText('的')
  await expect(page.locator('.results li').first()).toContainText('de')
  await page.getByRole('link', { name: 'Next', exact: true }).first().click()
  await expect(page.locator('.results li').first()).toContainText('lesson 41')
  await page.goBack()
  await expect(page.getByRole('link', { name: 'Next', exact: true })).toBeFocused()
  await page.goForward()
  await page.locator('.results a').first().click()
  await page.locator('.word-characters a').first().click()
  await expect(page).toHaveURL(/character\//)
  await page.locator('.back-link').click()
  await expect(page.locator('.results a').first()).toBeFocused()
  await page.locator('.back-link').click()
  await home.getByRole('link', { name: /Character readings introduced/ }).click()
  const previews = () => cueKeys(page)
  await expect.poll(previews).toContain('r:的|de5')
  expect(await previews()).not.toContain('r:行|hang2')
  const row = page.getByRole('link', { name: /行.*háng/ })
  for (let i = 0; i < 20 && !await row.count(); i++) {
    const first = await page.locator('.results a').first().getAttribute('href')
    await page.getByRole('link', { name: 'Next', exact: true }).first().click()
    await expect(page.locator('.results a').first()).not.toHaveAttribute('href', first!)
  }
  await row.evaluate(link => link.scrollIntoView({ block: 'start' }))
  // Tap directly. Locator.click scrolls a fractional row edge into view
  // in WebKit, changing the starting offset before pointerdown.
  const tapRow = async () => {
    const box = (await row.boundingBox())!
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
  }
  const scroll = await page.evaluate(() => window.scrollY)
  await tapRow()
  await expect(page.locator('.results')).toContainText('银行')
  await expect(page.locator('.results')).not.toContainText('进行')
  await expect.poll(previews).toContain('r:行|hang2')
  expect(await previews()).not.toContain('w:银行|yin2 hang2')
  await page.goBack()
  await expect(row).toBeFocused()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scroll)
  await tapRow()
  await expect(page.locator('.results')).toContainText('银行')
  await page.locator('.back-link').click()
  await expect(row).toBeFocused()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scroll)
  expect(await savedEvents(page)).toHaveLength(log.length)
})

for (const before of [true, false]) {
  test('paused review keeps assistance at reveal after a long progress visit ' + (before ? 'before' : 'after') + ' reveal', async ({ page }) => {
    const start = Date.UTC(2026, 11, 20)
    await page.clock.setFixedTime(start)
    await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify([{ ...lessons[0], recognition: 'read_correct' }])])
    await page.goto('/')
    await pressAndSettle(page.getByRole('button', { name: /Review only/ }))
    await expect(page.locator('.read-card .word-ruby')).toHaveAttribute('data-word', '的')
    if (!before) await page.locator('.choice.primary').click()
    await page.evaluate(() => { location.hash = '#/progress/readingsIntroduced' })
    await expect(page.locator('.breakdown a')).toContainText('de')
    await expect.poll(async () => (await cueKeys(page)).join('\n')).toContain('的|de5')
    await page.clock.setFixedTime(start + 31 * 60_000)
    await pressAndSettle(page.getByTestId('resume-session'))
    if (before) await page.locator('.choice.primary').click()
    await page.locator('.good').click()
    await expect.poll(async () => (await savedEvents(page)).length).toBeGreaterThan(1)
    expect((await savedEvents(page))[1].primed === true).toBe(before)
  })
}

test('a missing or changed anchor keeps its lesson without borrowing a different meaning', async ({ page }) => {
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify(lessons.slice(0, 2))])
  await page.route('**/lesson_words.json', async route => {
    const words = [...loadData().words.values()].filter(word => word.simplified !== '了')
    Object.assign(words.find(word => word.simplified === '的')!, { pinyin: 'di4', meaning: 'unrelated gloss' })
    await route.fulfill({ json: words })
  })
  await page.goto('/#/progress/lessonsDone')
  await expect(page.locator('.breakdown li')).toHaveCount(2)
  await expect(page.locator('.breakdown')).not.toContainText('unrelated gloss')
  await expect(page.locator('.breakdown a')).toHaveCount(0)
})

test('the six populated counts match their rows after placement, reviews and vocabulary reports', async ({ page }) => {
  const log: unknown[] = lessons.slice(0, 2)
  const at = (day: number) => new Date(Date.UTC(2025, 0, day)).toISOString()
  for (const { word, pinyin } of lessons.slice(0, 2)) log.push({ kind: 'vocab', at: at(2), word, pinyin, answer: 'new' })
  log.push({ kind: 'vocab', at: at(3), word: '了', pinyin: 'le5', answer: 'known' })
  for (const day of [5, 13, 30]) {
    for (const card of ['read', 'choose', 'meaning']) {
      log.push({ kind: 'review', card, word: '的', pinyin: 'de5', first: false, answer: 'got', at: at(day) })
    }
  }
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify(log)])
  await page.goto('/')
  const counts = { lessonsDone: 2, readingsIntroduced: 2, readingsRecognized: 1, wordsIntroduced: 2, wordsMastered: 1, newVocabulary: 1 }
  for (const [topic, count] of Object.entries(counts)) {
    const link = page.locator('#' + topic)
    await expect(link).toHaveAccessibleName(new RegExp(' ' + count + '( of |$)'))
    await page.locator('#' + topic + '-count').click({ force: true })
    await expect(page.locator('.breakdown li')).toHaveCount(count)
    await expect(page.locator('.breakdown li').first()).toContainText('的')
    if (count === 2) await expect(page.locator('.breakdown li').last()).toContainText('了')
    await page.goBack()
    await expect(link).toBeFocused()
  }
  expect(await savedEvents(page)).toHaveLength(log.length)
})

test('Skipped words stays last in Progress and returns from the dictionary through Restore', async ({ page }) => {
  const start = Date.UTC(2026, 11, 20)
  await page.clock.setFixedTime(start)
  await page.goto('/#/word/不')
  await page.getByTestId('skip-word').click()
  await expect(page.getByTestId('skip-word')).toHaveText('Restore')
  await page.locator('.masthead .brand').click()
  await expect(page.locator('.tools a[href="#/skipped"]')).toHaveCount(0)
  const link = page.getByTestId('progress').getByRole('link').last()
  await expect(link).toHaveAccessibleName('Skipped words (1)')
  await link.click()
  const word = page.getByTestId('skipped-words').getByRole('link')
  await word.click()
  await expect(page.locator('.back-link')).toHaveText('Skipped words')
  await page.locator('.back-link').click()
  await expect(word).toBeFocused()
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await page.clock.setFixedTime(start + 31 * 60_000)
  await page.getByRole('button', { name: 'Restore 不' }).click()
  await expect(page.getByTestId('skipped-words').locator('li')).toHaveCount(0)
  const timestamp = new Map(await cueRecord(page)).get('w:不|bu4')
  expect(timestamp).toBe(start + 31 * 60_000)
  await page.locator('.back-link').click()
  await expect(link).toHaveAccessibleName('Skipped words (0)')
  await expect(link).toBeFocused()
})
