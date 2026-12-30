// Hearing a word: only where its pinyin is already shown, recorded like
// seeing, and never over the next question. A silent test clip stands in for
// the audio folder.
import { expect, test, type Page } from '@playwright/test'
import { mark } from './familiar.ts'
import { audio, card, events, got, HAS_CLIPS, isSilent, later, MANIFEST, MINUTE, NOW, pressHeard, settle, show, start, starts } from './heard.ts'
import { cueRecord } from './saved.ts'

test.skip(!!process.env.VITE_HUIYI_FAMILIARITY_URL, 'A preview pack replaces the app’s own word list.')
test.skip(!HAS_CLIPS, 'A build without clips never asks for them (noclips.spec.ts).')

const play = (page: Page) => page.getByTestId('play')
const newest = async (page: Page) => Math.max(0, ...(await cueRecord(page)).filter(([key]) => key.includes('学生')).map(([, time]) => Number(time)))

/** 学生 marked, and its first read on screen, unanswered. */
async function openCard(page: Page) {
  await mark(page, '学', { 学生: 'use' })
  await later(page, NOW + 30 * MINUTE)
  await pressHeard(page)
  await expect(card(page).locator('.word-ruby')).toHaveAttribute('data-word', '学生')
}

test('an unanswered card gives no sound and no hint of a file; after the answer, hearing counts like seeing', async ({ context, page }) => {
  const asked = await audio(context)
  await start(context, page)
  await openCard(page)
  await settle(page)
  await expect(play(page)).toHaveCount(0)
  await page.keyboard.press('p')
  expect(await page.content()).not.toMatch(/aaaa|bbbb|\.mp3/)
  expect(asked).toEqual([])

  await show(page)
  await play(page).click() // the second tap of a double tap on Show answer
  expect(asked).toEqual([])
  await settle(page)
  await page.clock.setFixedTime(NOW + 40 * MINUTE)
  await page.keyboard.press('p')
  await expect.poll(() => starts(page)).toBe(1)
  await expect.poll(() => newest(page)).toBe(NOW + 40 * MINUTE)
  expect(asked).toEqual(['one/aaaa.mp3'])

  await got(page) // the next screen: the clip stops
  expect(await isSilent(page)).toBe(true)
  const saved = await events(page)
  expect(saved).toHaveLength(1)
  expect(saved[0].primed).toBeUndefined() // heard after the attempt was decided
})

test('a clip that fails to start says so and records nothing', async ({ context, page }) => {
  await audio(context, { answer: async () => false })
  await start(context, page)
  await openCard(page)
  await show(page)
  await settle(page)
  await page.clock.setFixedTime(NOW + 40 * MINUTE)
  const grade = page.getByRole('button', { name: /^Got it/ })
  await play(page).scrollIntoViewIfNeeded()
  const place = () => grade.evaluate(each => each.getBoundingClientRect().top + scrollY)
  const before = await place()
  await play(page).click()
  await expect(page.getByText('Audio is unavailable.')).toBeVisible()
  expect(await place(), 'the message moves no button').toBe(before)
  expect(await newest(page)).toBe(NOW + 30 * MINUTE)
  await got(page)
  expect(await events(page)).toHaveLength(1)
})

test('a clip still loading when the card goes never plays', async ({ context, page }) => {
  let arrive!: () => void
  const released = new Promise<void>(resolve => { arrive = resolve })
  const asked = await audio(context, { answer: async () => { await released; return true } })
  await start(context, page)
  await openCard(page)
  await show(page)
  await settle(page)
  await play(page).click()
  await expect.poll(() => asked.length).toBe(1)
  await got(page)
  arrive()
  await settle(page)
  expect(await starts(page)).toBe(0)
  expect(await isSilent(page)).toBe(true)
})

test('when a clip ends the wait runs from then, and a grade button held meanwhile is still the one pressed', async ({ context, page }) => {
  await audio(context, { seconds: 2 })
  await start(context, page)
  await openCard(page)
  await show(page)
  await settle(page)
  await play(page).click()
  const button = page.getByRole('button', { name: /^Got it/ })
  await button.scrollIntoViewIfNeeded()
  const before = (await button.boundingBox())!
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2)
  await page.mouse.down()
  await expect.poll(() => starts(page)).toBe(1)
  await page.clock.setFixedTime(NOW + 45 * MINUTE) // while it is playing
  await expect.poll(() => isSilent(page)).toBe(true)
  await expect.poll(() => newest(page)).toBe(NOW + 45 * MINUTE)
  expect(await button.boundingBox()).toEqual(before)
  await page.mouse.up()
  await expect.poll(async () => (await events(page)).map(event => event.answer)).toEqual(['got'])
})

test('the chosen voice plays; a word without it has no button; leaving stops the sound', async ({ context, page }) => {
  const asked = await audio(context)
  await start(context, page)
  await page.goto('/#/settings')
  await page.getByRole('group', { name: 'Voice' }).getByRole('button', { name: 'Male', exact: true }).click()
  await page.reload()
  await page.goto('/#/word/学校') // only the other voice has it
  await expect(page.getByTestId('word-page')).toBeVisible()
  await expect(play(page)).toHaveCount(0)

  await page.goto('/#/word/学生')
  await settle(page)
  await play(page).click()
  await expect.poll(() => starts(page)).toBe(1)
  expect(asked).toEqual(['two/bbbb.mp3'])
  await page.goto('/#/word/学校')
  await expect.poll(() => isSilent(page)).toBe(true)
})

test('each listed word plays without opening it', async ({ context, page }) => {
  const asked = await audio(context)
  await start(context, page)
  await mark(page, '学', { 学生: 'use', 学校: 'use' })
  await page.goto('/#/known')
  await settle(page)
  const button = page.getByRole('button', { name: 'Play 学生', exact: true })
  const box = (await button.boundingBox())!
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
  await button.click()
  await expect.poll(() => starts(page)).toBe(1)
  await expect(page).toHaveURL(/#\/known$/)
  expect(asked).toEqual(['one/aaaa.mp3'])
})

for (const [name, manifest] of [['no manifest', null], ['a manifest of another version', { ...MANIFEST, version: 2 }]] as const) {
  test(`with ${name} there are no Play buttons and no voice setting, and nothing else changes`, async ({ context, page }) => {
    await audio(context, { manifest })
    await start(context, page)
    await openCard(page)
    await show(page)
    await expect(card(page).locator('.meaning').first()).toBeVisible()
    await expect(play(page)).toHaveCount(0)
    await page.goto('/#/word/学生')
    await expect(page.getByTestId('word-page')).toBeVisible()
    await expect(play(page)).toHaveCount(0)
    await page.goto('/#/settings')
    await expect(page.getByRole('heading', { name: 'Appearance' })).toBeVisible()
    await expect(page.getByRole('group', { name: 'Voice' })).toHaveCount(0)
    await expect(page.getByRole('alert')).toHaveCount(0)
  })
}
