import { defineConfig } from 'vitest/config';

/** Unit tests: fast, no database. */
export default defineConfig({
  ssr: { resolve: { conditions: ['@stayledger/source'] } },
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts'],
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
    },
  },
});
