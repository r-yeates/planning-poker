import { defineConfig } from '@playwright/test';

// The unit specs on their own. playwright.config.ts starts the emulators and dev servers for
// every project, so running them from there needs Java even though they don't use a server.
export default defineConfig({
  testDir: './e2e/unit',
  fullyParallel: true,
  reporter: [['list']],
});
