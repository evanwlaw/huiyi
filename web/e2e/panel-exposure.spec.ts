// The Dictionary panel on an answered card writes pinyin beside other words:
// 银行 names its measure word as 个[ge4]. Opening it is a lookup of 个, as on
// the full entry (docs/learning-design.md, "Independent reading checks").
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { pressAndSettle } from './heard.ts'
import { cardKey, replay, type LearnerEvent } from '../src/model/learner.ts'
import { pinyinIn, toneMarks } from '../src/references.ts'
import { mark, onlyLessons } from './familiar.ts'
import { clearCues, cueKeys, KEY, savedEvents } from './saved.ts'

const DAY = 864e5
const MINUTE = 6e4
const NOW = Date.UTC(2026, 11, 20, 12)
const read = (word: string, pinyin: string, due: number) =>
  ({ kind: 'review', card: 'read', word, pinyin, answer: 'got', first: true, at: new Date(due - 3 * DAY).toISOString() })
const bank = read('银行', 'yin2 hang2', NOW - DAY)
const ge = read('个', 'ge4', NOW + 10 * MINUTE) // not yet due while 银行 is on screen

async function start(context: BrowserContext, page: Page, log: object[]) {
  await context.clock.setFixedTime(NOW)
  await context.addInitScript(([key, value]) => {
    if (localStorage.getItem('test.seeded')) return
    localStorage.setItem('test.seeded', '1')
    localStorage.setItem(key, value)
  }, [KEY, JSON.stringify(log)])
  await page.goto('/')
  await pressAndSettle(page.locator('.review-action'))
}
const card = (page: Page) => page.getByTestId('read-card')
const show = (page: Page) => page.getByRole('button', { name: 'Show answer', exact: true }).click()
const got = (page: Page) => page.getByRole('button', { name: /^Got it/ }).click()
const log = (page: Page) => savedEvents(page) as unknown as Promise<LearnerEvent[]>
const answers = async (page: Page, word: string) => (await log(page)).filter(event => event.kind === 'review' && event.word === word && !event.first)
const due = async (page: Page, word: string, pinyin: string) => replay(await log(page)).cards.get(cardKey('read', word, pinyin))!.due
const at = async (page: Page, time: number) => {
  await page.clock.setFixedTime(time)
  await page.goto('/#/about')
  await page.reload()
  await page.goto('/#/')
  await expect(page.locator('.review-action')).toBeVisible()
}

const OPEN = {
  E: (page: Page) => page.keyboard.press('e'),
  pointer: (page: Page) => page.locator('.entries > summary').click(),
  Enter: async (page: Page) => {
    await page.locator('.entries > summary').focus()
    await page.keyboard.press('Enter')
  },
}

test('with the panel closed, 个 stays an independent review', async ({ context, page }) => {
  await start(context, page, [bank, ge])
  await show(page)
  await expect(page.locator('.entries')).toHaveCount(1)
  expect((await cueKeys(page)).filter(key => key.includes('个'))).toEqual([])
  await expect(page.locator('.entries-also')).toHaveCount(0)
  expect((await cueKeys(page)).sort()).toEqual(['a:r:行|hang2', 'a:r:银|yin2', 'a:w:银行|yin2 hang2'])
  await got(page)
  await expect.poll(async () => (await answers(page, '银行')).length).toBe(1)
  await at(page, NOW + 10 * MINUTE)
  await pressAndSettle(page.locator('.review-action'))
  await expect(card(page).locator('.word-ruby')).toHaveAttribute('data-word', '个')
  await show(page)
  await got(page)
  await expect.poll(async () => (await answers(page, '个')).length).toBe(1)
  expect((await answers(page, '个'))[0]).not.toHaveProperty('primed')
  expect(await due(page, '个', 'ge4')).toBe(NOW + 10 * MINUTE + 7 * DAY)
})

