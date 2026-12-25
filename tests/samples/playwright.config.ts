import { defineConfig } from '@playwright/test'
import shell from '../shell/playwright.config.ts'

// The small games of "Take one apart", in the maker as it is built with them. It makes them first.
const games = ['slush-sling', 'sock-sort', 'cushion-hop', 'dew-and-done']
const make = games.map((game) => `node examples/${game}/make.ts`).join(' && ')

export default defineConfig({
  ...shell,
  ...{ testDir: '.', testMatch: '**/*.spec.ts', outputDir: '../dist/samples-results' },
  webServer: {
    ...(shell.webServer as { url: string; reuseExistingServer: boolean }),
    command: `${make} && npx vite build --mode test --config packages/editor/vite.config.ts && npx vite preview --mode test --config packages/editor/vite.config.ts`,
    cwd: '../..',
    env: { KNOCKABOUT_SAMPLES: games.map((game) => `examples/${game}/dist/${game}.knock`).join(':') },
    timeout: 240_000,
  },
})
