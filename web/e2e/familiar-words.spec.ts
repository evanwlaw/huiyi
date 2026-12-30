// "Words you know by ear" in the ordinary app (no preview pack): marking them,
// and seeing them as the way into a character. Real characters and data.
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test'
import { replay, type LearnerEvent } from '../src/model/learner.ts'
import { GROUPS, mark, onlyLessons, row } from './familiar.ts'
import { clearCues, cueKeys, KEY, savedEvents } from './saved.ts'

test.skip(!!process.env.VITE_HUIYI_FAMILIARITY_URL, 'A preview pack replaces the app’s own word list.')

const NOW = Date.UTC(2026, 11, 20, 12)
const DAY = 864e5
const MINUTE = 6e4
const card = (page: Page) => page.locator('article.card:visible')
const familiar = (page: Page) => page.getByTestId('familiar-words')
const words = (page: Page) => familiar(page).locator('button.example').evaluateAll(all => all.map(each => each.getAttribute('aria-label')!))
const show = (page: Page) => page.getByRole('button', { name: 'Show answer', exact: true }).click()
const got = (page: Page) => page.getByRole('button', { name: /^Got it/ }).click()
const log = (page: Page) => savedEvents(page) as unknown as Promise<LearnerEvent[]>

async function start(context: BrowserContext, page: Page, lessons?: string[], seed: object[] = []) {
  page.on('pageerror', error => { throw error })
  await context.clock.setFixedTime(NOW)
  if (lessons) await onlyLessons(context, lessons)
  await context.addInitScript(([key, value]) => {
    if (location.protocol === 'about:' || localStorage.getItem('test.seeded')) return
    localStorage.setItem('test.seeded', '1')
    localStorage.setItem(key, value)
  }, [KEY, JSON.stringify(seed)])
  await page.goto('/')
  await expect(page.locator('.cta')).toBeVisible()
}
const later = async (page: Page, time: number) => {
  await page.clock.setFixedTime(time)
  await page.goto('/#/about')
  await page.reload()
}

