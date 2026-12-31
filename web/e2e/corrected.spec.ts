// A learner who practiced 老婆 as lǎo pó, opening the app after it was
// corrected to lǎopo (curation/corrected_readings.tsv).
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { pressAndSettle } from './heard.ts'
import { KEY, savedEvents } from './saved.ts'

const START = Date.UTC(2026, 11, 20, 12)
const at = (days: number) => new Date(START + days * 864e5).toISOString()
const LAOPO = { word: '老婆', pinyin: 'lao3 po2' }

test('progress on a corrected word goes on, and the download keeps what was saved', async ({ context, page }) => {
  page.on('pageerror', error => { throw error })
  await context.clock.setFixedTime(START + 11 * 864e5)
  await context.addInitScript(([key, log]) => {
    if (location.protocol !== 'about:' && !localStorage.getItem('test.seeded')) {
      localStorage.setItem('test.seeded', '1')
      localStorage.setItem(key, log)
    }
  }, [KEY, JSON.stringify([
    { kind: 'lesson', lesson: 529, ...LAOPO, readings: ['婆|po2'], recognition: 'read_correct', at: at(0) },
    { kind: 'vocab', ...LAOPO, answer: 'known', at: at(0) },
    { kind: 'review', card: 'read', ...LAOPO, answer: 'got', first: false, at: at(3) },
  ])] as const)
  await page.goto('/')
  await expect(page.locator('#lessonsDone-count')).toContainText('1 of')
  await expect(page.locator('#wordsIntroduced-count')).toHaveText('1')

  // Due 7 days after its second right answer, and asked as a review, not taught again.
  await pressAndSettle(page.getByRole('button', { name: /Review only/ }))
  const card = page.getByTestId('read-card')
  await expect(card.locator('.word-ruby')).toHaveAttribute('data-word', '老婆')
  await card.getByRole('button', { name: 'Show answer', exact: true }).click()
  await expect(card.locator('.word-ruby rt')).toHaveText(['lǎo', 'po'])
  await expect(card.getByLabel('New word to me')).toHaveCount(0) // answered before
  await pressAndSettle(card.getByRole('button', { name: /^Got it/ }))
  await expect.poll(async () => (await savedEvents(page)).length).toBe(4)

  await page.goto('/#/')
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download progress' }).click()
  const file = JSON.parse(readFileSync((await (await waiting).path())!, 'utf-8')) as { events: { pinyin: string }[] }
  expect(file.events.map(event => event.pinyin).sort()).toEqual(['lao3 po2', 'lao3 po2', 'lao3 po2', 'lao3 po5'])
})
