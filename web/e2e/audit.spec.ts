import { recentExposure } from '../src/model/exposure.ts'
import { previewedAnswer } from '../src/model/session.ts'
import { clearPreviews, includePreviews, rememberPreviews } from '../src/previewExposure.ts'
import { expect, test, type Page } from '@playwright/test'
import { pressAndSettle, settle } from './heard.ts'
import { clearCues, cueKeys, KEY, savedEvents } from './saved.ts'
import { loadData } from '../scripts/data.ts'
import { wordsByReading } from '../src/model/lookup.ts'

/** Added as a script may under the app's security headers, which refuse a <style> element. */
const addStyles = (page: Page, css: string) => page.evaluate((css) => {
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(css)
  document.adoptedStyleSheets.push(sheet)
}, css)

const now = Date.UTC(2026, 11, 20)
const at = new Date(now - 90_000_000).toISOString()
const he = { kind: 'lesson', lesson: 13, word: '他', pinyin: 'ta1', readings: ['他|ta1'], recognition: 'read_correct', at }
const pair = [he, { ...he, lesson: 22, word: '她', readings: ['她|ta1'], recognition: 'placed' }]
const vocabulary = [he, { kind: 'vocab', word: '他', pinyin: 'ta1', answer: 'new', at }]

async function open(page: Page, events: object[], hash = '') {
  await page.clock.setFixedTime(now)
  await page.addInitScript(([key, log]) => localStorage.setItem(key, log), [KEY, JSON.stringify(events)])
  await page.goto('/' + hash)
  await expect(page.locator('.workspace')).toBeVisible()
}

async function preview(page: Page, topic: string) {
  await page.evaluate(topic => { location.hash = '#/progress/' + topic }, topic)
  await expect(page.locator('.breakdown li').first()).toContainText('他')
  if (topic !== 'readingsIntroduced') await expect(page.locator('.breakdown li').first()).toContainText('he; him; his')
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
}

test('restoring a just-previewed 的 cannot earn independent lesson credit', async ({ page }) => {
  await page.clock.setFixedTime(now)
  await page.goto('/#/word/的')
  await page.getByTestId('skip-word').click()
  await expect(page.getByTestId('skip-word')).toHaveText('Restore')
  await page.clock.setFixedTime(now + 31 * 60_000)
  await page.goto('/#/skipped')
  await expect(page.locator('.skipped-words rt')).toHaveText('de')
  await page.getByRole('button', { name: 'Restore 的' }).click()
  await expect(page.locator('.skipped-words li')).toHaveCount(0)
  await page.locator('.back-link').click()
  await pressAndSettle(page.locator('.cta'))
  const card = page.getByTestId('lesson-card')
  await card.locator('.primary').click()
  await expect(card.locator('.good')).toHaveCount(0)
  await card.getByRole('button', { name: 'Continue' }).click()
  await expect.poll(async () => (await savedEvents(page)).find(event => event.kind === 'lesson')?.recognition).toBe('not_yet')
})

test('发 fā excludes 头发 without losing exact or supported neutral readings', async ({ page }) => {
  const data = loadData()
  const words = (character: string, reading: string) => wordsByReading(character, data).get(reading)?.map(word => word.simplified)
  await open(page, [{ ...he, lesson: 148, word: '发展', pinyin: 'fa1 zhan3', readings: ['发|fa1', '展|zhan3'] }], '#/progress/readingsIntroduced?reading=发%7Cfa1')
  await expect(page.locator('.breakdown')).toContainText('发展')
  await expect(page.locator('.breakdown')).not.toContainText('头发')
  expect(words('头', 'tou2')).toContain('头发')
  expect(words('分', 'fen1')).not.toContain('部分')
  expect(words('个', 'ge4')).toContain('一个')
  expect(words('西', 'xi1')).toContain('东西')
  expect(words('行', 'hang2')).toContain('银行')
  expect(words('行', 'xing2')).not.toContain('银行')
  expect(words('长', 'chang2')).toContain('长沙')
  expect(words('长', 'zhang3')).toContain('成长')
})

test('word details omit unsupported character pronunciations', async ({ page }) => {
  await page.goto('/#/word/头发')
  const parts = page.locator('.word-characters')
  await expect(parts).toContainText('头')
  await expect(parts).toContainText('发')
  await expect(parts).not.toContainText('fā')
})

