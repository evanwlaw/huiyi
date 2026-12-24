// Checks that downloaded progress files (huiyi-progress.json, the v1 format)
// convert to recorded events (src/model/events.ts) and replay to exactly the
// state the app shows today. For private learner files: nothing is written.
//
//   node scripts/migration.ts FILES...
//
// Data from HUIYI_DATA or ../data/build/mvp. Exits 1 if any file differs.

import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { loadData } from './data.ts'
import { reconcile } from '../src/model/curriculum.ts'
import { isProgressEvent, legacyEvents } from '../src/model/events.ts'
import { replay } from '../src/model/learner.ts'
import { replayEvents } from '../src/model/merge.ts'
import { parseLog } from '../src/model/storage.ts'

const files = process.argv.slice(2)
if (files.length === 0) {
  console.log('Give one or more huiyi-progress.json files.')
  process.exit(1)
}
const data = loadData()
let failed = false
for (const file of files) {
  const log = parseLog(readFileSync(file, 'utf-8'))
  const events = await legacyEvents(log)
  const same = isDeepStrictEqual(replayEvents(events, data).state, replay(reconcile(log, data)))
  const again = JSON.stringify(await legacyEvents(log)) === JSON.stringify(events)
  const distinct = new Set(events.map((event) => event.id)).size
  const valid = events.every(isProgressEvent)
  console.log(`${file.split('/').pop()}: ${log.length} events, ${distinct} distinct IDs, same state: ${same ? 'yes' : 'NO'}, identical when converted again: ${again ? 'yes' : 'NO'}, valid: ${valid ? 'yes' : 'NO'}`)
  if (!same || !again || !valid || distinct !== log.length) failed = true
}
if (failed) process.exit(1)
