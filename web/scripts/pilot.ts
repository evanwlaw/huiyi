// Pilot report: one row per learner from their downloaded progress files.
//
//   npm run pilot -- alice.json bob.json
//
// Each file is a learner's huiyi-progress.json (Home > Download progress).
// The figures describe the pilot; they do not show how well HUIYI teaches.

import { readFileSync } from 'node:fs'
import { pilotMetrics } from '../src/model/pilot.ts'
import { readFile } from '../src/model/transfer.ts'

const files = process.argv.slice(2)
if (files.length === 0) {
  console.log('Give one or more huiyi-progress.json files.')
  process.exit(1)
}
const percent = (got: number, answered: number) => (answered ? `${((100 * got) / answered).toFixed(0)}%` : '-')
const columns = ['learner', 'first day', 'last day', 'active days', 'activity clusters', 'study sessions', 'median min', 'lessons', 'placed', 'reading only', 'words skipped', 'readings/day', 'review acc.', 'read', 'choose', 'meaning', 'first tries', 'primed first tries', 'by-ear first tries', 'looked-up reviews', 'marked new']
console.log(columns.join('\t'))
for (const file of files) {
  const figures = pilotMetrics((await readFile(readFileSync(file, 'utf-8'))).events)
  const { read, choose, meaning } = figures.byCard
  console.log(
    [
      file.split('/').pop()!.replace(/\.json$/, ''),
      figures.firstDay ?? '-',
      figures.lastDay ?? '-',
      figures.activeDays,
      figures.activityClusters,
      figures.studySessions,
      figures.medianSessionMinutes.toFixed(0),
      figures.lessonsTaught,
      figures.lessonsPlaced,
      figures.readingLessons,
      figures.wordsSkipped,
      figures.readingsPerActiveDay.toFixed(1),
      percent(read.got + choose.got + meaning.got, read.answered + choose.answered + meaning.answered), // '-' with no reviews, as per card
      percent(read.got, read.answered),
      percent(choose.got, choose.answered),
      percent(meaning.got, meaning.answered),
      percent(figures.firstTries.got, figures.firstTries.answered),
      percent(figures.primedFirstTries.got, figures.primedFirstTries.answered),
      figures.primedReviews.answered,
      figures.wordsMarkedNew,
    ].join('\t'),
  )
}
