// The Stage answers the Rulebook: "Click the Thing you mean", a place or a direction. It also outlines what a rule names,
// and previews its juice and talk. Spec 04 sections 4.3, 4.8 and 4.9. No React here.
import type { CopyPlacement, Id, Juice, ProjectDoc, Scene, ThingId, ThingRef } from '@knockabout/model'
import type { PickHit } from '@knockabout/runtime'
import { type GroundPoint, type ScreenPoint, toScreen } from '@knockabout/runtime/view'
import type { SpeechPreview, StageQuestion } from '../rulebook/index.ts'
import { createLocal, type Local } from '../shell/ui/local.ts'
import type { Bench } from '../state/index.ts'
import { fromPane, isGround, onLayer, toPane } from './geometry.ts'
import type { Hand } from './hand.ts'
import { toGrid } from './snap.ts'
import type { Tools } from './tools.ts'
import { readingOrder, shortNumber, type Way } from './words.ts'

export interface Pointing {
  question: StageQuestion | null
  /** Esc on the Stage puts the question aside. The gap is still open, so it can be taken up again. */
  aside: StageQuestion | null
  /** What a click or Enter would choose. */
  thing: ThingId | null
  point: GroundPoint | null
  turn: number | null
  /** What the Rulebook wants outlined. */
  out: readonly Id[]
  speech: SpeechPreview | null
  juice: { juice: Juice; on: ThingRef | null } | null
  /** Goes up each time the maker comes from the Rulebook to answer with keys. */
  byKeys: number
}
const NOTHING = { thing: null, point: null, turn: null }
const FIRST: Pointing = {
  question: null,
  aside: null,
  ...NOTHING,
  out: [],
  speech: null,
  juice: null,
  byKeys: 0,
}
export const pointing = createLocal<Pointing>(FIRST)

/** The field that asked. Focus goes back to it. */
let asker: HTMLElement | null = null
const onStage = (element: Element | null) => Boolean(element?.closest('[data-pane="stage"]'))

/** What the shell gives to the Rulebook. */
export const forRulebook = {
  askStage(question: StageQuestion | null) {
    const now = pointing.get()
    if (question === null) return pointing.set({ question: null, aside: null, ...NOTHING })
    const at = document.activeElement
    if (at instanceof HTMLElement && at !== document.body && !onStage(at)) asker = at
    // A direction is asked again with each change of its number: what is pointed at stays.
    const same = now.question?.kind === question.kind
    pointing.set({ question, aside: null, ...(same ? {} : NOTHING) })
  },
  pointOut: (out: readonly Id[]) => pointing.set({ out }),
  previewJuice: (juice: Juice, on: ThingRef | null) => pointing.set({ juice: { juice, on } }),
  previewSpeech: (speech: SpeechPreview | null) => pointing.set({ speech }),
}
export const resetPointing = () => {
  asker = null
  pointing.set(FIRST)
}

/** A Thing is wanted in hand after the rule asked: the next click places it. The gap stays open. */
export function putAside(): void {
  const { question } = pointing.get()
  if (question) pointing.set({ question: null, aside: question, ...NOTHING })
}

/** The Things that are meant: a Group means its members. */
export function thingsOf(project: ProjectDoc, ids: readonly Id[]): ReadonlySet<Id> {
  return new Set(ids.flatMap((id) => project.groups.find((group) => group.id === id)?.things ?? [id]))
}
/** "Click the Thing you mean" has no answer in an empty scene. There, a click places what is in hand. */
export const canAnswer = (question: StageQuestion | null, scene: Scene): boolean =>
  question !== null && (question.kind !== 'thing' || scene.copies.length > 0)
/** The Copy that stands for a Thing or Group: the first one in the scene. */
export function firstCopy(project: ProjectDoc, scene: Scene, id: Id | null): CopyPlacement | undefined {
  if (id === null) return undefined
  const things = thingsOf(project, [id])
  return scene.copies.find(({ thing }) => things.has(thing))
}
const STEP = 15
export const angleTo = (from: GroundPoint, to: GroundPoint, fine: boolean): number => {
  const turn = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI
  const near = fine ? Math.round(turn) : Math.round(turn / STEP) * STEP
  return ((near % 360) + 360) % 360
}

