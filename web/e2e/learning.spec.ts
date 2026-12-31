import { failSaves, savedEvents } from './saved.ts'
import { expect, test, type Page } from '@playwright/test'
import { HAS_CLIPS, pressAndSettle, lessonWords, twoTaps } from './heard.ts'

// One learner, three days, real data: the first 30 lessons, their unlocked
// words and the next days' reviews, with a reload in between.

const DAY = 24 * 60 * 60 * 1000
/** Longer than keys.ts SETTLE_MS: a second press of the same key after this counts. */
const SETTLE = 300
const START = new Date('2026-12-18T09:00:00').getTime()

async function setDay(page: Page, day: number) {
  await page.clock.setFixedTime(new Date(START + day * DAY))
}

/** How to answer lesson cards: read it or not, and whether to mark the anchor word new. Other cards: Got it. */
type Choices = { lesson: 'Not yet' | 'Show answer'; vocabulary: 'known' | 'new' }

/** Button names in each interface language (src/messages.ts). */
const LABELS = {
  en: { notYet: 'Not yet', show: 'Show answer', yes: 'Got it', next: 'Continue', newWord: /New word to me/, got: /^Got it/, meaning: 'Show meaning' },
  zh: { notYet: '还不会', show: '显示答案', yes: '读对了', next: '继续', newWord: /标为生词/, got: /^(读对了|知道)$/, meaning: '显示词义' },
} as const
const labelsFor = (language: 'en' | 'zh' | 'zh-pinyin') => LABELS[language === 'en' ? 'en' : 'zh'] // names stay plain Chinese in pinyin mode

/** Answers whatever card is showing; returns false when the session is over. */
async function answerCard(page: Page, choices: Choices, language: 'en' | 'zh' | 'zh-pinyin' = 'en'): Promise<boolean> {
  const label = labelsFor(language)
  const card = page.locator('article.card')
  if ((await card.count()) === 0) return false
  const kind = await card.getAttribute('data-testid')
  if (kind === 'lesson-card') {
    await page.getByRole('button', { name: choices.lesson === 'Not yet' ? label.notYet : label.show, exact: true }).click()
    if (choices.vocabulary === 'new') await page.getByRole('checkbox', { name: label.newWord }).check()
    if (choices.lesson === 'Show answer') await page.getByRole('button', { name: label.yes, exact: true }).click()
    else await page.getByRole('button', { name: label.next, exact: true }).click()
  } else if (kind === 'read-card') {
    await page.getByRole('button', { name: label.show, exact: true }).click()
    await page.getByRole('button', { name: label.got }).click()
  } else if (kind === 'choice-card') {
    const shown = await card.elementHandle()
    await page.locator('.choices.characters .choice').first().click()
    // A right answer moves on by itself after a moment; a wrong one waits for Continue.
    await expect(page.locator('.choice-card[data-picked]')).toHaveCount(1)
    const next = page.locator('.choice-card .choice.primary')
    if (await next.isVisible()) await next.click()
    await page.waitForFunction((element) => !element?.isConnected, shown)
  } else {
    await page.getByRole('button', { name: label.meaning, exact: true }).click()
    await page.getByRole('button', { name: label.got }).click()
  }
  return true
}

async function finishSession(page: Page, choices: Choices = { lesson: 'Not yet', vocabulary: 'known' }, language: 'en' | 'zh' | 'zh-pinyin' = 'en') {
  for (let guard = 0; guard < 200; guard++) {
    if (!(await answerCard(page, choices, language))) return
  }
  throw new Error('session did not end')
}

async function progressValue(page: Page, label: string): Promise<string> {
  return (await page.getByTestId('progress').locator('dt', { hasText: label }).locator('xpath=following-sibling::dd[1]').innerText()).trim()
}

