// Hearing a word: only where its pinyin is already shown, recorded like
// seeing, and never over the next question. A silent test clip stands in for
// the audio folder.
import { expect, test, type Page } from '@playwright/test'
import { mark } from './familiar.ts'
import { audio, card, doubleTap, events, got, HAS_CLIPS, holdPress, isSilent, later, MANIFEST, MINUTE, NOW, pressAndSettle, pressHeard, settle, show, start, starts, STUDENT, SCHOOL } from './heard.ts'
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
  expect(await page.content()).not.toMatch(/aaaaaa|cccccc|\.mp3/)
  expect(asked).toEqual([])

  await doubleTap(page, page.getByRole('button', { name: 'Show answer', exact: true }), play(page))
  expect(asked).toEqual([])
  await page.clock.setFixedTime(NOW + 40 * MINUTE)
  await page.keyboard.press('p')
  await expect.poll(() => starts(page)).toBe(1)
  await expect.poll(() => newest(page)).toBe(NOW + 40 * MINUTE)
  expect(asked).toEqual([`clips/${STUDENT}.mp3`])

  await got(page) // the next screen: the clip stops
  expect(await isSilent(page)).toBe(true)
  const saved = await events(page)
  expect(saved).toHaveLength(1)
  expect(saved[0].primed).toBeUndefined() // heard after the attempt was decided
})

test('a lesson too gives no sound before its answer', async ({ context, page }) => {
  const asked = await audio(context, { manifest: { ...MANIFEST, recorded: { '的 de5': STUDENT } } })
  await start(context, page)
  await pressAndSettle(page.locator('.cta'))
  await expect(card(page).locator('.word-ruby')).toHaveAttribute('data-word', '的')
  await expect(play(page)).toHaveCount(0)
  await page.keyboard.press('p')
  expect(asked).toEqual([])
  await show(page)
  await expect(play(page)).toBeVisible()
  await page.keyboard.press('p')
  await expect.poll(() => asked).toEqual([`clips/${STUDENT}.mp3`])
})

for (const key of ['Enter', ' ']) {
  test(`${key === ' ' ? 'Space' : key} held on a focused Play plays once`, async ({ context, page }) => {
    const asked = await audio(context)
    await start(context, page)
    await page.goto('/#/word/学生')
    await play(page).focus()
    for (let press = 0; press < 8; press++) {
      await page.keyboard.down(key) // the second and later ones are repeats
      await page.waitForTimeout(60)
    }
    await page.keyboard.up(key)
    await expect.poll(() => starts(page)).toBe(1)
    await page.waitForTimeout(300)
    expect(await starts(page)).toBe(1)
    expect(asked).toHaveLength(1)
    await page.keyboard.press('Enter') // a new press plays again
    await expect.poll(() => starts(page)).toBe(2)
  })
}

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
  await holdPress(page, button, async () => {
    await expect.poll(() => starts(page)).toBe(1)
    await page.clock.setFixedTime(NOW + 45 * MINUTE) // while it is playing
    await expect.poll(() => isSilent(page)).toBe(true)
    await expect.poll(() => newest(page)).toBe(NOW + 45 * MINUTE)
    expect(await button.boundingBox()).toEqual(before)
  })
  await expect.poll(async () => (await events(page)).map(event => event.answer)).toEqual(['got'])
})

test('leaving stops the sound; a word of joined syllables says so', async ({ context, page }) => {
  await context.addInitScript(() => localStorage.setItem('huiyi.voice', 'zm_010')) // a choice kept from when there were two voices
  const asked = await audio(context)
  await start(context, page)
  await page.goto('/#/word/学生')
  await expect(play(page).first()).toBeVisible()
  await settle(page)
  await expect(page.getByText(/one by one/)).toHaveCount(0)
  await play(page).click()
  await expect.poll(() => starts(page)).toBe(1)
  await page.goto('/#/word/学校')
  await expect.poll(() => isSilent(page)).toBe(true)
  await expect(page.getByText('Syllables recorded one by one, not natural speech.')).toBeVisible()
  expect(asked).toEqual([`clips/${STUDENT}.mp3`])
})

test('another Play stops the first clip, and a hidden page goes silent', async ({ context, page }) => {
  await audio(context)
  await start(context, page)
  await mark(page, '学', { 学生: 'use', 学校: 'use' })
  await page.goto('/#/known')
  await expect(play(page).first()).toBeVisible()
  await settle(page)
  const button = (word: string) => page.getByRole('button', { name: `Play ${word}`, exact: true })
  const sounding = () => page.evaluate(() => (window as unknown as { players: HTMLAudioElement[] }).players.filter(each => !each.paused).map(each => each.src.split('/').pop()))
  await button('学生').click()
  await expect.poll(() => starts(page)).toBe(1)
  await button('学校').click()
  await expect.poll(() => starts(page)).toBe(2)
  expect(await sounding()).toEqual([`${SCHOOL}.mp3`])
  await expect(button('学生')).not.toHaveAttribute('data-playing')
  await expect(page.getByText('Syllables recorded one by one, not natural speech.'), 'a row has no room for the note').toBeVisible()

  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  expect(await sounding()).toEqual([])
  await expect(page.locator('[data-playing]')).toHaveCount(0)
})

