// A drawing begins: an empty picture in a new Thing, open and ready.
import type { SceneView, Thing } from '@knockabout/model'
import { useBench } from '../shell/ui/index.ts'
import { addThing } from '../things/commands.ts'
import { DRAWING_DENSITY, freeName, thingOfPicture } from '../things/make.ts'
import { recordOf } from './guess.ts'
import { kit } from './kit.ts'
import { pngOf } from './png.ts'
import { blank, type Raster } from './raster.ts'

export type Style = 'smooth' | 'pixels'
/** Units of the game across and down. Our own pictures are 64, and a tile is 32. */
const START = { smooth: 64, pixels: 32 }
/** Pixels of the picture for each unit. One: whole pixels, which the game shows as sharp squares. */
export const densityOf = (style: Style) => (style === 'pixels' ? 1 : DRAWING_DENSITY)
export const emptyFor = (style: Style): Raster => {
  const side = START[style] * densityOf(style)
  return blank(side, side)
}

export async function newDrawing(
  names: { thing: string; author: string },
  style: Style,
  view: SceneView,
  keep: (bytes: Uint8Array<ArrayBuffer>) => Promise<string>,
): Promise<Thing & { asset: ReturnType<typeof recordOf> }> {
  const { width, height, ...rest } = emptyFor(style)
  const bytes = await pngOf({ width, height, ...rest })
  const file = { sha: await keep(bytes), bytes: bytes.length, width, height }
  const asset = recordOf(file, undefined, { name: names.thing, author: names.author })
  const solid = { x: 0, y: 0, w: width, h: height }
  return { ...thingOfPicture(names.thing, { asset, width, height, solid }, densityOf(style), view), asset }
}

/** For the two buttons: "Draw it" and "Change the picture". */
export function useDrawing() {
  const { bench, session, tell, focusPane } = useBench()
  const open = (look: string) => {
    bench.view.set({
      selection: { kind: 'look', id: look },
      ...(bench.view.get().panes === 'rulebook' ? { panes: 'both' } : {}),
    })
    focusPane('stage')
  }
  return {
    drawIt: async () => {
      if (!session) return
      try {
        const { project } = bench.project.get()
        const scene = project.scenes.find(({ id }) => id === bench.view.get().scene) ?? project.scenes[0]
        const { asset, ...thing } = await newDrawing(
          { thing: freeName(project.things, 'My drawing'), author: project.author },
          project.picture === 'pixel' ? 'pixels' : 'smooth',
          scene?.view ?? { kind: 'flat', tile: { width: 32, height: 32 } },
          (bytes) => session.addAsset(bytes),
        )
        const [look] = thing.looks
        if (look && bench.project.run(addThing, { thing, assets: [asset] }) === 'changed') {
          kit.set({ both: kit.get().bothAtFirst })
          open(look.id)
        }
      } catch {
        tell('A new drawing could not be started. Nothing has changed. Try again.', { bad: true })
      }
    },
    /** For a Thing that has no picture yet, too: nothing happens then. */
    change: (thing: Thing) => {
      const [look] = thing.looks
      if (!look) return
      // What is there may not be the same on both sides.
      kit.set({ both: false })
      open(look.id)
    },
  }
}
