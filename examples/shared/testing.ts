// For the tests of the small games: the real engine without pictures, and hands that steer.
import { type ProjectDoc, validate } from '@knockabout/model'
import { type CopyInfo, createRuntime, type EndInfo } from '@knockabout/runtime'

type Point = { x: number; y: number }
/** Starts it as Play does. Anything that the engine complains of is an error. */
export async function play(
  project: ProjectDoc,
  {
    seed = 1,
    sceneId,
    saved = {},
  }: { seed?: number; sceneId?: string; saved?: Record<string, number | string | boolean> } = {},
) {
  const runtime = createRuntime({ headless: true })
  const loaded = await runtime.load(project, { get: async () => new Blob() })
  if (!loaded.ok) throw new Error(JSON.stringify(loaded))
  runtime.on('diagnostic', (diagnostic) => {
    throw new Error(JSON.stringify(diagnostic))
  })
  let end: EndInfo | null = null
  runtime.on('ended', (info) => {
    end = info
  })
  const bit = new Map(project.controls.map(({ id }, i) => [id, 1 << i]))
  const bits = (names: readonly string[]) =>
    names.reduce((all, name) => {
      const one = bit.get(name)
      if (one === undefined) throw new Error(`There is no control ${name}.`)
      return all | one
    }, 0)
  let held = 0
  runtime.trace({ level: 'rules' })
  runtime.start({ seed, saved, ...(sceneId === undefined ? {} : { sceneId }) })
  runtime.step(1)

  const all = (thing: string): CopyInfo[] => [...runtime.inspect({ things: [thing] }).copies]
  const one = (thing: string): CopyInfo => {
    const [first] = all(thing)
    if (!first) throw new Error(`There is no ${thing}.`)
    return first
  }
  return {
    runtime,
    all,
    one,
    end: () => end,
    scene: () => runtime.inspect().scene,
    values: () => runtime.inspect().projectValues,
    /** Whether this rule has done something in the last ten seconds. */
    ran: (rule: string) =>
      runtime.readTrace(0).some(({ rules }) => rules.some((entry) => entry.rule === rule && entry.fired)),
    /** Holds these controls, and only these, for so many steps. */
    hold(names: readonly string[], steps = 1) {
      const now = bits(names)
      runtime.step(1, { held: now, pressed: now & ~held })
      held = now
      if (steps > 1) runtime.step(steps - 1, { held: now, pressed: 0 })
    },
    /** Presses the pointer there and lets it go. */
    click({ x, y }: Point) {
      for (const state of ['down', 'up'] as const)
        runtime.step(1, { pointers: [{ id: 1, state, x: x * 16, y: y * 16 }] })
      runtime.step(2)
    },
    /** The controls that lead from one place to another. */
    towards(
      from: Point,
      to: Point,
      [left, right, up, down]: readonly [string, string, string, string],
      near = 3,
    ) {
      const [dx, dy] = [to.x - from.x, to.y - from.y]
      return [
        ...(dx < -near ? [left] : dx > near ? [right] : []),
        ...(dy < -near ? [up] : dy > near ? [down] : []),
      ]
    },
  }
}
export type Game = Awaited<ReturnType<typeof play>>
export const nearest = <T extends Point>(from: Point, places: readonly T[]): T | undefined =>
  [...places].sort(
    (a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y),
  )[0]
export const findings = (project: ProjectDoc) => validate(JSON.parse(JSON.stringify(project))).findings
/** Every rule, those inside other rules too, as the card on Home counts them and the Rulebook shows them. */
export function rulesOf(project: ProjectDoc) {
  type Row = ProjectDoc['sharedRules']['items'][number]
  const flat = (rows: readonly Row[]): Extract<Row, { kind: 'rule' }>[] =>
    rows.flatMap((row) =>
      row.kind === 'section' ? flat(row.items) : row.kind === 'rule' ? [row, ...flat(row.rules ?? [])] : [],
    )
  return [project.sharedRules, ...project.scenes.map(({ rules }) => rules)].flatMap(({ items }) =>
    flat(items),
  )
}
