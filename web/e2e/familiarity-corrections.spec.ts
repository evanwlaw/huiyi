import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type BrowserContext, type Page, type TestInfo } from '@playwright/test'
import { pressAndSettle } from './heard.ts'
import { legacyEvents, type ProgressEvent } from '../src/model/events.ts'
import { replay, type LearnerEvent } from '../src/model/learner.ts'
import { failSaves, KEY, savedEvents } from './saved.ts'

const NOW = Date.UTC(2026, 11, 29, 15)
const at = new Date(NOW).toISOString()
const fixture = process.env.HUIYI_FAMILIARITY_FIXTURE
const enabled = !!fixture && !!process.env.VITE_HUIYI_FAMILIARITY_URL
const noteKey = 'huiyi.unsaved-reports.v1'
const historyKey = 'huiyi.preview-history'
const draftKey = 'huiyi.placement.v1'
const gradeNoteKey = 'huiyi.unsaved.v1'
const target = { word: '尴尬', pinyin: 'gan1 ga4', sense: 'awkward' }
const report = { id: 'external-report', author: 'external-author', target, value: 'understand', after: [] }
const review = { kind: 'review', card: 'read', word: '不', pinyin: 'bu4', answer: 'got', first: true, at } as const
const backup = (events: ProgressEvent[] = []) => ({
  app: 'huiyi', schema: 2, exported: at, names: [], replaced: [], events, reports: { version: 1, records: [report] },
})

async function seed(context: BrowserContext, log: readonly LearnerEvent[], language = 'en') {
  await context.clock.setFixedTime(NOW)
  await context.addInitScript(({ key, log, language }) => {
    if (localStorage.getItem('test.corrections-seeded')) return
    localStorage.setItem('test.corrections-seeded', '1')
    localStorage.setItem(key, JSON.stringify(log))
    localStorage.setItem('huiyi.language', language)
    localStorage.setItem('huiyi.pinyin-position', 'over')
  }, { key: KEY, log, language })
}

async function home(page: Page) {
  await page.goto('/#/')
  await expect(page.getByTestId('progress')).toBeVisible()
}

async function chooseFile(page: Page, file: unknown) {
  await page.locator('input[type=file]').setInputFiles({
    name: 'huiyi-progress.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)),
  }, { timeout: 8000 })
}

async function download(page: Page, name = 'Download progress') {
  const received = page.waitForEvent('download')
  await page.getByRole('button', { name, exact: true }).click()
  return JSON.parse(readFileSync((await (await received).path())!, 'utf-8'))
}

function savedReports(page: Page): Promise<{ id: string; value: string; target: typeof target }[]> {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('huiyi')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const read = db.transaction('about').objectStore('about').get('history')
      read.onerror = () => { db.close(); reject(read.error) }
      read.onsuccess = () => { db.close(); resolve(read.result.reports?.records ?? []) }
    }
  }))
}

function recordEvidence(info: TestInfo, name: string, details: object) {
  const folder = process.env.HUIYI_FAMILIARITY_EVIDENCE
  if (folder) writeFileSync(join(folder, `${info.project.name}-${name}.json`), JSON.stringify(details, null, 2))
}

const dates = (events: readonly object[]) => [...replay(events as LearnerEvent[]).cards].map(([key, card]) => [key, card.due])

async function reportTransaction(page: Page, delay: number) {
  await page.evaluate(delay => {
    const real = IDBDatabase.prototype.transaction
    IDBDatabase.prototype.transaction = function (names, mode, options) {
      const tx = real.call(this, names, mode, options)
      if (mode === 'readwrite') {
        const until = performance.now() + delay
        const table = tx.objectStore('about')
        const hold = () => { if (performance.now() < until) table.count().onsuccess = hold }
        hold()
      }
      return tx
    }
  }, delay)
}

