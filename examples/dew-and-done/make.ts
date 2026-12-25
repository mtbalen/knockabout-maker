// Makes the game: node examples/dew-and-done/make.ts. See ../shared/make.ts for what it writes, and where.
import { makeGame } from '../shared/make.ts'
import { makeProject, pack } from './project.ts'

await makeGame(import.meta.dirname, 'Dew & Done', makeProject(), pack.files)
