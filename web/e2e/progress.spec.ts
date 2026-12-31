// Where progress is saved, as a learner meets it: the move from the earlier
// storage and what can go wrong with it, choosing between two copies, undoing
// the move, skipping words, and importing files.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { pressAndSettle, twoTaps } from './heard.ts'
import { allowHanging, cueKeys, failSaves, KEY, savedEvents } from './saved.ts'

const DAY = 86_400_000
const START = Date.parse('2026-12-18T09:00:00')
const at = (day: number) => new Date(START + day * DAY).toISOString()
const LESSON = { kind: 'lesson', lesson: 7, word: '不', pinyin: 'bu4', readings: ['不|bu4'], recognition: 'read_correct', at: at(0) }
const READ = { kind: 'review', card: 'read', word: '不', pinyin: 'bu4', answer: 'got', first: false, at: at(7) }
const LOG = JSON.stringify([LESSON, READ])
const TEN_SECONDS = 15_000 // the limit for an unanswered request, and some

const entry = (page: Page) => page.evaluate((key) => localStorage.getItem(key), KEY)
const lessonsDone = (page: Page) => page.getByTestId('progress')

/** The app on a given day with the v1 log an earlier version left, once. */
async function openWith(page: Page, log: string | null, day = 8) {
  await page.clock.setFixedTime(new Date(START + day * DAY))
  await page.goto('/#/about') // not the app's data yet: only somewhere on the site
  await page.evaluate(([key, value]) => {
    if (value !== null) localStorage.setItem(key!, value!)
  }, [KEY, log])
  await allowHanging(page)
}
async function seed(page: Page, log: string | null, day = 8) {
  await page.route('**/*.js', (route) => route.abort()) // the app must not start before the log is there
  await openWith(page, log, day)
  await page.unroute('**/*.js')
  await page.goto('/')
  await page.reload()
}

/** Answers the one card waiting for review, 不: two events, the answer and that the word was known. */
async function review(page: Page) {
  await pressAndSettle(page.getByRole('button', { name: /Review only/ }))
  await page.getByRole('button', { name: 'Show answer', exact: true }).click()
  await pressAndSettle(page.getByRole('button', { name: /^Got it/ })) // the last grade
}

/** The build that undoes the move, in place of the app (playwright.config.ts). */
async function undoTheMove(page: Page, { project }: TestInfo) {
  const folder = /webkit|safari/.test(project.name) ? 'dist-e2e-webkit-old' : 'dist-e2e-old'
  expect(existsSync(folder)).toBe(true)
  await page.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url())
    const path = join(folder, pathname === '/' ? 'index.html' : pathname)
    return existsSync(path) ? route.fulfill({ path }) : route.continue()
  })
}

const chooseFile = (page: Page, text: string) => page.locator('input[type=file]').setInputFiles({ name: 'huiyi-progress.json', mimeType: 'application/json', buffer: Buffer.from(text) })

async function downloadFrom(page: Page, name: string): Promise<string> {
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name }).click()
  return readFileSync((await (await waiting).path())!, 'utf-8')
}

test('the first visit moves progress, keeps the original, and saves new answers in the new storage', async ({ page }) => {
  await seed(page, LOG, 25)
  await expect(lessonsDone(page)).toContainText('Lessons done1 of')
  await expect.poll(() => entry(page)).toContain('"moved"')
  expect(await entry(page)).toContain(`"log":${LOG}}`)
  await review(page)
  await expect.poll(async () => (await savedEvents(page)).length).toBe(4)
  await page.reload()
  await expect(lessonsDone(page)).toContainText('Lessons done1 of')
  expect((await savedEvents(page)).map(({ kind }) => kind)).toEqual(['lesson', 'review', 'review', 'vocab'])
})

test('after the move, storage that never answers shows an error, never the earlier progress; trying again brings back every answer', async ({ page }) => {
  await seed(page, LOG, 25)
  await review(page) // given after the move: the original does not have it
  await expect.poll(async () => (await savedEvents(page)).length).toBe(4)
  await page.evaluate(() => localStorage.setItem('test.hang', '1'))
  await page.reload()
  await expect(page.getByTestId('progress-problem')).toHaveAttribute('data-place', 'unreachable', { timeout: TEN_SECONDS })
  await expect(page.getByTestId('progress')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Start|Review only|Download/ })).toHaveCount(0)
  // Still not answering: the same error again.
  await page.getByRole('button', { name: 'Try again' }).click()
  await page.waitForTimeout(500)
  await expect(page.getByTestId('progress')).toHaveCount(0)
  await page.evaluate(() => localStorage.removeItem('test.hang'))
  await page.reload()
  await expect(lessonsDone(page)).toContainText('Lessons done1 of')
  expect(await savedEvents(page)).toHaveLength(4)
})

