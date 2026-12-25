// Simple pictures of our own, and plain tiles, so that a first game needs nothing else. Drawn as SVG and stored as PNG, because a project never holds SVG: 06 section 5.
import { HARBOUR, type PackPicture } from './harbour.ts'
import { WILDS } from './wilds.ts'

interface SheetLook {
  name: string
  fps: number
  frames: number
  /** Nothing bumps into it, such as an open door. */
  letsThrough?: boolean
}
export interface Drawing {
  name: string
  /** In the game, in units. It is drawn four times as fine. */
  width: number
  height: number
  svg: string
  /** Where it is in the panel, and other words it is found by. Shown once there are many. */
  group?: string
  words?: string
  /** The same thing for an isometric scene, as a block that stands on one square of the ground. */
  block?: { svg: string; width: number; height: number; tall: number }
  /** For more than one frame: all of them in a row, each `width` wide, and the Looks that show them in this order. */
  sheet?: { svg: string; looks: readonly SheetLook[] }
  /** Its second Look is for walking. */
  walks?: boolean
  /** What bumps into things, where the whole of what is drawn would be too much. In units, from the corner. */
  body?: { x: number; y: number; w: number; h: number }
  /** Placed at this part of its size, so that all we give away suits each other: a person 48 high, a crab 27. */
  part?: number
  /** What it comes with, so that a block stops those who walk as soon as it is placed. */
  trait?: 'solid' | 'oneWayLedge'
}
/** The drawing as it is for a scene of this kind. */
export const drawingFor = (drawing: Drawing, view: 'flat' | 'isometric'): Drawing =>
  view === 'isometric' && drawing.block ? { ...drawing, ...drawing.block } : drawing
const picture = (name: string, size: number, body: string): Drawing => ({
  name,
  width: size,
  height: size,
  svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-size / 2} ${-size / 2} ${size} ${size}" width="${size * 4}" height="${size * 4}">${body}</svg>`,
})

