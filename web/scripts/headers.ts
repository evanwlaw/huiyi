// The headers that limit what a page of HUIYI may do, and the _headers file
// that asks the host to send them (docs/offline.md, "Security headers").

import { createHash } from 'node:crypto'

/** What the browser is told never to allow, the app's own code included. Only names Chromium knows: it warns about others. */
const NEVER_USED = [
  'accelerometer', 'bluetooth', 'camera', 'display-capture', 'geolocation', 'gyroscope', 'hid', 'idle-detection',
  'local-fonts', 'magnetometer', 'microphone', 'midi', 'payment', 'screen-wake-lock', 'serial', 'usb', 'xr-spatial-tracking',
]

/** The built page in; the security headers for it and every other file. Its one inline script is allowed by its hash. */
export function securityHeaders(page: string): Record<string, string> {
  const inline = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, code]) => ` 'sha256-${createHash('sha256').update(code).digest('base64')}'`)
  return {
    'Content-Security-Policy': [
      "default-src 'none'",
      `script-src 'self'${inline.join('')}`,
      "style-src 'self'",
      "img-src 'self'",
      "font-src 'self'",
      "media-src 'self'",
      "connect-src 'self'",
      "worker-src 'self'",
      "base-uri 'none'",
      "form-action 'none'",
      "frame-ancestors 'none'",
    ].join('; '),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': NEVER_USED.map((name) => `${name}=()`).join(', '),
  }
}

/** The built page in; the content of _headers. A header must not be in two rules that match one file: Cloudflare joins the values. */
export const headersFile = (page: string) => `/*
${Object.entries(securityHeaders(page)).map(([name, value]) => `  ${name}: ${value}\n`).join('')}/
  Cache-Control: no-cache, no-transform
/sw.js
  Cache-Control: no-cache
/assets/*
  Cache-Control: public, max-age=31536000, immutable
/data/*
  Cache-Control: public, max-age=31536000, immutable
/audio/clips/*
  Cache-Control: public, max-age=31536000, immutable
/LICENSE
  Content-Type: text/plain; charset=utf-8
`

/** A _headers file and an address's path in; the headers its rules ask for, names in lower case. */
export function headersFor(file: string, path: string): Record<string, string> {
  const headers: Record<string, string> = {}
  let applies = false
  for (const line of file.split('\n')) {
    if (line.startsWith('/')) applies = line.endsWith('*') ? path.startsWith(line.slice(0, -1)) : path === line
    else if (applies && line.trim()) headers[line.split(':')[0].trim().toLowerCase()] = line.slice(line.indexOf(':') + 1).trim()
  }
  return headers
}