for (const [how, open] of Object.entries(OPEN)) {
  test(`opening the panel by ${how} holds 个 for 30 minutes and leaves the 银行 answer alone`, async ({ context, page }) => {
    await start(context, page, [bank, ge])
    await show(page)
    await open(page)
    await expect(page.locator('.entries[open]')).toContainText('[ge4]')
    await got(page) // at once: the cue does not wait for anything
    await expect.poll(async () => (await answers(page, '银行')).length).toBe(1)
    expect((await answers(page, '银行'))[0]).toMatchObject({ answer: 'got' })
    expect((await answers(page, '银行'))[0]).not.toHaveProperty('primed')
    expect(await due(page, '银行', 'yin2 hang2')).toBe(NOW + 7 * DAY)
    const cues = await cueKeys(page)
    expect(cues).toEqual(expect.arrayContaining(['a:w:个|ge4', 'r:个|ge4', 'r:家|jia1']))
    expect(cues.filter(key => key.startsWith('m:'))).toEqual([]) // no meaning was looked up

    for (const time of [NOW + 10 * MINUTE, NOW + 30 * MINUTE - 1]) {
      await at(page, time)
      await expect(page.locator('.review-action')).toBeDisabled()
      await expect(page.getByTestId('held')).toBeVisible()
    }
    expect(await due(page, '个', 'ge4')).toBe(NOW + 10 * MINUTE) // held, not rescheduled
    await at(page, NOW + 30 * MINUTE)
    await expect(page.locator('.review-action')).toBeEnabled()
  })
}

test('the window runs from the last time the panel was on screen', async ({ context, page }) => {
  await start(context, page, [bank, ge])
  await show(page)
  await page.keyboard.press('e')
  await expect.poll(() => cueKeys(page)).toContain('r:个|ge4')
  await page.clock.setFixedTime(NOW + 20 * MINUTE)
  await page.keyboard.press('e')
  await expect(page.locator('.entries[open]')).toHaveCount(0)
  await got(page)
  await expect.poll(async () => (await answers(page, '银行')).length).toBe(1)
  await at(page, NOW + 50 * MINUTE - 1)
  await expect(page.locator('.review-action')).toBeDisabled()
  await at(page, NOW + 50 * MINUTE)
  await expect(page.locator('.review-action')).toBeEnabled()
})

test('头发 says nothing about 发 fā; 发展 does', async ({ context, page }) => {
  await start(context, page, [read('头发', 'tou2 fa5', NOW - DAY), read('发展', 'fa1 zhan3', NOW - DAY / 2)])
  await expect(card(page).locator('.word-ruby')).toHaveAttribute('data-word', '头发')
  await show(page)
  await page.keyboard.press('e')
  await expect(page.locator('.entries[open]')).toHaveCount(1)
  await got(page)
  await expect(card(page).locator('.word-ruby')).toHaveAttribute('data-word', '发展')
  expect((await cueKeys(page)).filter(key => /(^|:)r:发\|/.test(key))).toEqual([])
  await show(page)
  await expect.poll(() => cueKeys(page)).toContain('a:r:发|fa1')
})

// The closed Dictionary line prints other readings: 多少 says "duō shǎo".
const howMany = read('多少', 'duo1 shao5', NOW - DAY)
const few = read('少', 'shao3', NOW + 10 * MINUTE)

test('the closed line on 多少 holds 少 for 30 minutes and leaves the 多少 answer alone', async ({ context, page }) => {
  await start(context, page, [howMany, few])
  await expect(card(page).locator('.word-ruby')).toHaveAttribute('data-word', '多少')
  expect((await cueKeys(page)).filter(key => key.includes('少|'))).toEqual([]) // nothing before the answer
  await show(page)
  await expect(page.locator('.entries-also')).toContainText('duō shǎo')
  await expect.poll(() => cueKeys(page)).toContain('r:少|shao3')
  await got(page)
  await expect.poll(async () => (await answers(page, '多少')).length).toBe(1)
  expect((await answers(page, '多少'))[0]).not.toHaveProperty('primed')
  expect(await due(page, '多少', 'duo1 shao5')).toBe(NOW + 7 * DAY)
  const cues = await cueKeys(page)
  expect(cues.filter(key => key.startsWith('m:'))).toEqual([])
  expect(cues.filter(key => /w:少\|/.test(key)), 'a reading, not the word 少').toEqual([])

  await at(page, NOW + 30 * MINUTE - 1)
  await expect(page.locator('.review-action')).toBeDisabled()
  expect(await due(page, '少', 'shao3')).toBe(NOW + 10 * MINUTE)
  await at(page, NOW + 30 * MINUTE)
  await pressAndSettle(page.locator('.review-action'))
  await expect(card(page).locator('.word-ruby')).toHaveAttribute('data-word', '少')
})

test('the closed line is recorded again when the card leaves the screen', async ({ context, page }) => {
  await start(context, page, [howMany, few])
  await show(page)
  await page.clock.setFixedTime(NOW + 20 * MINUTE)
  await got(page)
  await expect.poll(async () => (await answers(page, '多少')).length).toBe(1)
  await at(page, NOW + 50 * MINUTE - 1)
  await expect(page.locator('.review-action')).toBeDisabled()
  await at(page, NOW + 50 * MINUTE)
  await expect(page.locator('.review-action')).toBeEnabled()
})

