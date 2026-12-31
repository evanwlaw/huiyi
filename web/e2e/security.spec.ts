// The security headers a published build asks its host to send
// (scripts/headers.ts; docs/offline.md): everything the app does works under
// them with nothing refused, and what they forbid is refused. The rest of the
// browser tests run under the same headers (previewHeaders in
// scripts/offlineBuild.ts), but only these look for a refusal nothing depends on.
import { readFileSync } from 'node:fs'
import { expect, type BrowserContext, type Page } from '@playwright/test'
import { receive } from '../functions/api/feedback.ts'
import type { Report } from '../src/feedback/report.ts'
import { checkSite } from '../scripts/check-site.ts'
import { securityHeaders } from '../scripts/headers.ts'
import { pressAndSettle, settle } from './heard.ts'
import { savedEvents } from './saved.ts'
import { Site, builds, FIRST, makeBuilds, test } from './site.ts'

test.describe.configure({ timeout: 90_000 })
test.skip(!!process.env.VITE_HUIYI_FAMILIARITY_URL, 'The preview pack is not part of a published build.')
makeBuilds('one', 'two')

let site: Site
test.beforeEach(async () => {
  site = new Site()
  await site.start()
})
test.afterEach(() => site.stop())

/** Everything a page refuses because of the policy, and every warning or error in the console. */
async function watch(context: BrowserContext, page: Page): Promise<string[]> {
  const refused: string[] = []
  await context.exposeFunction('wasRefused', (text: string) => { refused.push(text) })
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      (window as unknown as { wasRefused(text: string): void }).wasRefused(`${event.effectiveDirective}: ${event.blockedURI}`)
    })
    // The page's inline script has run by then, and the app has not started.
    document.addEventListener('readystatechange', () => {
      if (document.readyState === 'interactive') (window as unknown as { early?: string }).early = document.documentElement.dataset.theme
    })
  })
  // WebKit asks for an icon the app does not have.
  context.on('console', (message) => { if (/^(error|warning)$/.test(message.type()) && !message.location().url.endsWith('/favicon.ico')) refused.push(`${message.type()}: ${message.text()} ${message.location().url}`) })
  page.on('pageerror', (error) => { refused.push(String(error)) })
  return refused
}
const version = (page: Page) => page.getByTestId('version')
async function ready(page: Page) {
  await page.goto(site.url + '/#/about')
  await expect(version(page)).toContainText('opens without a connection')
}
async function play(page: Page) {
  await page.goto(`${site.url}/#/word/学生`)
  await expect(page.getByTestId('play').first()).toBeVisible()
  await settle(page)
  await page.getByTestId('play').first().click()
  await expect(page.locator('[data-playing]')).toHaveCount(1)
}

test('every page, language and theme works with nothing refused', async ({ context, page }) => {
  const refused = await watch(context, page)
  for (const [language, theme] of [['en', 'light'], ['zh', 'dark'], ['zh-pinyin', 'dark']]) {
    await page.goto(site.url)
    await page.evaluate(([language, theme]) => {
      localStorage.setItem('huiyi.language', language)
      localStorage.setItem('huiyi.appearance', theme)
    }, [language, theme])
    await page.reload()
    await expect(page.locator('.cta')).toBeVisible()
    expect(await page.evaluate(() => (window as unknown as { early?: string }).early), 'the theme is set before the app starts').toBe(theme)
    for (const path of ['', 'about', 'sources', 'settings', 'search?q=学', `word/${FIRST}`, 'character/学', 'familiar', 'known', 'placement', 'import', 'progress/lessonsDone']) {
      await page.goto(`${site.url}/#/${path}`)
      await expect(page.locator('main')).not.toBeEmpty()
      await page.waitForTimeout(150)
    }
  }
  await page.goto(site.url)
  await expect(page.locator('.cta')).toBeVisible()
  // Its own styles, fonts and pictures are really there.
  expect(await page.evaluate(async () => {
    const art = new Image()
    art.src = /url\("([^"]+)"\)/.exec(getComputedStyle(document.querySelector('.welcome-art')!).backgroundImage)![1]
    await art.decode()
    const fonts = await Promise.all([...document.fonts].map((font) => font.load()))
    return art.naturalWidth > 0 && fonts.length > 0
  })).toBe(true)
  expect(refused).toEqual([])
})

