// What Cloudflare runs for HUIYI (../wrangler.jsonc): the receiver for "Send
// feedback" at /api/feedback, and once a day the deletion of old feedback.
// The app itself is files, which Cloudflare serves without running this.

import { d1Store, deleteOld, receive, type D1Database } from './feedback.ts'

interface Env {
  /** Without this database nothing is accepted. */
  FEEDBACK?: D1Database
  /** The app's files. */
  ASSETS: { fetch(request: Request): Promise<Response> }
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    if (new URL(request.url).pathname !== '/api/feedback') return env.ASSETS.fetch(request)
    return receive(request, env.FEEDBACK ? d1Store(env.FEEDBACK) : null, Date.now())
  },
  /** A failure shows in Cloudflare's list of runs, and the next day's run catches up. */
  async scheduled({ scheduledTime }: { scheduledTime: number }, env: Env): Promise<void> {
    if (!env.FEEDBACK) throw new Error('The FEEDBACK database is not bound: old feedback was not deleted.')
    await deleteOld(env.FEEDBACK, scheduledTime)
  },
}
