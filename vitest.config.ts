import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: [
      'packages/*/src/**/*.test.ts',
      'tests/conformance/**/*.test.ts',
      'tests/replays/**/*.test.ts',
      'scripts/**/*.test.ts',
      'tools/*/src/**/*.test.ts',
      'examples/**/*.test.ts',
    ],
    environment: 'node',
  },
})