test('a move that cannot finish leaves practice on the earlier storage, says so, and is made on a later visit', async ({ page }) => {
  await seed(page, null, 25)
  await page.evaluate(([key, log]) => {
    localStorage.setItem(key!, log!)
    localStorage.setItem('test.hang', '1')
    indexedDB.deleteDatabase('huiyi')
  }, [KEY, LOG])
  await page.reload()
  await expect(lessonsDone(page)).toContainText('Lessons done1 of', { timeout: TEN_SECONDS })
  await expect(page.getByTestId('storage-note')).toContainText('still saved the earlier way')
  await expect(page.getByRole('link', { name: 'Import progress' })).toHaveCount(0) // needs the new storage
  await review(page)
  await expect.poll(async () => JSON.parse((await entry(page))!).length).toBe(4)
  await page.evaluate(() => localStorage.removeItem('test.hang'))
  await page.reload()
  await expect(page.getByTestId('storage-note')).toHaveCount(0)
  await expect.poll(async () => (await savedEvents(page)).length).toBe(4)
})

test('two copies that differ: the learner sees what each has, what choosing deletes, and gets a download of it', async ({ page }) => {
  await seed(page, LOG, 25)
  await review(page)
  await expect.poll(async () => (await savedEvents(page)).length).toBe(4)
  // The marker is gone and an earlier version saved a different answer.
  const other = JSON.stringify([LESSON, { ...READ, answer: 'missed' }])
  await page.evaluate(([key, log]) => localStorage.setItem(key!, log!), [KEY, other])
  await page.reload()
  const problem = page.getByTestId('progress-problem')
  await expect(problem).toContainText('Choose which progress to keep')
  await expect(page.getByTestId('copy-new')).toContainText('3 answers')
  await expect(page.getByTestId('copy-old')).toContainText('2 answers')
  await page.getByTestId('copy-old').getByRole('button', { name: 'Keep this copy' }).click()
  await expect(page.getByTestId('copy-confirm')).toContainText('2 answers exist only in the other copy')
  const lost = JSON.parse(await downloadFrom(page, 'Download the other copy'))
  expect(lost.events).toHaveLength(4)
  await page.getByRole('button', { name: 'Cancel' }).click()
  expect(await savedEvents(page)).toHaveLength(4) // nothing yet
  await page.getByTestId('copy-new').getByRole('button', { name: 'Keep this copy' }).click()
  await expect(page.getByTestId('copy-confirm')).toContainText('1 answer exists only in the other copy')
  await page.getByRole('button', { name: 'Keep this and delete the other' }).click()
  await expect(lessonsDone(page)).toContainText('Lessons done1 of')
  expect(await savedEvents(page)).toHaveLength(4)
  await page.reload()
  await expect(lessonsDone(page)).toContainText('Lessons done1 of')
})

test('the undo build writes every answer back, and the next build moves it again', async ({ page }, info) => {
  await seed(page, LOG, 25)
  await review(page)
  await expect.poll(async () => (await savedEvents(page)).length).toBe(4)
  await undoTheMove(page, info)
  await page.reload()
  await expect(lessonsDone(page)).toContainText('Lessons done1 of')
  await expect.poll(async () => (JSON.parse((await entry(page))!) as unknown[]).length).toBe(4)
  expect((JSON.parse((await entry(page))!) as object[]).slice(0, 2)).toEqual([LESSON, READ])
  await page.unroute('**/*')
  await page.reload()
  await expect.poll(() => entry(page)).toContain('"moved"')
  expect(await savedEvents(page)).toHaveLength(4)
})

test('after a skip, the undo build keeps using the new storage instead of dropping the skip', async ({ page }, info) => {
  await seed(page, LOG, 25)
  await page.goto('/#/word/不')
  await page.getByTestId('skip-word').click()
  await expect(page.getByTestId('skip-word')).toHaveText('Restore')
  await undoTheMove(page, info)
  await page.reload()
  await page.goto('/#/')
  await expect(page.getByTestId('storage-note')).toContainText('stays in the newer storage')
  await expect(page.getByRole('link', { name: 'Skipped words (1)' })).toBeVisible()
})

