import { defineConfig } from 'vitest/config';
import { cloudflareTest } from '@cloudflare/vitest-plugin';

export default defineConfig({
  test: {
    projects: [
      {
        test: { name: 'unit', include: ['test/unit/**/*.test.ts'], environment: 'node' },
      },
      {
        plugins: [
          cloudflareTest({
            wrangler: { configPath: './wrangler.jsonc' },
            miniflare: { bindings: { PASSCODE: 'testpass', DAILY_SECRET: 'test-secret' } },
          }),
        ],
        test: { name: 'workers', include: ['test/integration/**/*.test.ts'] },
      },
    ],
  },
});
