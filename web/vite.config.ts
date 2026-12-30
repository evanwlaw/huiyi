import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const here = fileURLToPath(new URL('.', import.meta.url))

// The app's data comes from `python -m pipeline.mvp` (data/build/mvp by
// default). HUIYI_DATA points elsewhere, e.g. a scratch build.
const dataDir = resolve(here, process.env.HUIYI_DATA ?? '../data/build/mvp')

export default defineConfig({
  plugins: [react()],
  publicDir: dataDir,
  // Without clips the app never asks for them. A dev server reads this when it starts.
  define: { __HAS_CLIPS__: existsSync(resolve(dataDir, 'audio/manifest.json')) },
  test: { include: ['src/**/*.test.ts'] },
})
