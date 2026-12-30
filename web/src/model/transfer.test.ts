// Files: what a download holds, and what importing one would do here.

import { describe, expect, it } from 'vitest'
import { legacyEvents, legacyLine, stampEvents, numberEvents, type ProgressEvent } from './events.ts'
import { namesOf, type About, type Saved } from './eventStore.ts'
import { DAY_MS } from './scheduler.ts'
import { FileError, fileText, planImport, readFile, unsavedText } from './transfer.ts'
import { lessonEvent, readEvent, START } from './testing.ts'

const LOG = [lessonEvent(1), readEvent('的', 'got', START + DAY_MS), readEvent('的', 'got', START + 8 * DAY_MS)]
const about = (change: Partial<About> = {}): About => ({ generation: 'G', device: 'A', lastSequence: 0, replaced: [], was: [], merged: [], next: [], copied: null, ...change })
const stamped = (name: string, day: number, id: string) => stampEvents([readEvent(name, 'got', START + day * DAY_MS) as never], START + day * DAY_MS, () => id)

/** A moved v1 log with some answers given since. */
async function moved(...later: ProgressEvent[]): Promise<Saved> {
  const events = await legacyEvents(LOG)
  return { about: about({ copied: { line: (await legacyLine(LOG))!, last: events.at(-1)!.id, at: START }, lastSequence: later.length }), events: [...events, ...later] }
}
const later = async () => numberEvents(stamped('不是', 9, 'new-1'), 'A', 0, [(await legacyEvents(LOG)).at(-1)!.id])
const empty = (change: Partial<About> = {}): Saved => ({ about: about(change), events: [] })
const reasonOf = (text: string) => readFile(text).then(() => null, (error) => (error as FileError).reason)

describe('a file', () => {
  it('holds everything, answers not saved yet included, and reads back the same', async () => {
    const saved = await moved(...(await later()))
    const file = await readFile(fileText(saved, stamped('不是', 10, 'waiting-1'), START))
    expect(file.events.slice(0, 4)).toEqual(saved.events)
    expect(file.events[4]).toMatchObject({ id: 'waiting-1', after: ['new-1'], sequence: 1 })
    expect(file.names).toEqual(namesOf(saved.about))
  })

  it('from before the move is still accepted, and has the IDs the move gave', async () => {
    const file = await readFile(JSON.stringify(LOG))
    expect(file.events).toEqual(await legacyEvents(LOG))
  })

  it('is refused whole if anything in it is wrong', async () => {
    const saved = await moved(...(await later()))
    const value = JSON.parse(fileText(saved, [], START))
    expect(await reasonOf('not json')).toBe('format')
    expect(await reasonOf('{}')).toBe('format')
    expect(await reasonOf('[]')).toBe('empty')
    expect(await reasonOf(JSON.stringify({ ...value, schema: 2 }))).toBe('newer')
    expect(await reasonOf(JSON.stringify({ ...value, events: [{ ...value.events[0], rulesVersion: 9 }] }))).toBe('newer')
    expect(await reasonOf(JSON.stringify({ ...value, events: value.events.slice(1) }))).toBe('incomplete')
    expect(await reasonOf(JSON.stringify({ ...value, events: [...value.events, value.events[0]] }))).toBe('format')
    expect(await reasonOf(JSON.stringify({ ...value, events: [{ ...value.events[0], at: 'yesterday' }] }))).toBe('format')
  })
})

describe('the preview', () => {
  it('of a backup from before the move: the same history, nothing new, and what only this browser has', async () => {
    const plan = planImport(await moved(...(await later())), await readFile(JSON.stringify(LOG)))
    expect(plan).toMatchObject({ relation: 'same', answers: 3, added: 0, onlyHere: 1, hasNews: false })
  })

  it('of a longer copy: only its new answers are added', async () => {
    const file = await readFile(fileText(await moved(...(await later())), [], START))
    expect(planImport(await moved(), file)).toMatchObject({ relation: 'same', added: 1, onlyHere: 0, canCombine: true, hasNews: true })
  })

  it('into an empty browser, of deleted progress and of someone else’s: told apart', async () => {
    const file = await readFile(fileText(await moved(), [], START))
    expect(planImport(empty({ generation: 'X' }), file).relation).toBe('empty')
    const after = { about: about({ generation: 'X', device: 'B', lastSequence: 1, replaced: ['G'] }), events: numberEvents(stamped('不是', 9, 'other-1'), 'B', 0) }
    expect(planImport(after, file)).toMatchObject({ relation: 'deleted', added: 3, onlyHere: 1, canCombine: true })
    expect(planImport({ ...after, about: { ...after.about, replaced: [] } }, file).relation).toBe('other')
  })

  it('of the same answers under other IDs, as after undoing the move: never offers to count them twice', async () => {
    // The move was undone and made again, so 不是 now has an ID made from the log.
    const log = [...LOG, readEvent('不是', 'got', START + 9 * DAY_MS)]
    const here: Saved = { about: about({ generation: 'H', was: ['G'] }), events: await legacyEvents(log) }
    const before = fileText(await moved(...(await later())), [], START)
    expect(planImport(here, await readFile(before))).toMatchObject({ relation: 'same', added: 0, hasNews: false })
    const longer = await moved(...(await later()), ...numberEvents(stamped('的', 10, 'new-2'), 'A', 1))
    expect(planImport(here, await readFile(fileText(longer, [], START)))).toMatchObject({ relation: 'same', added: 1, canCombine: false })
  })

  it('of answers downloaded before they were saved: added once, and not again when they arrive saved', async () => {
    const waiting = stamped('不是', 9, 'new-1')
    const early = await readFile(fileText(await moved(), waiting, START))
    const plan = planImport(await moved(), early)
    expect(plan).toMatchObject({ added: 1, canCombine: true })
    const here = { ...(await moved()), events: early.events }
    const full = await moved(...(await later()), ...numberEvents(stamped('的', 10, 'new-2'), 'A', 1))
    expect(planImport(here, await readFile(fileText(full, [], START)))).toMatchObject({ added: 1, onlyHere: 0, canCombine: true })
  })

  it('answers whose history is gone can be imported on their own', async () => {
    const file = await readFile(unsavedText(stamped('不是', 9, 'lost-1'), START))
    expect(planImport(await moved(), file)).toMatchObject({ relation: 'other', added: 1, canCombine: true })
  })
})

