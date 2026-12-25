// The Rulebook with a small stand-in for the shell. `?project=` moth, bare, beach, yard, many or few; `?dark`; `?play`;
// `?locked`. Tests reach the project through `window.page`.
import { type ProjectDoc, type Rule, validate } from '@knockabout/model'
import type { TraceStep } from '@knockabout/runtime'
import { type ReactNode, StrictMode, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import {
  createMarks,
  RULEBOOK_COMMANDS,
  Rulebook,
  type SpeechPreview,
  type StageQuestion,
} from '../../../packages/editor/src/rulebook/index.ts'
import {
  BenchProvider,
  Button,
  isTyping,
  keyName,
  type OpenBench,
  Portrait,
  type Shortcut,
  ShortcutContext,
  type ShortcutRegistry,
} from '../../../packages/editor/src/shell/ui/index.ts'
import '../../../packages/editor/src/shell/ui/tokens.css'
import '../../../packages/editor/src/shell/ui/controls.css'
import './page.css'
import { type Command, createBench } from '../../../packages/editor/src/state/index.ts'
import room from '../../../packages/model/fixtures/flat-room.json'
import yard from '../../../packages/model/fixtures/iso-yard.json'
import moth from '../../../packages/model/fixtures/tiny-moth-supper.json'
import { act, beach, rule, when } from '../../../packages/model/src/testing.ts'
import { pictures } from './pictures.ts'

const query = new URLSearchParams(location.search)
document.documentElement.dataset.theme = query.has('dark') ? 'dark' : 'light'

function beachRules(): Rule[] {
  const [bubble, crab, gull] = [{ ref: 't_bubble' }, { ref: 't_crab' }, { ref: 't_gull' }]
  return [
    rule(
      'r_pop',
      [when('x_1', 'copy.touches', { a: bubble, b: crab })],
      [
        act('x_2', 'copy.remove', { who: crab }),
        act('x_3', 'value.add', { value: { value: 'v_score' }, amount: 10 }),
      ],
    ),
    rule(
      'r_tide',
      [when('x_4', 'value.compare', { left: { f: '[v_tide]' }, op: '>=', right: 100 })],
      [act('x_5', 'scene.restart')],
    ),
    rule(
      'r_gull',
      [when('x_6', 'copy.isNear', { a: gull, b: bubble })],
      [act('x_7', 'copy.launchTowards', { who: gull, target: bubble })],
    ),
  ]
}
/** 200 rules in eight sections, or fewer, no two of them the same. */
function many(count: number): ProjectDoc {
  const doc = beach()
  const things = doc.things.map(({ id }) => ({ ref: id }))
  const items = Array.from({ length: Math.ceil(count / 25) }, (_, s) => ({
    kind: 'section' as const,
    id: `r_part${s}`,
    name: `Part ${s + 1}`,
    items: Array.from({ length: Math.min(25, count - s * 25) }, (_, i) => {
      const n = s * 25 + i
      const [a, b] = [things[n % 5], things[(n + 1 + (n % 3)) % 5]] as [{ ref: string }, { ref: string }]
      const id = `m${n}`
      return rule(
        `r_${id}`,
        [
          { id: `x_${id}a`, test: 'copy.touches', with: { a, b } },
          { id: `x_${id}b`, test: 'value.compare', with: { left: { f: '[v_score]' }, op: '>=', right: n } },
        ],
        [
          { id: `x_${id}c`, act: 'copy.remove', with: { who: b } },
          { id: `x_${id}d`, act: 'value.add', with: { value: { value: 'v_score' }, amount: n } },
        ],
      )
    }),
  }))
  return { ...doc, scenes: doc.scenes.map((scene) => ({ ...scene, rules: { items } })) }
}
const PROJECTS: Record<string, () => unknown> = {
  moth: () => moth,
  bare: () => ({
    ...moth,
    sharedRules: { items: [] },
    scenes: moth.scenes.map((scene) => ({ ...scene, rules: { items: [] } })),
  }),
  /** A game that someone has just begun. */
  empty: () => ({
    ...moth,
    ...{ things: [], groups: [], values: [], assets: [], sharedRules: { items: [] } },
    scenes: moth.scenes.map((scene) => ({ ...scene, copies: [], values: [], rules: { items: [] } })),
  }),
  beach: () => beach(beachRules()),
  /** A text that is written once, and a Score that goes on changing. */
  sign: () => {
    const doc = beach(beachRules())
    const [bubble] = doc.things
    const text = { content: '', size: 20, colour: '#000000', align: 'left', width: 90, height: 30 }
    const write = act('x_write', 'text.set', { who: { ref: 't_sign' }, text: { f: '"Score " & [v_score]' } })
    const zero = act('x_zero', 'value.set', { value: { value: 'v_score' }, to: 0 })
    const first = rule('r_first', [when('x_begin', 'scene.starts')], [zero, write])
    return {
      ...doc,
      things: [
        ...doc.things,
        { ...bubble, id: 't_sign', name: 'Sign', kind: 'text', text, looks: [], values: [] },
      ],
      scenes: doc.scenes.map((scene) => ({ ...scene, rules: { items: [first, ...scene.rules.items] } })),
    }
  },
  /** The Crab is gone before the second rule asks. */
  late: () => {
    const hits = (id: string) => when(id, 'copy.touches', { a: { ref: 't_bubble' }, b: { ref: 't_crab' } })
    return beach([
      rule('r_first', [hits('x_1')], [act('x_2', 'copy.remove', { who: { ref: 't_crab' } })]),
      rule('r_late', [hits('x_3')], [act('x_4', 'game.end', { result: 'lost' })]),
    ])
  },
  room: () => room,
  /** Two scenes, shared rules in parts, and more Things than fit in a row. */
  large: () => {
    const doc = beach(beachRules())
    const [scene] = doc.scenes as [ProjectDoc['scenes'][0]]
    const again = (row: Rule, id: string): Rule => ({
      ...row,
      id: `r_${id}`,
      when: row.when.map((each, i) => ({ ...each, id: `x_${id}w${i}` })),
      do: row.do.map((each, i) => ({ ...each, id: `x_${id}d${i}` })),
    })
    const [pop, tide, near] = beachRules() as [Rule, Rule, Rule]
    const extra = Array.from({ length: 30 }, (_, i) => ({
      ...(doc.things[0] as ProjectDoc['things'][0]),
      id: `t_more${i}`,
      name: `Bolt ${i + 1}`,
    }))
    return {
      ...doc,
      things: [...extra, ...doc.things],
      sharedRules: {
        items: [
          { kind: 'note', id: 'r_note', text: 'Every scene has these' },
          { kind: 'section', id: 'r_part', name: 'The gull', items: [again(near, 's1'), again(pop, 's2')] },
          { kind: 'section', id: 'r_rest', name: 'The rest', items: [again(tide, 's3')] },
        ],
      },
      scenes: [
        scene,
        { ...scene, id: 's_cave', name: 'Cave', copies: [], rules: { items: [again(near, 'c1')] } },
      ],
    }
  },
  /** The first scene has no rules of its own, but three shared ones; the second leaves those out. */
  shared: () => {
    const doc = (PROJECTS.large as () => ProjectDoc)()
    const scenes = doc.scenes.map((scene, i) => ({ ...scene, rules: { items: [] }, useSharedRules: i === 0 }))
    return { ...doc, scenes }
  },
  yard: () => yard,
  many: () => many(200),
  few: () => many(20),
}
const start = PROJECTS[query.get('project') ?? 'moth']?.() ?? moth
const opened = validate(start)
if (!opened.ok) throw new Error(JSON.stringify(opened.findings))

/** Adds and deletes Things, as the Things strip does. */
const setThings: Command<{ things: ProjectDoc['things'] }> = {
  id: 'things.page',
  label: () => 'change the Things',
  run: (project, { things }) => ({
    ...project,
    things,
    scenes: project.scenes.map((scene) => ({
      ...scene,
      copies: scene.copies.filter(({ thing }) => things.some(({ id }) => id === thing)),
    })),
  }),
}
const bench = createBench({
  project: opened.project,
  commands: { rulebook: RULEBOOK_COMMANDS, things: [setThings] },
})
if (query.has('locked')) bench.project.setReadOnly(true)
let seed = 7
const random = () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}