test('a learner works through the first lessons over three days, with progress kept across reloads', async ({ page }) => {
  await setDay(page, 0)
  await page.goto('/')
  await expect(page.locator('.welcome .today').getByText('10 lessons available · 0 reviews due')).toBeVisible()
  await pressAndSettle(page.getByRole('button', { name: 'Start' }))

  // Practice uses the same shell, with a session header above the card.
  await expect(page.locator('.philosophy')).toBeVisible()
  await expect(page.getByRole('button', { name: /^End session/ })).toBeVisible()
  await expect(page.getByRole('progressbar', { name: 'Session progress' })).toHaveAttribute('aria-valuetext', '0 of 10 cards done · Learning')
  await page.getByRole('button', { name: 'Menu' }).click()
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Settings' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Language' })).toBeVisible()
  // Keys meant for the open menu do not touch the card, and Esc closes the menu, not the session.
  await page.keyboard.press('1')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Menu' })).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByTestId('lesson-card').getByRole('button', { name: 'Show answer' })).toBeVisible()

  // Lesson 1: recognition is assessed before anything is revealed.
  const lesson = page.getByTestId('lesson-card')
  await expect(lesson.locator('.card-label')).toHaveText('New character')
  await expect(lesson.locator('.card-kind-detail, .card-label svg')).toHaveCount(0)
  await expect(lesson).toHaveAttribute('data-family', 'character')
  await expect(lesson.locator('.hanzi-large')).toHaveText('的')
  await expect(page.getByText('Can you read it?')).toBeVisible()
  await expect(lesson.locator('.meaning')).toHaveCount(0)
  await expect(lesson.getByText('As in 我的')).toBeVisible()
  await expect(lesson.locator('.pinyin')).toHaveCount(0)
  await page.getByRole('button', { name: 'Show answer' }).click()
  await expect(lesson.locator('.meaning')).toContainText('particle marking possession or description')
  // Examples carry their pinyin over each character, the taught one highlighted.
  const example = lesson.locator('.say-it-in .ruby-word').first()
  await expect(example).toHaveText('真zhēn的de')
  await expect(example.locator('rt')).toHaveText(['zhēn', 'de'])
  await expect(example.locator('ruby.new-character')).toHaveText('的de')
  await expect(page.getByRole('checkbox', { name: /New word to me/ })).not.toBeChecked()
  // A lesson asks yes or no: Missed and Got it, without Close.
  await expect(lesson.locator('.choices .choice')).toHaveText([/^Missed/, /^Got it/])
  await page.getByRole('button', { name: 'Got it', exact: true }).click()

  // Lessons 2-6, with the anchors of "Not yet" lessons coming back a few cards
  // later for relearning; then 不 (lesson 7) unlocks 不是 with its spoken tone.
  let sawRelearn = false
  for (let guard = 0; guard < 30; guard++) {
    const label = (await page.locator('article.card .card-label').textContent()) ?? ''
    if (await page.locator('.lesson-card .word-ruby[data-word="不"]').isVisible()) break
    if (label === 'Word review') sawRelearn = true
    await answerCard(page, { lesson: 'Not yet', vocabulary: 'known' })
  }
  expect(sawRelearn).toBe(true)
  await answerCard(page, { lesson: 'Not yet', vocabulary: 'known' })
  const unlocked = page.getByTestId('read-card')
  // A first read: words built from characters the learner has learned, whether or not the word itself is new to them.
  await expect(unlocked.locator('.card-label')).toHaveText('New word')
  await expect(unlocked).toHaveAttribute('data-family', 'word')
  await expect(unlocked.locator('.hanzi-large')).toHaveText('不是')
  // The pinyin slots over the characters hold their place before the answer, so the word does not move.
  const before = await unlocked.locator('.hanzi-large').boundingBox()
  await page.getByRole('button', { name: 'Show answer' }).click()
  await expect(unlocked.locator('.word-ruby rt')).toHaveText(['bú', 'shì'])
  const after = await unlocked.locator('.hanzi-large').boundingBox()
  expect(Math.abs(after!.y - before!.y)).toBeLessThan(1)
  expect(Math.abs(after!.height - before!.height)).toBeLessThan(1)
  await page.getByRole('button', { name: /^Got it/ }).click()

  await finishSession(page)
  await expect(page.getByTestId('summary')).toContainText('10 new lessons')
  expect(await progressValue(page, 'Lessons done')).toMatch(/^10 of [0-9]+$/)
  expect(await progressValue(page, 'Words mastered')).toBe('0')

  await page.reload()
  expect(await progressValue(page, 'Lessons done')).toMatch(/^10 of [0-9]+$/)
  await expect(page.getByText('Nothing more for today')).toBeVisible()

  // Day 2: reviews come first, then ten more lessons. Mark one word new to see its meaning card later.
  await setDay(page, 1)
  await page.reload()
  await expect(page.locator('.welcome .today').getByText(/^10 lessons available · \d+ reviews? due/)).toBeVisible()
  await pressAndSettle(page.getByRole('button', { name: 'Start' }))
  // Yesterday's read and choice cards are due; the review comes before any lesson.
  await expect(page.locator('article.card .card-label')).toHaveText(/^(Word review|Character review)$/)
  await finishSession(page, { lesson: 'Not yet', vocabulary: 'new' })
  expect(await progressValue(page, 'Lessons done')).toMatch(/^20 of [0-9]+$/)
  expect(Number(await progressValue(page, 'Words new to you'))).toBeGreaterThanOrEqual(10)

  // Day 3: meaning cards for the new words appear among the reviews. With two
  // days of "Not yet" lessons due, the backlog may hold back a few new lessons.
  await setDay(page, 2)
  await page.reload()
  const plan = (await page.locator('.welcome .today').innerText()).match(/(\d+) lessons? available/)
  const planned = Number(plan?.[1])
  expect(planned).toBeGreaterThan(0)
  await pressAndSettle(page.getByRole('button', { name: 'Start' }))
  let sawMeaningCard = false
  for (let guard = 0; guard < 300; guard++) {
    if ((await page.getByTestId('meaning-card').count()) > 0) sawMeaningCard = true
    if (!(await answerCard(page, { lesson: 'Show answer', vocabulary: 'known' }))) break
  }
  expect(sawMeaningCard).toBe(true)
  expect(await progressValue(page, 'Lessons done')).toMatch(new RegExp(`^${20 + planned} of [0-9]+$`))
  expect(Number(await progressValue(page, 'Words introduced'))).toBeGreaterThan(30)
})

