// Assessment integrity: what is saved, and when the card is next due, after an
// answer was seen before its question. IDs refer to the Step 4 acceptance
// matrix (docs/roadmap.md, "Step 4 assistance correction"). A due 尴尬 review stands at step 1,
// due 3 days after its first success. Helped, it stays there or is held with
// no grade. Unaided, it moves to step 2, due 7 days after the answer (day 11).
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { pressAndSettle, lessonWords } from './heard.ts'
import { replay, type LearnerEvent } from '../src/model/learner.ts'
import { KEY, savedEvents } from './saved.ts'

const MINUTE = 60_000
const DAY = 86_400_000
const T0 = Date.UTC(2026, 11, 20, 12)
const at = (ms: number) => new Date(ms).toISOString()
const DUE = [{ kind: 'review', card: 'read', word: '尴尬', pinyin: 'gan1 ga4', answer: 'got', first: true, at: at(T0 - 4 * DAY) }]
const he = { kind: 'lesson', lesson: 13, word: '他', pinyin: 'ta1', readings: ['他|ta1'], recognition: 'read_correct', at: at(T0 - 25 * 60 * MINUTE) }
const CHOICE = [he, { ...he, lesson: 22, word: '她', readings: ['她|ta1'], recognition: 'placed' }]
const MEANING = [he, { kind: 'vocab', word: '他', pinyin: 'ta1', answer: 'new', at: he.at }]

/** How this tab's cue storage fails. Kept in window.name: per tab, across reloads, and changeable while a page is open. */
interface Failure {
  local?: 'get' | 'set' | 'getter' | 'one item' // one item: only cues naming 他 cannot be read
  session?: 'get' | 'set' | 'getter'
}
function injectFailures() {
  const failure = () => { try { return JSON.parse(window.name || '{}') as Record<string, string> } catch { return {} } }
  const refuse = () => { throw new DOMException('refused', 'SecurityError') }
  const local = window.localStorage
  const session = window.sessionStorage
  const { getItem, setItem, key } = Storage.prototype
  const mode = (area: Storage, key: string) => !/^huiyi\.(cue|tab)/.test(key) ? undefined : area === local ? failure().local : failure().session
  Storage.prototype.getItem = function (key) {
    const failing = mode(this, key)
    return failing === 'get' || (failing === 'one item' && key.includes('他')) ? refuse() as never : getItem.call(this, key)
  }
  Storage.prototype.setItem = function (key, value) {
    return mode(this, key) === 'set' ? refuse() : setItem.call(this, key, value)
  }
  // Browsers list items in different orders: the unreadable ones come first, so that they cannot hide the rest unnoticed.
  Storage.prototype.key = function (index) {
    if (this !== local || failure().local !== 'one item') return key.call(this, index)
    return Object.keys(local).sort((a, b) => Number(b.includes('他')) - Number(a.includes('他')))[index] ?? null
  }
  for (const [name, area] of [['localStorage', local], ['sessionStorage', session]] as const) {
    Object.defineProperty(window, name, { configurable: true, get: () => failure()[name === 'localStorage' ? 'local' : 'session'] === 'getter' ? refuse() : area })
  }
}
const fail = (page: Page, failure: Failure) => page.evaluate(value => { window.name = value }, JSON.stringify(failure))
const minute = (context: BrowserContext, minutes: number) => context.clock.setFixedTime(T0 + minutes * MINUTE)

async function open(context: BrowserContext, log: object[]): Promise<Page> {
  await minute(context, 0)
  await context.addInitScript(injectFailures)
  await context.addInitScript(([key, text]) => {
    if (localStorage.getItem('test.seeded')) return
    localStorage.setItem('test.seeded', '1')
    localStorage.setItem(key, text)
  }, [KEY, JSON.stringify(log)])
  const page = await context.newPage()
  await page.goto('/')
  await expect(page.locator('.cta')).toBeVisible()
  return page
}