const adders: (() => readonly Shortcut[])[] = []
const registry: ShortcutRegistry = {
  add(_, list) {
    adders.push(list)
    return () => void adders.splice(adders.indexOf(list), 1)
  },
  forPane: () => adders.flatMap((list) => list()),
}
document.addEventListener('keydown', (event) => {
  const keys = keyName(event)
  if (keys === 'mod+z' && !isTyping(event.target)) {
    const place = bench.project.undo()
    if (place) event.preventDefault()
    return
  }
  const isHere = (event.target as Element).closest?.('[data-pane="rulebook"]')
  if (!isHere || (isTyping(event.target) && keys !== 'esc')) return
  const found = registry.forPane('rulebook').findLast((each) => each.keys === keys)
  if (found && found.run(event) !== false) event.preventDefault()
})

const marks = createMarks(() => {
  const { committed, checked } = bench.project.get()
  return { project: committed, index: checked.index, book: bench.view.get().scene, ground: 'flat' }
})
/** What a game would send: a few rules, some firing now, one that did not and why. */
function samplePlay(step: number, scene?: string): TraceStep[] {
  const { scenes, sharedRules } = bench.project.get().committed
  const at = scenes.find(({ id }) => id === scene) ?? scenes[0]
  const rules = [...(scene ? sharedRules.items : []), ...(at?.rules.items ?? [])].flatMap((row) =>
    row.kind === 'section' ? row.items : [row],
  )
  const entries = rules.flatMap((row, i) => {
    if (row.kind !== 'rule') return []
    const first = row.when[0]
    return {
      rule: row.id,
      fired: i % 2 === step % 2,
      picked: [],
      failed:
        first && 'test' in first
          ? {
              step: first.id,
              values: first.test === 'value.compare' ? { left: 40, right: 100 } : {},
              count: 0,
            }
          : null,
      // Every tenth step, the first action found nobody.
      ...(step % 10 === 0 && row.do[0]
        ? { nobody: [{ step: row.do[0].id, who: 't_crab', why: 'none' as const }] }
        : {}),
    }
  })
  return [{ step, scene: at?.id ?? '', rules: entries }]
}