test('the app explains how to build missing data', async ({ page }) => {
  await page.route('**/lessons.json', (route) => route.fulfill({ status: 404 }))
  await page.goto('/')
  await expect(page.getByText('python -m pipeline.mvp')).toBeVisible()
})

test('a session can be done from the keyboard alone', async ({ page }) => {
  await setDay(page, 0)
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible()
  await page.keyboard.press('Space') // Start
  const lesson = page.getByTestId('lesson-card')
  await expect(lesson.locator('.hanzi-large')).toHaveText('的')
  await page.waitForTimeout(SETTLE) // a person reads the card before pressing Space again
  await page.keyboard.press('Space') // Show answer
  await expect(lesson.locator('.meaning')).toBeVisible()
  await page.keyboard.press('n') // New word to me
  await expect(page.getByRole('checkbox', { name: /New word to me/ })).toBeChecked()
  await page.keyboard.press('n')
  await expect(page.getByRole('checkbox', { name: /New word to me/ })).not.toBeChecked()
  await page.keyboard.press('2')
  await page.keyboard.press('Space')
  await expect(lesson.locator('.hanzi-large')).toHaveAttribute('data-word', '的')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Space')
  await expect(lesson.locator('.hanzi-large')).toHaveText('了')
  await page.waitForTimeout(SETTLE) // adjacent grades share one guard
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Space') // Not yet
  await expect(lesson.locator('.meaning')).toBeVisible()
  await page.keyboard.press('n')
  await page.waitForTimeout(SETTLE)
  await page.keyboard.press('Space') // Continue
  await expect(lesson.locator('.hanzi-large')).toHaveText('我')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('progress')).toBeVisible()
  expect(await progressValue(page, 'Lessons done')).toMatch(/^2 of [0-9]+$/)
  await page.waitForTimeout(SETTLE)
  // Once a lesson is done the home page greets a returning learner, across reloads.
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your daily practice.')
  expect(await progressValue(page, 'Words new to you')).toBe('1')

  // Restarting puts 了 (not yet read) first, for relearning. Space shows the
  // answer but never grades it.
  await page.keyboard.press('Space')
  const review = page.getByTestId('read-card')
  await expect(review.locator('.hanzi-large')).toHaveText('了')
  await page.waitForTimeout(SETTLE)
  await page.keyboard.press('Space')
  await page.keyboard.press('Space')
  await expect(review.getByRole('button', { name: /^Got it/ })).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Space')
  await expect(page.getByTestId('lesson-card').locator('.hanzi-large')).toHaveText('我')
})

