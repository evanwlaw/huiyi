// The feedback receiver, and what the app builds for it.

import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { BODY_MAX, buildReport, COMMENT_MAX, readReport, type Report } from '../src/feedback/report.ts'
import { d1Store, receive, type ReportStore } from './feedback.ts'
import worker from './worker.ts'

const NOW = Date.UTC(2026, 11, 30, 23, 59)
const SITE = 'https://huiyi.example'
const REPORT: Report = { kind: 'pinyin', comment: '应该是 háng', page: 'word', word: '银行', pinyin: 'yín xíng', meaning: 'bank', language: 'zh', version: '0.1.0+abc' }

const ASSETS = { fetch: async () => new Response('a file') }
const post = (body: unknown, headers: Record<string, string> = {}, method = 'POST') =>
  new Request(SITE + '/api/feedback', {
    method, headers: { origin: SITE, 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9', 'user-agent': 'Browser/1', cookie: 'a=b', ...headers },
    body: method === 'GET' ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })

function fake(result = true): ReportStore & { saved: { key: string; day: string; report: Report }[] } {
  const saved: { key: string; day: string; report: Report }[] = []
  return { saved, add: async (key, day, report) => { saved.push({ key, day, report }); return result } }
}

/** D1 is SQLite: the real statement against the real table. */
function database() {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(readFileSync(new URL('./feedback.sql', import.meta.url).pathname, 'utf-8'))
  return {
    rows: () => sqlite.prepare('SELECT * FROM reports ORDER BY rowid').all(),
    prepare: (sql: string) => ({ bind: (...values: (string | number | null)[]) => ({
      run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }),
      first: async (column: string) => sqlite.prepare(sql).all(...values)[0]?.[column],
    }) }),
  }
}

describe('the receiver', () => {
  it('stores the report, the day and nothing about who sent it', async () => {
    const store = fake()
    const response = await receive(post(REPORT), store, NOW)
    expect([response.status, await response.json()]).toEqual([201, { stored: true }])
    expect(store.saved).toEqual([{ key: expect.stringMatching(/^[0-9a-f]{64}$/), day: '2026-12-30', report: REPORT }])
    expect(JSON.stringify(store.saved)).not.toMatch(/203\.0\.113|Browser|a=b/)
  })

  it.each([
    ['another site', post(REPORT, { origin: 'https://other.example' }), 403],
    ['a form', post(REPORT, { 'content-type': 'text/plain' }), 415],
    ['a visit', post(null, {}, 'GET'), 405],
    ['no JSON', post('{'), 400],
    ['an unknown field', post({ ...REPORT, progress: [] }), 400],
    ['an unknown kind', post({ ...REPORT, kind: 'spam' }), 400],
    ['a long comment', post({ ...REPORT, comment: 'x'.repeat(COMMENT_MAX + 1) }), 400],
    ['a long field', post({ ...REPORT, meaning: 'x'.repeat(301) }), 400],
    ['no version', post({ ...REPORT, version: undefined }), 400],
    ['a huge body', post({ ...REPORT, comment: '词'.repeat(BODY_MAX) }), 413],
  ])('refuses %s and stores nothing', async (_, request, status) => {
    const store = fake()
    expect((await receive(request, store, NOW)).status).toBe(status)
    expect(store.saved).toEqual([])
  })

  it('never claims to have stored what it did not', async () => {
    expect((await receive(post(REPORT), fake(false), NOW)).status).toBe(429)
    expect((await receive(post(REPORT), { add: () => Promise.reject(new Error('down')) }, NOW)).status).toBe(503)
    expect((await worker.fetch(post(REPORT), { ASSETS })).status).toBe(503)
  })
})

describe('the table', () => {
  it('keeps one row for a repeated report and counts it; another day or another text is another row', async () => {
    const d1 = database()
    const store = d1Store(d1)
    for (const [report, now] of [[REPORT, NOW], [REPORT, NOW], [REPORT, NOW + 864e5], [{ ...REPORT, comment: undefined }, NOW]] as [Report, number][]) {
      expect((await receive(post(report), store, now)).status).toBe(201)
    }
    expect(d1.rows().map(({ day, times, word, comment }) => [day, times, word, comment])).toEqual([
      ['2026-12-30', 2, '银行', '应该是 háng'],
      ['2026-12-31', 1, '银行', '应该是 háng'],
      ['2026-12-30', 1, '银行', null],
    ])
  })

  it('stops at the day’s limit, still accepting a retry of one it has, and starts again the next day', async () => {
    const d1 = database()
    const store = d1Store(d1, 2)
    const send = async (comment: string, now = NOW) => (await receive(post({ ...REPORT, comment }), store, now)).status
    expect([await send('1'), await send('2'), await send('3'), await send('1'), await send('3', NOW + 864e5)]).toEqual([201, 201, 429, 201, 201])
    expect(d1.rows()).toHaveLength(3)
  })
})

