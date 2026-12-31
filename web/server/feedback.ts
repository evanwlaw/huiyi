// The receiver for "Send feedback", which worker.ts runs at /api/feedback
// (docs/feedback.md). It checks a report and hands it to a
// ReportStore. Where reports are kept is decided only there.
//
// It stores what the learner was shown and the day it arrived. It never
// stores or logs an IP address, a cookie or the browser's description.

import { BODY_MAX, readReport, type Report } from '../src/feedback/report.ts'

/** Where reports are kept. */
export interface ReportStore {
  /** Keeps a report under its key. The same key again only counts it once more. False if the day is full. */
  add(key: string, day: string, report: Report): Promise<boolean>
}

/** The part of Cloudflare's D1 database used here. */
export interface D1Database {
  prepare(sql: string): { bind(...values: (string | number | null)[]): { run(): Promise<{ meta: { changes: number } }>; first(column: string): Promise<unknown> } }
}

/** New reports accepted a day: a flood cannot fill the database. */
export const DAILY_MAX = 300

const COLUMNS = ['kind', 'comment', 'page', 'word', 'pinyin', 'meaning', 'language', 'version'] as const

/** Reports in one D1 table (feedback.sql). */
export const d1Store = (database: D1Database, dailyMax = DAILY_MAX): ReportStore => ({
  async add(key, day, report) {
    const { meta } = await database
      .prepare(
        `INSERT INTO reports (key, day, ${COLUMNS.join(', ')})
         SELECT ?, ?, ${COLUMNS.map(() => '?').join(', ')}
         WHERE (SELECT COUNT(*) FROM reports WHERE day = ?) < ?
            OR EXISTS (SELECT 1 FROM reports WHERE key = ?)
         ON CONFLICT (key) DO UPDATE SET times = times + 1`,
      )
      .bind(key, day, ...COLUMNS.map((name) => report[name] ?? null), day, dailyMax, key)
      .run()
    return meta.changes > 0
  },
})

/** The database and the time in; every report that arrived 12 months ago or earlier is deleted, as the privacy page promises. */
export const deleteOld = (database: D1Database, now: number): Promise<unknown> =>
  database.prepare("DELETE FROM reports WHERE day <= date(?, '-12 months')").bind(new Date(now).toISOString().slice(0, 10)).run()

/** The database and a day in; how many different messages arrived that day. */
export const countOn = async (database: D1Database, day: string): Promise<number> =>
  Number(await database.prepare('SELECT COUNT(*) AS messages FROM reports WHERE day = ?').bind(day).first('messages'))

const answer = (status: number, body: object, headers?: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } })

/** A body in; its text, or null as soon as it is longer than a report can be. */
async function readBody(request: Request): Promise<string | null> {
  const reader = request.body?.getReader()
  if (!reader) return ''
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    size += value.byteLength
    if (size > BODY_MAX) {
      await reader.cancel()
      return null
    }
    text += decoder.decode(value, { stream: true })
  }
}

/** The day and the report in; a key that a repeat on the same day shares, so a retry whose first answer was lost stores one row. */
async function keyOf(day: string, report: Report): Promise<string> {
  const content = JSON.stringify([day, ...COLUMNS.map((name) => report[name] ?? null)])
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(content))
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** A request, the store and the time in; the answer. */
export async function receive(request: Request, store: ReportStore | null, now: number): Promise<Response> {
  if (request.method !== 'POST') return answer(405, { error: 'method' }, { allow: 'POST' })
  // Only the app's own pages. A script can forge this; the daily limit and the rate rule are for those.
  if (request.headers.get('origin') !== new URL(request.url).origin) return answer(403, { error: 'origin' })
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return answer(415, { error: 'type' })
  if (!store) return answer(503, { error: 'unavailable' })
  const text = await readBody(request)
  if (text === null) return answer(413, { error: 'size' })
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return answer(400, { error: 'report' })
  }
  const report = readReport(value)
  if (!report) return answer(400, { error: 'report' })
  const day = new Date(now).toISOString().slice(0, 10)
  try {
    if (!(await store.add(await keyOf(day, report), day, report))) return answer(429, { error: 'full' })
  } catch {
    return answer(503, { error: 'unavailable' })
  }
  return answer(201, { stored: true })
}