const DRAWN: readonly Drawing[] = [
  picture(
    'Moth',
    64,
    `<g stroke="#4A2C22" stroke-width="2" stroke-linejoin="round"><path d="M-3-5C-9-23-29-25-31-13-32-3-17 6-3 4Z" fill="#EBC787"/><path d="M3-5C9-23 29-25 31-13 32-3 17 6 3 4Z" fill="#EBC787"/><path d="M-3 3C-17 4-25 13-18 20-10 25-4 15-2 9Z" fill="#CC8E55"/><path d="M3 3C17 4 25 13 18 20 10 25 4 15 2 9Z" fill="#CC8E55"/><g stroke="none"><circle cx="-20" cy="-11" r="5" fill="#4A2C22"/><circle cx="20" cy="-11" r="5" fill="#4A2C22"/><circle cx="-20" cy="-11" r="2.4" fill="#F9EFD9"/><circle cx="20" cy="-11" r="2.4" fill="#F9EFD9"/><path d="M-28-6l6 3M28-6l-6 3" stroke="#B8763F" stroke-width="2"/></g></g><g fill="none" stroke="#4A2C22" stroke-width="2" stroke-linecap="round"><path d="M-4-17C-6-25-11-28-15-27M4-17C6-25 11-28 15-27"/><path d="M-8-24l-1 4M-12-27l-1 4M8-24l1 4M12-27l1 4" stroke-width="1.5"/></g><ellipse cy="6" rx="7" ry="13" fill="#F9EFD9" stroke="#4A2C22" stroke-width="2"/><path d="M-6 6h12M-6 11h12" stroke="#CC8E55" stroke-width="2"/><path d="M-9-4l2 4 3-2 2 4 2-4 2 4 3-3 4 1 0-6Z" fill="#fff" stroke="#4A2C22" stroke-width="1.5" stroke-linejoin="round"/><circle cy="-11" r="8.5" fill="#F9EFD9" stroke="#4A2C22" stroke-width="2"/><circle cx="-3.4" cy="-12" r="2.3" fill="#1D1522"/><circle cx="3.4" cy="-12" r="2.3" fill="#1D1522"/><circle cx="-2.7" cy="-12.8" r=".8" fill="#fff"/><circle cx="4.1" cy="-12.8" r=".8" fill="#fff"/><path d="M-2-7.4q2 2 4 0" fill="none" stroke="#4A2C22" stroke-width="1.5" stroke-linecap="round"/>`,
  ),
  picture(
    'Jumper',
    64,
    `<g stroke="#1D1522" stroke-width="2" stroke-linejoin="round"><path d="M-9-21L-20-17-30 9-20 14-15 3V23H15V3L20 14 30 9 20-17 9-21Q0-15-9-21Z" fill="#D2553F"/><path d="M-30 9L-20 14-18 10-28 5ZM30 9L20 14 18 10 28 5ZM-15 18H15V24H-15Z" fill="#F4D9A6"/><path d="M-9-21Q0-15 9-21L7-24Q0-20-7-24Z" fill="#F4D9A6"/></g><path d="M-14-6H14V5H-14Z" fill="#F4D9A6"/><path d="M-14 2l4.7-6 4.6 6 4.7-6 4.7 6 4.6-6 4.7 6" fill="none" stroke="#D2553F" stroke-width="2.4"/><path d="M-9 18v6M-3 18v6M3 18v6M9 18v6" stroke="#1D1522" stroke-width="1" opacity=".45"/><path d="M-12 10h3m4 0h3m4 0h3m4 0h3M-10 14h3m4 0h3m4 0h3M-12-11h3m4 0h3m4 0h3m4 0h3" stroke="#F4D9A6" stroke-width="2" opacity=".75"/>`,
  ),
  picture(
    'Mothball',
    36,
    `<circle r="16" fill="#E6EEF4" stroke="#1D1522" stroke-width="2"/><path d="M-13 7A15 15 0 0 0 14 4 17 17 0 0 1-13 7Z" fill="#A9BCCB"/><path d="M-9-6l6 2.5M9-6l-6 2.5" stroke="#1D1522" stroke-width="2.4" stroke-linecap="round"/><circle cx="-5" cy="0" r="2" fill="#1D1522"/><circle cx="5" cy="0" r="2" fill="#1D1522"/><path d="M-4 7q4-3 8 0" fill="none" stroke="#1D1522" stroke-width="2" stroke-linecap="round"/><circle cx="-7" cy="-10.5" r="1.5" fill="#fff"/>`,
  ),
  picture(
    'Crab',
    64,
    `<g stroke="#1D2B2A" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"><path d="M-22 6l-7 8M-18 12l-5 9M22 6l7 8M18 12l5 9" fill="none" stroke="#9E3322" stroke-width="4"/><path d="M-20-4C-30-6-31-18-23-21l2 6 6-3c1 7-2 12-5 14ZM20-4C30-6 31-18 23-21l-2 6-6-3c-1 7 2 12 5 14Z" fill="#E8694A"/><path d="M-21 5C-21-8 21-8 21 5 21 18 9 21 0 21S-21 18-21 5Z" fill="#E8694A"/><path d="M-7-5v-8M7-5v-8" fill="none"/><circle cx="-7" cy="-15" r="4" fill="#fff"/><circle cx="7" cy="-15" r="4" fill="#fff"/></g><circle cx="-6" cy="-15" r="1.7" fill="#1D2B2A"/><circle cx="8" cy="-15" r="1.7" fill="#1D2B2A"/><path d="M-6 10q6 5 12 0" fill="none" stroke="#1D2B2A" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`,
  ),
  picture(
    'Bubble',
    40,
    `<circle r="17" fill="#BFE8F5" fill-opacity=".55" stroke="#3E8FB0" stroke-width="2.5"/><path d="M-10-4A11 11 0 0 1-3-11" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/><circle cx="8" cy="8" r="2.5" fill="#fff"/>`,
  ),
  picture(
    'Ball',
    40,
    `<circle r="17" fill="#F2B632" stroke="#1D2B2A" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M-16-6Q0 4 16-6M-16 6Q0 16 14 9" fill="none" stroke="#1D2B2A" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`,
  ),
  picture(
    'Star',
    48,
    `<path d="M0-20l6 13 14 2-10 10 2 14L0 12l-12 7 2-14L-20-5l14-2Z" fill="#FFD23F" stroke="#1D2B2A" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`,
  ),
  picture(
    'Key',
    48,
    `<g stroke="#1D2B2A" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" fill="#E0A93B"><path d="M-3-4H20V3H16V10H11V3H7V8H2V3H-3Z"/><circle cx="-10" cy="0" r="10"/><circle cx="-10" cy="0" r="3.5" fill="#fff"/></g>`,
  ),
  picture(
    'Crate',
    48,
    `<g stroke="#1D2B2A" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"><path d="M-20-20H20V20H-20Z" fill="#C98A4B"/><path d="M-20-10H20M-20 10H20" stroke="#8A5626"/><path d="M-20-20L20 20" stroke="#8A5626" stroke-width="6"/><path d="M-20-20H20V20H-20Z" fill="none"/></g>`,
  ),
  picture(
    'Tree',
    64,
    `<g stroke="#1D2B2A" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"><path d="M-5 8H5L7 29H-7Z" fill="#8A5626"/><path d="M0-30C12-30 16-22 15-17 24-15 27-3 19 4 14 12 4 12 0 9-4 12-14 12-19 4-27-3-24-15-15-17-16-22-12-30 0-30Z" fill="#4E9A5B"/></g><path d="M-10-9q3-7 10-8M3 0q8 1 11-6" fill="none" stroke="#2F6E3E" stroke-width="2.5" stroke-linecap="round"/>`,
  ),
]

