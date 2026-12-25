import { join } from 'node:path'
import { gameTests } from '../../shared/browser-config.ts'

export default gameTests(join(import.meta.dirname, '..'))
