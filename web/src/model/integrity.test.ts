// Regression tests for the independent review's findings: assessments must
// not reveal their own answers, placement must not decide vocabulary, and
// progress must survive a curriculum revision. Each test runs components
// together (placement, replay, session order, choice questions), on real
// records.

import { describe, expect, it } from 'vitest'
import { choiceQuestion } from './choices.ts'
import { reconcile } from './curriculum.ts'
import { transferEvidence } from './evidence.ts'
import { cardKey, replay, type LearnerEvent, type LearnerState } from './learner.ts'
import { placementEvents } from './placement.ts'
import { DAY_MS, QUICK_CHECK_STEP } from './scheduler.ts'
import { afterAnswer, asksVocabulary, dueItems, isLessonDone, startSession, type Item } from './session.ts'
import { DATA, lessonEvent, START } from './testing.ts'
import { indexData, readingKey, wordReadingKeys, type AppData, type Lesson, type LessonCharacter, type LessonWord } from './types.ts'
import previous from './fixtures/previous.json'
import sample from './fixtures/sample.json'

const at = (time: number) => new Date(time).toISOString()
const stamp = (events: ReturnType<typeof placementEvents>, time = START): LearnerEvent[] =>
  events.map((event) => ({ ...event, at: at(time) }) as LearnerEvent)

/** Indexes of read items that come after a card showing the same word's pronunciation in the same session. */
function primedReads(queue: Item[], data: AppData): number[] {
  return queue.flatMap((item, index) => {
    if (item.type !== 'read' || item.first) return []
    const keys = wordReadingKeys(data.words.get(item.word)!)
    const revealed = queue
      .slice(0, index)
      .some(
        (earlier) =>
          (earlier.type === 'choose' && keys.includes(readingKey(earlier.character, earlier.pinyin))) ||
          (earlier.type === 'meaning' && earlier.word === item.word),
      )
    return revealed ? [index] : []
  })
}

describe('reviews never show a pronunciation before asking for it', () => {
  it('placed words are read before their choice cards give the pinyin away', () => {
    const state = replay(stamp(placementEvents([1, 2, 3], DATA)))
    const session = startSession(state, DATA, START + 3 * DAY_MS + 60_000)
    const reviews = session.queue.filter((item) => item.type !== 'lesson')
    expect(reviews.filter((item) => item.type === 'read').map((item) => (item as { word: string }).word)).toEqual(['的', '了', '我'])
    expect(primedReads(session.queue, DATA)).toEqual([])
  })

  it('a word marked new is read before its meaning card shows its pinyin', () => {
    const events: LearnerEvent[] = [
      lessonEvent(1, 'not_yet'),
      lessonEvent(2, 'not_yet'),
      { at: at(START), kind: 'vocab', word: '了', pinyin: 'le5', answer: 'new' },
      { at: at(START), kind: 'review', card: 'read', word: '了', pinyin: 'le5', answer: 'got', first: false },
    ]
    const session = startSession(replay(events), DATA, START + 2 * DAY_MS)
    expect(session.queue.some((item) => item.type === 'meaning')).toBe(true)
    expect(primedReads(session.queue, DATA)).toEqual([])
  })
})

describe('placement leaves vocabulary to the learner', () => {
  it('records no vocabulary answer, and the quick check asks for one', () => {
    const state = replay(stamp(placementEvents([3], DATA)))
    expect(state.vocabulary.has('我|wo3')).toBe(false)
    const item = startSession(state, DATA, START + 3 * DAY_MS + 60_000).queue.find((each) => each.type === 'read')!
    expect(asksVocabulary(state, DATA, item)).toBe(true)
  })

  it('a placed word the learner then marks new gets a meaning card, kept across a reload', () => {
    const events = [
      ...stamp(placementEvents([3], DATA)),
      { at: at(START + 3 * DAY_MS), kind: 'review', card: 'read', word: '我', pinyin: 'wo3', answer: 'missed', first: false },
      { at: at(START + 3 * DAY_MS), kind: 'vocab', word: '我', pinyin: 'wo3', answer: 'new' },
    ] as LearnerEvent[]
    const reloaded = replay(JSON.parse(JSON.stringify(events)))
    expect(reloaded.vocabulary.get('我|wo3')).toBe('new')
    expect(reloaded.cards.has(cardKey('meaning', '我', 'wo3'))).toBe(true)
    expect(reloaded.cards.get(cardKey('read', '我', 'wo3'))!.step).toBeLessThan(0) // relearning
    expect(asksVocabulary(reloaded, DATA, { type: 'read', word: '我', first: false })).toBe(false)
  })
})