/** The inside of a wardrobe, 640 x 360, at two pixels a unit. */
export const WARDROBE: Drawing = {
  name: 'Wardrobe',
  width: 640,
  height: 360,
  svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="1280" height="720"><path fill="#31273F" d="M0 0H640V360H0Z"/><path fill="#392E4A" d="M64 0h64v360H64zM192 0h64v360h-64zM320 0h64v360h-64zM448 0h64v360h-64zM576 0h64v360h-64z"/><path d="M640 30L250 316H640Z" fill="#6E6A8E" opacity=".28"/><path d="M640 110L400 316H640Z" fill="#A9A6C8" opacity=".2"/><path fill="#231B2E" d="M0 316H640V360H0Z"/><path d="M0 316H640" stroke="#58486B" stroke-width="3"/><path d="M90 316l-26 44M250 316l-12 44M410 316l12 44M560 316l28 44" stroke="#35293F" stroke-width="3"/><path d="M0 22H640" stroke="#8C6A3C" stroke-width="7"/><path d="M0 20H640" stroke="#C79A56" stroke-width="2"/><g fill="none" stroke="#5B4A6E" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"><path id="hng" d="M150 22q8-8 8 2 0 6-8 8v7l-30 18h60l-30-18"/><use href="#hng" x="116"/><use href="#hng" x="296"/><use href="#hng" x="404"/></g><path d="M26 316v-26h74v26M36 290v-20h56v20" fill="#2A2036" stroke="#58486B" stroke-width="2.5"/><path d="M56 303h14M58 280h12" stroke="#58486B" stroke-width="3"/><path d="M520 316c0-14 4-22 4-32h16c0 10 4 14 18 18 8 2 10 6 10 14Z" fill="#2A2036" stroke="#58486B" stroke-width="2.5"/></svg>`,
}

// ---- Plain tiles. Each is 32 units, four pixels to a unit.