test('search leads to word and character pages, following redirects and pinyin', async ({ page }) => {
  await setDay(page, 0)
  await page.goto('/')
  await page.getByRole('button', { name: 'Start' }).waitFor()
  await page.keyboard.press('/')
  const box = page.getByRole('searchbox', { name: /Search words/ })
  await expect(box).toBeFocused()
  await box.fill('yinhang')
  await expect(page.locator('.results li').first()).toContainText('银行')
  await box.fill('自已') // a common misspelling of 自己
  await expect(page.locator('.results li').first()).toContainText('usual spelling')
  await box.fill('銀行')
  await page.keyboard.press('Enter')
  const word = page.getByTestId('word-page')
  await expect(word.locator('.hanzi-large')).toHaveAttribute('data-word', '银行')
  await expect(word.locator('.word-ruby rt')).toHaveText(['yín', 'háng'])
  await expect(word).toContainText('Taught in lesson')
  await expect(word).toContainText('Not met yet')
  await word.getByRole('link', { name: '行' }).click()
  const character = page.locator('.character-page') // the same entry as the word 行
  await expect(character.locator('.word-ruby rt')).toHaveText('háng')
  await expect(character).toContainText('xíng')
  await expect(character).toContainText('háng')
  await expect(character.getByRole('link', { name: '银行' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible()
})

test('About links to the full source credits and notices', async ({ page }) => {
  await page.goto('/#/about')
  await expect(page.getByRole('heading', { name: 'About HUIYI' })).toBeVisible()
  await expect(page.getByText(/Play the word|listening check/i)).toHaveCount(0)
  await expect(page.getByText(/CC-CEDICT/)).toHaveCount(0)
  await page.getByRole('link', { name: 'Sources and licenses' }).click()
  await expect(page).toHaveURL(/#\/sources$/)
  const sources = page.locator('.sources')
  await expect(sources.locator('article')).toHaveCount(HAS_CLIPS ? 10 : 9)
  await expect(sources.locator('article').filter({ hasText: 'MDBG' })).toContainText('CC-CEDICT')
  await expect(sources.locator('article').filter({ hasText: 'MDBG' })).toContainText('CC BY-SA 4.0')
  await expect(sources.locator('article').filter({ hasText: 'Make Me a Hanzi' })).toContainText('LGPL-3.0-or-later')
  await expect(sources.getByRole('link', { name: 'GNU GPL v3' })).toHaveAttribute('href', '/GPL-3.0.txt')
  await expect(sources).toContainText('training data affect its predictions remains unresolved')
  await expect(sources.getByRole('link', { name: 'data license file' })).toHaveAttribute('href', '/LICENSE')
  // Every license kept with the app is there. A missing file would be answered with the app's page.
  const files = [...new Set(await sources.locator('a[href^="/"]').evaluateAll((links) => links.map((link) => link.getAttribute('href')!)))]
  expect(files.length).toBeGreaterThanOrEqual(5)
  for (const file of files) expect(await (await page.request.get(file)).text(), file).not.toMatch(/<!doctype/i)
  // MIT, for the code libraries: the notice goes with every copy, and bundling drops it.
  const notices = await (await page.request.get('/NOTICES.txt')).text()
  for (const text of ['react 19', 'react-dom 19', 'scheduler ', 'Copyright (c) Meta Platforms', 'The above copyright notice and this permission notice shall be included']) expect(notices).toContain(text)
  await expect(sources.getByRole('link', { name: 'NOTICES.txt' })).toHaveAttribute('href', '/NOTICES.txt')
  await expect(sources.getByRole('link', { name: 'GitHub', exact: true })).toHaveAttribute('href', 'https://github.com/evanwlaw/huiyi')
  const audio = sources.locator('article').filter({ hasText: 'Audio-CMN' })
  await expect(audio).toHaveCount(HAS_CLIPS ? 1 : 0)
  if (HAS_CLIPS) {
    for (const speaker of ['Chen Wang', 'Yue Tan']) await expect(audio).toContainText(speaker)
    await expect(audio.getByRole('link', { name: 'CC BY-SA 4.0' })).toHaveAttribute('href', 'https://creativecommons.org/licenses/by-sa/4.0/')
  }
})

test('a lesson shows the sound clue of a character with a reliable sound component', async ({ page }) => {
  await setDay(page, 0)
  await page.goto('/')
  await pressAndSettle(page.getByRole('button', { name: 'Start' }))
  for (let guard = 0; guard < 30; guard++) {
    if (await page.locator('.lesson-card .word-ruby[data-word="在"]').isVisible()) break
    await answerCard(page, { lesson: 'Show answer', vocabulary: 'known' })
  }
  await expect(page.getByTestId('lesson-card').locator('.hanzi-large')).toHaveText('在')
  await expect(page.getByTestId('sound-clue')).toHaveCount(0) // nothing before the answer
  await page.getByRole('button', { name: 'Show answer' }).click()
  await expect(page.getByTestId('sound-clue')).toHaveText(/在\s*has\s*才\s*cái \(rhymes\)/)
})

test('placement turns the common words a learner taps and reads into quick checks', async ({ page }) => {
  await setDay(page, 0)
  await page.goto('/')
  await page.getByRole('link', { name: 'Skip the words you know' }).click()
  const placement = page.getByTestId('placement')
  await page.getByRole('button', { name: /Begin/ }).waitFor()
  await page.keyboard.press('Space') // Begin
  // The first screen is the 100 most common words: tap all twelve from the keyboard.
  await expect(placement).toHaveAttribute('data-stage', 'sweep')
  for (let row = 0; row < 3; row++) {
    await page.keyboard.press('ArrowDown')
    await expect(placement.locator('.activity-controls [role=status]')).toHaveAttribute('lang', 'zh-CN')
    await page.keyboard.press('Space')
    for (let col = 1; col < 4; col++) {
      await page.keyboard.press(row === 1 ? 'ArrowLeft' : 'ArrowRight')
      await page.keyboard.press('Space')
    }
  }
  await page.keyboard.press('ArrowDown')
  await expect(placement.locator('.word-toggle.on')).toHaveCount(12)
  const tapped = await placement.locator('.word-toggle span[lang]').allTextContents()
  await page.keyboard.press('Space')
  // The next screen, rarer words: none known. Then stop.
  for (const key of ['ArrowUp', 'ArrowUp', 'Space', 'ArrowUp', 'Space']) await page.keyboard.press(key)
  // Answer every check with the right pinyin, taken from the lesson data.
  await placement.getByRole('button', { name: 'Quick check first' }).click()
  const words = lessonWords()
  const pinyin = new Map(words.map((word) => [word.simplified, word.display]))
  const check = page.getByTestId('placement-check')
  for (let index = 0; index < 12; index++) {
    const word = await check.locator('.hanzi-large').textContent()
    const options = await check.locator('.choice-label').allTextContents()
    const target = options.indexOf(pinyin.get(word!)!)
    expect(target).toBeGreaterThanOrEqual(0)
    await page.keyboard.press('ArrowLeft')
    await expect(check.locator('.activity-controls [role=status]')).toHaveAttribute('lang', 'zh-Latn-pinyin')
    if (target >= 2) await page.keyboard.press('ArrowDown')
    if (target % 2) await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Space')
  }
  const result = page.getByTestId('placement-result')
  await expect(result.locator('.check-summary dd')).toHaveText(['12 / 36', '12', '12', '0'])
  await expect(result.locator('.check-answer')).toHaveCount(0)
  await expect(result).toContainText('You can skip 12 lessons')
  await page.waitForTimeout(SETTLE)
  await page.keyboard.press('Space')
  await expect(placement).toContainText('12 words are placed')
  await page.getByRole('link', { name: 'Home' }).last().click()
  // Placed lessons are done; nothing is due until the quick checks on day 3.
  await expect(page.getByTestId('progress')).toContainText('12 of')
  await setDay(page, 3)
  await page.reload()
  await pressAndSettle(page.getByRole('button', { name: 'Start' }))
  const due = new Set<string>() // words on read cards before the first lesson
  for (;;) {
    const card = page.locator('article.card')
    const kind = await card.getAttribute('data-testid')
    if (kind === 'lesson-card') break
    if (kind === 'read-card') {
      const word = (await card.locator('.hanzi-large').textContent())!
      if (tapped.includes(word) && !due.has(word)) {
        // Placement says nothing about vocabulary: the first check asks.
        await page.getByRole('button', { name: 'Show answer' }).click()
        await expect(page.getByRole('checkbox', { name: /New word to me/ })).toBeVisible()
        await page.getByRole('button', { name: /^Got it/ }).click()
        due.add(word)
        continue
      }
      due.add(word)
    }
    if (!(await answerCard(page, { lesson: 'Show answer', vocabulary: 'known' }))) break
  }
  // Every placed word comes back as a quick check (words they unlock, such as 好吃, follow as first tries).
  expect(tapped.filter((word) => !due.has(word))).toEqual([])
})

for (const language of ['en', 'zh', 'zh-pinyin'] as const) test(`an unanswered choice card never shows or announces its answer (${language} interface)`, async ({ page }) => {
  // Guard the options' surroundings, including the panel and the language picker.
  await page.addInitScript((value) => localStorage.setItem('huiyi.language', value), language)
  await setDay(page, 0)
  await page.goto('/')
  await pressAndSettle(page.locator('.welcome .cta'))
  await finishSession(page, { lesson: 'Show answer', vocabulary: 'known' }, language)
  const checked: string[] = []
  for (const day of [1, 2]) {
    await setDay(page, day)
    await page.reload()
    await page.locator('section.welcome').waitFor() // the day's plan, with or without a Start button
    const start = page.locator('.welcome .cta')
    if (!(await start.isEnabled())) continue
    await pressAndSettle(start)
    for (let guard = 0; guard < 200; guard++) {
      const card = page.locator('article.card')
      if ((await card.count()) === 0) break
      if ((await card.getAttribute('data-testid')) !== 'choice-card') {
        await answerCard(page, { lesson: 'Show answer', vocabulary: 'known' }, language)
        continue
      }
      // Everything outside the options, as seen and as announced, before answering.
      const prompt = await card.evaluate((element) => {
        const copy = element.cloneNode(true) as HTMLElement
        copy.querySelectorAll('.choices.characters button').forEach(button => button.remove())
        const parts = [...copy.children]
        const labels = parts.flatMap((part) => [...part.querySelectorAll('[aria-label]')].map((each) => each.getAttribute('aria-label')))
        const group = element.querySelector(':scope > .choices')?.getAttribute('aria-label') ?? ''
        const chrome = [...document.querySelectorAll('.session-header, .masthead, .philosophy, .site-footer, .skip-link')]
        const navigation = chrome
          .flatMap((copy) => [copy?.textContent ?? '', ...[...(copy?.querySelectorAll('[aria-label], [aria-valuetext], [title]') ?? [])].map((each) => [each.getAttribute('aria-label'), each.getAttribute('aria-valuetext'), each.getAttribute('title')].join(' '))])
          .join(' ')
        return parts.map((part) => part.textContent).join(' ') + ' ' + labels.join(' ') + ' ' + group + ' ' + navigation
      })
      const annotated = await page
        .locator('ruby')
        .evaluateAll((rubies) => rubies.filter((ruby) => ruby.querySelector('rt')?.textContent).map((ruby) => ruby.firstChild?.textContent ?? ''))
      if (language === 'zh-pinyin') expect(annotated.length).toBeGreaterThan(0)
      const shown = await card.elementHandle()
      await page.locator('.choices.characters .choice').first().click()
      const answer = (await page.locator('.choice-card .choice.correct .choice-label').textContent())!
      expect(prompt, `choice card for ${answer}`).not.toContain(answer)
      expect(annotated, `pinyin on a choice card for ${answer}`).not.toContain(answer)
      checked.push(answer)
      const next = page.locator('.choice-card .choice.primary')
      if (await next.isVisible()) await next.click()
      await page.waitForFunction((element) => !element?.isConnected, shown)
    }
  }
  expect(checked.length).toBeGreaterThan(5)
  expect(checked).toContain('的')
})

test('session progress counts the cards answered and still queued, including ones added on the way', async ({ page }) => {
  await setDay(page, 0)
  await page.goto('/')
  await pressAndSettle(page.getByRole('button', { name: 'Start' }))
  const bar = page.getByRole('progressbar', { name: 'Session progress' })
  const totals: number[] = []
  for (let answered = 0; answered < 200; answered++) {
    if ((await page.locator('article.card').count()) === 0) break
    // Done is always the number of cards answered so far.
    await expect(bar).toHaveAttribute('aria-valuenow', String(answered))
    const total = Number(await bar.getAttribute('aria-valuemax'))
    await expect(page.locator('.progress-count')).toHaveText(`${answered} / ${total} · Learning`)
    totals.push(total)
    // "Not yet" sends each anchor word back later in the session, and lessons unlock new words.
    await answerCard(page, { lesson: 'Not yet', vocabulary: 'known' })
  }
  // The total grew as retries and unlocked words joined, never shrank, and ended at exactly the cards answered.
  expect(totals[0]).toBe(10)
  expect(totals.at(-1)).toBeGreaterThan(10)
  expect(totals.every((total, index) => index === 0 || total >= totals[index - 1])).toBe(true)
  expect(totals.at(-1)).toBe(totals.length)
  await expect(page.getByTestId('summary')).toBeVisible()
})

test('only one tab saves: a second tab follows the progress and takes over when the first closes', async ({ context }) => {
  const first = await context.newPage()
  await first.goto('/')
  await expect(first.getByRole('button', { name: /^Start/ })).toBeVisible()
  const second = await context.newPage()
  await second.goto('/')
  // The second tab cannot start a session, place words or reset: its answers could overwrite the first tab's.
  await expect(second.getByTestId('other-tab')).toBeVisible()
  await expect(second.getByRole('button', { name: /^Start/ })).toHaveCount(0)
  await expect(second.getByRole('button', { name: 'Reset progress' })).toHaveCount(0)

  // The first tab does a lesson; the second sees it saved.
  await pressAndSettle(first.getByRole('button', { name: /^Start/ }))
  await answerCard(first, { lesson: 'Not yet', vocabulary: 'known' })
  await pressAndSettle(first.getByRole('button', { name: /^End session/ }))
  await expect(second.getByTestId('progress')).toContainText('Lessons done1 of')

  // Closing the first tab releases its lock: the second becomes the writer, with the saved log.
  await first.close()
  await expect(second.getByRole('button', { name: /^Start/ })).toBeVisible()
  await expect(second.getByTestId('other-tab')).toHaveCount(0)
  await expect(second.getByTestId('progress')).toContainText('Lessons done1 of')
  expect(await savedEvents(second)).toHaveLength(2) // the lesson and its vocabulary answer, written once
})

test('without Web Locks, a session open in one tab ends when another tab saves', async ({ context }) => {
  await context.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined }))
  const first = await context.newPage()
  await first.goto('/')
  const second = await context.newPage()
  await second.goto('/')
  // Both tabs write here. The first starts a session planned from the empty log.
  await pressAndSettle(first.getByRole('button', { name: /^Start/ }))
  await expect(first.locator('article.card')).toBeVisible()
  await pressAndSettle(second.getByRole('button', { name: /^Start/ }))
  await answerCard(second, { lesson: 'Not yet', vocabulary: 'known' })
  // The first tab's session could grade cards the second already changed: it ends, and says why.
  await expect(first.locator('article.card')).toHaveCount(0)
  await expect(first.getByRole('alert')).toContainText('changed in another tab')
  await expect(first.getByTestId('progress')).toContainText('Lessons done1 of')
})

test('a failed reset keeps progress and reports the failure until a successful retry', async ({ page }) => {
  await page.goto('/')
  await pressAndSettle(page.locator('.cta'))
  await answerCard(page, { lesson: 'Show answer', vocabulary: 'known' })
  await pressAndSettle(page.locator('.session-end'))
  const log = () => savedEvents(page)
  await expect.poll(async () => (await log())[0]?.kind).toBe('lesson')
  const before = await log()
  const reset = page.getByRole('button', { name: 'Reset progress' })
  page.on('dialog', dialog => dialog.accept())
  await failSaves(page, true)
  await reset.click()
  await expect(page.getByRole('alert')).toContainText('Could not reset progress')
  expect(await log()).toEqual(before)
  expect(await progressValue(page, 'Lessons done')).toMatch(/^1 of /)
  await failSaves(page, false)
  await reset.click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(await log()).toEqual([])
})

test('an answer that could not be saved is saved with the next one', async ({ page }) => {
  await page.goto('/')
  await pressAndSettle(page.getByRole('button', { name: /^Start/ }))
  await failSaves(page, true)
  await answerCard(page, { lesson: 'Not yet', vocabulary: 'known' }) // lesson 1: not saved
  await expect(page.getByRole('alert')).toContainText('could not be saved')
  await failSaves(page, false)
  await answerCard(page, { lesson: 'Not yet', vocabulary: 'known' }) // the next card: both saved
  await expect(page.getByRole('alert')).toHaveCount(0)
  const kinds = (await savedEvents(page)).map((event) => event.kind)
  expect(kinds.filter((kind: string) => kind === 'lesson').length + kinds.filter((kind: string) => kind === 'review').length).toBe(2)
  expect(kinds[0]).toBe('lesson') // lesson 1, saved late but in order
})

test('answers distinguish accepted pronunciations, without an audit page', async ({ page }) => {
  await page.goto('/#/audio-check')
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible()
  await expect(page.getByText(/Play the word|Mandarin voice|listening check/i)).toHaveCount(0)
  await page.goto('/#/word/这个')
  await expect(page.getByText('Also correct here: zhèi ge')).toBeVisible()
  if (!HAS_CLIPS) await expect(page.getByRole('button', { name: /play/i })).toHaveCount(0)
})

test('a learner can leave a session for another page and come back to the same card, answers kept', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('huiyi.language', 'zh-pinyin'))
  await setDay(page, 0)
  await page.goto('/')
  await pressAndSettle(page.locator('.welcome .cta'))
  const lesson = page.getByTestId('lesson-card')
  await expect(lesson.locator('.hanzi-large')).toHaveAttribute('data-word', '的')
  const annotatedOn = (character: string) =>
    page.locator('ruby').evaluateAll(
      (rubies, wanted) => rubies.filter((ruby) => ruby.firstChild?.textContent === wanted && ruby.querySelector('rt')?.textContent).length,
      character,
    )

  // Mid-question, Settings from the menu. The card's guard stays on there:
  // 的 keeps no pinyin anywhere on the page, though Settings' own text has it.
  await page.getByRole('button', { name: '菜单' }).click()
  await page.getByRole('navigation').getByRole('link', { name: '设置' }).click()
  await expect(page.locator('.settings')).toBeVisible()
  expect(await page.locator('main').innerText()).toContain('的')
  expect(await annotatedOn('的')).toBe(0)
  const resume = page.getByTestId('resume-session')
  await expect(resume).toContainText('0 / 10')

  // Back to practice: the same card, from its question.
  await pressAndSettle(resume)
  await expect(lesson.locator('.hanzi-large')).toHaveAttribute('data-word', '的')
  await expect(lesson.getByRole('button', { name: '显示答案' })).toBeVisible()
  await expect(page.locator('.word-ruby rt').first()).toHaveText('')

  // An answer given before leaving stays given: Search and back, one card done.
  await answerCard(page, { lesson: 'Not yet', vocabulary: 'known' }, 'zh-pinyin')
  await expect(lesson.locator('.hanzi-large')).toHaveAttribute('data-word', '了')
  await page.getByRole('button', { name: '菜单' }).click()
  await page.getByRole('navigation').getByRole('link', { name: '搜索' }).click()
  await expect(resume).toContainText(/1 \/ 1[01]/) // Not yet may queue 的 again for relearning
  await pressAndSettle(resume)
  await expect(lesson.locator('.hanzi-large')).toHaveAttribute('data-word', '了')
  await expect(page.getByRole('progressbar', { name: '本次进度' })).toHaveAttribute('aria-valuenow', '1')

  // Ending the session lifts the guard: Settings shows 的 with its pinyin again.
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('progress')).toBeVisible()
  await page.goto('/#/settings')
  await expect(page.locator('.settings')).toBeVisible()
  await expect(page.getByTestId('resume-session')).toHaveCount(0)
  expect(await annotatedOn('的')).toBeGreaterThan(0)
})

