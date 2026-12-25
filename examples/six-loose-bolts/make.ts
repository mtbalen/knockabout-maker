// Makes the game: `npm run room`. See ../shared/make.ts for what it writes, and where.
import { makeGame } from '../shared/make.ts'
import { makeProject, pack } from './project.ts'

await makeGame(import.meta.dirname, 'Six Loose Bolts', makeProject(), pack.files)
