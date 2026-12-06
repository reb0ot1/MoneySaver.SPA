import { defineConfig, devices } from '@playwright/test'

const browser = process.env.PLAYWRIGHT_BROWSER
const browserName = browser === 'firefox' || browser === 'webkit' ? browser : 'chromium'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:5179', browserName, channel: browserName === 'chromium' ? process.env.PLAYWRIGHT_CHROMIUM_CHANNEL ?? 'chrome' : undefined },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' } },
  ],
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5179 --strictPort',
    url: 'http://127.0.0.1:5179',
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