test('the closed line on 多少 holds the 少 character choice', async ({ context, page }) => {
  const lesson = (number: number, word: string, pinyin: string, reading: string, time: number) =>
    ({ kind: 'lesson', at: new Date(time).toISOString(), lesson: number, word, pinyin, readings: [reading], recognition: 'read_correct' })
  // 多少 and its choice card for 少 are due; 的 only supplies a wrong option.
  await start(context, page, [
    lesson(221, '多少', 'duo1 shao5', '少|shao3', NOW - 4 * DAY),
    lesson(1, '的', 'de5', '的|de5', NOW - MINUTE),
  ])
  await expect(card(page).locator('.word-ruby')).toHaveAttribute('data-word', '多少')
  await show(page)
  await got(page)
  await expect.poll(async () => (await answers(page, '多少')).length).toBe(1)
  await expect(page.getByTestId('choice-card')).toHaveCount(0)
  await at(page, NOW + 30 * MINUTE - 1)
  await expect(page.locator('.review-action')).toBeDisabled()
  expect(await answers(page, '少')).toEqual([])
  await at(page, NOW + 30 * MINUTE)
  await pressAndSettle(page.locator('.review-action'))
  await expect(page.getByTestId('choice-card')).toBeVisible()
  await expect(page.getByTestId('choice-card').locator('.blank')).toHaveCount(1)
})

// The example pop-up prints definitions: 机会 says "CL:個|个[ge4]".
async function hui(context: BrowserContext, page: Page) {
  await context.route('**/lessons.json', async route => {
    const all = await (await route.fetch()).json() as { word: string }[]
    await route.fulfill({ json: all.filter(each => each.word === '会') })
  })
  await context.clock.setFixedTime(NOW)
  await context.addInitScript(([key, value]) => {
    if (localStorage.getItem('test.seeded')) return
    localStorage.setItem('test.seeded', '1')
    localStorage.setItem(key, value)
  }, [KEY, JSON.stringify([ge])])
  await page.goto('/')
  await pressAndSettle(page.locator('.cta'))
  await expect(page.locator('article.card .word-ruby').first()).toHaveAttribute('data-word', '会')
  await show(page)
}
const example = (page: Page) => page.getByRole('button', { name: '机会', exact: true })
const dialog = (page: Page) => page.locator('dialog.mini-entry')
const finishLesson = async (page: Page) => {
  await got(page)
  await expect.poll(async () => (await log(page)).filter(event => event.kind === 'lesson').length).toBe(1)
}

test('showing the 机会 example without opening it leaves 个 free', async ({ context, page }) => {
  await hui(context, page)
  await expect(example(page)).toBeVisible()
  await example(page).hover()
  await expect(page.getByRole('tooltip')).toBeVisible()
  expect((await cueKeys(page)).filter(key => key.includes('个'))).toEqual([])
  await finishLesson(page)
  await at(page, NOW + 10 * MINUTE)
  await pressAndSettle(page.locator('.review-action'))
  await expect(card(page).locator('.word-ruby')).toHaveAttribute('data-word', '个')
})

test('opening 机会 holds 个 for 30 minutes from the last time on screen and leaves the lesson answer alone', async ({ context, page }) => {
  await hui(context, page)
  await example(page).click()
  await expect(dialog(page).locator('.definitions')).toContainText('[ge4]')
  await expect.poll(() => cueKeys(page)).toEqual(expect.arrayContaining(['a:w:个|ge4', 'r:个|ge4']))
  await page.clock.setFixedTime(NOW + 20 * MINUTE)
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  // The pop-up showed 机会's meaning, and no other word's.
  expect((await cueKeys(page)).filter(key => key.startsWith('m:'))).toEqual(['m:机会|ji1 hui4'])
  await finishLesson(page)
  expect((await log(page)).find(event => event.kind === 'lesson')).toMatchObject({ recognition: 'read_correct' })
  await at(page, NOW + 50 * MINUTE - 1)
  await expect(page.locator('.review-action')).toBeDisabled()
  expect(await due(page, '个', 'ge4')).toBe(NOW + 10 * MINUTE)
  await at(page, NOW + 50 * MINUTE)
  await expect(page.locator('.review-action')).toBeEnabled()
})

