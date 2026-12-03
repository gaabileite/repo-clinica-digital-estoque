import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': resolve(import.meta.dirname, './src') } },
  test: {
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    // pnpm test:coverage: cobertura dos testes unitários (as telas são cobertas pelo Playwright, à parte).
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.spec.ts', 'src/lib/api-client/**', 'src/main.tsx', 'src/vite-env.d.ts'],
      reporter: ['text-summary', 'html'],
    },
  },
});
