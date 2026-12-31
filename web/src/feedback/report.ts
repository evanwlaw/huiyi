// A feedback report: what it holds, its limits, and the one check that the
// app and the receiver (functions/api/feedback.ts) share.

export const KINDS = ['pinyin', 'meaning', 'audio', 'confusing', 'broken', 'other'] as const
export type Kind = (typeof KINDS)[number]

/** The word a report is about, as the screen showed it: nothing the learner could not see. */
export interface Subject {
  word: string // an unanswered character choice has ＿ in place of the character
  pinyin?: string
  meaning?: string
}

/** Everything that is sent, and all of it is shown to the learner first. */
export interface Report extends Partial<Subject> {
  kind: Kind
  comment?: string
  page: string // the page's name, such as "word", never its address: a search holds what was typed
  language: string
  version: string
}

export const COMMENT_MAX = 1000
/** Longest value of each other field; longer ones are cut before they are shown. */
const LIMITS = { page: 20, word: 20, pinyin: 100, meaning: 300, language: 10, version: 40 } as const
/** Bytes: the longest report, all in Chinese, and room for the JSON around it. */
export const BODY_MAX = 6000

const cut = (text: string, length: number) => Array.from(text).slice(0, length).join('')

/** What the learner chose and wrote, and what was on screen, in; the report out, without empty fields. */
export function buildReport(kind: Kind, comment: string, about: { page: string; language: string; version: string; subject: Subject | null }): Report {
  const { page, language, version, subject } = about
  const text = cut(comment.trim(), COMMENT_MAX)
  return {
    kind,
    ...(text && { comment: text }),
    page: cut(page, LIMITS.page),
    ...(subject && {
      word: cut(subject.word, LIMITS.word),
      ...(subject.pinyin && { pinyin: cut(subject.pinyin, LIMITS.pinyin) }),
      ...(subject.meaning && { meaning: cut(subject.meaning, LIMITS.meaning) }),
    }),
    language,
    version: cut(version, LIMITS.version),
  }
}

const FIELDS = { comment: COMMENT_MAX, ...LIMITS }
const REQUIRED = ['page', 'language', 'version'] as const

/** Anything in; the report it is, or null. A field that is not known is refused, so nothing else can be collected by mistake. */
export function readReport(value: unknown): Report | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const { kind, ...rest } = value as Record<string, unknown>
  if (!(KINDS as readonly unknown[]).includes(kind)) return null
  for (const [name, text] of Object.entries(rest)) {
    if (!Object.hasOwn(FIELDS, name) || typeof text !== 'string' || text === '') return null
    if (Array.from(text).length > FIELDS[name as keyof typeof FIELDS] || text.includes('\0')) return null
  }
  if (REQUIRED.some((name) => !(name in rest))) return null
  return value as Report
}
