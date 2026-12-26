// Checks skipping on the full lesson data (docs/learning-design.md, "Skipped
// words"), one lesson word at a time and then many at once:
//
//   - every character reading another word needs is still taught
//   - no reading that only skipped words use is taught
//   - no skipped word is offered or asked
//
//   node scripts/skips.ts
//
// Lesson data from HUIYI_DATA or ../data/build/mvp. Exits 1 if a check fails.

import { loadData } from './data.ts'
import { random } from '../src/model/choices.ts'
import { emptyState, wordKey, type LearnerState } from '../src/model/learner.ts'
import { startSession, unlockedWords } from '../src/model/session.ts'
import { toTeach } from '../src/model/skips.ts'
import { readingKey, wordReadingKeys, type Lesson } from '../src/model/types.ts'

const data = loadData()
const readingsOf = (lesson: Lesson) => lesson.new.map((each) => readingKey(each.character, each.pinyin))
const all = new Set(data.lessons.flatMap(readingsOf))
const words = [...data.words.values()]
const ALLOW_ALL = { newLessonsPerDay: Infinity, newWordsPerDay: Infinity, backlogSoft: Infinity, backlogHard: Infinity, reviewsPerSession: Infinity }

/** Lessons whose word is skipped in; what is wrong, and how many of them became reading-only. */
function check(skipped: readonly Lesson[]): { problems: string[]; readingOnly: number } {
  const targets = new Map(skipped.map((lesson) => [wordKey(lesson.word, lesson.pinyin), ['skip']]))
  const state: LearnerState = { ...emptyState(), skipped: targets }
  const needed = new Set(words.filter((word) => !targets.has(wordKey(word.simplified, word.pinyin))).flatMap(wordReadingKeys))
  const plans = data.lessons.map((lesson) => ({ lesson, teach: toTeach(state, data, lesson) }))
  const taught = new Set(plans.flatMap(({ lesson, teach }) => (teach === 'lesson' ? readingsOf(lesson) : teach)))
  const problems = [
    ...[...all].filter((reading) => needed.has(reading) && !taught.has(reading)).map((reading) => `${reading} is needed but not taught`),
    ...[...taught].filter((reading) => !needed.has(reading)).map((reading) => `${reading} is taught but not needed`),
  ]
  const after: LearnerState = { ...state, introduced: new Map([...taught].map((reading) => [reading, 0])) }
  const isTarget = (name: string) => targets.has(wordKey(name, data.words.get(name)!.pinyin))
  problems.push(...unlockedWords(after, data).filter(isTarget).map((name) => `${name} is offered though skipped`))
  if (skipped.length > 1) {
    const asked = startSession(state, data, Date.now(), ALLOW_ALL).queue
    problems.push(...asked.filter((item) => item.type === 'lesson' && isTarget(data.lessonsByNumber.get(item.lesson)!.word)).map((item) => `${JSON.stringify(item)} is a lesson for a skipped word`))
  }
  return { problems, readingOnly: plans.filter(({ teach }) => teach !== 'lesson' && teach.length > 0).length }
}

let failed = 0
const report = (name: string, problems: string[]) => {
  if (problems.length > 0) failed++
  for (const problem of problems.slice(0, 5)) console.log(`FAILED ${name}: ${problem}`)
}
let readingOnly = 0
for (const lesson of data.lessons) {
  const result = check([lesson])
  readingOnly += result.readingOnly
  report(lesson.word, result.problems)
}
console.log(`${data.lessons.length} lesson words skipped one at a time: ${readingOnly} still teach a reading, ${data.lessons.length - readingOnly} nothing`)
const next = random(7)
for (const share of [0.05, 0.25, 0.5, 0.9, 1]) {
  const skipped = data.lessons.filter(() => next() < share)
  const result = check(skipped)
  report(`${skipped.length} words`, result.problems)
  console.log(`${skipped.length} skipped at once: ${result.readingOnly} still teach a reading`)
}
// 银行 and 进行 use 行 with different readings.
const lessonOf = (reading: string) => data.lessons.find((lesson) => readingsOf(lesson).includes(reading))
const hang = lessonOf('行|hang2')
const xing = lessonOf('行|xing2')
if (hang && xing) {
  const state: LearnerState = { ...emptyState(), skipped: new Map([[wordKey(hang.word, hang.pinyin), ['skip']]]) }
  if (toTeach(state, data, xing) !== 'lesson') report('行', [`skipping ${hang.word} changed the lesson for ${xing.word}`])
  console.log(`行: ${hang.word} skipped leaves the lesson for ${xing.word} as it was`)
} else report('行', ['one of its readings has no lesson'])
console.log(failed ? `${failed} FAILED` : 'all right')
if (failed) process.exit(1)
