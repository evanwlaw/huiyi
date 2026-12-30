import { expect, it } from 'vitest'
import { MESSAGES } from './messages.ts'
import type { LearnerEvent, Recognition } from './model/learner.ts'
import type { Grade } from './model/scheduler.ts'
import { missedLast, practiceHelp } from './practiceHelp.ts'

it('connects sound to print only for a word the learner says they understand', () => {
  for (const examples of [true, false]) {
    expect(practiceHelp('use', examples)).toBe('help.sound')
    expect(practiceHelp('understand', examples)).toBe('help.sound')
    expect(practiceHelp(undefined, examples)).toBeUndefined()
  }
  for (const report of ['sounds', 'new'] as const) {
    expect(practiceHelp(report, true)).toBe('help.example')
    expect(practiceHelp(report, false)).toBe('help.meaning') // 尴尬 lists no example words
  }
})

it('names the examples as the card does', () => {
  expect(MESSAGES['help.example'].en).toContain(MESSAGES['lesson.sayItIn'].en)
  expect(MESSAGES['help.example'].zh).toContain(MESSAGES['lesson.sayItIn'].zh)
})

const lesson = (recognition: Recognition, pinyin = 'yin2 hang2'): LearnerEvent =>
  ({ kind: 'lesson', at: '2026-12-20T12:00:00.000Z', lesson: 489, word: '银行', pinyin, readings: [], recognition })
const review = (answer: Grade, card: 'read' | 'meaning' = 'read'): LearnerEvent =>
  ({ kind: 'review', at: '2026-12-20T12:00:00.000Z', card, word: '银行', pinyin: 'yin2 hang2', answer, first: false })
const missed = (log: LearnerEvent[], saidNotYet = false) => missedLast(log, '银行', 'yin2 hang2', saidNotYet)

it('knows a miss only from a failed reading or the Not yet button', () => {
  expect(missed([lesson('read_wrong')])).toBe(true)
  expect(missed([review('missed')])).toBe(true)
  expect(missed([lesson('not_yet')], true)).toBe(true)
  // Also what Show answer saves after a recent look, which is not a miss.
  expect(missed([lesson('not_yet')])).toBe(false)
  expect(missed([])).toBe(false)
  expect(missed([lesson('read_correct')])).toBe(false)
  expect(missed([lesson('placed')])).toBe(false)
})

it('follows the last reading of this exact word, not its meaning or another reading', () => {
  expect(missed([review('missed'), review('got')])).toBe(false)
  expect(missed([lesson('read_correct'), review('missed')])).toBe(true)
  expect(missed([review('got'), review('missed', 'meaning')])).toBe(false)
  expect(missed([lesson('read_wrong', 'yin2 xing2')])).toBe(false)
})
