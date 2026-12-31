import { describe, expect, it } from 'vitest'
import type { ProgressEvent } from './events.ts'
import { localDay, type LearnerEvent } from './learner.ts'
import { checkMigration, unexplained } from './migrationCheck.ts'
import { DAY_MS } from './scheduler.ts'
import { DATA, lessonEvent, readEvent, START } from './testing.ts'

const at = (day: number) => START + day * DAY_MS
const iso = (day: number) => new Date(at(day)).toISOString()

describe('checking a migrated v1 log against the app today', () => {
  it('passes with nothing to report when every time is trusted', async () => {
    const log = [lessonEvent(7), readEvent('不是', 'got', at(0.01), true), readEvent('不是', 'got', at(3.1))]
    expect(await checkMigration(log, DATA)).toEqual({ passed: true, problems: [], rejected: [], changed: [] })
  })

  it('passes when the clock went back 5 minutes during a session, which can stamp an answer before its card was due', async () => {
    const minute = 1 / 1440
    const start = [readEvent('不是', 'got', at(0), true), readEvent('他', 'got', at(minute), true)]
    expect(await checkMigration([...start, readEvent('不是', 'got', at(3 - 5 * minute))], DATA)).toEqual({ passed: true, problems: [], rejected: [], changed: [] })
    // Also when an answer before the change is rejected.
    const session = [readEvent('他', 'got', at(3 + 4 * minute)), readEvent('不是', 'got', at(3 - minute)), readEvent('我们', 'got', at(3 + 9 * minute), true)]
    const report = await checkMigration([...start, ...session], DATA)
    expect(report.problems).toEqual([])
    expect(report.rejected.map(({ word }) => word)).toEqual(['他'])
    expect(report.changed.map(({ card }) => card)).toEqual(['read|他|ta1'])
  })

  it('lists each rejected answer and each changed card with its old and new due dates', async () => {
    const log = [lessonEvent(7), readEvent('不是', 'got', at(365), true), readEvent('他', 'got', at(1), true)]
    const report = await checkMigration(log, DATA)
    expect(report.passed).toBe(true)
    expect(report.rejected).toEqual([{ position: 2, word: '不是', pinyin: 'bu4 shi4', at: iso(365), from: iso(0), until: iso(1) }])
    expect(report.changed).toEqual([{ card: 'read|不是|bu4 shi4', before: iso(368), after: iso(3) }])
  })

  it('fails on a difference no rejected time explains, even when other times were rejected', async () => {
    // A lesson recorded twice by two tabs, the second failed: today's app counts two lessons, the replay one.
    const twice: LearnerEvent[] = [lessonEvent(7, 'read_correct'), lessonEvent(7, 'not_yet', at(0.01))]
    const clock = [readEvent('不是', 'got', at(365), true), readEvent('他', 'got', at(1), true)]
    for (const log of [twice, [...twice, ...clock]]) {
      const report = await checkMigration(log, DATA)
      expect(report.passed).toBe(false)
      expect(report.problems.join()).toContain('lessonsByDay')
    }
  })

  it('a rejected time explains only its own cards, first attempt and days', () => {
    const event = { id: 'a', device: 'A', sequence: 2, ...readEvent('不是', 'got', at(365), true) } as ProgressEvent
    const own = ['card read|不是|bu4 shi4', 'first attempt 不是|bu4 shi4', `newWordsByDay ${localDay(at(365))}`, `newWordsByDay ${localDay(at(0))}`]
    const others = ['card read|他|ta1', 'first attempt 他|ta1', `lessonsByDay ${localDay(at(9))}`, 'introduced 不|bu4', 'lessons 7', 'vocabulary 不是|bu4 shi4']
    expect(unexplained([...own, ...others], [{ event, from: at(0), until: at(1) }])).toEqual(others)
    expect(unexplained(own, [])).toEqual(own)
  })
})
