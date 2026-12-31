// "Send feedback": what it attaches, that it never touches the open card,
// and that it says "sent" only when the receiver stored the report.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type BrowserContext, type Page, type Route } from '@playwright/test'
import { onlyLessons } from './familiar.ts'
import { card, DAY, doubleTap, events, NOW, settle, start, pressAndSettle } from './heard.ts'
import { cueRecord, KEY } from './saved.ts'

const at = (days: number) => new Date(NOW - days * DAY).toISOString()
const YINHANG = { kind: 'review', card: 'read', word: '银行', pinyin: 'yin2 hang2', answer: 'got', first: true, at: at(4) }
const SHI = { kind: 'lesson', lesson: 5, word: '是', pinyin: 'shi4', readings: ['是|shi4'], recognition: 'read_correct', at: at(4) }

async function open(context: BrowserContext, page: Page, seed: object[] = [], lessons = ['是', '不'], language = 'en') {
  await onlyLessons(context, lessons)
  await context.addInitScript(([key, log, language]) => {
    if (location.protocol === 'about:' || localStorage.getItem('test.seeded')) return
    localStorage.setItem('test.seeded', '1')
    localStorage.setItem('huiyi.language', language)
    localStorage.setItem(key, log)
  }, [KEY, JSON.stringify(seed), language])
  await start(context, page)
}
const dialog = (page: Page) => page.getByTestId('feedback')
const inHeader = (page: Page) => page.locator('.feedback-icon')
const send = (page: Page) => dialog(page).locator('.button.primary')
/** Opens it with a press the app takes, and waits until a press counts again. */
async function openFeedback(page: Page, button = inHeader(page)) {
  await button.click()
  await expect(dialog(page)).toBeVisible()
  await settle(page)
}
async function closeFeedback(page: Page) {
  await dialog(page).locator('.icon-button').click()
  await expect(dialog(page)).toHaveCount(0)
  await settle(page)
}

/** The receiver, answering as `answer` says; the requests it got. */
async function receiver(context: BrowserContext, answer: (route: Route) => Promise<void> = (route) => route.fulfill({ status: 201, json: { stored: true } })) {
  const got: { body: Record<string, string> }[] = []
  await context.route('**/api/feedback', async (route) => {
    got.push({ body: route.request().postDataJSON() })
    await answer(route)
  })
  return got
}

test('a report from a word’s entry sends what the dialog lists, and nothing else', async ({ context, page }) => {
  await open(context, page, [SHI])
  const got = await receiver(context)
  await page.goto('/#/word/银行?from=wordsIntroduced')
  await openFeedback(page, page.locator('.feedback-word'))
  await expect(dialog(page).getByText('Nothing is sent until you press Send.', { exact: false })).toBeVisible()
  await send(page).click({ force: true }) // marked as unavailable
  await page.waitForTimeout(200)
  expect(got).toHaveLength(0) // nothing chosen yet
  await dialog(page).getByLabel('The pinyin', { exact: true }).check()
  await dialog(page).getByRole('textbox').fill('  Should be háng  ')
  const listed = Object.fromEntries(await dialog(page).locator('[data-field]').evaluateAll((all) => all.map((each) => [each.getAttribute('data-field')!, each.querySelector('dd')!.textContent!])))
  await send(page).click()
  await expect(dialog(page).getByRole('status')).toHaveText('Sent. Thank you.')
  expect(got).toHaveLength(1)
  const [{ body }] = got
  expect(body).toEqual({
    kind: 'pinyin', comment: 'Should be háng', page: 'word', word: '银行', pinyin: 'yín háng', meaning: 'bank',
    language: 'en', version: expect.stringMatching(/^\d+\.\d+\.\d+/),
  })
  expect({ ...listed, kind: 'pinyin' }).toEqual(body) // shown in words
  await closeFeedback(page)
  await openFeedback(page, page.locator('.feedback-word'))
  await expect(dialog(page).getByRole('textbox')).toHaveValue('') // sent: not kept
})

for (const language of ['en', 'zh', 'zh-pinyin']) {
  test(`opening it over an unanswered reading question shows, attaches and records nothing of the answer (${language})`, async ({ context, page }) => {
    await open(context, page, [YINHANG], [], language)
    const got = await receiver(context)
    await pressAndSettle(page.locator('.review-action'))
    await expect(card(page).locator('.word-ruby')).toHaveAttribute('data-word', '银行')
    const cues = await cueRecord(page)
    await openFeedback(page)
    await dialog(page).locator('input[type=radio]').last().check()
    const text = await dialog(page).innerText()
    expect(text).toContain('银行')
    expect(text).not.toMatch(/yín|háng|bank/)
    await send(page).click()
    await expect(dialog(page).getByRole('status')).toBeVisible()
    expect(Object.keys(got[0].body).sort()).toEqual(['kind', 'language', 'page', 'version', 'word'])
    await closeFeedback(page)
    expect(await cueRecord(page)).toEqual(cues)
    expect(await events(page)).toHaveLength(1)
    await card(page).locator('.choice').last().click() // Show answer
    await card(page).locator('.choice.good').click()
    await expect.poll(async () => (await events(page)).at(-1)).toMatchObject({ kind: 'vocab' })
    const review = (await events(page)).filter((event) => event.kind === 'review').at(-1)!
    expect([review.answer, review.primed]).toEqual(['got', undefined]) // still an unaided read
  })
}

