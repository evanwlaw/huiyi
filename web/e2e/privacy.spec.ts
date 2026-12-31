// The privacy page: who runs HUIYI, how to reach them, and where it is offered.
import { expect, test } from '@playwright/test'
import { settle } from './heard.ts'

test('every page links to it, and it says who to write to and how long feedback is kept', async ({ context, page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/#/word/银行')
  await page.locator('.site-footer').getByRole('link', { name: 'Privacy' }).click()
  await expect(page).toHaveURL(/#\/privacy$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy')
  const text = page.locator('.prose')
  await expect(text).toContainText('Evan Law')
  await expect(text.getByRole('link', { name: 'info@projecthui.com' })).toHaveAttribute('href', 'mailto:info@projecthui.com')
  await expect(text).toContainText('Cloudflare handles your IP address')
  await expect(text).toContainText('deleted after 12 months')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(await context.cookies()).toEqual([]) // as the page says
})

test('from the feedback form it opens in another tab, and the comment stays', async ({ context, page }) => {
  await page.goto('/#/about')
  await page.locator('.footer-links .feedback-link').click()
  await settle(page)
  const form = page.getByTestId('feedback')
  await form.locator('textarea').fill('Should be háng')
  const opened = context.waitForEvent('page')
  await form.getByRole('link', { name: 'Privacy' }).click()
  await expect((await opened).getByRole('heading', { level: 1 })).toHaveText('Privacy')
  await expect(form.locator('textarea')).toHaveValue('Should be háng')
})
