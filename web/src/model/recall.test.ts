// Regression tests for the verification of the remediation: reading checks
// must stay independent across session boundaries and of every card that
// shows a pronunciation (reading, meaning and choice cards);
// first attempts are primed by anything shown earlier in the sitting; old
// placement vocabulary is not kept as the learner's answer. Components run
// together: sessions are played through as the app records them.

import { describe, expect, it } from 'vitest'
import { choiceQuestion } from './choices.ts'
import { reconcile } from './curriculum.ts'
import { EXPOSURE_WINDOW_MS, isExposed, recentExposure, type Exposure } from './exposure.ts'
import { replay, type LearnerEvent, type UnstampedEvent } from './learner.ts'
import { placementEvents } from './placement.ts'
import { DAY_MS } from './scheduler.ts'
import { afterAnswer, asksVocabulary, DEFAULT_SETTINGS, isPrimedAttempt, progress, startSession, type Item, type Session, type Settings } from './session.ts'
import { DATA, lessonEvent, lessonNumbered, readEvent, START } from './testing.ts'
import { transferEvidence } from './evidence.ts'
import { QUICK_CHECK_STEP } from './scheduler.ts'
import { cardKey } from './learner.ts'
import { indexData, readingKey, type Lesson, type LessonCharacter, type LessonWord } from './types.ts'
import sample from './fixtures/sample.json'

const at = (time: number) => new Date(time).toISOString()
const MINUTE = 60_000

/** The events the app records for an item answered "got" (as App.tsx and the cards do). */
function answerEvents(item: Item, log: LearnerEvent[]): UnstampedEvent[] {
  const state = replay(log)
  if (item.type === 'introduction') throw new Error('nothing is skipped here')
  if (item.type === 'lesson') {
    const lesson = lessonNumbered(item.lesson)
    return [
      { kind: 'lesson', lesson: lesson.number, word: lesson.word, pinyin: lesson.pinyin, readings: lesson.new.map((reading) => readingKey(reading.character, reading.pinyin)), recognition: 'not_yet' },
      { kind: 'vocab', word: lesson.word, pinyin: lesson.pinyin, answer: 'known' },
    ]
  }
  if (item.type === 'choose') {
    const question = choiceQuestion(state, DATA, item.character, item.pinyin)
    return [{ kind: 'review', card: 'choose', word: item.character, pinyin: item.pinyin, answer: 'got', first: false, chose: item.character, context: question.context.simplified }]
  }
  const word = DATA.words.get(item.word)!
  const review: UnstampedEvent = { kind: 'review', card: item.type, word: word.simplified, pinyin: word.pinyin, answer: 'got', first: item.type === 'read' && item.first }
  return item.type === 'read' && asksVocabulary(state, DATA, item) ? [review, { kind: 'vocab', word: word.simplified, pinyin: word.pinyin, answer: 'known' }] : [review]
}

/** A log and a start time in; the session played through, answering everything right, 10 seconds a card. */
function playSession(log: LearnerEvent[], now: number, settings: Settings = DEFAULT_SETTINGS) {
  let session: Session = startSession(replay(log), DATA, now, settings, recentExposure(log, DATA, now))
  const shown: Item[] = []
  let time = now
  for (let guard = 0; session.queue.length > 0 && guard < 500; guard++) {
    const item = session.queue[0]
    time += 10_000
    log = [...log, ...answerEvents(item, log).map((event) => ({ ...event, at: at(time) }) as LearnerEvent)]
    shown.push(item)
    session = afterAnswer(session, replay(log), DATA, item, item.type === 'lesson' ? 'lesson' : 'got', recentExposure(log, DATA, time))
  }
  return { log, shown, end: time }
}

const readWords = (queue: Item[]) => queue.flatMap((item) => (item.type === 'read' && !item.first ? [item.word] : []))

/** Read items of a session queue whose pronunciation an earlier read or meaning card of the same queue reveals. */
function revealedInQueue(queue: Item[]): string[] {
  const exposure: Exposure = { words: new Set(), readings: new Set() }
  const found: string[] = []
  for (const item of queue) {
    if (item.type === 'read' && !item.first && isExposed(DATA.words.get(item.word)!, exposure)) found.push(item.word)
    if (item.type === 'read' || item.type === 'meaning') {
      const word = DATA.words.get(item.word)!
      exposure.words.add(`${word.simplified}|${word.pinyin}`)
      Array.from(word.simplified).forEach((character, index) => exposure.readings.add(readingKey(character, word.character_readings[index])))
    }
  }
  return found
}

