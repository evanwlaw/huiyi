import { describe, expect, it } from 'vitest'
import { applyEvent, cardKey, emptyState, replay, wordKey, type LearnerEvent } from './learner.ts'
import { DAY_MS, isMastered, MASTERED_STEP } from './scheduler.ts'
import { lessonEvent, readEvent, START, vocabEvent } from './testing.ts'

describe('lessons', () => {
  it('introduce the specific reading taught, not the character in general', () => {
    const state = replay([lessonEvent(2)]) // 了 le5
    expect(state.introduced.get('了|le5')).toBe(2)
    expect(state.introduced.has('了|liao3')).toBe(false)
  })

  it('give "read it correctly before seeing the answer" a quick check in 3 days, not mastery', () => {
    const card = replay([lessonEvent(7, 'read_correct')]).cards.get(cardKey('read', '不', 'bu4'))!
    expect(card.due).toBe(START + 3 * DAY_MS)
    expect(isMastered(card)).toBe(false)
  })

  it('keep a word the learner could not read in learning, due again in this session', () => {
    for (const recognition of ['read_wrong', 'not_yet'] as const) {
      const card = replay([lessonEvent(7, recognition)]).cards.get(cardKey('read', '不', 'bu4'))!
      expect(card).toMatchObject({ step: -1, due: START })
    }
  })

  // 不 read right by ear, asked again on day 3 and due on day 10, before its lesson.
  const read = [readEvent('不', 'got', START, true), readEvent('不', 'got', START + 3 * DAY_MS)]
  const card = (...events: LearnerEvent[]) => replay([...read, ...events]).cards.get(cardKey('read', '不', 'bu4'))!
  const DAY_5 = START + 5 * DAY_MS

  it('move an existing reading card as a missed review does, if the word could not be read', () => {
    const missed = card(readEvent('不', 'missed', DAY_5))
    expect(missed).toMatchObject({ step: -1, due: DAY_5, lapses: 1 })
    expect(card(lessonEvent(7, 'not_yet', DAY_5))).toEqual(missed)
    expect(card(lessonEvent(7, 'read_wrong', DAY_5))).toEqual(missed)
  })

  it('leave an existing reading card alone if the word was read, placed, or its answer was seen just before', () => {
    expect(card(lessonEvent(7, 'read_correct', DAY_5))).toEqual(card())
    expect(card(lessonEvent(7, 'placed', DAY_5))).toEqual(card())
    expect(card({ ...lessonEvent(7, 'not_yet', DAY_5), primed: true } as LearnerEvent)).toEqual(card())
  })

  it('introduce two readings at once when the anchor word needs them (一个)', () => {
    const state = replay([lessonEvent(18)])
    expect([...state.introduced.keys()]).toEqual(['一|yi1', '个|ge4'])
    expect(state.cards.has(cardKey('read', '一个', 'yi1 ge5'))).toBe(true)
  })
})

describe('vocabulary is independent of pronunciation recall', () => {
  it('adds a meaning card only for words new to the learner, without touching the read card', () => {
    const known = replay([lessonEvent(7, 'read_correct'), vocabEvent('不', 'known')])
    const fresh = replay([lessonEvent(7, 'read_correct'), vocabEvent('不', 'new')])
    expect(known.cards.has(cardKey('meaning', '不', 'bu4'))).toBe(false)
    expect(fresh.cards.get(cardKey('meaning', '不', 'bu4'))).toMatchObject({ step: 0, due: START + DAY_MS })
    expect(fresh.cards.get(cardKey('read', '不', 'bu4'))).toEqual(known.cards.get(cardKey('read', '不', 'bu4')))
    expect(fresh.vocabulary.get(wordKey('不', 'bu4'))).toBe('new')
  })

  it('leaves vocabulary unchanged by read-card answers', () => {
    const state = replay([lessonEvent(7), vocabEvent('不', 'known'), readEvent('不', 'missed')])
    expect(state.vocabulary.get(wordKey('不', 'bu4'))).toBe('known')
  })
})

describe('first attempts at unlocked words', () => {
  it('create the word\'s card and are kept as evidence about its characters, without marking it known', () => {
    const state = replay([lessonEvent(4), lessonEvent(7), readEvent('不是', 'got', START, true)])
    expect(state.firstAttempts).toEqual([{ word: '不是', pinyin: 'bu4 shi4', answer: 'got', at: new Date(START).toISOString(), primed: false }])
    const card = state.cards.get(cardKey('read', '不是', 'bu4 shi4'))!
    expect(card).toMatchObject({ step: 1, due: START + 3 * DAY_MS }) // a quick check, as for a lesson read right
    expect(card.step).toBeLessThan(MASTERED_STEP)
    expect(state.newWordsByDay.get('2026-12-18')).toBe(1)
  })

  it('keep a missed or close first attempt in learning, with no quick check', () => {
    for (const answer of ['missed', 'close'] as const) {
      const state = replay([lessonEvent(4), lessonEvent(7), readEvent('不是', answer, START, true)])
      const card = state.cards.get(cardKey('read', '不是', 'bu4 shi4'))!
      expect(card.step).toBeLessThan(1)
      expect(card.due).toBeLessThanOrEqual(START + DAY_MS)
    }
  })
})

describe('replay', () => {
  it('rebuilds the same state as applying events one by one', () => {
    const events = [lessonEvent(1), vocabEvent('的', 'known'), readEvent('的', 'got', START + 60_000)]
    const stepwise = events.reduce((state, event) => applyEvent(state, event), emptyState())
    expect(replay(events)).toEqual(stepwise)
  })
})