test('an unanswered character choice is attached with its blank; a right one waits while the dialog is open', async ({ context, page }) => {
  await open(context, page, [SHI, { ...SHI, lesson: 7, word: '不', pinyin: 'bu4', readings: ['不|bu4'] }], ['是', '不'], 'zh')
  const got = await receiver(context)
  await pressAndSettle(page.locator('.review-action'))
  while (await page.getByTestId('choice-card').count() === 0) {
    await card(page).locator('.choice').last().click()
    await card(page).locator('.choice').last().click()
  }
  const options = await card(page).locator('.characters .choice-label').allTextContents()
  const pinyin = (await card(page).locator('rt').allTextContents()).join(' ')
  await openFeedback(page)
  await dialog(page).locator('input[type=radio]').first().check()
  await send(page).click()
  await expect(dialog(page).getByRole('status')).toBeVisible()
  const word = got[0].body.word
  expect(word).toContain('＿')
  expect(got[0].body.pinyin.replaceAll(' ', '')).toBe(pinyin.replaceAll(' ', ''))
  for (const option of options) expect(word + got[0].body.meaning).not.toContain(option)
  await closeFeedback(page)

  // Choose the right character, and open the dialog before the card moves on.
  const before = (await events(page)).length
  const answer = pinyin.includes('bù') && options.includes('不') ? '不' : '是'
  await card(page).getByRole('button', { name: answer, exact: true }).click()
  await inHeader(page).click()
  await page.waitForTimeout(1200)
  expect(await events(page)).toHaveLength(before)
  await closeFeedback(page)
  await expect.poll(async () => (await events(page)).length).toBeGreaterThan(before)
})

test('a question about the meaning attaches the meaning only once it is shown', async ({ context, page }) => {
  await open(context, page, [SHI, { kind: 'vocab', word: '是', pinyin: 'shi4', answer: 'new', at: at(4) }], ['是'])
  const got = await receiver(context)
  await pressAndSettle(page.locator('.review-action'))
  const question = page.getByTestId('meaning-card')
  if (!(await question.count())) { // the reading is asked first
    await card(page).locator('.choice').last().click()
    await card(page).locator('.choice.good').click()
  }
  const report = async () => {
    await openFeedback(page)
    await dialog(page).locator('input[type=radio]').last().check()
    await send(page).click()
    await expect(dialog(page).getByRole('status')).toBeVisible()
    await closeFeedback(page)
    return got.at(-1)!.body
  }
  await expect(question).toBeVisible()
  const before = await report()
  expect([before.word, before.pinyin, before.meaning]).toEqual(['是', 'shì', undefined])
  await question.locator('.primary').click()
  expect((await report()).meaning).toMatch(/\w/)
})

test('a Quick Check attaches the word and not the pinyin or meaning it asks for', async ({ context, page }) => {
  await start(context, page) // every lesson: a check needs words enough to choose from
  const got = await receiver(context)
  await page.goto('/#/placement')
  const flow = page.getByTestId('placement')
  await flow.getByRole('button', { name: 'Begin' }).click()
  await flow.locator('.word-toggle').first().click()
  await flow.getByRole('button', { name: 'Next' }).click()
  await flow.getByRole('button', { name: /Stop tapping/ }).click()
  await flow.getByRole('button', { name: 'Quick check first' }).click()
  const word = await page.getByTestId('placement-check').locator('.hanzi-large').textContent()
  await openFeedback(page)
  await dialog(page).locator('input[type=radio]').last().check()
  await send(page).click()
  await expect(dialog(page).getByRole('status')).toBeVisible()
  expect(got[0].body).toEqual({ kind: 'other', page: 'placement', word, language: 'en', version: expect.any(String) })
})

test('a character’s entry attaches the character with every reading listed', async ({ context, page }) => {
  await open(context, page)
  const got = await receiver(context)
  await page.goto('/#/character/行')
  await openFeedback(page, page.locator('.feedback-word'))
  await dialog(page).locator('input[type=radio]').last().check()
  await send(page).click()
  await expect(dialog(page).getByRole('status')).toBeVisible()
  const { page: name, word, pinyin, meaning } = got[0].body
  expect([name, word]).toEqual(['character', '行'])
  expect(pinyin.split(' · ').sort()).toEqual(expect.arrayContaining(['háng', 'xíng']))
  expect(meaning.split(' · ').length).toBe(pinyin.split(' · ').length)
})

