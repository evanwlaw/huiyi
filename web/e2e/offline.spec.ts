// Opening without a connection, and moving to a new version, on real builds (site.ts).
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { SCHOOL, STUDENT, pressAndSettle } from './heard.ts'
import { failSaves, savedEvents } from './saved.ts'
import { checkSite } from '../scripts/check-site.ts'
import { build, Site, builds, FIRST, makeBuilds, test } from './site.ts'

test.describe.configure({ timeout: 40_000 })
test.skip(!!process.env.VITE_HUIYI_FAMILIARITY_URL, 'The preview pack is not part of the copy on the device.')

makeBuilds('one', 'two', 'three', 'off')
let site: Site
test.beforeEach(async () => {
  site = new Site()
  await site.start()
})
test.afterEach(() => site.stop())

const version = (page: Page) => page.getByTestId('version')
const bar = (page: Page) => page.getByTestId('update')
/** How many complete copies of the app are on the device. */
const kept = (page: Page) => page.evaluate(async () => {
  const copies = (await caches.keys()).filter((name) => name.startsWith('huiyi-app-'))
  const done = await Promise.all(copies.map(async (name) => !!(await (await caches.open(name)).match('https://huiyi.invalid/complete'))))
  return done.filter(Boolean).length
})

/** Opens version one and waits until it is on the device. */
async function visit(page: Page) {
  page.on('pageerror', (error) => { throw error })
  await page.clock.install({ time: Date.UTC(2026, 11, 20, 12) })
  await page.goto(site.url + '/#/about')
  await expect(version(page)).toContainText('aaaaaaa')
  await expect(version(page)).toContainText('opens without a connection')
}
/** Coming back to the tab after a while, which looks for a new version. */
async function comeBack(page: Page) {
  await page.clock.fastForward(11 * 60_000)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
}
/** Hides or shows the tab, as far as the page can tell. */
const setHidden = (page: Page, isHidden: boolean) => page.evaluate((isHidden) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (isHidden ? 'hidden' : 'visible') })
  document.dispatchEvent(new Event('visibilitychange'))
}, isHidden)
/** Whether the page is still the one marked, not a reloaded one. */
const mark = (page: Page) => page.evaluate(() => {
  const state = window as unknown as { marked?: boolean; isTold?: boolean }
  state.marked = true
  navigator.serviceWorker.addEventListener('message', () => setTimeout(() => { state.isTold = true }, 100))
})
/** Whether the marked page has heard of a newer version, and had time to act on it. */
const isTold = (page: Page) => page.evaluate(() => !!(window as unknown as { isTold?: boolean }).isTold)
const isMarked = (page: Page) => page.evaluate(() => !!(window as unknown as { marked?: boolean }).marked)

async function expectWhole(page: Page, commit: string, meaning: string) {
  await page.goto(site.url + '/#/about')
  await expect(version(page)).toContainText(commit)
  await page.goto(`${site.url}/#/word/${FIRST}`)
  await expect(page.getByTestId('word-page')).toContainText(meaning)
}
/** Answers the open lesson "Not yet"; the answer is saved. */
async function answer(page: Page) {
  const before = (await savedEvents(page)).length
  await page.getByRole('button', { name: 'Not yet', exact: true }).click()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect.poll(async () => (await savedEvents(page)).length).toBeGreaterThan(before)
}

test('after one visit everything works without a connection, also after a reload, and answers stay', async ({ page }) => {
  await visit(page)
  await site.stop()
  await page.reload()
  await expectWhole(page, 'aaaaaaa', 'meaning one')
  await page.goto(site.url + '/#/')
  await pressAndSettle(page.locator('.cta'))
  await answer(page)
  const saved = await savedEvents(page)
  await page.reload()
  await expect(page.locator('.cta')).toBeVisible()
  await page.goto(site.url + '/#/progress/lessonsDone')
  await expect(page.locator('main')).toContainText(FIRST)
  expect(await savedEvents(page)).toEqual(saved)
  await page.goto(site.url + '/#/sources')
  for (const file of ['LICENSE', 'GPL-3.0.txt']) expect(await page.evaluate(async (file) => (await fetch('/' + file)).status, file)).toBe(200)
})

