// After a missed reading, the learner's own report about the lesson's exact
// sense picks a short study prompt (src/practiceHelp.ts). It changes no grade,
// date or order, and nothing before the answer.
import { readFileSync } from 'node:fs'
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test'
import { pressAndSettle } from './heard.ts'
import { replay, type LearnerEvent } from '../src/model/learner.ts'
import { savedEvents } from './saved.ts'

const fixture = process.env.HUIYI_FAMILIARITY_FIXTURE
const preview = !!fixture && !!process.env.VITE_HUIYI_FAMILIARITY_URL
const pack = fixture ? JSON.parse(readFileSync(fixture, 'utf-8')) : null
const packUrl = '**/huiyi-private-familiarity.json'
const NOW = Date.UTC(2026, 11, 20, 12)
const MINUTE = 6e4

const SOUND = 'Match the sound to the print'
const MEANING = 'Start with the meaning, then say the word'
const EXAMPLE = 'Start with the meaning, then find the highlighted character'
const LABEL = { use: 'I use it', understand: 'I understand it', sounds: 'Sounds familiar', new: 'New to me' }
type Report = keyof typeof LABEL

/** Opens the app with only these lessons, so a mapped one is reached at once. */
async function start(context: BrowserContext, page: Page, lessons: string[], stored: Record<string, string> = {}) {
  await context.clock.setFixedTime(NOW)
  await context.addInitScript(values => {
    for (const [key, value] of Object.entries(values)) if (localStorage.getItem('seeded ' + key) === null) {
      localStorage.setItem('seeded ' + key, '')
      localStorage.setItem(key, value)
    }
  }, stored)
  await context.route('**/lessons.json', async route => {
    const all = await (await route.fetch()).json() as { word: string }[]
    await route.fulfill({ json: all.filter(each => lessons.includes(each.word)) })
  })
  // The pack is bound to the course; keep only the senses whose lesson is there.
  if (preview) await context.route(packUrl, route => route.fulfill({ json: {
    ...pack, senses: pack.senses.map((sense: { ref: string[] }) => lessons.includes(sense.ref[1]) ? sense : { ...sense, lesson: undefined }),
  } }))
  await page.goto('/')
  await expect(page.locator('.cta')).toBeVisible()
}
const go = (page: Page, hash: string) => page.evaluate(value => { location.hash = value }, hash)
const senseIn = (root: Page | Locator, label?: string) => {
  const senses = root.getByTestId('familiarity-sense')
  return label ? senses.filter({ hasText: label }) : senses
}
async function report(page: Page, word: string, value: Report, label?: string) {
  await go(page, '#/word/' + word)
  const sense = senseIn(page, label)
  if (await sense.getAttribute('open') === null) await sense.locator('summary').click()
  await sense.getByRole('button', { name: LABEL[value], exact: true }).click()
  await expect(sense.locator('summary')).toContainText('Saved · ' + LABEL[value])
}
const home = (page: Page) => go(page, '#/')
const practise = async (page: Page) => { await home(page); await pressAndSettle(page.locator('.cta')) }
const help = (page: Page) => page.getByTestId('practice-help')
const button = (page: Page, name: string) => page.locator('.session .choice').filter({ hasText: name })
const card = (page: Page) => page.locator('article.card:visible')
const wordOn = (page: Page) => card(page).locator('.word-ruby').first().getAttribute('data-word')
const events = (page: Page) => savedEvents(page) as unknown as Promise<LearnerEvent[]>

/** Answers cards right until the word's reading card returns; the order it saw. */
async function untilRetry(page: Page, word: string): Promise<string[]> {
  const order: string[] = []
  for (let count = 0; count < 40; count++) {
    const kind = (await card(page).getAttribute('data-testid'))!
    const on = (await wordOn(page))!
    if (kind === 'read-card' && on === word) return order
    order.push(kind + ' ' + on)
    await expect(help(page)).toHaveCount(0)
    await button(page, 'Show answer').click()
    await expect(help(page)).toHaveCount(0) // an ordinary card or an answered one never gets it
    const continues = await button(page, 'Continue').count()
    const before = (await events(page)).length
    await button(page, continues ? 'Continue' : 'Got it').click()
    await expect.poll(async () => (await events(page)).length).toBeGreaterThan(before)
  }
  throw new Error('no retry of ' + word)
}

const HELP: Record<string, Record<Report, string>> = {
  尴尬: { use: SOUND, understand: SOUND, sounds: MEANING, new: MEANING },
  银行: { use: SOUND, understand: SOUND, sounds: EXAMPLE, new: EXAMPLE },
}

