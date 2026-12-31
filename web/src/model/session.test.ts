import { describe, expect, it } from 'vitest'
import { applyEvent, cardKey, emptyState, replay, type LearnerEvent, type Recognition } from './learner.ts'
import { cardAtStep, DAY_MS, MASTERED_STEP } from './scheduler.ts'
import { transferEvidence } from './evidence.ts'
import { activityOf, afterAnswer, allowance, DEFAULT_SETTINGS, dueItems, newLessonLimit, progress, progressLists, repeatsAnswer, startSession, unlockedWords, withoutRevealed, type Item } from './session.ts'
import { DATA, lessonEvent, readEvent, START } from './testing.ts'

const firstLessons = (count: number, recognition: Recognition = 'not_yet'): LearnerEvent[] =>
  DATA.lessons.filter((lesson) => lesson.number <= count).map((lesson) => lessonEvent(lesson.number, recognition))

describe('newLessonLimit', () => {
  it('shrinks new lessons as the review backlog grows', () => {
    expect([0, 30, 65, 99, 100, 150].map((due) => newLessonLimit(due))).toEqual([10, 10, 5, 0, 0, 0])
  })

  it('throttles first tries at unlocked words by the same backlog rule', () => {
    expect([0, 30, 65, 100].map((due) => allowance(due, 10))).toEqual([10, 10, 5, 0])
    expect(allowance(65, 4)).toBe(2)
  })
})

describe('unlockedWords', () => {
  it('unlocks words through their specific character readings', () => {
    expect(unlockedWords(replay(firstLessons(7)), DATA)).toEqual(['不是', '是不是', '不了'])
  })

  it('does not unlock 不了 (了 le5) when only 了 liao3 has been taught', () => {
    const state = replay([lessonEvent(7), lessonEvent(247)]) // 不 bu4; 了解: 了 liao3, 解 jie3
    expect(unlockedWords(state, DATA)).not.toContain('不了')
    expect(unlockedWords(state, DATA)).toContain('解')
  })

  it('matches the unlock lists of the export after lessons 1-20 in order', () => {
    const expected = DATA.lessons.filter((lesson) => lesson.number <= 20).flatMap((lesson) => lesson.unlocks)
    expect(new Set(unlockedWords(replay(firstLessons(20)), DATA))).toEqual(new Set(expected))
  })
})

describe('startSession', () => {
  it('gives a new learner ten lessons in teaching order', () => {
    const session = startSession(emptyState(), DATA, START)
    expect(session.queue.slice(0, 3)).toEqual([
      { type: 'lesson', lesson: 1 },
      { type: 'lesson', lesson: 2 },
      { type: 'lesson', lesson: 3 },
    ])
    expect(session.queue).toHaveLength(10)
  })

  it('counts lessons already done today', () => {
    const session = startSession(replay(firstLessons(4)), DATA, START + 60_000)
    expect(session.queue.filter((item) => item.type === 'lesson')).toHaveLength(6)
  })

  it('puts due reviews first and gives fewer new lessons when many are due', () => {
    const state = replay(firstLessons(10)) // 10 anchor words still being learned: due tomorrow
    const tomorrow = START + DAY_MS
    // 65 due cards: 55 more sample words due as well.
    const extra = [...DATA.words.values()].filter((word) => !state.cards.has(cardKey('read', word.simplified, word.pinyin)))
    for (const word of extra.slice(0, 55)) state.cards.set(cardKey('read', word.simplified, word.pinyin), cardAtStep(0, START))
    const session = startSession(state, DATA, tomorrow)
    const reviews = session.queue.filter((item) => item.type === 'read' && !item.first)
    expect(reviews.length + session.held!).toBe(65)
    expect(reviews.map((item) => (item as { word: string }).word)).toContain('真的')
    expect(session.queue[0].type).toBe('read')
    // The ten lessons' choice cards are due too, and count towards the backlog.
    const due = dueItems(state, DATA, tomorrow)
    expect(due.filter((item) => item.type === 'choose').length).toBeGreaterThan(0)
    expect(session.queue.filter((item) => item.type === 'lesson')).toHaveLength(newLessonLimit(due.length))
    expect(newLessonLimit(due.length)).toBeLessThan(newLessonLimit(65))
  })

  it('splits a large backlog: the most overdue cards first, the rest in the next session', () => {
    const state = replay(firstLessons(10))
    const words = [...DATA.words.values()].filter((word) => !state.cards.has(cardKey('read', word.simplified, word.pinyin)))
    words.slice(0, 40).forEach((word, index) =>
      state.cards.set(cardKey('read', word.simplified, word.pinyin), cardAtStep(0, START - index * DAY_MS)),
    )
    const now = START + DAY_MS
    const due = dueItems(state, DATA, now)
    const settings = { ...DEFAULT_SETTINGS, reviewsPerSession: 20 }
    const session = startSession(state, DATA, now, settings)
    expect(session.queue.slice(0, 20)).toEqual(due.slice(0, 20))
    expect(session.queue.filter((item) => !('first' in item && item.first) && item.type !== 'lesson')).toHaveLength(20)
    // The whole backlog, not just the part shown, holds back new material.
    expect(session.queue.filter((item) => item.type === 'lesson')).toHaveLength(newLessonLimit(due.length))
  })
})