test('a skipped word is not asked, its reading is still taught, and it can be restored from the list with its date', async ({ page }) => {
  await seed(page, LOG, 25)
  await expect(page.locator('.today')).toContainText('review')
  const before = await page.locator('.today').textContent()
  await page.goto('/#/word/不')
  await expect(page.getByText('You will not be taught or asked it')).toBeVisible()
  await page.getByTestId('skip-word').click()
  await expect(page.getByTestId('word-page')).toContainText('Skipped')
  await page.goto('/#/')
  await expect(page.locator('.today')).not.toHaveText(before!)
  await page.getByRole('link', { name: 'Skipped words (1)' }).click()
  const list = page.getByTestId('skipped-words')
  await expect(list.locator('li')).toHaveCount(1)
  await list.getByRole('button', { name: 'Restore' }).click()
  await expect(list.locator('li')).toHaveCount(0)
  await page.goto('/#/')
  await expect(page.locator('.today')).toHaveText(before!)
  expect((await savedEvents(page)).map(({ kind }) => kind)).toEqual(['lesson', 'review', 'skip', 'restore'])
})

test('skipping the words selected skips no check, and a skipped 的 is taught as a reading only', async ({ page }) => {
  await seed(page, null, 0)
  await page.goto('/#/word/的')
  await page.getByTestId('skip-word').click()
  await expect(page.getByTestId('skip-word')).toHaveText('Restore')
  await page.goto('/#/')
  await expect(page.locator('.today')).toContainText('10 lessons')
  await pressAndSettle(page.getByRole('button', { name: /^Start/ }))
  const card = page.getByTestId('introduction-card')
  await expect(card).toContainText('You skipped 的, but other words use this reading.')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByTestId('lesson-card')).toBeVisible()
  await expect.poll(async () => (await savedEvents(page)).map(({ kind }) => kind)).toEqual(['skip', 'introduction'])

  await page.goto('/#/placement')
  const flow = page.getByTestId('placement')
  await flow.getByRole('button', { name: 'Begin' }).click()
  const words = [await flow.locator('.word-toggle').first().textContent(), await flow.locator('.word-toggle').nth(1).textContent()]
  await flow.locator('.word-toggle').first().click()
  await flow.locator('.word-toggle').nth(1).click()
  await flow.getByRole('button', { name: 'Next' }).click()
  await flow.getByRole('button', { name: /Stop tapping/ }).click()
  await expect(flow).toContainText('2 words selected')
  await flow.getByRole('button', { name: 'Skip selected words' }).click()
  await expect(flow).toContainText('2 words skipped')
  await flow.getByRole('link', { name: 'Skipped words' }).click()
  for (const word of words) await expect(page.getByTestId('skipped-words').getByRole('link', { name: word! }).first()).toBeVisible()
  await expect(page.getByTestId('resume-session')).toBeVisible() // practice goes on without them
})

test('a skip that cannot be saved says so and changes nothing', async ({ page }) => {
  await seed(page, LOG, 25)
  await page.goto('/#/word/不')
  await expect(page.getByTestId('skip-word')).toBeVisible()
  await failSaves(page, true)
  await page.getByTestId('skip-word').click()
  await expect(page.getByRole('alert')).toContainText('could not be saved')
  await failSaves(page, false)
  await expect(page.getByTestId('skip-word')).toHaveText('Skip this word')
  expect(await savedEvents(page)).toHaveLength(2)
})

test('answers that cannot be saved can be tried again without another answer', async ({ page }) => {
  await seed(page, LOG, 25)
  await expect(lessonsDone(page)).toContainText('Lessons done1 of')
  await failSaves(page, true)
  await review(page)
  await expect(page.getByRole('alert')).toContainText('could not be saved')
  const file = JSON.parse(await downloadFrom(page, 'Download progress'))
  expect(file.events).toHaveLength(4) // the answer waiting is in the download
  await failSaves(page, false)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(await savedEvents(page)).toHaveLength(4)
})

