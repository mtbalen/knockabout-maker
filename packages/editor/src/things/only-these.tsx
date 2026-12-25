// "Only this one", beside whatever changes every Copy.
import type { CopyPlacement, Scene, Thing } from '@knockabout/model'
import { useDrawing } from '../looks/new-drawing.ts'
import { Button, Icon, useBench, useProject } from '../shell/ui/index.ts'
import { allOf, forgetWords, sayingIt, setApart, twinOf, type Words, wordsBefore } from './apart.ts'
import { apartWords } from './rules-about.ts'

export function useApart() {
  const { bench, tell } = useBench()
  /** Gives the new Thing. `before`: what the others said, if a change of the words was meant for these alone. */
  return (scene: string, copies: readonly string[], from: string, before?: Words): Thing | null => {
    const { project } = bench.project.get()
    const thing = project.things.find(({ id }) => id === from)
    if (!thing) return null
    const { twin, ids } = twinOf(project, thing)
    if (bench.project.run(setApart, { scene, copies, from, twin, ids, before }) !== 'changed') return null
    forgetWords()
    tell(apartWords(bench.project.get().project, thing, twin), {
      actions: [{ words: 'Undo', run: () => void bench.project.undo() }],
    })
    return twin
  }
}
const these = (copies: readonly unknown[]) => (copies.length === 1 ? 'Only this one' : 'Only these')

/** Under the words of what is chosen, if others say the same. */
export function SharedWords(props: { thing: Thing; scene: Scene; copies: readonly CopyPlacement[] }) {
  const { thing, scene, copies } = props
  const count = useProject(({ project }) => sayingIt(project, thing.id))
  const apart = useApart()
  if (copies.length === 0 || count <= copies.length) return null
  const run = () => {
    apart(
      scene.id,
      copies.map(({ id }) => id),
      thing.id,
      wordsBefore(copies[0]?.id),
    )
    // The button is gone, and what it was for is beside it.
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.details .words input')?.focus())
  }
  return (
    <div className="note offer">
      <p>This changes {allOf(count)}.</p>
      <Button small onPress={run}>
        {these(copies)}
      </Button>
    </div>
  )
}

/** The picture of what is chosen. It says whose it is before anybody draws. */
export function PictureOf(props: { thing: Thing; scene: Scene; copies: readonly CopyPlacement[] }) {
  const { thing, scene, copies } = props
  const count = useProject(({ project }) =>
    project.scenes.reduce(
      (sum, each) => sum + each.copies.filter((copy) => copy.thing === thing.id).length,
      0,
    ),
  )
  const drawing = useDrawing()
  const apart = useApart()
  if (thing.looks.length === 0) return null
  const isShared = count > copies.length
  const run = () => {
    const twin = apart(
      scene.id,
      copies.map(({ id }) => id),
      thing.id,
    )
    if (twin) drawing.change(twin)
  }
  return (
    <div className="row picture-of">
      <Button small onPress={() => drawing.change(thing)}>
        <Icon name="brush" /> Change the picture{isShared ? ` of ${allOf(count).replace(' Copies', '')}` : ''}
      </Button>
      {isShared && (
        <Button small onPress={run}>
          {these(copies)}
        </Button>
      )}
    </div>
  )
}