describe('first attempts right after a lesson showed the word', () => {
  it('are marked primed, start on the ordinary schedule and are not counted as transfer', () => {
    const state = replay([lessonEvent(4), lessonEvent(7)]) // 是, then 不
    const session = afterAnswer({ mode: 'guided' as const, queue: [{ type: 'lesson', lesson: 7 }], wordsLeft: 10 }, state, DATA, { type: 'lesson', lesson: 7 }, 'lesson')
    const reads = session.queue.filter((item): item is Extract<Item, { type: 'read' }> => item.type === 'read')
    expect(reads.find((item) => item.word === '不是')!.primed).toBe(true) // shown as bú shì under "You say 不 in"
    expect(reads.find((item) => item.word === '是不是')!.primed).toBe(false)
    const after = replay([
      lessonEvent(4),
      lessonEvent(7),
      { at: at(START), kind: 'review', card: 'read', word: '不是', pinyin: 'bu4 shi4', answer: 'got', first: true, primed: true },
    ])
    expect(after.cards.get(cardKey('read', '不是', 'bu4 shi4'))!.step).toBeLessThan(QUICK_CHECK_STEP)
    expect(transferEvidence(after, DATA).get('不|bu4')).toBeUndefined()
  })
})

describe('progress from an earlier curriculum', () => {
  const current = previous.current as { lessons: Lesson[]; words: LessonWord[]; characters: LessonCharacter[] }
  const data = indexData(
    [...(sample.lessons as Lesson[]), ...current.lessons].sort((a, b) => a.number - b.number),
    [...(sample.words as LessonWord[]), ...current.words],
    [...(sample.characters as LessonCharacter[]), ...current.characters],
  )
  // A learner who did lessons 1-20 and then the previous curriculum's 240, 406, 407 and 955.
  const old = (number: number): LearnerEvent => {
    const lesson = previous.previous.find((each) => each.number === number)!
    return {
      at: at(START + DAY_MS),
      kind: 'lesson',
      lesson: lesson.number,
      word: lesson.word,
      pinyin: lesson.pinyin,
      readings: lesson.new.map((reading) => readingKey(reading.character, reading.pinyin)),
      recognition: 'read_wrong',
    }
  }
  const events: LearnerEvent[] = [
    ...Array.from({ length: 20 }, (_, index) => lessonEvent(index + 1)),
    old(240), // 结果 jie1 guo3: now jie2 guo3
    old(406), // 重点: no longer a lesson; lesson 406 is now 推荐
    old(407), // 推荐: now lesson 406
    old(955), // 便宜 bian4 yi2: now pian2 yi5
  ]
  const state: LearnerState = replay(reconcile(events, data))
  const lesson = (number: number) => data.lessons.find((each) => each.number === number)!

  it('matches lessons by word and reading, not by number', () => {
    expect(isLessonDone(state, lesson(406))).toBe(true) // 推荐, done as the old lesson 407
    expect(isLessonDone(state, lesson(407))).toBe(false) // 左右: the old 407 was 推荐
    expect(isLessonDone(state, lesson(240))).toBe(false) // 结果 jie2 guo3 is taught again
    expect(isLessonDone(state, lesson(955))).toBe(false) // 便宜 pian2 yi5
    const session = startSession(state, data, START + 2 * DAY_MS)
    expect(session.queue.filter((item) => item.type === 'lesson').map((item) => (item as { lesson: number }).lesson)).toContain(240)
  })

  it('drops readings the curriculum no longer teaches without discarding the log', () => {
    expect(state.introduced.has('结|jie1')).toBe(false)
    expect(state.introduced.has('宜|yi2')).toBe(true) // still taught, by the new 便宜
    expect(events).toHaveLength(24)
  })

  it('never asks a card for an obsolete reading, and every choice card can be built', () => {
    const later = START + 30 * DAY_MS
    const due = dueItems(state, data, later)
    expect(due).not.toContainEqual({ type: 'choose', character: '结', pinyin: 'jie1' })
    expect(due.some((item) => item.type === 'read' && item.word === '结果')).toBe(false) // its old reading's card
    for (const item of due) if (item.type === 'choose') expect(() => choiceQuestion(state, data, item.character, item.pinyin)).not.toThrow()
  })

  it('without reconciling, the same log would skip a lesson and ask an obsolete card', () => {
    const raw = replay(events)
    expect(raw.lessons.has(407)).toBe(true)
    expect(raw.cards.has(cardKey('choose', '结', 'jie1'))).toBe(true)
  })
})
