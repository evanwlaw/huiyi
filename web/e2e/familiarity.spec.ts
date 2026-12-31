import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type BrowserContext, type Page, type TestInfo } from '@playwright/test'
import { pressAndSettle } from './heard.ts'

import { cardKey, replay, type LearnerEvent } from '../src/model/learner.ts'
import { failSaves, KEY, savedEvents } from './saved.ts'

const fixture = process.env.HUIYI_FAMILIARITY_FIXTURE
const preview = !!fixture && !!process.env.VITE_HUIYI_FAMILIARITY_URL
const packUrl = '**/huiyi-private-familiarity.json'
const pack = fixture ? JSON.parse(readFileSync(fixture, 'utf-8')) : null

async function openWord(page: Page, word = '尴尬') {
  await page.goto(`/#/word/${word}`)
  await expect(page.getByTestId('word-page')).toBeVisible()
}

test('the local preview captures a voluntary exact sense and restores it on reload', async ({ page }, info) => {
  test.skip(!preview, 'Requires the separately enabled local identity preview.')
  await page.route(packUrl, route => route.fulfill({ json: pack }))
  await openWord(page)
  const sense = page.getByTestId('familiarity-sense')
  await sense.locator('summary').click()
  await expect(sense).toContainText('awkward')
  await expect(sense.getByText(/You can answer without audio/)).toBeVisible()
  await screenshot(page, info, 'dictionary')
  await sense.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(sense.locator('summary')).toContainText('Optional')
  await sense.locator('summary').click()
  await sense.getByRole('button', { name: 'I understand it', exact: true }).click()
  await expect(sense.locator('summary')).toContainText('Saved')
  await page.reload()
  await expect(sense.locator('summary')).toContainText('I understand it')
  await sense.locator('summary').click()
  await sense.getByRole('button', { name: 'I use it', exact: true }).click()
  await expect(sense.locator('summary')).toContainText('I use it')
  await sense.getByRole('button', { name: 'Undo last change' }).click()
  await expect(sense.locator('summary')).toContainText('I understand it')
})

/** The app without its word list: as a build whose data has none. */
const withoutPack = (context: BrowserContext) => context.route('**/spoken_senses.json', route => route.fulfill({ status: 404 }))

test('an ordinary build leaves lookup readable without an identity pack', async ({ context, page }) => {
  test.skip(preview, 'The preview pack is served separately.')
  await withoutPack(context)
  await openWord(page)
  await expect(page.getByTestId('word-page')).toContainText('awkward')
  await expect(page.getByTestId('familiarity-sense')).toHaveCount(0)
})

const DAY = 86_400_000
const NOW = Date.UTC(2026, 11, 20, 15)
const at = (offset: number) => new Date(NOW + offset * DAY).toISOString()
const lesson = { kind: 'lesson', lesson: 7, word: '不', pinyin: 'bu4', readings: ['不|bu4'], recognition: 'placed', at: at(-1) }
const review = { kind: 'review', card: 'read', word: '尴尬', pinyin: 'gan1 ga4', answer: 'got', first: true, at: at(-4) }
const target = { word: '尴尬', pinyin: 'gan1 ga4', sense: 'awkward' }
const spokenReport = { id: 'external-report', author: 'external-author', target, value: 'understand', after: [] }
const reportNote = 'huiyi.unsaved-reports.v1'
const gradeNote = 'huiyi.unsaved.v1'
const evidence = process.env.HUIYI_FAMILIARITY_EVIDENCE
const screenshot = async (page: Page, info: TestInfo, flow: string) => {
  if (evidence) await page.screenshot({ path: join(evidence, `${info.project.name}-${flow}.png`), fullPage: true, animations: 'disabled' })
}

