// The service worker: it keeps one complete copy of the app on the device,
// so that it opens without a connection (docs/offline.md). Built to /sw.js.
//
// The build puts `self.HUIYI` in front of this file (scripts/offlineBuild.ts):
// the version and every file it consists of, each with its hash. A copy is
// used only when all of them have arrived and match, so code and data always
// come from one build. null means offline use is switched off: this worker
// then removes the copies and itself. Progress is not kept here and is never
// touched.

export interface Build {
  version: string
  files: [path: string, hash: string, size: number][] // '' is the page itself
}

interface WorkerEvent extends Event {
  waitUntil(work: Promise<unknown>): void
}
interface RequestEvent extends WorkerEvent {
  request: Request
  respondWith(response: Promise<Response>): void
}
interface Client { postMessage(message: unknown): void }
interface Scope {
  HUIYI: Build | null
  registration: { scope: string; unregister(): Promise<boolean> }
  clients: { claim(): Promise<void>; matchAll(options?: object): Promise<Client[]> }
  skipWaiting(): Promise<void>
  addEventListener(type: 'install' | 'activate', listener: (event: WorkerEvent) => void): void
  addEventListener(type: 'fetch', listener: (event: RequestEvent) => void): void
  addEventListener(type: 'message', listener: (event: WorkerEvent & { data: unknown; source: Client | null }) => void): void
}
const worker = self as unknown as Scope

const COPIES = 'huiyi-app-' // one cache for each version
const CLIPS = 'huiyi-clips' // audio already played (offline.ts puts it there)
const DONE = 'https://huiyi.invalid/complete' // in a copy whose files are all there
const IN_USE = 'https://huiyi.invalid/in-use' // in the copy of the version in use
const SPARE = 5_000_000 // bytes left free for the learner's progress
const AT_ONCE = 6
/** What is kept of an answer. The page's security headers must also hold without a connection. */
const KEPT_HEADERS = ['content-type', 'content-security-policy', 'permissions-policy', 'referrer-policy', 'x-content-type-options']

const build = worker.HUIYI
const base = new URL(worker.registration.scope)
const urlOf = (path: string) => new URL(path, base).href
const files = new Map(build?.files.map(([path, hash]) => [path, hash]))

async function hashOf(body: ArrayBuffer): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', body)), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

const copies = async () => (await caches.keys()).filter((name) => name.startsWith(COPIES))
const isComplete = async (name: string) => !!(await (await caches.open(name)).match(DONE))

/** Puts one file in the copy, from an earlier copy if it is the same there, else from the server. Refuses anything but the exact file. */
async function keep(copy: Cache, path: string, hash: string): Promise<void> {
  const url = urlOf(path)
  if (await copy.match(url)) return // checked by an earlier attempt that was cut short
  for (const get of [() => caches.match(url), () => fetch(url, { cache: 'no-cache' })]) {
    const response = await get()
    if (!response?.ok || response.redirected) continue
    const headers = KEPT_HEADERS.flatMap((name) => response.headers.has(name) ? [[name, response.headers.get(name)!]] : [])
    const body = await response.arrayBuffer()
    if ((await hashOf(body)) !== hash) continue
    return copy.put(url, new Response(body, { headers: headers as [string, string][] }))
  }
  throw new Error(`${path || 'the page'} is missing or not from this version`)
}

const isFull = (error: unknown) => error instanceof DOMException && error.name === 'QuotaExceededError'

/** Downloads this version. Any failure leaves the version in use as it is; the browser tries again at the next check. */
async function install({ version, files }: Build): Promise<void> {
  const name = COPIES + version
  for (const other of await copies()) if (other !== name && !(await isComplete(other))) await caches.delete(other)
  const room = await navigator.storage?.estimate?.().catch(() => undefined)
  const size = files.reduce((sum, [, , bytes]) => sum + bytes, 0)
  if (room?.quota !== undefined && room.quota - (room.usage ?? 0) < size + SPARE) throw new Error('not enough space')
  const copy = await caches.open(name)
  try {
    // One bad file does not stop the others: the next attempt then needs only that one.
    const waiting = [...files]
    let failure: unknown
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      for (let next = waiting.shift(); next && !isFull(failure); next = waiting.shift()) {
        await keep(copy, next[0], next[1]).catch((error: unknown) => { if (!isFull(failure)) failure = error })
      }
    }))
    if (failure) throw failure
    // A private window in Safari can lose what it stored a moment ago.
    if ((await copy.keys()).length < files.length) throw new Error('not all files were stored')
    await copy.put(DONE, new Response(''))
  } catch (error) {
    // Out of space: a partial copy only takes room from the learner's progress. Otherwise what has arrived is kept for the next attempt.
    if (isFull(error)) await caches.delete(name)
    throw error
  }
}

