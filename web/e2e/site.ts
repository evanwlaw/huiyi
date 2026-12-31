// Real builds of the app on a small server of their own, for the tests of
// offline use and of the security headers. It answers a missing file with 404
// and sends the headers of the build's _headers file, as Cloudflare Pages does,
// and it can be stopped, so nothing depends on a browser's "offline" switch.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test as base } from '@playwright/test'
import { headersFor } from '../scripts/headers.ts'
import { MANIFEST, SCHOOL, STUDENT, silence } from './heard.ts'

// A browser with a profile on disk, as learners have. Playwright's usual
// contexts are private windows, where WebKit forgets the files of an update that failed.
export const test = base.extend({
  context: async ({ playwright, browserName, viewport }, use, { outputDir }) => {
    const context = await playwright[browserName].launchPersistentContext(join(outputDir, 'profile'), { viewport, serviceWorkers: 'allow' })
    await use(context)
    await context.close()
  },
})

const DATA = process.env.HUIYI_DATA ?? '../data/build/mvp'
export const FIRST = '的' // the first lesson
let folder = ''
export const builds = { one: '', two: '', three: '', off: '' }

/** A build of the app: `commit` changes its code, `meaning` its data. */
export function build(name: string, commit: string, meaning: string, env: Record<string, string> = {}, credit = 'https://github.com/hugolpz/audio-cmn') {
  const data = join(folder, `data-${name}`)
  mkdirSync(join(data, 'audio/clips'), { recursive: true })
  for (const file of readdirSync(DATA)) if (file !== 'audio') cpSync(join(DATA, file), join(data, file))
  const lessons = JSON.parse(readFileSync(join(data, 'lesson_words.json'), 'utf-8')) as { simplified: string; meaning: string }[]
  for (const word of lessons) if (word.simplified === FIRST) word.meaning = meaning
  writeFileSync(join(data, 'lesson_words.json'), JSON.stringify(lessons))
  const license = readFileSync(join(data, 'LICENSE'), 'utf-8').replaceAll('audio-cmn', '') // a license file from before the clips lacks their credit
  writeFileSync(join(data, 'LICENSE'), license + credit)
  writeFileSync(join(data, 'audio/manifest.json'), JSON.stringify(MANIFEST))
  for (const clip of [STUDENT, SCHOOL]) writeFileSync(join(data, `audio/clips/${clip}.mp3`), silence(3))
  const out = join(folder, name)
  // Another worker may be building too, into its own folder: Vite's lock is not needed.
  execFileSync('./node_modules/.bin/vite', ['build', '--outDir', out, '--emptyOutDir', '--bypass-lock'], {
    cwd: process.cwd(), encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, HUIYI_DATA: data, CF_PAGES_COMMIT_SHA: commit, VITE_FEEDBACK_URL: '/api/feedback', ...env },
  })
  return out
}

const VERSIONS: Record<keyof typeof builds, Parameters<typeof build>> = {
  one: ['one', 'aaaaaaa', 'meaning one'],
  two: ['two', 'bbbbbbb', 'meaning two'],
  three: ['three', 'ddddddd', 'meaning three'],
  off: ['off', 'ccccccc', 'meaning off', { VITE_OFFLINE: 'off' }],
}
/** Makes these versions before a file's tests, and removes them after. */
export function makeBuilds(...names: (keyof typeof builds)[]) {
  test.beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), 'huiyi-offline-'))
    for (const name of names) builds[name] = build(...VERSIONS[name])
  })
  test.afterAll(() => rmSync(folder, { recursive: true, force: true }))
}

const TYPES: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webp: 'image/webp', woff2: 'font/woff2', mp3: 'audio/wav', txt: 'text/plain' }

export class Site {
  folder = builds.one
  asked: string[] = []
  /** Changes one answer: a status, or other content. */
  broken = new Map<string, { status?: number; body?: string }>()
  /** Put in front of the service worker, to make its storage fail. */
  before = ''
  /** Changes the build's _headers file before it is used. */
  changeHeaders = (file: string) => file
  /** Answers feedback in place of the usual "stored". */
  receive: ((request: Request) => Promise<Response>) | null = null
  private server: Server | null = null
  private port = 0
  get url() { return `http://localhost:${this.port}` }

  async start() {
    this.server = createServer((request, response) => {
      const path = decodeURIComponent(new URL(request.url!, this.url).pathname).slice(1) || 'index.html'
      this.asked.push(path)
      const change = this.broken.get(path)
      const file = join(this.folder, path)
      if (path === 'api/feedback' && this.receive) {
        const parts: Uint8Array[] = []
        request.on('data', (part: Uint8Array) => parts.push(part))
        request.on('end', async () => {
          const answer = await this.receive!(new Request(this.url + '/api/feedback', { method: request.method, headers: request.headers as Record<string, string>, body: Buffer.concat(parts) }))
          response.writeHead(answer.status, Object.fromEntries(answer.headers)).end(await answer.text())
        })
        return
      }
      if (path === 'api/feedback') return response.writeHead(201, { 'content-type': 'application/json' }).end('{"stored":true}')
      if (change?.status || !existsSync(file) || statSync(file).isDirectory()) {
        return response.writeHead(change?.status ?? 404, { 'content-type': 'text/html' }).end(readFileSync(join(this.folder, '404.html')))
      }
      const headers = { 'content-type': TYPES[path.split('.').at(-1)!] ?? 'application/octet-stream', 'cache-control': 'max-age=0', ...headersFor(this.changeHeaders(readFileSync(join(this.folder, '_headers'), 'utf-8')), path === 'index.html' ? '/' : '/' + path) }
      const send = (content: string | Uint8Array) => response.writeHead(200, { ...headers, 'content-length': String(Buffer.byteLength(content)) }).end(content)
      if (change?.body !== undefined) return send(change.body)
      const content = path === 'sw.js' ? this.before + readFileSync(file, 'utf-8') : readFileSync(file)
      // A request for a part gets the whole file with status 200, as on Cloudflare Pages.
      send(content)
    })
    await new Promise<void>((resolve) => this.server!.listen(this.port, 'localhost', resolve))
    this.port = (this.server.address() as { port: number }).port
  }
  async stop() {
    if (!this.server) return
    const closed = new Promise((resolve) => this.server!.close(resolve))
    this.server.closeAllConnections()
    await closed
    this.server = null
  }
}
