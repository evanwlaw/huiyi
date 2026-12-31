// Skipped words: what they hide, and the readings that are still taught.

import { describe, expect, it } from 'vitest'
import { choiceQuestion } from './choices.ts'
import { countWork } from './countWork.ts'
import { stampEvents, numberEvents, type ProgressEvent, type UnrecordedEvent } from './events.ts'
import { recentExposure } from './exposure.ts'
import { cardKey, wordKey, type LearnerState } from './learner.ts'
import { replayEvents } from './merge.ts'
import { startSweep } from './placement.ts'
import { replayer } from './replayer.ts'
import { DAY_MS } from './scheduler.ts'
import { DEFAULT_SETTINGS, progress, startSession, unlockedWords, withoutSkipped } from './session.ts'
import { skippedWords, toTeach } from './skips.ts'
import { DATA, lessonEvent, lessonNumbered, readEvent, START } from './testing.ts'
import { readingKey, wordReadingKeys } from './types.ts'

const BU = DATA.lessons.find((lesson) => lesson.word === '不')!
const word = (name: string) => ({ word: name, pinyin: DATA.words.get(name)!.pinyin })
const skip = (name: string): UnrecordedEvent => ({ kind: 'skip', ...word(name) })

/** Events with their time in days; as one device records them. */
function recorded(...events: [day: number, event: object][]): ProgressEvent[] {
  let id = 0
  return numberEvents(events.flatMap(([day, event]) => stampEvents([{ ...event, at: undefined } as never], START + day * DAY_MS, () => `e-${++id}`).map((each) => ({ ...each, at: new Date(START + day * DAY_MS).toISOString() }))), 'A', 0)
}
const stateOf = (events: ProgressEvent[]): LearnerState => replayEvents(events, DATA).state
const plan = (state: LearnerState, day: number, settings = { newLessonsPerDay: 500, newWordsPerDay: 500 }) => startSession(state, DATA, START + day * DAY_MS, settings as never)

