// Does anything lie over the one with the ball? Every text, panel and number on the picture, at every step from the
// snap to the whistle and a little after it, against the one who has the ball. On a phone the stick and the two buttons
// lie over the picture too.
import type { ProjectDoc } from '@knockabout/model'
import type { Runtime } from '@knockabout/runtime'

/** What a Copy is like in the state of a running game: more than inspect() tells. Only for tests. */
interface Copy {
  thing: string
  layer: string
  x: number
  y: number
  size: number
  opacity: number
  visible: boolean
  look: string | null
  shownText: string | null
  values: Record<string, unknown>
}
interface State {
  step: number
  copies: Copy[]
  projectValues: Record<string, unknown>
  camera: { x: number; y: number; zoom?: number }
}

interface Box {
  what: string
  x0: number
  y0: number
  x1: number
  y1: number
}
const [WIDE, HIGH] = [640, 360]
const LIVE = new Set(['back', 'air', 'run', 'return', 'loose'])
/** What belongs to the one with the ball, or lies on the grass under everybody. */
const THEIRS = /^t_(pointer|ring|ring_ball|ball|ball_shadow|landing|focus|flag|marker|gap|scrape)$/
/** On a phone of 844 by 390: the stick at rest, B and A, in the pixels of the game. */
const [SCALE, LEFT] = [390 / HIGH, (844 - (390 / HIGH) * WIDE) / 2]
export const THUMBS: Box[] = (
  [
    ['the stick', 72, 318, 56],
    ['button B', 712, 340, 34],
    ['button A', 794, 340, 34],
  ] as const
).map(([what, x, y, r]) => ({
  ...{ what, x0: (x - r - LEFT) / SCALE, x1: (x + r - LEFT) / SCALE },
  ...{ y0: (y - r) / SCALE, y1: (y + r) / SCALE },
}))

export function watchClear(project: ProjectDoc) {
  const things = new Map(project.things.map((one) => [one.id, one]))
  const fixed = new Set(
    project.scenes.flatMap(({ layers }) => layers.filter((layer) => layer.fixed).map(({ id }) => id)),
  )
  const found: Record<string, number> = {}
  const seen: { step: number; what: string }[] = []
  let since = 0
  return {
    found,
    seen,
    step(runtime: Runtime) {
      const v = runtime.inspect({ things: [] }).projectValues
      const phase = String(v.v_phase)
      since = phase === 'over' ? since + 1 : 0
      const live = LIVE.has(phase)
      if (!live && !(phase === 'over' && since < 90)) return
      const now = (runtime.snapshot() as unknown as { state: State }).state
      const zoom = (now.camera.zoom ?? 100) / 100
      const onPicture = (x: number, y: number) => ({
        x: (x - now.camera.x) * zoom + WIDE / 2,
        y: (y - now.camera.y) * zoom + HIGH / 2,
      })
      // In the air nobody has it. Then our own passer counts; theirs is on the way out of the picture, and you look
      // where the ball comes down.
      const taken = phase === 'return' || (phase === 'over' && Boolean(v.v_taken))
      const slot = Number(taken ? v.v_thief : phase === 'air' ? 0 : v.v_carrier)
      const one = now.copies.find(({ values }) => values.v_p_slot === slot && 'v_p_tag' in values === !taken)
      if (!one || (phase === 'air' && v.v_side === 'defence')) return
      // Nobody caught it: then nobody has it, and the picture stays where it came down.
      if (phase === 'over' && v.v_incomplete && !taken) return
      const at = onPicture(one.x, one.y)
      const who = { x0: at.x - 10 * zoom, x1: at.x + 10 * zoom, y0: at.y - 26 * zoom, y1: at.y + 3 * zoom }
      const boxes: Box[] = []
      for (const copy of now.copies) {
        const thing = things.get(copy.thing)!
        if (!copy.visible || THEIRS.test(copy.thing) || 'v_p_slot' in copy.values) continue
        if (copy.opacity === 0) continue
        const still = fixed.has(copy.layer)
        const size = (copy.size / 100) * (still ? 1 : zoom)
        const { x, y } = still ? copy : onPicture(copy.x, copy.y)
        if (thing.text && thing.kind === 'text') {
          const { width, height, align } = thing.text
          const words = copy.shownText ?? ''
          if (words === '') continue
          // A letter is about half as wide as the text is high.
          const long = Math.min(width, words.length * thing.text.size * 0.55) * size
          const from = align === 'left' ? x - (width / 2) * size : x - long / 2
          boxes.push({
            ...{ what: `${copy.thing}: ${words}`, x0: from, x1: from + long },
            ...{ y0: y - (height / 2) * size, y1: y + (height / 2) * size },
          })
        } else if (still || copy.thing.startsWith('t_tag_')) {
          const look = thing.looks.find(({ id }) => id === copy.look) ?? thing.looks[0]
          const facing = look?.facings[0]
          if (!look || !facing || !('frames' in facing)) continue
          const { w, h } = facing.frames[0]!
          const [x0, y0] = [x - look.anchor.x * size, y - look.anchor.y * size]
          boxes.push({
            ...{ what: copy.thing, x0, y0 },
            ...{ x1: x0 + (w / (look.density ?? 1)) * size, y1: y0 + (h / (look.density ?? 1)) * size },
          })
        }
      }
      for (const box of live ? [...boxes, ...THUMBS] : boxes) {
        // The picture ends at the strip with the keys. Whoever has thrown and is left behind goes out of it there.
        if (phase === 'air' && /^t_(foot|cap)/.test(box.what)) continue
        const [across, down] = [
          Math.min(box.x1, who.x1) - Math.max(box.x0, who.x0),
          Math.min(box.y1, who.y1) - Math.max(box.y0, who.y0),
        ]
        // A touch at the edge covers nothing.
        if (across <= 2 || down <= 2) continue
        const what = `${live ? phase : 'after'}: ${box.what}`
        found[what] = (found[what] ?? 0) + 1
        seen.push({ step: now.step, what })
      }
    },
  }
}