async function usePack(context: BrowserContext) {
  await context.route(packUrl, route => route.fulfill({ json: pack }))
}
async function seed(context: BrowserContext, log: object[]) {
  await context.clock.setFixedTime(NOW)
  await context.addInitScript(([key, value]) => {
    if (localStorage.getItem('test.familiarity-seeded')) return
    localStorage.setItem('test.familiarity-seeded', '1')
    localStorage.setItem(key, value)
  }, [KEY, JSON.stringify(log)])
}
async function home(page: Page) {
  await page.goto('/#/')
  await expect(page.getByTestId('progress')).toBeVisible()
}
async function download(page: Page, name = 'Download progress') {
  const next = page.waitForEvent('download')
  await page.getByRole('button', { name, exact: true }).click()
  const path = (await (await next).path())!
  return JSON.parse(readFileSync(path, 'utf-8'))
}
async function chooseFile(page: Page, file: unknown) {
  await page.locator('input[type=file]').setInputFiles({
    name: 'huiyi-progress.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)),
  })
}
async function writeRaw(page: Page, change: 'report' | 'corrupt', value: number) {
  await page.evaluate(async ({ change, value }) => {
    const wait = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const db = await wait(indexedDB.open('huiyi'))
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(['about', 'events'], 'readwrite')
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
        if (change === 'report') {
          const about = tx.objectStore('about')
          const get = about.get('history')
          get.onsuccess = () => {
            const old = get.result
            const alternate = { id: 'intervening-report', author: 'other', target: { word: '尴尬', pinyin: 'gan1 ga4', sense: 'awkward' }, value: 'new', after: [] }
            const reports = { version: 1, revision: crypto.randomUUID(), records: [...old.reports?.records ?? [], alternate] }
            about.put({ ...old, reports }, 'history')
          }
        } else {
          const rows = tx.objectStore('events')
          const get = rows.openCursor()
          get.onsuccess = () => {
            const cursor = get.result
            if (!cursor) return
            if (cursor.value.kind !== 'review') cursor.continue()
            else cursor.update({ ...cursor.value, answer: value })
          }
        }
      })
    } finally {
      db.close()
    }
  }, { change, value })
}

test('after a pack mismatch, already saved reports return when the verified pack returns', async ({ page }) => {
  test.skip(!preview, 'Requires the separately enabled local identity preview.')
  let current = { ...pack, snapshot: 'a'.repeat(64) }
  await page.route(packUrl, route => route.fulfill({ json: current }))
  const reloadPack = async () => {
    const response = page.waitForResponse(response => response.url().endsWith('huiyi-private-familiarity.json'))
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await response
  }
  await openWord(page)
  const sense = page.getByTestId('familiarity-sense')
  await expect(sense).toHaveCount(0)
  current = pack
  await reloadPack()
  await sense.locator('summary').click()
  await sense.getByRole('button', { name: 'Sounds familiar', exact: true }).click()
  await expect(sense.locator('summary')).toContainText('Saved')
  current = { ...pack, rows: [{ ...pack.rows[0], category: 'mistyped' }] }
  await reloadPack()
  await expect(sense).toHaveCount(0)
  await home(page)
  const backup = await download(page)
  expect(backup.reports.records[0]).toMatchObject({ target, value: 'sounds' })
  current = pack
  await openWord(page)
  await reloadPack()
  await expect(sense.locator('summary')).toContainText('Sounds familiar')
})

