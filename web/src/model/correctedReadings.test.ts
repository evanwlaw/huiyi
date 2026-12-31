// Progress saved under a reading that was corrected later: 老婆 was taught as
// lao3 po2 and is now lao3 po5 (docs/learning-design.md, "Corrected readings").

import { describe, expect, it } from 'vitest'
import sample from './fixtures/sample.json'
import { readableWords } from './canRead.ts'
import { numberEvents, legacyEvents, stampEvents, type ProgressEvent } from './events.ts'
import { isExposed } from './exposure.ts'
import { cardKey, wordKey, type LearnerEvent } from './learner.ts'
import { replayEvents } from './merge.ts'
import { checkMigration } from './migrationCheck.ts'
import { replayer } from './replayer.ts'
import { DAY_MS, LADDER_DAYS } from './scheduler.ts'
import { isLessonDone, previewedAnswer, startSession } from './session.ts'
import { START } from './testing.ts'
import { planImport, readFile, fileText } from './transfer.ts'
import { newHistory } from './eventStore.ts'
import { indexData, type Lesson, type LessonCharacter, type LessonWord } from './types.ts'

const LAOPO = {
  simplified: '老婆', traditional: '', pinyin: 'lao3 po5', display: 'lǎo po', meaning: 'wife', character_readings: ['lao3', 'po2'],
  frequency_rank: 867, depends_on_g2pw: false, entries: [], former_readings: ['lao3 po2'],
} satisfies LessonWord
// 行 has two real readings, and no correction joins them.
const XING: LessonWord = { ...LAOPO, simplified: '行', pinyin: 'xing2', display: 'xíng', meaning: 'OK', character_readings: ['xing2'], former_readings: undefined }
const LESSON: Lesson = { number: 22, word: '老婆', pinyin: 'lao3 po5', new: [{ character: '婆', pinyin: 'po2' }], say_it_in: [], unlocks: [] }
const PO: LessonCharacter = { simplified: '婆', traditional: [], similar: [], readings: [{ pinyin: 'po2', display: 'pó', meaning: 'grandmother', lesson: 22 }] }
const DATA = indexData([...(sample.lessons as Lesson[]), LESSON], [...(sample.words as LessonWord[]), LAOPO, XING], [...(sample.characters as LessonCharacter[]), PO])

type Entry = [day: number, event: object]
const OLD = { word: '老婆', pinyin: 'lao3 po2' }
const NEW = { word: '老婆', pinyin: 'lao3 po5' }
const lesson = (reading: object, recognition: string) => ({ kind: 'lesson', lesson: 22, ...reading, readings: ['婆|po2'], recognition })
const read = (reading: object, answer: string, first = false) => ({ kind: 'review', card: 'read', ...reading, answer, first })
const vocab = (reading: object, answer: string) => ({ kind: 'vocab', ...reading, answer })

/** What one device recorded: each event with its day. */
function on(device: string, ...entries: Entry[]): ProgressEvent[] {
  let id = 0
  return numberEvents(entries.flatMap(([day, event]) => stampEvents([event as never], START + day * DAY_MS, () => `${device}-${++id}`)), device, 0)
}
const KEY = cardKey('read', '老婆', 'lao3 po5')
const replay = (events: ProgressEvent[]) => replayEvents(events, DATA)

describe('progress saved under the old reading', () => {
  const saved = on('A', [0, lesson(OLD, 'read_correct')], [0, vocab(OLD, 'new')], [3, read(OLD, 'got')])

  it('is progress on the corrected word', () => {
    const { state, log } = replay(saved)
    expect(state.cards.get(KEY)).toMatchObject({ step: 2, due: START + 10 * DAY_MS, reviews: 1 })
    expect(state.cards.has(cardKey('meaning', '老婆', 'lao3 po5'))).toBe(true)
    expect(state.vocabulary).toEqual(new Map([['老婆|lao3 po5', 'new']]))
    expect(isLessonDone(state, LESSON)).toBe(true)
    expect(state.lessons.get(22)).toBe('read_correct')
    expect(readableWords(log)).toEqual(new Set(['老婆|lao3 po5']))
    expect(startSession(state, DATA, START + 11 * DAY_MS, undefined, undefined, 'review').queue).toContainEqual({ type: 'read', word: '老婆', first: false })
  })

  it('replays the same one answer at a time, with answers under both readings', () => {
    const all = [...saved, ...on('A', [0, {}], [0, {}], [3, {}], [10, read(NEW, 'got')], [10, { kind: 'skip', ...OLD }], [11, { kind: 'restore', ...NEW, skips: ['A-5'] }], [12, read(OLD, 'missed')]).slice(3)]
    const step = replayer(DATA)
    for (let count = 1; count <= all.length; count++) expect(step(all.slice(0, count), 'new').state, String(count)).toEqual(replay(all.slice(0, count)).state)
    expect(replay(all.slice(0, 6)).state.skipped.size).toBe(0)
    expect(replay(all).state.cards.get(KEY)).toMatchObject({ step: -1, reviews: 3, lapses: 1 })
  })

  it('leaves the saved events as they are', () => {
    const before = JSON.stringify(saved)
    replay(saved)
    expect(JSON.stringify(saved)).toBe(before)
  })

  it('still knows that the meaning was seen just before the correction', () => {
    const seen = (word: string) => ({ words: new Set<string>(), readings: new Set<string>(), meanings: new Set([word]) })
    const question = { type: 'meaning', word: '老婆' } as const
    expect(previewedAnswer(question, DATA, seen('老婆|lao3 po2'))).toBe(true)
    expect(previewedAnswer(question, DATA, seen('老婆|lao3 po5'))).toBe(true)
    expect(previewedAnswer(question, DATA, seen('老婆|lao3 po1'))).toBe(false)
  })

  it('never moves to another reading of a word, or from a character', () => {
    const { state } = replay(on('A', [0, read({ word: '行', pinyin: 'hang2' }, 'got', true)], [1, { kind: 'review', card: 'choose', word: '婆', pinyin: 'po2', answer: 'got', first: false }]))
    expect(state.cards.has(cardKey('read', '行', 'xing2'))).toBe(false)
    expect(state.cards.has(cardKey('read', '行', 'hang2'))).toBe(true)
    expect(state.cards.has(cardKey('choose', '婆', 'po2'))).toBe(true)
  })
})

