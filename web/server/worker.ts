// What Cloudflare runs for HUIYI (../wrangler.jsonc): the receiver for "Send
// feedback" at /api/feedback, and once a day the deletion of old feedback and
// an email to the owner if any arrived.
// The app itself is files, which Cloudflare serves without running this.

import { countOn, d1Store, deleteOld, receive, type D1Database } from './feedback.ts'

interface Env {
  /** Without this database nothing is accepted. */
  FEEDBACK?: D1Database
  /** The app's files. */
  ASSETS: { fetch(request: Request): Promise<Response> }
  /** Sends email. The test copy has none and sends nothing. */
  EMAIL?: { send(message: { from: string; to: string; subject: string; text: string }): Promise<unknown> }
  /** The owner's address: a secret in Cloudflare, since this repository is public. */
  ALERT_TO?: string
}

const DAY = 24 * 60 * 60 * 1000

/**
 * Tells the owner how many messages arrived on the day that has just ended;
 * nothing if none did. It never holds what they say: a copy in a mailbox would
 * outlive the 12 months the privacy page promises.
 */
async function alertOwner(database: D1Database, env: Env, now: number): Promise<void> {
  if (!env.EMAIL) return
  if (!env.ALERT_TO) throw new Error('ALERT_TO is not set: no email about new feedback can be sent.')
  const day = new Date(now - DAY).toISOString().slice(0, 10)
  const count = await countOn(database, day)
  if (count === 0) return
  await env.EMAIL.send({
    from: 'info@projecthui.com',
    to: env.ALERT_TO,
    subject: `HUIYI: ${count} new feedback ${count === 1 ? 'message' : 'messages'}`,
    text: `${count === 1 ? '1 message' : `${count} messages`} arrived on ${day} (UTC).\n\nTo read the latest, run this in the project's web folder:\nnpm run feedback\n`,
  })
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    if (new URL(request.url).pathname !== '/api/feedback') return env.ASSETS.fetch(request)
    return receive(request, env.FEEDBACK ? d1Store(env.FEEDBACK) : null, Date.now())
  },
  /** A failure shows in Cloudflare's list of runs, and the next day's run catches up. */
  async scheduled({ scheduledTime }: { scheduledTime: number }, env: Env): Promise<void> {
    if (!env.FEEDBACK) throw new Error('The FEEDBACK database is not bound: old feedback was not deleted.')
    // Both are tried: a failed email must not keep old feedback, nor the other way round.
    const results = await Promise.allSettled([deleteOld(env.FEEDBACK, scheduledTime), alertOwner(env.FEEDBACK, env, scheduledTime)])
    const failed = results.filter((result) => result.status === 'rejected')
    if (failed.length) throw new AggregateError(failed.map((result) => result.reason), failed.map((result) => String(result.reason)).join(' '))
  },
}
