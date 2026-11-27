import { defineConfig } from '@playwright/test';
const port = process.env.MOA_TEST_PORT || '4173';
const url = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './tests/e2e',
  use: { baseURL: url, timezoneId: 'Asia/Seoul', channel: process.env.PLAYWRIGHT_CHANNEL || undefined },
  webServer: process.env.MOA_USE_RUNNING ? undefined : {
    command: `node node_modules/vite/bin/vite.js preview --configLoader runner --host 127.0.0.1 --port ${port} --strictPort`, url,
  },
});