test('a download imports into another browser, adds nothing twice, and an old download is recognized', async ({ page, browser }) => {
  await seed(page, LOG, 25)
  await review(page)
  await expect.poll(async () => (await savedEvents(page)).length).toBe(4)
  await page.goto('/#/word/的')
  await page.getByTestId('skip-word').click()
  await expect(page.getByTestId('skip-word')).toHaveText('Restore')
  await page.goto('/#/')
  const file = await downloadFrom(page, 'Download progress')

  const context = await browser.newContext()
  const other = await context.newPage()
  await other.clock.setFixedTime(new Date(START + 25 * DAY))
  await other.goto(new URL('/', page.url()).href)
  await other.getByRole('link', { name: 'Import progress' }).click()
  await chooseFile(other, file)
  await expect(other.getByTestId('import-preview')).toHaveAttribute('data-relation', 'empty')
  await expect(other.getByTestId('import-answers')).toHaveText('3')
  expect(await savedEvents(other)).toHaveLength(0) // only shown so far
  await other.getByRole('button', { name: 'Import', exact: true }).click()
  await expect(other.getByTestId('import')).toContainText('Imported')
  expect((await savedEvents(other)).map(({ id }) => id).sort()).toEqual((await savedEvents(page)).map(({ id }) => id).sort())
  await other.getByTestId('import').getByRole('link', { name: 'Home' }).click()
  await expect(other.getByRole('link', { name: 'Skipped words (1)' })).toBeVisible()
  for (const again of [file, LOG]) {
    await other.goto(new URL('/#/import', page.url()).href)
    await other.reload()
    await chooseFile(other, again)
    await expect(other.getByTestId('import-preview')).toContainText('already here')
    await expect(other.getByRole('button', { name: /Add|Combine|Replace/ })).toHaveCount(0)
  }
  await context.close()
})

test('a file of separate progress replaces nothing until the learner confirms, with a backup offered', async ({ page }) => {
  await seed(page, LOG, 25)
  await expect(lessonsDone(page)).toContainText('Lessons done1 of')
  const stranger = JSON.stringify([{ ...LESSON, lesson: 1, word: '的', pinyin: 'de5', readings: ['的|de5'], at: at(3) }])
  await page.goto('/#/import')
  await chooseFile(page, stranger)
  await expect(page.getByTestId('import-preview')).toHaveAttribute('data-relation', 'other')
  await expect(page.getByTestId('import-preview').locator('.primary')).toHaveCount(0) // no default
  await page.getByRole('button', { name: 'Replace my progress' }).click()
  await expect(page.getByTestId('import-confirm')).toContainText('including 2 answers not in the file')
  const backup = await downloadFrom(page, 'Download a backup')
  expect(await savedEvents(page)).toHaveLength(2)
  await page.getByRole('button', { name: 'Delete and replace' }).click()
  await expect(page.getByTestId('import')).toContainText('Imported')
  expect((await savedEvents(page)).map(({ word }) => word)).toEqual(['的'])
  // The backup brings it back, together with what is here now.
  await page.reload()
  await chooseFile(page, backup)
  await expect(page.getByTestId('import-preview')).toHaveAttribute('data-relation', 'deleted')
  await page.getByRole('button', { name: 'Combine both' }).click()
  await expect(page.getByTestId('import')).toContainText('Imported')
  expect(await savedEvents(page)).toHaveLength(3)
  await page.reload()
  await page.goto('/#/')
  await expect(lessonsDone(page)).toContainText('Lessons done2 of')
})

test('a damaged file and a file with answers missing change nothing', async ({ page }) => {
  await seed(page, LOG, 25)
  await expect(lessonsDone(page)).toContainText('Lessons done1 of')
  const file = JSON.parse(await downloadFrom(page, 'Download progress'))
  await page.goto('/#/import')
  await chooseFile(page, LOG.slice(0, -20))
  await expect(page.getByRole('alert')).toContainText('not a HUIYI progress file')
  await chooseFile(page, JSON.stringify({ ...file, events: file.events.slice(1) }))
  await expect(page.getByRole('alert')).toContainText('answers are missing')
  await chooseFile(page, JSON.stringify({ ...file, schema: 2 }))
  await expect(page.getByRole('alert')).toContainText('newer version')
  expect(await savedEvents(page)).toHaveLength(2)
})