for (const word of ['尴尬', '银行']) {
  test(`${word}: the report changes the help after Not yet and on the retry, and nothing else`, async ({ browser }) => {
    test.skip(!preview, 'Requires the separately enabled local identity preview.')
    const runs: unknown[] = []
    for (const value of [undefined, 'use', 'understand', 'sounds', 'new'] as const) {
      const context = await browser.newContext()
      const page = await context.newPage()
      await start(context, page, [word, '发展'])
      await go(page, '#/word/' + word) // the same lookup in every run
      await expect(senseIn(page)).toHaveCount(1)
      if (value) await report(page, word, value)
      await practise(page)
      const order: string[] = []
      while (await wordOn(page) !== word) { // the control lesson and the words it unlocks
        order.push((await wordOn(page))!)
        await button(page, 'Show answer').click()
        await expect(help(page)).toHaveCount(0)
        await button(page, 'Got it').click()
        await expect(button(page, 'Show answer')).toBeVisible()
      }
      await expect(help(page)).toHaveCount(0)
      const question = await card(page).innerHTML()
      await button(page, 'Not yet').click()
      if (value) await expect(help(page)).toContainText(HELP[word][value])
      else await expect(help(page)).toHaveCount(0)
      await button(page, 'Continue').click()
      order.push(...await untilRetry(page, word))
      await expect(help(page)).toHaveCount(0)
      const retry = await card(page).innerHTML()
      await button(page, 'Show answer').click()
      if (value) await expect(help(page)).toContainText(HELP[word][value] === SOUND ? SOUND : MEANING) // no examples here
      else await expect(help(page)).toHaveCount(0)
      const count = (await events(page)).length
      await button(page, 'Got it').click()
      await expect.poll(async () => (await events(page)).length).toBe(count + 1)
      const log = await events(page)
      runs.push({
        order, question, retry,
        saved: log.map(event => ({ ...event, id: '', device: '', after: undefined })),
        dates: [...replay(log).cards].map(([key, { step, due }]) => [key, step, due]),
      })
      await context.close()
    }
    for (const run of runs.slice(1)) expect(run).toEqual(runs[0])
  })
}

test('Show answer is not a miss, even when recent help saves it as not yet', async ({ context, page }) => {
  test.skip(!preview, 'Requires the separately enabled local identity preview.')
  await start(context, page, ['尴尬'])
  await report(page, '尴尬', 'understand')
  await practise(page)
  await button(page, 'Show answer').click()
  await expect(button(page, 'Continue')).toBeVisible()
  await expect(help(page)).toHaveCount(0)
  await button(page, 'Continue').click()
  await button(page, 'Show answer').click()
  await expect(help(page)).toHaveCount(0)
  // Missed is explicit: the next try is helped.
  await button(page, 'Missed').click()
  await expect(button(page, 'Show answer')).toBeVisible()
  await expect(help(page)).toHaveCount(0)
  await button(page, 'Show answer').click()
  await expect(help(page)).toContainText(SOUND)
})

test('a Not yet left before it was saved does not help after a later Show answer', async ({ context, page }) => {
  test.skip(!preview, 'Requires the separately enabled local identity preview.')
  await start(context, page, ['尴尬'])
  await report(page, '尴尬', 'use')
  await practise(page)
  await button(page, 'Not yet').click()
  await expect(help(page)).toContainText(SOUND)
  await pressAndSettle(page.getByRole('button', { name: 'End session', exact: true }))
  expect((await events(page)).filter(event => event.kind === 'lesson')).toEqual([])
  await practise(page)
  await button(page, 'Show answer').click() // recently seen, so this saves "not_yet" too
  await button(page, 'Continue').click()
  await button(page, 'Show answer').click()
  await expect(page.locator('.entries')).toHaveCount(1)
  await expect(help(page)).toHaveCount(0)
})

test('a wrong unaided lesson and a reload keep the help; a reloaded not yet is ordinary', async ({ context, page }) => {
  test.skip(!preview, 'Requires the separately enabled local identity preview.')
  await start(context, page, ['尴尬', '银行'])
  await report(page, '尴尬', 'new')
  await report(page, '银行', 'use')
  await context.clock.setFixedTime(NOW + 31 * MINUTE)
  await practise(page)
  expect(await wordOn(page)).toBe('银行')
  await button(page, 'Not yet').click()
  await expect(help(page)).toContainText(SOUND)
  await button(page, 'Continue').click()
  while (await wordOn(page) !== '尴尬') {
    await button(page, 'Show answer').click()
    await button(page, 'Got it').click()
    await expect(button(page, 'Show answer')).toBeVisible()
  }
  await button(page, 'Show answer').click()
  await expect(help(page)).toHaveCount(0)
  await button(page, 'Missed').click()
  await expect.poll(async () => (await events(page)).some(event => event.kind === 'lesson' && event.recognition === 'read_wrong')).toBe(true)
  await home(page)
  await page.reload()
  await pressAndSettle(page.locator('.review-action'))
  const seen: Record<string, number> = {}
  for (let count = 0; count < 2; count++) {
    const word = (await wordOn(page))!
    await button(page, 'Show answer').click()
    await expect(page.locator('.entries')).toHaveCount(1)
    seen[word] = await help(page).count()
    if (count === 0) {
      await button(page, 'Got it').click()
      await expect(button(page, 'Show answer')).toBeVisible()
    }
  }
  // The log says 尴尬 was read wrong. It cannot say which button saved not yet for 银行.
  expect(seen).toEqual({ 尴尬: 1, 银行: 0 })
})