test('Home leads to the groups; one press answers, another corrects, and the answer is kept', async ({ context, page }) => {
  await start(context, page)
  await page.getByRole('link', { name: 'Mark words' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Words you know by ear')
  await expect(page.getByText(`1 of ${GROUPS.length} groups`)).toBeVisible()
  await expect(page.getByTestId('familiar-word')).toHaveCount(4)
  await expect(row(page, '没有')).toContainText("don't have; there isn't")
  await expect(row(page, '没有').locator('rt')).toHaveText(['méi', 'yǒu'])
  await page.waitForTimeout(700) // longer than the double-tap pause

  await row(page, '有钱').getByRole('button', { name: 'I use it', exact: true }).click()
  await expect(row(page, '有钱')).toContainText('Saved · I use it')
  await row(page, '有钱').getByRole('button', { name: 'New to me', exact: true }).click()
  await expect(row(page, '有钱')).toContainText('Saved · New to me')
  await row(page, '有钱').getByRole('button', { name: 'Undo last change' }).click()
  await expect(row(page, '有钱')).toContainText('Saved · I use it')

  await page.getByRole('link', { name: 'Next group' }).click()
  await expect(page.getByText(`2 of ${GROUPS.length} groups`)).toBeVisible()
  await page.getByRole('link', { name: 'Previous group' }).click()
  await page.reload()
  await expect(row(page, '有钱')).toContainText('Saved · I use it')
  await expect(row(page, '有钱').getByRole('button', { name: 'I use it', exact: true })).toHaveAttribute('aria-pressed', 'true')
  expect(await log(page), 'a report is not a learning event').toEqual([])
})

test('number keys answer the numbered word and move on; arrows change group', async ({ context, page }) => {
  await start(context, page)
  await page.goto('/#/familiar?group=10')
  await expect(row(page, '学校')).toHaveAttribute('data-current', 'true')
  await page.keyboard.press('1')
  await expect(row(page, '学校')).toContainText('Saved · I use it')
  await expect(row(page, '学生')).toBeFocused()
  await page.keyboard.press('2')
  await expect(row(page, '学生')).toContainText('Saved · I understand it')
  await expect(row(page, '大学')).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByText(`9 of ${GROUPS.length} groups`)).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByText(`10 of ${GROUPS.length} groups`)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.cta')).toBeVisible()
})

test('showing one group records that group only, and its reading checks wait 30 minutes', async ({ context, page }) => {
  const read = (word: string, pinyin: string) =>
    ({ kind: 'review', card: 'read', word, pinyin, answer: 'got', first: true, at: new Date(NOW - 3 * DAY).toISOString() })
  await start(context, page, undefined, [read('同学', 'tong2 xue2')])
  await page.goto('/#/familiar?group=10')
  await expect(row(page, '同学')).toContainText('classmate')
  const cues = await cueKeys(page)
  expect(cues.filter(key => key.startsWith('w:')).sort()).toEqual(
    ['w:同学|tong2 xue2', 'w:大学|da4 xue2', 'w:学生|xue2 sheng5', 'w:学校|xue2 xiao4'].sort())
  expect(cues.filter(key => key.startsWith('m:'))).toHaveLength(4)
  expect(cues.filter(key => /[有钱人]/.test(key))).toEqual([])
  await page.goto('/#/') // the wait runs from leaving the page
  await later(page, NOW + 30 * MINUTE - 1)
  await page.goto('/#/')
  await expect(page.getByTestId('held')).toBeVisible()
  await later(page, NOW + 30 * MINUTE)
  await page.goto('/#/')
  await expect(page.locator('.review-action')).toBeEnabled()
  expect((await log(page)).filter(event => event.kind === 'review')).toHaveLength(1)
})

test('A marked 学校 and 学生: the 学 entry is unchanged, and the 学校 lesson shows 学生 only after the answer', async ({ context, page }) => {
  await start(context, page, ['学校'])
  await mark(page, '学', { 学校: 'use', 学生: 'understand', 大学: 'sounds', 同学: 'new' })

  await page.goto('/#/word/学')
  await expect(page.getByTestId('word-page')).toBeVisible()
  await expect(familiar(page)).toHaveCount(0)
  // The entry's own related words, the marked ones among them.
  const related = page.locator('.reading-words').first()
  await expect(related).toContainText('学校')
  await expect(related).toContainText('学生')

  await page.goto('/#/')
  await page.locator('.cta').click()
  await expect(card(page).locator('.word-ruby')).toHaveAttribute('data-word', '学校')
  await expect(familiar(page)).toHaveCount(0)
  expect(await card(page).textContent()).not.toContain('学生')
  await expect(card(page).locator('rt').filter({ hasText: /./ })).toHaveCount(0)
  await show(page)
  await expect(familiar(page)).toHaveCount(1)
  expect(await words(page)).toEqual(['学生'])
  await expect(familiar(page).locator('rt')).toHaveText(['xué', 'sheng'])
  // The generic examples stay, without the familiar one.
  await expect(card(page).getByRole('button', { name: '大学', exact: true })).toHaveCount(1)
  await expect(card(page).getByRole('button', { name: '学生', exact: true })).toHaveCount(1)
})

// Today's app (no word list), B (the list, nothing marked) and A (学校 and 学生
// marked) take the same session. Only A sees anything extra.
test('B marked nothing: today’s lessons, events, order and due dates; marking changes none of them either', async ({ browser }) => {
  const runs: Record<string, unknown>[] = []
  for (const who of ['today', 'B', 'A'] as const) {
    const context = await browser.newContext()
    const page = await context.newPage()
    await start(context, page, ['学校', '男人'])
    if (who === 'today') await context.route('**/spoken_senses.json', route => route.fulfill({ status: 404 }))
    if (who === 'A') await mark(page, '学', { 学校: 'use', 学生: 'use' })
    await later(page, NOW + 40 * MINUTE)
    await page.goto('/#/')
    await page.locator('.cta').click()
    const order: string[] = []
    for (let step = 0; step < 6 && await card(page).count(); step++) {
      const word = (await card(page).locator('.word-ruby').getAttribute('data-word'))!
      const kind = await card(page).getAttribute('data-testid')
      order.push(kind + ' ' + word)
      const before = (await log(page)).length
      await show(page)
      await expect(familiar(page)).toHaveCount(who === 'A' && word === '学校' ? 1 : 0)
      await got(page)
      await expect.poll(async () => (await log(page)).length).toBeGreaterThan(before)
    }
    expect(order[0]).toBe('lesson-card 学校')
    expect(order.length).toBeGreaterThan(1)
    const events = await log(page)
    runs.push({
      order,
      events: events.map(event => ({ ...event, id: undefined, device: undefined })),
      due: [...replay(events).cards].map(([key, value]) => [key, value.due]),
    })
    await context.close()
  }
  expect(runs[1]).toEqual(runs[0])
  expect(runs[2]).toEqual(runs[0])
})

test('without the word list the app is as before, and saved answers stay', async ({ context, page }) => {
  await start(context, page)
  await mark(page, '学', { 学校: 'use' })
  for (const body of ['not json', '{}']) {
    await context.route('**/spoken_senses.json', route => route.fulfill({ body }))
    await page.reload()
    await expect(page.locator('.cta')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Words you know by ear' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Mark words' })).toHaveCount(0)
    await page.goto('/#/word/学')
    await expect(page.getByTestId('word-page')).toBeVisible()
    await expect(familiar(page)).toHaveCount(0)
    await expect(page.getByTestId('familiarity-sense')).toHaveCount(0)
    await expect(page.getByRole('alert')).toHaveCount(0)
    await page.goto('/#/familiar')
    await expect(page.getByText('The word list is not available right now.')).toBeVisible()
    await page.goto('/#/')
    await context.unroute('**/spoken_senses.json')
  }
  await page.reload()
  await page.goto('/#/familiar?group=10')
  await expect(row(page, '学校')).toContainText('Saved · I use it')
})

