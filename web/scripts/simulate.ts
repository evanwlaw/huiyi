// Runs the simulated learners on real lesson data and prints a comparison
// of the ladder and the ease scheduler (roadmap Phase 3).
//
//   node scripts/simulate.ts [data folder] [days]
//
// The data folder holds lessons.json, lesson_words.json and
// lesson_characters.json (default: HUIYI_DATA or ../data/build/mvp).

import { loadData } from './data.ts'
import { EASE, LADDER } from '../src/model/scheduler.ts'
import { PROFILES, SESSION_TARGET_MINUTES, simulate, summarize, type Summary } from '../src/model/simulate.ts'

const data = loadData(process.argv[2])
const days = Number(process.argv[3] ?? 120)
const SEEDS = [1, 2, 3, 4, 5]

function average(summaries: Summary[]): Summary {
  const mean = (pick: (summary: Summary) => number) => summaries.reduce((sum, each) => sum + pick(each), 0) / summaries.length
  return {
    ...summaries[0],
    lessonsDone: mean((each) => each.lessonsDone),
    readingsRecognized: mean((each) => each.readingsRecognized),
    wordsMastered: mean((each) => each.wordsMastered),
    reviewAccuracy: mean((each) => each.reviewAccuracy),
    steadyMinutes: mean((each) => each.steadyMinutes),
    steadyReviews: mean((each) => each.steadyReviews),
    steadyLessons: mean((each) => each.steadyLessons),
    maxMinutes: Math.max(...summaries.map((each) => each.maxMinutes)),
  }
}

console.log(`${days} days, ${SEEDS.length} seeds per row, target ${SESSION_TARGET_MINUTES} min a day`)
console.log('learner     scheduler  lessons  recognized  mastered  accuracy  min/day  reviews/day  lessons/day  longest')
for (const profile of PROFILES) {
  for (const scheduler of [LADDER, EASE]) {
    const row = average(SEEDS.map((seed) => summarize(simulate(data, profile, scheduler, days, seed))))
    console.log(
      [
        row.profile.padEnd(11),
        row.scheduler.padEnd(9),
        row.lessonsDone.toFixed(0).padStart(8),
        row.readingsRecognized.toFixed(0).padStart(11),
        row.wordsMastered.toFixed(0).padStart(9),
        `${(row.reviewAccuracy * 100).toFixed(1)}%`.padStart(9),
        row.steadyMinutes.toFixed(1).padStart(8),
        row.steadyReviews.toFixed(0).padStart(12),
        row.steadyLessons.toFixed(1).padStart(12),
        row.maxMinutes.toFixed(1).padStart(8),
      ].join(' '),
    )
  }
}
