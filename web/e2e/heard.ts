// A learner for the words-known-by-ear tests: a fixed clock and, when asked,
// a silent test clip in place of the audio folder.
import { expect, type BrowserContext, type Page } from '@playwright/test'
import { PAUSE_MS } from '../src/careful.ts'
import { existsSync } from 'node:fs'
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
/** Starts or resumes reading known words with a pointer, and waits until a press counts again. */
export async function pressHeard(page: Page) {
  await heardButton(page).click()
  await page.waitForTimeout(PAUSE_MS + 50)
}
/** Longer than careful.ts's double-tap pause: a press a learner means. */
export const settle = (page: Page) => page.waitForTimeout(700)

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
function silence(seconds: number) {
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

export const MANIFEST = {
  version: 1,
  voices: [{ id: 'one', label: 'female' }, { id: 'two', label: 'male' }],
  clips: [
    { word: '学生', pinyin: 'xue2 sheng5', files: { one: 'one/aaaa.mp3', two: 'two/bbbb.mp3' } },
    { word: '学校', pinyin: 'xue2 xiao4', files: { one: 'one/cccc.mp3' } },
  ],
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

/** Whether the data this run was built from has audio clips: without them the app never asks for any. */
export const HAS_CLIPS = existsSync(join(process.env.HUIYI_DATA ?? '../data/build/mvp', 'audio/manifest.json'))
