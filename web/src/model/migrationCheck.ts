// Whether a v1 log, converted to recorded events, replays to what the app
// shows today. The results must be identical, except where a time was
// rejected (history.ts): then the due dates of the cards those answers moved
// may differ, and every such answer and card is listed.

import { reconcile } from './curriculum.ts'
import { legacyEvents } from './events.ts'
import type { RejectedTime } from './history.ts'
import { eventDay, localDay, replay, wordKey, type LearnerEvent, type LearnerState } from './learner.ts'
import { cardsOf, replayEvents } from './merge.ts'
import type { AppData } from './types.ts'

export interface MigrationReport {
  passed: boolean
  problems: string[] // differences no rejected time explains
  rejected: { position: number; word: string; pinyin: string; at: string; from: string | null; until: string }[]
  changed: { card: string; before: string; after: string }[] // cards whose due date changed
}

const iso = (time: number) => new Date(time).toISOString()

/** Two maps in; the keys whose values differ. */
function differing(a: ReadonlyMap<unknown, unknown>, b: ReadonlyMap<unknown, unknown>): string[] {
  return [...new Set([...a.keys(), ...b.keys()])].filter((key) => JSON.stringify(a.get(key)) !== JSON.stringify(b.get(key))).map(String)
}

/** Two states in; what differs between them apart from cards: "lessonsByDay 2026-12-18", "first attempt 不是|bu4 shi4". */
function otherDifferences(a: LearnerState, b: LearnerState): string[] {
  const attempts = (state: LearnerState) => new Map(state.firstAttempts.map((attempt, index) => [`${index} ${wordKey(attempt.word, attempt.pinyin)}`, attempt]))
  return [
    ...(['introduced', 'lessons', 'vocabulary', 'lessonsByDay', 'newWordsByDay'] as const).flatMap((part) => differing(a[part], b[part]).map((key) => `${part} ${key}`)),
    ...differing(attempts(a), attempts(b)).map((key) => `first attempt ${key.slice(key.indexOf(' ') + 1)}`),
  ]
}

/** An event whose time was rejected in; the differences that explains: its cards, its first attempt, and counts on its recorded and corrected days. */
function explains({ event, from, until }: RejectedTime): string[] {
  const days = [eventDay(event), localDay(from ?? until)]
  return [
    ...cardsOf(event).map((key) => `card ${key}`),
    `first attempt ${wordKey(event.word, event.pinyin)}`,
    ...days.flatMap((day) => [`lessonsByDay ${day}`, `newWordsByDay ${day}`]),
  ]
}

/** Differences and the rejected times in; the differences that no rejected time explains. */
export function unexplained(differences: readonly string[], rejected: readonly RejectedTime[]): string[] {
  const explained = new Set(rejected.flatMap(explains))
  return differences.filter((each) => !explained.has(each))
}

/**
 * A v1 log and the current data in; the report. First the converted log is
 * replayed trusting every time: any difference from the app today has
 * another cause. Then with times rejected: only what a rejected answer
 * itself touched may differ.
 */
export async function checkMigration(log: readonly LearnerEvent[], data: AppData): Promise<MigrationReport> {
  const events = await legacyEvents(log)
  const today = replay(reconcile(log, data))
  const trusting = replayEvents(events, data, undefined, true).state
  const { state: migrated, rejected } = replayEvents(events, data)
  const problems = [...differing(today.cards, trusting.cards).map((key) => `card ${key}`), ...otherDifferences(today, trusting)]
  const corrections = [...differing(trusting.cards, migrated.cards).map((key) => `card ${key}`), ...otherDifferences(trusting, migrated)]
  problems.push(...unexplained(corrections, rejected).map((each) => `${each}, by a rejected time`))
  return {
    passed: problems.length === 0,
    problems,
    rejected: rejected.map(({ event, from, until }) => ({
      position: event.sequence, word: event.word, pinyin: event.pinyin, at: event.at, from: from === null ? null : iso(from), until: iso(until),
    })),
    changed: [...migrated.cards].flatMap(([card, { due }]) => {
      const before = today.cards.get(card)?.due
      return before === undefined || before === due ? [] : [{ card, before: iso(before), after: iso(due) }]
    }),
  }
}
