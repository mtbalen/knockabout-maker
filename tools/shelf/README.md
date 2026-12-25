# tools/shelf: builds the library that the editor offers

`node tools/shelf/build.ts` reads `shelf/` and writes `shelf/built/`. The same input gives the same bytes, on every
computer. `node tools/shelf/check.ts <set folder>` checks one set of pictures and says in plain words what is wrong.
`node tools/shelf/check.ts <set folder> --page out.html` also makes a page that shows every item, playing its Looks.

```
shelf/
  sources/<source>.json    who made it and where it is from: the legal record. Nothing without one goes in
  art/<set>/set.json       one set of pictures: what is in it. THIS IS WHAT THE PAINTERS WRITE
  art/<set>/*.svg, *.png   its files, in the same folder or in folders below it
  sounds.json, music.json  which sounds and tracks, with their names and words
  heard.json               what the people who listened said: yes, no, another mood
  packs.json               `starter`: the few sets whose files all come with a first visit
                           `leftOut`: names of pieces that stay out of the library, in every view
                           `first`: what is seen first in each view; `themes`: sets, borrowed pieces (`also`) and music that belong together
  built/                   what the editor serves as shelf/: docs/spec/06 section 6. Never edit it by hand
```

Other tools: `node tools/shelf/build.ts --check` looks through `shelf/built/` and needs no raw material; `--measures` prints
how alike sounds are and how well the music joins. `node tools/shelf/holes.ts` prints which of 500 words that a child may
type find nothing (`child-words.txt`). `node tools/shelf/listen.ts <folder>` makes the page for listening, one small file for each sound. Other words for
the same thing are in `packages/editor/src/shelf/search.ts`. Encoded files are remembered in `node_modules/.cache`.

## A set of pictures

One folder for each set, `shelf/art/<set>/`, where `<set>` is a short name in small letters, digits and hyphens. A set
is a place or a theme, such as `harbour` or `haunted-house`: things that look good together in one game. 12 to 60
items. Never put one item in two sets.

```jsonc
// set.json
{
  "set": "haunted-house", // the same as the folder
  "title": "Haunted house", // what the maker reads: 1 to 3 words
  "about": "Ghosts, creaking doors and a moon",
  "source": "knockabout-art", // a file in shelf/sources. Use "knockabout-art" for what is drawn for us
  "style": "drawn", // drawn (our flat pictures with a line), rendered (from 3D models) or pixel
  "view": "side", // side, top (from above) or isometric
  "density": 4, // picture pixels of a PNG for each unit of the game. Leave it out if all are SVG
  "items": [
    /* see below */
  ]
}
```

### Files

- **SVG** is best for drawn pictures. It needs a `viewBox`; one unit of it is one unit of the game, unless the item says
  `"scale"`. No text, no `<image>`, no `<use>` of another file, no scripts, no `<style>`, no filters, no fonts. Plain
  shapes, paths, groups, gradients, clip paths and opacity.
- **PNG**, 8 bits, with a clear background, for rendered and pixel pictures. For `rendered`, `density` is 4: a crate that
  is 32 units wide is 128 pixels wide. For `pixel`, it is 1 (or 2): the picture stays exactly as it is.
- Every file named in `set.json` exists, and every file in the folder is named there. Paths are relative to the folder,
  with `/`.
- **All frames of one item have the same size**, and what stands still stays at the same place in each of them. Leave
  2 units of room around the drawing, so that no line is cut off, except for tiles and blocks, which fill their frame.
- The builder cuts each Look to what is drawn in it, and moves the anchor with it: positions are always those of your file.

### An item that becomes a Thing: `"kind": "thing"`

```jsonc
{
  "id": "ghost", // small letters, digits, hyphens. Unique in the set. Never reused for something else
  "kind": "thing",
  "name": "Ghost", // 1 to 3 words, a capital first. Unique in the set. Never a known character's name
  "description": "A round white ghost with a surprised face", // one line, for people who cannot see it
  "words": "spirit spook boo scary halloween monster enemy", // what else a child of nine might type. 4 to 10 words
  "group": "Creatures", // see "Groups"
  "looks": [
    { "name": "Usual", "frames": ["ghost.svg"] },
    { "name": "Float", "fps": 6, "frames": ["ghost-1.svg", "ghost-2.svg", "ghost-3.svg"] },
    {
      "name": "Gone",
      "fps": 10,
      "repeats": "once",
      "frames": ["puff-1.svg", "puff-2.svg"],
      "letsThrough": true
    }
  ],
  "traits": ["pathFollower"], // what it is for in a game. May be left out
  "body": [6, 8, 28, 30] // what bumps into things: x, y, width, height, in units from the corner of the frame
}
```