test('dictionary uses stay distinct and a reader tab cannot change them', async ({ context, page }, info) => {
  test.skip(!preview, 'Requires the separately enabled local identity preview.')
  await usePack(context)
  await openWord(page, '后')
  const senses = page.getByTestId('familiarity-sense')
  await expect(senses).toHaveCount(2)
  const after = senses.filter({ hasText: '(後)' })
  const queen = senses.filter({ hasText: 'queen' })
  await expect(after.locator('summary')).toContainText('after')
  await expect(queen.locator('summary')).toContainText('Optional')
  await expect(page.locator('[data-testid=familiarity-sense][open]')).toHaveCount(0)
  await after.locator('summary').focus()
  await page.keyboard.press('Enter')
  await after.getByRole('button', { name: 'I use it', exact: true }).click()
  await expect(queen.locator('summary')).toContainText('Optional')
  await expect(after.locator('summary')).toContainText('I use it')
  await queen.locator('summary').click()
  await queen.getByRole('button', { name: 'New to me', exact: true }).click()
  await expect(queen.locator('summary')).toContainText('New to me')
  const reader = await context.newPage()
  await openWord(reader, '后')
  const readAfter = reader.getByTestId('familiarity-sense').filter({ hasText: '(後)' })
  await readAfter.locator('summary').click()
  await expect(readAfter.getByRole('button', { name: 'I use it', exact: true })).toHaveCount(0)
  await expect(readAfter.locator('summary')).toContainText('Saved')
  await screenshot(reader, info, 'reader')
  await openWord(page, '行')
  await expect(senses.filter({ hasText: 'line of business' }).locator('summary')).toContainText('háng')
  await expect(senses.filter({ hasText: 'to walk' }).locator('summary')).toContainText('xíng')
  await expect(senses).toHaveCount(2)
  await page.goto('/#/word/帖子')
  await expect(senses).toHaveCount(0)
  await home(page)
  const file = await download(page)
  expect(file.reports.records.map((report: typeof spokenReport) => report.target)).toEqual([
    { word: '后', pinyin: 'hou4', sense: 'after' }, { word: '后', pinyin: 'hou4', sense: 'queen' },
  ])
})

test('a lesson keeps the control out of the question and shows the dictionary report after reveal', async ({ page }, info) => {
  test.skip(!preview, 'Requires the separately enabled local identity preview.')
  // Keep a single real lesson and its reviewed correspondence so this learner can reach it immediately.
  const senses = pack.senses.map((sense: { ref: string[]; lesson?: boolean }) =>
    sense.ref[1] === '银行' ? { ...sense, lesson: undefined } : sense)
  await page.route(packUrl, route => route.fulfill({ json: { ...pack, senses } }))
  await page.route('**/lessons.json', async route => {
    const response = await route.fetch()
    const lessons = await response.json() as { word: string }[]
    await route.fulfill({ json: lessons.filter(each => each.word === '尴尬') })
  })
  await openWord(page)
  const dictionary = page.getByTestId('familiarity-sense')
  await dictionary.locator('summary').click()
  await dictionary.getByRole('button', { name: 'I understand it', exact: true }).click()
  await expect(dictionary.locator('summary')).toContainText('Saved')
  await home(page)
  await pressAndSettle(page.locator('.cta'))
  const card = page.getByTestId('lesson-card')
  await expect(card).toBeVisible()
  await expect(card.getByTestId('familiarity-sense')).toHaveCount(0)
  await expect(card.locator('[aria-label*="gān"], [aria-label*="awkward"], rt:has-text("gān")')).toHaveCount(0)
  await card.getByRole('button', { name: 'Show answer', exact: true }).click()
  const sense = card.getByTestId('familiarity-sense')
  await expect(sense.locator('summary')).toContainText('I understand it')
  await sense.locator('summary').click()
  await sense.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(sense.locator('summary')).toBeFocused()
  await screenshot(page, info, 'lesson-answer')
  await card.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect.poll(async () => (await savedEvents(page))[0]?.recognition).toBe('not_yet')
})

test('a report, correction and reload leave the grade and its due date intact', async ({ context, page }, info) => {
  test.skip(!preview, 'Requires the separately enabled local identity preview.')
  await usePack(context)
  await seed(context, [review])
  await home(page)
  const before = await download(page)
  const due = (file: { events: LearnerEvent[] }) => replay(file.events).cards.get(cardKey('read', '尴尬', 'gan1 ga4'))!.due
  expect(due(before)).toBe(NOW - DAY)
  await openWord(page)
  const sense = page.getByTestId('familiarity-sense')
  await sense.locator('summary').click()
  await sense.getByRole('button', { name: 'I understand it', exact: true }).click()
  await expect(sense.locator('summary')).toContainText('Saved')
  await home(page)
  await expect(page.getByTestId('held')).toBeVisible()
  const reported = await download(page)
  await openWord(page)
  await sense.locator('summary').click()
  await sense.getByRole('button', { name: 'I use it', exact: true }).click()
  await expect(sense.locator('summary')).toContainText('I use it')
  await home(page)
  await page.reload()
  const after = await download(page)
  expect(after.events).toEqual(before.events)
  expect(due(after)).toBe(due(before))
  expect(after.reports.records.map((record: typeof spokenReport) => record.value)).toEqual(['understand', 'use'])
  if (evidence) writeFileSync(join(evidence, `${info.project.name}-replay.json`), JSON.stringify({
    before: { reports: before.reports?.records ?? [], grade: before.events[0], dueAt: new Date(due(before)).toISOString() },
    reported: { reports: reported.reports.records, grade: reported.events[0], dueAt: new Date(due(reported)).toISOString() },
    corrected: { reports: after.reports.records, grade: after.events[0], dueAt: new Date(due(after)).toISOString() },
  }, null, 2))
})

