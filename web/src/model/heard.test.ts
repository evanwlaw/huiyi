import { describe, expect, it } from 'vitest'
import { isExposed, NO_EXPOSURE, recentExposure } from './exposure.ts'
import { replay, type LearnerEvent } from './learner.ts'
import { DAY_MS } from './scheduler.ts'
import { afterAnswer, HEARD_PER_SESSION, startSession, unlockedWords, type HeardWord, type Item } from './session.ts'
import { DATA, lessonEvent, readEvent, START } from './testing.ts'
import type { LessonWord } from './types.ts'

const marked = (...words: string[]): HeardWord[] => words.map(word => ({ word, pinyin: DATA.words.get(word)!.pinyin }))
const plan = (events: LearnerEvent[], words: HeardWord[], now = START, exposure = NO_EXPOSURE) =>
  startSession(replay(events), DATA, now, undefined, exposure, 'heard', words)
const asked = (queue: Item[]) => queue.map(item => (item.type === 'read' ? item.word + (item.first ? ' first' : '') : item.type))

describe('words known by ear', () => {
  it('asks a word whose characters were never taught, as a first read, most frequent first', () => {
    expect(asked(plan([], marked('别人', '不是')).queue)).toEqual(['不是 first', '别人 first'])
  })

  it('asks due words most overdue first, then new ones, and never a word before its date', () => {
    const events = [
      readEvent('别人', 'got', START - 9 * DAY_MS, true), // due 6 days ago
      readEvent('这个', 'got', START - 20 * DAY_MS, true), // due 17 days ago
      readEvent('我们', 'got', START - DAY_MS, true), // due in 2 days
    ]
    expect(asked(plan(events, marked('不是', '别人', '这个', '我们')).queue)).toEqual(['这个', '别人', '不是 first'])
  })

  it('holds a word whose pinyin was just shown, but not one being relearned', () => {
    const events = [readEvent('不是', 'missed', START - 60_000, true), readEvent('这个', 'got', START - 9 * DAY_MS)]
    const exposure = recentExposure([...events, readEvent('这个', 'got', START - 60_000), readEvent('别人', 'got', START - 60_000)], DATA, START)
    const session = plan(events, marked('不是', '这个', '别人'), START, exposure)
    expect(asked(session.queue)).toEqual(['不是'])
    expect(session.held).toBe(2)
  })

  it('leaves out skipped words and readings the course has no card for', () => {
    const state = replay([])
    state.skipped = new Map([['不是|bu4 shi4', ['a']]])
    const session = startSession(state, DATA, START, undefined, NO_EXPOSURE, 'heard', [...marked('不是'), { word: '了', pinyin: 'liao3' }])
    expect(session.queue).toEqual([])
  })

  it('asks single characters before longer words that show their reading, however overdue', () => {
    const events = [readEvent('我们', 'got', START - 20 * DAY_MS, true), readEvent('我', 'got', START - 9 * DAY_MS, true)]
    expect(asked(plan(events, marked('我们', '我')).queue)).toEqual(['我', '我们'])
  })

  it('asks a word before a longer one that contains it', () => {
    const word = (simplified: string, pinyin: string): LessonWord => ({ ...DATA.words.get('我们')!, simplified, pinyin, character_readings: pinyin.split(' ') })
    const data = { ...DATA, words: new Map([...DATA.words, ['朋友', word('朋友', 'peng2 you5')], ['女朋友', word('女朋友', 'nü3 peng2 you5')]]) }
    const events = [
      { ...readEvent('我们', 'got', START - 20 * DAY_MS, true), word: '女朋友', pinyin: 'nü3 peng2 you5' },
      { ...readEvent('我们', 'got', START - 9 * DAY_MS, true), word: '朋友', pinyin: 'peng2 you5' },
    ] as LearnerEvent[]
    const words = [{ word: '女朋友', pinyin: 'nü3 peng2 you5' }, { word: '朋友', pinyin: 'peng2 you5' }]
    expect(asked(startSession(replay(events), data, START, undefined, NO_EXPOSURE, 'heard', words).queue)).toEqual(['朋友', '女朋友'])
  })

  it('counts a word as shown inside a longer one only where the syllables are the same', () => {
    const word = (simplified: string, pinyin: string) => ({ simplified, pinyin, character_readings: pinyin.split(' ') }) as LessonWord
    const shown = (key: string) => ({ words: new Set([key]), readings: new Set<string>() })
    expect(isExposed(word('朋友', 'peng2 you5'), shown('女朋友|nü3 peng2 you5'))).toBe(true)
    expect(isExposed(word('时候', 'shi2 hou5'), shown('有时候|you3 shi2 hou5'))).toBe(true)
    // 士大夫 shì dà fū says nothing about 大夫 dài fu, "doctor".
    expect(isExposed(word('大夫', 'dai4 fu5'), shown('士大夫|shi4 da4 fu1'))).toBe(false)
    expect(isExposed(word('女朋友', 'nü3 peng2 you5'), shown('朋友|peng2 you5'))).toBe(false)
  })

  it('is a short session', () => {
    const words = [...DATA.words.keys()].slice(0, HEARD_PER_SESSION + 3)
    expect(plan([], marked(...words)).queue).toHaveLength(HEARD_PER_SESSION)
  })

  it('reading a word this way teaches none of its characters, and later lessons neither repeat nor re-count it', () => {
    const events = [readEvent('不是', 'got', START, true)]
    const state = replay(events)
    expect(state.introduced.size).toBe(0)
    const later = replay([...events, lessonEvent(4, 'not_yet', START + DAY_MS), lessonEvent(7, 'not_yet', START + DAY_MS)])
    expect(unlockedWords(later, DATA)).not.toContain('不是')
    expect([...later.newWordsByDay.values()]).toEqual([1])
  })

  it('shows a missed word again in the same session', () => {
    const session = plan([], marked('不是', '别人'))
    const after = afterAnswer(session, replay([readEvent('不是', 'missed', START, true)]), DATA, session.queue[0], 'missed')
    expect(asked(after.queue)).toEqual(['别人 first', '不是'])
  })
})