test('a missing answer is said, and practice still works', async ({ page }) => {
  await seed(page, LOG, 25)
  await expect(lessonsDone(page)).toContainText('Lessons done1 of')
  await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('huiyi')
      request.onsuccess = () => resolve(request.result)
    })
    await new Promise((resolve) => {
      const transaction = database.transaction('events', 'readwrite')
      const table = transaction.objectStore('events')
      table.getAll().onsuccess = (event) => {
        const events = (event.target as IDBRequest<{ id: string; kind: string }[]>).result
        table.delete(events.find(({ kind }) => kind === 'lesson')!.id)
      }
      transaction.oncomplete = resolve
    })
    database.close()
  })
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('1 saved answer is missing')
  await expect(page.getByRole('button', { name: /^Start/ })).toBeEnabled()
})

test('one tab saves; another takes over with every answer when it closes, even if it was never told', async ({ page, context }) => {
  await seed(page, LOG, 25)
  await expect(lessonsDone(page)).toContainText('Lessons done1 of')
  const other = await context.newPage()
  await other.addInitScript(() => {
    // Nothing tells this tab that progress changed.
    BroadcastChannel.prototype.addEventListener = () => {}
    Object.defineProperty(BroadcastChannel.prototype, 'onmessage', { set: () => {} })
    window.addEventListener('storage', (event) => event.stopImmediatePropagation(), true)
  })
  await other.clock.setFixedTime(new Date(START + 25 * DAY))
  await other.goto(new URL('/', page.url()).href)
  await expect(other.getByTestId('other-tab')).toBeVisible()
  await expect(other.getByRole('button', { name: /Start|Review only/ })).toHaveCount(0)
  await review(page)
  await expect.poll(async () => (await savedEvents(page)).length).toBe(4)
  await page.close()
  await expect(other.getByTestId('other-tab')).toHaveCount(0)
  await expect(other.getByRole('button', { name: /Review only/ })).toBeDisabled() // 不 was answered in the closed tab
  expect(await savedEvents(other)).toHaveLength(4)
})

test('without locks both tabs save the earlier way: one answer ends the other tab’s session, and none is lost', async ({ page, context }) => {
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'locks', { value: undefined }))
  await seed(page, LOG, 25)
  await expect(lessonsDone(page)).toContainText('Lessons done1 of')
  expect(await entry(page)).toBe(LOG) // not moved
  const other = await context.newPage()
  await other.clock.setFixedTime(new Date(START + 25 * DAY))
  await other.goto(new URL('/', page.url()).href)
  await pressAndSettle(other.getByRole('button', { name: /Review only/ }))
  await expect(other.getByRole('button', { name: 'Show answer', exact: true })).toBeVisible()
  await review(page)
  await expect.poll(async () => JSON.parse((await entry(page))!).length).toBe(4)
  await expect(other.getByRole('button', { name: 'Show answer', exact: true })).toHaveCount(0)
  await expect(other.getByRole('button', { name: /Review only/ })).toBeDisabled()
  expect(JSON.parse((await entry(other))!)).toHaveLength(4)
})

test('progress saved by a newer version is left alone, and the earlier copy is not used', async ({ page }) => {
  await seed(page, LOG, 25)
  await expect(lessonsDone(page)).toContainText('Lessons done1 of')
  await page.goto('about:blank') // closes the database
  await page.route('**/*.js', (route) => route.abort())
  await page.goto('/')
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('huiyi', 99)
    request.onsuccess = () => {
      request.result.close()
      resolve()
    }
    request.onerror = () => reject(request.error)
  }))
  await page.unroute('**/*.js')
  await page.reload()
  const problem = page.getByTestId('progress-problem')
  await expect(problem).toBeVisible()
  await expect(lessonsDone(page)).toHaveCount(0)
  await expect(problem.getByRole('button', { name: /Keep this copy|Delete/ })).toHaveCount(0)
  expect(await savedEvents(page)).toHaveLength(2)
})

