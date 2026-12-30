// Which short study prompt follows a missed reading. The learner's own report
// about the lesson's exact sense picks it; without one, practice is ordinary.
import type { MessageKey } from './messages.ts'
import type { Familiarity } from './model/familiarity.ts'
import type { LearnerEvent } from './model/learner.ts'

/**
 * A report in, and whether the card lists example words; the prompt out. Only
 * "use" and "understand" say that the learner knows the word by ear. "Sounds
 * familiar" does not establish comprehension, so it starts from the meaning.
 */
export function practiceHelp(report: Familiarity | undefined, hasExamples: boolean): MessageKey | undefined {
  if (report === undefined) return
  if (report === 'use' || report === 'understand') return 'help.sound'
  return hasExamples ? 'help.example' : 'help.meaning'
}

/**
 * The log in replay order and a word with its reading in; whether the learner's
 * last reading of it is known to have failed. A lesson saves "not_yet" both for
 * the Not yet button and for Show answer on a reading seen recently, so it
 * counts only when `saidNotYet` confirms the button.
 */
export function missedLast(log: readonly LearnerEvent[], word: string, pinyin: string, saidNotYet: boolean): boolean {
  const last = log.filter((event) => (event.kind === 'lesson' || (event.kind === 'review' && event.card === 'read')) && event.word === word && event.pinyin === pinyin).at(-1)
  if (last?.kind === 'review') return last.answer === 'missed'
  return last?.kind === 'lesson' && (last.recognition === 'read_wrong' || (last.recognition === 'not_yet' && saidNotYet))
}