for (const input of ['pointer', 'touch'] as const) {
  for (const width of [320, 375]) {
    test.describe(`F1 ${input} at ${width}px`, () => {
      test.use({ viewport: { width, height: 844 }, hasTouch: input === 'touch', isMobile: input === 'touch', deviceScaleFactor: input === 'touch' ? 3 : 1 })
      for (const mode of ['normal', 'delayed', 'failed'] as const) {
        for (const [index, value] of ['use', 'understand'].entries()) {
          test(`${mode} save for ${value} stays separate from grading`, async ({ context, page }, info) => {
            test.skip(!enabled, 'Requires the separately enabled local identity preview.')
            const pack = JSON.parse(readFileSync(fixture!, 'utf-8'))
            await context.route('**/huiyi-private-familiarity.json', route => route.fulfill({ json: pack }))
            const lessons = JSON.parse(readFileSync(join(process.env.HUIYI_DATA!, 'lessons.json'), 'utf-8')) as { number: number; word: string; pinyin: string }[]
            const anchor = lessons.find(lesson => lesson.word === target.word)!
            const placed: LearnerEvent[] = lessons.filter(lesson => lesson.number < anchor.number).map(({ number, word, pinyin }) => ({
              kind: 'lesson', lesson: number, word, pinyin, recognition: 'placed', readings: [],
              at: new Date(NOW - 86400000).toISOString(), check_in_days: 30,
            }))
            await seed(context, placed, 'zh-pinyin')
            await home(page)
            await expect(page.locator('html')).toHaveAttribute('data-pinyin', 'over')
            const before = await savedEvents(page)
            expect(before).toHaveLength(placed.length)
            const beforeDates = dates(before)
            await pressAndSettle(page.locator('.cta'))
            const card = page.getByTestId('lesson-card')
            await expect(card.locator('[data-word="尴尬"]')).toBeVisible()
            const sense = card.getByTestId('familiarity-sense')
            await expect(sense).toHaveCount(0)
            await card.locator('.question button').last().click()
            await sense.locator('summary').click()
            const button = sense.locator('.tool-row button').nth(index)
            await button.scrollIntoViewIfNeeded()
            // Match F's stable starting point before sampling screen coordinates.
            await page.waitForTimeout(300)
            const box = (await button.boundingBox())!
            const point = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) }
            const readPoint = () => page.evaluate(({ x, y }) => {
              const hit = document.elementFromPoint(x, y)?.closest('button')
              return hit?.closest('.question') ? 'grade' : hit?.closest('.familiarity-options') ? 'report' : null
            }, point)
            expect(await readPoint()).toBe('report')
            if (mode === 'delayed') await reportTransaction(page, 450)
            if (mode === 'failed') await failSaves(page, true)
            await page.evaluate(() => {
              const trace = { recovery: false, touches: 0 }
              Object.assign(window, { familiarityTrace: trace })
              window.addEventListener('touchstart', () => { trace.touches++ }, { passive: true })
              new MutationObserver(records => {
                trace.recovery ||= records.some(record => [...record.addedNodes].some(node => node instanceof Element &&
                  (node.matches('[data-testid="report-recovery"]') || !!node.querySelector('[data-testid="report-recovery"]'))))
              }).observe(document.body, { subtree: true, childList: true })
            })
            const tap = () => input === 'touch' ? page.touchscreen.tap(point.x, point.y) : page.mouse.click(point.x, point.y)
            await tap()
            await page.waitForTimeout(200)
            const secondTarget = await readPoint()
            await tap()

            const recovery = page.getByTestId('report-recovery')
            const pendingDraft = () => page.evaluate(key => {
              const note = localStorage.getItem(key)
              return note === null ? [] : JSON.parse(note).history.records as unknown[]
            }, noteKey)
            const expectedReport = [expect.objectContaining({ value, target })]
            if (mode === 'failed') {
              await expect(recovery).toBeVisible()
              expect(await pendingDraft()).toEqual(expectedReport)
              expect(await savedReports(page)).toEqual([])
              expect(await card.evaluate(element =>
                !!(element.compareDocumentPosition(document.querySelector('[data-testid="report-recovery"]')!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true)
            } else {
              await expect.poll(() => savedReports(page)).toEqual(expectedReport)
              await expect(recovery).toHaveCount(0)
            }
            const after = await savedEvents(page)
            const trace = await page.evaluate(() => (window as unknown as { familiarityTrace: { recovery: boolean; touches: number } }).familiarityTrace)
            expect(await page.evaluate(key => localStorage.getItem(key), gradeNoteKey)).toBeNull()
            expect.soft(trace.recovery).toBe(mode === 'failed')
            expect.soft(trace.touches).toBe(input === 'touch' ? 2 : 0)
            expect.soft(secondTarget).not.toBe('grade')
            expect.soft(after).toEqual(before)
            expect.soft(dates(after)).toEqual(beforeDates)
            await expect(card.locator('[data-word="尴尬"]')).toBeVisible()
            if (mode === 'failed') await failSaves(page, false)
            const got = card.locator('.question button').last()
            await got.focus()
            await expect(got).toBeFocused()
            await got.press('Enter')
            await expect.poll(async () => (await savedEvents(page)).filter(event => event.word === target.word && event.kind === 'lesson').map(event => event.recognition))
              .toEqual(['read_correct'])
            const final = await savedEvents(page)
            const newEvents = final.filter(event => event.word === target.word)
            expect(newEvents.map(event => event.kind)).toEqual(['lesson', 'vocab'])
            expect(await savedReports(page)).toEqual(mode === 'failed' ? [] : expectedReport)
            expect(await pendingDraft()).toEqual(mode === 'failed' ? expectedReport : [])
            recordEvidence(info, `${input}-${width}-${mode}-${value}`, {
              secondTarget, trace, report: { value, durable: mode !== 'failed' },
              eventCountBefore: before.length, eventCountAfterTaps: after.length,
              sampleDueBefore: beforeDates[0], sampleDueAfter: dates(after)[0],
              deliberateGrade: newEvents[0].recognition,
            })
          })
        }
      }
    })
  }
}

async function openOrphan(context: BrowserContext, page: Page) {
  await seed(context, [review])
  await home(page)
  await page.evaluate(({ key, report }) => localStorage.setItem(key, JSON.stringify({
    generation: 'retired-history', history: { version: 1, records: [report] },
  })), { key: noteKey, report })
  await page.reload()
  await expect(page.getByTestId('report-recovery')).toContainText('reset or replaced')
}

async function discardReport(page: Page) {
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: 'Discard pending spoken report' }).click()
}