for (const noted of [true, false]) {
  test(`blocked storage keeps a ${noted ? 'noted' : 'memory-only'} draft exportable until safe retry`, async ({ context, page }, info) => {
    test.skip(!preview, 'Requires the separately enabled local identity preview.')
    await usePack(context)
    await openWord(page)
    await failSaves(page, true)
    if (!noted) {
      await page.evaluate(key => {
        const set = Storage.prototype.setItem
        Storage.prototype.setItem = function (name, value) {
          if (name === key) throw new DOMException('quota', 'QuotaExceededError')
          return set.call(this, name, value)
        }
      }, reportNote)
    }
    const sense = page.getByTestId('familiarity-sense')
    await sense.locator('summary').click()
    await sense.getByRole('button', { name: 'New to me', exact: true }).click()
    const recovery = page.getByTestId('report-recovery')
    await expect(recovery.getByRole('status')).toContainText(noted ? 'Spoken report pending' : 'Spoken report unsaved')
    const note = await page.evaluate(key => localStorage.getItem(key), reportNote)
    expect(!!note).toBe(noted)
    expect(await page.evaluate(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true })))).toBe(noted)
    await home(page)
    await expect(page.getByRole('button', { name: 'Reset progress' })).toBeDisabled()
    const full = await download(page)
    const separate = await download(page, 'Download pending spoken report')
    expect(full.reports.records).toEqual(separate.reports.records)
    expect(separate.events).toEqual([])
    await screenshot(page, info, noted ? 'pending' : 'memory-only')
    await page.goto('/#/import')
    await chooseFile(page, { ...full, reports: { version: 1, records: [spokenReport] } })
    await expect(page.getByTestId('import-preview').getByRole('button', { name: 'Import', exact: true })).toBeDisabled()
    await failSaves(page, false)
    await recovery.getByRole('button', { name: 'Try again' }).click()
    await expect(recovery).toHaveCount(0)
    await home(page)
    await page.reload()
    const saved = await download(page)
    expect(saved.reports.records).toEqual(separate.reports.records)
    expect(await page.evaluate(key => localStorage.getItem(key), reportNote)).toBeNull()
    page.once('dialog', async dialog => {
      expect(dialog.message()).toContain('1 saved spoken report record')
      await dialog.dismiss()
    })
    await page.getByRole('button', { name: 'Reset progress' }).click()
    expect((await download(page)).reports.records).toEqual(saved.reports.records)
    page.once('dialog', dialog => dialog.accept())
    await page.getByRole('button', { name: 'Reset progress' }).click()
    await expect(page.getByText(/Older versions may refuse this backup/)).toHaveCount(0)
    expect((await download(page)).reports).toBeUndefined()
  })
}

test('a same-history recopy recovers a noted report exactly once', async ({ context, page }) => {
  test.skip(!preview, 'Requires the separately enabled local identity preview.')
  await usePack(context)
  await seed(context, [lesson])
  await openWord(page)
  await failSaves(page, true)
  const sense = page.getByTestId('familiarity-sense')
  await sense.locator('summary').click()
  await sense.getByRole('button', { name: 'Sounds familiar', exact: true }).click()
  const pending = await download(page, 'Download pending spoken report')
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify([lesson, review])])
  await page.reload()
  await expect(sense.locator('summary')).toContainText('Saved')
  await home(page)
  const saved = await download(page)
  expect(saved.reports.records).toEqual(pending.reports.records)
  expect(saved.events.map((event: LearnerEvent) => event.word).sort()).toEqual(['不', '尴尬'].sort())
  expect(await page.evaluate(key => localStorage.getItem(key), reportNote)).toBeNull()
})