describe('reading checks after a backlog split across sessions', () => {
  // Every sample lesson placed; the quick checks pile up while the learner is
  // away. Each placed lesson's choice and read cards are equally overdue, so
  // a session limit can end the first session on a choice card whose read
  // card is left for the next one (the verification's 看 case).
  const placed = placementEvents(
    DATA.lessons.map((lesson) => lesson.number),
    DATA,
  ).map((event) => ({ ...event, at: at(START) }) as LearnerEvent)
  const settings = { ...DEFAULT_SETTINGS, reviewsPerSession: 5 }

  it('do not follow the choice card that ended the previous session', () => {
    const first = playSession(placed, START + 12 * DAY_MS, settings)
    const last = first.shown.filter((item) => item.type === 'choose').at(-1) as Extract<Item, { type: 'choose' }>
    expect(last.character).toBe('我') // choice 我 wǒ closes the first session
    const now = first.end + MINUTE // "Start" again straight away
    const next = startSession(replay(first.log), DATA, now, settings, recentExposure(first.log, DATA, now))
    expect(readWords(next.queue)).not.toContain('我')
    const shown = recentExposure(first.log, DATA, now)
    expect(readWords(next.queue).filter((word) => isExposed(DATA.words.get(word)!, shown))).toEqual([])
  })

  it('come back once the sitting is over', () => {
    const first = playSession(placed, START + 12 * DAY_MS, settings)
    const later = first.end + EXPOSURE_WINDOW_MS + MINUTE
    const next = startSession(replay(first.log), DATA, later, settings, recentExposure(first.log, DATA, later))
    expect(readWords(next.queue)).toContain('我')
  })
})

describe('reading checks within a session', () => {
  it('ask a character before a word that shows its reading (人 before 有人)', () => {
    const events: LearnerEvent[] = [
      lessonEvent(10, 'read_correct', START - 12 * DAY_MS), // 有
      lessonEvent(15, 'read_correct', START - 12 * DAY_MS), // 人
      { ...readEvent('有人', 'got', START - 13 * DAY_MS, true) }, // tried first, so more overdue
    ]
    const session = startSession(replay(events), DATA, START)
    expect(readWords(session.queue)).toEqual(expect.arrayContaining(['有', '人', '有人']))
    expect(revealedInQueue(session.queue)).toEqual([])
    expect(readWords(session.queue).indexOf('人')).toBeLessThan(readWords(session.queue).indexOf('有人'))
  })

  it('allow 好好 after 好 alone, which does not reveal the longer word', () => {
    const events: LearnerEvent[] = [
      lessonEvent(19, 'read_correct', START - 12 * DAY_MS), // 好
      readEvent('好好', 'got', START - 13 * DAY_MS, true),
    ]
    const session = startSession(replay(events), DATA, START)
    expect(readWords(session.queue)).toContain('好')
    expect(revealedInQueue(session.queue)).toEqual([])
    expect(readWords(session.queue)).toContain('好好')
  })
})

describe('reading checks after a card that showed the word', () => {
  it('tracks only the examples actually shown with pinyin, and releases them after the window', () => {
    const log = [lessonEvent(2, 'read_correct', START)]
    const shown = recentExposure(log, DATA, START + MINUTE)
    expect(isExposed(DATA.words.get('太好了')!, shown)).toBe(true)
    expect(isExposed(DATA.words.get('为了')!, shown)).toBe(false)
    expect(isExposed(DATA.words.get('太好了')!, recentExposure(log, DATA, START + EXPOSURE_WINDOW_MS))).toBe(false)
  })

  it('showing the reading of 好 alone does not prime 好好', () => {
    const log = [readEvent('好', 'got', START)]
    const exposure = recentExposure(log, DATA, START + MINUTE)
    expect(isExposed(DATA.words.get('好')!, exposure)).toBe(true)
    expect(isExposed(DATA.words.get('好好')!, exposure)).toBe(false)
  })

  it('wait when a longer word showed a character\'s reading (the 一点 / 点 case)', () => {
    const log: LearnerEvent[] = [
      lessonEvent(15, 'read_correct', START - 12 * DAY_MS), // 人
      readEvent('有人', 'got', START), // shows yǒu rén
    ]
    const now = START + 2 * MINUTE
    expect(readWords(startSession(replay(log), DATA, now, DEFAULT_SETTINGS, recentExposure(log, DATA, now)).queue)).not.toContain('人')
  })

  it('wait when a choice card showed the word it was asked in', () => {
    const log: LearnerEvent[] = [
      lessonEvent(13, 'read_correct', START - 12 * DAY_MS), // 他
      readEvent('他们', 'got', START - 13 * DAY_MS, true),
      { at: at(START), kind: 'review', card: 'choose', word: '他', pinyin: 'ta1', answer: 'got', first: false, chose: '他', context: '他们' },
    ]
    const now = START + 2 * MINUTE
    const queue = startSession(replay(log), DATA, now, DEFAULT_SETTINGS, recentExposure(log, DATA, now)).queue
    expect(readWords(queue)).not.toContain('他们')
    expect(readWords(queue)).not.toContain('他')
  })
})

