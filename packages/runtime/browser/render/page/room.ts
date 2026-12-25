// The plain rooms the tests look at: a view of 320 x 180 whose top left corner is the point 0, 0 of the scene.
import type { CopyPlacement, Layer, Look, ProjectDoc, Scene, Thing } from '@knockabout/model'
import { imageAsset, layer, lookOf, type Pen, picture, project, thing } from './art.ts'
import { BACK, css, type Rgb } from './shot.ts'

export type Drawing = Blob | [width: number, height: number, draw: string | ((pen: Pen) => void)]
export interface Room {
  doc: ProjectDoc
  files: Record<string, Blob>
}
export const solid = (width: number, height: number, colour: Rgb): Drawing => [width, height, css(colour)]
/** `pictures` are named a_…, and each gives a Thing t_… and a Look k_… of one frame, unless `things` has that one. */
export async function room({
  pictures = {},
  looks = {},
  things = [],
  copies = [],
  layers = [layer('l_main')],
  scene = {},
  doc = {},
}: {
  pictures?: Record<string, Drawing>
  looks?: Record<string, { density?: number } & Partial<Look>>
  things?: Thing[]
  copies?: ({ id: string; x: number; y: number } & Partial<CopyPlacement>)[]
  layers?: Layer[]
  scene?: Partial<Scene>
  doc?: Partial<ProjectDoc>
}): Promise<Room> {
  const files: Record<string, Blob> = {}
  const sizes: Record<string, [number, number]> = {}
  for (const [name, made] of Object.entries(pictures)) {
    if (!Array.isArray(made)) {
      files[`a_${name}`] = made
      sizes[name] = [32, 32]
      continue
    }
    const [width, height, draw] = made
    sizes[name] = [width, height]
    files[`a_${name}`] = await picture(width, height, (pen) => {
      if (typeof draw !== 'string') return draw(pen)
      pen.fillStyle = draw
      pen.fillRect(0, 0, width, height)
    })
  }
  const known = new Set(things.map(({ id }) => id))
  const own = Object.entries(sizes)
    .filter(([name]) => !known.has(`t_${name}`))
    .map(([name, [w, h]]) => {
      const { density = 1, ...more } = looks[name] ?? {}
      const { anchor = { x: 0, y: 0 } } = more
      // Its hit shape is its picture.
      const shape = { kind: 'box' as const, x: -anchor.x, y: -anchor.y, w: w / density, h: h / density }
      const look = lookOf(`k_${name}`, `a_${name}`, w, h, density, { anchor, shape, ...more })
      return thing(`t_${name}`, [look])
    })
  return {
    files,
    doc: project(
      {
        viewSize: { width: 320, height: 180 },
        ...doc,
        assets: Object.entries(sizes).map(([name, [w, h]]) => imageAsset(`a_${name}`, w, h)),
        things: [...own, ...things],
      },
      {
        ...{ width: 960, height: 540, background: css(BACK), cameraStart: { x: 160, y: 90 }, layers },
        // c_red_2 is a Copy of t_red.
        copies: copies.map((copy) => ({
          thing: `t_${copy.id.split('_')[1]}`,
          layer: layers[0]?.id ?? 'l_main',
          ...copy,
        })),
        ...scene,
      },
    ),
  }
}
