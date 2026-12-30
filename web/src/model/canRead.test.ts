import { describe, expect, it } from 'vitest'
import { readableWords, readingSummary } from './canRead.ts'
import { emptyState, type LearnerEvent } from './learner.ts'
import { DAY_MS } from './scheduler.ts'
import { DATA, lessonEvent, readEvent, START } from './testing.ts'

const day = (number: number, minute = 0) => START + number * DAY_MS + minute * 60_000
const isReadable = (word: string, events: LearnerEvent[]) =>
  readableWords(events).has(`${word}|${DATA.words.get(word)!.pinyin}`)
const primed = (event: LearnerEvent) => ({ ...event, primed: true }) as LearnerEvent

describe('words you can read', () => {
  it('need a right first attempt on two different days', () => {
    expect(isReadable('不是', [readEvent('不是', 'got', day(0))])).toBe(false)
    expect(isReadable('不是', [readEvent('不是', 'got', day(0)), readEvent('不是', 'got', day(0, 90))])).toBe(false)
    expect(isReadable('不是', [readEvent('不是', 'got', day(3)), readEvent('不是', 'got', day(0))])).toBe(true)
  })

  it('count only the day’s first attempt, so a retry after a miss proves nothing', () => {
    const events = [readEvent('不是', 'got', day(0)), readEvent('不是', 'missed', day(1)), readEvent('不是', 'got', day(1, 2))]
    expect(isReadable('不是', events)).toBe(false)
    expect(isReadable('不是', [...events, readEvent('不是', 'got', day(2))])).toBe(true)
  })

  it('lose a word whose latest day was not Got it', () => {
    const two = [readEvent('不是', 'got', day(0)), readEvent('不是', 'got', day(1))]
    expect(isReadable('不是', [...two, readEvent('不是', 'close', day(2))])).toBe(false)
    expect(isReadable('不是', [...two, readEvent('不是', 'missed', day(2))])).toBe(false)
  })

  it('never count help: looked up first, Not yet and the retry after it, or placement', () => {
    const right = readEvent('不是', 'got', day(0))
    expect(isReadable('不是', [right, primed(readEvent('不是', 'got', day(1)))])).toBe(false)
    // Looked up, then read without help later that day: that second read is the day's unaided one.
    expect(isReadable('不是', [right, primed(readEvent('不是', 'got', day(1))), readEvent('不是', 'got', day(1, 60))])).toBe(true)
    // The answer was given away by missing it with help, so the retry is not evidence.
    expect(isReadable('不是', [right, primed(readEvent('不是', 'missed', day(1))), readEvent('不是', 'got', day(1, 2))])).toBe(false)
    const anchor = lessonEvent(1).kind === 'lesson' ? '的' : ''
    expect(isReadable(anchor, [lessonEvent(1, 'not_yet', day(0)), readEvent(anchor, 'got', day(0, 2)), readEvent(anchor, 'got', day(1))])).toBe(false)
    expect(isReadable(anchor, [{ ...lessonEvent(1, 'not_yet', day(0)), recognition: 'placed' } as LearnerEvent, readEvent(anchor, 'got', day(3))])).toBe(false)
  })

  it('count the word’s own lesson', () => {
    expect(isReadable('的', [lessonEvent(1, 'read_correct', day(0)), readEvent('的', 'got', day(3))])).toBe(true)
    expect(isReadable('的', [lessonEvent(1, 'read_wrong', day(0)), readEvent('的', 'got', day(3))])).toBe(false)
  })

  it('never count a right answer straight after a miss or Not yet, even on a later day', () => {
    // The answer can be looked at between the two: only a later right answer is evidence.
    const fourDays = [readEvent('不是', 'missed', day(0)), readEvent('不是', 'got', day(1)), readEvent('不是', 'missed', day(2)), readEvent('不是', 'got', day(3))]
    expect(isReadable('不是', fourDays)).toBe(false)
    expect(isReadable('不是', [...fourDays, readEvent('不是', 'got', day(4))])).toBe(false) // one day so far
    // Missed at 23:59 and retried at 00:01 (START is 09:00 local).
    const midnight = START + (14 * 60 + 59) * 60_000
    expect(isReadable('不是', [readEvent('不是', 'got', day(-2)), readEvent('不是', 'missed', midnight), readEvent('不是', 'got', midnight + 2 * 60_000)])).toBe(false)
    expect(isReadable('的', [lessonEvent(1, 'not_yet', day(0)), readEvent('的', 'got', day(1)), readEvent('的', 'got', day(2))])).toBe(false)
  })

  it('lose nothing when the retry after a miss was right in the same session', () => {
    expect(isReadable('不是', [readEvent('不是', 'missed', day(0)), readEvent('不是', 'got', day(0, 2)), readEvent('不是', 'got', day(1)), readEvent('不是', 'got', day(4))])).toBe(true)
  })

  it('take the earlier of two same-day attempts when a combined log lists it later', () => {
    const laptopThenPhone = [readEvent('不是', 'got', day(0, 60)), readEvent('不是', 'got', day(1)), readEvent('不是', 'close', day(0))]
    expect(isReadable('不是', laptopThenPhone)).toBe(false)
  })

  it('count days by the date saved where the learner was, not the UTC date', () => {
    const at = (time: string, localDate: string) => ({ ...readEvent('不是', 'got', Date.parse(time)), localDate })
    // Toronto, 23:00 on the 20th and 07:00 on the 21st: one UTC date, two days for the learner.
    expect(isReadable('不是', [at('2026-12-21T04:00:00Z', '2026-12-20'), at('2026-12-21T12:00:00Z', '2026-12-21')])).toBe(true)
    // Toronto, 09:00 and 21:00 on the 20th: two UTC dates, one day.
    expect(isReadable('不是', [at('2026-12-20T14:00:00Z', '2026-12-20'), at('2026-12-21T02:00:00Z', '2026-12-20')])).toBe(false)
  })

  it('judge the latest day by when it happened, not by its calendar date', () => {
    // Right in Shanghai on the 21st, then wrong an hour later in Toronto, where it is the 20th.
    const events = [
      { ...readEvent('不是', 'got', Date.parse('2026-12-18T12:00:00Z')), localDate: '2026-12-18' },
      { ...readEvent('不是', 'got', Date.parse('2026-12-20T17:00:00Z')), localDate: '2026-12-21' },
      { ...readEvent('不是', 'close', Date.parse('2026-12-20T18:00:00Z')), localDate: '2026-12-20' },
    ]
    expect(isReadable('不是', events)).toBe(false)
  })

  it('leave a skipped word out of both numbers unless it can be read, and keep an unlisted reading in', () => {
    const state = emptyState()
    const key = (word: string) => `${word}|${DATA.words.get(word)!.pinyin}`
    state.skipped = new Map([[key('不是'), ['a']], [key('我们'), ['b']]])
    const marked = ['不是', '我们', '这个'].map(word => ({ word, pinyin: DATA.words.get(word)!.pinyin }))
    marked.push({ word: '了', pinyin: 'liao3' })
    const log = [readEvent('不是', 'got', day(0)), readEvent('不是', 'got', day(1))]
    const summary = readingSummary(state, log, marked, word => DATA.words.get(word)?.pinyin)
    expect([...summary.status.values()]).toEqual(['readable', 'skipped', 'practice', 'unlisted'])
    expect([summary.readable, summary.total]).toEqual([1, 3])
  })
})
