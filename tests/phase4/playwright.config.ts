import { defineConfig } from '@playwright/test'
import config from '../../playwright.config'

export default defineConfig({
  testDir: '.',
  forbidOnly: config.forbidOnly,
  projects: config.projects,
  use: {
    ...config.use,
    baseURL: process.env.VIES_PHASE4_TEST_ORIGIN,
    serviceWorkers: 'block',
    locale: 'vi-VN',
  },
})
