// Stores the hashes of one group of scenarios. Only when a step's result is meant to change:
//   npm run golden -- rules
// Two need a flag as well, because a change there is nearly always a mistake:
//   npm run golden -- core --change-core
//   npm run golden -- maths --change-maths
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as kmath from '../packages/runtime/src/sim/core/kmath.ts'
import { mathBits } from '../tests/replays/math-bits.ts'
import { GROUPS, playGroup } from '../tests/replays/scenarios.ts'

const MATHS = 'maths'
const GUARDED = ['core', MATHS]

/** What to store, or why not. */
export function chosen(args: readonly string[]): { group: string } | { problem: string } {
  const [group, ...flags] = args
  const names = [...Object.keys(GROUPS), MATHS]
  if (group === undefined || !names.includes(group))
    return { problem: `Name one group: npm run golden -- <${names.join(' | ')}>` }
  const wanted = GUARDED.includes(group) ? [`--change-${group}`] : []
  if (flags.join() === wanted.join()) return { group }
  if (wanted.length === 0)
    return { problem: `Store one group at a time, without flags. Not known: ${flags.join(' ')}` }
  return {
    problem: `Are you sure? These change only if you meant to alter ${group === MATHS ? 'kmath' : 'sim/core or view'}. If so: npm run golden -- ${group} ${wanted[0]}`,
  }
}

if (import.meta.main) {
  const choice = chosen(process.argv.slice(2))
  if ('problem' in choice) {
    console.error(choice.problem)
    process.exit(1)
  }
  const { group } = choice
  const file = group === MATHS ? 'math-bits' : `golden/${group}`
  const stored = group === MATHS ? mathBits(kmath) : await playGroup(group)
  const path = fileURLToPath(new URL(`../tests/replays/${file}.json`, import.meta.url))
  writeFileSync(path, JSON.stringify(stored))
  execFileSync('npx', ['biome', 'format', '--write', path])
  console.log(`Stored tests/replays/${file}.json`)
}
