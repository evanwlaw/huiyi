// Sending a report. Nothing is kept or retried in the background: the
// learner is told whether it arrived, and decides.

import type { Report } from './report.ts'

const PATIENCE_MS = 10_000

/** A report and where to send it in; whether the receiver says it stored it. */
export async function sendReport(report: Report, url: string, patience = PATIENCE_MS): Promise<boolean> {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(report),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: AbortSignal.timeout(patience),
    })
    // A static server without the receiver may answer any address with a page, and "200".
    return response.ok && ((await response.json()) as { stored?: unknown }).stored === true
  } catch {
    return false
  }
}
