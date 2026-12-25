// Makes the grey box: node examples/keep-them-honest/make.ts. See ../shared/make.ts for what it writes, and where.
import { makeGame } from '../shared/make.ts'
import { files } from './parts.ts'
import { makeProject } from './project.ts'

// Both warnings are about ordinary, meant uses here: an "otherwise" inside a "for each" of another kind of Thing, and a
// Look that only one member of a Group has.
const expected = ['otherwise-whole-rule', 'look-of-one']
await makeGame(
  import.meta.dirname,
  'Keep Them Honest',
  makeProject({ hands: 'person', title: true }),
  files,
  expected,
)