for (const action of ['reset', 'import', 'failed refresh'] as const) {
  test(`F2 ${action} directly after discarding an orphaned report`, async ({ context, page }, info) => {
    await openOrphan(context, page)
    const before = await savedEvents(page)
    if (action === 'import') {
      await page.getByRole('link', { name: 'Import progress' }).click()
    } else if (action === 'failed refresh') {
      await page.evaluate(() => {
        Object.assign(window, { correctionOpen: IDBFactory.prototype.open })
        IDBFactory.prototype.open = () => { throw new DOMException('blocked for recovery check', 'SecurityError') }
      })
    }
    await discardReport(page)

    if (action === 'failed refresh') {
      const problem = page.getByTestId('progress-problem')
      await expect(problem).toBeVisible()
      await page.evaluate(() => {
        IDBFactory.prototype.open = (window as unknown as { correctionOpen: typeof IDBFactory.prototype.open }).correctionOpen
      })
      await problem.getByRole('button', { name: 'Try again', exact: true }).click()
      await expect(page.getByTestId('progress')).toBeVisible()
      expect(await savedEvents(page)).toEqual(before)
    }

    if (action === 'import') {
      const next = { ...review, word: '他', pinyin: 'ta1' }
      await chooseFile(page, [next])
      await expect(page.getByTestId('import-preview')).toBeVisible()
      await page.getByRole('button', { name: 'Combine both' }).click()
      await expect(page.getByTestId('import')).toHaveAttribute('data-stage', 'done')
      const merged = await savedEvents(page)
      expect(merged).toHaveLength(before.length + 1)
      expect(merged).toEqual(expect.arrayContaining([...before, expect.objectContaining({ word: '他', answer: 'got' })]))
    } else {
      page.once('dialog', dialog => dialog.accept())
      await page.getByRole('button', { name: 'Reset progress', exact: true }).click()
      await expect.poll(() => savedEvents(page)).toEqual([])
    }
    await page.reload()
    await home(page)
    await expect(page.getByTestId('report-recovery')).toHaveCount(0)
    expect(await page.evaluate(key => localStorage.getItem(key), noteKey)).toBeNull()
    expect(await savedReports(page)).toEqual([])
    const file = await download(page)
    expect(file.events.length).toBe(action === 'import' ? 2 : 0)
    recordEvidence(info, `discard-${action.replaceAll(' ', '-')}`, { before: before.length, afterReload: file.events.length, reports: file.reports?.records ?? [] })
  })
}

