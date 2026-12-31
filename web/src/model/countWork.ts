// How much work a function does, for tests of how it grows. Elapsed time
// also measures whatever else the computer is running.

import { Session } from 'node:inspector'

interface Coverage {
  result: { url: string; functions: { ranges: { count: number }[] }[] }[]
}

// Started when a test file imports this, before any of our code has run: V8
// counts the blocks only of functions first used after the start, and not
// again after a stop.
const session = new Session()
session.connect()
session.post('Profiler.enable')
session.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true })

/** Blocks of our own code (src/model) run since the last call. */
function takeCount(): number {
  let total = 0
  session.post('Profiler.takePreciseCoverage', undefined, (error, answer) => {
    if (error) throw error
    for (const { url, functions } of (answer as Coverage).result) {
      if (!url.includes('/src/model/') || url.includes('.test.')) continue
      for (const { ranges } of functions) for (const { count } of ranges) total += count
    }
  })
  return total
}

/**
 * A function in; how many blocks of our own code ran while it did: a loop's
 * body counts once per turn, a callback once per call. The same input always
 * gives nearly the same number. Work inside a built-in, such as copying an array,
 * is not seen.
 */
export function countWork(run: () => void): number {
  takeCount()
  run()
  return takeCount()
}
