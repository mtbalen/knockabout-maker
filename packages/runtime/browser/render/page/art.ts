// Pictures and projects made by code. Nothing here comes from a file.
import type { Asset, Look, ProjectDoc, Scene, Thing } from '@knockabout/model'
import { newProject } from '@knockabout/model'
import type { AssetSource } from '../../../src/api.ts'

export type Pen = CanvasRenderingContext2D
export async function picture(width: number, height: number, draw: (pen: Pen) => void): Promise<Blob> {
  const canvas = document.createElement('canvas')
  Object.assign(canvas, { width, height })
  draw(canvas.getContext('2d') as Pen)
  return new Promise((done, fail) =>
    canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error('no picture'))), 'image/png'),
  )
}
export const imageAsset = (id: string, width: number, height: number): Asset => ({
  ...{ id, name: id, kind: 'image', file: `assets/${id.replaceAll(/[^0-9a-f]/g, '0').padEnd(64, '0')}.png` },
  ...{ bytes: 1, author: '', sourceUrl: '', licence: 'CC0-1.0', origin: 'drawn', width, height },
})
export const sourceOf = (files: Record<string, Blob>): AssetSource => ({
  get: async (id) => {
    const file = files[id]
    if (!file) throw new Error(`no file ${id}`)
    return file
  },
})
/** One frame of w × h picture pixels. The anchor is its middle unless given. */
export function lookOf(
  id: string,
  image: string,
  w: number,
  h: number,
  density = 1,
  more: Partial<Look> = {},
): Look {
  const [wide, high] = [w / density, h / density]
  return {
    ...{ id, name: 'Usual', madeFor: 'both', facings: [{ frames: [{ image, x: 0, y: 0, w, h }] }], fps: 10 },
    ...{ repeats: 'loop', density, anchor: { x: wide / 2, y: high / 2 }, solidHeight: 0 },
    shape: { kind: 'box', x: -wide / 2, y: -high / 2, w: wide, h: high },
    ...more,
  }
}
export const thing = (id: string, looks: Look[], more: Partial<Thing> = {}): Thing => ({
  ...{ id, name: id.slice(2), kind: 'picture', looks, traits: [], values: [], ...more },
})
export const layer = (id: string, more: Partial<Scene['layers'][number]> = {}): Scene['layers'][number] => ({
  ...{ id, name: id, fixed: false, parallax: { x: 1, y: 1 }, opacity: 100, visible: true, ...more },
})
export function project(change: Partial<ProjectDoc>, scene: Partial<Scene>): ProjectDoc {
  const doc = newProject('p_test', 'Test')
  return { ...doc, ...change, scenes: [{ ...(doc.scenes[0] as Scene), ...scene }] }
}