/** Another tab shows a word's full entry; its cues are written before this returns. */
async function lookUp(context: BrowserContext, word: string): Promise<Page> {
  const tab = await context.newPage()
  await tab.goto('/#/word/' + word)
  await expect(tab.getByTestId('word-page')).toBeVisible()
  await expect.poll(() => tab.evaluate(word => Object.keys(localStorage).some(key => key.startsWith('huiyi.cue.') && key.includes('/w:' + word + '|')), word)).toBe(true)
  return tab
}

/** Closes the other tabs and loads the app again in this one, which then saves. */
async function reload(page: Page) {
  for (const other of page.context().pages()) if (other !== page) await other.close()
  await page.goto('/')
  await page.reload()
  await expect(page.locator('.cta')).toBeVisible()
  await settle(page)
}
const settle = (page: Page) => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 50))))
const go = async (page: Page, hash: string) => {
  await page.evaluate(hash => { location.hash = hash }, hash)
  await settle(page)
}
const review = (page: Page) => pressAndSettle(page.locator('.review-action'))
const show = (page: Page) => page.getByRole('button', { name: 'Show answer', exact: true }).click()
const got = (page: Page) => page.getByRole('button', { name: /^Got it/ }).click()

const answers = async (page: Page, word: string) => (await savedEvents(page))
  .filter(event => !event.device.startsWith('v1-') && event.word === word && event.kind !== 'vocab')
  .map(event => (event.recognition ?? event.answer) + (event.primed ? ' primed' : ''))
/** The replayed card: its step and the days from `from` until it is due. */
async function card(page: Page, key: string, from = T0) {
  const state = replay((await savedEvents(page)) as unknown as LearnerEvent[]).cards.get(key)
  return { step: state?.step, days: state && (state.due - from) / DAY }
}
const READ = 'read|尴尬|gan1 ga4'

async function expectHeld(page: Page) {
  await expect(page.locator('.review-action')).toBeDisabled()
  await expect(page.getByTestId('held')).toBeVisible()
  expect(await answers(page, '尴尬')).toEqual([])
  expect(await card(page, READ, T0 - 4 * DAY)).toEqual({ step: 1, days: 3 })
}
async function expectGrade(page: Page, credit: 'assisted' | 'unaided', minutes: number) {
  await show(page)
  await got(page)
  await expect.poll(() => answers(page, '尴尬')).toEqual([credit === 'assisted' ? 'got primed' : 'got'])
  expect(await card(page, READ, T0 - 4 * DAY)).toEqual(credit === 'assisted' ? { step: 1, days: 3 } : { step: 2, days: 11 + minutes * MINUTE / DAY })
}
/** After a reload: held without a grade, or graded as assisted. Never an unaided success. */
async function expectNoCredit(page: Page, minutes: number) {
  if (await page.locator('.review-action').isDisabled()) return expectHeld(page)
  await review(page)
  await expectGrade(page, 'assisted', minutes)
}
async function expectUnaided(page: Page, minutes: number) {
  await review(page)
  await expectGrade(page, 'unaided', minutes)
}

// ---- F1: a card being relearned repeats an answer just seen on purpose ----

const kinds = [
  { kind: 'choice', log: CHOICE, key: 'choose|他|ta1' },
  { kind: 'meaning', log: MEANING, key: 'meaning|他|ta1' },
] as const
const respond = async (page: Page, kind: 'choice' | 'meaning', right: boolean) => {
  const question = page.getByTestId(kind + '-card')
  if (kind === 'choice') {
    await question.getByRole('button', { name: right ? '他' : '她', exact: true }).click()
    if (!right) await question.getByRole('button', { name: 'Continue' }).click()
  } else {
    await question.locator('.primary').click()
    await question.locator(right ? '.good' : '.bad').click()
  }
}
/** Answers whatever comes before the retry of 他, as a guided session mixes it in. */
async function reachRetry(page: Page, kind: 'choice' | 'meaning') {
  for (let cards = 0; cards < 8; cards++) {
    await settle(page)
    if (await page.getByTestId(kind + '-card').getByText('he; him; his').or(page.getByTestId('meaning-card')).count()) return
    if (await page.getByTestId('lesson-card').count()) {
      await page.getByRole('button', { name: 'Not yet' }).click()
      await page.getByRole('button', { name: 'Continue' }).click()
    } else if (await page.getByTestId('read-card').count()) {
      await show(page)
      await got(page)
    } else break
  }
  throw new Error('The missed card was never asked again.')
}