test('feedback is never answered from the device', async ({ page }) => {
  await visit(page)
  const post = () => page.evaluate(() => fetch('/api/feedback', { method: 'POST', body: '{}' }).then((response) => response.status, () => 'not sent'))
  const get = () => page.evaluate(() => fetch('/api/feedback').then((response) => response.status, () => 'not sent'))
  expect([await post(), await get()]).toEqual([201, 201])
  await site.stop()
  expect([await post(), await get()]).toEqual(['not sent', 'not sent'])
})

test('a new version waits for the open card, is offered afterwards, and brings its own data', async ({ page }) => {
  await visit(page)
  await page.goto(site.url + '/#/')
  await pressAndSettle(page.locator('.cta'))
  await mark(page)
  site.folder = builds.two
  await comeBack(page)
  await expect.poll(() => isTold(page)).toBe(true)
  await setHidden(page, true)
  await setHidden(page, false)
  await page.waitForTimeout(500)
  expect(await isMarked(page)).toBe(true)
  await expect(bar(page)).toHaveCount(0)
  await answer(page) // the card is still there, and still saves
  const saved = await savedEvents(page)
  // What the old page may still ask for is the old version's, though the server no longer has it.
  const own = readdirSync(join(builds.one, 'data'))[0]
  expect(existsSync(join(builds.two, 'data', own))).toBe(false)
  expect(await page.evaluate(async (path) => (await fetch(path, { cache: 'no-store' })).status, `/data/${own}/lesson_words.json`)).toBe(200)

  await expect(bar(page)).toHaveCount(0)
  await pressAndSettle(page.locator('.session-end'))
  await page.goto(site.url + '/#/about')
  await expect(version(page)).toContainText('aaaaaaa')
  expect(await isMarked(page)).toBe(true)
  await site.stop() // it is already on the device
  await bar(page).getByRole('button', { name: 'Update' }).click()
  await expect(version(page)).toContainText('bbbbbbb')
  await expect(bar(page)).toHaveCount(0)
  await expectWhole(page, 'bbbbbbb', 'meaning two')
  expect(await savedEvents(page)).toEqual(saved)
})

test('a tab that is never closed moves to the new version by itself, while hidden and with nothing open', async ({ page }) => {
  await visit(page)
  await mark(page)
  site.folder = builds.two
  await comeBack(page)
  await expect.poll(() => isTold(page)).toBe(true)
  expect(await isMarked(page)).toBe(true) // not while someone may be reading
  await setHidden(page, true)
  await expect(version(page)).toContainText('bbbbbbb')
  await expectWhole(page, 'bbbbbbb', 'meaning two')
})

for (const [how, change] of Object.entries({
  'a file that is missing': { status: 404 },
  'the app’s page in place of a file': { body: '<!doctype html><title>HUIYI</title>' },
})) {
  test(`an update with ${how} is not used; the last version stays, and the next try finishes it`, async ({ page }) => {
    await visit(page)
    const path = `data/${readdirSync(join(builds.two, 'data'))[0]}/lesson_words.json`
    site.folder = builds.two
    site.broken.set(path, change)
    site.asked = []
    await comeBack(page)
    await expect.poll(() => site.asked).toContain(path)
    await page.waitForTimeout(2000)
    await site.stop()
    await page.reload()
    await expectWhole(page, 'aaaaaaa', 'meaning one')
    await expect(bar(page)).toHaveCount(0)

    await site.start()
    site.broken.clear()
    site.asked = []
    await comeBack(page)
    await expect.poll(() => kept(page)).toBe(2)
    expect(site.asked).toContain(path)
    expect(site.asked.filter((each) => each.endsWith('.js') && each !== 'sw.js')).toEqual([]) // already here from the first try
    await page.reload()
    await expectWhole(page, 'bbbbbbb', 'meaning two')
  })
}

