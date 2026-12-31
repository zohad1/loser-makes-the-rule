import { defineConfig } from '@playwright/test';

const PORT = 4197;

export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // So that every machine on GitHub can take a part of the tests.
  fullyParallel: true,
  // One graphics chip draws for everybody.
  workers: process.env.CI ? 1 : 2,
  // GitHub's machines have no graphics chip. There the processor draws, a few frames a second.
  timeout: process.env.CI ? 240_000 : 60_000,
  expect: { timeout: process.env.CI ? 60_000 : 12_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Chrome is already on GitHub's machines and on most desks, so nothing has to be downloaded.
    channel: 'chrome',
    viewport: process.env.CI ? { width: 640, height: 360 } : { width: 1280, height: 720 },
    permissions: ['microphone'],
    trace: 'retain-on-failure',
    launchOptions: {
      args: [
        '--enable-unsafe-swiftshader',
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
      ],
    },
  },
  webServer: {
    command: `npx vite build --outDir dist-test && npx vite preview --outDir dist-test --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    // Without a meeting point on the internet two tabs of one browser meet each other.
    env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_KEY: '' },
  },
});