for (const { kind, log, key } of kinds) {
  test(`${kind === 'choice' ? 'L1' : 'L2'} a missed ${kind} is asked again in the session, and a right retry advances it`, async ({ context }) => {
    const page = await open(context, log)
    await pressAndSettle(page.locator('.cta'))
    await respond(page, kind, false)
    await expect.poll(() => answers(page, '他')).toEqual(['missed'])
    await reachRetry(page, kind)
    await respond(page, kind, true)
    await expect.poll(() => answers(page, '他')).toEqual(['missed', 'got'])
    expect(await card(page, key)).toEqual({ step: 0, days: 1 })
  })

  test(`X6 a missed ${kind} is offered at once in a new session, also after its retry was abandoned`, async ({ context }) => {
    const page = await open(context, log)
    await review(page)
    await respond(page, kind, false)
    await expect.poll(() => answers(page, '他')).toEqual(['missed'])
    await reload(page)
    await expect(page.locator('.review-action')).toBeEnabled()
    await review(page)
    // Reveal the retry, then leave without a grade.
    const question = page.getByTestId(kind + '-card')
    if (kind === 'choice') await question.getByRole('button', { name: '她', exact: true }).click()
    else await question.locator('.primary').click()
    await settle(page)
    await reload(page)
    await review(page)
    await respond(page, kind, true)
    await expect.poll(() => answers(page, '他')).toEqual(['missed', 'got'])
    expect(await card(page, key)).toEqual({ step: 0, days: 1 })
  })

  test(`control: an ordinary ${kind} whose answer was seen and abandoned is held, with no grade`, async ({ context }) => {
    const page = await open(context, log)
    await review(page)
    const question = page.getByTestId(kind + '-card')
    if (kind === 'choice') await question.getByRole('button', { name: '她', exact: true }).click()
    else await question.locator('.primary').click()
    await settle(page)
    await reload(page)
    await expect(page.locator('.review-action')).toBeDisabled()
    expect(await answers(page, '他')).toEqual([])
    await minute(context, 30)
    await reload(page)
    await expect(page.locator('.review-action')).toBeEnabled()
  })
}

test('L3 a missed reading is asked again in the session, and a right retry advances it', async ({ context }) => {
  const page = await open(context, DUE)
  await pressAndSettle(page.locator('.cta'))
  await show(page)
  await page.getByRole('button', { name: 'Missed' }).click()
  for (let lessons = 0; lessons < 3; lessons++) {
    await page.getByRole('button', { name: 'Not yet' }).click()
    await page.getByRole('button', { name: 'Continue' }).click()
  }
  await expect(page.getByTestId('read-card')).toContainText('尴')
  await show(page)
  await got(page)
  await expect.poll(() => answers(page, '尴尬')).toEqual(['missed', 'got'])
  expect(await card(page, READ)).toEqual({ step: 0, days: 1 })
})

test('L6 a reading being relearned is asked again at once after an abandoned reveal', async ({ context }) => {
  const page = await open(context, [{ ...DUE[0], answer: 'missed', at: at(T0 - MINUTE) }])
  await review(page)
  await show(page)
  await settle(page)
  await reload(page)
  await review(page)
  await show(page)
  await got(page)
  await expect.poll(() => answers(page, '尴尬')).toEqual(['got'])
  expect(await card(page, READ)).toEqual({ step: 0, days: 1 })
})

// ---- F2: a lesson's answer is a reveal too ----

