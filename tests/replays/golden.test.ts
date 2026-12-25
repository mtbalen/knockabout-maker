import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { GROUPS, playAll } from './scenarios.ts'

const played = playAll()
it.each(Object.keys(GROUPS))(
  '%s: every step has the stored hash',
  async (group) => {
    const stored = JSON.parse(readFileSync(new URL(`./golden/${group}.json`, import.meta.url), 'utf8'))
    // If you meant to change what a step does, run `npm run golden -- <group>` and say why in the commit.
    expect((await played)[group]).toEqual(stored)
  },
  60_000,
)