for (const language of ['en', 'zh', 'zh-pinyin']) {
  test(`the marking page fits 320 px with 44 px answers in ${language}`, async ({ context, page }) => {
    await context.addInitScript(value => localStorage.setItem('huiyi.language', value), language)
    await page.setViewportSize({ width: 320, height: 700 })
    await start(context, page)
    await page.goto('/#/familiar?group=10')
    await expect(page.getByTestId('familiar-word')).toHaveCount(4)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(language === 'en' ? 'Words you know by ear' : '听')
    await expect(page.getByRole('heading', { level: 1 }).locator('rt').first()).toBeAttached({ attached: language === 'zh-pinyin' })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    for (const button of await page.locator('.familiar-group .button').all()) {
      const box = (await button.boundingBox())!
      expect(box.height).toBeGreaterThanOrEqual(44)
      expect(box.width).toBeGreaterThanOrEqual(44)
    }
  })
}

// Longer than careful.ts's double-tap pause: a press a learner means.
const settle = (page: Page) => page.waitForTimeout(700)
const box = async (target: Locator) => (await target.boundingBox())!
const centre = async (target: Locator) => {
  const at = await box(target)
  return [at.x + at.width / 2, at.y + at.height / 2] as const
}
const answerButtons = (page: Page, word: string) => row(page, word).locator('button[data-answer]')

