import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 30_000,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],

  use: {
    baseURL: 'http://localhost:5173',
    screenshot: 'only-on-failure', // saves a picture when a test fails
    trace: 'retain-on-failure',    // step-by-step replay of a failed test
  },

  projects: [
    // 1. Log in once and save the session (tests/auth.setup.ts).
    //    When every test is done, run 'cleanup' to delete leftover test tickets.
    { name: 'setup', testMatch: /.*\.setup\.ts/, teardown: 'cleanup' },
    { name: 'cleanup', testMatch: /.*\.teardown\.ts/ },
    // 2. Every other test starts already logged in as admin
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], storageState: '.auth/admin.json' },
      dependencies: ['setup'],
    },
  ],

  // Starts the API and the frontend before the tests (or reuses them if already running),
  // and waits until BOTH answer. PostgreSQL must already be running.
  webServer: [
    {
      command: 'npm run dev:backend',
      cwd: '..',
      url: 'http://localhost:4000/api/customers', // a 401 reply still counts as "up"
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command: 'npm run dev:frontend',
      cwd: '..',
      url: 'http://localhost:5173',
      reuseExistingServer: true,
      timeout: 120_000,
    },
  ],
});