describe('a skipped word', () => {
  it('不 is not taught, but its reading is: 不是 needs it', () => {
    const state = stateOf(recorded([0, skip('不')]))
    expect(toTeach(state, DATA, BU)).toEqual(['不|bu4'])
    const { queue } = plan(state, 0)
    expect(queue).toContainEqual({ type: 'introduction', lesson: BU.number, readings: ['不|bu4'] })
    expect(queue.filter((item) => 'lesson' in item && item.lesson === BU.number)).toHaveLength(1)
  })

  it('and the lesson that teaches only its reading counts as one of the day’s lessons, and starts its choice card', () => {
    const state = stateOf(recorded([0, skip('不')], [0, { kind: 'introduction', ...word('不'), readings: ['不|bu4'] }]))
    expect([...state.lessonsByDay.values()]).toEqual([1])
    expect(state.introduced.has('不|bu4')).toBe(true)
    expect(state.cards.has(cardKey('choose', '不', 'bu4'))).toBe(true)
    expect(state.cards.has(cardKey('read', '不', 'bu4'))).toBe(false) // the word itself was not taught
    expect(toTeach(state, DATA, BU)).toEqual([])
    expect(plan(state, 0).queue.some((item) => 'lesson' in item && item.lesson === BU.number)).toBe(false)
  })

  it('whose readings no other word needs is left out completely', () => {
    const users = [...DATA.words.values()].filter((each) => wordReadingKeys(each).includes('不|bu4'))
    const state = stateOf(recorded(...users.map((each): [number, object] => [0, skip(each.simplified)])))
    expect(toTeach(state, DATA, BU)).toEqual([])
    expect(progress(state, DATA, START).lessonsTotal).toBeLessThan(DATA.lessons.length)
  })

  it('is not asked while skipped; restored, it is due when it was', () => {
    const lessons: [number, object][] = [[0, lessonEvent(BU.number)]]
    const before = stateOf(recorded(...lessons))
    const key = cardKey('read', '不', 'bu4')
    const skipped = stateOf(recorded(...lessons, [1, skip('不')]))
    expect(skipped.cards.get(key)).toEqual(before.cards.get(key))
    expect(plan(before, 40).queue).toContainEqual(expect.objectContaining({ type: 'read', word: '不' }))
    expect(plan(skipped, 40).queue.some((item) => 'word' in item && item.word === '不')).toBe(false)
    expect(progress(skipped, DATA, START + 40 * DAY_MS).dueNow).toBe(progress(before, DATA, START + 40 * DAY_MS).dueNow - 1)
    const restored = stateOf(recorded(...lessons, [1, skip('不')], [40, { kind: 'restore', ...word('不'), skips: ['e-2'] }]))
    expect(restored).toEqual(before)
  })

  it('is not offered as a new word, in the Quick Check or as the context of a choice', () => {
    const all = DATA.lessons.map((lesson): [number, object] => [0, lessonEvent(lesson.number)])
    const before = stateOf(recorded(...all))
    const [first] = unlockedWords(before, DATA)
    const after = stateOf(recorded(...all, [0, skip(first)]))
    expect(unlockedWords(after, DATA)).not.toContain(first)
    expect(startSweep(DATA, stateOf(recorded([0, skip('不')])), 1).remaining).not.toContain(BU.number)

    const context = choiceQuestion(before, DATA, '不', 'bu4').context
    const other = choiceQuestion(stateOf(recorded(...all, [0, skip(context.simplified)])), DATA, '不', 'bu4').context
    expect(other.simplified).not.toBe(context.simplified)
  })

  it('leaves an open session: its cards go, its lesson becomes reading-only', () => {
    const state = stateOf(recorded([0, skip('不')]))
    const session = { mode: 'guided' as const, wordsLeft: 5, queue: [{ type: 'read' as const, word: '不', first: false }, { type: 'read' as const, word: '不是', first: false }, { type: 'lesson' as const, lesson: BU.number }] }
    expect(withoutSkipped(session, state, DATA).queue).toEqual([session.queue[1], { type: 'introduction', lesson: BU.number, readings: ['不|bu4'] }])
  })

  it('and no choice card is asked whose reading only skipped words use', () => {
    const lesson = DATA.lessons.find((each) => each.new.some((reading) => [...DATA.words.values()].filter((other) => wordReadingKeys(other).includes(readingKey(reading.character, reading.pinyin))).length === 1))!
    const reading = lesson.new.find((each) => [...DATA.words.values()].filter((other) => wordReadingKeys(other).includes(readingKey(each.character, each.pinyin))).length === 1)!
    const user = [...DATA.words.values()].find((other) => wordReadingKeys(other).includes(readingKey(reading.character, reading.pinyin)))!
    const events = DATA.lessons.map((each): [number, object] => [0, lessonEvent(each.number)])
    const asked = (state: LearnerState) => plan(state, 40).queue.some((item) => item.type === 'choose' && item.character === reading.character && item.pinyin === reading.pinyin)
    expect(asked(stateOf(recorded(...events)))).toBe(true)
    expect(asked(stateOf(recorded(...events, [1, skip(user.simplified)])))).toBe(false)
  })

  it('its introduction counts as shown for the next half hour', () => {
    const events = recorded([0, skip('不')], [0, { kind: 'introduction', ...word('不'), readings: ['不|bu4'] }])
    const { log } = replayEvents(events, DATA)
    expect(recentExposure(log, DATA, START + 60_000).readings.has('不|bu4')).toBe(true)
    expect(recentExposure(log, DATA, START + 31 * 60_000).readings.has('不|bu4')).toBe(false)
    expect(recentExposure(log, DATA, START + 400 * DAY_MS, Infinity).readings.has('不|bu4')).toBe(true) // ever shown
  })
})

/** Teaches everything the state still allows, lessons and reading-only lessons; the character readings introduced by then. */
function taughtInTheEnd(state: LearnerState): Set<string> {
  return new Set([...state.introduced.keys(), ...DATA.lessons.flatMap((lesson) => {
    const teach = toTeach(state, DATA, lesson)
    return teach === 'lesson' ? lesson.new.map((each) => readingKey(each.character, each.pinyin)) : teach
  })])
}