// Some pinyin is on screen before, or without, any answer about it: a sound
// clue names other characters, and a meaning or choice card gives its word's
// reading. Each counts as a look, from the last time it was on screen.
const soon = (word: string, pinyin: string) => read(word, pinyin, NOW + 10 * MINUTE)
const taught = (number: number, word: string, pinyin: string, reading: string, time: number) =>
  ({ kind: 'lesson', at: new Date(time).toISOString(), lesson: number, word, pinyin, readings: [reading], recognition: 'read_correct' })
const newWord = { kind: 'vocab', word: '个', pinyin: 'ge4', answer: 'new', at: new Date(NOW - 20 * DAY).toISOString() }
// 多's character choice is due, its reading card is not; 的 only supplies a wrong option.
const many = [taught(65, '多', 'duo1', '多|duo1', NOW - 2 * DAY), taught(1, '的', 'de5', '的|de5', NOW - MINUTE)]

/** Opens the app with only these lessons; assign to the returned list to change them at the next load. */
async function only(context: BrowserContext, page: Page, lessons: string[], seed: object[]) {
  const listed = [...lessons]
  await context.route('**/lessons.json', async route => {
    const all = await (await route.fetch()).json() as { word: string }[]
    await route.fulfill({ json: all.filter(each => listed.includes(each.word)) })
  })
  await context.clock.setFixedTime(NOW)
  await context.addInitScript(([key, value]) => {
    if (localStorage.getItem('test.seeded')) return
    localStorage.setItem('test.seeded', '1')
    localStorage.setItem(key, value)
  }, [KEY, JSON.stringify(seed)])
  await page.goto('/')
  await expect(page.locator('.cta')).toBeVisible()
  return listed
}
const lessonCard = (page: Page) => page.locator('article.lesson-card')
const introduction = (page: Page) => page.getByTestId('introduction-card')
const choiceCard = (page: Page) => page.getByTestId('choice-card')
const meaningCard = (page: Page) => page.getByTestId('meaning-card')
const clue = (page: Page) => page.getByTestId('sound-clue')
const end = (page: Page) => pressAndSettle(page.getByRole('button', { name: 'End session', exact: true }))
const saved = async (page: Page, kind: string) => (await log(page)).filter(event => event.kind === kind)

async function skip(page: Page, word: string) {
  await page.goto('/#/word/' + word)
  await page.getByTestId('skip-word').click()
  await expect(page.getByTestId('skip-word')).toHaveText('Restore')
  await page.goto('/#/')
}
/** Starts practice and shows the lesson's answer, first reading any words offered as new before it. */
async function learn(page: Page) {
  await pressAndSettle(page.locator('.cta'))
  await expect(page.locator('article.card:visible')).toBeVisible()
  while (await card(page).count()) {
    const word = await card(page).locator('.word-ruby').getAttribute('data-word')
    await show(page)
    await got(page)
    await expect(card(page).locator(`.word-ruby[data-word="${word}"]`)).toHaveCount(0)
  }
  await show(page)
}
/** The reading card waits until `from` + 30 minutes, then is the first one asked. */
async function heldUntil(page: Page, word: string, pinyin: string, from = NOW) {
  await at(page, from + 30 * MINUTE - 1)
  await expect(page.getByTestId('held')).toBeVisible()
  expect(await due(page, word, pinyin), 'held, not rescheduled').toBe(NOW + 10 * MINUTE)
  await at(page, from + 30 * MINUTE)
  await expect(page.getByTestId('held')).toHaveCount(0)
  await pressAndSettle(page.locator('.review-action'))
  await expect(card(page).locator('.word-ruby')).toHaveAttribute('data-word', word)
}

for (const [lesson, word, pinyin] of [['请', '情', 'qing2'], ['这种', '中', 'zhong1']]) {
  test(`the sound clue on ${lesson} holds ${word} for 30 minutes`, async ({ context, page }) => {
    await only(context, page, [lesson], [soon(word, pinyin)])
    await learn(page)
    await expect(clue(page)).toContainText(word)
    await got(page)
    await expect.poll(async () => (await saved(page, 'lesson')).length).toBe(1)
    expect((await saved(page, 'lesson'))[0]).toMatchObject({ recognition: 'read_correct' })
    await heldUntil(page, word, pinyin)
  })
}

test('a skipped 请 introduces its reading with the same clue, which holds 情', async ({ context, page }) => {
  await only(context, page, ['请'], [soon('情', 'qing2')])
  await skip(page, '请')
  await pressAndSettle(page.locator('.cta'))
  await expect(introduction(page)).toBeVisible()
  await expect(clue(page)).toContainText('情')
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect.poll(async () => (await saved(page, 'introduction')).length).toBe(1)
  await heldUntil(page, '情', 'qing2')
})

