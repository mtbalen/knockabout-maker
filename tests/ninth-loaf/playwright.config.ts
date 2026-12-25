import { defineConfig } from '@playwright/test'
import shell from '../shell/playwright.config.ts'

// The game in the maker as it is built: opened from its file, read, played. It makes the game first.
export default defineConfig({
  ...shell,
  ...{ testDir: '.', testMatch: '*.spec.ts', outputDir: '../dist/ninth-loaf-results' },
  webServer: {
    ...(shell.webServer as { url: string; reuseExistingServer: boolean }),
    command:
      'node examples/the-ninth-loaf/make.ts && npx vite build --mode test --config packages/editor/vite.config.ts && npx vite preview --mode test --config packages/editor/vite.config.ts',
    cwd: '../..',
    env: { KNOCKABOUT_SAMPLES: 'examples/the-ninth-loaf/dist/the-ninth-loaf.knock' },
    timeout: 180_000,
  },
})
