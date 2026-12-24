// Checks that downloaded progress files (huiyi-progress.json, the v1 format)
// convert to recorded events (src/model/events.ts) and replay to the state
// the app shows today (src/model/migrationCheck.ts). Where a wrong clock was
// corrected, lists each rejected answer and each card whose due date changed.
// For private learner files: nothing is written.
//
//   node scripts/migration.ts FILES...
//
// Data from HUIYI_DATA or ../data/build/mvp. Exits 1 if any file fails.

import { readFileSync } from 'node:fs'
import { loadData } from './data.ts'
import { isProgressEvent, legacyEvents } from '../src/model/events.ts'
import { checkMigration } from '../src/model/migrationCheck.ts'
import { parseLog } from '../src/model/storage.ts'

const files = process.argv.slice(2)
if (files.length === 0) {
  console.log('Give one or more huiyi-progress.json files.')
  process.exit(1)
}
const data = loadData()
const yes = (value: boolean) => (value ? 'yes' : 'NO')
let failed = false
for (const file of files) {
  const log = parseLog(readFileSync(file, 'utf-8'))
  const events = await legacyEvents(log)
  const again = JSON.stringify(await legacyEvents(log)) === JSON.stringify(events)
  const distinct = new Set(events.map((event) => event.id)).size
  const valid = events.every(isProgressEvent)
  const { passed, problems, rejected, changed } = await checkMigration(log, data)
  const same = rejected.length === 0 ? `same state: ${yes(passed)}` : `same state apart from ${rejected.length} rejected times: ${yes(passed)}`
  console.log(`${file.split('/').pop()}: ${log.length} events, ${distinct} distinct IDs, ${same}, identical when converted again: ${yes(again)}, valid: ${yes(valid)}`)
  for (const each of rejected) console.log(`  rejected time: event ${each.position}, ${each.word} ${each.pinyin}, ${each.at}; happened ${each.from ? `between ${each.from} and` : 'before'} ${each.until}`)
  for (const each of changed) console.log(`  due date changed: ${each.card}, ${each.before} -> ${each.after}`)
  for (const problem of problems) console.log(`  NOT EXPLAINED: ${problem}`)
  if (!passed || !again || !valid || distinct !== log.length) failed = true
}
if (failed) process.exit(1)
