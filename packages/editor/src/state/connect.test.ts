import type { ProjectDoc } from '@knockabout/model'
import type { SessionState } from '@knockabout/store'
import { expect, it } from 'vitest'
import { beach } from '../../../model/src/testing.ts'
import { connect, createBench } from './index.ts'
import { EXAMPLES, moveCopies, renameProject } from './testing.ts'

it('autosaves each commit, undo and redo, but no preview, and stops editing when another tab takes over', () => {
  const { project } = createBench({ project: beach(), commands: EXAMPLES })
  const stored: ProjectDoc[] = []
  let mode: SessionState['mode'] = 'readOnly'
  let tell = () => {}
  const part = connect(project, {
    get: () => ({ mode }) as SessionState,
    subscribe(listener) {
      tell = listener
      return () => {
        tell = () => {}
      }
    },
    changed: (doc) => stored.push(doc),
  })
  expect(project.run(renameProject, { title: 'A' })).toBe('readOnly')
  mode = 'editing'
  tell()
  project.run(renameProject, { title: 'A' })
  const drag = project.drag(moveCopies)
  drag.preview({ scene: 's_beach', ids: ['c_1'], dx: 5, dy: 0 })
  expect(stored).toHaveLength(1)
  drag.commit()
  project.undo()
  project.redo()
  expect(stored).toHaveLength(4)
  expect(stored.at(-1)).toBe(project.get().committed)
  mode = 'readOnly'
  tell()
  expect(project.get().readOnly).toBe(true)
  mode = 'editing'
  tell()
  part()
  project.undo()
  expect(stored).toHaveLength(4)
})
