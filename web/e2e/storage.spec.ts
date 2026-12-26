import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

const LESSON = '{"kind":"lesson","lesson":7,"word":"不","pinyin":"bu4","readings":["不|bu4"],"recognition":"not_yet","at":"2026-12-18T09:14:03.000Z"}'

const openWith = async (page: Page, text: string) => {
  await page.addInitScript((value) => localStorage.setItem('huiyi.events.v1', value), text)
  await page.goto('/')
}
const saved = (page: Page) => page.evaluate(() => localStorage.getItem('huiyi.events.v1'))

for (const [name, text] of [
  ['cut off', `[${LESSON},{"kind":"review","word":"不是`],
  ['valid JSON but not progress', '{"kind":"lesson","word":"不"}'],
]) {
  test(`damaged progress (${name}) can be downloaded exactly as stored, and is not changed`, async ({ page }) => {
    await openWith(page, text)
    await expect(page.getByRole('alert')).toContainText('could not be read')
    const downloading = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download this copy' }).click()
    const download = await downloading
    expect(download.suggestedFilename()).toBe('huiyi-progress-old-unreadable.txt')
    expect(readFileSync((await download.path())!, 'utf-8')).toBe(text)
    expect(await saved(page)).toBe(text)
    await expect(page.getByRole('button', { name: /^Start/ })).toHaveCount(0)
  })
}

test('opening the app moves saved progress and keeps the original text', async ({ page }) => {
  await openWith(page, `[${LESSON}]`)
  await expect(page.getByTestId('progress')).toContainText('Lessons done1 of')
  expect(await saved(page)).toMatch(/^{"moved":"[^"]+","log":/)
  expect(await saved(page)).toContain(`"log":[${LESSON}]}`)
})

test('blocked storage shows the error without an empty download', async ({ page }) => {
  await page.addInitScript(() => {
    const getItem = Storage.prototype.getItem
    Storage.prototype.getItem = function (key: string) {
      if (key === 'huiyi.events.v1') throw new DOMException('blocked', 'SecurityError')
      return getItem.call(this, key)
    }
  })
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('blocked')
  await expect(page.getByRole('button', { name: 'Download progress' })).toHaveCount(0)
})