test('the orphaned report downloads separately and discarding it keeps the current failed grade', async ({ context, page }, info) => {
  await seed(context, [])
  await home(page)
  await page.evaluate(([key, record]) => localStorage.setItem(String(key), JSON.stringify({
    generation: 'retired-history', history: { version: 1, records: [record] },
  })), [reportNote, spokenReport])
  await page.reload()
  const report = page.getByTestId('report-recovery')
  await expect(report.getByText(/reset or replaced/)).toBeVisible()
  await pressAndSettle(page.locator('.cta'))
  await failSaves(page, true)
  await page.getByRole('button', { name: 'Not yet', exact: true }).click()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await pressAndSettle(page.locator('.session-end'))
  await expect(page.getByText(/could not be saved/)).toBeVisible()
  const grade = await download(page)
  expect(grade.events[0].kind).toBe('lesson')
  expect(grade.reports).toBeUndefined()
  await expect(page.getByText(/Download the pending spoken report separately/)).toBeVisible()
  expect((await download(page, 'Download pending spoken report')).reports.records).toEqual([spokenReport])
  await screenshot(page, info, 'orphan-report')
  const discard = report.getByRole('button', { name: 'Discard pending spoken report' })
  page.once('dialog', dialog => dialog.dismiss())
  await discard.click()
  await expect(report).toBeVisible()
  page.once('dialog', dialog => dialog.accept())
  await discard.click()
  await expect(report).toHaveCount(0)
  const note = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).events[0].id, gradeNote)
  expect(note).toBe(grade.events[0].id)
  await failSaves(page, false)
  await page.getByRole('button', { name: 'Try again', exact: true }).click()
  await expect.poll(async () => (await savedEvents(page))[0]?.id).toBe(note)
  await page.reload()
  expect((await download(page)).events[0].id).toBe(note)
})

test('continuing without an orphaned grade preserves a report in the current history', async ({ context, page }) => {
  await seed(context, [lesson])
  await home(page)
  const grade = { ...review, id: 'orphan-grade', rulesVersion: 1, localDate: '2026-12-16' }
  await page.evaluate(({ gradeNote, reportNote, grade, spokenReport, key }) => {
    const generation = JSON.parse(localStorage.getItem(key)!).moved
    localStorage.setItem(gradeNote, JSON.stringify({ generation: 'retired-history', events: [grade] }))
    localStorage.setItem(reportNote, JSON.stringify({ generation, history: { version: 1, records: [spokenReport] } }))
  }, { gradeNote, reportNote, grade, spokenReport, key: KEY })
  await page.addInitScript(() => {
    const transaction = IDBDatabase.prototype.transaction
    IDBDatabase.prototype.transaction = function (names, mode, options) {
      if (localStorage.getItem('test.block-writes') && mode === 'readwrite') {
        localStorage.setItem('test.block-count', String(Number(localStorage.getItem('test.block-count')) + 1))
        throw new DOMException('quota', 'QuotaExceededError')
      }
      return transaction.call(this, names, mode, options)
    }
  })
  await page.evaluate(() => localStorage.setItem('test.block-writes', '1'))
  await page.reload()
  await expect(page.getByTestId('gone-answers')).toBeVisible()
  const recovery = page.getByTestId('report-recovery')
  await expect(recovery.getByRole('status')).toContainText('pending')
  const refused = () => page.evaluate(() => Number(localStorage.getItem('test.block-count')))
  await expect.poll(refused).toBeGreaterThan(0)
  const beforeDiscard = await refused()
  const gradeFile = await download(page)
  expect(gradeFile.events.map(({ id }: { id: string }) => id)).toEqual([grade.id])
  expect((await download(page, 'Download pending spoken report')).reports.records).toEqual([spokenReport])
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: 'Continue without saving' }).click()
  await expect(page.getByTestId('gone-answers')).toHaveCount(0)
  await expect(recovery).toBeVisible()
  await expect.poll(refused).toBeGreaterThan(beforeDiscard)
  await page.evaluate(() => localStorage.removeItem('test.block-writes'))
  await recovery.getByRole('button', { name: 'Try again' }).click()
  await expect(recovery).toHaveCount(0)
  const saved = await download(page)
  expect(saved.events.map((event: LearnerEvent) => event.word)).toEqual(['不'])
  expect(saved.reports.records).toEqual([spokenReport])
})

