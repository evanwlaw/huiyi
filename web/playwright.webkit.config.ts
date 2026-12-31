import { defineConfig, devices } from '@playwright/test'
import base from './playwright.config.ts'

// The same tests in WebKit, Safari's engine: an iPhone and a desktop window.
// Needs the WebKit build once: npx playwright install webkit. This is
// emulation, not a real iPhone or Safari; see docs/interface.md.
export default defineConfig({
  ...base,
  webServer: {
    ...base.webServer,
    command: (base.webServer as { command: string }).command.replace(/5199/g, '5198').replace(/dist-e2e/g, 'dist-e2e-webkit'),
    url: 'http://localhost:5198',
  },
  use: { ...base.use, baseURL: 'http://localhost:5198' },
  projects: [
    { name: 'iphone-webkit', use: { ...devices['iPhone 13'] } },
    { name: 'desktop-safari', use: { ...devices['Desktop Safari'] }, testMatch: /design\.spec\.ts/ },
  ],
})