export interface PointerOptions {
  bench: Bench
  hand: Hand
  tools: Local<Tools>
  pick(at: ScreenPoint): PickHit[]
  announce(words: string): void
  /** When a choice has left focus on the Stage. */
  goBack(): void
}
export type Pointer = ReturnType<typeof createPointer>
export function createPointer({ bench, hand, tools, pick, announce, goBack }: PointerOptions) {
  const doc = () => bench.project.get().project
  /** Places in rules are on the ground, even while a layer of the screen is chosen. */
  const plane = () => {
    const now = hand.layer()
    return isGround(now) ? now : (hand.scene().layers.find(isGround) ?? now)
  }
  const ground = (at: ScreenPoint): GroundPoint =>
    onLayer(doc(), hand.scene(), plane(), fromPane(at, hand.camera(), hand.state.get().size), 0)
  const middle = () => {
    const { width, height } = hand.state.get().size
    return ground({ x: width / 2, y: height / 2 })
  }
  const step = () => {
    const { view } = hand.scene()
    const { parts } = tools.get()
    const down = view.kind === 'flat' ? view.tile.height : view.tile.width
    return { x: view.tile.width / parts, y: down / parts }
  }
  const snapped = (p: GroundPoint, fine: boolean): GroundPoint =>
    fine || !tools.get().snap
      ? { x: Math.round(p.x) || 0, y: Math.round(p.y) || 0 }
      : { x: toGrid(p.x, step().x), y: toGrid(p.y, step().y) }
  /** Where the arrow of a direction starts. */
  const origin = (): GroundPoint => {
    const { question } = pointing.get()
    const from = question?.kind === 'direction' ? question.from : null
    return firstCopy(doc(), hand.scene(), from) ?? middle()
  }
  const nameOf = (id: Id) => doc().things.find((thing) => thing.id === id)?.name ?? 'Missing'

  function choose() {
    const { question, thing, point, turn } = pointing.get()
    if (!question) return
    if (question.kind === 'thing') {
      if (thing === null) return announce('There is nothing there. Click a Thing.')
      question.choose(thing)
    } else if (question.kind === 'point') {
      if (point) question.choose(point)
    } else if (turn !== null) question.choose(turn)
    // The Rulebook moves focus to its next gap by itself. If it did not, focus must not stay here.
    requestAnimationFrame(() => {
      if (!onStage(document.activeElement) && document.activeElement !== document.body) return
      if (asker?.isConnected) asker.focus()
      else goBack()
    })
  }
  const it = {
    asks: () => canAnswer(pointing.get().question, hand.scene()),
    origin,
    move(at: ScreenPoint, fine: boolean) {
      const { question } = pointing.get()
      if (question?.kind === 'thing') {
        const hit = pick(at).find((each) => each.kind === 'copy')
        const placement = hit?.kind === 'copy' ? hit.placement : undefined
        const copy = hand.scene().copies.find(({ id }) => id === placement)
        pointing.set({ thing: copy?.thing ?? null })
      } else if (question?.kind === 'point') pointing.set({ point: snapped(ground(at), fine) })
      else if (question) pointing.set({ turn: angleTo(origin(), ground(at), fine) })
    },
    down(at: ScreenPoint, fine: boolean) {
      it.move(at, fine)
      choose()
    },
    leave: () => pointing.set(NOTHING),
    enter: choose,
    /** The question by keyboard: what the arrows and Enter do. */
    start() {
      const { question, aside } = pointing.get()
      const asked = question ?? aside
      if (!asked) return
      pointing.set({ question: asked, aside: null })
      const how =
        asked.kind === 'thing'
          ? 'Arrows go from Thing to Thing.'
          : asked.kind === 'point'
            ? 'Arrows move by a step of the grid, with Shift by 1.'
            : `Arrows turn by ${STEP} degrees, with Shift by 1.`
      if (asked.kind === 'point') pointing.set({ point: snapped(middle(), false) })
      if (asked.kind === 'direction') pointing.set({ turn: asked.degrees })
      announce(`${asked.words}. ${how} Enter chooses, Esc goes back.`)
    },
    arrow(way: Way, fine: boolean) {
      const { question, thing, point, turn } = pointing.get()
      if (!question) return
      const on = way === 'right' || way === 'down' ? 1 : -1
      if (question.kind === 'thing') {
        const things = [...new Set(readingOrder(hand.scene().copies).map((copy) => copy.thing))]
        if (things.length === 0) return announce('There is nothing on this scene yet')
        const now = thing === null ? -1 : things.indexOf(thing)
        const next =
          things[now < 0 ? (on === 1 ? 0 : things.length - 1) : (now + on + things.length) % things.length]
        if (next === undefined) return
        pointing.set({ thing: next })
        const first = firstCopy(doc(), hand.scene(), next)
        if (first) hand.reveal([first])
        announce(nameOf(next))
      } else if (question.kind === 'point') {
        const now = point ?? snapped(middle(), false)
        const { x, y } = fine ? { x: 1, y: 1 } : step()
        const next =
          way === 'left' || way === 'right'
            ? { x: now.x + on * x, y: now.y }
            : { x: now.x, y: now.y + on * y }
        pointing.set({ point: next })
        const { size } = hand.state.get()
        const seen = toPane(toScreen(hand.scene().view, next, 0), hand.camera(), size)
        if (seen.x < 0 || seen.y < 0 || seen.x > size.width || seen.y > size.height)
          hand.look({ ...hand.camera(), ...toScreen(hand.scene().view, next, 0) })
        announce(`X ${shortNumber(next.x)}, Y ${shortNumber(next.y)}`)
      } else {
        const next = ((turn ?? question.degrees) + on * (fine ? 1 : STEP) + 360) % 360
        pointing.set({ turn: next })
        announce(`${next} degrees`)
      }
    },
    takenInHand: putAside,
    /** Puts the question aside, and gives focus back to the rule. */
    escape() {
      const { question } = pointing.get()
      if (!question) return false
      pointing.set({ question: null, aside: question, ...NOTHING })
      if (asker?.isConnected) asker.focus()
      else goBack()
      return true
    },
  }
  return it
}
