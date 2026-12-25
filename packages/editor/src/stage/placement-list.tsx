// The Stage as a table: spec 04 section 10. It shares its selection with the Stage.
import { type CopyPlacement, newId, type Scene } from '@knockabout/model'
import { useEffect, useRef, useState } from 'react'
import {
  Button,
  Check,
  ChoiceField,
  NumberField,
  Search,
  useBench,
  useProject,
  useView,
} from '../shell/ui/index.ts'
import { chance } from '../things/make.ts'
import { type CopyChange, placeCopies, sceneIn } from './commands.ts'
import { placed } from './geometry.ts'
import { currentLayer } from './hand.ts'
import { layerFor } from './on-screen.ts'
import { useChangeCopies } from './outside.ts'
import { copyNames, readingOrder, wayWords } from './words.ts'

type Side = 'left' | 'right' | 'up' | 'down' | 'on'
export function PlacementList({ onClose }: { onClose(): void }) {
  const { bench, announce } = useBench()
  const project = useProject((now) => now.project)
  const id = useView((view) => view.scene)
  const selection = useView((view) => view.selection)
  const [search, setSearch] = useState('')
  const scene = (sceneIn(project, id) ?? project.scenes[0]) as Scene
  const names = copyNames(project, scene)
  const chosen = selection.kind === 'copies' && selection.scene === scene.id ? selection.ids : []
  const isometric = scene.view.kind === 'isometric'
  const wanted = search.trim().toLowerCase()
  const rows = readingOrder(scene.copies).filter(({ id: copy }) =>
    names.get(copy)?.toLowerCase().includes(wanted),
  )
  const run = useChangeCopies()
  const change = (copy: CopyPlacement, what: string, set: CopyChange) =>
    run({ scene: scene.id, ids: [copy.id], what, set })
  const pick = (copy: string, on: boolean) =>
    bench.view.set({
      selection:
        on || chosen.length > 1
          ? {
              kind: 'copies',
              scene: scene.id,
              ids: on ? [...chosen, copy] : chosen.filter((each) => each !== copy),
            }
          : { kind: 'nothing' },
    })
  return (
    <section className="details placement" data-pane="details" aria-label="Placement list">
      <header className="pane-head">
        <h2>Placement list</h2>
        <Search label="Find in the list" value={search} onChange={setSearch} />
        <span className="push" />
        <AddRow scene={scene} />
        <Button small onPress={onClose}>
          Close
        </Button>
      </header>
      <div className="table">
        {rows.length === 0 && (
          <p className="quiet">
            {wanted
              ? 'Nothing has that name.'
              : 'Nothing is on this scene yet. Add something with “Add a Copy”.'}
          </p>
        )}
        {rows.length > 0 && (
          <table>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">X</th>
                <th scope="col">Y</th>
                {isometric && <th scope="col">Height</th>}
                <th scope="col">Size, %</th>
                <th scope="col">Layer</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((copy) => {
                const name = names.get(copy.id) ?? ''
                const numbers: [string, 'x' | 'y' | 'height' | 'size', number][] = [
                  ['X', 'x', copy.x],
                  ['Y', 'y', copy.y],
                  ...(isometric
                    ? [['Height', 'height', copy.height ?? 0] as ['Height', 'height', number]]
                    : []),
                  ['Size', 'size', copy.size ?? 100],
                ]
                return (
                  <tr key={copy.id} aria-selected={chosen.includes(copy.id)}>
                    <th scope="row">
                      <Check isSelected={chosen.includes(copy.id)} onChange={(on) => pick(copy.id, on)}>
                        {name}
                      </Check>
                    </th>
                    {numbers.map(([words, key, value]) => (
                      <td key={key}>
                        <NumberField
                          label={`${words} of ${name}`}
                          unseenLabel
                          value={value}
                          {...(key === 'height' ? { min: 0 } : key === 'size' ? { min: 0, max: 10000 } : {})}
                          onChange={(next) => {
                            change(copy, words.length === 1 ? 'place' : words.toLowerCase(), { [key]: next })
                            announce(`${name}, ${words} ${next}`)
                          }}
                        />
                      </td>
                    ))}
                    <td>
                      <ChoiceField
                        label={`Layer of ${name}`}
                        unseenLabel
                        value={copy.layer}
                        onChange={(layer) => change(copy, 'layer', { layer })}
                        choices={scene.layers.map((layer) => ({ id: layer.id, words: layer.name }))}
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  )
}

/** "Place beside…": a Copy, a side and a gap. */
function AddRow({ scene }: { scene: Scene }) {
  const { bench, announce } = useBench()
  const project = useProject((now) => now.project)
  const layer = useView((view) => view.layer)
  const [open, setOpen] = useState(false)
  const [thing, setThing] = useState<string | null>(null)
  const [beside, setBeside] = useState('middle')
  const [side, setSide] = useState<Side>('right')
  const [gap, setGap] = useState(0)
  const names = copyNames(project, scene)
  // The button gives way to the fields, and they to the button: focus goes with them.
  const row = useRef<HTMLDivElement>(null)
  const was = useRef(open)
  useEffect(() => {
    if (was.current !== open) row.current?.querySelector('button')?.focus()
    was.current = open
  }, [open])
  if (!open)
    return (
      <div className="add-row" ref={row}>
        <Button small isDisabled={project.things.length === 0} onPress={() => setOpen(true)}>
          Add a Copy
        </Button>
      </div>
    )
  const add = () => {
    const made = project.things.find(({ id }) => id === (thing ?? project.things[0]?.id))
    if (!made) return
    const next = scene.copies.find(({ id }) => id === beside)
    const on = layerFor(scene, made, currentLayer(scene, layer), chance)
    const middle = on.fixed ? project.viewSize : scene
    const copy: CopyPlacement = {
      ...{
        id: newId('placement', chance),
        thing: made.id,
        layer: next?.layer ?? on.id,
      },
      ...{ x: middle.width / 2, y: middle.height / 2 },
    }
    if (next) {
      const of = (it: CopyPlacement) =>
        placed(
          project,
          scene,
          it,
          project.things.find(({ id }) => id === it.thing),
        ).box
      const [a, b] = [of(next), of({ ...copy, x: 0, y: 0 })]
      copy.x = side === 'left' ? a.x0 - gap - b.x1 : side === 'right' ? a.x1 + gap - b.x0 : next.x
      copy.y = side === 'up' ? a.y0 - gap - b.y1 : side === 'down' ? a.y1 + gap - b.y0 : next.y
      const height = side === 'on' ? a.z1 + gap : (next.height ?? 0)
      if (height > 0) copy.height = height
    }
    bench.project.run(placeCopies, { scene: scene.id, copies: [copy], ...(next ? {} : { layer: on }) })
    bench.view.set({ selection: { kind: 'copies', scene: scene.id, ids: [copy.id] } })
    announce(`${made.name} added, X ${copy.x}, Y ${copy.y}`)
    setOpen(false)
  }
  const isometric = scene.view.kind === 'isometric'
  return (
    <div className="add-row" ref={row}>
      <ChoiceField
        label="Thing"
        unseenLabel
        value={thing ?? project.things[0]?.id ?? null}
        onChange={setThing}
        choices={project.things.map(({ id, name }) => ({ id, words: name }))}
      />
      <ChoiceField
        label="Where"
        unseenLabel
        value={beside}
        onChange={setBeside}
        choices={[
          { id: 'middle', words: 'in the middle' },
          ...scene.copies.map(({ id }) => ({ id, words: `beside ${names.get(id)}` })),
        ]}
      />
      {beside !== 'middle' && (
        <>
          <ChoiceField<Side>
            label="Side"
            unseenLabel
            value={side}
            onChange={setSide}
            choices={[
              ...(['right', 'down', 'left', 'up'] as const).map((way) => ({
                id: way,
                words: wayWords(scene, way),
              })),
              ...(isometric ? [{ id: 'on' as const, words: 'on top' }] : []),
            ]}
          />
          <NumberField label="Gap" value={gap} onChange={setGap} />
        </>
      )}
      <Button small look="main" onPress={add}>
        Add
      </Button>
    </div>
  )
}