// A mouse and a fine pointer, so the number keys are shown, as on a desktop.
test.describe('with a mouse', () => {
  test.use({ isMobile: false, hasTouch: false, deviceScaleFactor: 1 })

  for (const width of [375, 768, 1440]) {
    test(`focus moves no answer button, and a held press saves what was pressed, at ${width} px`, async ({ context, page }) => {
      await page.setViewportSize({ width, height: 1000 })
      await start(context, page)
      await page.goto('/#/familiar?group=10')
      await settle(page)
      for (const [word, other] of [['学生', '学校'], ['大学', '学生'], ['同学', '大学']]) {
        await row(page, other).focus()
        const boxes = () => answerButtons(page, word).evaluateAll(all => all.map(each => {
          const { x, y, width, height } = each.getBoundingClientRect()
          return [x, y + scrollY, width, height]
        }))
        const before = await boxes()
        await row(page, word).focus()
        expect(await boxes(), word).toEqual(before)
      }
      for (const label of ['New to me', 'I use it', 'I understand it', 'Sounds familiar']) {
        await row(page, '学校').focus()
        const button = row(page, '学生').getByRole('button', { name: label, exact: true })
        await button.scrollIntoViewIfNeeded()
        await page.mouse.move(...await centre(button))
        await page.mouse.down()
        await page.waitForTimeout(80)
        await page.mouse.up()
        await expect(row(page, '学生')).toContainText('Saved · ' + label)
      }
    })
  }
})

