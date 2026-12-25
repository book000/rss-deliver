import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('src', import.meta.url)) },
  },
  test: {
    include: ['test/**/*.test.ts'],
    setupFiles: ['test/helpers/setup.ts'],
    env: {
      // Some services format local dates
      TZ: 'UTC',
      // Keeps test logs from being sent out
      SENTRY_DSN: '',
      // The default is relative to the working directory, which tests delete
      LOG_DIR: path.join(os.tmpdir(), 'rss-deliver-test-logs'),
    },
    coverage: {
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.d.ts'],
      reporter: ['text'],
      thresholds: { lines: 95, branches: 83 },
    },
  },
})