for (const choice of [true, false]) {
  const type = choice ? 'choice' : 'meaning'
  const events = choice ? pair : vocabulary
  const topic = choice ? 'wordsIntroduced' : 'newVocabulary'
  test(type + ' preview before planning leaves the review due until the window expires', async ({ page }) => {
    await open(page, events)
    const review = page.locator('.review-action')
    await expect(review).toBeEnabled()
    await preview(page, topic)
    await page.locator('.back-link').click()
    await expect(review).toBeDisabled()
    await expect(page.getByTestId('held')).toBeVisible()
    await page.clock.setFixedTime(now + 30 * 60_000)
    await page.reload()
    await expect(review).toBeEnabled()
    await pressAndSettle(review)
    await expect(page.getByTestId(type + '-card')).toBeVisible()
  })

  for (const before of [true, false]) {
    test(type + ' freezes assistance when answered, lookup ' + (before ? 'before' : 'after'), async ({ page }) => {
      await open(page, events)
      await pressAndSettle(page.locator('.review-action'))
      const card = page.getByTestId(type + '-card')
      const respond = () => choice ? card.getByRole('button', { name: '他', exact: true }).click() : card.locator('.primary').click()
      await expect(card).toBeVisible()
      if (!before) await respond()
      const question = await card.innerText()
      await preview(page, topic)
      await page.getByTestId('resume-session').click()
      await expect(card).toHaveText(question, { useInnerText: true }) // at once: a right choice moves on by itself
      await settle(page)
      if (before) await respond()
      if (!choice) await card.locator('.good').click()
      await expect(page.getByTestId('progress')).toBeVisible()
      const reviews = (await savedEvents(page)).filter(e => e.kind === 'review')
      expect(reviews).toHaveLength(before ? 0 : 1)
      if (!before) expect(reviews[0]).toMatchObject({ answer: 'got', word: '他' })
      await page.clock.setFixedTime(now + 30 * 60_000)
      await page.reload()
      if (before) await expect(page.locator('.review-action')).toBeEnabled()
      else await expect(page.locator('.review-action')).toBeDisabled()
    })
  }
}

test('pronunciation by itself leaves the meaning review eligible', async ({ page }) => {
  await open(page, vocabulary)
  await preview(page, 'readingsIntroduced')
  await page.locator('.back-link').click()
  await pressAndSettle(page.locator('.review-action'))
  await expect(page.getByTestId('meaning-card')).toBeVisible()
})

for (const edge of ['padding', 'boundary']) {
  test('skipped pronunciation needs visible area, excluding ' + edge, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 600 })
    await page.goto('/#/word/的')
    await page.getByTestId('skip-word').click()
    await expect(page.getByTestId('skip-word')).toHaveText('Restore')
    await page.goto('/#/')
    await clearCues(page)
    await page.reload()
    await expect(page.locator('#skipped-count')).toHaveText('1')
    await addStyles(page, '.skipped-words { margin-top: 900px; margin-bottom: 900px; }')
    await page.locator('#skipped').click()
    const rt = page.locator('.skipped-words rt')
    await expect(rt).toHaveText('de')
    const target = edge === 'padding' ? page.locator('.skipped-words li') : rt
    await target.evaluate((node, padding) => window.scrollBy(0, Math.floor(node.getBoundingClientRect().top) - innerHeight + (padding ? 2 : 0)), edge === 'padding')
    if (edge === 'boundary') {
      await rt.evaluate(el => {
        el.closest('li')!.style.transform = 'translateY(' + (innerHeight - el.getBoundingClientRect().top) + 'px)'
      })
      expect(await rt.evaluate(el => el.getBoundingClientRect().top)).toBe(600)
    } else {
      expect(await rt.evaluate(el => el.getBoundingClientRect().top)).toBeGreaterThan(600)
    }
    const seen = async () => (await cueKeys(page)).join('\n')
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    expect(await seen()).not.toContain('w:的|de5')
    await rt.scrollIntoViewIfNeeded()
    await expect.poll(seen).toContain('w:的|de5')
  })
}

test('a settled search result with only its pronunciation visible cannot delay meaning', async ({ page }) => {
  await open(page, vocabulary, '#/search')
  await addStyles(page, '.results .result-meaning { transform: translateY(100vh) }')
  await page.getByRole('searchbox').fill('他')
  const row = page.locator('.results li[data-word="他"]')
  await expect(row.locator('.pinyin')).toBeInViewport()
  await expect(row.locator('.result-meaning')).not.toBeInViewport()
  const seen = async () => (await cueKeys(page)).join('\n')
  await expect.poll(seen).toContain('w:他|ta1')
  expect(await seen()).not.toContain('m:他|ta1')
  await page.evaluate(() => { location.hash = '#/' })
  await expect(page.locator('.review-action')).toBeEnabled()
})