test('an answer survives a page closed right after the tap, and one that could not be saved survives a reload', async ({ page, context }) => {
  await seed(page, LOG, 25)
  await pressAndSettle(page.getByRole('button', { name: /Review only/ }))
  await page.getByRole('button', { name: 'Show answer', exact: true }).click()
  await page.getByRole('button', { name: /^Got it/ }).evaluate((button) => {
    ;(button as HTMLElement).click()
    location.href = 'about:blank' // before the database can have stored it
  })
  await page.close()
  const next = await context.newPage()
  await next.clock.setFixedTime(new Date(START + 25 * DAY))
  await next.goto('/')
  await expect(lessonsDone(next)).toContainText('Lessons done1 of')
  await expect.poll(async () => (await savedEvents(next)).length).toBe(4)
  await expect(next.getByRole('button', { name: /Review only/ })).toBeDisabled()
  expect(await next.evaluate(() => localStorage.getItem('huiyi.unsaved.v1'))).toBeNull()

  await failSaves(next, true)
  await pressAndSettle(next.getByRole('button', { name: /^Start/ }))
  await next.getByRole('button', { name: 'Show answer', exact: true }).click()
  await next.getByRole('button', { name: /^Got it/ }).click()
  await expect(next.getByRole('alert')).toContainText('could not be saved')
  next.on('dialog', (dialog) => void dialog.accept()) // the browser asks before leaving
  await next.reload()
  await expect.poll(async () => (await savedEvents(next)).length).toBeGreaterThan(4)
  await expect(next.getByRole('alert')).toHaveCount(0)
})

test('a double-click never deletes or undoes: the second click waits for what the first one showed', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 900 })
  await seed(page, LOG, 25)
  await review(page)
  await expect.poll(async () => (await savedEvents(page)).length).toBe(4)
  // Two clicks in one place, whatever is there by then.
  const twice = async (button: ReturnType<Page['getByRole']>) => {
    await expect(button).toBeEnabled()
    await button.scrollIntoViewIfNeeded()
    const { x, y, width, height } = (await button.boundingBox())!
    const press = (clickCount: number) => page.mouse.click(x + width / 2, y + height / 2, { clickCount })
    await twoTaps(page, () => press(1), () => press(2))
  }
  await page.goto('/#/word/不')
  await twice(page.getByTestId('skip-word'))
  await expect(page.getByTestId('skip-word')).toHaveText('Restore')
  for (const word of ['的', '了']) {
    await page.goto(`/#/word/${word}`)
    await page.getByTestId('skip-word').click()
    await expect(page.getByTestId('skip-word')).toHaveText('Restore')
  }
  await page.goto('/#/skipped')
  const list = page.getByTestId('skipped-words')
  await twice(list.getByRole('button', { name: 'Restore 的' }))
  await expect(page.getByTestId('restored')).toHaveText('Restored: 的')
  await page.waitForTimeout(300)
  await expect(list.locator('li')).toHaveCount(2)
  await expect(list.getByRole('button', { name: 'Restore 了' })).toBeEnabled()
  await list.getByRole('button', { name: 'Restore 了' }).focus()
  await page.keyboard.press('Enter')
  await expect(list.locator('li')).toHaveCount(1)
  await expect(list.getByRole('button', { name: 'Restore 不' })).toBeFocused()

  await page.evaluate(([key, log]) => localStorage.setItem(key!, log!), [KEY, JSON.stringify([LESSON, { ...READ, answer: 'missed' }])])
  await page.goto('/#/')
  await page.reload()
  for (const width of [390, 520, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await twice(page.getByTestId('copy-new').getByRole('button', { name: 'Keep this copy' }))
    await expect(page.getByTestId('copy-confirm')).toBeVisible()
    await page.waitForTimeout(200)
    await expect(page.getByTestId('copy-confirm')).toBeVisible() // nothing chosen yet
    await page.getByRole('button', { name: 'Cancel' }).click()
  }
  // Even where the deleting button lands exactly under the pointer.
  await page.getByTestId('copy-new').getByRole('button', { name: 'Keep this copy' }).click()
  await page.getByRole('button', { name: 'Keep this and delete the other' }).evaluate((button) => (button as HTMLElement).click())
  await expect(page.getByTestId('copy-confirm')).toBeVisible()
  expect(await entry(page)).not.toContain('"moved"')
})