- **looks.** The first is what it looks like when it is placed. Give the names our editor knows, where they fit: `Usual`,
  `Walk`, `Jump`, `Fall`, `Hurt` (is hit), `Attack` (hits), `Down` (lies there), `Open`, `Closed`, `On`, `Off`. `fps` is
  pictures in a second, 6 to 24; leave it out for one frame.
  `repeats`: `loop` (if left out), `once`, or `backAndForth`. `letsThrough`: nothing bumps into it, such as an open door.
- **frames** may also be a strip, with all frames in a row, left to right:
  `"frames": { "strip": "ghost-float.png", "count": 6 }`.
- **facings**, for things that are seen from above or isometric and turn. In place of `frames`:
  `"facings": [ [frames to the east], [south], [west], [north] ]`: 4 or 8 lists, **clockwise, beginning with east**
  (to the right). With 8: east, south-east, south, south-west, west, north-west, north, north-east. In isometric sets
  these are directions **on the ground**: east on the ground goes down to the right of the screen. A list may be a strip, or
  `{ "mirrorOf": 0 }` for the mirror picture of facing 0. One PNG with the facings as rows is
  `"facings": { "sheet": "hero-walk.png", "columns": 8, "rows": 4 }`. If some are mirrored, `"rows"` counts those that are
  drawn, and `"order"` says what each facing is: `"rows": 3, "order": [0, 1, { "mirrorOf": 0 }, 2]`. A number is a row of the
  sheet, counted from 0; `mirrorOf` is a facing. One Look may have plain `frames` where the others have facings.
- **body.** Leave it out if what is drawn is what bumps. Give it for anyone with arms, hats or tails, for trees (the
  trunk, seen from above) and for hats of mushrooms. `"body": "round"` is a circle around what is drawn. `"body": "none"`:
  scenery that nothing touches. With `"scale"`, give it as you read it off your own drawing. Pick-ups may be a little larger than they look, dangers a little smaller.
- **ground**, isometric only, in place of `body`: what it covers on the ground, in units on the ground scale, measured from
  the anchor. `"ground": [-20, -8, 40, 16]` is a box: x to the east and y to the south of its top left corner, then width and
  depth. `"ground": 9` is a circle of that radius around the anchor, good for people. `"body": "none"` still works.
- **traits**, from this list, as names or as `{ "type": "bouncer", "settings": { "speed": 160 } }`:
  `platformWalker` (the player from the side; `"settings": {"controlledBy": "patrol"}` for a creature that walks up and
  down), `topDownMover` (the player from above), `projectile` (a shot: it ends at something solid or outside the scene, unless `lifetime` says after how many seconds), `bouncer` (a ball), `pathFollower`, `chaser`, `car`,
  `solid` (walls, crates, ground), `oneWayLedge` (thin platforms), `draggable`, `cameraTarget` (with a player), `screenWrap`
  (a space ship), `fades` (a puff of smoke). Coins, keys and scenery have none.
- **scale**, if a unit of the SVG is not a unit of the game: `"scale": 1.5` makes it half as large again.
- **anchor**, `[x, y]`, in units from the corner of the frame: the point that stays in place when the Look changes or turns.
  Isometric: the middle of the foot on the ground; if left out, the middle of the lowest edge of what is drawn, a sixth of
  its width up. In other views, if left out, the middle of the frame. The same for all Looks of an item. **solidHeight** (isometric only): how tall it is, in units on the
  ground scale, where a square is 32; if left out, 0.8 of its drawn height.
- **from**: only for pictures rendered from somebody's model: the sources of the models, `["kaykit-dungeon-remastered"]`.
  They are named in the Shelf and in the credits beside us. Every kind of item may have it, and must if it is so.
- **sounds**: ids or everyday words of sounds that suit it, `["squeak", "boo"]`. May be left out.

