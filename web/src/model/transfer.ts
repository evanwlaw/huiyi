// Progress as a file: what a download holds, and what importing one would do.
//
// The file carries every recorded event with its ID, so importing it twice,
// or into the browser it came from, adds nothing twice. It also names the
// history it belongs to (eventStore.ts, namesOf), which tells a copy of this
// history from one that was deleted here and from someone else's.
//
//   {"app":"huiyi","schema":1,"exported":"...","names":[...],"replaced":[...],
//    "events":[...]}
//
// Downloads from before this format hold the v1 log alone (storage.ts); they
// are still accepted.

import { canonicalJson, legacyEvents, legacyLine, parseEvents, requireKnownRules, unsavedEvents, type ProgressEvent, type StampedEvent } from './events.ts'
import { namesOf, notIn, type Saved } from './eventStore.ts'
import { hasReportNews, inspectReports, mergeReports, readReports, readStoredReports, reportCount, type ReportHistory, type ReportWarning } from './familiarity.ts'
import { headsOf, missingFrom, requireComplete } from './history.ts'
import { answerIn, lacking, originalLog } from './moveProgress.ts'
import { parseLog } from './storage.ts'

const SCHEMA = 1
const REPORT_SCHEMA = 2

/** A file's history, checked. */
export interface ProgressFile {
  reports?: ReportHistory
  reportWarnings?: ReportWarning[]
  names: string[]
  replaced: string[] // names of histories deleted in the browser it came from
  events: ProgressEvent[]
}

/** Why a file was refused: from a newer version of the app, not HUIYI progress or damaged, or with events missing. */
export type FileProblem = 'newer' | 'format' | 'incomplete' | 'empty'
export class FileError extends Error {
  readonly reason: FileProblem
  constructor(reason: FileProblem) {
    super(`The file cannot be imported (${reason}).`)
    this.reason = reason
  }
}

/** The history, answers not saved yet and the time in; the file's text. */
export function fileText({ about, events }: Saved, unsaved: readonly StampedEvent[], now: number, pendingReports?: ReportHistory): string {
  // A timed-out answer can appear in the reopened database while still
  // queued for retry. Keep its durable record and check overlapping IDs.
  const all = unsaved.length ? [...events, ...notIn(events, unsavedEvents(unsaved, headsOf(events)))] : events
  const reports = mergeReports(readStoredReports(about.reports), pendingReports)
  return backup(namesOf(about), about.replaced, all, now, reports)
}

function backup(names: string[], replaced: string[], events: ProgressEvent[], now: number, reports?: ReportHistory) {
  return JSON.stringify({ app: 'huiyi', schema: reports ? REPORT_SCHEMA : SCHEMA, exported: new Date(now).toISOString(), names, replaced, events, ...(reports && { reports }) }, null, 1)
}

/** Answers and reports whose original history is gone, for recovery. */
export const unsavedText = (unsaved: readonly StampedEvent[], now: number, reports?: ReportHistory): string =>
  backup([], [], unsavedEvents(unsaved, []), now, mergeReports(undefined, reports))

const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every((each) => typeof each === 'string')

/** A value in; it, or a FileError if reading it fails. */
function orRefuse<T>(reason: FileProblem, read: () => T): T {
  try {
    return read()
  } catch {
    throw new FileError(reason)
  }
}

/** Read a backup. Grade validation is strict; report damage is returned separately. */
export async function readFile(text: string, allowReports = true): Promise<ProgressFile> {
  const value: unknown = orRefuse('format', () => JSON.parse(text))
  let file: ProgressFile
  const envelope = (value ?? {}) as Record<string, unknown>
  const isMarker = typeof envelope.moved === 'string' && !('schema' in envelope) && !('reports' in envelope)
  if (Array.isArray(value) || isMarker) {
    const log = orRefuse('format', () => parseLog(isMarker ? originalLog(text)! : text))
    const line = await legacyLine(log)
    file = { names: line ? [line] : [], replaced: [], events: await legacyEvents(log) }
  } else {
    const { app, schema, names, replaced, events, reports } = envelope
    if (app !== 'huiyi') throw new FileError('format')
    if (typeof schema === 'number' && schema > REPORT_SCHEMA ||
        schema === REPORT_SCHEMA && (!allowReports || reports === undefined) ||
        schema === SCHEMA && reports !== undefined) throw new FileError('newer')
    if (Array.isArray(events)) orRefuse('newer', () => events.forEach(requireKnownRules))
    if ((schema !== SCHEMA && schema !== REPORT_SCHEMA) || !isTexts(names) || !isTexts(replaced)) throw new FileError('format')
    file = { names, replaced, events: orRefuse('format', () => parseEvents(events)) }
    if (schema === REPORT_SCHEMA) {
      file.reports = readReports(reports)
      file.reportWarnings = inspectReports(file.reports).warnings
    }
    if (new Set(file.events.map((event) => event.id)).size < file.events.length) throw new FileError('format')
  }
  if (file.events.length === 0 && !reportCount(file.reports)) throw new FileError('empty')
  orRefuse('incomplete', () => requireComplete(file.events))
  return file
}

