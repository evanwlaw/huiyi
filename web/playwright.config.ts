import { defineConfig, devices } from '@playwright/test'

// Runs a production build of the app on real lesson data, so the tests check
// what would ship and can run while a dev server is open. HUIYI_DATA selects
// the data folder (default ../data/build/mvp, written by `python -m pipeline.mvp`).
const PORT = 5199

export default defineConfig({
  testDir: 'e2e',
  timeout: 180_000,
  // The offline copy would answer instead of the files a test puts in place; offline.spec.ts allows it.
  use: { baseURL: `http://localhost:${PORT}`, serviceWorkers: 'block' },
  webServer: {
    // The second build undoes the move (src/config.ts); progress.spec.ts serves it in place of the first.
    // It has no address for feedback either, as a build without a receiver (feedback.spec.ts).
    command: `VITE_STORAGE=old npx vite build --outDir dist-e2e-old --emptyOutDir && VITE_FEEDBACK_URL=/api/feedback npx vite build --outDir dist-e2e --emptyOutDir && npx vite preview --outDir dist-e2e --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    env: { HUIYI_DATA: process.env.HUIYI_DATA ?? '../data/build/mvp' },
  },
  projects: [{ name: 'phone', use: { ...devices['iPhone 13'], browserName: 'chromium' } }],
})
