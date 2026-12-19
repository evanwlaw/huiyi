import { describe, expect, it } from 'vitest'
import { replay, type LearnerEvent } from './learner.ts'
import { appendEvents, parseLog, saveEvents, STORAGE_KEY } from './storage.ts'
import { lessonEvent, memoryStorage, readEvent, vocabEvent } from './testing.ts'

describe('parseLog', () => {
  it('reads a saved log and an empty one', () => {
    const events = [lessonEvent(1), vocabEvent('的', 'known'), readEvent('的', 'got')]
    expect(parseLog(JSON.stringify(events))).toEqual(events)
    expect(parseLog(null)).toEqual([])
  })

  it('reads back every card kind the app logs, choice cards included', () => {
    const at = new Date().toISOString()
    const events: LearnerEvent[] = [
      lessonEvent(1),
      { at, kind: 'review', card: 'meaning', word: '的', pinyin: 'de5', answer: 'got', first: false },
      // As ChoiceCard logs it: the character asked for and the one chosen.
      { at, kind: 'review', card: 'choose', word: '的', pinyin: 'de5', answer: 'missed', first: false, chose: '地' },
    ]
    expect(parseLog(JSON.stringify(events))).toEqual(events)
    expect(() => parseLog(JSON.stringify([{ ...events[2], chose: 3 }]))).toThrow()
  })

  it('refuses a damaged log rather than replacing it', () => {
    expect(() => parseLog('{"not": "a list"}')).toThrow()
    expect(() => parseLog(JSON.stringify([{ ...readEvent('的', 'got'), answer: 'perfect' }]))).toThrow()
    expect(() => parseLog('not json')).toThrow()
  })
})

describe('event validation before replay', () => {
  it('refuses lesson readings that are not character readings, which would crash replay', () => {
    const damaged = { ...lessonEvent(1), readings: [null] }
    expect(() => parseLog(JSON.stringify([damaged]))).toThrow()
    expect(() => replay([damaged as unknown as LearnerEvent])).toThrow() // what the check prevents
    expect(() => parseLog(JSON.stringify([{ ...lessonEvent(1), readings: ['的'] }]))).toThrow()
    expect(() => parseLog(JSON.stringify([{ ...lessonEvent(1), readings: ['的|de'] }]))).toThrow()
    expect(parseLog(JSON.stringify([{ ...lessonEvent(1), readings: ['女|nü3'] }]))).toHaveLength(1)
  })

  it('rejects invalid placement delays before they can corrupt review dates', () => {
    const event = lessonEvent(1, 'placed')
    for (const days of [-1, 0.5, 1e300]) {
      expect(() => parseLog(JSON.stringify([{ ...event, check_in_days: days }]))).toThrow()
    }
    expect(parseLog(JSON.stringify([event, { ...event, check_in_days: 3 }]))).toHaveLength(2)
  })

  it('refuses impossible lessons, words and readings', () => {
    expect(() => parseLog(JSON.stringify([{ ...lessonEvent(1), lesson: -1 }]))).toThrow()
    expect(() => parseLog(JSON.stringify([{ ...lessonEvent(1), lesson: 1.5 }]))).toThrow()
    expect(() => parseLog(JSON.stringify([{ ...readEvent('的', 'got'), word: '' }]))).toThrow()
    expect(() => parseLog(JSON.stringify([{ ...readEvent('的', 'got'), pinyin: 'de' }]))).toThrow()
    expect(parseLog(JSON.stringify([{ ...readEvent('的', 'got'), pinyin: 'Zhong1 guo2' }]))).toHaveLength(1) // names keep capitals
  })
})

describe('appending to the stored log', () => {
  it('keeps both tabs\' answers when each appends from a stale copy', () => {
    const storage = memoryStorage()
    saveEvents([lessonEvent(1)], storage)
    // Both tabs loaded the log with one event; each then answers a card.
    const fromA = appendEvents([readEvent('的', 'got')], storage)
    const fromB = appendEvents([vocabEvent('的', 'new')], storage)
    expect(fromA).toHaveLength(2)
    expect(fromB).toHaveLength(3)
    expect(parseLog(storage.getItem(STORAGE_KEY))).toEqual([lessonEvent(1), readEvent('的', 'got'), vocabEvent('的', 'new')])
  })

  it('reports a failed save instead of losing the answer silently', () => {
    const storage = memoryStorage()
    storage.failNextSaves(1)
    expect(() => appendEvents([readEvent('的', 'got')], storage)).toThrow(/could not be saved/)
  })
})