for (const scenario of ['no import', 'reports', 'reports at expiry', 'mixed', 'non-grade event', 'cancelled', 'invalid file', 'failed write', 'combine', 'add', 'replace', 'reset'] as const) {
  test(`F3 preserves the exposure policy after ${scenario}`, async ({ context, page }, info) => {
    const existing = scenario === 'combine' || scenario === 'add' || scenario === 'replace' || scenario === 'reset'
    await seed(context, existing ? [review] : [])
    await page.goto('/#/word/的')
    await expect(page.getByTestId('word-page')).toBeVisible()
    await expect.poll(() => page.evaluate(() => Object.keys(localStorage).some(key => key.startsWith('huiyi.cue.') && key.includes('/w:的|')))).toBe(true)
    const history = () => page.evaluate(key => sessionStorage.getItem(key), historyKey)
    const originalHistory = await history()
    expect(originalHistory).toBeTruthy()
    await page.evaluate(key => sessionStorage.setItem(key, 'synthetic-placement-draft'), draftKey)
    const draft = () => page.evaluate(key => sessionStorage.getItem(key), draftKey)

    if (scenario === 'reports' || scenario === 'reports at expiry') await context.clock.setFixedTime(NOW + 20 * 60_000)
    if (scenario === 'reset') {
      await home(page)
      page.once('dialog', dialog => dialog.accept())
      await page.getByRole('button', { name: 'Reset progress', exact: true }).click()
      await expect.poll(history).not.toBe(originalHistory)
    } else if (scenario !== 'no import') {
      const incoming = scenario === 'mixed' ? await legacyEvents([review])
        : scenario === 'non-grade event' ? await legacyEvents([{ kind: 'vocab', word: '不', pinyin: 'bu4', answer: 'known', at }]) : []
      let names: string[] = []
      if (scenario === 'add') {
        await home(page)
        names = (await download(page)).names
      }
      await page.goto('/#/import')
      await chooseFile(page, scenario === 'invalid file' ? { ...backup(), events: [{ malformed: true }] } : { ...backup(incoming), names })
      const imported = page.getByTestId('import')
      if (scenario === 'invalid file') {
        await expect(imported).toHaveAttribute('data-stage', 'choose')
        await expect(imported.getByRole('alert')).toBeVisible()
      } else {
        const plan = page.getByTestId('import-preview')
        await expect(plan).toHaveAttribute('data-relation', scenario === 'add' ? 'same' : existing ? 'other' : 'empty')
        if (scenario === 'non-grade event') await expect(plan.getByTestId('import-answers')).toHaveText('0')
        if (scenario === 'replace') {
          await plan.getByRole('button', { name: 'Replace my progress' }).click()
          await page.getByRole('button', { name: 'Delete and replace' }).click()
        } else {
          const action = scenario === 'cancelled' ? 'Cancel' : scenario === 'add' ? 'Add to my progress' : existing ? 'Combine both' : 'Import'
          if (scenario === 'failed write') await failSaves(page, true)
          await plan.getByRole('button', { name: action, exact: true }).click()
          if (scenario === 'failed write') {
            await expect(imported.getByRole('alert')).toContainText('The import was not saved')
            await failSaves(page, false)
          }
        }
        await expect(imported).toHaveAttribute('data-stage', scenario === 'cancelled' || scenario === 'failed write' ? 'choose' : 'done')
      }
    }

    const changed = !['no import', 'cancelled', 'invalid file', 'failed write'].includes(scenario)
    if (changed) {
      await expect.poll(history).not.toBe(originalHistory)
      await expect.poll(draft).toBeNull()
    } else {
      expect(await history()).toBe(originalHistory)
      expect(await draft()).toBe('synthetic-placement-draft')
    }
    const stored = await savedReports(page)
    expect(stored.length).toBe(changed && scenario !== 'reset' ? 1 : 0)
    await home(page)
    await page.reload()
    if (scenario === 'reports' || scenario === 'reports at expiry') {
      // The 的 entry stayed on screen until minute 20, so its wait ends at minute 50.
      await context.clock.setFixedTime(NOW + (scenario === 'reports' ? 29 : 50) * 60_000)
    }
    await pressAndSettle(page.locator('.cta'))
    const card = page.getByTestId('lesson-card')
    await expect(card.locator('[data-word="的"]')).toBeVisible()
    await card.getByRole('button', { name: 'Show answer', exact: true }).click()
    const got = card.getByRole('button', { name: 'Got it', exact: true })
    const independent = ['reports at expiry', 'mixed', 'non-grade event', 'replace', 'reset'].includes(scenario)
    if (independent) await got.click()
    else {
      await expect(got).toHaveCount(0)
      await card.getByRole('button', { name: 'Continue', exact: true }).click()
    }
    const recognition = async () => (await savedEvents(page)).filter(event => event.kind === 'lesson' && event.word === '的').map(event => event.recognition)
    await expect.poll(recognition).toEqual([independent ? 'read_correct' : 'not_yet'])
    recordEvidence(info, `exposure-${scenario.replaceAll(' ', '-')}`, {
      minutesSinceLookup: await page.evaluate(now => (Date.now() - now) / 60000, NOW),
      historyChanged: changed, reports: stored.length, recognition: await recognition(),
    })
  })
}
