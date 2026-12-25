import { type Layer, newId } from '@knockabout/model'
import {
  Button,
  Check,
  DoneField,
  Icon,
  IconButton,
  More,
  NumberField,
  PopoverButton,
  Toggle,
  type Typing,
  useBench,
  useProject,
  useView,
} from '../shell/ui/index.ts'
import { chance, freeName } from '../things/make.ts'
import { addLayer, changeLayer, deleteLayer, moveLayer } from './commands.ts'
import { isGround } from './geometry.ts'
import type { Hand } from './hand.ts'

/** The layer in use, and the list of all of them. Front first, as they are seen. */
export function LayersButton({ hand }: { hand: Hand }) {
  const { bench } = useBench()
  useProject(({ project }) => project.scenes)
  useView((view) => view.layer)
  useView((view) => view.scene)
  const scene = hand.scene()
  const current = hand.layer()
  const front = [...scene.layers].reverse()
  const add = () => {
    const layer: Layer = {
      ...{ id: newId('layer', chance), name: freeName(scene.layers, 'Layer'), fixed: false },
      ...{ parallax: { x: 1, y: 1 }, opacity: 100, visible: true },
    }
    bench.project.run(addLayer, { scene: scene.id, layer })
    bench.view.set({ layer: layer.id })
  }
  return (
    <PopoverButton
      label="Layers"
      button={
        <Button small aria-label={`Layer: ${current.name}`} className="layer-button">
          <span>{current.name}</span> <Icon name="down" />
        </Button>
      }
    >
      <div className="layers">
        <h3>Layers</h3>
        <p className="quiet small">Front first. New Copies and tiles go on the chosen one.</p>
        <ul>
          {front.map((layer) => (
            <LayerRow
              key={layer.id}
              layer={layer}
              scene={scene.id}
              isometric={scene.view.kind === 'isometric'}
              place={scene.layers.indexOf(layer)}
              count={scene.layers.length}
              isCurrent={layer.id === current.id}
              copies={scene.copies.filter((copy) => copy.layer === layer.id).length}
            />
          ))}
        </ul>
        <Button small onPress={add}>
          <Icon name="plus" /> Layer
        </Button>
      </div>
    </PopoverButton>
  )
}

function LayerRow(props: {
  layer: Layer
  scene: string
  isometric: boolean
  place: number
  count: number
  isCurrent: boolean
  copies: number
}) {
  const { layer, scene, isometric, place, count, isCurrent, copies } = props
  const { bench, tell, announce } = useBench()
  const change = (what: string, set: Partial<Omit<Layer, 'id' | 'tiles'>>, typing?: Typing) =>
    bench.project.run(changeLayer, { scene, id: layer.id, set, what }, typing)
  const { hidden = false, locked = false } = layer.editor ?? {}
  const editor = (next: NonNullable<Layer['editor']>) => {
    const { hidden: isHidden = hidden, locked: isLocked = locked } = next
    change('state', {
      editor: { ...(isHidden ? { hidden: true } : {}), ...(isLocked ? { locked: true } : {}) },
    })
  }
  const move = (to: number) => {
    bench.project.run(moveLayer, { scene, id: layer.id, to })
    announce(`${layer.name} is now ${to + 1} of ${count} from the back`)
  }
  return (
    <li className={`layer${isCurrent ? ' current' : ''}${layer.fixed ? ' fixed' : ''}`}>
      <div className="line">
        <Toggle isSelected={isCurrent} small onChange={() => bench.view.set({ layer: layer.id })}>
          {layer.name}
        </Toggle>
        {layer.fixed && <span className="on-screen">On the screen</span>}
        <span className="push" />
        <IconButton
          small
          look="bare"
          icon={hidden ? 'eyeShut' : 'eye'}
          name={`${hidden ? 'Show' : 'Hide'} ${layer.name} while editing`}
          onPress={() => editor({ hidden: !hidden })}
        />
        <IconButton
          small
          look="bare"
          icon={locked ? 'lock' : 'unlock'}
          name={`${locked ? 'Unlock' : 'Lock'} ${layer.name}`}
          onPress={() => editor({ locked: !locked })}
        />
        <IconButton
          small
          look="bare"
          icon="up"
          name={`Bring ${layer.name} forward`}
          isDisabled={place === count - 1}
          onPress={() => move(place + 1)}
        />
        <IconButton
          small
          look="bare"
          icon="down"
          name={`Send ${layer.name} back`}
          isDisabled={place === 0}
          onPress={() => move(place - 1)}
        />
      </div>
      {isCurrent && (
        <More name={`More about ${layer.name}`}>
          <div className="layer-more">
            <DoneField
              label="Name"
              isName
              value={layer.name}
              onChange={(name, typing) => change('name', { name }, typing)}
            />
            <Check isSelected={layer.fixed} onChange={(fixed) => change('place', { fixed })}>
              Fixed to the screen, for scores and buttons
            </Check>
            {!layer.fixed && (
              <div className="pair">
                <NumberField
                  label="Scroll speed across"
                  value={Math.round(layer.parallax.x * 100)}
                  min={-1000}
                  max={1000}
                  unit="%"
                  onChange={(x) => change('scroll speed', { parallax: { ...layer.parallax, x: x / 100 } })}
                />
                <NumberField
                  label="and down"
                  value={Math.round(layer.parallax.y * 100)}
                  min={-1000}
                  max={1000}
                  unit="%"
                  onChange={(y) => change('scroll speed', { parallax: { ...layer.parallax, y: y / 100 } })}
                />
              </div>
            )}
            {isometric && isGround(layer) && (
              <>
                <Check
                  isSelected={layer.liesOnGround === true}
                  onChange={(liesOnGround) => change('order', { liesOnGround })}
                >
                  Lies on the ground
                </Check>
                <p className="quiet small">
                  For rugs, paths and snow: what has no height here never covers what stands.
                </p>
              </>
            )}
            <NumberField
              label="Opacity"
              value={layer.opacity}
              min={0}
              max={100}
              unit="%"
              onChange={(opacity) => change('opacity', { opacity })}
            />
            <Check isSelected={layer.visible} onChange={(visible) => change('start', { visible })}>
              Visible at start, in the game
            </Check>
            {count > 1 && (
              <Button
                small
                look="bad"
                onPress={({ target }) => {
                  // This button goes too, and the keys must stay in the panel: Firefox may leave them nowhere.
                  const row = target.closest('li')
                  const near = row?.nextElementSibling ?? row?.previousElementSibling
                  near?.querySelector<HTMLElement>('button')?.focus()
                  bench.project.run(deleteLayer, { scene, id: layer.id })
                  const with_ = copies > 0 ? `, with ${copies} ${copies === 1 ? 'Copy' : 'Copies'} on it` : ''
                  tell(`${layer.name} is deleted${with_}.`, {
                    actions: [{ words: 'Undo', run: () => bench.project.undo() }],
                  })
                }}
              >
                Delete this layer
              </Button>
            )}
          </div>
        </More>
      )}
    </li>
  )
}
