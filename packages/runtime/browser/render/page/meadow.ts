// A small flat scene with a bit of everything, to look at.
import { encodeCells, type ProjectDoc } from '@knockabout/model'
import { imageAsset, layer, lookOf, type Pen, picture, project, sourceOf, thing } from './art.ts'

const INK = '#241c33'
const D = 4
function blob(pen: Pen, fill: string, path: () => void, line = 6) {
  pen.beginPath()
  path()
  pen.fillStyle = fill
  pen.fill()
  pen.lineWidth = line
  pen.strokeStyle = INK
  pen.lineJoin = 'round'
  pen.stroke()
}
const snail = (pen: Pen, step: number) => {
  blob(pen, '#f2c9a0', () => {
    pen.moveTo(24, 176)
    pen.quadraticCurveTo(30, 140, 90, 146)
    pen.lineTo(150, 140)
    pen.quadraticCurveTo(168, 70 - step * 4, 200, 84)
    pen.quadraticCurveTo(232, 100, 214, 176)
    pen.closePath()
  })
  for (const [x, lean] of [
    [186, -6],
    [212, 6],
  ] as const) {
    blob(pen, '#f2c9a0', () => pen.roundRect(x - 4, 44 - step * 4, 9, 48, 4), 5)
    blob(pen, '#ffffff', () => pen.arc(x + lean / 2, 42 - step * 4, 13, 0, 7), 5)
    blob(pen, INK, () => pen.arc(x + lean / 2 + 4, 42 - step * 4, 5, 0, 7), 1)
  }
  blob(pen, '#e2574c', () => pen.arc(92, 96, 66, 0, 7))
  blob(pen, '#f08a5d', () => pen.arc(98, 98, 44, 0, 7), 5)
  blob(pen, '#f9c74f', () => pen.arc(104, 100, 22, 0, 7), 5)
}
const cloud = (pen: Pen) => {
  pen.fillStyle = '#ffffff'
  for (const [x, y, r] of [
    [60, 70, 44],
    [120, 50, 48],
    [180, 68, 46],
    [120, 82, 40],
  ] as const) {
    pen.beginPath()
    pen.arc(x, y, r, 0, 7)
    pen.fill()
  }
}
const hills = (pen: Pen) => {
  pen.beginPath()
  pen.moveTo(0, 360)
  for (let x = 0; x <= 1600; x += 20) pen.lineTo(x, 180 - 90 * Math.sin(x / 190) - 40 * Math.sin(x / 71))
  pen.lineTo(1600, 360)
  pen.fillStyle = '#6fb7a8'
  pen.fill()
}
const flower = (pen: Pen) => {
  blob(pen, '#3a9d6e', () => pen.roundRect(58, 70, 10, 110, 5), 5)
  for (let i = 0; i < 7; i++) {
    const a = (i * 2 * Math.PI) / 7
    blob(pen, '#ffffff', () => pen.arc(63 + Math.cos(a) * 28, 58 + Math.sin(a) * 28, 17, 0, 7), 5)
  }
  blob(pen, '#f9c74f', () => pen.arc(63, 58, 18, 0, 7), 5)
}
const gem = (pen: Pen) =>
  blob(pen, '#4fc3f7', () => {
    pen.moveTo(40, 6)
    pen.lineTo(74, 32)
    pen.lineTo(40, 88)
    pen.lineTo(6, 32)
    pen.closePath()
  })
const ground = (pen: Pen) => {
  const cell = (x: number, y: number, fill: string) => {
    pen.fillStyle = fill
    pen.fillRect(x, y, 128, 128)
  }
  cell(0, 0, '#a8683f')
  pen.fillStyle = '#7ccb5a'
  pen.fillRect(0, 0, 128, 44)
  pen.fillStyle = INK
  pen.fillRect(0, 0, 128, 6)
  pen.fillStyle = '#7ccb5a'
  for (const x of [0, 32, 64, 96]) {
    pen.beginPath()
    pen.arc(x + 16, 44, 16, 0, Math.PI)
    pen.fill()
  }
  cell(128, 0, '#a8683f')
  pen.fillStyle = '#8f5433'
  for (const [x, y, w] of [
    [150, 24, 34],
    [206, 70, 28],
    [160, 98, 26],
  ] as const) {
    pen.beginPath()
    pen.roundRect(x, y, w, 14, 7)
    pen.fill()
  }
}