test('a report on the open card holds it still; a second tap and a correction decide only the retry', async ({ context, page }) => {
  test.skip(!preview, 'Requires the separately enabled local identity preview.')
  await start(context, page, ['银行'])
  await practise(page)
  await button(page, 'Not yet').click()
  await expect(help(page)).toHaveCount(0)
  const sense = senseIn(card(page))
  await sense.locator('summary').click()
  const place = async () => (await button(page, 'Continue').boundingBox())!.y + await page.evaluate(() => scrollY)
  const before = await place()
  const use = sense.getByRole('button', { name: LABEL.use, exact: true })
  await use.scrollIntoViewIfNeeded()
  const box = (await use.boundingBox())!
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2)
  await expect(sense.locator('summary')).toContainText('Saved · ' + LABEL.use)
  await expect(card(page)).toHaveAttribute('data-testid', 'lesson-card')
  expect(await events(page)).toEqual([])
  await expect(help(page)).toHaveCount(0)
  expect(await place()).toBe(before)
  await sense.getByRole('button', { name: LABEL.new, exact: true }).click()
  await expect(sense.locator('summary')).toContainText('Saved · ' + LABEL.new)
  await expect(help(page)).toHaveCount(0)
  await button(page, 'Continue').click()
  await untilRetry(page, '银行')
  await button(page, 'Show answer').click()
  await expect(help(page)).toContainText(MEANING)
})

test('a paused card keeps its help; undo leaves the retry ordinary', async ({ context, page }) => {
  test.skip(!preview, 'Requires the separately enabled local identity preview.')
  await start(context, page, ['尴尬'])
  await report(page, '尴尬', 'use')
  await practise(page)
  await button(page, 'Not yet').click()
  await expect(help(page)).toContainText(SOUND)
  await go(page, '#/word/尴尬')
  const sense = senseIn(page.getByTestId('word-page'))
  await sense.locator('summary').click()
  await sense.getByRole('button', { name: 'Undo last change' }).click()
  await expect(sense).toContainText('Last change undone')
  await pressAndSettle(page.getByTestId('resume-session'))
  await expect(help(page)).toContainText(SOUND)
  await button(page, 'Continue').click()
  await button(page, 'Show answer').click()
  await expect(help(page)).toHaveCount(0)
})

test('Skip keeps the earlier report', async ({ context, page }) => {
  test.skip(!preview, 'Requires the separately enabled local identity preview.')
  await start(context, page, ['尴尬'])
  await report(page, '尴尬', 'understand')
  await senseIn(page).getByRole('button', { name: 'Skip', exact: true }).click()
  await practise(page)
  await button(page, 'Not yet').click()
  await expect(help(page)).toContainText(SOUND)
})

test('another sense, a conflict or a missing pack gives ordinary practice', async ({ browser }) => {
  test.skip(!preview, 'Requires the separately enabled local identity preview.')
  for (const why of ['sibling', 'conflict', 'missing'] as const) {
    const context = await browser.newContext()
    const page = await context.newPage()
    await start(context, page, ['银行'])
    if (why === 'sibling') await report(page, '行', 'use', 'line of business')
    else await report(page, '银行', 'use')
    if (why === 'conflict') {
      await page.evaluate(() => new Promise<void>((resolve, reject) => {
        const opening = indexedDB.open('huiyi')
        opening.onsuccess = () => {
          const tx = opening.result.transaction('about', 'readwrite')
          const about = tx.objectStore('about')
          const get = about.get('history')
          get.onsuccess = () => {
            const old = get.result
            const other = { id: 'other-report', author: 'other', target: { word: '银行', pinyin: 'yin2 hang2', sense: 'bank' }, value: 'new', after: [] }
            about.put({ ...old, reports: { ...old.reports, revision: crypto.randomUUID(), records: [...old.reports.records, other] } }, 'history')
          }
          tx.oncomplete = () => { opening.result.close(); resolve() }
          tx.onabort = () => reject(tx.error)
        }
      }))
      await page.reload()
      await expect(senseIn(page).locator('summary')).toContainText('Conflicting reports')
    }
    if (why === 'missing') {
      await context.unroute(packUrl)
      await context.route(packUrl, route => route.fulfill({ status: 404 }))
      await page.reload()
      await expect(page.getByTestId('word-page')).toBeVisible()
      await expect(senseIn(page)).toHaveCount(0)
    }
    await practise(page)
    await button(page, 'Not yet').click()
    await expect(page.locator('.entries'), why).toHaveCount(1)
    await expect(help(page), why).toHaveCount(0)
    await context.close()
  }
})