/**
 * Keeps the version in use before this one too: an open tab may still ask for
 * its fonts or pictures. That is not always the copy made last: an older
 * version may have been published again.
 */
async function removeOldCopies(version: string): Promise<void> {
  const own = COPIES + version
  const others = (await copies()).filter((name) => name !== own)
  let before = others.at(-1)
  for (const name of others) if (await (await caches.open(name)).delete(IN_USE)) before = name
  await (await caches.open(own)).put(IN_USE, new Response(''))
  await Promise.all(others.filter((name) => name !== before).map((name) => caches.delete(name)))
}

const tell = async (message: object) => {
  for (const client of await worker.clients.matchAll({ type: 'window', includeUncontrolled: true })) client.postMessage(message)
}

worker.addEventListener('install', (event) => {
  // Taking over at once is safe: a tab from the last version has its code and data
  // in memory, and all it may still load has its content in its address.
  event.waitUntil((build ? install(build) : Promise.resolve()).then(() => worker.skipWaiting()))
})

worker.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    if (!build) {
      for (const name of await caches.keys()) if (name.startsWith(COPIES) || name === CLIPS) await caches.delete(name)
      await worker.registration.unregister()
      await tell({ huiyi: null }) // open pages stop saying that they work offline
      return
    }
    await removeOldCopies(build.version)
    await worker.clients.claim()
    await tell({ huiyi: build.version })
  })())
})

worker.addEventListener('message', (event) => {
  if (event.data !== 'version' || !build) return
  const { source } = event
  event.waitUntil((async () => {
    // Part of the copy may be gone, if the browser lost or removed it: the app then came from the server.
    if (!(await isComplete(COPIES + build.version))) await install(build)
    source?.postMessage({ huiyi: build.version, isAnswer: true })
  })().catch(() => {})) // no connection or no space: not said to work offline
})

/** A clip, kept or from the server, whole or the part asked for. Safari asks
 * for parts and expects status 206, which Cloudflare Pages does not give. */
async function clip(request: Request): Promise<Response> {
  const kept = await caches.open(CLIPS).then((clips) => clips.match(request.url)).catch(() => undefined)
  const whole = kept ?? await fetch(request.url)
  if (whole.status !== 200) return whole
  const body = await whole.arrayBuffer()
  const type = whole.headers.get('content-type') ?? 'audio/mpeg'
  const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range') ?? '') ?? []
  if (from === undefined) return new Response(body, { headers: { 'content-type': type, 'accept-ranges': 'bytes' } })
  const start = Number(from)
  const end = Math.min(to ? Number(to) : Infinity, body.byteLength - 1)
  if (start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${body.byteLength}` } })
  return new Response(body.slice(start, end + 1), { status: 206, headers: { 'content-type': type, 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${body.byteLength}` } })
}

/** A file of this version; the server's if the browser has thrown the copy away. */
async function own(path: string, request: Request, version: string): Promise<Response> {
  const kept = await caches.open(COPIES + version).then((copy) => copy.match(urlOf(path))).catch(() => undefined)
  return kept ?? fetch(request)
}

worker.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (!build || request.method !== 'GET' || url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return
  let path = url.pathname.slice(base.pathname.length)
  if (path === 'index.html') path = ''
  if (files.has(path)) event.respondWith(own(path, request, build.version))
  else if (path.startsWith('audio/')) event.respondWith(clip(request))
  // Files of the version before, for a tab still open on it. Their content is in their address, so any copy is the right one.
  else if (/^(assets|data)\//.test(path)) event.respondWith(caches.match(request.url).catch(() => undefined).then((kept) => kept ?? fetch(request)))
  // Everything else, feedback included, goes to the server as if there were no worker.
})