test('a meaning miss after help still records the lapse', async ({ page }) => {
  await open(page, vocabulary)
  await pressAndSettle(page.locator('.review-action'))
  await expect(page.getByTestId('meaning-card')).toBeVisible()
  await preview(page, 'newVocabulary')
  await pressAndSettle(page.getByTestId('resume-session'))
  const card = page.getByTestId('meaning-card')
  await card.locator('.primary').click()
  await card.getByRole('button', { name: 'Missed' }).click()
  await expect.poll(async () => (await savedEvents(page)).find(event => event.kind === 'review')?.answer).toBe('missed')
})

test('the lesson example mini entry also avoids fā for 头发', async ({ page }) => {
  const lesson = loadData().lessons.find(l => l.say_it_in.some(group => group.words.includes('头发')))
  await page.route('**/lessons.json', route => route.fulfill({ json: [lesson] }))
  await page.goto('/')
  await pressAndSettle(page.locator('.cta'))
  await page.getByTestId('lesson-card').locator('.primary').click()
  await page.getByRole('button', { name: '头发', exact: true }).click()
  await expect(page.locator('.mini-characters')).toContainText('发')
  await expect(page.locator('.mini-characters')).not.toContainText('fā')
})

test('real previews hold only supported character answers, including neutral tones', () => {
  const data = loadData()
  const shown = () => includePreviews(recentExposure([], data, now), now)
  const held = (character: string, pinyin: string) => previewedAnswer({ type: 'choose', character, pinyin }, data, shown())
  try {
    for (const [name, character, pinyin] of [['头发', '发', 'fa1'], ['部分', '分', 'fen1'], ['商量', '量', 'liang4']]) {
      const word = data.words.get(name)!
      for (const full of [false, true]) {
        clearPreviews()
        rememberPreviews(data, [word], full, now)
        expect(shown().words).toContain(name + '|' + word.pinyin)
        expect(previewedAnswer({ type: 'meaning', word: name }, data, shown())).toBe(true)
        expect.soft(held(character, pinyin), name).toBe(false)
        if (name === '头发') expect(held('头', 'tou2')).toBe(true)
      }
      const exposure = recentExposure([{ kind: 'review', card: 'read', word: name, pinyin: word.pinyin,
        at: new Date(now).toISOString(), first: false, answer: 'got' }], data, now)
      expect.soft(exposure.readings).not.toContain(character + '|' + pinyin)
    }
    // The full entry explicitly shows duō shǎo alongside neutral duō shao.
    const howMany = data.words.get('多少')!
    clearPreviews()
    rememberPreviews(data, [howMany], false, now)
    expect(held('少', 'shao3')).toBe(false)
    rememberPreviews(data, [howMany], true, now)
    expect(held('少', 'shao3')).toBe(true)

    for (const [name, character, pinyin] of [['发展', '发', 'fa1'], ['一个', '个', 'ge4'], ['东西', '西', 'xi1'], ['看看', '看', 'kan4'], ['免费', '费', 'fei4']]) {
      clearPreviews()
      rememberPreviews(data, [data.words.get(name)!], false, now)
      expect(held(character, pinyin), name).toBe(true)
    }
  } finally {
    clearPreviews()
  }
})

test('a due 发 fā question survives viewing 头发 but waits after 发展', async ({ page }) => {
  const fa = { ...he, lesson: 148, word: '发展', pinyin: 'fa1 zhan3', readings: ['发|fa1'] }
  await open(page, [fa, pair[1]], '#/word/头发')
  await expect(page.getByTestId('word-page')).toBeVisible()
  const seen = async () => (await cueKeys(page)).join('\n')
  await expect.poll(seen).toContain('r:头|tou2')
  await page.evaluate(() => { location.hash = '#/' })
  await expect(page.locator('.review-action')).toBeEnabled()
  expect(await seen()).not.toContain('r:发|fa1')
  await page.evaluate(() => { location.hash = '#/word/发展' })
  await expect.poll(seen).toContain('r:发|fa1')
  await page.evaluate(() => { location.hash = '#/' })
  await expect(page.locator('.review-action')).toBeDisabled()
})
