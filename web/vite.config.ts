import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { dataPath, offlineBuild, previewHeaders } from './scripts/offlineBuild.ts'

const here = fileURLToPath(new URL('.', import.meta.url))

// The app's data comes from `python -m pipeline.mvp` (data/build/mvp by
// default). HUIYI_DATA points elsewhere, e.g. a scratch build.
const dataDir = resolve(here, process.env.HUIYI_DATA ?? '../data/build/mvp')

/** The package version and the commit, such as 0.1.0+0e8bc8c. Cloudflare Pages names the commit; elsewhere git does, if it can. */
function appVersion(): string {
  const { version } = JSON.parse(readFileSync(resolve(here, 'package.json'), 'utf-8')) as { version: string }
  let commit = process.env.CF_PAGES_COMMIT_SHA ?? ''
  try {
    commit ||= execFileSync('git', ['rev-parse', 'HEAD'], { cwd: here, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] })
  } catch { /* a copy without git */ }
  return commit ? `${version}+${commit.trim().slice(0, 7)}` : version
}

// VITE_OFFLINE=off: the build that takes offline use away again (docs/offline.md).
const isOffline = process.env.VITE_OFFLINE !== 'off'

export default defineConfig(({ command }) => ({
  plugins: [react(), offlineBuild(dataDir, dataPath(dataDir), isOffline), previewHeaders()],
  build: {
    rolldownOptions: {
      input: { index: resolve(here, 'index.html'), sw: resolve(here, 'src/offline/sw.ts') },
      output: { entryFileNames: ({ name }: { name: string }) => (name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js') },
    },
  },
  publicDir: dataDir,
  // Without clips the app never asks for them. A dev server reads this when it starts.
  define: {
    __HAS_CLIPS__: existsSync(resolve(dataDir, 'audio/manifest.json')),
    __DATA_PATH__: JSON.stringify(command === 'build' ? dataPath(dataDir) : ''),
    __OFFLINE__: isOffline,
    __APP_VERSION__: JSON.stringify(appVersion()),
  },
  test: { include: ['src/**/*.test.ts', 'functions/**/*.test.ts'] },
}))