describe('what other words need', () => {
  it('is still taught, whichever lesson word is skipped, and nothing no word uses', () => {
    const everything = taughtInTheEnd(stateOf([]))
    for (const { word: name } of DATA.lessons) {
      const taught = taughtInTheEnd(stateOf(recorded([0, skip(name)])))
      const needed = new Set([...DATA.words.values()].filter((each) => each.simplified !== name).flatMap(wordReadingKeys))
      expect([...everything].filter((reading) => needed.has(reading)).sort(), name).toEqual([...taught].sort())
    }
  })

  it('goes by reading: skipping 了解 (liǎo) leaves 了 (le) and its words alone', () => {
    const state = stateOf(recorded([0, skip('了解')]))
    expect(toTeach(state, DATA, DATA.lessons.find((lesson) => lesson.word === '了')!)).toBe('lesson')
    // 不了 needs le, 解决 needs jiě, 受不了 needs liǎo.
    expect(toTeach(state, DATA, DATA.lessons.find((lesson) => lesson.word === '了解')!)).toEqual(['了|liao3', '解|jie3'])
    const later = stateOf(recorded([0, lessonEvent(1)], [0, lessonEvent(BU.number)], [0, lessonEvent(2)], [0, skip('了解')]))
    expect(unlockedWords(later, DATA)).toContain('不了')
  })

  it('a word restored after its readings were taught on their own gets its first read, not a second lesson', () => {
    const events: [number, object][] = [[0, skip('不')], [0, { kind: 'introduction', ...word('不'), readings: ['不|bu4'] }]]
    expect(unlockedWords(stateOf(recorded(...events)), DATA)).not.toContain('不')
    const { queue } = plan(stateOf(recorded(...events, [5, { kind: 'restore', ...word('不'), skips: ['e-1'] }])), 5, DEFAULT_SETTINGS as never)
    expect(queue).toContainEqual(expect.objectContaining({ type: 'read', word: '不', first: true }))
    expect(queue.some((item) => 'lesson' in item && item.lesson === BU.number)).toBe(false)
  })

  it('a skip of a word or reading no longer in the lessons does nothing, and can be restored', () => {
    const old: UnrecordedEvent = { kind: 'skip', word: '不', pinyin: 'bu2' }
    const events = recorded([0, old], [0, { kind: 'skip', word: '㐂', pinyin: 'xi3' }])
    const state = stateOf(events)
    expect([...state.skipped.keys()]).toEqual(['不|bu2', '㐂|xi3'])
    expect(plan(state, 0)).toEqual(plan(stateOf([]), 0))
    expect(progress(state, DATA, START)).toEqual(progress(stateOf([]), DATA, START))
    expect(stateOf(recorded([0, old], [1, { kind: 'restore', word: '不', pinyin: 'bu2', skips: ['e-1'] }])).skipped.size).toBe(0)
  })

  it('a word another device skipped again meanwhile stays skipped', () => {
    const mine = recorded([0, skip('不')], [2, { kind: 'restore', ...word('不'), skips: ['e-1'] }])
    const theirs = recorded([1, skip('不')]).map((event) => ({ ...event, id: 'b-1', device: 'B' }))
    expect([...stateOf([...mine, ...theirs]).skipped]).toEqual([[wordKey('不', 'bu4'), ['b-1']]])
    expect([...stateOf([...theirs, ...mine]).skipped]).toEqual([[wordKey('不', 'bu4'), ['b-1']]])
  })
})

it('a word shown minutes ago counts as shown, though an older answer follows it in the log', () => {
  const log = [readEvent('不', 'got', START), readEvent('的', 'got', START - 40 * DAY_MS)] // as after combining devices
  expect(recentExposure(log, DATA, START + 60_000).readings.has('不|bu4')).toBe(true)
})