test('a page the host has put a script into: online only, said so, and found by check-site', async ({ page }) => {
  expect(await checkSite(site.url, builds.one)).toEqual([])
  const changed = readFileSync(join(builds.one, 'index.html'), 'utf-8').replace('</body>', '<script defer src="/beacon.js"></script></body>')
  site.broken.set('index.html', { body: changed })
  const problems = await checkSite(site.url, builds.one)
  expect(problems).toHaveLength(2) // as a browser and as the service worker asks
  for (const problem of problems) expect(problem).toContain('changed on the way')

  await page.goto(site.url)
  await expect.poll(() => site.asked.filter((path) => path === 'index.html').length).toBeGreaterThan(3) // the worker asked too
  await page.waitForTimeout(1500)
  await pressAndSettle(page.locator('.cta'))
  await answer(page)
  await pressAndSettle(page.locator('.session-end'))
  await page.reload()
  await page.goto(site.url + '/#/about')
  await expect(version(page)).toContainText('needs a connection')
  await page.waitForTimeout(1500)
  await expect(version(page)).toContainText('needs a connection')
  expect(await kept(page)).toBe(0)
})

test('check-site names a missing file, a wrong file, a home page for missing files and another build', async () => {
  const [data] = readdirSync(join(builds.one, 'data'))
  site.broken.set('LICENSE', { status: 404 })
  site.broken.set(`data/${data}/lessons.json`, { body: '[]' })
  const problems = (await checkSite(site.url, builds.two)).join('\n')
  expect(problems).toContain('/LICENSE: status 404')
  expect(problems).toContain(`/data/${data}/lessons.json: not the file that was built`)
  expect(problems).toContain('/sw.js: not the one in')
  site.broken.set('assets/there-is-no-such-file.js', { status: 200 })
  expect(await checkSite(site.url)).toContainEqual(expect.stringContaining('answered with 200, not 404'))
})

test('check-site asks for every clip and says how many it compared', async () => {
  const notes: string[] = []
  expect(await checkSite(site.url, builds.one, { note: line => notes.push(line) })).toEqual([])
  expect(notes).toEqual(['Clips: 2 of 2 are there, 2 with the right size; the content of 2 was compared.'])
  site.broken.set(`audio/clips/${SCHOOL}.mp3`, { status: 404 })
  expect(await checkSite(site.url, builds.one)).toEqual([`/audio/clips/${SCHOOL}.mp3: status 404`])
  expect(await checkSite(site.url)).toEqual([`/audio/clips/${SCHOOL}.mp3: status 404`])
  site.broken.set(`audio/clips/${SCHOOL}.mp3`, { body: 'cut short' })
  expect(await checkSite(site.url, builds.one, { compared: 0 })).toEqual([`/audio/clips/${SCHOOL}.mp3: 9 bytes, not the 48044 that were built`])
  const built = readFileSync(join(builds.one, `audio/clips/${SCHOOL}.mp3`))
  site.broken.set(`audio/clips/${SCHOOL}.mp3`, { body: 'x'.repeat(built.length) }) // the right size, but other content
  expect(await checkSite(site.url, builds.one)).toEqual([`/audio/clips/${SCHOOL}.mp3: not the file that was built`])
})

test('a build with clips is refused if the license file does not credit them', () => {
  expect(() => build('uncredited', 'eeeeeee', 'meaning', {}, '')).toThrow(/does not credit audio-cmn.*data\/build\/LICENSE.*pipeline\.mvp/s)
})

const FULL = "Cache.prototype.put = () => Promise.reject(new DOMException('full', 'QuotaExceededError'));\n"
for (const [how, before] of Object.entries({
  'is full': FULL,
  'is refused': "caches.open = () => Promise.reject(new DOMException('no', 'SecurityError'));\n",
  'has little room': 'StorageManager.prototype.estimate = async () => ({ quota: 6e6, usage: 0 });\n',
})) {
  test(`when the device’s storage ${how}, the app works online and leaves nothing behind`, async ({ page }) => {
    site.before = before
    await page.goto(site.url)
    await expect.poll(() => site.asked).toContain('sw.js')
    await page.waitForTimeout(1500)
    expect(await page.evaluate(async () => (await caches.keys()).length)).toBe(0)
    await page.reload()
    await pressAndSettle(page.locator('.cta'))
    await answer(page)
    await page.keyboard.press('Escape')
    await page.goto(site.url + '/#/about')
    await expect(version(page)).toContainText('needs a connection')
  })
}

