// What the drawing touches with, in words and numbers' stead: one button fits it.
import type { Look } from '@knockabout/model'
import { Button, ChoiceField } from '../shell/ui/index.ts'
import { reshaped } from '../things/details.tsx'
import { solidPart } from '../things/make.ts'
import type { Guess } from './guess.ts'
import type { Raster } from './raster.ts'

const PLACES = [
  ...['Top left', 'Top', 'Top right', 'Left', 'Middle', 'Right', 'Bottom left', 'Bottom', 'Bottom right'],
] as const
export function ShapePanel(props: {
  look: Look
  raster: Raster
  density: number
  isometric: boolean
  fitted: Guess
  onChange(set: Partial<Guess>): void
}) {
  const { look, raster, density, isometric, fitted, onChange } = props
  const { shape, anchor } = look
  const solid = solidPart(raster)
  const place = (i: number) => ({
    x: Math.round((solid.x + (solid.w * (i % 3)) / 2) / density),
    y: Math.round((solid.y + (solid.h * Math.floor(i / 3)) / 2) / density),
  })
  const stand = (i: number) => {
    const next = place(i)
    const [dx, dy] = [next.x - anchor.x, next.y - anchor.y]
    onChange({
      anchor: next,
      ...(shape.kind === 'none' ? {} : { shape: { ...shape, x: shape.x - dx, y: shape.y - dy } }),
    })
  }
  return (
    <div className="look-shape-panel">
      <ChoiceField
        label="Touches as"
        above
        value={shape.kind}
        onChange={(kind) => onChange({ shape: reshaped(shape, kind) })}
        choices={[
          { id: 'box', words: 'a box' },
          { id: 'circle', words: 'a circle' },
          { id: 'none', words: 'nothing' },
        ]}
      />
      <Button
        onPress={() =>
          onChange({ ...fitted, shape: reshaped(fitted.shape, shape.kind === 'none' ? 'box' : shape.kind) })
        }
      >
        Fit to drawing
      </Button>
      <p className="quiet small">
        {isometric
          ? 'Here the shape lies on the ground, under the picture. Its size is in Details.'
          : 'The blue shape is what bumps into things. Drag it, or its corners.'}
      </p>
      <h4>Anchor</h4>
      <fieldset className="look-places" aria-label="Anchor">
        {PLACES.map((name, i) => {
          const at = place(i)
          return (
            <button
              key={name}
              type="button"
              aria-label={name}
              title={name}
              aria-pressed={at.x === Math.round(anchor.x) && at.y === Math.round(anchor.y)}
              onClick={() => stand(i)}
            />
          )
        })}
      </fieldset>
      <p className="quiet small">The orange point is its place in the game, and what it turns round.</p>
    </div>
  )
}