describe('adding answers one at a time', () => {
  it('gives the same state as replaying everything, skips and restores included', () => {
    const names = ['不', '的', '了', '是', '不是']
    let random = 7
    const next = (below: number) => (random = (random * 1103515245 + 12345) % 2 ** 31) % below
    const events: [number, object][] = []
    let skips: { word: string; id: string }[] = []
    for (let index = 0; index < 400; index++) {
      const day = index / 12
      const name = names[next(names.length)]
      const kind = next(10)
      if (kind === 0) events.push([day, lessonEvent(DATA.lessons[next(20)].number)])
      else if (kind === 1) {
        skips.push({ word: name, id: `e-${index + 1}` })
        events.push([day, skip(name)])
      } else if (kind === 2 && skips.length > 0) {
        const of = skips[next(skips.length)].word
        events.push([day, { kind: 'restore', ...word(of), skips: skips.filter((each) => each.word === of).map((each) => each.id) }])
        skips = skips.filter((each) => each.word !== of)
      } else events.push([day, { ...readEvent(name, kind < 5 ? 'missed' : 'got') }])
    }
    const all = recorded(...events)
    const replay = replayer(DATA)
    for (let count = 0; count <= all.length; count += 1 + next(3)) {
      const { state, log } = replay(all.slice(0, count), 'new')
      const whole = replayEvents(all.slice(0, count), DATA)
      expect(state).toEqual(whole.state)
      expect(log).toEqual(whole.log)
    }
  })

  it('also while a clock is wrong, and after it is corrected', () => {
    // Days by the device's clock. 不 is answered a year back or ahead, then the clock is right again.
    for (const jump of [-365, 30]) {
      const days = [0, 1, 2, 3, 4 + jump, 4.01 + jump, 4.02 + jump, 5, 6, 7, 8]
      const all = recorded([0, lessonEvent(BU.number)], ...days.map((day): [number, object] => [day, readEvent('不', 'got')]))
      const replay = replayer(DATA)
      for (let count = 1; count <= all.length; count++) expect(replay(all.slice(0, count), 'new').state, `${jump} ${count}`).toEqual(replayEvents(all.slice(0, count), DATA).state)
      // Corrected long since: no need to replay everything for each answer.
      expect(replayEvents(all.slice(0, -1), DATA).extend(all.slice(-1))).not.toBeNull()
    }
  })

  it('and with another device’s answers imported, whose clock was wrong', () => {
    const mine = recorded([0, lessonEvent(BU.number)], [1, readEvent('不', 'got')], [9, readEvent('不', 'got')], [20, readEvent('不', 'missed')], [21, readEvent('不', 'got')])
    const theirs = recorded([2, lessonEvent(BU.number)], [400, readEvent('不', 'got')], [3, readEvent('不', 'got')]).map((event) => ({ ...event, id: `b-${event.sequence}`, device: 'B' }))
    const all = [...mine.slice(0, 2), ...theirs, { ...mine[2], after: ['e-2', 'b-3'] }, ...mine.slice(3)]
    const replay = replayer(DATA)
    for (let count = 5; count <= all.length; count++) expect(replay(all.slice(0, count), 'new').state).toEqual(replayEvents(all.slice(0, count), DATA).state)
    expect(replayEvents(all.slice(0, -1), DATA).extend(all.slice(-1))).not.toBeNull()
  })

  it('does not change a state handed out before', () => {
    const all = recorded([0, lessonEvent(1)], [1, readEvent('的', 'got')], [1.1, skip('的')])
    const first = replayEvents(all.slice(0, 1), DATA)
    const text = () => JSON.stringify([...first.state.cards, ...first.state.skipped])
    const before = text()
    const after = first.extend(all.slice(1))!
    expect(text()).toBe(before)
    expect(after.state.skipped.has(wordKey('的', 'de5'))).toBe(true)
  })

  it('replays everything where an event does not simply follow', () => {
    const all = recorded([0, lessonEvent(1)], [1, readEvent('的', 'got')])
    const first = replayEvents(all.slice(0, 1), DATA)
    expect(first.extend([{ ...all[1], device: 'B', sequence: 1 }])).toBeNull()
    expect(first.extend([{ ...all[1], at: new Date(START - DAY_MS).toISOString() }])).toBeNull()
    expect(first.extend([{ ...all[1], sequence: 3 }])).toBeNull()
  })
})

it('two devices that never met: ten times the events take about ten times the work', () => {
  const device = (name: string, offset: number, length: number) =>
    Array.from({ length }, (_, index): ProgressEvent => ({ ...(readEvent(index % 2 ? '的' : '不是', index % 9 ? 'got' : 'missed', START + index * 600_000 + offset) as object), id: `${name}-${index + 1}`, device: name, sequence: index + 1 }) as ProgressEvent)
  const work = (length: number) => {
    const events = [...recorded([0, lessonEvent(1)]), ...device('B', 0, length), ...device('C', 1000, length)]
    return countWork(() => replayEvents(events, DATA))
  }
  // 100 times when each answer was searched for in the other device's history: over 16 s for 20,000 events.
  expect(work(10_000) / work(1_000)).toBeLessThan(15)
})

it('the sample teaches 不 before the words that need it', () => expect(lessonNumbered(BU.number).word).toBe('不'))

it('defers a choice with only ambiguous distractors without moving its date', () => {
  const state = stateOf(recorded([0, lessonEvent(13, 'read_correct')], [0, skip('他')]))
  state.introduced.set('她|ta1', 22)
  const data = { ...DATA, words: new Map(['他', '他们', '她们'].map(name => [name, DATA.words.get(name)!])) }
  const due = START + DAY_MS
  const before = state.cards.get('choose|他|ta1')!.due
  expect(progress(state, data, due)).toMatchObject({ dueNow: 0, nextDueAt: null })
  expect(startSession(state, data, due, DEFAULT_SETTINGS, undefined, 'review').queue).toEqual([])
  state.introduced.set('的|de5', 1)
  expect(progress(state, data, due).dueNow).toBe(1)
  expect(state.cards.get('choose|他|ta1')!.due).toBe(before)
})

it('lists each active reading once, even with duplicate skips and an obsolete reading', () => {
  const state = stateOf(recorded([0, skip('不')], [1, skip('不')], [2, { kind: 'skip', word: '不', pinyin: 'bu2' }]))
  const rows = skippedWords(state, DATA)
  expect(rows.map(row => wordKey(row.simplified, row.pinyin))).toEqual(['不|bu4', '不|bu2'])
  expect(rows).toHaveLength(state.skipped.size)
  expect(rows[0]).toBe(DATA.words.get('不'))
  expect(rows[1]).not.toHaveProperty('meaning')
})
