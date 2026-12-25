import type { ProjectDoc } from '@knockabout/model'
import type { AnyCommand, Bench, CommandOwner, ViewState } from './api.ts'
import { createRegistry } from './commands.ts'
import { createProjectState } from './project-state.ts'
import { createView, tidyView } from './view.ts'

export interface BenchOptions {
  /** From the store, or already through `validate`. */
  project: ProjectDoc
  /** Each folder's commands, from its `index.ts`. */
  commands: Partial<Record<CommandOwner, readonly AnyCommand[]>>
  readOnly?: boolean
  view?: Partial<ViewState>
}

export function createBench(options: BenchOptions): Bench {
  const commands = createRegistry()
  for (const [owner, list] of Object.entries(options.commands)) commands.register(owner as CommandOwner, list)
  const project = createProjectState(options.project, commands, options.readOnly)
  const view = createView(options.project, options.view)
  project.onCommit(() => view.set(tidyView(project.get().committed, view.get())))
  return { commands, project, view }
}