for (const [id, button] of [['L4', 'Show answer'], ['L5', 'Not yet']] as const) {
  test(`${id} a lesson abandoned after “${button}” cannot be read correctly at once`, async ({ context }) => {
    const page = await open(context, [])
    await pressAndSettle(page.locator('.cta'))
    await page.getByRole('button', { name: button, exact: true }).click()
    await expect(page.locator('.lesson-card rt').first()).toBeVisible()
    await reload(page)
    await pressAndSettle(page.locator('.cta'))
    await show(page)
    await expect(page.locator('.lesson-card .good')).toHaveCount(0)
    await expect(page.locator('.lesson-card')).toContainText('You saw this reading recently')
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect.poll(() => answers(page, '的')).toEqual(['not_yet primed'])
    expect((await card(page, 'read|的|de5')).step).toBe(-1)
  })
}

test('control: uninterrupted lessons still save read_correct, one after another and after a pause', async ({ context }) => {
  const page = await open(context, [])
  await pressAndSettle(page.locator('.cta'))
  for (const word of ['的', '了', '我']) {
    await expect(page.locator('.lesson-card .hanzi-large')).toContainText(word)
    await show(page)
    if (word === '了') { // the paused card keeps its own unaided attempt
      await go(page, '#/')
      await pressAndSettle(page.locator('.cta'))
    }
    await got(page)
    await expect.poll(() => answers(page, word)).toEqual(['read_correct'])
  }
  expect(await card(page, 'read|的|de5')).toEqual({ step: 1, days: 3 })
})

test('X7 a first reading revealed, abandoned and then right is primed, not an unaided first success', async ({ context }) => {
  const placed = (lesson: number, word: string, pinyin: string) => ({ ...he, lesson, word, pinyin, readings: [word + '|' + pinyin], recognition: 'placed', check_in_days: 9 })
  const page = await open(context, [placed(4, '是', 'shi4'), placed(7, '不', 'bu4')])
  await pressAndSettle(page.locator('.cta'))
  await expect(page.getByTestId('read-card')).toHaveAttribute('data-kind', 'first-read')
  await show(page)
  await settle(page)
  await reload(page)
  await pressAndSettle(page.locator('.cta'))
  await show(page)
  await got(page)
  await expect.poll(() => answers(page, '不是')).toEqual(['got primed'])
  expect(await card(page, 'read|不是|bu4 shi4')).toEqual({ step: 0, days: 1 })
})

// ---- F3: every cue keeps its own time, wherever it can be kept ----

const FAILURES: [string, Failure][] = [
  ['local reads fail', { local: 'get' }],
  ['all cue reads fail', { local: 'get', session: 'get' }],
  ['the local getter throws', { local: 'getter' }],
  ['both getters throw', { local: 'getter', session: 'getter' }],
]
/** A 尴尬 review is open, another word's cue exists, and at minute 0 this tab notices that it cannot read cues. */
async function openWithFailure(context: BrowserContext, failure: Failure) {
  const page = await open(context, DUE)
  await lookUp(context, '他')
  await review(page)
  await fail(page, failure)
  await go(page, '#/progress')
  await go(page, '#/practice')
  return page
}

for (const [name, failure] of FAILURES) {
  test(`S-tab ${name}: another tab shows the answer at minute 29, the open question at 31 is assisted`, async ({ context }) => {
    const page = await openWithFailure(context, failure)
    await minute(context, 29)
    await lookUp(context, '尴尬')
    await settle(page)
    await minute(context, 31)
    await expectGrade(page, 'assisted', 31)
  })

  test(`S-tab-recovered ${name}: the same answer still holds the review once storage works`, async ({ context }) => {
    const page = await openWithFailure(context, failure)
    await minute(context, 29)
    await lookUp(context, '尴尬')
    await settle(page)
    await minute(context, 31)
    await fail(page, {})
    await reload(page)
    await expectHeld(page)
  })

  test(`S-none ${name}: with no such cue, minute 31 is unaided`, async ({ context }) => {
    const page = await openWithFailure(context, failure)
    await minute(context, 31)
    await expectGrade(page, 'unaided', 31)
  })
}