test('the current import previews report-only and mixed files, including conflicts and quarantine', async ({ context, page }, info) => {
  if (preview) await usePack(context)
  else await withoutPack(context) // reports about meanings this copy can't name
  await seed(context, [lesson])
  await home(page)
  const gradeFile = await download(page)
  const reportFile = { ...gradeFile, schema: 2, names: [], events: [], reports: { version: 1, records: [spokenReport] } }
  await page.goto('/#/import')
  await chooseFile(page, reportFile)
  const plan = page.getByTestId('import-preview')
  await expect(plan.getByTestId('import-answers')).toHaveText('0')
  await expect(plan.getByTestId('import-report-count')).toHaveText('1')
  await expect(plan.getByText('Invalid Date')).toHaveCount(0)
  if (!preview) await expect(plan.getByText(/unavailable meanings: 1/)).toBeVisible()
  await screenshot(page, info, 'report-only-import')
  await plan.getByRole('button', { name: 'Combine both' }).click()
  await expect(page.getByTestId('import')).toHaveAttribute('data-stage', 'done')
  await home(page)
  const saved = await download(page)
  expect(saved.events).toEqual(gradeFile.events)
  expect(saved.reports.records).toEqual([spokenReport])

  const contradiction = { ...spokenReport, id: 'conflicting-report', value: 'new' }
  const mixed = { ...gradeFile, schema: 2, reports: { version: 1, records: [contradiction, { malformed: 1 }] } }
  await page.goto('/#/import')
  await chooseFile(page, mixed)
  await expect(plan.getByTestId('import-answers')).toHaveText('1')
  await expect(plan.getByTestId('import-report-count')).toHaveText('2')
  await expect(plan.getByText(/damage or inconsistent links: 1/)).toBeVisible()
  if (preview) await expect(plan.getByText(/conflicting spoken reports: 1/)).toBeVisible()
  await screenshot(page, info, 'mixed-import')
  await plan.getByRole('button', { name: 'Add to my progress' }).click()
  await expect(page.getByTestId('import')).toHaveAttribute('data-stage', 'done')
  if (preview) {
    await openWord(page)
    const sense = page.getByTestId('familiarity-sense')
    await expect(sense.locator('summary')).toContainText('Conflicting reports')
    await sense.locator('summary').click()
    await expect(sense.getByRole('button', { name: 'Undo last change' })).toHaveCount(0)
    await sense.getByRole('button', { name: 'Skip', exact: true }).click()
    await expect(sense.locator('summary')).toContainText('Conflicting reports')
    await sense.locator('summary').click()
    await sense.getByRole('button', { name: 'I use it', exact: true }).click()
    await expect(sense.locator('summary')).toContainText('I use it')
    await expect(sense.getByRole('button', { name: 'Undo last change' })).toHaveCount(0)
  }
  await home(page)
  const combined = await download(page)
  expect(combined.events).toEqual(saved.events)
  expect(combined.reports.records).toEqual(expect.arrayContaining([spokenReport, contradiction, { malformed: 1 }]))
})

