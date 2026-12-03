import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  forbidOnly: true,
  workers: 1,
  reporter: 'list',

  use: {
    browserName: 'chromium',
    baseURL: 'http://localhost:5175',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    // Telas paradas: o axe mede contraste e os testes medem posições no estado final, não no meio de uma animação de
    // entrada. As animações em si são testadas em e2e/dialogs.spec.ts, que liga o movimento de volta.
    reducedMotion: 'reduce',
  },

  webServer: {
    command: 'pnpm exec vite preview --host localhost --port 5175 --strictPort',
    url: 'http://localhost:5175',
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