/** What importing a file would do, for the learner to decide. Answers do not count whether a word was new, nor skips. */
export interface ImportPlan {
  saved: Saved // what was here when it was worked out
  file: ProgressFile
  /**
   * How the file's history relates to the one here:
   *   empty      there is none here
   *   same       copies of one history
   *   deleted    one of them was deleted by a reset in the other's browser
   *   other      nothing in common, as from another person
   */
  relation: 'empty' | 'same' | 'deleted' | 'other'
  answers: number // in the file
  added: number // answers in the file that are not here
  onlyHere: number // answers here that are not in the file
  reportsOnlyHere?: number // report evidence lost by Replace
  reportWarnings?: ReportWarning[] // evidence isolated after Combine
  hasNews: boolean // anything not here: an answer, a word marked new or a skip
  canCombine: boolean // false if some answers are in both under different IDs: adding them would count them twice
  from: string // the first and last times in the file
  until: string
}

const isAnswer = (event: { kind: string }) => event.kind === 'review' || event.kind === 'lesson' || event.kind === 'introduction'

/** What is stored and a file's history in; what importing it would do. Raises a StoreError if an ID has two contents. */
export function planImport(saved: Saved, file: ProgressFile): ImportPlan {
  const here = saved.events
  const added = notIn(here, file.events)
  const known = new Set(here.map((event) => event.id))
  const inFile = new Set(file.events.map((event) => event.id))
  const news = lacking(file.events, here) as ProgressEvent[]
  const unmatched = new Set(here.filter((event) => !inFile.has(event.id)).map((event) => canonicalJson(answerIn(event))))
  const isTwice = added.some((event) => !known.has(event.id) && unmatched.has(canonicalJson(answerIn(event))))
  const names = namesOf(saved.about)
  const shares = (some: readonly string[], others: readonly string[]) => some.some((each) => others.includes(each))
  const hereReports = readStoredReports(saved.about.reports)
  const combinedReports = mergeReports(file.reports, hereReports)
  const reportsOnlyHere = reportCount(combinedReports) - reportCount(mergeReports(undefined, file.reports))
  const times = file.events.map((event) => event.at).sort()
  return {
    saved,
    file,
    relation: here.length === 0 && !reportCount(hereReports) ? 'empty' : shares(names, file.names) ? 'same' : shares(saved.about.replaced, file.names) || shares(names, file.replaced) ? 'deleted' : 'other',
    answers: file.events.filter(isAnswer).length,
    added: news.filter(isAnswer).length,
    onlyHere: lacking(here, file.events).filter(isAnswer).length,
    hasNews: news.length > 0 || hasReportNews(hereReports, file.reports),
    ...(combinedReports && { reportsOnlyHere, reportWarnings: inspectReports(combinedReports).warnings }),
    canCombine: !isTwice && isWhole(here, added),
    from: times[0] ?? '',
    until: times.at(-1) ?? '',
  }
}

/** The events here and those to add in; whether nothing more is missing than already was. */
function isWhole(here: readonly ProgressEvent[], added: readonly ProgressEvent[]): boolean {
  const replaced = new Set(added.map((event) => event.id))
  try {
    const before = new Set(missingFrom(here))
    return missingFrom([...here.filter((event) => !replaced.has(event.id)), ...added]).every((each) => before.has(each))
  } catch {
    return false
  }
}