declare global {
  interface Window {
    page: {
      bench: typeof bench
      project(): ProjectDoc
      log: string[]
      speech: SpeechPreview | null
      /** With a scene: the game is there, and has run every other rule of it and of the shared ones. */
      play(step: number, scene?: string): void
      phase(phase: 'playing' | 'paused' | 'rewound' | null): void
      about(id: string, ask: number): void
      hide(on: boolean): void
      addThing(id: string): void
      dropThing(id: string): void
    }
  }
}
window.page = {
  about() {},
  hide() {},
  addThing(id) {
    const { things } = bench.project.get().committed
    const more = ([...beach().things, ...moth.things] as ProjectDoc['things']).filter(
      (each) => each.id === id,
    )
    bench.project.run(setThings, { things: [...things, ...more] })
  },
  dropThing(id) {
    const { things } = bench.project.get().committed
    bench.project.run(setThings, { things: things.filter((each) => each.id !== id) })
  },
  bench,
  project: () => bench.project.get().committed,
  log: [],
  speech: null,
  play: (step, scene) => marks.add(samplePlay(step, scene)),
  phase: (phase) => marks.setPhase(phase),
}

function Page({ children }: { children?: ReactNode }) {
  const [question, setQuestion] = useState<StageQuestion | null>(null)
  const [said, setSaid] = useState('')
  const [about, setAbout] = useState<{ id: string; ask: number } | null>(null)
  const [isHidden, setHidden] = useState(false)
  useEffect(() => {
    window.page.about = (id, ask) => setAbout({ id, ask })
    window.page.hide = setHidden
  }, [])
  const [told, setTold] = useState<ReactNode>(null)
  const { undo, redo } = useSyncExternalStore(bench.project.subscribe, bench.project.get)
  const things = useSyncExternalStore(bench.project.subscribe, () => bench.project.get().committed.things)
  const open = useMemo(
    (): OpenBench => ({
      bench,
      session: null,
      pictures,
      announce: setSaid,
      tell: setTold,
      goTo: (place) =>
        bench.view.set({
          ...(place.scene ? { scene: place.scene } : {}),
          ...(place.selection ? { selection: place.selection } : {}),
        }),
      focusPane: () => {},
    }),
    [],
  )
  const back = (way: 'undo' | 'redo') => () => {
    const place = bench.project[way]()
    if (place) open.goTo(place)
  }
  const props = useMemo(
    () => ({
      ...(query.has('alone') ? {} : { newThing: () => void window.page.log.push('new Thing') }),
      ...(query.has('alone')
        ? {}
        : { onThing: (id: string, trait: string) => void window.page.log.push(`${trait} of ${id}`) }),
      ...(query.has('alone') ? {} : { onValue: (id: string) => void window.page.log.push(`value ${id}`) }),
      askStage: setQuestion,
      previewJuice: (juice: unknown, on: unknown) =>
        void window.page.log.push(`juice ${JSON.stringify(juice)} on ${JSON.stringify(on)}`),
      previewSpeech: (speech: SpeechPreview | null) => {
        window.page.speech = speech
      },
      play: marks,
      random,
    }),
    [],
  )
  return (
    <ShortcutContext.Provider value={registry}>
      <BenchProvider value={open}>
        <div className="bench">
          <div className="top">
            <Button onPress={back('undo')} isDisabled={undo === null}>
              Undo{undo ? `: ${undo}` : ''}
            </Button>
            <Button onPress={back('redo')} isDisabled={redo === null}>
              Redo{redo ? `: ${redo}` : ''}
            </Button>
            <output className="quiet">{said}</output>
          </div>
          <main className={`stage${question ? ' asking' : ''}`} aria-label="Stage">
            <p>{question?.words}</p>
            <p className="told">{told}</p>
            {things.map((thing) => (
              <button
                key={thing.id}
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => question?.kind === 'thing' && question.choose(thing.id)}
              >
                <Portrait thing={thing} size={64} />
                {thing.name}
              </button>
            ))}
            {question?.kind === 'point' && (
              <button type="button" onClick={() => question.choose({ x: 120, y: 80 })}>
                The place 120, 80
              </button>
            )}
          </main>
          <div className="side">{!isHidden && <Rulebook {...props} showAbout={about} />}</div>
        </div>
        {children}
      </BenchProvider>
    </ShortcutContext.Provider>
  )
}
if (query.has('play')) {
  marks.setPhase('playing')
  marks.add(samplePlay(1))
  marks.add(samplePlay(200))
}
createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <Page />
  </StrictMode>,
)
