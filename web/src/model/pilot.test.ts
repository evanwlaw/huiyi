import { describe, expect, it } from 'vitest'
import { DAY_MS } from './scheduler.ts'
import { pilotMetrics, SESSION_GAP_MINUTES } from './pilot.ts'
import { lessonEvent, readEvent, START, vocabEvent } from './testing.ts'
import type { LearnerEvent } from './learner.ts'
import type { ProgressEvent } from './events.ts'

const MINUTE = 60_000

/** A lesson placed by placement: it introduces its readings, so a later word using them is an unlocked word. */
const placedEvent = (number: number, at = START) => ({ ...lessonEvent(number, 'not_yet', at), recognition: 'placed', check_in_days: 3 }) as LearnerEvent

describe('pilot metrics', () => {
  it('count sessions by gaps, days, lessons, readings and accuracy from a real-data log', () => {
    const placed = { ...lessonEvent(3), recognition: 'placed', check_in_days: 3 } as LearnerEvent
    const events: LearnerEvent[] = [
      // Day 1: one session of 10 minutes.
      lessonEvent(1, 'read_correct', START),
      placedEvent(4, START), placedEvent(7, START), // 是 and 不, which 不是 is made of
      vocabEvent('的', 'known', START),
      lessonEvent(2, 'not_yet', START + 5 * MINUTE),
      vocabEvent('一个', 'new', START + 5 * MINUTE),
      readEvent('一个', 'missed', START + 10 * MINUTE),
      // Day 2: two sessions, the second after a long gap.
      readEvent('的', 'got', START + DAY_MS),
      readEvent('一个', 'got', START + DAY_MS + 2 * MINUTE),
      readEvent('不是', 'got', START + DAY_MS + (SESSION_GAP_MINUTES + 10) * MINUTE, true),
      { ...placed, at: new Date(START + DAY_MS + 60 * MINUTE).toISOString() },
    ]
    const figures = pilotMetrics(events)
    expect(figures.activeDays).toBe(2)
    expect(figures.activityClusters).toBe(3)
    expect(figures.studySessions).toBe(3)
    expect(figures.medianSessionMinutes).toBe(10) // spans 10, 2 and 20 minutes
    expect(figures.lessonsTaught).toBe(2)
    expect(figures.lessonsPlaced).toBe(3)
    expect(figures.readingsTaught).toBe(2) // 的 de5 and 了 le5; the placed lesson 3 does not count
    expect(figures.readingsPerActiveDay).toBe(1)
    expect(figures.byCard.read).toEqual({ answered: 3, got: 2 })
    expect(figures.reviewAccuracy).toBeCloseTo(2 / 3)
    expect(figures.firstTries).toEqual({ answered: 1, got: 1 })
    expect(figures.wordsMarkedNew).toBe(1)
  })

  it('handle an empty log', () => {
    expect(pilotMetrics([])).toMatchObject({ activeDays: 0, studySessions: 0, reviewAccuracy: 0, firstDay: null })
  })

  it('do not count placement alone as a study session', () => {
    const placed = { ...lessonEvent(3), recognition: 'placed', check_in_days: 3 } as LearnerEvent
    const figures = pilotMetrics([placed, { ...placed, lesson: 4, at: new Date(START + MINUTE).toISOString() } as LearnerEvent])
    expect(figures).toMatchObject({ activityClusters: 1, studySessions: 0, lessonsTaught: 0, lessonsPlaced: 2, medianSessionMinutes: 0 })
  })

  it('count a lesson and a first try once after two devices were combined, and leave out skipped words', () => {
    const recorded = (device: string, events: object[]) => events.map((event, index) => ({ ...event, id: `${device}-${index + 1}`, device, sequence: index + 1, localDate: '2026-12-18', rulesVersion: 1 }) as unknown as ProgressEvent)
    const skip = { kind: 'skip', word: '了', pinyin: 'le5', at: new Date(START).toISOString() }
    const figures = pilotMetrics([
      ...recorded('A', [skip, lessonEvent(7), placedEvent(4), readEvent('不是', 'got', START + MINUTE, true), readEvent('了', 'got', START + 2 * MINUTE, true)]),
      ...recorded('B', [lessonEvent(7), readEvent('不是', 'missed', START + 3 * MINUTE, true), { kind: 'introduction', word: '了', pinyin: 'le5', readings: ['了|le5'], at: new Date(START + 4 * MINUTE).toISOString() }]),
    ])
    expect(figures).toMatchObject({ lessonsTaught: 1, readingLessons: 1, wordsSkipped: 1, readingsTaught: 2, firstTries: { answered: 1, got: 1 } })
  })

  it('report first attempts primed by the lesson separately', () => {
    const figures = pilotMetrics([
      lessonEvent(7), placedEvent(4),
      { ...readEvent('不是', 'got', START, true), primed: true } as LearnerEvent,
      readEvent('是不是', 'missed', START, true),
    ])
    expect(figures.primedFirstTries).toEqual({ answered: 1, got: 1 })
    expect(figures.firstTries).toEqual({ answered: 1, got: 0 })
  })

  it('keep a word read before its characters were taught out of the transfer figures', () => {
    // 不是 read from its sound alone: only 不 has been taught.
    const figures = pilotMetrics([lessonEvent(7), readEvent('不是', 'got', START + MINUTE, true), placedEvent(4, START + 2 * MINUTE)])
    expect(figures.firstTries).toEqual({ answered: 0, got: 0 })
    expect(figures.earFirstTries).toEqual({ answered: 1, got: 1 })
  })

  it('keep reviews looked up before the answer out of review accuracy', () => {
    const figures = pilotMetrics([
      readEvent('的', 'missed', START),
      { ...readEvent('不是', 'got', START + MINUTE), primed: true } as LearnerEvent,
    ])
    expect(figures.byCard.read).toEqual({ answered: 1, got: 0 })
    expect(figures.reviewAccuracy).toBe(0)
    expect(figures.primedReviews).toEqual({ answered: 1, got: 1 })
  })
})