test('a slow clip says that it is loading, and stops saying so when it plays, fails or is left', async ({ context, page }) => {
  let arrive!: (isThere: boolean) => void
  await audio(context, { answer: () => new Promise<boolean>(resolve => { arrive = resolve }) })
  await start(context, page)
  await page.goto('/#/word/学生')
  await expect(play(page).first()).toBeVisible()
  await settle(page)
  const loading = page.getByText('Loading the audio.')
  await play(page).click()
  await expect(loading).toBeVisible()
  arrive(true)
  await expect.poll(() => starts(page)).toBe(1)
  await expect(loading).toHaveCount(0)

  await page.goto('/#/word/学校')
  await expect(play(page).first()).toBeVisible()
  await settle(page)
  await play(page).click()
  await expect(loading).toBeVisible()
  arrive(false)
  await expect(page.getByText('Audio is unavailable.')).toBeVisible()
  await expect(loading).toHaveCount(0)
  await expect(page.getByText('Audio is unavailable.')).toHaveCount(0, { timeout: 6000 }) // four seconds, then it goes
})

test('Home asks for the list of clips after its own data; a word opened by its address has Play from the start', async ({ context, page }) => {
  await audio(context)
  const holds: Record<string, () => void> = {}
  const asked: string[] = []
  for (const name of ['lesson_words.json', 'manifest.json']) {
    const held = new Promise<void>(resolve => { holds[name] = resolve })
    await context.route(`**/${name}`, async route => { asked.push(name); await held; await route.fallback() })
  }
  await context.clock.setFixedTime(NOW)
  await page.goto('/')
  await expect.poll(() => asked).toEqual(['lesson_words.json'])
  await page.waitForTimeout(300)
  expect(asked).toEqual(['lesson_words.json'])
  holds['lesson_words.json']()
  await expect(page.locator('.cta')).toBeVisible() // while the list is still held back

  await page.goto('/#/word/学生')
  await page.reload()
  await page.waitForTimeout(300)
  await expect(page.getByTestId('word-page')).toHaveCount(0)
  holds['manifest.json']()
  await expect(play(page)).toBeVisible()
})

test('each reading of 行 plays its own clip, by button or P, and counts as hearing that one alone', async ({ context, page }) => {
  const asked = await audio(context, { manifest: { version: 2, recorded: { '行 xing2': STUDENT, '行 hang2': SCHOOL }, joined: {} } })
  await start(context, page)
  await page.goto('/#/word/行')
  await expect(play(page).first()).toBeVisible()
  await settle(page)
  const heard = async (reading: string) => Math.max(...(await cueRecord(page)).filter(([key]) => key.endsWith(`行|${reading}`)).map(([, time]) => time))
  await page.clock.setFixedTime(NOW + 10 * MINUTE)
  await page.locator('[data-reading-row=hang2]').locator('..').getByTestId('play').first().click()
  await expect.poll(() => heard('hang2')).toBe(NOW + 10 * MINUTE)
  expect(await heard('xing2')).toBe(NOW)
  await page.keyboard.press('p')
  await expect.poll(() => heard('xing2')).toBe(NOW + 10 * MINUTE)
  expect(asked).toEqual([`clips/${SCHOOL}.mp3`, `clips/${STUDENT}.mp3`])
})

test('P plays on the entry of a word, and a list of clips that arrives late adds no button to an open page', async ({ context, page }) => {
  let arrive!: () => void
  const held = new Promise<void>(resolve => { arrive = resolve })
  const asked = await audio(context)
  await context.route('**/manifest.json', async route => { await held; await route.fallback() })
  await context.clock.setFixedTime(NOW)
  await page.goto('/')
  await expect(page.locator('.cta')).toBeVisible()
  await page.goto('/#/word/学生')
  await expect(page.getByTestId('word-page')).toBeVisible({ timeout: 4000 })
  await expect(play(page)).toHaveCount(0)
  arrive()
  await page.waitForTimeout(500)
  await expect(play(page)).toHaveCount(0)
  await page.goto('/#/about')
  await page.goto('/#/word/学生')
  await expect(play(page)).toBeVisible()
  await page.keyboard.press('p')
  await expect.poll(() => asked).toEqual([`clips/${STUDENT}.mp3`])
})

test('each listed word plays without opening it', async ({ context, page }) => {
  const asked = await audio(context)
  await start(context, page)
  await mark(page, '学', { 学生: 'use', 学校: 'use' })
  await page.goto('/#/known')
  await expect(play(page).first()).toBeVisible()
  await settle(page)
  const button = page.getByRole('button', { name: 'Play 学生', exact: true })
  const box = (await button.boundingBox())!
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
  await button.click()
  await expect.poll(() => starts(page)).toBe(1)
  await expect(page).toHaveURL(/#\/known$/)
  expect(asked).toEqual([`clips/${STUDENT}.mp3`])
})

for (const [name, manifest] of [['no manifest', null], ['a manifest of another version', { ...MANIFEST, version: 1 }], ['a file name that is not a hash', { ...MANIFEST, joined: { '学校 xue2 xiao4': '../x' } }]] as const) {
  test(`with ${name} there are no Play buttons, and nothing else changes`, async ({ context, page }) => {
    await audio(context, { manifest })
    await start(context, page)
    await openCard(page)
    await show(page)
    await expect(card(page).locator('.meaning').first()).toBeVisible()
    await expect(play(page)).toHaveCount(0)
    await page.goto('/#/word/学生')
    await expect(page.getByTestId('word-page')).toBeVisible()
    await expect(play(page)).toHaveCount(0)
    await expect(page.getByRole('alert')).toHaveCount(0)
  })
}