test('a retired sense gives ordinary practice', async ({ context, page }) => {
  test.skip(!preview, 'Requires the separately enabled local identity preview.')
  await start(context, page, ['银行'])
  await report(page, '银行', 'use')
  const isBank = (ref: string[]) => ref[1] === '银行'
  await context.unroute(packUrl)
  await context.route(packUrl, route => route.fulfill({ json: {
    ...pack,
    registry: { ...pack.registry, retired: pack.registry.bindings.map((each: { ref: string[] }) => each.ref).filter(isBank) },
    senses: pack.senses.filter((each: { ref: string[] }) => !isBank(each.ref)).map((each: object) => ({ ...each, lesson: undefined })),
  } }))
  await page.reload()
  await go(page, '#/word/行')
  await expect(senseIn(page)).toHaveCount(2) // the pack itself is accepted
  await practise(page)
  await button(page, 'Not yet').click()
  await expect(page.locator('.entries')).toHaveCount(1)
  await expect(help(page)).toHaveCount(0)
})

test('without a pack, Not yet and its retry are as before', async ({ context, page }) => {
  test.skip(preview, 'The ordinary build has no identity preview.')
  await start(context, page, ['尴尬'])
  await practise(page)
  await button(page, 'Not yet').click()
  await expect(page.locator('.entries')).toHaveCount(1)
  await expect(help(page)).toHaveCount(0)
  await button(page, 'Continue').click()
  await button(page, 'Show answer').click()
  await expect(page.locator('.entries')).toHaveCount(1)
  await expect(help(page)).toHaveCount(0)
  await expect.poll(async () => (await events(page)).map(event => event.kind)).toEqual(['lesson', 'vocab'])
})

const TEXT: Record<string, string> = { en: SOUND, zh: '把声音和字对上', 'zh-pinyin': '把声音和字对上' }
for (const width of [320, 1440]) {
  for (const [language, position, theme] of [['en', 'over', 'light'], ['zh', 'over', 'dark'], ['zh-pinyin', 'over', 'light'], ['zh-pinyin', 'under', 'dark']]) {
    test(`the help fits at ${width} in ${language}, pinyin ${position}, ${theme}, by keyboard`, async ({ context, page }, info) => {
      test.skip(!preview, 'Requires the separately enabled local identity preview.')
      await page.setViewportSize({ width, height: 900 })
      await start(context, page, ['尴尬'])
      await report(page, '尴尬', 'use')
      await page.evaluate(values => Object.entries(values).forEach(([key, value]) => localStorage.setItem(key, value)),
        { 'huiyi.language': language, 'huiyi.pinyin-position': position, 'huiyi.appearance': theme })
      await home(page)
      await page.reload()
      await pressAndSettle(page.locator('.cta'))
      await expect(page.getByTestId('lesson-card')).toBeVisible()
      await page.keyboard.press('ArrowLeft')
      await page.keyboard.press('Space') // Not yet
      await expect(help(page)).toContainText(TEXT[language])
      const shape = await help(page).evaluate(note => {
        const box = note.getBoundingClientRect()
        const above = document.querySelector('.answer')!.getBoundingClientRect().bottom
        const below = document.querySelector('.new-readings')!.getBoundingClientRect().top
        return { inside: box.left >= 0 && box.right <= innerWidth, ordered: box.top >= above - 1 && box.bottom <= below + 1, wide: document.documentElement.scrollWidth <= innerWidth }
      })
      expect(shape).toEqual({ inside: true, ordered: true, wide: true })
      expect(await help(page).locator('ruby').count() > 0).toBe(language === 'zh-pinyin')
      if (process.env.HUIYI_SHOTS) await page.screenshot({ path: `${process.env.HUIYI_SHOTS}/${info.project.name}-${width}-${language}-${position}-${theme}.png` })
      await page.waitForTimeout(300)
      await page.keyboard.press('Space') // Continue
      await expect(page.getByTestId('read-card')).toBeVisible()
      await expect(help(page)).toHaveCount(0)
    })
  }
}