export interface TileDrawing {
  name: string
  shape: 'open' | 'full' | 'ledge'
  /** As a block. */
  height: number
  body: string
}
const square = (colour: string, marks = '') => `<path d="M0 0h32v32H0Z" fill="${colour}"/>${marks}`
const dashes = (colour: string, path: string) =>
  `<path d="${path}" fill="none" stroke="${colour}" stroke-width="1.5" stroke-linecap="round"/>`
export const FLAT_TILES: readonly TileDrawing[] = [
  {
    name: 'Grass',
    shape: 'open',
    height: 0,
    body: square('#79B35A', dashes('#5C9443', 'M6 9l2-4 2 4M20 22l2-4 2 4M23 8h3M7 25h3')),
  },
  {
    name: 'Sand',
    shape: 'open',
    height: 0,
    body: square('#E6CE93', dashes('#C9AC69', 'M5 8h2M18 5h2M25 15h2M10 19h2M21 27h2M4 28h2')),
  },
  {
    name: 'Water',
    shape: 'open',
    height: 0,
    body: square('#4FA3B8', dashes('#8FD0DD', 'M4 10q4-4 8 0t8 0M12 23q4-4 8 0t8 0')),
  },
  {
    name: 'Floor',
    shape: 'open',
    height: 0,
    body: square('#B9BFC4', dashes('#969EA5', 'M0 .75H32M.75 0V32')),
  },
  {
    name: 'Earth',
    shape: 'full',
    height: 32,
    body: square(
      '#8C5E3C',
      `<path d="M0 0h32v7q-4 4-8 0t-8 0-8 0-8 0Z" fill="#6FAE4F"/>${dashes('#6E462A', 'M8 17h3M20 14h3M14 25h3M26 24h2')}`,
    ),
  },
  {
    name: 'Bricks',
    shape: 'full',
    height: 32,
    body: square(
      '#B5573F',
      dashes('#E3B9A4', 'M0 8H32M0 16H32M0 24H32M0 31.5H32M10 0V8M26 8V16M10 16V24M26 24V32'),
    ),
  },
  {
    name: 'Stone',
    shape: 'full',
    height: 32,
    body: square('#7F8A92', dashes('#5F6970', 'M0 16H32M16 0V16M8 16V32M24 16V32')),
  },
  {
    name: 'Plank',
    shape: 'ledge',
    height: 8,
    body: '<path d="M0 0h32v9H0Z" fill="#C98A4B"/><path d="M0 9h32M16 0v9" stroke="#8A5626" stroke-width="2"/>',
  },
]
/** A diamond on the ground, at the foot of a cell 64 x 64. */
const diamond = (colour: string, marks = '') =>
  `<path d="M32 32L64 48 32 64 0 48Z" fill="${colour}"/>${marks}`
const cube = (top: string, left: string, right: string, tall = 32) =>
  `<path d="M0 ${48 - tall}L32 ${64 - tall}V64L0 48Z" fill="${left}"/><path d="M64 ${48 - tall}L32 ${64 - tall}V64L64 48Z" fill="${right}"/><path d="M32 ${32 - tall}L64 ${48 - tall} 32 ${64 - tall} 0 ${48 - tall}Z" fill="${top}"/>`