export async function meadow(): Promise<{ doc: ProjectDoc; assets: ReturnType<typeof sourceOf> }> {
  const files = {
    a_snail: await picture(512, 192, (pen) => {
      snail(pen, 0)
      pen.translate(256, 0)
      snail(pen, 2)
    }),
    a_cloud: await picture(240, 140, cloud),
    a_hills: await picture(1600, 360, hills),
    a_flower: await picture(128, 184, flower),
    a_gem: await picture(80, 94, gem),
    a_ground: await picture(256, 128, ground),
    a_bar: await picture(400, 40, (pen) => {
      pen.fillStyle = '#e2574c'
      pen.beginPath()
      pen.roundRect(0, 0, 400, 40, 14)
      pen.fill()
    }),
    a_panel: await picture(440, 144, (pen) =>
      blob(pen, '#fff6e3', () => pen.roundRect(6, 6, 428, 132, 28), 8),
    ),
  }
  const sized = (id: keyof typeof files, w: number, h: number) => imageAsset(id, w, h)
  const feet = (w: number, h: number) => ({ anchor: { x: w / D / 2, y: h / D } })
  const cells = Array.from({ length: 24 * 3 }, (_, i) => (i < 24 ? 1 : 2))
  const at = (id: string, on: string, x: number, y: number, more = {}) => ({
    ...{ id: `c_${id}`, thing: `t_${id.split('_')[0]}`, layer: on, x, y, ...more },
  })
  const doc = project(
    {
      assets: [
        sized('a_snail', 512, 192),
        sized('a_cloud', 240, 140),
        sized('a_hills', 1600, 360),
        sized('a_flower', 128, 184),
        sized('a_gem', 80, 94),
        sized('a_ground', 256, 128),
        sized('a_bar', 400, 40),
        sized('a_panel', 440, 144),
      ],
      tilesets: [
        {
          ...{
            id: 'u_ground',
            name: 'Ground',
            image: 'a_ground',
            view: 'flat',
            tileWidth: 128,
            tileHeight: 128,
          },
          ...{
            margin: 0,
            spacing: 0,
            density: D,
            tiles: [
              { shape: 'full', height: 0 },
              { shape: 'full', height: 0 },
            ],
          },
        },
      ],
      things: [
        thing('t_snail', [
          lookOf('k_snail', 'a_snail', 256, 192, D, {
            ...feet(240, 180),
            facings: [
              {
                frames: [
                  { image: 'a_snail', x: 0, y: 0, w: 256, h: 192 },
                  { image: 'a_snail', x: 256, y: 0, w: 256, h: 192 },
                ],
              },
            ],
          }),
        ]),
        thing('t_cloud', [lookOf('k_cloud', 'a_cloud', 240, 140, 2)]),
        thing('t_hills', [lookOf('k_hills', 'a_hills', 1600, 360, 2, { anchor: { x: 0, y: 180 } })]),
        thing('t_flower', [lookOf('k_flower', 'a_flower', 128, 184, D, feet(128, 180))]),
        thing('t_gem', [lookOf('k_gem', 'a_gem', 80, 94, D)]),
        thing('t_bar', [lookOf('k_bar', 'a_bar', 400, 40, D, { anchor: { x: 0, y: 0 }, fillFrom: 'left' })]),
        thing('t_panel', [lookOf('k_panel', 'a_panel', 440, 144, D, { anchor: { x: 0, y: 0 } })]),
        thing('t_words', [], {
          kind: 'text',
          text: { content: 'Gems 12', size: 14, colour: INK, align: 'left', width: 96, height: 18 },
        }),
      ],
    },
    {
      ...{ width: 768, height: 360, background: '#bfe6f5', cameraStart: { x: 320, y: 180 } },
      layers: [
        layer('l_far', { parallax: { x: 0.4, y: 1 } }),
        layer('l_main', {
          tiles: {
            tileset: 'u_ground',
            columns: 24,
            rows: 12,
            cells: encodeCells([...Array(24 * 9).fill(0), ...cells]),
          },
        }),
        layer('l_hud', { fixed: true }),
      ],
      copies: [
        at('hills', 'l_far', -20, 300),
        at('cloud_1', 'l_far', 150, 70, { opacity: 90 }),
        at('cloud_2', 'l_far', 420, 110, { size: 70, opacity: 75, flipX: true }),
        at('flower_1', 'l_main', 90, 290),
        at('flower_2', 'l_main', 470, 290, { size: 130 }),
        at('flower_3', 'l_main', 560, 290, { size: 80, flipX: true }),
        at('snail_1', 'l_main', 250, 290, { size: 140 }),
        at('snail_2', 'l_main', 400, 290, { size: 70, flipX: true }),
        at('gem_1', 'l_main', 330, 190, { angle: 12 }),
        at('gem_2', 'l_main', 372, 170, { angle: -8 }),
        at('gem_3', 'l_main', 414, 190, { angle: 20 }),
        at('panel', 'l_hud', 10, 10),
        at('words', 'l_hud', 74, 24),
        at('bar', 'l_hud', 18, 32, { fill: 65 }),
      ],
    },
  )
  return { doc, assets: sourceOf(files) }
}