describe('first attempts primed earlier in the sitting', () => {
  const unlockAfter = (shownLesson: number, unlocking: number, gap: number, word: string, before: number[] = []) => {
    const log: LearnerEvent[] = [
      ...before.map((number) => lessonEvent(number, 'not_yet', START - DAY_MS)),
      lessonEvent(shownLesson, 'not_yet', START),
      lessonEvent(unlocking, 'not_yet', START + gap),
    ]
    const now = START + gap
    const session = afterAnswer(
      { mode: 'guided' as const, queue: [{ type: 'lesson', lesson: unlocking }], wordsLeft: 10 },
      replay(log),
      DATA,
      { type: 'lesson', lesson: unlocking },
      'lesson',
      recentExposure(log, DATA, now),
    )
    return session.queue.find((item): item is Extract<Item, { type: 'read' }> => item.type === 'read' && item.word === word)!
  }

  it('不了, shown by lesson 2 and tried 3 m 48 s later after lesson 7', () => {
    expect(unlockAfter(2, 7, 3 * MINUTE + 48_000, '不了').primed).toBe(true)
  })

  it('他人, shown by lesson 13 and tried 1 m 42 s later after lesson 15', () => {
    expect(unlockAfter(13, 15, MINUTE + 42_000, '他人').primed).toBe(true)
  })

  it('not when the showing was in an earlier sitting', () => {
    expect(unlockAfter(2, 7, EXPOSURE_WINDOW_MS + MINUTE, '不了').primed).toBe(false)
  })
})

describe('vocabulary answers written by the old placement', () => {
  // The previous placement recorded "known" for every placed word, in the same
  // batch (same time stamp) as the placed lesson.
  const placedWithVocabulary: LearnerEvent[] = [
    { ...(placementEvents([3], DATA)[0] as Omit<Extract<LearnerEvent, { kind: 'lesson' }>, 'at'>), at: at(START) },
    { at: at(START), kind: 'vocab', word: '我', pinyin: 'wo3', answer: 'known' },
  ]
  const missed = readEvent('我', 'missed', START + 3 * DAY_MS)

  it('are not the learner\'s answer: the next check still asks "New word to me"', () => {
    const state = replay(reconcile([...placedWithVocabulary, missed], DATA))
    expect(asksVocabulary(state, DATA, { type: 'read', word: '我', first: false })).toBe(true)
  })

  it('a genuine answer given later is kept', () => {
    const answered: LearnerEvent = { at: at(START + 3 * DAY_MS), kind: 'vocab', word: '我', pinyin: 'wo3', answer: 'known' }
    const state = replay(reconcile([...placedWithVocabulary, missed, answered], DATA))
    expect(state.vocabulary.get('我|wo3')).toBe('known')
    expect(asksVocabulary(state, DATA, { type: 'read', word: '我', first: false })).toBe(false)
  })

  it('a lesson\'s own answer, recorded with the lesson, is kept', () => {
    const events: LearnerEvent[] = [lessonEvent(3), { at: at(START), kind: 'vocab', word: '我', pinyin: 'wo3', answer: 'known' }]
    expect(replay(reconcile(events, DATA)).vocabulary.get('我|wo3')).toBe('known')
  })
})

describe('progress figures', () => {
  it('count a word marked new once, not once per reading it has had', () => {
    const events: LearnerEvent[] = [
      { at: at(START), kind: 'vocab', word: '了解', pinyin: 'le5 jie3', answer: 'new' }, // a reading no longer taught
      { at: at(START), kind: 'vocab', word: '了解', pinyin: 'liao3 jie3', answer: 'new' },
    ]
    expect(progress(replay(events), DATA, START).newVocabulary).toBe(1)
  })
})

describe('placement', () => {
  it('shows no pronunciation: a placed lesson primes nothing and holds nothing back', () => {
    const placed = placementEvents([7], DATA).map((event) => ({ ...event, at: at(START) }) as LearnerEvent)
    const exposure = recentExposure(placed, DATA, START + MINUTE)
    expect(exposure.words.size + exposure.readings.size).toBe(0)
  })
})

describe('relearning', () => {
  it('is not held back: a lesson answered "Not yet" is practised again when the learner restarts at once', () => {
    const log: LearnerEvent[] = [lessonEvent(2, 'not_yet', START)] // 了, shown with its pinyin
    const now = START + 2 * MINUTE
    const session = startSession(replay(log), DATA, now, DEFAULT_SETTINGS, recentExposure(log, DATA, now))
    expect(session.queue[0]).toEqual({ type: 'read', word: '了', first: false })
    expect(session.held).toBe(0)
  })
})