describe('review only', () => {
  it('uses the guided plan’s eligible reviews with the same cap and exposure protections', () => {
    const state = replay(firstLessons(7, 'read_correct'))
    const settings = { ...DEFAULT_SETTINGS, reviewsPerSession: 4 }
    const exposure = { words: new Set(['的|de5']), readings: new Set(['的|de5']) }
    const now = START + DAY_MS * 8
    const guided = startSession(state, DATA, now, settings, exposure)
    const review = startSession(state, DATA, now, settings, exposure, 'review')
    expect(review.queue).toEqual(guided.queue.filter(item => activityOf(item) === 'review'))
    expect(review.queue).toHaveLength(4)
    expect(review.held).toBe(guided.held)
    expect(review.held).toBeGreaterThan(0)
    expect(review.wordsLeft).toBe(0)
  })

  it('records a miss on the usual ladder and leaves it eligible for another pass', () => {
    const now = START + DAY_MS * 8
    const state = replay([lessonEvent(1, 'read_correct')])
    const review = startSession(state, DATA, now, DEFAULT_SETTINGS, undefined, 'review')
    expect(review.queue).toEqual([{ type: 'read', word: '的', first: false }])
    applyEvent(state, readEvent('的', 'missed', now))
    const next = afterAnswer(review, state, DATA, review.queue[0], 'missed')
    expect(next.queue).toHaveLength(0)
    expect(dueItems(state, DATA, now)).toEqual(review.queue)
    expect(state.cards.get(cardKey('read', '的', 'de5'))?.step).toBe(-1)
  })
})