test('Replace accounts for saved reports and refuses a stale confirmation', async ({ context, page }, info) => {
  await seed(context, [lesson])
  await home(page)
  const old = await download(page)
  const reportFile = { ...old, schema: 2, names: [], events: [], reports: { version: 1, records: [spokenReport] } }
  await page.goto('/#/import')
  await chooseFile(page, reportFile)
  await page.getByRole('button', { name: 'Combine both' }).click()
  await expect(page.getByTestId('import')).toHaveAttribute('data-stage', 'done')
  const replace = async () => {
    await home(page)
    await page.goto('/#/import')
    await chooseFile(page, [review])
    await page.getByRole('button', { name: 'Replace my progress' }).click()
    await expect(page.getByTestId('import-confirm').getByText(/spoken report record/)).toBeVisible()
  }
  await replace()
  const backup = await download(page, 'Download a backup')
  expect(backup.reports.records).toEqual([spokenReport])
  await screenshot(page, info, 'replace')
  await writeRaw(page, 'report', 0)
  await page.getByRole('button', { name: 'Delete and replace' }).click()
  await expect(page.getByTestId('import')).toContainText('Your progress changed meanwhile')
  expect((await savedEvents(page))[0].word).toBe('不')
  await replace()
  await expect(page.getByTestId('import-confirm')).toContainText('2 spoken report records')
  await page.getByRole('button', { name: 'Delete and replace' }).click()
  await expect(page.getByTestId('import')).toHaveAttribute('data-stage', 'done')
  await home(page)
  const replaced = await download(page)
  expect(replaced.events.map((event: LearnerEvent) => event.word)).toEqual(['尴尬'])
  expect(replaced.reports).toBeUndefined()
})

for (const keepOld of [true, false]) {
  test(`damaged copy offers raw report evidence before ${keepOld ? 'keeping the older copy' : 'starting again'}`, async ({ context, page }, info) => {
    await seed(context, [lesson, review])
    await home(page)
    const file = await download(page)
    await page.goto('/#/import')
    await chooseFile(page, { ...file, schema: 2, reports: { version: 1, records: [spokenReport] } })
    await page.getByRole('button', { name: 'Add to my progress' }).click()
    await expect(page.getByTestId('import')).toHaveAttribute('data-stage', 'done')
    await writeRaw(page, 'corrupt', 42)
    if (!keepOld) await page.evaluate(key => localStorage.setItem(key, 'damaged-v1-data'), KEY)
    await page.reload()
    const problem = page.getByTestId('progress-problem')
    const raw = await download(page, 'Download raw evidence')
    expect(raw.about[0].reports.records).toEqual([spokenReport])
    const choose = () => page.getByTestId('copy-old').getByRole('button', { name: 'Keep this copy' }).click()
    if (keepOld) await choose()
    const check = problem.getByRole('checkbox', { name: /confirm the loss/ })
    const destructive = problem.getByRole('button', { name: keepOld ? 'Keep this and delete the other' : 'Delete both and start again', exact: true })
    await expect(destructive).toBeDisabled()
    await screenshot(page, info, keepOld ? 'damaged-keep-confirm' : 'damaged-start-confirm')
    await check.check()
    await writeRaw(page, 'corrupt', 43)
    if (!keepOld) page.once('dialog', dialog => dialog.accept())
    await destructive.click()
    await expect(problem).toContainText(/changed/i)
    if (keepOld) await choose()
    await expect(check).not.toBeChecked()
    expect((await download(page, keepOld ? 'Download the other copy' : 'Download raw evidence')).about[0].reports.records).toEqual([spokenReport])
    await check.check()
    if (!keepOld) page.once('dialog', dialog => dialog.accept())
    await destructive.click()
    await expect(problem).toHaveCount(0)
    await home(page)
    expect((await savedEvents(page)).length).toBe(keepOld ? 2 : 0)
  })
}

test('legacy storage exposes the entry and its grade download with reporting unavailable', async ({ page, context }, info) => {
  test.skip(!preview, 'Requires the separately enabled local identity preview.')
  await usePack(context)
  await seed(context, [review])
  await page.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined }))
  await openWord(page)
  const sense = page.getByTestId('familiarity-sense')
  await sense.locator('summary').click()
  await expect(sense.getByText('Reporting needs the newer progress storage.')).toBeVisible()
  await expect(sense.getByRole('button', { name: 'I use it', exact: true })).toHaveCount(0)
  await screenshot(page, info, 'legacy-unavailable')
  await home(page)
  expect(await download(page)).toEqual([review])
  await expect(page.getByRole('link', { name: 'Import progress' })).toHaveCount(0)
})