describe('the daily deletion', () => {
  const daysAfter = async (arrived: string, runs: string) => {
    const d1 = database()
    await d1Store(d1).add('a', arrived, REPORT)
    await worker.scheduled({ scheduledTime: Date.parse(runs + 'T03:00:00Z') }, { FEEDBACK: d1, ASSETS })
    return d1.rows().length
  }

  it('deletes a message 12 months after the day it arrived, and not a day sooner', async () => {
    expect(await daysAfter('2026-12-31', '2027-12-30')).toBe(1)
    expect(await daysAfter('2026-12-31', '2027-12-31')).toBe(0)
    expect(await daysAfter('2026-12-31', '2028-02-01')).toBe(0) // after missed days
    expect(await daysAfter('2027-02-28', '2028-02-27')).toBe(1) // the next year is a leap year
    expect(await daysAfter('2027-02-28', '2028-02-28')).toBe(0)
  })
})

describe('the daily email', () => {
  const RUN = Date.parse('2027-01-01T00:10:00Z')
  /** Runs the day's jobs over these messages; the emails sent, and the error if any. */
  async function run(messages: [key: string, day: string][], env: { ALERT_TO?: string; isDown?: boolean } = { ALERT_TO: 'owner@example.com' }) {
    const d1 = database()
    for (const [key, day] of messages) await d1Store(d1).add(key, day, REPORT)
    const sent: { from: string; to: string; subject: string; text: string }[] = []
    const EMAIL = { send: async (message: (typeof sent)[number]) => { if (env.isDown) throw new Error('email is down'); sent.push(message) } }
    const error = await worker.scheduled({ scheduledTime: RUN }, { FEEDBACK: d1, ASSETS, EMAIL, ALERT_TO: env.ALERT_TO }).then(() => null, String)
    return { sent, error, left: d1.rows().length }
  }

  it('counts only the day that has just ended, and never repeats what a message says', async () => {
    const { sent, error } = await run([['a', '2026-12-31'], ['b', '2026-12-31'], ['before', '2026-12-30'], ['today', '2027-01-01']])
    expect(error).toBeNull()
    expect(sent).toEqual([{ from: 'info@projecthui.com', to: 'owner@example.com', subject: 'HUIYI: 2 new feedback messages', text: expect.stringContaining('2 messages arrived on 2026-12-31') }])
    expect(JSON.stringify(sent)).not.toMatch(/háng|银行/)
  })

  it('sends nothing on a day without messages', async () => {
    expect(await run([['before', '2026-12-30']])).toEqual({ sent: [], error: null, left: 1 })
  })

  it('still deletes old messages when the email fails, and reports the failure', async () => {
    const messages: [string, string][] = [['new', '2026-12-31'], ['old', '2025-06-01']]
    expect(await run(messages, { ALERT_TO: 'owner@example.com', isDown: true })).toEqual({ sent: [], error: expect.stringContaining('email is down'), left: 1 })
    expect(await run(messages, {})).toEqual({ sent: [], error: expect.stringContaining('ALERT_TO is not set'), left: 1 })
  })
})

describe('a report', () => {
  const about = { page: 'word', language: 'en', version: '0.1.0+abc', subject: { word: '银行', pinyin: 'yín háng', meaning: 'bank' } }

  it('is always one the receiver accepts, however long the text', async () => {
    const report = buildReport('other', '词'.repeat(5000), { ...about, version: 'v'.repeat(99), subject: { word: '词'.repeat(99), pinyin: 'ā'.repeat(999), meaning: '义'.repeat(999) } })
    expect(readReport(JSON.parse(JSON.stringify(report)))).toEqual(report)
    expect((await receive(post(report), fake(), NOW)).status).toBe(201)
  })

  it('leaves out what is not there: an empty comment, an unshown pinyin and meaning', () => {
    expect(buildReport('broken', '  ', { ...about, subject: { word: '银行' } })).toEqual({ kind: 'broken', page: 'word', word: '银行', language: 'en', version: '0.1.0+abc' })
    expect(buildReport('broken', '', { ...about, subject: null })).toEqual({ kind: 'broken', page: 'word', language: 'en', version: '0.1.0+abc' })
  })
})