test('a clue counts from when the card left the screen', async ({ context, page }) => {
  await only(context, page, ['请'], [soon('情', 'qing2')])
  await learn(page)
  await page.clock.setFixedTime(NOW + 20 * MINUTE)
  await got(page)
  await expect.poll(async () => (await saved(page, 'lesson')).length).toBe(1)
  await heldUntil(page, '情', 'qing2', NOW + 20 * MINUTE)
})

test('会 has no clue and leaves 情 an independent review', async ({ context, page }) => {
  await only(context, page, ['会'], [soon('情', 'qing2')])
  await learn(page)
  await expect(clue(page)).toHaveCount(0)
  await got(page)
  await expect.poll(async () => (await saved(page, 'lesson')).length).toBe(1)
  await at(page, NOW + 10 * MINUTE)
  await pressAndSettle(page.locator('.review-action'))
  await expect(card(page).locator('.word-ruby')).toHaveAttribute('data-word', '情')
  await show(page)
  await got(page)
  await expect.poll(async () => (await answers(page, '情')).length).toBe(1)
  expect((await answers(page, '情'))[0]).not.toHaveProperty('primed')
  expect(await due(page, '情', 'qing2')).toBe(NOW + 10 * MINUTE + 7 * DAY)
})

test('a clue does not hold the 情 character choice', async ({ context, page }) => {
  // The choice becomes due ten minutes from now. 情 has been read, so it is not offered as new first.
  await only(context, page, ['请'], [read('情', 'qing2', NOW + 2 * DAY), taught(152, '情况', 'qing2 kuang4', '情|qing2', NOW - DAY + 10 * MINUTE), taught(1, '的', 'de5', '的|de5', NOW - MINUTE)])
  await learn(page)
  await expect(clue(page)).toContainText('情')
  await got(page)
  await expect.poll(async () => (await saved(page, 'lesson')).length).toBe(3)
  await at(page, NOW + 10 * MINUTE)
  await pressAndSettle(page.locator('.review-action'))
  await expect(choiceCard(page).locator('.blank')).toHaveCount(1)
})

test('a clue does not make the 中 lesson count as assisted', async ({ context, page }) => {
  const listed = await only(context, page, ['这种'], [])
  await learn(page)
  await expect(clue(page)).toContainText('中')
  await got(page)
  await expect.poll(async () => (await saved(page, 'lesson')).length).toBe(1)
  listed.splice(0, listed.length, '中')
  await page.reload()
  await learn(page)
  await expect(lessonCard(page).locator('.word-ruby')).toHaveAttribute('data-word', '中')
  await got(page) // offered only to an unaided attempt
  await expect.poll(async () => (await saved(page, 'lesson')).length).toBe(2)
  expect((await saved(page, 'lesson'))[1]).toMatchObject({ word: '中', recognition: 'read_correct' })
})

for (const when of ['before', 'after']) {
  test(`a 个 meaning card left ${when} its answer holds the reading card`, async ({ context, page }) => {
    await only(context, page, [], [newWord, soon('个', 'ge4')])
    await pressAndSettle(page.locator('.review-action'))
    await expect(meaningCard(page)).toBeVisible()
    if (when === 'after') await meaningCard(page).locator('.choice').click()
    await page.clock.setFixedTime(NOW + 20 * MINUTE)
    await end(page)
    await heldUntil(page, '个', 'ge4', NOW + 20 * MINUTE)
  })
}

test('an answered 个 meaning card keeps its grade and date', async ({ context, page }) => {
  await only(context, page, [], [newWord, soon('个', 'ge4')])
  await pressAndSettle(page.locator('.review-action'))
  await meaningCard(page).locator('.choice').click()
  await expect(meaningCard(page).locator('.note').filter({ hasText: 'recently' })).toHaveCount(0)
  await meaningCard(page).locator('.choice').last().click()
  await expect.poll(async () => (await answers(page, '个')).length).toBe(1)
  expect((await answers(page, '个'))[0]).toMatchObject({ card: 'meaning', answer: 'got' })
  expect((await answers(page, '个'))[0]).not.toHaveProperty('primed')
  expect(replay(await log(page)).cards.get(cardKey('meaning', '个', 'ge4'))!.due).toBe(NOW + 3 * DAY)
})

