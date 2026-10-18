import { defineConfig } from 'vitest/config';

/**
 * End-to-end tests: the full Nest application against a real MongoDB
 * single-node replica set (mongodb-memory-server, or MONGODB_TEST_URI).
 * Each test file gets its own database.
 */
export default defineConfig({
  ssr: { resolve: { conditions: ['@stayledger/source'] } },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    globalSetup: ['./test/setup/global-setup.ts'],
    setupFiles: ['./test/setup/per-file-env.ts'],
    hookTimeout: 120_000,
    testTimeout: 30_000,
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      MAIL_TRANSPORT: 'log',
      SYNC_SCHEDULER_ENABLED: 'false',
      RATE_LIMIT_ENABLED: 'false',
      FEED_FETCH_ALLOW_PRIVATE: 'true',
      APP_URL: 'http://app.test',
      PUBLIC_API_URL: 'http://api.test',
      // Test-only keys (32 random bytes each); never used outside tests.
      DATA_ENCRYPTION_KEY: 'dGVzdC1vbmx5LWVuY3J5cHRpb24ta2V5LTMyLWJ5dGVzIQ==',
      DATA_HMAC_KEY: 'dGVzdC1vbmx5LWhtYWMta2V5LXRoaXJ0eS10d28tYnl0ZXM=',
    },
  },
});