test('a lesson, audio, feedback, download, import, an update and opening offline work with nothing refused', async ({ context, page }) => {
  const stored: Report[] = []
  const sentWith: (string | null)[][] = []
  site.receive = (request) => {
    sentWith.push([request.headers.get('cookie'), request.headers.get('referer')])
    return receive(request, { add: async (_key, _day, report) => !!stored.push(report) }, Date.now())
  }
  const refused = await watch(context, page)
  await page.clock.install({ time: Date.UTC(2026, 11, 20, 12) })
  await ready(page)
  await page.goto(site.url + '/#/')
  await pressAndSettle(page.locator('.cta'))
  await page.getByRole('button', { name: 'Not yet', exact: true }).click()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect.poll(async () => (await savedEvents(page)).length).toBeGreaterThan(0)
  await pressAndSettle(page.locator('.session-end'))
  await play(page)

  // The receiver takes a report only with the app's own address as its origin: the referrer policy must not hide it.
  await page.evaluate(async () => {
    document.cookie = 'who=me'
    await fetch('/api/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'other', page: 'about', language: 'en', version: '1.0.0' }) }) // an ordinary request does carry it
  })
  await page.locator('.feedback-link').click()
  await settle(page)
  await page.getByTestId('feedback').getByLabel('Something else', { exact: true }).check()
  await page.getByTestId('feedback').locator('.button.primary').click()
  await expect(page.getByTestId('feedback').getByRole('status')).toHaveText('Sent. Thank you.')
  expect(stored).toHaveLength(2)
  expect(sentWith).toEqual([['who=me', null], [null, null]])
  await page.getByTestId('feedback').locator('.icon-button').click()
  await settle(page)

  await page.goto(site.url + '/#/')
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download progress' }).click()
  const saved = readFileSync((await (await waiting).path())!, 'utf-8')
  expect(saved).toContain('"lesson"')
  const elsewhere = new Site() // another address: a browser without progress
  await elsewhere.start()
  const empty = await context.newPage()
  await empty.goto(elsewhere.url + '/#/import')
  await empty.locator('input[type=file]').setInputFiles({ name: 'huiyi-progress.json', mimeType: 'application/json', buffer: Buffer.from(saved) })
  await settle(empty)
  await empty.getByRole('button', { name: 'Import', exact: true }).click()
  await expect.poll(async () => (await savedEvents(empty)).length).toBe((await savedEvents(page)).length)
  await empty.close()
  await elsewhere.stop()

  site.folder = builds.two
  await page.goto(site.url + '/#/about')
  await page.clock.fastForward(11 * 60_000)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).filter((name) => name.startsWith('huiyi-app-')).length)).toBe(2)
  await page.waitForTimeout(500)
  await site.stop()
  await page.reload()
  await expect(version(page)).toContainText('bbbbbbb')
  await expect(version(page)).toContainText('opens without a connection')
  await play(page)
  expect(refused).toEqual([])
})

test('what the headers forbid is refused, online and offline', async ({ page }) => {
  await ready(page)
  await page.reload() // from now on the copy on the device answers
  for (const isOnline of [true, false]) {
    if (!isOnline) {
      await site.stop()
      await page.reload()
      await expect(version(page)).toBeVisible()
    }
    const found = await page.evaluate(async () => {
      const refused: string[] = []
      document.addEventListener('securitypolicyviolation', ({ effectiveDirective }) => refused.push(effectiveDirective))
      const state = window as unknown as { hasRun?: boolean }
      const script = document.createElement('script')
      script.textContent = 'window.hasRun = true'
      document.body.append(script)
      const sent = await fetch('https://other.invalid/steal', { mode: 'no-cors' }).then(() => 'sent', () => 'not sent')
      const image = new Image()
      image.src = 'https://other.invalid/steal.png'
      await new Promise((resolve) => setTimeout(resolve, 300))
      const { headers } = await fetch('/')
      return { hasRun: !!state.hasRun, sent, refused: refused.sort(), policy: headers.get('content-security-policy'), camera: headers.get('permissions-policy') }
    })
    expect(found).toMatchObject({ hasRun: false, sent: 'not sent', refused: ['connect-src', 'img-src', 'script-src-elem'] })
    expect(found.policy).toContain("default-src 'none'")
    expect(found.camera).toContain('camera=()')
  }
})

test('another site cannot show the app inside its own page', async ({ page }) => {
  const other = new Site()
  other.changeHeaders = () => ''
  await other.start()
  const app = page.frameLocator('iframe').locator('.site-footer')
  for (const isAllowed of [true, false]) { // it would work without the header
    await site.stop()
    site = new Site() // another address: no copy from the policy before
    if (isAllowed) site.changeHeaders = (file) => file.replace("; frame-ancestors 'none'", '')
    await site.start()
    other.broken.set('index.html', { body: `<iframe src="${site.url}/"></iframe>` })
    await page.goto(other.url)
    await page.waitForTimeout(isAllowed ? 0 : 1500)
    await expect(app).toHaveCount(isAllowed ? 1 : 0)
  }
  await other.stop()
})

test('the watch above notices a policy that is too strict', async ({ context, page }) => {
  const refused = await watch(context, page)
  for (const [from, to, seen] of [[/ 'sha256-[^']+'/, '', /script-src/], ["font-src 'self'", "font-src 'none'", /font-src/], ["media-src 'self'", "media-src 'none'", /media-src/]] as const) {
    await site.stop()
    site = new Site() // another address: no copy from the policy before
    site.changeHeaders = (file) => file.replace(from, to)
    await site.start()
    refused.length = 0
    await page.goto(`${site.url}/#/word/学生`)
    await expect(page.getByTestId('play').first()).toBeVisible() // its pause for a second tap begins now
    await settle(page)
    await page.evaluate(() => { for (const font of document.fonts) void font.load().catch(() => {}) })
    await page.getByTestId('play').first().click()
    await expect.poll(() => refused.join('\n')).toMatch(seen)
  }
})

test('check-site names each security header that is missing or different', async () => {
  expect(await checkSite(site.url, builds.one)).toEqual([])
  expect(await checkSite(site.url)).toEqual([])
  const names = Object.keys(securityHeaders(''))
  expect(names).toHaveLength(4)
  for (const name of names) {
    site.changeHeaders = (file) => file.replace(new RegExp(`^  ${name}: .*\n`, 'm'), '')
    for (const folder of [builds.one, undefined]) {
      const problems = await checkSite(site.url, folder)
      expect(problems).toEqual([expect.stringMatching(new RegExp(`^${name} is missing.*the page included$`))])
    }
  }
  site.changeHeaders = (file) => file.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'")
  expect((await checkSite(site.url)).join('\n')).toContain("'unsafe-inline'")
})