test('a skip of a word no longer in the lessons is listed and can be restored', async ({ page }) => {
  await seed(page, LOG, 25)
  await expect(lessonsDone(page)).toContainText('Lessons done1 of')
  const file = JSON.parse(await downloadFrom(page, 'Download progress'))
  const last = file.events.at(-1)
  const skip = { kind: 'skip', word: '㐂', pinyin: 'xi3', id: 'b-1', device: 'b', sequence: 1, after: [last.id], at: at(8), localDate: '2026-12-26', rulesVersion: 1 }
  await page.goto('/#/import')
  await chooseFile(page, JSON.stringify({ ...file, events: [...file.events, skip] }))
  await page.getByRole('button', { name: 'Add to my progress' }).click()
  await expect(page.getByTestId('import')).toContainText('Imported')
  await page.goto('/#/skipped')
  const row = page.getByTestId('skipped-words').locator('li')
  await expect(row).toContainText('Not in the lessons now')
  await row.getByRole('button', { name: 'Restore 㐂' }).click()
  await expect(row).toHaveCount(0)
})

test('answers of progress that was deleted elsewhere can be downloaded, and practice goes on without them', async ({ page }) => {
  await seed(page, LOG, 25)
  await expect(lessonsDone(page)).toContainText('Lessons done1 of')
  const answer = { ...READ, id: 'lost-1', at: at(9), localDate: '2026-12-27', rulesVersion: 1 }
  await page.evaluate((event) => localStorage.setItem('huiyi.unsaved.v1', JSON.stringify({ generation: 'deleted', events: [event] })), answer)
  for (let time = 0; time < 2; time++) {
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Some answers could not be saved' })).toBeVisible()
  }
  const file = JSON.parse(await downloadFrom(page, 'Download progress'))
  expect(file.events.map(({ id }: { id: string }) => id)).toEqual(['lost-1'])
  await page.getByRole('button', { name: 'Continue without saving' }).focus()
  await page.keyboard.press('Enter')
  await expect(lessonsDone(page)).toContainText('Lessons done1 of')
  await expect(page.locator('#main')).toBeFocused()
  expect(await savedEvents(page)).toHaveLength(2)
  await page.reload()
  await expect(page.getByRole('button', { name: /Review only/ })).toBeEnabled()
})

test('Enter held down restores one word, not one after another', async ({ page }) => {
  await seed(page, null, 0)
  for (const word of ['的', '了', '是']) {
    await page.goto(`/#/word/${word}`)
    await page.getByTestId('skip-word').click()
    await expect(page.getByTestId('skip-word')).toHaveText('Restore')
  }
  await page.goto('/#/skipped')
  const rows = page.getByTestId('skipped-words').locator('li')
  await expect(rows).toHaveCount(3)
  await expect(rows.first().getByRole('button')).toBeEnabled()
  await rows.first().getByRole('button').focus()
  for (let press = 0; press < 20; press++) {
    await page.keyboard.down('Enter') // the second and later ones are repeats
    await page.waitForTimeout(80)
  }
  await page.keyboard.up('Enter')
  await expect(rows).toHaveCount(2)
})

