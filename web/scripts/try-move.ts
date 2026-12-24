// Tries the move to the new storage, and back, on a downloaded progress file:
//
//   npm run try-move -- ~/Downloads/huiyi-progress.json
//
// Only reads the file. The move runs in temporary Chromium and WebKit
// browsers with their own empty storage, deleted at the end: no other browser
// is opened, and no server is started, so a dev server can stay running.
// Lesson data from HUIYI_DATA or ../data/build/mvp. Exits 1 if anything differs.

import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium, webkit } from '@playwright/test'
import { build } from 'vite'
import type { LearnerEvent } from '../src/model/learner.ts'
import { parseLog } from '../src/model/storage.ts'
import type { Trial } from './tryMove.page.ts'

const file = process.argv[2]
if (!file) {
  console.log('Give a huiyi-progress.json file: npm run try-move -- ~/Downloads/huiyi-progress.json')
  process.exit(1)
}
let log: LearnerEvent[] = []
try {
  log = parseLog(readFileSync(file, 'utf-8'))
} catch (error) {
  console.log(`${file} cannot be used: ${(error as Error).message}`)
  process.exit(1)
}
const stored = JSON.stringify(log) // as the app stores it: the download is the same log, indented
const folder = resolve(process.env.HUIYI_DATA ?? '../data/build/mvp')
const data = ['lessons.json', 'lesson_words.json', 'lesson_characters.json'].map((name) => readFileSync(join(folder, name), 'utf-8'))

const built = await build({
  configFile: false,
  publicDir: false,
  logLevel: 'error',
  build: { write: false, minify: false, lib: { entry: resolve('scripts/tryMove.page.ts'), formats: ['es'], fileName: 'page' } },
})
const output = (Array.isArray(built) ? built : [built]).flatMap((each) => ('output' in each ? each.output : []))
const code = output.flatMap((each) => (each.type === 'chunk' ? [each.code] : [])).join('\n')

const ADDRESS = 'https://try-move.invalid/' // answered here, never sent: the browser needs a secure address for its storage
const yes = (value: boolean) => (value ? 'yes' : 'NO')
let failed = false
console.log(`${file.split('/').pop()}: ${log.length} events`)
for (const type of [chromium, webkit]) {
  const browser = await type.launch()
  try {
    const page = await (await browser.newContext()).newPage()
    await page.route('**/*', (route) => (route.request().url() === ADDRESS ? route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>try-move</title>' }) : route.abort()))
    await page.goto(ADDRESS)
    await page.evaluate((text) => localStorage.setItem('huiyi.events.v1', text), stored)
    await page.addScriptTag({ type: 'module', content: code })
    await page.waitForFunction(() => 'tryMove' in window)
    const trial = await page.evaluate(([lessons, words, characters]) => (window as unknown as { tryMove: (...data: string[]) => Promise<Trial> }).tryMove(lessons, words, characters), data)
    console.log(`\n${type.name()}`)
    if (trial.failed !== null) {
      console.log(`  STOPPED: ${trial.failed}`)
      failed = true
      continue
    }
    const { events, moved, originalKept, changed, word, back, oldAnswersSame, sameDates, otherDates, safetyCopy } = trial
    console.log(`  moved: ${moved} of ${events}, original kept byte for byte: ${yes(originalKept)}, dates changed by a wrong clock: ${changed.length}`)
    for (const each of changed) console.log(`    ${each.card}, ${each.before} -> ${each.after}`)
    console.log(`  then answered ${word} in the new storage`)
    console.log(`  moved back: ${back} of ${events + 1}, old answers unchanged: ${yes(oldAnswersSame)}, kept in the new storage for a day: ${safetyCopy}`)
    console.log(`  cards due at the same time after moving back: ${sameDates} of ${sameDates + otherDates.length}`)
    for (const card of otherDates) console.log(`    differs: ${card}`)
    // After a wrong clock, the old format brings back the dates it had.
    if (moved !== events || !originalKept || back !== events + 1 || !oldAnswersSame || safetyCopy !== events + 1 || (otherDates.length > 0 && changed.length === 0)) failed = true
  } finally {
    await browser.close()
  }
}
if (failed) process.exit(1)
