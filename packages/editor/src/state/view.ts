import type { Id, ProjectDoc, Rulebook } from '@knockabout/model'
import type { Selection, View, ViewState } from './api.ts'
import { reuse } from './same.ts'
import { createSignal } from './signal.ts'

export const NOTHING: Selection = Object.freeze({ kind: 'nothing' })

export function createView(project: ProjectDoc, first: Partial<ViewState> = {}): View {
  let state: ViewState = tidyView(project, {
    scene: project.firstScene,
    selection: NOTHING,
    layer: null,
    panes: 'both',
    sheet: null,
    thingsOpen: false,
    cameras: {},
    ...first,
  })
  const changed = createSignal<true>()
  return {
    get: () => state,
    set(change) {
      const next = reuse(state, { ...state, ...change })
      if (next === state) return
      state = next
      changed.send(true)
    },
    subscribe: (listener) => changed.add(listener),
  }
}

/** Without what the document no longer has: the selection, the scene, the layer, and cameras of old scenes. */
export function tidyView(project: ProjectDoc, view: ViewState): ViewState {
  const scene = project.scenes.find(({ id }) => id === view.scene)
  const layer = scene?.layers.some(({ id }) => id === view.layer) ? view.layer : null
  const cameras = Object.fromEntries(
    Object.entries(view.cameras).filter(([id]) => project.scenes.some((each) => each.id === id)),
  )
  return reuse(view, {
    ...view,
    scene: scene ? view.scene : project.firstScene,
    layer,
    cameras,
    selection: stillThere(project, view.selection),
  })
}

function stillThere(project: ProjectDoc, selection: Selection): Selection {
  const keep = (known: Iterable<Id>): Selection => {
    if (!('ids' in selection)) return NOTHING
    const all = new Set(known)
    const ids = selection.ids.filter((id) => all.has(id))
    return ids.length > 0 ? { ...selection, ids } : NOTHING
  }
  const idOf = ({ id }: { id: Id }) => id
  switch (selection.kind) {
    case 'nothing':
      return selection
    case 'copies':
    case 'layers': {
      const scene = project.scenes.find(({ id }) => id === selection.scene)
      return keep(scene ? scene[selection.kind].map(idOf) : [])
    }
    case 'things':
    case 'groups':
      return keep(project[selection.kind].map(idOf))
    case 'rules':
      return keep([project.sharedRules, ...project.scenes.map(({ rules }) => rules)].flatMap(rowIds))
    case 'look':
      return project.things.some(({ looks }) => looks.some(({ id }) => id === selection.id))
        ? selection
        : NOTHING
    case 'points': {
      const count = project.paths.find(({ id }) => id === selection.path)?.points.length ?? 0
      const points = selection.points.filter((point) => point < count)
      return points.length > 0 ? { ...selection, points } : NOTHING
    }
  }
}

/** Every rule, section and note of a Rulebook. */
function rowIds(book: Rulebook): Id[] {
  const out: Id[] = []
  const visit = (rows: Rulebook['items']) => {
    for (const row of rows) {
      out.push(row.id)
      if (row.kind === 'section') visit(row.items)
      if (row.kind === 'rule') visit(row.rules ?? [])
    }
  }
  visit(book.items)
  return out
}
