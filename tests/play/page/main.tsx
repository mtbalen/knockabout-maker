// The Play pane with a small stand-in for the shell. `?project=` one of PROJECTS; `?hostile=` a page in place of the
// player. Tests reach the bench through `window.page`.

import { HOSTILE } from 'virtual:hostile'
import { type RuleId, validate } from '@knockabout/model'
import type { TraceStep } from '@knockabout/runtime'
import { StrictMode, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createPlayLink, type Marks, Play } from '../../../packages/editor/src/play/index.ts'
import { BenchProvider, Button, type OpenBench } from '../../../packages/editor/src/shell/ui/index.ts'
import '../../../packages/editor/src/shell/ui/tokens.css'
import '../../../packages/editor/src/shell/ui/controls.css'
import './page.css'
import type { ProjectDoc } from '@knockabout/model'
import { type AnyCommand, type Command, createBench } from '../../../packages/editor/src/state/index.ts'
import { PROJECTS, pictureOf } from './projects.ts'

const query = new URLSearchParams(location.search)
const opened = validate(PROJECTS[query.get('project') ?? 'moth']?.())
if (!opened.ok) throw new Error(JSON.stringify(opened.findings))
const replace: Command<{ project: ProjectDoc }> = {
  id: 'play.replace',
  label: () => 'change something',
  run: (_, { project }) => project,
}
const bench = createBench({ project: opened.project, commands: { play: [replace] as AnyCommand[] } })

const steps: TraceStep[] = []
const phases: (string | null)[] = []
let asked: RuleId | null = null
const marks: Marks = {
  phase: () => null,
  asked: () => asked,
  ask(rule) {
    asked = rule
  },
  add: (more) => void steps.push(...more),
  setPhase: (phase) => void phases.push(phase),
  clear() {
    steps.length = 0
  },
}
const written: unknown[] = []
const link = createPlayLink(bench, marks, {
  read: async () => ({}),
  write: async (values) => void written.push(values),
})
const page = {
  bench,
  link,
  steps,
  phases,
  written,
  project: () => bench.project.get().committed,
  edit: (project: ProjectDoc) => bench.project.run(replace, { project }),
  /** The longest time that the page could do nothing since the last call. */
  stall: () => {
    const most = longest
    longest = 0
    return most
  },
}
export type TestPage = typeof page
declare global {
  interface Window {
    page: TestPage
  }
}
window.page = page
let longest = 0
let last = performance.now()
setInterval(() => {
  const now = performance.now()
  longest = Math.max(longest, now - last)
  last = now
}, 10)

const hostile = HOSTILE[query.get('hostile') ?? '']
function Page() {
  const [playing, setPlaying] = useState(false)
  const open = useMemo(
    (): OpenBench => ({
      ...{ bench, session: null, announce() {}, tell() {}, goTo: (place) => bench.view.set(place) },
      pictures: {
        blob: (asset) => pictureOf(asset, bench.project.get().committed),
        ...{ portrait: () => null, subscribe: () => () => {}, version: () => 0, destroy() {} },
      },
      focusPane: (pane) => requestAnimationFrame(() => document.getElementById(pane)?.focus()),
    }),
    [],
  )
  return (
    <BenchProvider value={open}>
      <div className="page">
        <header>
          <Button look="play" onPress={() => setPlaying(!playing)}>
            {playing ? 'End' : 'Play'}
          </Button>
          <input aria-label="Title" />
        </header>
        <main>
          {playing ? (
            <Play
              link={link}
              onStop={() => setPlaying(false)}
              {...(hostile === undefined ? {} : { player: hostile })}
            />
          ) : (
            <section id="stage" tabIndex={-1} aria-label="Stage" />
          )}
        </main>
      </div>
    </BenchProvider>
  )
}
createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <Page />
  </StrictMode>,
)