describe('afterAnswer', () => {
  it('places the words a lesson unlocks right after it, then the anchor again if it is still being learned', () => {
    const state = replay(firstLessons(6, 'read_correct'))
    let session = startSession(state, DATA, START)
    expect(session.queue[0]).toEqual({ type: 'lesson', lesson: 7 })
    const item = session.queue[0]
    applyEvent(state, lessonEvent(7, 'not_yet'))
    session = afterAnswer(session, state, DATA, item, 'lesson')
    expect(session.queue.slice(0, 3)).toEqual([
      { type: 'read', word: '不是', first: true, primed: true }, // shown under "You say 不 in"
      { type: 'read', word: '是不是', first: true, primed: false },
      { type: 'read', word: '不了', first: true, primed: false },
    ])
    expect(session.queue[6]).toEqual({ type: 'read', word: '不', first: false, reinforcement: true })
    expect(session.wordsLeft).toBe(7)
  })

  it('repeats an anchor read right by ear before its lesson, if the lesson was not', () => {
    const state = replay([...firstLessons(6, 'read_correct'), readEvent('不', 'got', START, true)])
    const session = startSession(state, DATA, START)
    applyEvent(state, lessonEvent(7, 'not_yet'))
    expect(afterAnswer(session, state, DATA, session.queue[0], 'lesson').queue).toContainEqual({ type: 'read', word: '不', first: false, reinforcement: true })
  })

  it('does not repeat an anchor the learner read correctly before seeing the answer', () => {
    const state = replay(firstLessons(6, 'read_correct'))
    let session = startSession(state, DATA, START)
    applyEvent(state, lessonEvent(7, 'read_correct'))
    session = afterAnswer(session, state, DATA, session.queue[0], 'lesson')
    expect(session.queue.filter((item: Item) => item.type === 'read' && item.word === '不')).toHaveLength(0)
  })

  it('shows a missed card again a few cards later', () => {
    const session = { mode: 'guided' as const, queue: [{ type: 'read', word: '不是', first: true }, ...Array.from({ length: 5 }, (_, n) => ({ type: 'lesson', lesson: 10 + n }))] as Item[], wordsLeft: 0 }
    const next = afterAnswer(session, emptyState(), DATA, session.queue[0], 'missed')
    expect(next.queue[3]).toEqual({ type: 'read', word: '不是', first: false, reinforcement: true })
  })
})

describe('progress', () => {
  it('counts down only to an active, current review that the learner can answer', () => {
    const state = emptyState()
    expect(progress(state, DATA, START).nextDueAt).toBeNull()
    applyEvent(state, lessonEvent(1, 'read_correct'))
    // Tomorrow's choice needs another character. Neither a retired meaning nor an old reading counts.
    state.cards.set('meaning|的|de5', cardAtStep(MASTERED_STEP, START - 15 * DAY_MS))
    state.cards.set('read|了|liao3', cardAtStep(0, START))
    expect(progress(state, DATA, START)).toMatchObject({ dueNow: 0, nextDueAt: START + 3 * DAY_MS })
    applyEvent(state, lessonEvent(2, 'read_correct'))
    expect(progress(state, DATA, START).nextDueAt).toBe(START + DAY_MS)
    const tomorrow = START + DAY_MS
    expect(progress(state, DATA, tomorrow).dueNow).toBe(dueItems(state, DATA, tomorrow).length)
    expect(progress(state, DATA, START + 3 * DAY_MS)).toMatchObject({ dueNow: 4, nextDueAt: null })
  })

  it('separates what has been introduced from what has been mastered', () => {
    const state = replay([...firstLessons(7), readEvent('不是', 'got', START, true)])
    state.cards.set(cardKey('read', '我', 'wo3'), cardAtStep(3, START))
    const figures = progress(state, DATA, START)
    expect(figures).toMatchObject({ readingsIntroduced: 7, wordsIntroduced: 8, wordsMastered: 1, lessonsDone: 7 })
  })
})

describe('retiring cards', () => {
  it('keeps read cards active for good but retires mastered choose and meaning cards', () => {
    const state = replay([lessonEvent(1), lessonEvent(2)])
    const mastered = cardAtStep(MASTERED_STEP, START - 100 * DAY_MS)
    state.cards.set(cardKey('choose', '的', 'de5'), mastered)
    state.cards.set(cardKey('meaning', '我', 'wo3'), mastered)
    state.cards.set(cardKey('read', '我', 'wo3'), mastered)
    const due = dueItems(state, DATA, START)
    expect(due).toContainEqual({ type: 'read', word: '我', first: false })
    expect(due.filter((item) => item.type === 'choose' || item.type === 'meaning')).toEqual([])
    expect(progress(state, DATA, START).readingsRecognized).toBe(1)
  })
})

describe('transfer evidence', () => {
  it('credits each character reading of a word read right the first time', () => {
    const state = replay([...firstLessons(7), readEvent('不是', 'got', START, true), readEvent('是不是', 'missed', START, true)])
    const evidence = transferEvidence(state, DATA)
    expect(evidence.get('不|bu4')).toEqual({ tries: 2, right: 1 }) // 是不是's 不 is spoken bu5 but is the character reading bu4
    expect(evidence.get('是|shi4')).toEqual({ tries: 2, right: 1 })
    expect(evidence.has('的|de5')).toBe(false)
  })
})

