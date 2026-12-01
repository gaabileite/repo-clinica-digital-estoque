import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    restoreMocks: true,
    // pnpm test:coverage: cobertura dos testes unitários (os e2e com banco medem o resto, separados).
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.spec.ts', 'src/**/*.dto.ts', 'src/**/*.module.ts', 'src/main.ts', 'src/generate-openapi.ts'],
      reporter: ['text-summary', 'html'],
    },
  },
});
