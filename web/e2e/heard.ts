// A learner for the words-known-by-ear tests: a fixed clock and, when asked,
// a silent test clip in place of the audio folder.
import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test'
import { PAUSE_MS } from '../src/careful.ts'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { savedEvents } from './saved.ts'

export const NOW = Date.UTC(2026, 11, 20, 12)
export const MINUTE = 6e4
export const DAY = 864e5

export const card = (page: Page) => page.locator('article.card:visible')
export const show = (page: Page) => page.getByRole('button', { name: 'Show answer', exact: true }).click()
export const got = (page: Page) => page.getByRole('button', { name: /^Got it/ }).click()
export const heardButton = (page: Page) => page.locator('.heard-action')
export const events = (page: Page) => savedEvents(page)
/**
 * Waits until a press counts again after what is on screen appeared. The page
 * itself measures the wait: its timers run in order, so the app's pause ends first.
 */
export const settle = (page: Page) => page.evaluate(wait => new Promise<void>(done => { setTimeout(done, wait) }), PAUSE_MS + 50)
/** Starts or resumes reading known words with a pointer, and waits until a press counts again. */
export async function pressHeard(page: Page) {
  await heardButton(page).click()
  await settle(page)
}
/** Presses what leaves or returns to a session, then waits until a press counts again. */
export async function pressAndSettle(button: Locator, press: 'click' | 'tap' = 'click') {
  await button[press]()
  await settle(button.page())
}
/**
 * Two presses that the page sees 150 ms apart, however slow the machine is:
 * its timers stand still while the first press takes effect. Ends when a
 * press counts again.
 */
export async function twoTaps(page: Page, first: () => Promise<void>, second: () => Promise<void>) {
  const now = await page.evaluate(() => Date.now())
  await page.clock.pauseAt(now)
  await first()
  await page.clock.runFor(150)
  await second()
  await page.clock.runFor(PAUSE_MS)
  await page.clock.resume()
  await page.clock.setFixedTime(now)
}
/** A double tap on `first`, whose second press lands on `second`, wherever the first left the learner. */
export const doubleTap = (page: Page, first: Locator, second: Locator) => twoTaps(page, async () => {
  await first.click()
  await expect(second).toBeVisible()
}, async () => {
  const box = (await second.boundingBox())!
  expect(box.y + box.height, 'on screen, so that a tap can reach it').toBeLessThan(page.viewportSize()!.height)
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { clickCount: 2 })
})

/**
 * Presses the middle of `target`, holds and lets go. What was pressed may
 * move or be made anew meanwhile; like a browser, this clicks only what was
 * under the pointer at both moments.
 *
 * In WebKit the events are made in the page. When something else on the Mac
 * disturbs its hidden window, for a second or so WebKit gives a mouse press
 * another place than the one Playwright sent: 235, 801 became 261, 961, or NaN.
 */
export async function holdPress(page: Page, target: Locator, hold: () => Promise<void> = () => page.waitForTimeout(80)) {
  const box = (await target.boundingBox())!
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  if (page.context().browser()!.browserType().name() !== 'webkit') {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await hold()
    return page.mouse.up()
  }
  const event = { bubbles: true, cancelable: true, composed: true, detail: 1, clientX: x, clientY: y }
  const pressed = await page.evaluateHandle(event => {
    const element = document.elementFromPoint(event.clientX, event.clientY)!
    const isAllowed = element.dispatchEvent(new MouseEvent('mousedown', { ...event, view: window, buttons: 1 }))
    // Safari focuses no button or link, but what holds it if that can take the focus.
    if (isAllowed) element.closest<HTMLElement>('[tabindex]')?.focus({ preventScroll: true })
    return element
  }, event)
  await hold()
  await pressed.evaluate((pressed, event) => {
    const released = document.elementFromPoint(event.clientX, event.clientY)!
    released.dispatchEvent(new MouseEvent('mouseup', { ...event, view: window }))
    let both: Element | null = pressed.isConnected ? pressed : null
    while (both && !both.contains(released)) both = both.parentElement
    both?.dispatchEvent(new MouseEvent('click', { ...event, view: window }))
  }, event)
}

export async function start(context: BrowserContext, page: Page) {
  page.on('pageerror', error => { throw error })
  await context.clock.setFixedTime(NOW)
  await page.goto('/')
  await expect(page.locator('.cta')).toBeVisible()
}

export async function later(page: Page, time: number) {
  await page.clock.setFixedTime(time)
  await page.goto('/#/about')
  await page.reload()
  await page.goto('/#/')
}

/** A silent mono 8 kHz, 16-bit WAV. Browsers read the content, not the .mp3 in the name. */
export function silence(seconds: number) {
  const size = Math.round(8000 * seconds) * 2
  const wav = new DataView(new ArrayBuffer(44 + size))
  const text = (at: number, value: string) => Array.from(value).forEach((character, index) => wav.setUint8(at + index, character.charCodeAt(0)))
  text(0, 'RIFF')
  wav.setUint32(4, 36 + size, true)
  text(8, 'WAVEfmt ')
  for (const [at, value] of [[16, 16], [24, 8000], [28, 16000]]) wav.setUint32(at, value, true)
  for (const [at, value] of [[20, 1], [22, 1], [32, 2], [34, 16]]) wav.setUint16(at, value, true)
  text(36, 'data')
  wav.setUint32(40, size, true)
  return Buffer.from(wav.buffer)
}

/** The test clips' file names. */
export const STUDENT = 'aaaaaaaaaaaa'
export const SCHOOL = 'cccccccccccc'
export const MANIFEST = {
  version: 2,
  recorded: { '学生 xue2 sheng5': STUDENT },
  joined: { '学校 xue2 xiao4': SCHOOL },
}

/**
 * Serves the test manifest and clips. Returns the clip files asked for.
 * `answer` may hold a request back or fail it.
 */
export async function audio(context: BrowserContext, { manifest = MANIFEST as unknown, seconds = 30, answer = undefined as undefined | (() => Promise<boolean>) } = {}) {
  const asked: string[] = []
  await context.route('**/audio/**', async route => {
    const path = route.request().url().split('/audio/')[1]
    if (path === 'manifest.json') return route.fulfill(manifest === null ? { status: 404 } : { json: manifest })
    asked.push(path)
    if (answer && !(await answer())) return route.fulfill({ status: 404 })
    await route.fulfill({ body: silence(seconds), contentType: 'audio/wav' }).catch(() => {}) // the app gave up on it
  })
  // The app's audio element is never in the page: keep hold of it, and count real starts.
  await context.addInitScript(() => {
    const Real = window.Audio
    const state = window as unknown as { players: HTMLAudioElement[]; starts: number }
    state.players = []
    state.starts = 0
    window.Audio = function () {
      const element = new Real()
      element.addEventListener('playing', () => state.starts++)
      state.players.push(element)
      return element
    } as unknown as typeof Audio
  })
  return asked
}

export const starts = (page: Page) => page.evaluate(() => (window as unknown as { starts: number }).starts)
export const isSilent = (page: Page) =>
  page.evaluate(() => (window as unknown as { players: HTMLAudioElement[] }).players.every(each => each.paused))

/** The words of the data this run was built from. */
export const lessonWords = (): { simplified: string; display: string; meaning: string }[] =>
  JSON.parse(readFileSync(join(process.env.HUIYI_DATA ?? '../data/build/mvp', 'lesson_words.json'), 'utf-8'))

/** Whether the data this run was built from has audio clips: without them the app never asks for any. */
export const HAS_CLIPS = existsSync(join(process.env.HUIYI_DATA ?? '../data/build/mvp', 'audio/manifest.json'))