describe('a single character tried right after a word showed its reading', () => {
  // Lesson 41 of the real lessons (python -m pipeline.mvp, 2026-12-17): 们 taught through 我们 wǒmen.
  const lesson41: Lesson = {
    number: 41,
    word: '我们',
    pinyin: 'wo3 men5',
    new: [{ character: '们', pinyin: 'men5' }],
    say_it_in: [{ character: '们', pinyin: 'men5', words: ['他们', '你们', '人们'] }],
    unlocks: ['他们', '你们', '们', '人们', '她们'],
  }
  const data = indexData([...(sample.lessons as Lesson[]), lesson41], sample.words as LessonWord[], sample.characters as LessonCharacter[])
  const lesson: LearnerEvent = { at: at(START), kind: 'lesson', lesson: 41, word: '我们', pinyin: 'wo3 men5', readings: ['们|men5'], recognition: 'not_yet' }

  it('们 after 我们 is primed: the lesson just showed how 们 is read', () => {
    const now = START + 20_000
    const session = afterAnswer({ mode: 'guided' as const, queue: [{ type: 'lesson', lesson: 41 }], wordsLeft: 10 }, replay([lesson]), data, { type: 'lesson', lesson: 41 }, 'lesson', recentExposure([lesson], data, now))
    const men = session.queue.find((item): item is Extract<Item, { type: 'read' }> => item.type === 'read' && item.word === '们')!
    expect(men.first).toBe(true)
    expect(men.primed).toBe(true)
  })

  it('a primed right answer gets no three-day start and is not transfer evidence', () => {
    const tried: LearnerEvent = { at: at(START + 20_000), kind: 'review', card: 'read', word: '们', pinyin: 'men5', answer: 'got', first: true, primed: true }
    const state = replay([lesson, tried])
    expect(state.cards.get(cardKey('read', '们', 'men5'))!.step).toBeLessThan(QUICK_CHECK_STEP)
    expect(transferEvidence(state, data).get('们|men5')).toBeUndefined()
    const independent = replay([lesson, { ...tried, primed: false }]) // the same answer, not primed
    expect(independent.cards.get(cardKey('read', '们', 'men5'))!.step).toBe(QUICK_CHECK_STEP)
  })
})

describe('a scheduled reading check looked up before its answer', () => {
  const DAY20 = START + 20 * DAY_MS
  const log = [readEvent('了', 'got', START, true)] // quick check, due on day 3
  const key = cardKey('read', '了', DATA.words.get('了')!.pinyin)
  const item: Item = { type: 'read', word: '了', first: false }
  const shown: Exposure = { words: new Set(), readings: new Set(['了|le5']) }
  const graded = (answer: 'got' | 'close' | 'missed', primed: boolean) =>
    replay([...log, { ...readEvent('了', answer, DAY20), ...(primed ? { primed: true } : {}) } as LearnerEvent])

  it('is recognised as primed, but relearning and unexposed checks are not', () => {
    const state = replay(log)
    expect(isPrimedAttempt(state, item, DATA, shown)).toBe(true)
    expect(isPrimedAttempt(state, item, DATA, { words: new Set(), readings: new Set() })).toBe(false)
    expect(isPrimedAttempt(graded('missed', false), item, DATA, shown)).toBe(false)
    expect(isPrimedAttempt(state, { ...item, reinforcement: true }, DATA, shown)).toBe(false)
  })

  it('Got it and Close leave the card as it was, still due; a later unaided answer counts', () => {
    const before = replay(log).cards.get(key)!
    expect(graded('got', true).cards.get(key)).toEqual(before)
    expect(graded('close', true).cards.get(key)).toEqual(before)
    expect(graded('got', false).cards.get(key)!.step).toBe(before.step + 1)
    const later = replay([...log, { ...readEvent('了', 'got', DAY20), primed: true } as LearnerEvent, readEvent('了', 'got', DAY20 + DAY_MS)])
    expect(later.cards.get(key)!.step).toBe(before.step + 1)
  })

  it('Missed still sends the card back to relearning', () => {
    expect(graded('missed', true).cards.get(key)).toMatchObject({ step: -1, lapses: 1 })
  })

  it('waits for the next sitting, when it is asked again', () => {
    const answered = [...log, { ...readEvent('了', 'got', DAY20), primed: true } as LearnerEvent]
    const plan = (now: number) => startSession(replay(answered), DATA, now, DEFAULT_SETTINGS, recentExposure(answered, DATA, now), 'review')
    expect(plan(DAY20 + MINUTE)).toMatchObject({ queue: [], held: 1 })
    expect(readWords(plan(DAY20 + EXPOSURE_WINDOW_MS + MINUTE).queue)).toEqual(['了'])
  })
})
