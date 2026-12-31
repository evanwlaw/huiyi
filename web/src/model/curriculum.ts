// Progress across curriculum revisions.
//
// The review log names lessons by number, and a rebuilt curriculum can move,
// add or change lessons: correcting 结果 from jie1 guo3 to jie2 guo3 shifted
// 277 lesson numbers between two builds. The log itself is never rewritten.
// Before replay, each lesson event is matched to the current lesson with the
// same anchor word and reading, and keeps only the character readings the
// curriculum still teaches:
//
//   推荐 tui1 jian4, lesson 407 then and 406 now   -> lesson 406
//   结果 jie1 guo3, a reading no longer taught      -> no lesson; 结|jie1 dropped
//   老婆 lao3 po2, corrected to lao3 po5            -> its lesson, cards and skips go on
//
// A lesson whose anchor matches nothing is recorded as lesson 0, which no
// current lesson has; lessons count as done by their readings instead
// (session.ts, isLessonDone). Cards for obsolete readings stay in the state
// but are never asked (session.ts, isCurrentCard).
//
// Logs from an earlier placement also carry a vocabulary answer "known" for
// every placed word, written by the app, not the learner. It was saved in
// the same batch as the placed lesson, so it has the lesson's time stamp,
// word and reading; replay leaves it out, and the next reading card asks
// "New word to me". A vocabulary answer the learner gave is never stamped
// with a placed lesson's time, so it is kept.

import type { LearnerEvent } from './learner.ts'
import type { AppData } from './types.ts'

/**
 * A word and a reading saved with it, and the data in; the reading it is
 * taught with now. Only a reviewed correction changes one (老婆 lao3 po2, now
 * lao3 po5; curation/corrected_readings.tsv): 行 hang2 stays hang2.
 */
export const currentReading = (word: string, pinyin: string, data: Pick<AppData, 'corrected'>): string => data.corrected.get(word)?.get(pinyin) ?? pinyin

/**
 * Saved events and the data in; the same events, those about a word under a
 * reading that was corrected since naming the corrected one. Only for
 * replay: the saved events stay as they are, so copies on other devices and
 * in files still match. A choice card is about a character, not a word, and
 * keeps its reading.
 */
export function withCurrentReadings<Event extends { kind: string; word: string; pinyin: string }>(events: readonly Event[], data: AppData): readonly Event[] {
  if (data.corrected.size === 0) return events
  return events.map((event) => {
    if (event.kind === 'review' && (event as { card?: string }).card === 'choose') return event
    const pinyin = currentReading(event.word, event.pinyin, data)
    return pinyin === event.pinyin ? event : { ...event, pinyin }
  })
}

/** The lesson number given to a lesson event whose anchor the current curriculum does not have. */
export const OBSOLETE_LESSON = 0

/** The review log in; the log without vocabulary answers the earlier placement wrote for the words it placed. */
export function withoutPlacementVocabulary(events: readonly LearnerEvent[]): LearnerEvent[] {
  const placed = new Set(
    events.flatMap((event) => (event.kind === 'lesson' && event.recognition === 'placed' ? [`${event.at}|${event.word}|${event.pinyin}`] : [])),
  )
  return events.filter((event) => !(event.kind === 'vocab' && event.answer === 'known' && placed.has(`${event.at}|${event.word}|${event.pinyin}`)))
}

/** The review log and the current data in; the events to replay: corrected readings under their new name, lesson events matched to the current curriculum, placement's vocabulary answers left out. */
export function reconcile(events: readonly LearnerEvent[], data: AppData): LearnerEvent[] {
  return withoutPlacementVocabulary(withCurrentReadings(events, data)).map((event) =>
    event.kind !== 'lesson' && event.kind !== 'introduction'
      ? event
      : {
          ...event,
          lesson: data.lessonByAnchor.get(`${event.word}|${event.pinyin}`) ?? OBSOLETE_LESSON,
          readings: event.readings.filter((reading) => data.taughtReadings.has(reading)),
        },
  )
}
