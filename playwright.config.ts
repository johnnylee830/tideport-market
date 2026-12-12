import { defineConfig } from '@playwright/test'
const external = process.env.TIDEPORT_URL
export default defineConfig({
  testDir: 'e2e',
  timeout: 120000,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: external || 'http://127.0.0.1:45829/',
    locale: 'zh-TW',
    viewport: { width: 1440, height: 950 },
    channel: process.env.PW_CHANNEL || (process.platform === 'win32' ? 'chrome' : undefined),
    actionTimeout: 7000,
    screenshot: 'only-on-failure',
  },
  globalSetup: external ? undefined : './e2e/preview.ts',
})