**Sizes** in units, of the figure itself without the clear edge of its frame, so that all sets fit each other. A tile,
crate or block 32 × 32. A grown person about 48 high, a child 36, an ogre or giant 62 and more. Creatures: small (cat, hen,
crab, slime) 14 to 24 high, middle (dog, sheep, wolf) 24 to 34, big (horse, cow, bear) 40 to 56, very big (elephant, dragon)
64 to 100. A pick-up 14 to 22: larger than life, to be seen and hit, as are mouse, snail and ladybird. A door 64 high, a
table 24, a chair 32, a tree 90 to 140, a car 80 long. Sets for whole-screen games, such as the classic ones, have a scale of
their own. Larger than 256 × 256 is a backdrop.

### Tiles to paint with: `"kind": "tiles"`

```jsonc
{
  "id": "castle-walls",
  "kind": "tiles",
  "name": "Castle walls",
  "description": "Grey stone in ten pieces, with a grass top and slopes of rubble",
  "words": "stone brick ground floor wall castle",
  "group": "Tiles",
  "tile": [32, 32], // one tile, in units. Isometric: [64, 64], the diamond (64 × 32) at the bottom
  "columns": 5, // the sheet has the tiles in rows, left to right, without gaps
  "file": "castle-walls.svg", // SVG: columns × 32 wide. PNG: the same times the density
  "first": 3, // the tile to begin painting with, counted from 1: one that looks right next to itself. Else the first
  "tiles": ["full", "full", "ledge", "open"] // one for each tile, in reading order:
  // full: solid. ledge: can be jumped through from below. open: only to look at
}
```

Tiles meet without a seam: what leaves at the right edge comes in at the left edge, with **no outline around the tile
itself**. A good set has: the inside; the top edge, left, right and bottom edge; four corners; two or three other insides
so that a large wall does not look like wallpaper. In isometric sets a tile may be `{ "shape": "full", "height": 32 }`.
Instead of `file` you may give one file for each tile: `"files": ["a.svg", "b.svg", …]`, all of one size.

### A backdrop: `"kind": "backdrop"`

```jsonc
{
  "id": "moonlit-hills",
  "kind": "backdrop",
  "name": "Moonlit hills",
  "description": "Dark blue hills under a large moon",
  "words": "night sky moon spooky background",
  "group": "Backdrops",
  "size": [640, 360], // what the player sees at once. Always this
  "colour": "#1b2340", // for the scene behind it
  "layers": [
    // back to front: 1 to 4
    { "file": "hills-sky.svg", "follows": 0 }, // 0: stays still on the screen, as the sky does
    { "file": "hills-far.svg", "follows": 0.3 }, // goes by at 0.3 of the speed of the ground
    { "file": "hills-near.svg", "follows": 0.6 }
  ]
}
```

Each layer is 640 × 360 (a PNG at density 2: 1280 × 720). A layer that moves **joins itself**: its left edge continues its
right edge, because it is laid side by side. Behind the first layer nothing shows. Nothing in a backdrop looks like
something to stand on: paler, less contrast, no dark outline.

### Groups

People, Creatures, Food, Pick-ups, Ground and blocks, Buildings, Nature, Furniture, Vehicles, Machines, Dangers, Shots and
effects, Buttons and signs, Tiles, Backdrops. Nothing else.

### What does not go in

Known characters, brands, logos, flags, realistic guns, blood, religious signs, writing of any kind. Nothing copied or
traced. Pictures that differ from another only in colour: one of them is enough, unless the colour matters in a game (keys,
gems, doors, teams).

## A source: `shelf/sources/<source>.json`

```jsonc
{
  "id": "knockabout-art",
  "title": "Pictures drawn for Knockabout",
  "author": { "name": "Knockabout", "url": "https://knockabout.example/" },
  "sourceUrl": "…", // the page that states the licence
  "licence": "CC0-1.0", // only this. Fonts may also be OFL-1.1
  "evidence": {
    "quote": "…",
    "archiveLicence": "…",
    "archiveSha256": "…",
    "checkedOn": "2026-12-24",
    "checkedBy": "…"
  },
  "authorship": "original",
  "ai": "disclosed", // ours are made by AI agents, and the Shelf and the credits say so.
  // From outside only "none-declared" goes in: 05 section 7
  "status": "active" // hold or removed: nothing of it is built
}
```

The painters do not write this file. If something comes from anywhere else than their own work, they say so and stop. Never
write that a picture is hand-drawn.