test('a copy the browser has thrown away is made again', async ({ page }) => {
  await visit(page)
  await page.evaluate(async () => { for (const name of await caches.keys()) await caches.delete(name) })
  await page.reload()
  await expect(version(page)).toContainText('opens without a connection')
  await site.stop()
  await page.reload()
  await expectWhole(page, 'aaaaaaa', 'meaning one')
})

test('an update that does not fit leaves the last version working', async ({ page }) => {
  await visit(page)
  site.folder = builds.two
  site.before = FULL
  site.asked = []
  await comeBack(page)
  await expect.poll(() => site.asked.length).toBeGreaterThan(1)
  await expect.poll(() => kept(page)).toBe(1)
  await site.stop()
  await page.reload()
  await expectWhole(page, 'aaaaaaa', 'meaning one')
})

test('a clip that was played plays again without a connection; the others were never fetched', async ({ page }) => {
  await visit(page)
  const play = async (word: string) => {
    await page.goto(`${site.url}/#/word/${word}`)
    await page.waitForTimeout(700)
    await page.clock.runFor(1000)
    await page.getByTestId('play').first().click()
  }
  const clips = () => page.evaluate(async () => (await (await caches.open('huiyi-clips')).keys()).map((request) => new URL(request.url).pathname))
  await play('学生')
  await expect.poll(clips).toEqual([`/audio/clips/${STUDENT}.mp3`])
  await site.stop()
  await page.reload()
  await play('学生')
  await expect(page.locator('[data-playing]')).toHaveCount(1)
  await play('学校')
  await expect(page.getByText('Audio is unavailable.')).toBeVisible()
  expect(site.asked.filter((path) => path.endsWith('.mp3') && !path.includes(STUDENT))).toEqual([])
})

test('a part of a clip is answered as one, though the host sends whole files: Safari plays nothing otherwise', async ({ page }) => {
  await visit(page)
  const answer = await page.evaluate(async (path) => {
    const response = await fetch(path, { headers: { Range: 'bytes=0-1' } })
    return [response.status, response.headers.get('content-range'), (await response.arrayBuffer()).byteLength]
  }, `/audio/clips/${SCHOOL}.mp3`)
  expect(answer).toEqual([206, 'bytes 0-1/48044', 2])
})

test('the build that switches it off clears every copy and keeps the progress', async ({ page }) => {
  await visit(page)
  await page.goto(site.url + '/#/')
  await pressAndSettle(page.locator('.cta'))
  await answer(page)
  const saved = await savedEvents(page)
  site.folder = builds.off
  await comeBack(page)
  await expect.poll(() => page.evaluate(async () => [(await caches.keys()).length, (await navigator.serviceWorker.getRegistrations()).length])).toEqual([0, 0])
  await page.reload()
  await expect(page.locator('.cta')).toBeVisible()
  await expectWhole(page, 'ccccccc', 'meaning off')
  expect(await savedEvents(page)).toEqual(saved)
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0)
})

test('a page left open when offline use is switched off stops saying that it opens without a connection', async ({ page }) => {
  await visit(page)
  await mark(page)
  site.folder = builds.off
  await comeBack(page)
  await expect(version(page)).toContainText('needs a connection')
  expect(await isMarked(page)).toBe(true)
  await expect(version(page)).toContainText('aaaaaaa')
})