export const ISOMETRIC_TILES: readonly TileDrawing[] = [
  {
    name: 'Grass',
    shape: 'open',
    height: 0,
    body: diamond('#79B35A', dashes('#5C9443', 'M20 48l2-3 2 3M38 53l2-3 2 3M34 40h3')),
  },
  {
    name: 'Sand',
    shape: 'open',
    height: 0,
    body: diamond('#E6CE93', dashes('#C9AC69', 'M20 47h2M34 41h2M44 49h2M31 56h2')),
  },
  {
    name: 'Water',
    shape: 'open',
    height: 0,
    body: diamond('#4FA3B8', dashes('#8FD0DD', 'M18 48q4-3 8 0t8 0M32 55q4-3 8 0')),
  },
  {
    name: 'Floor',
    shape: 'open',
    height: 0,
    body: diamond('#B9BFC4', dashes('#969EA5', 'M1 48L32 32.5 63 48')),
  },
  {
    name: 'Crate',
    shape: 'full',
    height: 32,
    body: `${cube('#DBA463', '#C1803F', '#A1652D')}${dashes('#7C4A1E', 'M1 17L32 33 63 17M32 33V63M4 22L28 57M60 22L36 57')}`,
  },
  {
    name: 'Stone',
    shape: 'full',
    height: 32,
    body: `${cube('#A9B3BA', '#86919A', '#6B767F')}${dashes('#5A646C', 'M0 32L32 48 64 32M16 24V40M48 24V40')}`,
  },
  { name: 'Slab', shape: 'full', height: 16, body: cube('#D9C9A3', '#B8A376', '#9A8659', 16) },
  {
    name: 'Hedge',
    shape: 'full',
    height: 32,
    body: `${cube('#5FA050', '#47823B', '#376A2E')}${dashes('#2C5625', 'M9 30h3M20 42h3M42 44h3M53 32h3M28 9h3M38 20h3')}`,
  },
]
/** The same crate as among the tiles, so the two go together. */
const crate = ISOMETRIC_TILES.find(({ name }) => name === 'Crate') as TileDrawing
const blockOf = (body: string) => ({
  ...{ width: 64, height: 64, tall: 32 },
  svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="256" height="256">${body}</svg>`,
})
const OUTLINE = 'fill="none" stroke="#2a1a22" stroke-width="1.6" stroke-linejoin="round"'
const EDGES = `<path d="M32 1L63 16.5V47.5L32 63 1 47.5V16.5ZM1 16.5L32 32 63 16.5M32 32V63" ${OUTLINE}/>`
/** What stands on one square in an isometric scene, for those that fill a square in a flat one. */
const BLOCKS: Record<string, Pick<Drawing, 'block'>> = {
  Crate: { block: blockOf(crate.body) },
  Stone: {
    block: blockOf(
      `${cube('#cfc8bd', '#b8b0a4', '#877d71')}${dashes('#6f665b', 'M1 32L32 47.5 63 32M16 24.5V40M48 24.5V40')}${EDGES}`,
    ),
  },
  Grass: {
    block: blockOf(
      `${cube('#5da35a', '#a06a3b', '#7a4c26')}<path d="M0 16L32 32 64 16V24Q60 30 56 27 52 33 48 31 44 37 40 35 36 41 32 38 28 41 24 35 20 37 16 31 12 33 8 27 4 30 0 24Z" fill="#4b8c49"/>${dashes('#8fd070', 'M22 14h5M36 20h5M38 9h4')}${EDGES}`,
    ),
  },
}
/** Room round each frame, so that no line is cut off at the edge. */
const ROOM = 2
function ofPack({ name, group, words, box, scale, looks, body, room = ROOM, trait }: PackPicture): Drawing {
  const [width, height] = box.map((side) => (side + 2 * room) * scale) as [number, number]
  const row = (frames: readonly string[]) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${(width / scale) * frames.length} ${height / scale}" width="${width * frames.length * 4}" height="${height * 4}" stroke="#2a1a22" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${frames
      .map((frame, i) => `<g transform="translate(${(i * width) / scale + room} ${room})">${frame}</g>`)
      .join('')}</svg>`
  const all = looks.flatMap(({ frames }) => frames)
  return {
    ...{ name, group, words, width, height, svg: row(all.slice(0, 1)) },
    ...(all.length > 1 && {
      sheet: {
        svg: row(all),
        looks: looks.map((look) => ({ ...look, frames: look.frames.length })),
      },
    }),
    ...(trait && { trait }),
    ...(looks[1]?.name === 'Walk' && { walks: true }),
    ...(body && {
      body: {
        ...{ x: (body[0] + room) * scale, y: (body[1] + room) * scale },
        ...{ w: body[2] * scale, h: body[3] * scale },
      },
    }),
  }
}
/** Where the first ten are in the panel, and other words for them. */
const PLACES: Record<string, [group: string, words: string]> = {
  Moth: ['Characters', 'animal insect butterfly fly player'],
  Crab: ['Characters', 'animal sea player'],
  Mothball: ['Monsters', 'enemy baddie cross face'],
  Jumper: ['To collect', 'clothes wool sweater'],
  Star: ['To collect', 'points gold'],
  Key: ['To collect', 'open door gold'],
  Bubble: ['To collect', 'round water'],
  Ball: ['To collect', 'round bounce'],
  Crate: ['In the way', 'box wood push block'],
  Tree: ['Outside', 'plant wood forest'],
}
/** Drawn larger than what stands beside them. The scale is in tools/shelf/README.md, "Sizes". */
const PARTS: Record<string, number> = {
  ...{ Moth: 0.6, Crab: 0.6, Fisher: 0.9, Porter: 0.85, Cat: 0.55, Gull: 0.55, Fish: 0.8, Knight: 0.85 },
  ...{ Robot: 0.85, Snail: 0.5, Bee: 0.55, Slime: 0.7, Bat: 0.6, Spider: 0.7, Jumper: 0.5, Star: 0.5 },
  ...{ Key: 0.75, Coin: 0.8, Heart: 0.7, Apple: 0.6, Shell: 0.6, Letter: 0.8, Bottle: 0.55, Lantern: 0.6 },
  ...{ Bell: 0.5, Boot: 0.6, Bucket: 0.6, Rope: 0.6, Gem: 0.8, Potion: 0.55, Sword: 0.6, Shield: 0.6 },
  ...{ Scroll: 0.7, Cake: 0.5, Torch: 0.6, Bomb: 0.55 },
}
const GROUPS = [
  ...['Characters', 'Monsters', 'To collect', 'In the way'],
  ...['Space', 'To show the way', 'Outside'],
]
export const PICTURES: readonly Drawing[] = [
  ...DRAWN.map((each): Drawing => {
    const [group = '', words = ''] = PLACES[each.name] ?? []
    return { ...each, group, words, ...(each.name === 'Crate' && { trait: 'solid' }) }
  }),
  ...[...HARBOUR, ...WILDS].map(ofPack),
]
  .map((each) => ({
    ...{ ...each, ...BLOCKS[each.name] },
    ...(PARTS[each.name] === undefined ? {} : { part: PARTS[each.name] as number }),
  }))
  .sort((a, b) => GROUPS.indexOf(a.group ?? '') - GROUPS.indexOf(b.group ?? ''))

/** Eight tiles in a row, as one sheet. */
export const sheetOf = (tiles: readonly TileDrawing[], size: number): Drawing => ({
  name: 'Plain tiles',
  width: size * tiles.length,
  height: size,
  svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size * tiles.length} ${size}" width="${size * tiles.length * 4}" height="${size * 4}">${tiles
    .map(
      ({ body }, i) =>
        `<svg x="${i * size}" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${body}</svg>`,
    )
    .join('')}</svg>`,
})

/** One colour for each tile, going round the wheel. Solid ones are darker, and stand up as blocks. */
export const plainShapes = (
  tiles: readonly { shape: TileDrawing['shape']; height: number }[],
  isometric: boolean,
): TileDrawing[] =>
  tiles.map(({ shape, height }, i) => {
    const colour = (light: number) => `hsl(${(150 + i * 47) % 360} 35% ${light}%)`
    const solid = shape === 'full'
    const body = !isometric
      ? square(colour(solid ? 42 : 68))
      : solid
        ? cube(colour(58), colour(44), colour(34), Math.min(32, Math.max(4, height)))
        : diamond(colour(68))
    return { name: `Tile ${i + 1}`, shape, height, body }
  })