describe('Home breakdowns', () => {
  it('counts the exact members, including placement, skips, retired cards and historical introductions', () => {
    const state = replay([lessonEvent(1, 'placed'), lessonEvent(2)])
    state.skipped = new Map([['了|le5', ['skip']]])
    state.introduced.set('了|old', 0)
    state.introduced.set('不|bu4', 7)
    const mastered = cardAtStep(3, START)
    for (const key of ['read|了|le5', 'choose|了|le5', 'meaning|了|le5', 'read|了|old', 'choose|了|old']) state.cards.set(key, mastered)
    state.vocabulary.set('了|old', 'new')
    state.vocabulary.set('了|le5', 'new')
    state.vocabulary.set('的|de5', 'known')
    const lists = progressLists(state, DATA)
    expect(lists.readingsIntroduced).toEqual(['的|de5', '了|le5', '了|old', '不|bu4'])
    expect(lists.readingsRecognized).toEqual(['了|le5'])
    expect(lists.wordsIntroduced).toEqual(['的', '了'])
    expect(lists.wordsMastered).toEqual(['了'])
    expect(lists.newVocabulary).toEqual(['了'])
    expect(lists.lessonsDone.map(lesson => lesson.word)).toEqual(['的', '了', '不'])
    expect(progress(state, DATA, START)).toMatchObject(Object.fromEntries(Object.entries(lists).map(([name, rows]) => [name, rows.length])))
  })
})

it('rechecks future reviews by answer type and reading after a mid-session preview', () => {
  const reviews: Item[] = [
    { type: 'choose', character: '了', pinyin: 'le5' },
    { type: 'choose', character: '了', pinyin: 'liao3' },
    { type: 'meaning', word: '了' },
    { type: 'meaning', word: '我' },
  ]
  const exposure = { words: new Set<string>(), readings: new Set(['了|le5']), choices: new Set(['了|le5']), meanings: new Set(['我|wo3']) }
  expect(withoutRevealed(emptyState(), reviews, DATA, exposure)).toEqual({ reviews: [reviews[1], reviews[2]], held: 2 })
})

it('a card repeated on purpose is asked and counts, whatever its kind; an ordinary one with a shown answer waits', () => {
  const items: Item[] = [
    { type: 'read', word: '了', first: false },
    { type: 'meaning', word: '了' },
    { type: 'choose', character: '了', pinyin: 'le5' },
  ]
  const keys = ['read|了|le5', 'meaning|了|le5', 'choose|了|le5']
  const shown = { words: new Set(['了|le5']), readings: new Set(['了|le5']), choices: new Set(['了|le5']), meanings: new Set(['了|le5']) }
  const at = (step: number) => {
    const state = replay([lessonEvent(1), lessonEvent(2), lessonEvent(3)])
    state.cards = new Map(keys.map((key) => [key, { ...cardAtStep(Math.max(step, 0), START - 30 * DAY_MS), step }]))
    return state
  }
  const asked = (step: number) => startSession(at(step), DATA, START, undefined, shown, 'review')
  expect(asked(-1).queue).toEqual(items)
  expect(asked(-1).held).toBe(0)
  expect(asked(1).queue).toEqual([])
  expect(asked(1).held).toBe(3)
  // A retry keeps its place after the next answer, even once the card is off the relearning step.
  const retries = items.map((item): Item => ({ ...item, reinforcement: true }))
  expect(withoutRevealed(at(1), retries, DATA, shown)).toEqual({ reviews: retries, held: 0 })
  expect(withoutRevealed(at(1), items, DATA, shown)).toEqual({ reviews: [], held: 3 })
  expect(items.map((item) => repeatsAnswer(at(-1), DATA, item))).toEqual([true, true, true])
  expect(repeatsAnswer(at(-1), DATA, { type: 'lesson', lesson: 2 })).toBe(false)
})