test('a 许多 choice card left unanswered holds the 许多 reading card', async ({ context, page }) => {
  await only(context, page, [], [...many, soon('许多', 'xu3 duo1')])
  await pressAndSettle(page.locator('.review-action'))
  await expect(choiceCard(page).locator('.word-ruby')).toContainText('许')
  await page.clock.setFixedTime(NOW + 20 * MINUTE)
  await end(page)
  await heldUntil(page, '许多', 'xu3 duo1', NOW + 20 * MINUTE)
})

test('an answered choice card keeps its grade and date', async ({ context, page }) => {
  await only(context, page, [], [...many, soon('许多', 'xu3 duo1')])
  await pressAndSettle(page.locator('.review-action'))
  await choiceCard(page).getByRole('button', { name: /多/ }).click()
  await expect.poll(async () => (await answers(page, '多')).length).toBe(1)
  expect((await answers(page, '多'))[0]).toMatchObject({ card: 'choose', answer: 'got', context: '许多' })
  expect(replay(await log(page)).cards.get(cardKey('choose', '多', 'duo1'))!.due).toBe(NOW + 3 * DAY)
})

test('多少 does not hold the 多 choice: its closed line repeats the reading the answer gives', async ({ context, page }) => {
  await only(context, page, [], [...many, howMany])
  await pressAndSettle(page.locator('.review-action'))
  await expect(card(page).locator('.word-ruby')).toHaveAttribute('data-word', '多少')
  await show(page)
  await got(page)
  await expect(choiceCard(page).locator('.blank')).toHaveCount(1)
})

// Guard: whatever pinyin a card prints, some cue covers it. The labels are
// read from the page, so a new one is checked without being listed here.
async function labels(page: Page) {
  const shown = await page.locator('article.card:visible').evaluate(root => {
    const visible = (element: Element) => !element.closest('details:not([open])') || !!element.closest('summary')
    const written = (element: Element) => Array.from(element.querySelectorAll('ruby'), ruby => ruby.querySelector('.blank') ? '?' : ruby.firstChild!.textContent!).join('')
    const main = written(root.querySelector('.word-ruby')!)
    const found: { hanzi: string; pinyin: string }[] = []
    for (const word of root.querySelectorAll('.word-ruby, .ruby-word')) {
      if (!visible(word)) continue
      const readings = Array.from(word.querySelectorAll('rt'), rt => rt.textContent!.trim())
      if (readings.some(Boolean)) found.push({ hanzi: written(word), pinyin: readings.join(' ') })
    }
    for (const label of root.querySelectorAll('[lang="zh-Latn-pinyin"]:not(rt)')) {
      if (!visible(label)) continue
      const hanzi = label.closest('.ruby-word-line')?.querySelector('.hanzi')!.textContent ?? main
      for (const pinyin of label.textContent!.split(' · ')) found.push({ hanzi, pinyin })
    }
    const definitions = Array.from(root.querySelectorAll('.definitions li')).filter(visible).map(item => item.textContent!)
    // The rest of the card's text, piece by piece, without the labels read above.
    const rest: string[] = []
    const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    while (texts.nextNode()) {
      const parent = texts.currentNode.parentElement!
      if (visible(parent) && !parent.closest('rt, [lang="zh-Latn-pinyin"]')) rest.push(texts.currentNode.textContent!)
    }
    return { main, found, definitions, rest: rest.join(' ') }
  })
  const named = shown.definitions.flatMap(definition => pinyinIn(definition, shown.main)).map(({ word, pinyin }) => ({ hanzi: word, pinyin: toneMarks(pinyin) }))
  // Any other word with a tone mark, wherever the card writes it.
  const loose = shown.rest.match(/[a-zü]*[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ][a-züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]*/giu) ?? []
  return { located: [...shown.found, ...named], loose }
}

async function uncovered(page: Page) {
  const { located, loose } = await labels(page)
  expect(located.length).toBeGreaterThan(0)
  const cues = (await cueKeys(page)).map(key => key.replace(/^(?:[ea]:|p:(?:\d+|result):)/, ''))
    .filter(key => /^[rw]:/.test(key))
    .map(key => {
      const [name, pinyin] = key.slice(2).split('|')
      return { word: key.startsWith('w:'), characters: Array.from(name), syllables: pinyin.split(' ').map(each => toneMarks(each).toLowerCase()) }
    })
  const missing = located.flatMap(({ hanzi, pinyin }) => {
    const characters = Array.from(hanzi)
    return pinyin.toLowerCase().split(' ').flatMap((syllable, index) => cues.some(cue => cue.word
      ? cue.characters.length === characters.length && cue.characters.every((each, place) => characters[place] === '?' || each === characters[place]) && cue.syllables[index] === syllable
      : cue.characters[0] === characters[index] && cue.syllables[0] === syllable) ? [] : [`${characters[index]} ${syllable} in ${hanzi}`])
  })
  const known = new Set(cues.flatMap(cue => cue.syllables))
  return [...new Set([...missing, ...loose.filter(word => !known.has(word.toLowerCase()))])]
}