test('S-tab-reload local reads still fail after a reload at minute 31: no credit until 30 minutes from the cue', async ({ context }) => {
  const page = await openWithFailure(context, { local: 'get' })
  await minute(context, 29)
  await lookUp(context, '尴尬')
  await settle(page)
  await minute(context, 31)
  await reload(page) // closes the other tab: its entry was on screen until now
  await expectHeld(page)
  await minute(context, 61 - 1 / MINUTE)
  await reload(page)
  await expectHeld(page)
  await minute(context, 61)
  await reload(page)
  await expectUnaided(page, 61)
})

for (const [name, failure] of FAILURES.slice(0, 3)) {
  test(`S-blind ${name}: this tab's reveal at minute 29 holds a recovered reload at 31`, async ({ context }) => {
    const page = await openWithFailure(context, failure)
    await minute(context, 29)
    await show(page)
    await settle(page)
    await minute(context, 31)
    await fail(page, {})
    await reload(page)
    await expectHeld(page)
  })
}

test('X4 local reads keep failing: an answer on screen until minute 31 holds the review until exactly 61', async ({ context }) => {
  const page = await openWithFailure(context, { local: 'get' })
  await minute(context, 29)
  await show(page)
  await settle(page)
  for (const minutes of [31, 61 - 1 / MINUTE]) {
    await minute(context, minutes)
    await reload(page)
    await expectHeld(page)
  }
  await minute(context, 61)
  await reload(page)
  await expectUnaided(page, 61)
})

test('clock set back: a second reveal counts from its own time, although the first is now in the future', async ({ context }) => {
  const page = await open(context, DUE)
  await minute(context, 10)
  await review(page)
  await show(page)
  await settle(page)
  await reload(page)
  await expectHeld(page)
  await minute(context, 5)
  await reload(page)
  await review(page) // a future time alone is ignored, so the review is offered
  await show(page)
  await pressAndSettle(page.getByRole('button', { name: 'End session' }))
  await expectHeld(page) // at once, on the same page
  for (const minutes of [5.5, 10, 35 - 1 / MINUTE]) {
    await minute(context, minutes)
    await reload(page)
    await expectHeld(page)
  }
  await minute(context, 35)
  await reload(page)
  await expectUnaided(page, 35)
})

test('S-none reload: a lasting failure gives one gap, which a reload does not restart', async ({ context }) => {
  const page = await openWithFailure(context, { local: 'get' })
  await minute(context, 20)
  await reload(page)
  await minute(context, 31)
  await reload(page)
  await expectUnaided(page, 31)
})

test('S10 reads recover, the answer is revealed, then reads fail again: no credit', async ({ context }) => {
  const page = await openWithFailure(context, { local: 'get' })
  await minute(context, 5)
  await fail(page, {})
  await minute(context, 29)
  await show(page)
  await settle(page)
  await minute(context, 31)
  await fail(page, { local: 'get' })
  await reload(page)
  await expectNoCredit(page, 31)
})

for (const [id, failure] of [['S11 one unrelated cue cannot be read', { local: 'one item' }], ['S12 cue reads fail from the start', { local: 'get' }]] as const) {
  test(`${id} in a new tab: an answer shown elsewhere gives no credit`, async ({ context }) => {
    const first = await open(context, DUE)
    await lookUp(context, '他')
    await lookUp(context, '尴尬')
    const page = await context.newPage()
    await page.goto('/MIT-hsk30.txt') // this tab fails before the app first loads in it
    await fail(page, failure)
    await first.close()
    await minute(context, 5)
    await reload(page)
    if (id.startsWith('S12')) {
      await review(page)
      await expectGrade(page, 'assisted', 5)
    } else await expectNoCredit(page, 5)
  })
}

test('S13 reads recover with no cue for this word: a real success counts', async ({ context }) => {
  const page = await openWithFailure(context, { local: 'get' })
  await minute(context, 1)
  await fail(page, {})
  await minute(context, 5)
  await expectGrade(page, 'unaided', 5)
})