test.describe('Step 3 safeguards', () => {
  test('withhold selected readings before Quick Check', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 780 })
    await page.clock.setFixedTime(new Date('2026-12-18T09:00:00.022Z'))
    await page.addInitScript(() => localStorage.setItem('huiyi.language', 'zh-pinyin'))
    await page.goto('/#/placement')
    const flow = page.getByTestId('placement')
    await flow.locator('.primary').click()
    await flow.getByRole('button', { name: '的', exact: true }).click()
    await flow.locator('.primary').click()
    await flow.getByRole('button', { name: '停止点选' }).click()
    await expect(flow.locator('.placed-words')).toHaveText('的')
    await expect(flow.locator('ruby').filter({ hasText: '的' })).toHaveCount(0)
  })

  const skipWord = async (page: Page, word: string) => {
    await page.goto('/#/word/' + word)
    const button = page.getByTestId('skip-word')
    await expect(button).toBeEnabled()
    await button.click()
    await expect(button).toHaveText('Restore')
  }

  test('restore keeps an open introduction ungraded', async ({ page }) => {
    await skipWord(page, '的')
    await page.goto('/#/')
    await pressAndSettle(page.getByRole('button', { name: /^Start/ }))
    const card = page.getByTestId('introduction-card')
    await expect(card).toBeVisible()
    await page.goto('/#/word/的')
    await page.getByTestId('skip-word').click()
    await expect(page.getByTestId('skip-word')).toHaveText('Skip this word')
    await page.goto('/#/practice')
    await expect(card).toBeVisible()
    await card.locator('.primary').click()
    await expect.poll(async () => (await savedEvents(page)).map(e => e.kind)).toEqual(['skip', 'restore', 'introduction'])
  })

  const pair = JSON.stringify(['他', '她'].map((word, i) => ({
    ...LESSON, word, lesson: i ? 22 : 13, pinyin: 'ta1', readings: [word + '|ta1'],
  })))
  for (const paused of [false, true]) {
    test(paused ? 'paused choice retains its original context' : 'choice has a fair distractor after skip', async ({ page }) => {
      await seed(page, pair, 1)
      if (!paused) await skipWord(page, '他')
      await page.goto('/#/')
      await pressAndSettle(page.getByRole('button', { name: /Review only/ }))
      const card = page.getByTestId('choice-card')
      await expect(card).toBeVisible()
      if (!paused) {
        await expect(card.locator('.characters .choice')).toHaveCount(2)
        return
      }
      await card.getByRole('button', { name: '她', exact: true }).click()
      await expect(card).toHaveAttribute('data-picked', '她')
      const shown = await card.innerText()
      await skipWord(page, '他')
      await page.goto('/#/practice')
      await expect(card).toBeVisible()
      const resumed = await card.innerText()
      await card.locator('.primary').click()
      await expect.poll(async () => (await savedEvents(page)).find(e => e.kind === 'review')).toMatchObject({ context: '他', chose: '她', answer: 'missed' })
      expect(resumed).toEqual(shown)
    })
  }

  const readings = JSON.stringify({ app: 'huiyi', schema: 1, names: ['old'], replaced: [],
    events: ['hang2', 'xing2'].map((pinyin, i) => ({ kind: 'skip', word: '行', pinyin, id: 's' + i, device: 'other', sequence: i + 1, at: at(0) })),
  })
  const importReadings = async (page: Page) => {
    await page.goto('/#/import')
    await chooseFile(page, readings)
    await page.getByRole('button', { name: 'Import', exact: true }).click()
    await expect(page.getByTestId('import')).toContainText('Imported')
  }
  test('same spelling has distinct restore labels', async ({ page }) => {
    await importReadings(page)
    await page.goto('/#/skipped')
    for (const reading of [/háng|hang2/, /xíng|xing2/]) {
      const row = page.getByTestId('skipped-words').locator('li').filter({ hasText: reading })
      await expect(row.getByRole('button', { name: reading })).toBeVisible()
    }
  })

  for (const action of ['reset', 'import']) {
    test(action + ' invalidates another tab’s draft and previews', async ({ page, context }) => {
      await page.goto('/#/placement')
      await page.getByRole('button', { name: 'Begin' }).click()
      await page.locator('.word-toggle').first().click()
      await page.goto('/#/word/不')
      await expect(page.getByTestId('skip-word')).toBeVisible()
      const previews = async () => (await cueKeys(page)).join('\n') || null
      await expect.poll(previews).toContain('不')
      await page.goto('about:blank')
      const other = await context.newPage()
      if (action === 'reset') {
        await other.goto('/')
        const before = await entry(other)
        other.on('dialog', dialog => dialog.accept())
        await other.getByRole('button', { name: 'Reset progress' }).click()
        await expect.poll(() => entry(other)).not.toBe(before)
        // The new history is saved first and the old cues go after it: a tab closed in between leaves them (cues.spec.ts).
        await expect.poll(() => cueKeys(other)).toEqual([])
      } else await importReadings(other)
      await other.close()
      await page.goto('/#/placement')
      await expect(page.getByTestId('placement')).toHaveAttribute('data-stage', 'intro')
      expect(await previews()).toBeNull()
    })
  }
})

test('a reset clears a mounted legacy sweep even when the log stays empty', async ({ page, context }) => {
  await context.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'locks', { value: undefined })
    Object.defineProperty(window, 'BroadcastChannel', { value: undefined })
  })
  await seed(page, '[]')
  await page.goto('/#/placement')
  await page.getByRole('button', { name: 'Begin' }).click()
  await page.locator('.word-toggle').first().click()
  const other = await context.newPage()
  await other.goto('/')
  other.on('dialog', dialog => dialog.accept())
  await other.getByRole('button', { name: 'Reset progress' }).click()
  await expect(page.getByTestId('placement')).toHaveAttribute('data-stage', 'intro')
  expect(await page.evaluate(() => sessionStorage.getItem('huiyi.placement.v1'))).toBeNull()
})