test('every pinyin label on the 请 lesson is covered', async ({ context, page }) => {
  await only(context, page, ['请'], [])
  await learn(page)
  await expect(clue(page)).toBeVisible()
  expect(await uncovered(page)).toEqual([])
})

test('every pinyin label on the 请 introduction is covered', async ({ context, page }) => {
  await only(context, page, ['请'], [])
  await skip(page, '请')
  await pressAndSettle(page.locator('.cta'))
  await expect(introduction(page)).toBeVisible()
  expect(await uncovered(page)).toEqual([])
})

test('every pinyin label on the 多少 reading card is covered, panel closed and open', async ({ context, page }) => {
  await only(context, page, [], [howMany])
  await pressAndSettle(page.locator('.review-action'))
  await show(page)
  await expect(page.locator('.entries-also')).toBeVisible()
  const closed = (await labels(page)).located.length
  expect(await uncovered(page)).toEqual([])
  await page.keyboard.press('e')
  await expect(page.locator('.entry-reading').first()).toBeVisible()
  expect((await labels(page)).located.length).toBeGreaterThan(closed)
  expect(await uncovered(page)).toEqual([])
})

test('every pinyin label on the 个 meaning card is covered, before and after its answer', async ({ context, page }) => {
  await only(context, page, [], [newWord])
  await pressAndSettle(page.locator('.review-action'))
  await expect(meaningCard(page)).toBeVisible()
  expect(await uncovered(page)).toEqual([])
  await meaningCard(page).locator('.choice').click()
  await expect(page.locator('.entries')).toHaveCount(1)
  expect(await uncovered(page)).toEqual([])
})

test('every pinyin label on the 许多 choice card is covered', async ({ context, page }) => {
  await only(context, page, [], [...many, taught(333, '许多', 'xu3 duo1', '许|xu3', NOW - MINUTE)])
  await pressAndSettle(page.locator('.review-action'))
  await expect(choiceCard(page).locator('.word-ruby')).toContainText('许')
  expect(await uncovered(page)).toEqual([])
})

// "Words you already know with 学" writes pinyin beside each word. 同学 is not
// among 学校's examples, so only this list can show it.
const classmate = read('同学', 'tong2 xue2', NOW + 10 * MINUTE)
const known = (page: Page) => page.getByTestId('familiar-words')
const classmateCues = async (page: Page) => (await cueKeys(page)).filter(key => key.includes('同学'))

async function knows(context: BrowserContext, page: Page, seed: object[], answer: 'use' | 'new' = 'use') {
  test.skip(!!process.env.VITE_HUIYI_FAMILIARITY_URL, 'A preview pack replaces the app’s own word list.')
  await onlyLessons(context, ['学校'])
  await context.clock.setFixedTime(NOW)
  await context.addInitScript(([key, value]) => {
    if (localStorage.getItem('test.seeded')) return
    localStorage.setItem('test.seeded', '1')
    localStorage.setItem(key, value)
  }, [KEY, JSON.stringify(seed)])
  await page.goto('/')
  await mark(page, '学', { 同学: answer })
  await clearCues(page) // the marking page's own cues: each surface must make its own
  await page.reload()
  await expect(page.locator('.review-action')).toBeVisible()
}
async function held(page: Page) {
  await page.goto('/#/') // the wait runs from leaving the surface, at NOW
  await at(page, NOW + 30 * MINUTE - 1)
  await expect(page.locator('.review-action')).toBeDisabled()
  expect(await due(page, '同学', 'tong2 xue2'), 'held, not rescheduled').toBe(NOW + 10 * MINUTE)
  await at(page, NOW + 30 * MINUTE)
  await expect(page.locator('.review-action')).toBeEnabled()
}

test('familiar words on the 学校 lesson: nothing before the answer, then 同学 waits', async ({ context, page }) => {
  await knows(context, page, [classmate])
  await pressAndSettle(page.locator('.cta'))
  await expect(page.locator('article.lesson-card')).toBeVisible()
  await expect(known(page)).toHaveCount(0)
  expect(await classmateCues(page)).toEqual([])
  await show(page)
  await expect(known(page)).toContainText('同')
  await expect.poll(() => classmateCues(page)).toContain('e:w:同学|tong2 xue2')
  await got(page)
  await expect.poll(async () => (await log(page)).filter(event => event.kind === 'lesson').length).toBe(1)
  await held(page)
})

