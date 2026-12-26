import { defineConfig } from '@playwright/test'

// Tests of the progress storage (src/model/eventStore.ts) and of moving
// progress to it and back (src/model/moveProgress.ts), and of the app's view
// of both with imports (src/model/progressStore.ts), against the real
// IndexedDB of Chromium and of WebKit, Safari's engine. They load the module
// from the dev server, not the app, and need no generated lesson data.
const PORT = 5197

export default defineConfig({
  testDir: 'src/model',
  testMatch: /(eventStore|moveProgress|progressStore)\.spec\.ts/,
  use: { baseURL: `http://localhost:${PORT}` },
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
})
