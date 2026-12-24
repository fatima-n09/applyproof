import { defineConfig } from '@playwright/test';

// Each test starts its own Chromium with a temporary profile, so tests can run in parallel.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // No retries: a flaky result should be seen, not hidden.
  retries: 0,
  reporter: 'list',
});
