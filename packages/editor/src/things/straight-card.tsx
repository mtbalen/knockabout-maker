// "Straight on" in Details: one card for the one or two traits under it.
import type { CopyPlacement, Scene, Thing } from '@knockabout/model'
import { useState } from 'react'
import {
  Button,
  Check,
  ChoiceField,
  countOf,
  NumberField,
  OneOf,
  PopoverButton,
  useBench,
} from '../shell/ui/index.ts'
import { dropStraight, setCopyStraight, setStraight } from './commands.ts'
import { type Edge, ofCopy, partsOf, type Straight } from './straight.ts'

const ARROWS = [
  { id: '180', words: 'To the left', drawing: <Way turn={180} /> },
  { id: '270', words: 'Up', drawing: <Way turn={270} /> },
  { id: '90', words: 'Down', drawing: <Way turn={90} /> },
  { id: '0', words: 'To the right', drawing: <Way turn={0} /> },
]
function Way({ turn }: { turn: number }) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path
        d="M2 8h11M8.5 3.5L13 8l-4.5 4.5"
        transform={`rotate(${turn} 8 8)`}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
    </svg>
  )
}
const EDGES: { id: Edge; words: string }[] = [
  { id: 'again', words: 'comes in opposite' },
  { id: 'back', words: 'turns round' },
  { id: 'gone', words: 'is gone' },
]

export function StraightCard(props: {
  thing: Thing
  now: Straight
  scene: Scene
  copies: readonly CopyPlacement[]
}) {
  const { thing, now, scene, copies } = props
  const { bench } = useBench()
  const count = bench.project
    .get()
    .project.scenes.reduce(
      (sum, each) => sum + each.copies.filter((copy) => copy.thing === thing.id).length,
      0,
    )
  // Two lanes go two ways, so what is chosen on the Stage may differ. With a single Copy there is nothing to ask.
  const mayDiffer = copies.length > 0 && count > copies.length
  const [scope, setScope] = useState<'every' | 'these'>('every')
  const these = mayDiffer && scope === 'these'
  const shown = these ? copies.flatMap((copy) => ofCopy(thing, copy) ?? []) : [now]
  const same = <K extends 'direction' | 'speed'>(key: K): number | null => {
    const values = new Set(shown.map((each) => each[key]))
    return values.size === 1 ? ([...values][0] as number) : null
  }
  const [direction, speed] = [same('direction'), same('speed')]
  const change = (set: Partial<Pick<Straight, 'direction' | 'speed'>>) =>
    these
      ? bench.project.run(setCopyStraight, {
          ...{ id: thing.id, scene: scene.id, ids: copies.map(({ id }) => id), set },
        })
      : bench.project.run(setStraight, { id: thing.id, set })
  return (
    <article className="trait straight" aria-label="Straight on">
      <div className="straight-row">
        <Check
          isSelected={now.on}
          onChange={(on) => bench.project.run(setStraight, { id: thing.id, set: { on } })}
          name="Straight on is on"
        >
          <strong>Straight on</strong>
        </Check>
        {mayDiffer && (
          <OneOf
            name="Who goes that way"
            small
            value={scope}
            onChange={setScope}
            choices={[
              { id: 'every', words: `Every ${thing.name}` },
              {
                id: 'these',
                words: copies.length === 1 ? `This ${thing.name}` : `These ${countOf(copies.length, thing)}`,
              },
            ]}
          />
        )}
      </div>
      <div className="straight-row">
        <OneOf
          name="Which way"
          small
          value={String(direction)}
          onChange={(way) => change({ direction: Number(way) })}
          choices={ARROWS}
        />
        <NumberField
          label="Speed"
          unit="px/s"
          value={speed}
          min={0}
          onChange={(next) => change({ speed: next })}
        />
      </div>
      <div className="straight-row">
        <ChoiceField
          label="At the edge it"
          value={now.edge}
          onChange={(edge) => bench.project.run(setStraight, { id: thing.id, set: { edge } })}
          choices={EDGES}
        />
        <PopoverButton
          label="More about Straight on"
          placement="top start"
          button={
            <Button small aria-label="More about Straight on">
              More
            </Button>
          }
        >
          {(close) => (
            <div className="trait-settings">
              <h3>Straight on</h3>
              <NumberField
                label="Angle"
                unit="degrees"
                value={direction}
                onChange={(next) => change({ direction: next })}
              />
              <p className="quiet small">0 is to the right, 90 is down.</p>
              <p className="quiet small">
                {now.edge === 'back'
                  ? 'It also turns round at something Solid.'
                  : 'It goes through what is Solid. A rule can say what happens when it touches something.'}
              </p>
              <Button
                small
                look="bad"
                onPress={() => {
                  close()
                  bench.project.run(dropStraight, { id: thing.id, types: [...partsOf(thing)] })
                }}
              >
                Take this away
              </Button>
            </div>
          )}
        </PopoverButton>
      </div>
    </article>
  )
}