for (const [how, answer] of Object.entries({
  'no connection': (route: Route) => route.abort('internetdisconnected'),
  'a refusal': (route: Route) => route.fulfill({ status: 429, json: { error: 'full' } }),
  'a page from a server without the receiver': (route: Route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html>' }),
})) {
  test(`${how}: it says so and keeps the text, also after a reload`, async ({ context, page }) => {
    await open(context, page)
    let isFixed = false
    const got = await receiver(context, (route) => isFixed ? route.fulfill({ status: 201, json: { stored: true } }) : answer(route))
    await openFeedback(page, page.locator('.feedback-link'))
    await dialog(page).getByLabel('Something is broken', { exact: true }).check()
    await dialog(page).getByRole('textbox').fill('The button does nothing')
    await send(page).click()
    await expect(dialog(page).getByRole('alert')).toContainText('Not sent. Your text is still here.')
    await expect(dialog(page).getByText('Sent. Thank you.')).toHaveCount(0)
    await page.reload()
    await openFeedback(page, page.locator('.feedback-link'))
    await expect(dialog(page).getByRole('textbox')).toHaveValue('The button does nothing')
    isFixed = true
    await send(page).click()
    await expect(dialog(page).getByRole('status')).toHaveText('Sent. Thank you.')
    expect(got[1].body).toEqual(got[0].body)
  })
}

test('two taps send one report', async ({ context, page }) => {
  await open(context, page)
  const got = await receiver(context, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600))
    await route.fulfill({ status: 201, json: { stored: true } })
  })
  await openFeedback(page, page.locator('.feedback-link'))
  await dialog(page).getByLabel('Something else', { exact: true }).check()
  await send(page).dblclick()
  await expect(dialog(page).getByRole('status')).toHaveText('Sent. Thank you.')
  expect(got).toHaveLength(1)
})

test('a double tap into or out of it, on a phone, uses nothing underneath', async ({ context, page }) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await open(context, page, [YINHANG], [])
  await pressAndSettle(page.locator('.review-action'))
  await doubleTap(page, inHeader(page), page.locator('.feedback-dialog .icon-button'))
  await expect(dialog(page)).toBeVisible() // not closed again
  await doubleTap(page, dialog(page).locator('.icon-button'), card(page).getByRole('button', { name: 'Show answer', exact: true }))
  await expect(dialog(page)).toHaveCount(0)
  await expect(card(page).getByRole('button', { name: 'Show answer', exact: true })).toBeVisible() // the answer is still hidden
})

test('a held key opens it once; Escape closes it and not the session', async ({ context, page }) => {
  await open(context, page, [YINHANG], [])
  await pressAndSettle(page.locator('.review-action'))
  await inHeader(page).focus()
  for (let index = 0; index < 6; index++) await page.keyboard.down('Enter') // held: repeats
  await page.keyboard.up('Enter')
  await expect(dialog(page)).toBeVisible()
  await page.keyboard.press('e') // no shortcut of the page underneath
  await page.keyboard.press(' ')
  await expect(card(page).getByRole('button', { name: 'Show answer', exact: true, includeHidden: true })).toHaveCount(1)
  await dialog(page).locator('.icon-button').focus()
  for (let index = 0; index < 5; index++) await page.keyboard.down('Enter') // held on Close: focus is back on the flag
  await page.keyboard.up('Enter')
  await expect(dialog(page)).toHaveCount(0)
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  await expect(card(page)).toBeVisible()
  await expect(inHeader(page)).toBeFocused()
})

test('every page has it, with only the page’s name attached, and it fits a small phone', async ({ context, page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await open(context, page, [SHI], ['是', '不'], 'zh-pinyin')
  const got = await receiver(context)
  const pages = { '': 'home', 'search?q=my name': 'search', about: 'about', sources: 'sources', settings: 'settings', skipped: 'skipped', familiar: 'familiar', known: 'known', 'progress/lessonsDone': 'progress', placement: 'placement', import: 'import' }
  for (const [address, name] of Object.entries(pages)) {
    await page.goto('/#/' + address)
    await openFeedback(page, page.locator('.feedback-link'))
    await dialog(page).locator('input[type=radio]').last().check()
    const fits = await dialog(page).evaluate((each) => [each.scrollWidth <= each.clientWidth, [...each.querySelectorAll('button, .feedback-kind')].every((control) => control.getBoundingClientRect().height >= 43.5)])
    expect(fits, name).toEqual([true, true])
    await send(page).click()
    await expect(dialog(page).getByRole('status')).toBeVisible()
    expect(Object.entries(got.at(-1)!.body).filter(([field]) => field !== 'version')).toEqual([['kind', 'other'], ['page', name], ['language', 'zh-pinyin']])
    await closeFeedback(page)
  }
})

test('a build without a receiver has no control at all', async ({ context, page }, { project }) => {
  // The other build of the test run is made without VITE_FEEDBACK_URL (playwright.config.ts).
  const folder = /webkit|safari/.test(project.name) ? 'dist-e2e-webkit-old' : 'dist-e2e-old'
  await context.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url())
    const path = join(folder, pathname === '/' ? 'index.html' : pathname)
    return existsSync(path) ? route.fulfill({ path }) : route.continue()
  })
  await page.goto('/#/word/银行')
  await expect(page.getByTestId('word-page')).toBeVisible()
  await expect(page.locator('.footer-links a').first()).toBeVisible()
  await expect(page.locator('[class*=feedback]')).toHaveCount(0)
})