test('a word marked New to me is not listed and stays an independent review', async ({ context, page }) => {
  await knows(context, page, [classmate], 'new')
  await pressAndSettle(page.locator('.cta'))
  await show(page)
  await expect(known(page)).toHaveCount(0)
  expect(await classmateCues(page)).toEqual([])
  await got(page)
  await expect.poll(async () => (await log(page)).filter(event => event.kind === 'lesson').length).toBe(1)
  await at(page, NOW + 10 * MINUTE)
  await expect(page.locator('.review-action')).toBeEnabled()
})

test('familiar words on the 学校 introduction make 同学 wait', async ({ context, page }) => {
  await knows(context, page, [classmate])
  await page.goto('/#/word/学校')
  await page.getByTestId('skip-word').click()
  await expect(page.getByTestId('skip-word')).toHaveText('Restore')
  await page.goto('/#/')
  await clearCues(page) // the entry is a lookup of its own
  await page.reload()
  await pressAndSettle(page.locator('.cta'))
  await expect(page.getByTestId('introduction-card')).toBeVisible()
  await expect(known(page)).toContainText('同')
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect.poll(async () => (await log(page)).filter(event => event.kind === 'introduction').length).toBe(1)
  await held(page)
})

test('familiar words on a 学校 reading review: nothing before the answer, then 同学 waits', async ({ context, page }) => {
  await knows(context, page, [read('学校', 'xue2 xiao4', NOW - DAY), classmate])
  await pressAndSettle(page.locator('.review-action'))
  await expect(card(page).locator('.word-ruby')).toHaveAttribute('data-word', '学校')
  await expect(known(page)).toHaveCount(0)
  expect(await classmateCues(page)).toEqual([])
  await show(page)
  await expect.poll(() => classmateCues(page)).toContain('e:w:同学|tong2 xue2')
  await got(page)
  await expect.poll(async () => (await answers(page, '学校')).length).toBe(1)
  await held(page)
})

test('the list of marked words is a lookup of 同学, its meaning too', async ({ context, page }) => {
  await knows(context, page, [classmate])
  await page.goto('/#/known')
  await expect(page.getByTestId('known-words')).toContainText('同学')
  await expect.poll(() => classmateCues(page)).toContain('w:同学|tong2 xue2')
  await expect.poll(() => classmateCues(page)).toContain('m:同学|tong2 xue2')
  await held(page)
})

// The example tip and pop-up show the word's meaning; a listed word does not.
const studentMeaning = async (page: Page) => (await cueKeys(page)).filter(key => key === 'm:学生|xue2 sheng5')

test('a listed 学生 records no meaning; its pop-up does, and holds the meaning review', async ({ context, page }) => {
  // Its meaning review falls due ten minutes from now, so the lesson comes first.
  const unknown = { kind: 'vocab', word: '学生', pinyin: 'xue2 sheng5', answer: 'new', at: new Date(NOW - DAY + 10 * MINUTE).toISOString() }
  await knows(context, page, [unknown])
  await page.goto('/#/')
  await mark(page, '学', { 学生: 'use' })
  await clearCues(page)
  await page.reload()
  await pressAndSettle(page.locator('.cta'))
  await show(page)
  await expect(known(page)).toContainText('生')
  await expect.poll(async () => (await cueKeys(page)).length).toBeGreaterThan(0)
  expect(await studentMeaning(page)).toEqual([])
  await known(page).getByRole('button', { name: '学生', exact: true }).click()
  await expect(page.locator('dialog.mini-entry .definitions')).toContainText('student')
  await expect.poll(() => studentMeaning(page)).toHaveLength(1)
  await page.keyboard.press('Escape')
  await page.goto('/#/')
  await page.clock.setFixedTime(NOW + 15 * MINUTE)
  await page.reload()
  await expect(page.getByTestId('held')).toBeVisible()
  await expect(page.locator('.review-action')).toBeDisabled()
})

test('the hover tip on 学生 records its meaning when shown', async ({ context, page }) => {
  await knows(context, page, [])
  await pressAndSettle(page.locator('.cta'))
  await show(page)
  const example = page.getByRole('button', { name: '学生', exact: true })
  await expect(example).toBeVisible()
  expect(await studentMeaning(page)).toEqual([])
  await example.focus()
  await expect(page.getByRole('tooltip')).toContainText('student')
  await expect.poll(() => studentMeaning(page)).toHaveLength(1)
})