test('the exact-sense prompt fits Chinese, pinyin above and below, light and dark', async ({ page, context }, info) => {
  test.skip(!preview, 'Requires the separately enabled local identity preview.')
  await usePack(context)
  await openWord(page)
  for (const mode of [
    { language: 'zh', position: 'over', appearance: 'light', width: 320, height: 720 },
    { language: 'zh-pinyin', position: 'over', appearance: 'dark', width: 375, height: 812 },
    { language: 'zh-pinyin', position: 'under', appearance: 'light', width: 1280, height: 960 },
  ]) {
    await page.setViewportSize({ width: mode.width, height: mode.height })
    await page.evaluate(({ language, position, appearance }) => {
      localStorage.setItem('huiyi.language', language)
      localStorage.setItem('huiyi.pinyin-position', position)
      localStorage.setItem('huiyi.appearance', appearance)
    }, mode)
    await page.reload()
    const sense = page.getByTestId('familiarity-sense')
    await sense.locator('summary').click()
    const question = await sense.locator('legend').evaluate(legend => {
      const copy = legend.cloneNode(true) as HTMLElement
      copy.querySelectorAll('rt').forEach(reading => reading.remove())
      return copy.textContent
    })
    expect(question?.replace(/\s/g, '')).toContain('你以前听得懂这个用法吗')
    await expect(page.locator('html')).toHaveAttribute('data-theme', mode.appearance)
    await expect(page.locator('html')).toHaveAttribute('data-pinyin-position', mode.position)
    if (mode.language === 'zh-pinyin') await expect(sense.locator('legend rt').first()).toContainText('nǐ')
    else await expect(sense.locator('legend rt')).toHaveCount(0)
    const boundaries = await sense.getByRole('button').evaluateAll(buttons => buttons.map(button => {
      const rect = button.getBoundingClientRect()
      return { width: rect.width, height: rect.height, fits: rect.left >= 0 && rect.right <= window.innerWidth }
    }))
    expect(boundaries.length).toBe(5)
    expect(boundaries.every(button => button.height >= 44 && button.width >= 44 && button.fits)).toBe(true)
    await screenshot(page, info, `${mode.language}-${mode.position}-${mode.appearance}`)
  }
})

for (const entry of ['word/行', 'character/行', 'word/银行', 'word/行动']) {
  test(`unified familiarity follows the reading via ${entry}`, async ({ page }) => {
    test.skip(!preview, 'Requires the separately enabled local identity preview.')
    await page.route(packUrl, route => route.fulfill({ json: pack }))
    await page.goto('/#/' + entry)
    if (entry.endsWith('银行') || entry.endsWith('行动')) {
      await page.locator('.word-characters').getByRole('link', { name: '行' }).click()
    }
    const rows = page.locator('[data-reading-row]')
    await expect(rows.first()).toHaveAttribute('data-reading-row', entry.endsWith('银行') ? 'hang2' : 'xing2')
    const sense = (reading: string) => page.locator(`[data-reading-row="${reading}"]`).getByTestId('familiarity-sense')
    const business = sense('hang2')
    const walk = sense('xing2')
    await expect(business.locator('summary')).toContainText('line of business', { timeout: 3000 })
    await expect(walk.locator('summary')).toContainText('to walk')
    await expect(page.getByTestId('familiarity-sense')).toHaveCount(2)
    await business.locator('summary').click()
    await business.getByRole('button', { name: 'I use it', exact: true }).click()
    await expect(business.locator('summary')).toContainText('Saved')
    await page.reload()
    await expect(business.locator('summary')).toContainText('I use it')
    await expect(walk.locator('summary')).toContainText('Optional')
    await expect(page.getByTestId('skip-word')).toHaveAccessibleName(/行 xíng/)
    await home(page)
    const file = await download(page)
    expect(file.reports.records.map((report: typeof spokenReport) => report.target)).toEqual([
      { word: '行', pinyin: 'hang2', sense: 'business' },
    ])
    expect(file.events).toEqual([])
  })
}
