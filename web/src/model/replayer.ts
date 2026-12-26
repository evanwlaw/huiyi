// The learner's state for the app, worked out again after every answer.

import { reconcile } from './curriculum.ts'
import { type LearningEvent, type ProgressEvent } from './events.ts'
import { replay } from './learner.ts'
import { replayEvents, type Replayed } from './merge.ts'
import type { AppData } from './types.ts'

export type Replay = Pick<Replayed, 'state' | 'log' | 'missing'>

/**
 * The app's data in; a function from the whole log and where it is saved to
 * its replay. It remembers the last one, and only adds what is new to it. The
 * v1 log is replayed as earlier versions did: it stays in use when the two
 * ways would differ (migrationCheck.ts).
 */
export function replayer(data: AppData): (events: readonly ProgressEvent[], mode: 'old' | 'new') => Replay {
  let last: { events: readonly ProgressEvent[]; result: Replayed } | null = null
  return (events, mode) => {
    if (mode === 'old') {
      const log = reconcile(events as LearningEvent[], data) as LearningEvent[]
      return { state: replay(log), log, missing: [] }
    }
    const before = last
    const goesOn = before !== null && before.events.length <= events.length && before.events.every((event, index) => event.id === events[index].id && event.device === events[index].device && event.sequence === events[index].sequence)
    const added = goesOn ? events.slice(before.events.length) : []
    const result = goesOn ? (added.length === 0 ? before.result : before.result.extend(added)) : null
    last = { events, result: result ?? replayEvents(events, data) }
    return last.result
  }
}