test('the second tap of a double tap into a group, or from Home, marks nothing', async ({ context, page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await start(context, page)
  // The offer first: it goes once anything is marked.
  for (const [from, link, word] of [['/#/', 'Mark words', '没有'], ['/#/familiar', 'Next group', '别人']]) {
    await page.goto(from)
    await settle(page)
    await page.getByRole('link', { name: link }).click()
    const button = row(page, word).getByRole('button', { name: 'I use it', exact: true })
    await button.click() // the second tap, landing on an answer
    await settle(page)
    await expect(row(page, word)).toContainText('Optional · unanswered')
    await button.click()
    await expect(row(page, word)).toContainText('Saved · I use it')
  }
  // The keyboard answers at once.
  await page.goto('/#/familiar?group=10')
  await page.keyboard.press('1')
  await expect(row(page, '学校')).toContainText('Saved · I use it')
})

test('the last group ends with Done, and a double tap on it does nothing on the list', async ({ context, page }) => {
  await start(context, page)
  for (const [language, name] of [['zh', '完成'], ['zh-pinyin', '完成']]) {
    await page.evaluate(value => localStorage.setItem('huiyi.language', value), language)
    await page.goto('/#/familiar?group=' + GROUPS.length)
    await page.reload()
    await expect(page.locator('.familiar-pages').getByRole('link', { name })).toBeVisible()
  }
  await page.evaluate(() => localStorage.setItem('huiyi.language', 'en'))
  await page.goto('/#/familiar?group=' + GROUPS.length)
  await page.reload()
  await expect(page.getByRole('link', { name: 'Next group' })).toHaveCount(0)
  await settle(page)
  await page.getByRole('link', { name: 'Done' }).click()
  await expect(page).toHaveURL(/#\/known$/)
  const change = page.getByRole('link', { name: 'Add or change answers' })
  await change.click() // the second tap, landing on a link of the list
  await expect(page).toHaveURL(/#\/known$/)
  await settle(page)
  await change.click()
  await expect(page).toHaveURL(/#\/familiar$/)
})

test('A and D change group with WASD and single-key shortcuts off, as on a card', async ({ context, page }) => {
  await context.addInitScript(() => {
    localStorage.setItem('huiyi.controls', 'wasd')
    localStorage.setItem('huiyi.shortcuts', 'off')
  })
  await start(context, page)
  await page.goto('/#/familiar')
  await page.keyboard.press('d')
  await expect(page.getByText(`2 of ${GROUPS.length} groups`)).toBeVisible()
  await page.keyboard.press('a')
  await expect(page.getByText(`1 of ${GROUPS.length} groups`)).toBeVisible()
})

test('a second Undo tapped at once does nothing, on the marking page and in a word entry', async ({ context, page }) => {
  await start(context, page)
  await page.goto('/#/familiar?group=10')
  await settle(page)
  const word = row(page, '学校')
  await word.getByRole('button', { name: 'I use it', exact: true }).click()
  const undo = word.getByRole('button', { name: 'Undo last change' })
  await undo.click()
  await expect(word).toContainText('Optional · unanswered')
  await page.waitForTimeout(200)
  await undo.click()
  await settle(page)
  await expect(word).toContainText('Optional · unanswered')
  await undo.click() // a deliberate press still undoes the undo
  await expect(word).toContainText('Saved · I use it')

  await page.goto('/#/word/银行')
  const sense = page.getByTestId('familiarity-sense')
  await sense.locator('summary').click()
  await sense.getByRole('button', { name: 'I use it', exact: true }).click()
  await sense.getByRole('button', { name: 'Undo last change' }).click()
  await expect(sense.locator('summary')).toContainText('Optional · unanswered')
  await page.waitForTimeout(200)
  await sense.getByRole('button', { name: 'Undo last change' }).click()
  await settle(page)
  await expect(sense.locator('summary')).toContainText('Optional · unanswered')
})

// The word list's first request fails; it arrives when the window is focused again.
for (const surface of ['lesson', 'review', 'introduction'] as const) {
  test(`a word list arriving late moves nothing on a 学校 ${surface}, and records nothing unshown`, async ({ context, page }) => {
    const review = { kind: 'review', card: 'read', word: '学校', pinyin: 'xue2 xiao4', answer: 'got', first: true, at: new Date(NOW - 3 * DAY).toISOString() }
    await start(context, page, ['学校'], surface === 'review' ? [review] : [])
    await mark(page, '学', { 大学: 'use', 同学: 'use' })
    await page.goto('/#/familiar?group=5')
    await settle(page)
    await row(page, '上学').getByRole('button', { name: 'I use it', exact: true }).click()
    await expect(row(page, '上学')).toContainText('Saved · I use it')
    if (surface === 'introduction') {
      await page.goto('/#/word/学校')
      await page.getByTestId('skip-word').click()
      await expect(page.getByTestId('skip-word')).toHaveText('Restore')
    }
    await page.goto('/#/')
    let isFailing = true
    await context.route('**/spoken_senses.json', route => isFailing ? route.fulfill({ status: 500 }) : route.fallback())
    await clearCues(page)
    await page.reload()
    await page.locator(surface === 'review' ? '.review-action' : '.cta').click()
    if (surface !== 'introduction') await show(page)
    const last = surface === 'introduction' ? page.getByRole('button', { name: 'Continue', exact: true })
      : page.getByRole('button', { name: /^Got it/ })
    await expect(last).toBeVisible()
    await expect(familiar(page)).toHaveCount(0)
    const before = await box(last)

    isFailing = false
    const arrived = page.waitForResponse(response => response.url().endsWith('spoken_senses.json') && response.ok())
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await arrived
    await settle(page)
    expect(await box(last)).toEqual(before)
    await expect(familiar(page)).toHaveCount(0)
    expect((await cueKeys(page)).filter(key => /同学|上学/.test(key)), 'only shown pinyin is recorded').toEqual([])
  })
}

// Pinyin left on screen for more than 30 minutes, then the page is left without
// the app closing anything: a reload, or a new address.
for (const surface of ['list of marked words', 'lesson examples, reloaded', 'lesson examples, left by link'] as const) {
  test(`${surface}: the wait runs from the last time on screen`, async ({ context, page }) => {
    const isList = surface.startsWith('list')
    const [word, pinyin] = isList ? ['上学', 'shang4 xue2'] : ['校长', 'xiao4 zhang3']
    const due = NOW + 20 * MINUTE
    const review = { kind: 'review', card: 'read', word, pinyin, answer: 'got', first: true, at: new Date(due - 3 * DAY).toISOString() }
    await start(context, page, ['学校'], [review])
    if (isList) {
      await page.goto('/#/familiar?group=5')
      await settle(page)
      await row(page, '上学').getByRole('button', { name: 'I use it', exact: true }).click()
      await expect(row(page, '上学')).toContainText('Saved · I use it')
      await page.goto('/#/')
      await clearCues(page)
      await page.reload()
      await page.goto('/#/known')
      await expect(page.getByTestId('known-words')).toContainText('上学')
    } else {
      await page.locator('.cta').click()
      await show(page)
      await expect(card(page).getByRole('button', { name: '校长', exact: true })).toBeVisible()
    }
    await page.clock.setFixedTime(NOW + 35 * MINUTE)
    if (surface.endsWith('left by link')) await page.evaluate(() => { location.hash = '#/about' })
    else await page.goto('about:blank')
    await page.goto('about:blank')
    await page.goto('/')
    await expect(page.getByTestId('held')).toBeVisible()
    await expect(page.locator('.review-action')).toBeDisabled()
  })
}

const homeRow = (page: Page) => page.getByTestId('progress').getByRole('link', { name: 'Words you know by ear' })
const offer = (page: Page) => page.getByRole('link', { name: 'Mark words' })
const listed = (page: Page, value: 'use' | 'understand') =>
  page.getByTestId('known-' + value).locator('.result-word').allTextContents()

test('Home offers marking until something is marked, then counts it in Progress and lists it', async ({ context, page }) => {
  await start(context, page)
  await expect(homeRow(page)).toHaveAccessibleName('Words you know by ear 0')
  await expect(page.locator('.tools').getByRole('link', { name: 'Words you know by ear' })).toHaveCount(0)
  await offer(page).click()
  await expect(page).toHaveURL(/#\/familiar$/)

  await mark(page, '学', { 学校: 'use', 学生: 'understand', 大学: 'sounds', 同学: 'new' })
  await expect(offer(page)).toHaveCount(0)
  await expect(homeRow(page)).toHaveAccessibleName('Words you know by ear 2')
  await homeRow(page).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Words you know by ear')
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['I use it', 'I understand it'])
  expect(await listed(page, 'use')).toEqual(['学校'])
  expect(await listed(page, 'understand')).toEqual(['学生'])
  const school = page.getByTestId('known-use').getByRole('link')
  await expect(school).toContainText('xué xiào')
  await expect(school).toContainText('school')
  await settle(page)
  await school.click()
  await expect(page.getByTestId('word-page')).toBeVisible()
  await settle(page)
  await page.locator('.back-link').click()
  await expect(page).toHaveURL(/#\/known$/)
  await settle(page)
  await page.getByRole('link', { name: 'Add or change answers' }).click()
  await expect(page).toHaveURL(/#\/familiar$/)
})

test('a list with nothing to show says which answers it holds', async ({ context, page }) => {
  await start(context, page)
  await mark(page, '学', { 大学: 'sounds', 同学: 'new' })
  await expect(offer(page)).toHaveCount(0)
  await expect(homeRow(page)).toHaveAccessibleName('Words you know by ear 0')
  await homeRow(page).click()
  await expect(page.getByRole('status')).toHaveText('No words yet. Words marked “Sounds familiar” or “New to me” are not listed.')
  await expect(page.locator('.results li')).toHaveCount(0)
})

test('a 行 háng “business” marked on its entry is listed and recorded with that reading', async ({ context, page }) => {
  await start(context, page)
  await page.goto('/#/word/行')
  const sense = page.getByTestId('familiarity-sense').filter({ hasText: 'business' })
  await sense.locator('summary').click()
  await sense.getByRole('button', { name: 'I use it', exact: true }).click()
  await expect(sense.locator('summary')).toContainText('Saved · I use it')
  await page.goto('/#/')
  await clearCues(page)
  await page.goto('/#/known')
  await expect(page.getByTestId('known-use')).toContainText('háng')
  await expect.poll(() => cueKeys(page)).toContain('r:行|hang2')
  expect((await cueKeys(page)).filter(key => key.includes('xing2'))).toEqual([])
})

test('a double tap into or out of the list does nothing more', async ({ context, page }) => {
  await start(context, page)
  await mark(page, '学', { 学校: 'use' })
  await settle(page)
  await homeRow(page).click()
  await page.getByTestId('known-use').getByRole('link').click() // the second tap, landing on a word
  await expect(page).toHaveURL(/#\/known$/)
  await settle(page)
  await page.locator('.back-link').click()
  await page.locator('.cta').click() // the second tap, landing on Start practice
  await expect(page.locator('article.card')).toHaveCount(0)
  await expect(page).toHaveURL(/#\/$/)
  await settle(page)
  await page.locator('.cta').click()
  await expect(page.locator('article.card')).toBeVisible()
})

test.describe('with a mouse, into the list', () => {
  test.use({ isMobile: false, hasTouch: false, deviceScaleFactor: 1 })

  test('a held press on the offer, Done, the Progress row and the change link opens what was pressed', async ({ context, page }) => {
    await page.setViewportSize({ width: 1024, height: 900 })
    await start(context, page)
    const press = async (target: Locator, address: RegExp) => {
      await settle(page)
      await target.scrollIntoViewIfNeeded()
      await page.mouse.move(...await centre(target))
      await page.mouse.down()
      await page.waitForTimeout(80)
      await page.mouse.up()
      await expect(page).toHaveURL(address)
    }
    await press(offer(page), /#\/familiar$/)
    await page.goto('/#/familiar?group=' + GROUPS.length)
    await press(page.getByRole('link', { name: 'Done' }), /#\/known$/)
    await press(page.getByRole('link', { name: 'Add or change answers' }), /#\/familiar$/)
    await page.goto('/#/')
    await press(homeRow(page), /#\/known$/)
  })
})

/** Holds the word list back until `arrive` is called. */
async function heldList(context: BrowserContext) {
  let arrive!: () => void
  const released = new Promise<void>(resolve => { arrive = resolve })
  await context.route('**/spoken_senses.json', async route => {
    await released
    await route.fallback()
  })
  return arrive
}
const places = (page: Page) => page.locator('.home a, .home button').evaluateAll(all => all.map(each => {
  const { x, y, width, height } = each.getBoundingClientRect()
  return [each.textContent, x, y + scrollY, width, height]
}))

test('a word list that arrives soon is on Home from the start', async ({ context, page }) => {
  const arrive = await heldList(context)
  await context.clock.setFixedTime(NOW)
  await page.goto('/')
  await page.waitForTimeout(800)
  await expect(page.getByTestId('progress')).toHaveCount(0) // nothing to shift under a finger yet
  arrive()
  await expect(homeRow(page)).toBeVisible()
  await expect(offer(page)).toBeVisible()
})

test('a word list that arrives late moves nothing on Home, and is there the next time', async ({ context, page }) => {
  const arrive = await heldList(context)
  await context.clock.setFixedTime(NOW)
  await page.goto('/')
  await expect(page.getByTestId('progress')).toBeVisible({ timeout: 10_000 })
  await expect(homeRow(page)).toHaveCount(0)
  await expect(offer(page)).toHaveCount(0)
  const before = await places(page)
  const arrived = page.waitForResponse(response => response.url().endsWith('spoken_senses.json'))
  arrive()
  await arrived
  await settle(page)
  expect(await places(page)).toEqual(before)
  await page.goto('/#/about')
  await page.goto('/#/')
  await expect(homeRow(page)).toBeVisible()
  await expect(offer(page)).toBeVisible()
})

for (const language of ['en', 'zh', 'zh-pinyin']) {
  test(`Home and the list fit 320 px with 44 px targets in ${language}`, async ({ context, page }) => {
    await page.setViewportSize({ width: 320, height: 800 })
    await start(context, page)
    await mark(page, '学', { 学校: 'use', 学生: 'understand' })
    await page.evaluate(value => localStorage.setItem('huiyi.language', value), language)
    for (const [address, targets] of [['/#/', '.stat'], ['/#/known', '.results a, .known-change']]) {
      await page.goto(address)
      await page.reload()
      await expect(page.locator(targets).first()).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
      for (const height of await page.locator(targets).evaluateAll(all => all.map(each => each.getBoundingClientRect().height))) {
        expect(height).toBeGreaterThanOrEqual(44)
      }
    }
  })
}
