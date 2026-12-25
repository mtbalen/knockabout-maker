// node tools/shelf/check.ts <set folder>... [--page out.html]
// Says what is wrong with a set of pictures, and makes a page to look at it. README.md has the layout.
import { writeFileSync } from 'node:fs'
import { pageOf } from './src/page.ts'
import { readSet } from './src/sets.ts'

const given = process.argv.slice(2)
const at = given.indexOf('--page')
const [, page] = at < 0 ? [] : given.splice(at, 2)
if (given.length === 0 || (at >= 0 && !page)) {
  console.error('node tools/shelf/check.ts <set folder>... [--page out.html]')
  process.exit(2)
}
let bad = false
for (const folder of given) {
  const { set, wrong, look } = await readSet(folder)
  for (const each of wrong) console.log(`WRONG  ${each}`)
  for (const each of look) console.log(`look   ${each}`)
  console.log(`${folder}: ${set?.items.length ?? 0} good items, ${wrong.length} wrong`)
  bad ||= wrong.length > 0
  if (page && set) {
    writeFileSync(
      given.length > 1 ? page.replace(/(\.html)?$/, `-${set.set}.html`) : page,
      pageOf(set, [...wrong, ...look]),
    )
  }
}
process.exit(bad ? 1 : 0)
