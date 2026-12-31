// Checks a published copy of HUIYI: that the page, the service worker and
// every file it lists arrive exactly as they were built, with the status and
// headers they need, the security headers included. If a file does not, the app
// works online but silently never opens without a connection (docs/offline.md).
//
//   npm run check-site -- https://ADDRESS          the published copy alone
//   npm run check-site -- https://ADDRESS dist     and that it is this build
//   ... --every-clip                               the content of every clip too
//
// Clips are not on that list: each is asked for by its status and size, and
// the content of a sample is compared with the build.
//
// Only reads. Exits 1 if anything is wrong.

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Build } from '../src/offline/sw.ts'
import { securityHeaders } from './headers.ts'

// As a browser asks for a page, and as the service worker does: a host may change only one of them.
const BROWSER = { 'user-agent': 'Mozilla/5.0 (compatible; site-check)', accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' }
const WORKER = { 'user-agent': BROWSER['user-agent'], accept: '*/*' }
const AT_ONCE = 6
const CLIPS_COMPARED = 20

const hashOf = (content: Uint8Array) => createHash('sha256').update(content).digest('hex')
const isAlwaysChecked = (cache: string) => /no-cache|no-store|max-age=0/.test(cache)

/**
 * The address, and the build it should be; what is wrong with it, one line
 * each. `compared`: how many clips to compare with the build. `note` is told
 * what was checked of them.
 */
export async function checkSite(address: string, folder?: string, { compared = CLIPS_COMPARED, note = (_line: string) => {} } = {}): Promise<string[]> {
  const base = address.endsWith('/') ? address : address + '/'
  const problems: string[] = []
  const get = async (path: string, headers: Record<string, string> = WORKER, method = 'GET') => {
    const name = '/' + path
    try {
      const response = await fetch(base + path, { method, headers, cache: 'no-store' })
      const content = new Uint8Array(await response.arrayBuffer())
      if (response.redirected) problems.push(`${name}: redirected to ${response.url}`)
      return { name, status: response.status, content, type: response.headers.get('content-type') ?? '', cache: response.headers.get('cache-control') ?? '', headers: response.headers }
    } catch (error) {
      problems.push(`${name}: no answer (${String(error)})`)
      return null
    }
  }

  const page = folder ? readFileSync(join(folder, 'index.html'), 'utf-8') : new TextDecoder().decode((await get(''))?.content)
  const expected = Object.entries(securityHeaders(page))
  const unsafe = new Map<string, string[]>()
  /** The security headers: a page without them works, so nobody would notice. */
  const checkSecurity = ({ name, headers }: { name: string; headers: Headers }) => {
    for (const [header, value] of expected) {
      const sent = headers.get(header)
      if (sent === value) continue
      const problem = `${header} is ${sent === null ? 'missing' : `"${sent}"`}, not "${value}"`
      unsafe.set(problem, [...(unsafe.get(problem) ?? []), name])
    }
  }

  const missing = await get('assets/there-is-no-such-file.js')
  if (missing && missing.status !== 404) problems.push(`${missing.name}: a missing file is answered with ${missing.status}, not 404`)

  const worker = await get('sw.js')
  if (!worker) return problems
  if (worker.status !== 200) return [...problems, `/sw.js: status ${worker.status}`]
  checkSecurity(worker)
  if (!/javascript/.test(worker.type)) problems.push(`/sw.js: content type "${worker.type}", not JavaScript`)
  if (!isAlwaysChecked(worker.cache)) problems.push(`/sw.js: may be cached ("${worker.cache}")`)
  if (folder && hashOf(worker.content) !== hashOf(readFileSync(join(folder, 'sw.js')))) problems.push(`/sw.js: not the one in ${folder}: another build, or changed on the way`)
  let build: Build | null
  try {
    build = JSON.parse(/^self\.HUIYI = (.*);\n/.exec(new TextDecoder().decode(worker.content))![1]) as Build | null
  } catch {
    return [...problems, '/sw.js: has no list of files']
  }
  if (!build) return [...problems, '/sw.js: this is the build that switches offline use off']

  const checkPage = async (who: string, headers: Record<string, string>, hash: string) => {
    const page = await get('', headers)
    if (!page) return
    if (page.status !== 200) problems.push(`/ (${who}): status ${page.status}`)
    else if (hashOf(page.content) !== hash) problems.push(`/ (${who}): changed on the way, ${page.content.length} bytes. Look for a script the host added.`)
    checkSecurity(page)
    if (!isAlwaysChecked(page.cache)) problems.push(`/ (${who}): may be cached ("${page.cache}")`)
    if (!page.cache.includes('no-transform')) problems.push(`/ (${who}): the host is not told to leave it unchanged ("${page.cache}")`)
  }
  const each = async <Item>(items: Item[], check: (item: Item) => Promise<void>) => {
    const waiting = [...items]
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      while (waiting.length) await check(waiting.shift()!)
    }))
  }
  let clips: string[] = []
  await each(build.files, async ([path, hash]) => {
    if (path === '') {
      await checkPage('as a browser asks', BROWSER, hash)
      await checkPage('as the service worker asks', WORKER, hash)
      return
    }
    const file = await get(path)
    if (!file) return
    checkSecurity(file)
    if (path === 'audio/manifest.json' && file.status === 200) {
      try {
        const { recorded, joined } = JSON.parse(new TextDecoder().decode(file.content)) as Record<string, Record<string, string>>
        clips = [...new Set([...Object.values(recorded), ...Object.values(joined)])].map((name) => `audio/clips/${name}.mp3`)
      } catch {
        problems.push(`${file.name}: names no clips`)
      }
    }
    if (file.status !== 200) problems.push(`${file.name}: status ${file.status}`)
    else if (hashOf(file.content) !== hash) problems.push(`${file.name}: not the file that was built (${file.type}, ${file.content.length} bytes)`)
    if (/^(assets|data)\//.test(path) && !file.cache.includes('immutable')) problems.push(`${file.name}: not cached for good ("${file.cache}")`)
    if (/(^LICENSE|\.txt)$/.test(path) && !file.type.startsWith('text/plain')) problems.push(`${file.name}: content type "${file.type}": a browser may download it instead of showing it`)
  })

  if (clips.length) {
    // Spread over the list. Without a build there is nothing to compare with.
    const step = Math.max(1, clips.length / compared)
    const sample = new Set(folder && compared ? clips.filter((_, index) => index % step < 1) : [])
    let there = 0
    let sized = 0
    await each(clips, async (path) => {
      const clip = await get(path, WORKER, sample.has(path) ? 'GET' : 'HEAD')
      if (!clip) return
      if (clip.status !== 200) return void problems.push(`${clip.name}: status ${clip.status}`)
      if (/html/.test(clip.type)) return void problems.push(`${clip.name}: a page, not a clip`)
      there++
      checkSecurity(clip)
      if (!folder) return
      const built = readFileSync(join(folder, path))
      const length = sample.has(path) ? clip.content.length : clip.headers.get('content-length')
      if (length !== null && Number(length) !== built.length) problems.push(`${clip.name}: ${length} bytes, not the ${built.length} that were built`)
      else {
        if (length !== null) sized++
        if (sample.has(path) && hashOf(clip.content) !== hashOf(built)) problems.push(`${clip.name}: not the file that was built`)
      }
    })
    note(`Clips: ${there} of ${clips.length} are there${folder ? `, ${sized} with the right size; the content of ${sample.size} was compared.` : '. Give the build folder to compare their size and content.'}`)
  }
  for (const [problem, names] of unsafe) problems.push(`${problem}: ${names.length} files, ${names.includes('/') ? 'the page included' : 'such as ' + names[0]}`)
  return problems
}

if (process.argv[1]?.endsWith('check-site.ts')) {
  const [address, folder] = process.argv.slice(2).filter((each) => !each.startsWith('--'))
  if (!address) {
    console.log('Give the address: npm run check-site -- https://ADDRESS [dist]')
    process.exit(2)
  }
  const problems = await checkSite(address, folder, { note: console.log, ...(process.argv.includes('--every-clip') && { compared: Infinity }) })
  console.log(problems.length ? problems.join('\n') : 'Every file on the offline list arrives as built, with its security headers. This copy can open without a connection.')
  if (problems.length) process.exit(1)
}
