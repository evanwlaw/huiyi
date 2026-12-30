// Provisional Wave 3 app budget. Count all built JS and CSS assets,
// each gzipped at level 9. Lesson data has a separate budget.
//
//   npm run size              data from HUIYI_DATA or ../data/build/mvp, app from dist/
//   node scripts/size.ts DATA DIST
//
// Run `npm run build` first for the app's figures. Exits 1 over budget.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'

/** Gzipped kilobytes allowed. Data: the files the app loads at start. App: the built JavaScript and CSS. */
export const BUDGET_KB = { data: 1024, app: 200 }
const DATA_FILES = ['lessons.json', 'lesson_words.json', 'lesson_characters.json', 'redirects.json', 'spoken_senses.json']
const CLIP_LIST = 'audio/manifest.json' // read at start when there are clips

const dataFolder = resolve(process.argv[2] ?? process.env.HUIYI_DATA ?? '../data/build/mvp')
const distFolder = resolve(process.argv[3] ?? 'dist')

const kb = (bytes: number) => bytes / 1024
const sizes = (paths: string[]) =>
  paths.map((path) => {
    const bytes = readFileSync(path)
    return { name: path.split('/').pop()!, raw: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length }
  })

function report(label: string, files: { name: string; raw: number; gzip: number }[], budget: number): boolean {
  const total = files.reduce((sum, file) => sum + file.gzip, 0)
  console.log(`${label} (budget ${budget} KB gzipped)`)
  for (const file of files) console.log(`  ${file.name.padEnd(28)} ${kb(file.raw).toFixed(0).padStart(6)} KB  ${kb(file.gzip).toFixed(0).padStart(5)} KB gzipped`)
  const within = kb(total) <= budget
  console.log(`  ${'total'.padEnd(28)} ${''.padStart(9)}  ${kb(total).toFixed(0).padStart(5)} KB gzipped  ${within ? 'within budget' : 'OVER BUDGET'}`)
  return within
}

const hasClips = existsSync(join(dataFolder, CLIP_LIST))
let ok = report('Data', sizes([...DATA_FILES, ...(hasClips ? [CLIP_LIST] : [])].map((name) => join(dataFolder, name))), BUDGET_KB.data)

// Clips are fetched one at a time when played, so they are counted apart and have no budget.
if (hasClips) {
  const audio = join(dataFolder, 'audio')
  const clips = readdirSync(audio).filter((name) => !name.includes('.'))
    .flatMap((voice) => readdirSync(join(audio, voice)).map((name) => readFileSync(join(audio, voice, name)).length))
  console.log(`Audio clips, loaded on demand: ${clips.length} files, ${kb(clips.reduce((sum, length) => sum + length, 0)).toFixed(0)} KB`)
}
let built: string[] = []
try {
  built = readdirSync(join(distFolder, 'assets')).filter((name) => /\.(js|css)$/.test(name))
} catch {
  console.log(`App: no build in ${distFolder}; run npm run build first.`)
}
if (built.length > 0) ok = report('App', sizes(built.map((name) => join(distFolder, 'assets', name))), BUDGET_KB.app) && ok
if (!ok) process.exit(1)