it.each([{ after: ['prior'] }, { device: 'B' }, { sequence: 2 }])('refuses conflicting durable ordering %j', (change) => {
  const events = numberEvents(stamped('的', 1, 'same'), 'A', 0)
  expect(() => planImport({ ...empty(), events }, { names: ['G'], replaced: [], events: [{ ...events[0], ...change }] })).toThrow(/different/)
})

it('refuses a sequence gap even with an explicit predecessor', async () => {
  const events = await legacyEvents(LOG)
  const text = fileText({ ...empty(), events: [events[0], { ...events[2], after: [events[0].id] }] }, [], START)
  expect(await reasonOf(text)).toBe('incomplete')
})

it('refuses rollback of one foreign answer', async () => {
  const { asLog } = await import('./moveProgress.ts')
  expect(() => asLog({ ...empty(), events: numberEvents(stamped('的', 1, 'foreign'), 'B', 0) })).toThrow(/another device/)
})

it('downloads a late commit and a still-pending answer once each after a failed retry', async () => {
  const saved = await moved(...(await later()))
  const pending = [...stamped('不是', 9, 'new-1'), ...stamped('的', 10, 'new-2')]
  const file = await readFile(fileText(saved, pending, START))
  expect(file.events.slice(0, -1)).toEqual(saved.events)
  expect(file.events.at(-1)).toMatchObject({ id: 'new-2', after: ['new-1'] })
})

it('round-trips report-only and mixed pending backups without local tokens', async () => {
  const report = { id: 'r1', author: 'device', target: { word: '尷尬', pinyin: 'gan1 ga4', sense: 'awkward' }, after: [], value: 'understand' }
  const reports = { version: 1 as const, records: [report], revision: 'local-revision' }
  const saved = empty({ reports })
  const text = fileText(saved, [], START)
  expect(text).not.toContain('local-revision')
  expect(JSON.parse(text).schema).toBe(2)
  const file = await readFile(text)
  expect(file.events).toEqual([])
  expect(file.reports?.records).toEqual([report])
  expect(planImport(saved, file)).toMatchObject({ relation: 'same', answers: 0, added: 0, hasNews: false })
  expect(planImport(empty(), file)).toMatchObject({ relation: 'empty', answers: 0, added: 0, hasNews: true })
  expect(planImport(saved, { names: ['G'], replaced: [], events: [] })).toMatchObject({ reportsOnlyHere: 1 })
  const mixed = await readFile(fileText(empty(), stamped('不是', 9, 'waiting'), START, reports))
  expect(mixed.events).toHaveLength(1)
  expect(mixed.reports?.records).toEqual([report])
})

it('quarantines report damage without weakening grade or version validation', async () => {
  const saved = await moved()
  const schema1 = JSON.parse(fileText(saved, [], START))
  const reports = { version: 8, records: [{ bad: true }] }
  expect(await reasonOf(JSON.stringify({ ...schema1, reports }))).toBe('newer')
  const text = JSON.stringify({ ...schema1, schema: 2, reports })
  const file = await readFile(text)
  expect(file.events).toEqual(saved.events)
  expect(file.reportWarnings).toEqual([{ reason: 'section', original: reports }])
  const roundTrip = await readFile(fileText({ ...saved, about: { ...saved.about, reports: { ...file.reports!, revision: 'secret' } } }, [], START))
  expect(roundTrip.reportWarnings).toEqual(file.reportWarnings)
  expect(await reasonOf(JSON.stringify({ ...schema1, schema: 2, reports, events: [{ bad: true }] }))).toBe('format')
  expect(await reasonOf(JSON.stringify({ ...schema1, schema: 3, reports }))).toBe('newer')
})

it('does not expose the local revision token even when a stored section is damaged', async () => {
  const reports = { version: 1 as const, revision: 'never-in-file', records: null as unknown as unknown[] }
  const text = fileText(empty({ reports }), [], START)
  expect(text).not.toContain('never-in-file')
  expect((await readFile(text)).reportWarnings).toEqual([{ reason: 'section', original: { version: 1, records: null } }])
})

it('retains unrecognized report section fields instead of silently discarding them', async () => {
  const reports = { version: 1, records: [], otherEvidence: 'recover this' }
  const file = await readFile(JSON.stringify({ app: 'huiyi', schema: 2, names: [], replaced: [], events: [], reports }))
  expect(file.reportWarnings).toEqual([{ reason: 'section', original: reports }])
})
