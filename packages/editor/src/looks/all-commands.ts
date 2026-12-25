// What the shell hands to createBench.
import type { AnyCommand } from '../state/index.ts'
import { DRAWING_COMMANDS } from './commands.ts'
import { useInstead } from './stand-in.ts'
import { walkAlways, walkOnly } from './walk-rules.ts'

export const LOOK_COMMANDS: readonly AnyCommand[] = [...DRAWING_COMMANDS, useInstead, walkOnly, walkAlways]
