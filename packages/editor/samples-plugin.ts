// The finished games of "Take one apart". KNOCKABOUT_SAMPLES names their .knock files, with a colon between them (on
// Windows a semicolon). They are too large to keep with the code, so a build without them shows none.
// What Home says of a game is read from the file itself: src/shell/sample-facts.ts.
import { readFileSync } from 'node:fs'
import { basename, delimiter } from 'node:path'
import { readKnock } from '@knockabout/format'
import type { Plugin } from 'vite'
import { factsOf, type SampleFile } from './src/shell/sample-facts.ts'

export function samplesPlugin(): Plugin {
  const files = new Map<string, Uint8Array<ArrayBuffer>>()
  return {
    name: 'knockabout-samples',
    async config() {
      const facts: SampleFile[] = []
      for (const path of (process.env.KNOCKABOUT_SAMPLES ?? '').split(delimiter).filter(Boolean)) {
        const bytes = new Uint8Array(readFileSync(path))
        const read = await readKnock(bytes)
        if (!read.ok) throw new Error(`${path} is not a project that this editor opens.`)
        const file = `samples/${basename(path)}`
        files.set(file, bytes)
        facts.push(factsOf(read.project, file, bytes.length))
      }
      return { define: { KNOCKABOUT_SAMPLES: JSON.stringify(facts) } }
    },
    generateBundle() {
      for (const [fileName, source] of files) this.emitFile({ type: 'asset', fileName, source })
    },
  }
}