for (const [id, failure] of [['S14 ordinary storage', {}], ['S15 session storage alone blocked', { session: 'getter' }]] as [string, Failure][]) {
  test(`${id}: an ordinary review counts`, async ({ context }) => {
    const page = await open(context, DUE)
    await fail(page, failure)
    await reload(page)
    await expectUnaided(page, 0)
  })
}

test('X5 a right choice in a gap saves nothing and stays due; after the gap it counts', async ({ context }) => {
  const page = await open(context, CHOICE)
  await lookUp(context, '的')
  await review(page)
  await fail(page, { local: 'get' })
  await respond(page, 'choice', true)
  await expect(page.getByTestId('choice-card')).toHaveCount(0)
  expect(await answers(page, '他')).toEqual([])
  await fail(page, {})
  await minute(context, 31)
  await reload(page)
  await review(page)
  await respond(page, 'choice', true)
  await expect.poll(() => answers(page, '他')).toEqual(['got'])
  expect(await card(page, 'choose|他|ta1')).toEqual({ step: 1, days: 3 + 31 * MINUTE / DAY })
})

for (const gap of [true, false]) {
  test(gap ? 'a Quick Check answered in a gap is assisted and places nothing' : 'control: the same Quick Check with working storage places the word', async ({ context }) => {
    const page = await open(context, [])
    await go(page, '#/placement')
    const flow = page.getByTestId('placement')
    await flow.getByRole('button', { name: 'Begin' }).click()
    await flow.locator('.word-toggle').first().click()
    await flow.getByRole('button', { name: 'Next' }).click()
    await flow.getByRole('button', { name: /Stop tapping/ }).click()
    await flow.getByRole('button', { name: 'Quick check first' }).click()
    const word = await flow.locator('.hanzi-large').textContent()
    const display = lessonWords().find(each => each.simplified === word)!.display
    if (gap) await fail(page, { local: 'get' })
    await flow.locator('.choice').filter({ has: page.getByText(display, { exact: true }) }).click()
    await expect(page.getByTestId('placement-result')).toBeVisible()
    await expect(flow.getByRole('button', { name: /^Apply placement/ })).toHaveCount(gap ? 0 : 1)
    const draft = await page.evaluate(() => JSON.parse(sessionStorage.getItem('huiyi.placement.v1')!).draft)
    expect(Object.values(draft.answers)).toEqual([{ first: display, selected: display, assisted: gap }])
    expect(await savedEvents(page)).toEqual([])
  })
}

// ---- F4: combining continues the same learner's progress ----

const FILE = JSON.stringify({ app: 'huiyi', schema: 1, names: ['elsewhere'], replaced: [],
  events: [{ kind: 'skip', word: '行', pinyin: 'hang2', id: 's1', device: 'other', sequence: 1, at: at(T0 - DAY) }] })
async function choose(page: Page) {
  await go(page, '#/import')
  await page.locator('input[type=file]').setInputFiles({ name: 'huiyi-progress.json', mimeType: 'application/json', buffer: Buffer.from(FILE) })
  await expect(page.getByTestId('import-preview')).toBeVisible()
}
async function importFile(page: Page, how: 'combine' | 'replace') {
  await choose(page)
  await page.getByRole('button', { name: how === 'combine' ? 'Combine both' : 'Replace my progress' }).click()
  if (how === 'replace') await page.getByRole('button', { name: 'Delete and replace' }).click()
  await expect(page.getByTestId('import')).toContainText('Imported')
}

test('L7 combining a file keeps an abandoned reveal, until 30 minutes from when it left the screen', async ({ context }) => {
  const page = await open(context, DUE)
  await review(page)
  await show(page)
  await settle(page)
  await minute(context, 10)
  await reload(page)
  await expectHeld(page)
  await importFile(page, 'combine')
  await go(page, '#/')
  await expectHeld(page)
  await minute(context, 40 - 1 / MINUTE)
  await reload(page)
  await expectHeld(page)
  await minute(context, 40)
  await reload(page)
  await expectUnaided(page, 40)
})

