// Makes the game: node examples/slush-sling/make.ts. See ../shared/make.ts for what it writes, and where.
import { makeGame } from '../shared/make.ts'
import { makeProject, pack } from './project.ts'

await makeGame(import.meta.dirname, 'Slush Sling', makeProject(), pack.files)
