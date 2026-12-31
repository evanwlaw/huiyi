// The build steps for offline use (docs/offline.md):
//
// - Lesson data moves to data/<hash of its content>/, so that code built for
//   one version of the data can never load another.
// - Every file of the app is listed with its hash in front of sw.js, and the
//   page is given the version made from that list.
// - 404.html and _headers: without the first, Cloudflare answers a
//   missing file with the app's page and status 200. The second is in
//   headers.ts. `vite preview` sends the same headers, so the browser tests run
//   under them.
//
// A build with clips is refused if the data's LICENSE does not credit them.
// NOTICES.txt holds the license of every code library in the build: bundling
// removes them from the code. A library without one stops the build.
//
// VITE_OFFLINE=off builds the worker that removes itself from every device.

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { PreviewServer } from 'vite'
import type { Build } from '../src/offline/sw.ts'
import { headersFile, headersFor } from './headers.ts'

const DATA_FILES = ['lessons.json', 'lesson_words.json', 'lesson_characters.json', 'redirects.json', 'spoken_senses.json']
/** Not part of the copy on the device: clips are kept once played, and nothing loads the others. */
const isLeftOut = (path: string) => /^(sw\.js|_headers|404\.html|index\.html|mvp_info\.json)$/.test(path) || (path.startsWith('audio/') && path !== 'audio/manifest.json')

const hashOf = (content: string | Uint8Array) => createHash('sha256').update(content).digest('hex')

/** The data folder in; where the built app finds those files. */
export function dataPath(folder: string): string {
  const present = DATA_FILES.filter((name) => existsSync(join(folder, name)))
  return `data/${hashOf(present.map((name) => name + hashOf(readFileSync(join(folder, name)))).join('\n')).slice(0, 12)}/`
}

const filesIn = (folder: string, below = ''): string[] =>
  readdirSync(join(folder, below), { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesIn(folder, `${below}${entry.name}/`) : [below + entry.name])

const NOT_FOUND = '<!doctype html>\n<html lang="en">\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width">\n<title>Not found · HUIYI</title>\n<p>There is nothing at this address. <a href="/">Open HUIYI</a></p>\n</html>\n'

/** The built app's folder in; the files above written into it. */
export function finishBuild(folder: string, data: string, isOffline: boolean) {
  mkdirSync(join(folder, data), { recursive: true })
  for (const name of DATA_FILES) if (existsSync(join(folder, name))) renameSync(join(folder, name), join(folder, data, name))
  const files: Build['files'] = filesIn(folder).filter((path) => !isLeftOut(path)).sort().map((path) => {
    const content = readFileSync(join(folder, path))
    return [path, hashOf(content), content.length]
  })
  const plain = readFileSync(join(folder, 'index.html'), 'utf-8')
  const headers = headersFile(plain)
  // The copy on the device keeps the page's headers, so other headers are another version.
  const version = hashOf(JSON.stringify(files) + plain + headers).slice(0, 12)
  const page = plain.replace('<head>', `<head>\n    <meta name="huiyi-build" content="${version}" />`)
  writeFileSync(join(folder, 'index.html'), page)
  files.unshift(['', hashOf(page), new TextEncoder().encode(page).length])
  const build: Build | null = isOffline ? { version, files } : null
  writeFileSync(join(folder, 'sw.js'), `self.HUIYI = ${JSON.stringify(build)};\n${readFileSync(join(folder, 'sw.js'), 'utf-8')}`)
  writeFileSync(join(folder, '_headers'), headers)
  writeFileSync(join(folder, '404.html'), NOT_FOUND)
}

/** The data folder in; an error if it holds clips that its LICENSE does not credit, as their license asks. */
function checkCredit(folder: string) {
  if (!existsSync(join(folder, 'audio/manifest.json'))) return
  const license = join(folder, 'LICENSE')
  if (existsSync(license) && readFileSync(license, 'utf-8').includes('github.com/hugolpz/audio-cmn')) return
  throw new Error(`${license} does not credit audio-cmn, the source of the clips in ${join(folder, 'audio')}. Add its entry to data/build/LICENSE and run python -m pipeline.mvp, which copies that file beside the lesson data.`)
}

/** The files a build was made from in; the licenses of the libraries among them, as text. */
export function noticesOf(modules: Iterable<string>): string {
  const folders = new Set([...modules].flatMap((id) => /^\0?(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(id)?.[1] ?? []))
  return [...folders].sort().map((folder) => {
    const { name, version } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf-8')) as { name: string; version: string }
    const file = readdirSync(folder).find((each) => /^licen[sc]e/i.test(each))
    if (!file) throw new Error(`${name} has no license file, and its code is in the build. Add its notice before publishing.`)
    return `${name} ${version}\n\n${readFileSync(join(folder, file), 'utf-8').trim()}\n`
  }).join('\n' + '-'.repeat(72) + '\n\n')
}

/** For vite.config.ts. `source`: the data folder; `data`: where its files go in the build. */
export function offlineBuild(source: string, data: string, isOffline: boolean) {
  let folder = ''
  let hasFailed = false
  return {
    name: 'huiyi-offline',
    apply: 'build' as const,
    configResolved: (config: { root: string; build: { outDir: string } }) => { folder = resolve(config.root, config.build.outDir) },
    buildStart: () => checkCredit(source),
    generateBundle(this: { emitFile(file: { type: 'asset'; fileName: string; source: string }): string }, _: unknown, bundle: Record<string, { type: string; moduleIds?: string[] }>) {
      this.emitFile({ type: 'asset', fileName: 'NOTICES.txt', source: noticesOf(Object.values(bundle).flatMap((each) => each.moduleIds ?? [])) })
    },
    buildEnd: (error?: Error) => { hasFailed = !!error },
    closeBundle: () => { if (!hasFailed) finishBuild(folder, data, isOffline) },
  }
}

/** For vite.config.ts: `vite preview` sends the headers a published build asks for. */
export function previewHeaders() {
  return {
    name: 'huiyi-preview-headers',
    configurePreviewServer({ config, middlewares }: PreviewServer) {
      const file = readFileSync(resolve(config.root, config.build.outDir, '_headers'), 'utf-8')
      middlewares.use((request, response, next) => {
        const path = new URL(request.url ?? '/', 'http://localhost').pathname
        for (const [name, value] of Object.entries(headersFor(file, path === '/index.html' ? '/' : path))) response.setHeader(name, value)
        next()
      })
    },
  }
}