test('a version published again is kept for the tab still open on it, not the copy made last', async ({ page }) => {
  await visit(page)
  /** The builds in these folders, by the names of their copies. */
  const copyOf = (...folders: string[]) => folders.map((folder) => 'huiyi-app-' + /name="huiyi-build" content="([^"]+)"/.exec(readFileSync(join(folder, 'index.html'), 'utf-8'))![1]).sort()
  const copies = () => page.evaluate(async () => (await caches.keys()).filter((name) => name.startsWith('huiyi-app-')).sort())
  const activeVersion = () => page.evaluate(() => new Promise<string>((resolve) => {
    navigator.serviceWorker.addEventListener('message', ({ data }) => resolve('huiyi-app-' + data.huiyi), { once: true })
    void navigator.serviceWorker.ready.then(({ active }) => active!.postMessage('version'))
  }))
  const publish = async (folder: string) => {
    site.folder = folder
    await comeBack(page)
    await expect.poll(activeVersion).toBe(copyOf(folder)[0])
  }
  await publish(builds.two)
  await publish(builds.one)
  await expect.poll(copies).toEqual(copyOf(builds.one, builds.two))
  await publish(builds.three)
  await expect.poll(copies).toEqual(copyOf(builds.one, builds.three))
})

test('after Shift+reload, which goes past the worker, About still says that it opens without a connection', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can be told to reload this way.')
  await visit(page)
  await (await page.context().newCDPSession(page)).send('Page.reload', { ignoreCache: true })
  await expect(version(page)).toContainText('aaaaaaa')
  expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull()
  await expect(version(page)).toContainText('opens without a connection')
})

test('a clip plays when the browser refuses the place where played clips are kept', async ({ page }) => {
  site.before = "{ const open = caches.open.bind(caches); caches.open = (name) => name === 'huiyi-clips' ? Promise.reject(new DOMException('no', 'SecurityError')) : open(name) }\n"
  await visit(page)
  await page.goto(`${site.url}/#/word/学生`)
  await page.waitForTimeout(700)
  await page.getByTestId('play').first().click()
  await expect(page.locator('[data-playing]')).toHaveCount(1)
  await page.waitForTimeout(500)
  await expect(page.getByText('Audio is unavailable.')).toHaveCount(0)
})

test('answers not saved yet: no update bar, and no reload while hidden, until they are saved', async ({ page }) => {
  await visit(page)
  await page.goto(site.url + '/#/')
  await pressAndSettle(page.locator('.cta'))
  await failSaves(page, true)
  await page.getByRole('button', { name: 'Not yet', exact: true }).click()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await pressAndSettle(page.locator('.session-end'))
  await expect(page.getByText('could not be saved', { exact: false })).toBeVisible()
  await page.goto(site.url + '/#/about')
  await mark(page)
  site.folder = builds.two
  await comeBack(page)
  await expect.poll(() => isTold(page)).toBe(true)
  await setHidden(page, true)
  await page.waitForTimeout(500)
  expect(await isMarked(page), 'a reload would lose the answers').toBe(true)
  await setHidden(page, false)
  await page.waitForTimeout(300)
  await expect(bar(page)).toHaveCount(0)

  await failSaves(page, false)
  await page.goto(site.url + '/#/')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect.poll(async () => (await savedEvents(page)).length).toBeGreaterThan(0)
  await expect(bar(page)).toBeVisible()
})

test('a Quick Check is not interrupted by an update; leaving it lets the update in', async ({ page }) => {
  await visit(page)
  await page.goto(site.url + '/#/placement')
  await page.getByRole('button', { name: 'Begin' }).click()
  await page.locator('.word-toggle').first().click()
  await mark(page)
  site.folder = builds.two
  await comeBack(page)
  await expect.poll(() => isTold(page)).toBe(true)
  await setHidden(page, true)
  await page.waitForTimeout(500)
  expect(await isMarked(page)).toBe(true)
  await setHidden(page, false)
  await expect(page.locator('.word-toggle.on')).toHaveCount(1)
  await page.goto(site.url + '/#/about')
  await setHidden(page, true)
  await expect(version(page)).toContainText('bbbbbbb')
})

test('the update bar does not appear in an open page by itself, only on the next page', async ({ page }) => {
  await visit(page)
  await mark(page)
  site.folder = builds.two
  await comeBack(page)
  await expect.poll(() => isTold(page)).toBe(true)
  await page.waitForTimeout(300)
  await expect(bar(page)).toHaveCount(0)
  await page.goto(site.url + '/#/settings')
  await expect(bar(page)).toBeVisible()
})
