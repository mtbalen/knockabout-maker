// Makes the game: node examples/the-ninth-loaf/make.ts. See ../shared/make.ts for what it writes, and where.
import { makeGame } from '../shared/make.ts'
import { makeProject, pack } from './project.ts'

await makeGame(import.meta.dirname, 'The Ninth Loaf', makeProject(), pack.files)