test('the shortcut list opens with H, takes the keys while open, and a double press rates one card only', async ({ page }) => {
  await setDay(page, 0)
  await page.goto('/')
  await pressAndSettle(page.getByRole('button', { name: 'Start' }))
  const lesson = page.getByTestId('lesson-card')
  await expect(lesson.locator('.hanzi-large')).toHaveAttribute('data-word', '的')
  await page.keyboard.press('h')
  const help = page.getByRole('dialog', { name: 'Keyboard' })
  await expect(help).toBeVisible()
  await expect(help).toContainText('Select an option')
  await expect(help).toContainText('Reveal / confirm / continue')
  await page.keyboard.press('ArrowLeft')
  await page.locator('main').dispatchEvent('keydown', { key: ' ' })
  await expect(help).toBeVisible()
  // While it is open, keys do not reach the card; Esc closes the list, not the session.
  await page.keyboard.press('1')
  await page.keyboard.press('3')
  await page.keyboard.press('Escape')
  await expect(help).toBeHidden()
  await expect(lesson.getByRole('button', { name: 'Show answer' })).toBeVisible()
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
  await page.keyboard.press('h')
  await expect(help).toBeVisible()
  await page.keyboard.press('h')
  await expect(help).toBeHidden()

  // Not yet on 的, then Space twice in quick succession: the first continues
  // to 了, the second does not show 了's answer before the learner has seen it.
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Space')
  await expect(lesson.getByRole('button', { name: /^Continue/ })).toBeVisible()
  await page.waitForTimeout(SETTLE)
  await twoTaps(page, async () => {
    await page.keyboard.press('Space')
    await expect(lesson.locator('.hanzi-large')).toHaveAttribute('data-word', '了')
  }, () => page.keyboard.press('Space'))
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
  await page.waitForTimeout(SETTLE)
  await expect(lesson.getByRole('button', { name: 'Show answer' })).toBeVisible()
  await page.keyboard.press('Space') // a deliberate press, later, still works
  await expect(lesson.locator('.meaning')).toBeVisible()
})
