// How the Stage is shown and how things snap. None of it changes the game.
import type { Scene } from '@knockabout/model'
import { Button, Check, ChoiceField, Icon, NumberField, PopoverButton, useLocal } from '../shell/ui/index.ts'
import type { Hand } from './hand.ts'
import { pathing } from './paths.ts'
import { tools } from './tools.ts'

export function ViewButton({ hand, scene }: { hand: Hand; scene: Scene }) {
  const now = useLocal(tools, (all) => all)
  const allPaths = useLocal(pathing, (local) => local.all)
  const isometric = scene.view.kind === 'isometric'
  return (
    <>
      <PopoverButton
        label="How the Stage is shown"
        button={
          <Button small>
            View <Icon name="down" />
          </Button>
        }
      >
        {(close) => (
          <div className="stage-view">
            <Check isSelected={now.snap} onChange={(snap) => tools.set({ snap })}>
              Snap to the grid and to edges
            </Check>
            <ChoiceField
              label="Snap to"
              value={String(now.parts) as '1' | '2' | '4'}
              onChange={(parts) => tools.set({ parts: Number(parts) as 1 | 2 | 4 })}
              isDisabled={!now.snap}
              choices={[
                { id: '1', words: 'corners' },
                { id: '2', words: 'corners and centres' },
                { id: '4', words: 'quarters of a tile' },
              ]}
            />
            <Check isSelected={now.grid} onChange={(grid) => tools.set({ grid })}>
              Show the grid
            </Check>
            <Check isSelected={allPaths} onChange={(all) => pathing.set({ all })}>
              Show all paths
            </Check>
            {isometric && (
              <>
                <Check isSelected={now.lowWalls} onChange={(lowWalls) => tools.set({ lowWalls })}>
                  Low walls
                </Check>
                <Check isSelected={now.footprints} onChange={(footprints) => tools.set({ footprints })}>
                  Show all footprints
                </Check>
                <Check isSelected={now.showFading} onChange={(showFading) => tools.set({ showFading })}>
                  Show scenery that would fade
                </Check>
              </>
            )}
            <Button
              small
              onPress={() => {
                hand.fitFrame()
                close()
              }}
            >
              Go to the camera frame
            </Button>
            <p className="quiet small">This is only how you see it here. The game stays the same.</p>
          </div>
        )}
      </PopoverButton>
      {isometric && (
        <NumberField
          label="Height"
          value={now.height}
          min={0}
          max={10000}
          onChange={(height) => tools.set({ height })}
        />
      )}
    </>
  )
}
