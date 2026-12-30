// Without audio clips the app must not ask for them: a real server answers 404,
// which the browser reports as an error and can hold up the first screen.
import { expect, test } from '@playwright/test'
import { HAS_CLIPS } from './heard.ts'

test.skip(HAS_CLIPS, 'This build has clips: run with HUIYI_DATA set to data without audio/.')

test('a build without clips never asks for one', async ({ context, page }) => {
  const asked: string[] = []
  const errors: string[] = []
  page.on('request', request => { if (request.url().includes('/audio/')) asked.push(request.url()) })
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  // The preview server would answer 200 with the app's page instead.
  await context.route('**/audio/**', route => route.fulfill({ status: 404 }))
  await page.goto('/')
  await expect(page.locator('.cta')).toBeVisible()
  await page.goto('/#/settings')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()
  expect(asked).toEqual([])
  expect(errors).toEqual([])
})