it('a word restarted after the correction counts as one word: one lesson, one first try, the latest answer', () => {
  const { state } = replay(on('A', [0, lesson(OLD, 'read_correct')], [0, vocab(OLD, 'new')], [3, read(OLD, 'got')], [5, lesson(NEW, 'read_correct')], [5, vocab(NEW, 'known')]))
  expect([...state.lessonsByDay.values()]).toEqual([1])
  expect(state.vocabulary).toEqual(new Map([['老婆|lao3 po5', 'known']]))
  expect(state.cards.get(KEY)).toMatchObject({ step: 2, due: START + 10 * DAY_MS }) // no second quick check to climb from
  const twice = replay(on('A', [0, read(OLD, 'got', true)], [4, read(NEW, 'got', true)])).state
  expect(twice.firstAttempts).toHaveLength(1)
  expect(twice.cards.get(KEY)).toMatchObject({ step: 2 })
})

it('two devices on different versions each count, in the order it happened, and a day’s successes promote once', () => {
  const phone = on('phone', [0, lesson(OLD, 'read_correct')], [3, read(OLD, 'got')])
  const laptop = on('laptop', [1, lesson(NEW, 'read_correct')], [4, read(NEW, 'got')])
  for (const events of [[...phone, ...laptop], [...laptop, ...phone]]) {
    // Neither had seen the other’s: the laptop’s early success does not add a step.
    expect(replay(events).state.cards.get(KEY)).toMatchObject({ step: 2, due: START + (3 + LADDER_DAYS[2]) * DAY_MS })
  }
})

describe('skips', () => {
  it('stay in force, and can be undone under the corrected reading', () => {
    const skipped = on('A', [0, { kind: 'skip', ...OLD }])
    expect(replay(skipped).state.skipped).toEqual(new Map([['老婆|lao3 po5', ['A-1']]]))
    const restored = on('A', [0, { kind: 'skip', ...OLD }], [1, { kind: 'restore', ...NEW, skips: ['A-1'] }])
    expect(replay(restored).state.skipped.size).toBe(0)
  })
})

it('an older copy can be imported, twice, and exported again exactly as it was', async () => {
  const old = on('phone', [0, lesson(OLD, 'read_correct')], [3, read(OLD, 'got')])
  const about = { ...newHistory([]), generation: 'phone-history' }
  const file = await readFile(fileText({ about, events: old }, [], START))
  expect(file.events).toEqual(old)
  const here = { about: newHistory([]), events: on('A', [4, read(NEW, 'got', true)]) }
  expect(planImport(here, file)).toMatchObject({ canCombine: true, added: 2 })
  const both = { ...here, events: [...here.events, ...file.events] }
  expect(planImport(both, file)).toMatchObject({ canCombine: true, hasNews: false, added: 0 })
  expect(replay(both.events).state.cards.get(KEY)?.reviews).toBeGreaterThan(0)
})

it('the oldest save format moves, also where a wrong clock is explained by the word’s name', async () => {
  const log = on('A', [0, lesson(OLD, 'read_correct')], [400, read(OLD, 'got')], [4, read(OLD, 'got')], [5, vocab(OLD, 'known')])
    .map(({ id: _id, device: _device, sequence: _sequence, localDate: _date, rulesVersion: _rules, ...event }: any) => event as LearnerEvent)
  const report = await checkMigration(log, DATA)
  expect(report.rejected).toHaveLength(1)
  expect(report.problems).toEqual([])
  expect(replayer(DATA)(await legacyEvents(log), 'old').state.cards.has(KEY)).toBe(true)
})

it('pinyin seen under the old reading just before the update still counts as seen', () => {
  const seen = { words: new Set([wordKey('老婆', 'lao3 po2')]), readings: new Set<string>() }
  expect(isExposed(LAOPO, seen)).toBe(true)
  expect(isExposed(XING, { words: new Set(['行|hang2']), readings: new Set() })).toBe(false)
})
