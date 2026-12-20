// Pilot metrics (roadmap Phase 6), from a learner's downloaded progress log
// (huiyi-progress.json). They describe what happened during the pilot; they
// do not show how well HUIYI teaches.
//
// The log has no session records. An activity cluster is a run of events
// with no gap longer than SESSION_GAP_MINUTES; a study session is a cluster
// with at least one card answered or lesson done (placement alone is not
// one). Days are local dates as the machine running the report sees them.

import { localDay, type CardKind, type LearnerEvent } from './learner.ts'

export const SESSION_GAP_MINUTES = 30

export interface CardFigures {
  answered: number
  got: number
}

export interface PilotMetrics {
  firstDay: string | null
  lastDay: string | null
  activeDays: number // dates with at least one event
  activityClusters: number // runs of events with no gap over SESSION_GAP_MINUTES
  studySessions: number // clusters with a card answered or a lesson done, not placement alone
  medianSessionMinutes: number // study sessions, from the first event to the last
  lessonsTaught: number // lessons done in sessions (not placed)
  lessonsPlaced: number
  readingsTaught: number // character readings introduced by taught lessons
  readingsPerActiveDay: number
  reviewAccuracy: number // scheduled reviews answered "got", all card kinds, without those looked up first
  byCard: Record<CardKind, CardFigures> // scheduled reviews (not first tries, nor those looked up before the answer)
  primedReviews: CardFigures // scheduled reading checks looked up before the answer
  firstTries: CardFigures // first attempts at unlocked words not shown in the previous 30 minutes
  primedFirstTries: CardFigures // first attempts at words shown with their pinyin in the previous 30 minutes
  wordsMarkedNew: number
}

const median = (values: number[]): number => {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

/** A progress log in; its pilot figures out. */
export function pilotMetrics(events: readonly LearnerEvent[]): PilotMetrics {
  const sorted = [...events].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  const times = sorted.map((event) => Date.parse(event.at))
  const days = new Set(times.map(localDay))

  const clusters: LearnerEvent[][] = []
  sorted.forEach((event, index) => {
    if (index === 0 || times[index] - times[index - 1] > SESSION_GAP_MINUTES * 60_000) clusters.push([])
    clusters[clusters.length - 1].push(event)
  })
  const isStudy = (event: LearnerEvent) => event.kind === 'review' || (event.kind === 'lesson' && event.recognition !== 'placed')
  const studySpans = clusters
    .filter((cluster) => cluster.some(isStudy))
    .map((cluster) => (Date.parse(cluster[cluster.length - 1].at) - Date.parse(cluster[0].at)) / 60_000)

  const taught = sorted.filter((event) => event.kind === 'lesson' && event.recognition !== 'placed')
  const placed = sorted.filter((event) => event.kind === 'lesson' && event.recognition === 'placed')
  const readingsTaught = new Set(taught.flatMap((event) => (event.kind === 'lesson' ? event.readings : []))).size

  const byCard: Record<CardKind, CardFigures> = { read: { answered: 0, got: 0 }, meaning: { answered: 0, got: 0 }, choose: { answered: 0, got: 0 } }
  const firstTries: CardFigures = { answered: 0, got: 0 }
  const primedFirstTries: CardFigures = { answered: 0, got: 0 }
  const primedReviews: CardFigures = { answered: 0, got: 0 }
  for (const event of sorted) {
    if (event.kind !== 'review') continue
    const figures = event.first ? (event.primed ? primedFirstTries : firstTries) : event.primed ? primedReviews : byCard[event.card]
    figures.answered++
    if (event.answer === 'got') figures.got++
  }
  const reviewed = Object.values(byCard).reduce((sum, figures) => sum + figures.answered, 0)
  const reviewedGot = Object.values(byCard).reduce((sum, figures) => sum + figures.got, 0)

  // The last answer for each word counts, so a word unmarked later is not counted.
  const vocabulary = new Map<string, string>()
  for (const event of sorted) if (event.kind === 'vocab') vocabulary.set(`${event.word}|${event.pinyin}`, event.answer)

  const ordered = [...days].sort()
  return {
    firstDay: ordered[0] ?? null,
    lastDay: ordered.at(-1) ?? null,
    activeDays: days.size,
    activityClusters: clusters.length,
    studySessions: studySpans.length,
    medianSessionMinutes: median(studySpans),
    lessonsTaught: taught.length,
    lessonsPlaced: placed.length,
    readingsTaught,
    readingsPerActiveDay: days.size ? readingsTaught / days.size : 0,
    reviewAccuracy: reviewed ? reviewedGot / reviewed : 0,
    byCard,
    primedReviews,
    firstTries,
    primedFirstTries,
    wordsMarkedNew: [...vocabulary.values()].filter((answer) => answer === 'new').length,
  }
}