for (const away of [true, false]) {
  test(`L7 a second tab that ${away ? 'was away during' : 'stayed open through'} the combine keeps a cue only it holds`, async ({ context }) => {
    const page = await open(context, DUE)
    const second = await context.newPage()
    await second.goto('/')
    await expect(second.getByTestId('progress')).toBeVisible()
    await fail(second, { local: 'set' })
    await go(second, '#/word/尴尬')
    await expect(second.getByTestId('word-page')).toContainText(/gān\s*gà/)
    expect(await second.evaluate(() => Object.keys(localStorage).some(key => key.includes('尴尬')))).toBe(false)
    if (away) await second.goto('about:blank')
    await minute(context, 10)
    await importFile(page, 'combine')
    if (!away) await expect.poll(async () => (await savedEvents(second)).length).toBe(2)
    await minute(context, 30 - 1 / MINUTE)
    await reload(second) // closes the first tab: this one now saves
    await expectHeld(second)
    // A tab that stayed on the entry showed it until the reload just above.
    const free = away ? 30 : 60
    if (!away) {
      await minute(context, free - 2 / MINUTE)
      await reload(second)
      await expectHeld(second)
    }
    await minute(context, free)
    await reload(second)
    await expectUnaided(second, free)
  })
}

for (const how of ['combine', 'replace'] as const) {
  test(`${how} clears a Quick Check draft here and in another tab`, async ({ context }) => {
    const page = await open(context, DUE)
    const second = await context.newPage()
    await second.goto('/')
    await expect(second.getByTestId('progress')).toBeVisible()
    // Only the saving tab can take the check; the other holds one from when it was.
    await go(page, '#/placement')
    await page.getByRole('button', { name: 'Begin' }).click()
    await page.locator('.word-toggle').first().click()
    const draft = await page.evaluate(() => sessionStorage.getItem('huiyi.placement.v1'))
    await second.evaluate(draft => sessionStorage.setItem('huiyi.placement.v1', draft!), draft)
    await importFile(page, how)
    await go(page, '#/placement')
    await expect(page.getByTestId('placement')).toHaveAttribute('data-stage', 'intro')
    await expect.poll(() => second.evaluate(() => sessionStorage.getItem('huiyi.placement.v1'))).toBeNull()
  })
}

for (const action of ['reset', 'replace'] as const) {
  test(`a cancelled import changes nothing; ${action} removes the old history’s cues`, async ({ context }) => {
    const page = await open(context, DUE)
    await review(page)
    await show(page)
    await settle(page)
    await reload(page)
    await expectHeld(page)
    const cues = () => page.evaluate(() => [localStorage, sessionStorage].flatMap(area => Object.keys(area)).filter(key => key.includes('尴尬')))
    const before = await cues()
    expect(before.length).toBeGreaterThan(0)
    await choose(page)
    await page.getByRole('button', { name: 'Cancel' }).click()
    await go(page, '#/')
    await expectHeld(page)
    expect(await cues()).toEqual(before)
    if (action === 'replace') await importFile(page, 'replace')
    else {
      page.on('dialog', dialog => dialog.accept())
      await page.getByRole('button', { name: 'Reset progress' }).click()
      await expect.poll(async () => (await savedEvents(page)).length).toBe(0)
    }
    await expect.poll(cues).toEqual([])
  })
}

test('a failed combine keeps the progress, the cue and its hold', async ({ context }) => {
  const page = await open(context, DUE)
  await review(page)
  await show(page)
  await settle(page)
  await reload(page)
  await choose(page)
  await page.evaluate(() => {
    const real = IDBDatabase.prototype.transaction
    IDBDatabase.prototype.transaction = function (this: IDBDatabase, names, mode, options) {
      if (mode === 'readwrite') throw new DOMException('quota', 'QuotaExceededError')
      return real.call(this, names, mode, options)
    }
  })
  await page.getByRole('button', { name: 'Combine both' }).click()
  await expect(page.getByRole('alert')).toContainText('not saved')
  await go(page, '#/')
  await expectHeld(page)
})
