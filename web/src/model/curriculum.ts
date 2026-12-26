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

/** The lesson number given to a lesson event whose anchor the current curriculum does not have. */
export const OBSOLETE_LESSON = 0

/** The review log in; the log without vocabulary answers the earlier placement wrote for the words it placed. */
export function withoutPlacementVocabulary(events: readonly LearnerEvent[]): LearnerEvent[] {
  const placed = new Set(
    events.flatMap((event) => (event.kind === 'lesson' && event.recognition === 'placed' ? [`${event.at}|${event.word}|${event.pinyin}`] : [])),
  )
  return events.filter((event) => !(event.kind === 'vocab' && event.answer === 'known' && placed.has(`${event.at}|${event.word}|${event.pinyin}`)))
}

/** The review log and the current data in; the events to replay: lesson events matched to the current curriculum, placement's vocabulary answers left out. */
export function reconcile(events: readonly LearnerEvent[], data: AppData): LearnerEvent[] {
  return withoutPlacementVocabulary(events).map((event) =>
    event.kind !== 'lesson' && event.kind !== 'introduction'
      ? event
      : {
          ...event,
          lesson: data.lessonByAnchor.get(`${event.word}|${event.pinyin}`) ?? OBSOLETE_LESSON,
          readings: event.readings.filter((reading) => data.taughtReadings.has(reading)),
        },
  )
}
