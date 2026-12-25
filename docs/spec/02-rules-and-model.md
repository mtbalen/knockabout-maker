# 02. Rules and model

Follows the brief. This file owns the project document and the meaning of rules. 03 owns how traits move things and how the step runs. 04 owns how rules look. Everything is **v1** unless marked **later** or **no**.

Contents: 1 document, 2 missing references, 3 Values, 4 views, height and facing, 5 the step, 6 picking, 7 rules, 8 worked examples, 9 conditions, 10 actions, 11 formulas, 12 traits, 13 example project, 14 the six games, 15 open questions.

## 1. The project document

A `.knock` file is a zip holding `project.json`, which is one `ProjectDoc`, and the files it lists. 06 gives the layout and size limits. Units: pixels of the view, called *units* where picture pixels are also meant; y down, degrees clockwise with 0 along +x, seconds. Speeds are px/s. A Copy's position is its Look's anchor.

```ts
type Id = string            // see "Ids"
type ProjectId = Id; type SceneId = Id; type LayerId = Id; type ThingId = Id; type LookId = Id
type ValueId = Id; type GroupId = Id; type PlacementId = Id; type RuleId = Id; type AssetId = Id
type ControlId = Id; type TilesetId = Id; type PathId = Id
type Serial = number               // a running Copy; never stored in a document. See "Ids"
type Colour = string                 // '#rrggbb'

interface ProjectDoc {
  format: 1                          // whole number, see "Versions"
  id: ProjectId
  title: string
  author: string
  viewSize: { width: number; height: number }    // default 640 x 360
  picture: 'pixel' | 'smooth'        // new projects: 'smooth'. See "Sharp pictures"
  barColour: Colour
  firstScene: SceneId
  scenes: Scene[]                    // the order used by "go to the next scene"
  things: Thing[]                    // project-wide, not per scene
  groups: Group[]
  values: ValueDef[]                 // Project Values
  controls: Control[]
  paths: Path[]                      // project-wide; points are offsets, so any scene can use them
  tilesets: Tileset[]
  palette: Colour[]                  // at most 32: the maker's swatches; never applied to a picture
  sharedRules: Rulebook
  assets: Asset[]
  remembers?: boolean                // absent: yes. A finished game goes on where its player stopped
}

interface Scene {
  id: SceneId; name: string
  view: SceneView
  width: number; height: number      // of the ground, in both views
  background: Colour
  music?: AssetId                    // starts when the scene does
  layers: Layer[]                    // back to front
  copies: CopyPlacement[]            // order is creation order
  values: ValueDef[]                 // Scene Values
  useSharedRules: boolean            // default true
  rules: Rulebook
  cameraStart: { x: number; y: number }          // the point on the plane at the centre of the view
  fadeFor?: ('player' | ThingId | GroupId)[]     // isometric only: fade scenery that hides these.
                                                 // default ['player']; [] is off. See 03, section 7
}

interface SceneView {
  kind: 'flat' | 'isometric'
  tile: { width: number; height: number }        // on the ground; isometric uses width for both.
}                                                // 32 x 32 draws as a 64 x 32 diamond

interface Layer {
  id: LayerId; name: string
  fixed: boolean                     // fixed to the screen; see section 4
  parallax: { x: number; y: number } // 1 moves with the scene; ignored if fixed
  opacity: number                    // 0 to 100
  visible: boolean                   // when the scene starts
  liesOnGround?: boolean             // isometric only: Copies of no height here are marks on the ground. Default false; 03, section 7
  editor?: { hidden?: boolean; locked?: boolean }
  tiles?: TileMap
}

interface TileMap {
  tileset: TilesetId
  columns: number; rows: number
  cells: string                      // the ground: base64, unsigned 16-bit little-endian, row by row.
                                     // 0 is empty, n is tile n-1
  blocks?: Block[]                   // what stands on it; sorted by row, column, at
}
type Block = [column: number, row: number, at: number, tile: number]
                                     // "at" is the height of its base, so gaps and bridges are possible

interface Tileset {
  id: TilesetId; name: string; image: AssetId
  view: 'flat' | 'isometric'
  tileWidth: number; tileHeight: number          // of one cell of the image, in picture pixels
  margin: number; spacing: number                // in picture pixels
  density?: number                               // picture pixels per unit, 0.25 to 16. Default 1
  tiles: { shape: 'open' | 'full' | 'ledge'; height: number }[]     // height: how tall it is as a block
}

interface Path { id: PathId; name: string; points: { x: number; y: number }[] }   // the first point is always (0, 0)
                                     // offsets along the ground from the starting position of the Copy that follows it

interface Thing {
  id: ThingId; name: string
  plural?: string                    // for "those Sheep"; if absent, the editor adds an "s" to name
  kind: 'picture' | 'text' | 'button'
  looks: Look[]                      // a text Thing may have none
  traits: TraitAttachment[]          // at most one of each type
  values: ValueDef[]                 // each Copy gets its own
  groupValues?: Record<ValueId, ValueData>       // this Thing's starting values for its Groups' Values
  text?: { content: Expr; font?: AssetId; size: number; colour: Colour
           align: 'left' | 'centre' | 'right'
           width: number; height: number }           // required for text and button, absent for picture
  neverFades?: boolean               // default false: may be faded by a scene's fadeFor
  shadow?: boolean                   // isometric only: true always, false never; absent, 03's usual rule (section 7)
  note?: string
}

interface Look {
  id: LookId; name: string
  madeFor: 'flat' | 'isometric' | 'both'
  facings: Facing[]                  // 1, 4, 8 or 16. Entry i is for direction i * 360 / count
  fps: number
  repeats: 'loop' | 'once' | 'backAndForth'
  density?: number                   // picture pixels per unit, 0.25 to 16. Default 1. For all its frames
  anchor: { x: number; y: number }   // in units, from the top left of the frame
  shape: { kind: 'box'; x: number; y: number; w: number; h: number }      // top left, from the anchor
       | { kind: 'circle'; x: number; y: number; r: number }              // centre, from the anchor
       | { kind: 'none' }            // never touches anything
  solidHeight: number                // from the ground up; used in isometric scenes only
  fillFrom?: 'bottom' | 'top' | 'left' | 'right'     // the side the property "fill" grows from; default 'bottom'
  faces?: number                     // degrees: where the picture looks while its Copy is not turned. Absent: 0, right
  sound?: LookSound                  // heard while this Look is showing
}
interface LookSound {
  sound: AssetId
  volume?: number                    // 0 to 100, default 100
  plays: { kind: 'steady' }                          // loops: a machine, a fire
       | { kind: 'bySpeed'; fullSpeed: number }      // loops, higher and louder with speed: an engine
       | { kind: 'everyDistance'; distance: number } // once for each so many units travelled: footsteps
}
type Facing = { frames: Frame[] }
            | { mirrorOf: number }   // the entry to flip left to right; it must have frames of its own
            | null                   // not drawn: use the nearest drawn one, clockwise first
interface Frame { image: AssetId; x: number; y: number; w: number; h: number; hold?: number }
                                     // a rectangle in an image, in picture pixels; hold = how many beats it stays, default 1

type TraitType = 'platformWalker' | 'topDownMover' | 'projectile' | 'bouncer' | 'pathFollower' | 'chaser'
               | 'car' | 'solid' | 'oneWayLedge' | 'draggable' | 'cameraTarget' | 'screenWrap' | 'fades'

interface TraitAttachment {
  type: TraitType
  on: boolean                        // at the start; for movers see section 12
  settings: Record<string, SettingData>          // missing keys take 03's defaults
}
type SettingData = number | boolean | string     // a string is an option or an id

interface ValueDef {
  id: ValueId; name: string
  type: 'number' | 'text' | 'yesNo'
  start: ValueData
  saved?: boolean                    // Project Values only
  note?: string
}
type ValueData = number | string | boolean

interface Group {
  id: GroupId; name: string
  things: ThingId[]                  // Things only; Groups do not contain Groups
  values: ValueDef[]                 // every Copy of every member gets these
}

interface CopyPlacement {
  id: PlacementId; thing: ThingId; layer: LayerId
  x: number; y: number               // on the ground, or on the screen in a fixed layer
  height?: number                    // default 0
  facing?: number                    // default 0
  z?: number                         // flat scenes and fixed layers only: z, then creation order. Default 0
  angle?: number; size?: number; opacity?: number; visible?: boolean     // 0, 100, 100, true
  fill?: number                      // 0 to 100, default 100: how much of the picture is drawn
  flipX?: boolean; flipY?: boolean
  look?: LookId
  text?: Expr
  values?: Record<ValueId, ValueData>            // where they differ from the Thing's start
  traits?: Partial<Record<TraitType, { on?: boolean; settings?: Record<string, SettingData> }>>
}

interface Control {
  id: ControlId; name: string; player: 1 | 2
  role?: 'left' | 'right' | 'up' | 'down' | 'action1' | 'action2' | 'pause'   // what traits listen to
  keys: string[]                     // KeyboardEvent.code
  gamepad: string[]                  // names from 03
  touch?: boolean                    // false: no round button on a touch screen. Absent for one
}

interface Asset {                    // 05's record
  id: AssetId; name: string
  kind: 'image' | 'sound' | 'music' | 'font'
  file: string                       // 'assets/<sha256>.<ext>'
  bytes: number
  author: string
  sourceUrl: string                  // '' if there is none, as for a drawing
  licence: string                    // SPDX identifier, or 'custom'
  licenceText?: string               // required if 'custom'
  origin: 'shelf' | 'import' | 'drawn'
  shelfId?: string; revision?: number            // Shelf items only
  width?: number; height?: number    // images
  seconds?: number; loopStart?: number; loopEnd?: number      // audio, in seconds
}

interface Rulebook { items: (Rule | Section | Note)[] }
interface Section {                  // one level only
  kind: 'section'; id: Id; name: string; collapsed?: boolean; off?: boolean; items: (Rule | Note)[]
}
interface Note { kind: 'note'; id: Id; text: string }

interface Rule {
  kind: 'rule'; id: RuleId
  off?: boolean
  note?: string
  otherwise?: boolean                // runs only if the rule before it did not match
  when: (Condition | AnyOf)[]        // all must hold; empty means always
  pace?: { kind: 'once' } | { kind: 'atMostEvery'; seconds: Expr }
  loop?: { kind: 'each'; of: ThingRef } | { kind: 'repeat'; times: Expr }
  do: Action[]
  rules?: Rule[]                     // nested; at most two levels below a top rule
}

interface Condition { id: Id; test: string | null; with: Params; not?: boolean; off?: boolean }
interface AnyOf { id: Id; any: Condition[][]; off?: boolean }     // any branch; within a branch, all
interface Action { id: Id; act: string | null; with: Params; off?: boolean; juice?: Juice }     // Juice: 07, section 1

type Params = Record<string, Param>
type Param = Expr | ThingRef | ValueRef | null   // null is an unfilled gap
type Expr = number | boolean | string | { f: string }              // a plain value, or a formula (section 11)
interface ThingRef { ref: ThingId | GroupId | AnyTrait; as?: 'other' | 'new' }
interface ValueRef { value: ValueId; of?: ThingRef }                // "of" for a Copy's Value
type AnyTrait = `any_${TraitType}`   // "anything Solid"
```

The catalogue (sections 9 and 10) gives the kind of each parameter. So a plain string in a `text` gap is text, and in a `scene` gap is a scene id.

Shelf items carry a `Thing` with suggested traits, as 05 says. They never carry rules. There is one asset record per picture or sound; two records may share a file.

### Ids

- Form: a letter prefix, `_`, then 1 to 32 of `A-Z a-z 0-9 _ -`. New ids use 10 random lower-case letters and digits. Prefixes: `p s l t k v g c r x a i u h` for project, scene, layer, Thing, Look, Value, Group, Copy, rule (also section and note), condition or action, asset, control (input), tileset and path.
- Only `t_`, `g_`, `v_` and `any_` carry meaning: formulas use them to tell a Copy from a Value.
- Ids are unique in the whole project and never change. Names are only labels, so renaming touches one place. Two Things may share a name; the editor warns.
- A placement in a document has a text `PlacementId`. A running Copy has a separate number, its **`Serial`**: 1, 2, 3 and so on in creation order, never reused during a run. "First" and all ordering, here and in 03, mean lowest Serial. Placed Copies are created in `copies` order. A running Copy remembers the `PlacementId` it came from, if any, but nothing is ever sorted by it.
- `ProjectId` identifies a project in browser storage. Opening a file whose id is already there never overwrites anything: see 06, section 5.

### Sharp pictures

**Density** says how many picture pixels make one unit. A frame of 256 × 256 at density 4 is 64 × 64 in the game, just as a frame of 64 × 64 at density 1 is. So:

- **In picture pixels:** `Frame` x, y, w, h; a tileset's `tileWidth`, `tileHeight`, `margin` and `spacing`.
- **In units:** everything else, including the anchor, shape, solid height, tile heights, positions and speeds. Density changes none of them, nor fill, contacts or the state hash.
- Size in the game = picture pixels ÷ density, worked out in one place and never rounded.

Without the field, density is 1, so older projects are unchanged. Different Looks and tilesets may differ, but all frames of one Look share a density. Swapping a drawing for one twice as sharp means new frame rectangles and twice the density, and nothing else. Out of range is repaired to the nearest limit. *Warn* if a tileset's cell divided by its density is not a whole number, or if a `pixel` project has a density other than 1.

**`picture`** is `smooth` for a new project; `pixel` is offered beside it. In a smooth project, pictures of density exactly 1 keep hard square pixels, so a small drawing from the pixel editor stays crisp. Any other density is smoothed. 03, section 4, says how.

**The palette** is the maker's own swatches for the pixel editor and for colour settings. Pictures are never checked against it, reduced to it or recoloured by it. Smooth pictures hold as many colours as they like. It may be empty.

### Sound of a Look

`sound` is heard while its Look is showing, so *show Look* is also how a rule turns an engine or machine on and off. Walk has footsteps and Stand has none. It is **presentation only**: no rule can detect it, it is outside the state hash, and adding or removing it changes nothing in the game. 03, section 9, gives pitch, volume and limits. Speed means the Copy's own speed along the ground, not what carries it. `sound.stopAll` does not stop it. `fullSpeed` is 1 to 1000 and `distance` 4 to 1000; numbers outside are repaired to the nearest limit.

### Size of text and buttons

The simulation may not measure text, because fonts differ between browsers. So a text or button Thing states its `width` and `height`, in pixels. That box, centred on the Copy's position, is its hit shape. It scales with the Copy's size and has a solid height of 0. Words wrap at the width and are centred vertically. If they do not fit they are still drawn in full, and the Stage says so; the box does not grow. A Look, if there is one, is drawn behind the words, and its shape is not used. The editor suggests a box when the words are first typed.

### Versions

`format` goes up by one whenever a field is added, removed or changes meaning. There is one number, not one per part. `knock.json` repeats it. View, height, footprint and facings are in format 1.

- Opening an older file runs `migrate1to2`, `migrate2to3` and so on, in order. Each is a pure function from JSON to JSON, with a stored before-and-after test file.
- A newer `format` is refused, with 04's "newer file" message. We do not guess.
- **Before the first public release, `format` stays 1.** Until then it may gain fields, but only optional ones whose default is the old behaviour, so every existing file stays valid. `fadeFor`, `neverFades`, `shadow`, a layer's `liesOnGround`, `fillFrom`, `fill`, `remembers`, a Control's `touch`, `density`, a Look's `sound` and `faces`, and sixteen facings came in this way.
- Unknown fields are refused, as 06 asks, because `format` always announces them.
- New conditions, actions, traits and settings do not raise `format`. They are words, not fields. An older version keeps a word it does not know, marks those rules unfinished, and saves them back unchanged.

### Validation

`validate(json)` returns the project and a list of findings. It runs on opening, on hot replace, and in the editor after each edit.

| Level | Examples | Result |
|---|---|---|
| **Refuse** | Not JSON; `format` missing or newer; wrong shape; unknown field; over 06's limits; `file` not of the form above | Does not open |
| **Repair**, and say so | A text or button without a usable width or height (160 x 32); duplicate id (the later one gets a new id); number out of range (clamped) or not finite (default); `firstScene` missing (use the first); no scenes (add one); two movers on (keep the first); Copy in a missing layer (use the first); blocks overlapping in a cell (keep the lower); a mirror of a mirror (treat as not drawn) | Opens |
| **Unfinished** | A gap, except for a sound or music; a missing reference; a formula that does not parse or has the wrong type; `not` on a moment; nesting too deep; `otherwise` with nothing before it | That rule is skipped |
| **Warn** | See section 7, "Warnings" | Runs |

## 2. Missing references

Deleting something never deletes what mentions it. 04 lists the uses first. The reference stays in the document, shown as a missing name, so undo and re-matching work.

| What is missing | At run time |
|---|---|
| Anything a rule mentions, even inside a formula | The whole rule is **unfinished**: it and its nested rules are skipped. The rest of the Rulebook runs. An unfinished nested rule skips only itself |
| A placed Copy's Thing | The Copy is not created |
| A placed Copy's Look | The Thing's usual starting Look |
| An image, sound or font, including a sound in juice or on a Look | 03's checkerboard, silence or default font |
| Nothing: the gap for a sound or music is still empty | Silence, and a warning. The rule runs, its other actions in their order. *Play music* leaves the music that is playing |
| The Thing in juice's `on` | The rule is unfinished, like anything else a rule mentions |
| A trait's target, path or Group | The trait has no target, so its Copy stays still |
| A layer in "create" | The Thing's usual layer (section 10) |
| A Thing in a Group, or in a scene's `fadeFor` | Ignored |
| An unknown trait or setting | Ignored and kept |

Skipping the whole rule is deliberate. Half a rule can do harm: "take 10 coins, then open the Gate" must not take the coins if there is no Gate.

**Off** is different. A condition or action marked off is ignored, as if absent, and its gaps do not matter. If a rule has conditions and all are off, the rule does not run. Otherwise turning off its only condition would make it run 60 times a second.

## 3. Values

| Where | Declared in | Created | Ends |
|---|---|---|---|
| Copy | Thing or Group | With the Copy | With the Copy |
| Scene | Scene | On each entry, including a restart | On leaving |
| Project | Project | When the game starts | When the game ends or restarts |
| Project, `saved` | Project | Loaded at game start, else `start` | Never, except by "forget saved values" |

- Copies do not travel between scenes. To carry something across, put it in a Project Value.
- A saved Value is an ordinary Project Value that is also written out. At the end of a step in which one changed, the runtime raises `savedValuesChanged` with all of them, and the host stores them, keyed by project id. The simulation never waits. The editor keeps its own set, apart from exported games.
- "Restart the game" resets all Project Values except saved ones.
- On load, a stored entry is used only if its id exists, is still `saved` and has the same type. Loaded values are part of a replay's start.
- **High score** needs one saved number, Best, and one rule: *when Score is above Best, do set Best to Score*. A ranked table needs lists: **later**.
- **A half-finished game goes on where it was left.** A finished game keeps the exact moment at which its player stopped, apart from saved Values, and offers "Go on" next time. Saved Values win over it. `remembers: false` in the project switches it off. See decisions/go-on.md.
- **Types never change.** A rule that writes the wrong type is unfinished. Numbers are doubles. Text is cut at 10,000 characters.

A Group's Values give its members something in common. "Baddies' Health" works on a Crab and on a Gull. Two Things that each have their own Value called Health have two unrelated Values.

## 4. Views, height and facing

A scene is **flat** or **isometric**. The simulation is the same: a plane with x and y. In a flat scene the plane is the picture. In an isometric scene it is the ground, seen at a slant.

```
screenX = x - y                      x = screenY + height + screenX / 2
screenY = (x + y) / 2 - height       y = screenY + height - screenX / 2
```

One pixel of height is one pixel up the screen. These use only exact arithmetic. 06's `view/` is the only code that contains them.

### Directions

Stored as an angle, never as a word. 04 words it by view.

| Angle | On the plane | Flat | Isometric | On an isometric screen |
|---|---|---|---|---|
| 0 | +x | right | east | down-right |
| 45 | +x +y | down-right | south-east | down |
| 90 | +y | down | south | down-left |
| 135 | -x +y | down-left | south-west | left |
| 180 | -x | left | west | up-left |
| 225 | -x -y | up-left | north-west | up |
| 270 | -y | up | north | up-right |
| 315 | +x -y | up-right | north-east | right |

### What place words mean

| Idea | Flat | Isometric |
|---|---|---|
| Position, speed, distance, path | On the plane | The same, along the ground. **Height never counts in a distance** |
| "Left of", "right of" | Compare x | The same comparison, worded "west of", "east of" |
| "Above", "below" | Compare y | Never used for places: y is worded "north of", "south of". Height is worded "higher", "lower", "over", "beneath" |
| Outside the scene, at its edge, keep inside | Hit shape against the scene's rectangle | Footprint against the ground's rectangle. Height is ignored, so a raised Copy is not outside |
| Side of the scene | 0 right, 90 bottom, 180 left, 270 top | 0 east, 90 south, 180 west, 270 north |
| `[pointer.x]`, `[pointer.y]` | The point under the pointer | The point on the ground, at height 0, under the pointer |
| The pointer is over a Copy | It is inside the hit shape | It is inside the *solid* as drawn: the footprint's box, raised from the Copy's height to the top of its solid height. So pressing a tall Copy's head works |
| On screen | The hit shape meets the view | The solid, as drawn, meets the view. So this can differ between views |

If several Copies are under the pointer, the one drawn in front counts. That uses 03's `pickAt`. Blocks and tiles do not cover Copies for this purpose.

**Ground layers and screen layers.** A layer that is not fixed and has parallax 1 is a *ground layer*. In an isometric scene all ground layers share one sorted space. With `liesOnGround`, every Copy of no height on such a layer is drawn as a mark on the ground, however high its picture rises: snow, rugs, spilt oil. **Fixed layers** hold scores and buttons: in both views their Copies use screen pixels from the top left of the view and are drawn flat. In an isometric scene a layer with any other parallax is drawn flat too, for backdrops. Copies on fixed layers are a separate world: they never touch, near, face or target one on another kind of layer. Otherwise a score at (320, 24) would bump into a Crab at (320, 24).

### Height

Every Copy has a height, 0 or more. Its **height range** runs from its height up to its height plus its Look's solid height, counted as at least 1. In an isometric scene two Copies touch only if their footprints overlap **and** their height ranges overlap. Ranges that only meet do not overlap: a lamp at height 32 on a table 32 tall does not touch it.

A block works the same way: a `full` tile blocks from its `at` up to `at` plus its height. A `full` tile in `cells` starts at 0. So one test decides both that a Solid blocks and that a walker passes under a bridge.

**In flat scenes heights are kept but ignored** for contact and drawing. The same applies to blocks: all count as standing on the ground, and the highest is drawn. Changing the view therefore loses nothing. Copies and rules that never use height behave the same in both views.

A Copy **hovers** at the height it is given, with one exception: **if its underside is exactly at the top of a Solid or full block beneath it, it rests on it.** It then touches it, is carried by it, and falls if it goes. This is decided when the scene starts, when the Copy is created, and when a rule sets or changes its height or sends it home, not as it moves about. So a crate placed on a lift rides the lift, and a balloon placed one pixel higher does not. Coming to rest this way is not "lands".

A Copy whose active mover is Projectile or Path Follower always hovers, because both keep their own height: a shot fired from on top of a crate must not fall at the crate's edge.

A Copy only falls after a hop, after *drop*, or when what it rests on goes away. These change height:

- *Set height, over some seconds.* With 0 seconds it is a jump. Otherwise it moves evenly: after step k of n, `from + (to - from) * k / n`.
- *Change height by.* At once.
- *Hop.* Once, up to a peak and down again, with 03's gravity. A Copy already in the air ignores it.
- *Drop.* Fall from where it is.

Moves over time start on the step after the rule and run in phase 3. Setting or changing height ends a fall without "lands". A falling Copy **rests on the top** of a Solid or a full block it comes down on, or on the ground, and that is when it "lands". 03 gives the details. In a flat scene height can be set but hop and drop do nothing; the editor warns.

### Facing

A Copy has a **direction**, that of its movement, and a **facing**, the drawn facing nearest to it. With four facings they are 0, 90, 180 and 270. With one or eight, eight are used; with sixteen, sixteen, 22.5 degrees apart.

- 03 updates facing at the end of a step from the way the Copy meant to move, and holds it when it stops. So rules read the facing from the end of the step before.
- Halfway between two, it keeps the present one if that is one of them. Otherwise it takes the clockwise one. 03 adds a margin to stop flicker: 5 degrees, or 2.5 with sixteen.
- **A Car faces its heading, not its movement,** so it can slide or reverse. Its `angle` is its heading. Setting `angle`, *point at* and *turn to face* set the heading and leave its velocity.
- *Turn to face* and *launch* set it at once. It holds until the Copy next moves.
- `angle` turns the picture in flat scenes only if the Look has one facing. In isometric scenes `angle` is only a heading; 03 names the one exception.
- Mirroring is about the picture, and the hit shape follows the picture: `mirrorOf`, `flipX` and `flipY` flip both about the anchor, and `mirrorOf` with `flipX` cancel. A mirrored facing still has its own direction. In an isometric view the mirror of direction A is 90 - A, so sixteen facings need nine drawings.
- Sixteen facings are meant for isometric vehicles. Characters need no more than eight.

### One Thing in both views

- One shape serves both. In a flat scene it is the hit shape; in an isometric one, the footprint. This is enough because a Thing drawn for both usually needs two Looks.
- The starting Look is the placement's own, else the first whose `madeFor` fits the scene, else the first. "Show Look Walk" always shows exactly that Look; if it does not fit the view, the editor warns.
- **Platform Walker and One-way Ledge rest in an isometric scene.** They stay on the Thing, count as off, and "turn on" does nothing. This is not an error, and it is decided when the Copy is created. If the resting trait was the active mover, the first mover that fits is on instead; if there is none, the Copy stands still. `ledge` tiles are open.
- *Gravity* on Bouncer and Projectile pulls along y in a flat scene and down through height in an isometric one.

## 5. The step

This matches 03's phases. What rules can rely on:

1. **Input** is read once and is the same for the whole step.
2. **Traits and movement** then run, using what rules set in the step before.
3. **Contacts** are worked out once, from positions after movement.
4. **Rules** run: shared Rulebook first, then the scene's, each from top to bottom, once.
5. **End**: removed Copies go, Fades start, facing is updated, a scene change is queued.

Two kinds of fact, and it matters which is which:

- **Fixed for the whole step:** input, contacts, moments, "every" timers.
- **Live:** positions, heights, Values, Looks, traits, which Copies exist. A rule sees every change made by the rules above it.

So if rule 1 moves Crab away from Diver, rule 2 still finds them touching, until the next step. If rule 1 adds 1 to Score, rule 2 sees the new Score.

**Removed Copies.** Once removed, a Copy is gone for rules: no condition matches it and it is not counted. Later actions *in the same rule, and rules nested in it,* may still read it, so "remove Crab, then create Splash at Crab" works in that order. Writing to it does nothing.

**New Copies** exist for rules at once: they can be picked and counted by the next rule. Traits move them and contacts include them from the next step. The reason: "scene starts: create 10 Crabs", followed by "no Crabs left: win", must not win at once.

**First step of a scene.** Traits and movement are skipped; contacts and rules run. So "the scene starts" acts before anything has moved. Scene time is 0.

**Scene changes** wait for the end of the step. All remaining rules still run. If several are asked for, the last wins. Scene rules come after shared ones, so a scene can override a shared rule.

**Frozen scene.** A speech box set to "scene waits" freezes the scene from the end of the step until it closes (section 10). While frozen, traits, movement, timers, "every", Looks, scene time and all rules stop. Contacts keep still and give no new moments. Freezing by rule, and rules that run meanwhile, as for a maker's own pause menu, are **later**.

**Restarting.** "Restart the game" goes to the scene where this run began: the first scene in an exported game, or the scene Play started from. It resets Project Values, except saved ones. "Restart this scene" enters the present scene again and keeps Project Values. Both wait for the end of the step like any scene change, and in both the random streams carry on, so the second try differs from the first.

## 6. Picking

Read this as: *a rule finds matches; each action runs over them.*

### Matches

A condition that mentions Things **tests combinations of their Copies and keeps those for which it is true**. "Bubble touches Crab" keeps pairs: this Bubble with that Crab. The **picked** Crabs are those left in at least one match.

Pairs stay linked. If Bubble 1 hit Crab A and Bubble 2 hit Crab B, then "take Bubble's Power from Crab's Health" uses Bubble 1 on A and Bubble 2 on B.

Each mention has a **slot**: Crab, the other Crab, the new Crab, Baddies. A slot nobody has narrowed holds nothing yet, and stands for every living Copy. A condition narrows every slot it mentions, including those in its formulas, except as stated below for `not` and for `count`-style functions.

Slots become linked only when one condition mentions both. Two conditions that never meet, such as "Crab's Health is below 3" and "Door is open", give two separate sets.

### Conditions, in order

Conditions run top to bottom. Each works on what is left. If nothing is left, the rule stops there and draws no more random numbers.

- **A Copy is never matched with itself** in one condition.
- **Crab and the other Crab.** "Ball touches the other Ball" finds each pair both ways round: A with B, and B with A. So "remove those Balls" removes both. To act once per pair, use "for each" or compare something ("Ball's Size is below the other Ball's Size").
- **Not.** Allowed on ongoing conditions only. It keeps the Copies of the *first* Thing mentioned that have **no** match. "Crab is touching no Shield" keeps Crabs that touch none at all. The other Things are not narrowed. If one was narrowed earlier, only its picked Copies count: "Shield is on; Crab is touching no Shield" means no *switched-on* Shield. If it is already linked to the first Thing, only its linked Copy counts.
- **Any of.** Each branch starts from what was picked before the block. The result is every match from any true branch. Slots narrowed before the block stay narrowed. A slot first mentioned inside it stays narrowed only if **every** branch opens it. Otherwise it goes back to "every", and the editor warns wherever the rule, or one nested in it, mentions it after that: in a condition, a "for each", an action or a formula. To keep the pick, make it before the block, or in every branch. Blocks do not nest.
- **Groups.** "Baddies" is one slot holding Copies of any member. After "Bubble touches Baddies", a mention of *Crab*, a member, means the picked Baddies that are Crabs. There may be none, and then nothing happens. The reverse does not hold: after picking Crab, "Baddies" is still every one.
- **Anything Solid** works like a Group of Copies that have that trait switched on now. It does not have the member rule above.

### Actions

Three ways an action can mention a Thing, each marked in the catalogue:

| Mention | If narrowed | If not narrowed |
|---|---|---|
| **Subject**: "remove *Crab*", "create Splash at *Crab*" | Once for each picked Copy | Once for every living Copy |
| **Formula**: "add *Crab's* Points to Score" | Once for each picked Copy | The first living Copy; 0, "" or no if there is none |
| **Target**: "point Crab at *Diver*" | The nearest of the picked ones linked to the subject | The nearest living one |

**An action runs once for each different combination of picked Copies it mentions as subject or in a formula.** A target never adds runs. From this it follows, when one Bubble hits two Crabs:

- "add 10 to Score" mentions no Copy, so it runs **once**.
- "add Crab's Points to Score" runs **twice**.
- To add 10 for each, use "for each of those Crabs", or `10 * picked([t_crab])`.

The editor shows this on each action as "once" or "for each Crab". I expect it to be the thing new users get wrong most often.

Runs go in order of serial, by the first slot mentioned, then the second. Actions finish one after another: all of action 1, then all of action 2. Formulas are worked out freshly for each run. An action with a target and nobody to aim at does nothing.

**New Copies.** "Create Splash at Crab" fills the slot *the new Splash*, linked to the Crab it was made for. "Set the new Splash's size to Crab's size" therefore pairs correctly. If the rule has not otherwise narrowed Splash, a plain mention of *Splash* later in the rule also means the new one. A second create of the same Thing replaces the slot. If a limit stops a Copy being made, its match stays and "the new Splash" is nobody.

### Finding a slot

For a mention, take the first that applies:

1. Its own slot: same Thing or Group, same `as`.
2. For a plain mention: the slot `new` for the same Thing.
3. For a plain mention of a Thing: the earliest narrowed Group slot whose Group contains it, limited to Copies of that Thing.
4. Not narrowed.

Two different mentions in one condition never share a slot.

### What the editor can ask

This is static. It needs the rule, not a running game. It lives in the `model` package with the formula parser, the type checker and the slot analysis it depends on, because `validate` needs them too. The runtime only evaluates what they produce.

```ts
type PickWord = 'those' | 'every' | 'other' | 'new' | 'first' | 'nearest'
interface MentionInfo {
  at: { step: Id; param: string }    // condition or action id, and gap
  ref: ThingRef
  word: PickWord
  because: Id[]                      // conditions and actions that narrowed it
}
interface ActionInfo {
  act: Id
  runsPer: ThingRef[]                // empty means "once"
  juiceOn?: ThingRef | 'screen'      // where its juice lands, if it has any
}
declare function explainRule(project: ProjectDoc, ruleId: RuleId): { mentions: MentionInfo[]; actions: ActionInfo[] }
```

04's "that Crab" is `those` in a rule that also mentions "the other Crab". While playing, 03's trace gives the actual serials.

**Juice** (07) lands on the new Copy, for *create*; else on the action's subject, which for a change to a Copy's Value is that Copy; else on each picked Copy of `on`; else on the screen. `on` finds its slot as any mention does, but narrows nothing and never changes how often the action runs.

## 7. Rules

### One rule

```
runList(rules, picked):                       # rules in a Rulebook, a section, or nested in a rule
  chain = NONE
  for rule in rules:                          # notes are passed over
    if rule.otherwise and chain != OPEN: continue
    if rule is off or unfinished:
      if not rule.otherwise: chain = SKIPPED
      continue
    chain = runRule(rule, copy of picked) ? DONE : OPEN

runRule(rule, picked) -> did the When side match?
  for c in rule.when, skipping off:
    picked = match(c, picked)
    if picked is empty: return false
  if rule.pace: drop the matches it holds back; if none are left: return true
  if rule.loop is 'each':
    for k in the different Copies in that slot, by serial:      # every living one if not narrowed
      p = the matches that contain k, without those that contain a removed Copy
      if p is not empty: body(rule, p)
  else if rule.loop is 'repeat':
    n = whole part of times, at least 0
    for i in 1..n: body(rule, copy of picked)                   # [loop.index] is i
  else: body(rule, picked)
  return true

body(rule, picked):
  for a in rule.do, skipping off: run(a, picked)                # may add a "new" slot
  runList(rule.rules, picked)
```

`match` for a condition, with `picked` kept as separate tables of linked rows:

```
match(c, picked):
  if c is AnyOf: return union of the branches (section 6)
  m = the mentions in c; find a slot for each
  if m is empty: return test(c) != c.not ? picked : EMPTY
  if not c.not:
    open a slot of every living Copy for each mention with none
    join the tables holding these slots
    keep rows where all these Copies are living, all different, and test(c) is true
  else:
    open a slot for m[0] only
    keep rows where m[0]'s Copy is living and no choice of the others makes test(c) true
      # the others range over: the row's own Copy if linked, else the picked ones, else every living one
```

This defines the result, not the method. An implementation should use the contact list and the grid, not test every pair.

### Nested rules

Nested rules run after the parent's actions, within each pass of its loop. They start from the parent's picks, including new Copies. What one nested rule narrows does not affect the next one or the parent. A nested rule with an empty When always runs.

### Otherwise

An `otherwise` rule runs when the rule just above it, at the same level, **did not match**. It may have its own When, and another `otherwise` may follow. Then at most one of the chain runs. It looks at the When side only: a rule held back by its pace still counts as matched. If the rule above is off or unfinished, the whole chain is skipped. A section starts a new list, so a chain cannot cross its edge.

It is decided **once for the whole rule, not per Copy**, and it inherits no picks from the rule that failed. If one Crab is weak and nine are not, "when Crab's Health is below 3 … otherwise …" runs the first half only. To decide for each Crab, put both inside "for each Crab". The editor offers that whenever the rule above narrows a Thing.

### Moments and ongoing conditions

A **moment** (trigger) is true for one step. An **ongoing** condition (state) is true for as long as it lasts. "Starts touching" is a moment: in contact now, and not in contact at the end of the step before. "Stops touching" is the reverse, and needs both Copies still living: removing a Copy raises nothing. Two moments in one rule must fall in the same step, so the editor warns.

### Pace

- **Once** ("only when it starts"). A match runs only if the same match was not there in the previous step. It is per match: if a second Crab enters the light while the first is still in it, the rule runs again, for the second only.
- **At most every N seconds.** After running, the same match is held back for N seconds. Good for a held fire button. The first run is immediate. N may not mention a Copy.

The key is the serials of all picked slots. A rule that was not reached last step counts as having had no matches. Both are forgotten when the scene ends.

### Every N seconds

A moment. N is rounded to whole steps, at least 1. It first fires N seconds after the scene starts, not at 0. The clock runs whether or not the rule's other conditions hold, so their order does not matter. It never catches up. N is read at the start of each rules phase, so a formula such as `max(0.3, 2 - [v_level] / 10)` speeds up smoothly. It may not mention a Copy. For that, use "every N seconds of each Crab's life".

### Shared and scene Rulebooks

Shared rules run in each scene with `useSharedRules`, flat or isometric. They may use Project Values and Copies' Values but not Scene Values. A Thing with no Copies in the scene simply never matches.

### Limits

**A step always ends.** Every loop spends from the counted budgets in 03, section 10: 10,000 loop passes, 200,000 Copies or pairs tested, 200,000 formula parts, 50,000 actions counted per Copy, 1,000 Copies made, 5,000 alive. One rule may spend at most half of any. This file adopts those numbers. Counts, never time, so results are the same everywhere.

- At the Copy limits, "create" does nothing and the rule carries on. At any other limit the rule is abandoned for that step: actions already done stand, and the next rule runs.
- `count`, `picked`, `total`, `highest`, `lowest` and `average` spend one formula part for each Copy they read. Otherwise a cheap-looking formula inside "for each" could do 25 million reads.
- A pair counts as tested when the contact list or grid offers it. The way of counting is part of the runtime version, like everything else a replay relies on.
- Rules nest two levels below a top rule. Formulas nest 64 deep and hold at most 1,000 characters. Beyond either, the rule is unfinished.
- Formulas have no loops. There is no "while": **no**.

### Warnings

The editor warns, and the rule still runs, when:

- an ongoing condition drives an add, create or play-sound action, or any action with juice, with no pace;
- anything after an "any of" uses a slot that it dropped;
- two moments are joined by "and";
- an `otherwise` follows a rule that narrows a Thing, outside "for each";
- a formula mentions a Thing that is not narrowed and has more than one Copy in some scene;
- a rule can never match, for example because its Thing is in no scene and is never created;
- a rule uses height, hop, "over" or "beneath" in a flat scene, or turns on a trait that rests in this scene's view.

## 8. Worked examples

These are the first conformance tests. Copies are listed in creation order. "Hits" means the pair starts touching in this step. Unless stated, one step is run and the scene is flat.

| # | Given | Rule | Result |
|---|---|---|---|
| 1 | Bubbles b1, b2; Crabs c1, c2, c3. b1 hits c2 | *Bubble touches Crab:* remove Crab | b1, b2, c1, c3 remain |
| 2 | Bubble b1; Crabs c1, c2 | *Fire is pressed:* remove Crab | b1 remains: nothing narrowed Crab |
| 3 | Power b1=1, b2=3, b3=5; Health c1=c2=10. b1 and b2 hit c1, b3 hits c2 | *Bubble touches Crab:* take Bubble's Power from Crab's Health | c1=6, c2=5 |
| 4 | b1 hits c1 (Points 5) and c2 (Points 7); c3 (Points 100) not hit. Score 0 | *Bubble touches Crab:* then one of: (a) add 10 to Score; (b) add Crab's Points to Score; (c) for each Crab, add 10; (d) add `10 * picked([t_crab])` | (a) 10; (b) 12; (c) 20; (d) 20 |
| 5 | Balls a, b, c with Size 1, 2, 4. a hits b | *Ball touches the other Ball:* (a) remove Ball; (b) for each Ball: add the other Ball's Size to Ball's Size, remove the other Ball; (c) and Ball's Size is below the other Ball's Size: remove Ball | (a) c remains; (b) a and c remain, a's Size is 3; (c) b and c remain |
| 6 | c1 touches s1; c2 touches nothing; c3 touches s2. Shield s1 is on, s2 off | (a) *Crab is touching no Shield:* remove Crab. (b) *Shield is on, and Crab is touching no Shield:* remove Crab. (c) As (a), with no Shield in the scene | (a) only c2 goes; (b) c2 and c3 go; (c) every Crab goes |
| 7 | Health c1=0, c2=9, c3=9. c2 hits a Shield | *Any of: Crab's Health is at most 0; Crab touches Shield:* remove Crab | c3 remains. With no Shield in the scene, only c1 goes |
| 8 | Group Baddies = Crab, Gull. Crabs c1, c2; Gulls g1, g2 | (a) b1 hits c1 and g1. *Bubble touches Baddies:* remove Baddies. (b) Same hits: remove **Crab**. (c) b1 hits g1 only: remove **Crab**. (d) g1 hits c1. *Baddies touches Crab:* remove Baddies | (a) c2, g2 remain; (b) c2, g1, g2; (c) all four; (d) c1, c2, g2 |
| 9 | b1 hits the only Crab, at x=50. Score 0, Wins 0 | R1 *Bubble touches Crab:* remove Crab, create Splash at Crab. R2 *Bubble touches Crab:* add 10 to Score. R3 *there is no Crab left:* add 1 to Wins | Splash at x=50. Score 0: R2 no longer sees the Crab. Wins 1 |
| 10 | Rocks r1 (x=5, Mass 8), r2 (x=9, Mass 4), r3 (Mass 2). b1 hits r1 and r2 | *Bubble touches Rock:* remove Rock; create Rock at Rock, 1 left; set the new Rock's Mass to Rock's Mass / 2; create Rock at Rock, 1 right; set the new Rock's Mass to Rock's Mass / 2 | r3, then (x=4, Mass 4), (8, 2), (6, 4), (10, 2). A later rule *Rock's Mass is 4* picks two. A later *Bubble touches Rock* picks none |
| 11 | Diver touches c1 in steps 1 and 2; c1 and c2 in step 3; nothing in step 4; c1 in step 5 | Four rules each add to a counter: A *starts touching*, 1; B *is touching*, 1; C *is touching*, once, 1; D *is touching*, Crab's One, which is 1 | After each step, A B C D: 1111, 1212, 2324, 2324, 3435 |
| 12 | Steps 0 to 95 | *Every 0.5 seconds:* note the step | 30, 60, 90. With "and Alarm is 1", true from step 45: 60, 90, in either order |
| 13 | Health c1=1, c2=5, c3=0. b1 hits c1 and c2 | *Bubble touches Crab:* take 1 from Crab's Health. Nested N1 *Crab's Health is at most 0:* remove Crab, add 10 to Score. N2, no When: add Crab's One to Count. N3 *Crab's Health is at most 0:* add 1000 to Score | c1 removed; c2=4; c3 stays at 0. Score 10. Count 2: N1's narrowing does not reach N2, which can still read c1. N3 does not match a removed Copy |
| 14 | Shared: set A to 1, go to Over, set Score to 5. Scene: R1 *Score is 5:* set A to 2, go to Two. R2: add 1 to A | As given | A=3; next scene is Two |
| 15 | b1 and b2 both hit c1 | *Bubble touches Crab:* remove Bubble, remove Crab, add 10 to Score. (a) As it is; (b) for each Bubble | (a) all go, Score 10; (b) b1 and c1 go, b2 stays, Score 10: b2's only match held a removed Crab |
| 16 | Divers d1 (x=100), d2 (x=0); Crabs c1 (x=10), c2 (x=90) | *Always:* point Crab at Diver; set Crab's Seen to `[t_diver.x]` | c1 points at d2, c2 at d1: nearest. Seen is 100 for both: the first Diver |
| 17 | Crab c1; Score 0. Gate was deleted | R1 *Crab is touching no Gate:* remove Crab. R2: add 1 to Score, remove Gate. R3: add 2 to Score | c1 stays; Score 2. R1 and R2 are unfinished |
| 18 | A Crab outside on the left, one outside on the right, one partly over the right edge. Diver, 20 wide, at x=-300 | R1 *Crab is outside the scene on the left:* remove Crab. R2 *always:* keep Diver inside the scene | Only the left Crab goes. Diver's x is 10 |
| 19 | Lanterns with Path Follower on, Chaser off, and (a) Camera Target on; (b) Solid on instead. l1 is 50 px from Shadow, l2 is 450 | *Lantern is within 100 of Shadow:* switch Lantern to Chaser. *Lantern is within 100 of no Shadow:* switch Lantern to Path Follower | (a) l1: Chaser on, Path Follower off, Camera Target still on. l2 unchanged. When l1 is far away it switches back. (b) Nothing changes, and there is a warning: 03 refuses Chaser on a Solid, so l1 keeps Path Follower |
| 20 | Two Splashes. e1's time runs out in this step | *Splash's time is up:* create Leaf at Splash; set N to `count([t_splash])` | Leaf at e1. N is 2. After the step e1 is gone for rules. If the rule turns Fades off for Splash instead, e1 stays |
| 21 | Guests a, b, c at x = 0, 50, 100, Noise 5, 2, 5 | R1: set Guests' Heard to 0. R2 *Guests is within 60 of the other Guests:* add the other Guests' Noise to Guests' Heard | Heard is 2, 10, 2 |
| 22 | Health c1=1, c2=9 | *Crab's Health is below 3:* set Crab's Mark to 1; *otherwise:* set Crab's Mark to 2. (a) As it is; (b) both inside "for each Crab" | (a) c1=1, c2 unset; (b) c1=1, c2=2 |
| 23 | Fire held in steps 3 to 14 and 16 to 30 | *Fire is held*, at most every 0.2 seconds: note the step | 3, 16, 28 |
| 24 | Players at x = 10, 70, 50; Ball at 60 | *Choose the nearest Player to Ball:* remove Player | The one at 70 goes: 70 and 50 tie, and it was created first. With "furthest", the one at 10 goes |

**Isometric**

| # | Given | Rule or question | Result |
|---|---|---|---|
| 25 | Ground point (100, 40), height 20 | Where is it drawn? | (60, 50) before the camera. Screen (60, 70) at height 0 is ground (100, 40) |
| 26 | **Footprints overlap, heights do not.** Shadow, footprint 16 × 16, solid height 40, at (100, 100), height 0. Scenery, 64 × 16, solid height 16, at (104, 100), height 48 | A *Shadow is touching Scenery*. B *Shadow is beneath Scenery* | Only B. Shadow at height 8: only B, since 48 only meets 48. At 10 and 63: only A. At 64: neither. In a **flat** scene with the same numbers: always A, never B |
| 27 | **Hop.** Shadow as above, standing on a Cable: 200 × 8, solid height 6, height 0, not Solid. Jump is pressed in steps 0 and 5. Gravity 1200 px/s² | *Jump is pressed:* make Shadow hop 24 high. Note *is touching*, *starts touching* and *lands* | Touching in steps 0 and 1, and from 23. Starts touching at 0 and 23. Lands at 24. Highest is 24; ends at exactly 0. The press at 5 is ignored |
| 28 | Lantern at (100, 100), facing 0 (east). Shadows at (180, 120), (20, 100), (100, 180) | *Lantern is facing Shadow*, within 45 degrees: remove Shadow | Only the one at (180, 120) goes |
| 29 | A Look with four facings, moving by (1, 1) | What is the facing? | Was 0: 0. Was 90: 90. Was 180: 90. With eight facings: 45. Not moving: unchanged |
| 30 | A Copy at (100, 100), footprint 16 × 16, solid height 40, height 0. Its feet are drawn at screen (0, 100) | Which screen points press it? | (0, 60) and (0, 53) do, (0, 51) does not; (0, 107) does, (0, 109) does not; (15, 80) does, (17, 80) does not |

**Pointer and removal**

| # | Given | Rule | Result |
|---|---|---|---|
| 31 | Crabs c1, c2; no Gull in the scene. The pointer is pressed (a) on c1; (b) on nothing | R1 *the pointer presses Crab:* add 1 to A. R2 *the pointer is pressed; the pointer is not over any Crab; the pointer is not over any Gull:* add 1 to B | (a) A=1, B=0; (b) A=0, B=1. Never both |
| 32 | b1 touches c1, and b2 touches c2. In step 1 a rule removes c1, and b2 moves clear of c2 | *Bubble stops touching Crab:* remove Bubble | In step 2 only b2 goes. c1 is gone, so b1's pair raises nothing |
| 33 | Lift, 96 × 64, solid height 16, at (100, 100), height 0: Solid, and Path Follower going 120 east at 60 px/s. Crates 32 × 32, solid height 32, no mover: c1 at (80, 100), height 16; c2 at (120, 100), height 17. Isometric | Note *Crate is touching Lift*. *Every 1 second:* remove Lift. (a) As it is; (b) also *the scene starts:* set Crate's height to 16 | (a) c1 touches from step 0, c2 never. At step 60 c1 is at x = 140 and c2 still at 120. Lift goes; c1 falls to the ground and lands, c2 stays at 17. (b) c1 touches from step 0 and c2 from step 1; both are carried 60, and both fall. *Lands* is not raised before Lift goes |

**A Group and its member**

| # | Given | Rule | Result |
|---|---|---|---|
| 34 | Group Baddies = Crab, Gull. b1 hits c1 and g1; c2 touches g1; c3 touches g2 | *Bubble touches Baddies, and Crab touches Baddies:* remove Crab | Only c2 goes. "Baddies" keeps its own slot, the picked c1 and g1, though Crab is named first. Crab is every Crab |

**Checked.** A small interpreter of sections 4, 6, 7 and 11, in `prototypes/rules`, runs every row above; all gave these results. In row 9 it used `count = 0`, in row 23 a stand-in for "held", and some names differ. In rows 1 to 24 contacts were supplied by hand; rows 26 and 27 worked them out from shapes. Row 27 used the exact arc: 03's rounding to 1/1024 px must still land it at 24. Row 29 left out 03's 5 degree margin. Not prototyped: `copy.every`, timers, speech, launching, the frozen scene, saved Values, the limits, blocks, landing on a Solid, resting traits, and speed. Row 33 was worked out on paper.

Row 34 was added later. The game's own rules run it as a test.

## 9. Conditions

**Kind:** M = moment, O = ongoing. **Picks:** the slots it narrows. Square brackets are gaps, written `[parameter: sample]`. `not` is allowed on every O condition except those marked †. The negative wording is given where it is not simply "is not".

Each entry is data, in 06's `model` package:

```ts
interface CatalogueEntry {
  id: string
  side: 'when' | 'do'
  kind?: 'moment' | 'ongoing'        // when only
  sentence: string                   // '[a] touches [b]'
  sentenceNot?: string               // present only if "not" is allowed
  params: Record<string, { kind: ParamKind; role?: 'subject' | 'target'; default?: Param; optional?: boolean
                           options?: string[]; noCopies?: boolean }>
  makes?: string                     // the parameter naming the Thing created
  words: string[]                    // synonyms for search
}
type ParamKind = 'number' | 'text' | 'yesNo' | 'any' | 'thing' | 'thingType' | 'value' | 'scene' | 'look'
               | 'layer' | 'sound' | 'music' | 'control' | 'trait' | 'setting' | 'option' | 'direction' | 'side' | 'name'
```

`thing` takes a `ThingRef`; `value` takes a `ValueRef`, and one with `of` is a subject. `any` takes an `Expr` of any type. `direction` takes an `Expr` in degrees, and 04 shows words. `side` is `any`, or 0, 90, 180, 270. The rest take a plain string: an id, an option, or a `name` typed by the maker, which must match exactly. `noCopies` means the formula may not mention a Copy.

| Id | Sentence | Kind | Picks |
|---|---|---|---|
| **Scene and time** | | | |
| `scene.starts` | the scene starts | M | |
| `always` | always | O† | |
| `time.every` | every [seconds: 2] seconds | M | |
| `copy.every` | every [seconds: 2] seconds of each [who: Crab]'s life | M | who |
| `timer.finishes` | the timer [name: Tide] finishes | M | |
| `timer.isRunning` | the timer [name: Tide] is running | O | |
| `copy.timerFinishes` | [who: Crab]'s timer [name: Nap] finishes | M | who |
| `copy.timerIsRunning` | [who: Crab]'s timer [name: Nap] is running | O | who |
| **Player** | | | |
| `input.pressed` | [control: Jump] is pressed | M | |
| `input.held` | [control: Jump] is held | O | |
| `input.released` | [control: Jump] is let go | M | |
| `input.device` | the player is using [device: gamepad] | O | |
| `pointer.pressed` | the pointer is pressed | M | |
| `pointer.held` | the pointer is held down | O | |
| `pointer.released` | the pointer is let go | M | |
| `pointer.presses` | the pointer presses [who: Crab] | M | who |
| `pointer.isOver` | the pointer is over [who: Crab] | O† | who |
| `pointer.isOverNone` | the pointer is not over any [who: Crab] | O† | nothing |
| `button.pressed` | the button [who: Start] is pressed | M | who |
| **Speech** | | | |
| `speech.answered` | the answer to [name: Toll] is [choice: 1] | M | |
| `speech.finishes` | the talking finishes | M | |
| `speech.isOpen` | someone is talking | O | |
| **Contact and place** | | | |
| `copy.touches` | [a: Bubble] touches [b: Crab] | M | a, b |
| `copy.isTouching` | [a: Bubble] is touching [b: Crab] / is touching no [b] | O | a, b |
| `copy.stopsTouching` | [a: Bubble] stops touching [b: Crab] | M | a, b |
| `copy.isNear` | [a: Crab] is within [distance: 100] of [b: Diver] / of no [b] | O | a, b |
| `copy.isOutside` | [who: Crab] is outside the scene [side: on any side] | O | who |
| `copy.isAtEdge` | [who: Crab] is at the scene's edge [side: on any side] | O | who |
| `copy.isOnScreen` | [who: Crab] is on screen | O | who |
| `copy.isMoving` | [who: Crab] is moving | O | who |
| **Direction and height** | | | |
| `copy.isFacing` | [who: Shadow] is facing [direction: north] | O | who |
| `copy.isFacingCopy` | [a: Lantern] is facing [b: Shadow], within [degrees: 45] degrees / is facing no [b] | O | a, b |
| `copy.isOver` | [a: Lamp] is over [b: Table] / is over no [b] | O | a, b |
| `copy.isBeneath` | [a: Shadow] is beneath [b: Scenery] / is beneath no [b] | O | a, b |
| `copy.isInAir` | [who: Shadow] is in the air | O | who |
| `copy.lands` | [who: Shadow] lands | M | who |
| **Values and numbers** | | | |
| `value.compare` | [left: Score] [op: is at least] [right: 100] | O† | every Copy mentioned |
| `value.isYes` | [value: Door is open] / is no | O | the Copy, if any |
| `copy.noneLeft` | there is no [who: Crab] left / there is a [who] | O | nothing |
| `random.chance` | with a [percent: 25] % chance | O† | |
| **Choosing** | | | |
| `pick.nearest` | choose the [which: nearest] [who: Crab] to [to: Diver] | O† | who, to |
| **Copies and Looks** | | | |
| `copy.appears` | [who: Crab] appears | M | who |
| `look.is` | [who: Crab] is showing [look: Walk]. For a Group, Looks match by name, as in `look.show` | O | who |
| `look.finishes` | [who: Crab] finishes showing [look: Wave]. For a Group, the same | M | who |
| `trait.isOn` | [trait: Chaser] is on for [who: Crab] | O | who |
| **Trait conditions**: see section 12 | | | |

Details that matter:

- **`copy.isOutside` is ongoing, and it picks.** It is true while the hit shape is wholly outside. Letters made just beyond the right edge should be removed only when outside *on the left*; "on any side" would remove them at once. For a moment, add "only when it starts".
- `copy.isAtEdge`: the hit shape meets or crosses that edge from inside.
- `copy.isNear` measures between anchors, along the plane, without height. "Within" includes the exact distance.
- `copy.isFacing` compares the drawn facing with the direction, rounded to the facings that Look has. `copy.isFacingCopy` is true if the direction from a to b is at most that many degrees either side of a's facing. Add `copy.isNear` for a limited view. Walls do not block it: line of sight is **later**.
- `copy.isOver`: footprints overlap and a's height is at or above b's top. `copy.isBeneath` is the same the other way round. Both are false in flat scenes.
- `copy.isInAir` and `copy.lands` belong to hop and drop. A hovering Copy is not "in the air". Platform Walker has its own pair in section 12.
- `pointer.presses` and `pointer.isOver` pick only the front visible Copy, of all Things, under the pointer. If that is not a [who], nothing matches. `pointer.isOverNone` is the exact opposite of `pointer.isOver`: true if that front Copy is not a [who], or there is none, and so also when no [who] exists. It picks nothing. `not` is refused on `pointer.isOver`, because it would keep every Crab that is not under the pointer, which nobody means.
- **Hidden Copies** are not drawn and cannot be pressed, but they are living: they touch, block, move and are counted. For something that never touches, use the shape *none*. *None* also cannot be pressed.
- `button.pressed` covers mouse, touch, and focus with Action 1. Prefer it to `pointer.presses` for menus.
- `value.compare` has `op`: `=`, `!=`, `<`, `<=`, `>`, `>=`, worded "is", "is not", "is below", "is at most", "is above", "is at least". Both sides must have the same type. There is no `not`, since each operator has an opposite.
- `random.chance` draws one number for the whole rule. Inside "for each", it draws once for each.
- `pick.nearest` has `which`: nearest or furthest. It keeps one [who] for each [to]; ties go to the lowest serial. Conditions above it narrow the choice first, so "Player's Team is Red; choose the nearest Player to Ball" picks a Red player.
- `copy.appears` is true in the first step in which a Copy exists before the rules run: the scene's first step for placed Copies, the step after creation for others.
- `copy.every` counts from the Copy's own creation: age in steps divides exactly by N in steps, age above 0.
- A Look condition or action takes a Thing, not a Group, because Looks belong to Things.

**Later:** choose one at random; is squashed; sound or music has finished; touched from a chosen side; touching a chosen kind of tile; [Crab] has the highest or lowest [Value]; all of [Thing]; line of sight; text typed by the player; swipes. **No:** raw key names. Use controls, so that touch and gamepad always work.

## 10. Actions

Every `who` and `at` below is a subject. Targets are marked ⌖. Actions on Copies without the needed trait, kind or Value do nothing for them.

| Id | Sentence |
|---|---|
| **Create and remove** | |
| `copy.create` | create [thing: Splash] at [at: Crab], moved by [dx: 0], [dy: 0], [ahead: 0] in front |
| `copy.createAt` | create [thing: Crab] at [x: 100], [y: 40] on layer [layer: Main] |
| `copy.createSomewhere` | create [thing: Crab] somewhere in [where: the scene / the view] |
| `copy.remove` | remove [who: Crab] |
| **Place** | |
| `copy.moveTo` | move [who: Crab] to [x: 100], [y: 40] |
| `copy.moveToCopy` | move [who: Ball] to [target: Player]⌖, [ahead: 0] in front |
| `copy.moveSomewhere` | move [who: Crab] somewhere in [where: the scene / the view] |
| `copy.moveBy` | move [who: Crab] by [dx: 0], [dy: -8] |
| `copy.sendHome` | send [who: Crab] back to where it started |
| `copy.keepInside` | keep [who: Crab] inside the scene |
| **Aim and launch** | |
| `copy.pointAt` | point [who: Turret] at [target: Diver]⌖ |
| `copy.pointAtPosition` | point [who: Turret] at [x: pointer x], [y: pointer y] |
| `copy.turn` | turn [who: Lantern] to face [direction: north] |
| `copy.launch` | launch [who: Ball] in direction [direction: 90] at speed [speed: 300] |
| `copy.launchTowards` | launch [who: Ball] [way: towards] [target: Goal]⌖ at speed [speed: 300] |
| `copy.launchTo` | launch [who: Shot] towards [x: pointer x], [y: pointer y] at speed [speed: 300] |
| `copy.stop` | stop [who: Crab] |
| **Height** | |
| `copy.setHeight` | set [who: Curtain]'s height to [height: 48] over [seconds: 0] seconds |
| `copy.changeHeight` | raise [who: Balloon] by [by: 8] |
| `copy.hop` | make [who: Shadow] hop [height: 24] high |
| `copy.drop` | drop [who: Crate] |
| **Look** | |
| `look.show` | show [look: Wave] on [who: Crab], [start: unless it already shows / from the beginning]. If `who` is a Group, each Copy shows its own Thing's Look with the same name; a Copy without one does not change |
| `look.speed` | play [who: Crab]'s Look at [speed: 150] % speed |
| `copy.setProperty` | set [who: Crab]'s [property: size] to [to: 150] |
| `copy.changeProperty` | change [who: Crab]'s [property: size] by [by: 10] |
| `copy.show` / `copy.hide` | show [who: Crab] / hide [who: Crab] |
| `copy.toFront` / `copy.toBack` | bring [who: Crab] to the front / send [who: Crab] to the back (flat scenes and fixed layers) |
| `text.set` | make [who: Message] read [text: Well done] |
| **Speech** | |
| `speech.say` | [who: Miller] says [text: Good morning], [freeze: scene waits] |
| `speech.ask` | [who: Miller] asks [text: Pay the toll?] with choices [choice1: Yes], [choice2: No], [choice3], [choice4], called [name: Toll], [freeze: scene waits] |
| `speech.close` | stop the talking |
| **Values and timers** | |
| `value.set` | set [value: Score] to [to: 0] |
| `value.add` | add [amount: 10] to [value: Score] |
| `value.take` | take [amount: 1] from [value: Lives] |
| `value.flip` | switch [value: Door is open] between yes and no |
| `timer.start` | start the timer [name: Tide] for [seconds: 60] seconds |
| `timer.stop` | stop the timer [name: Tide] |
| `copy.startTimer` | start [who: Crab]'s timer [name: Nap] for [seconds: 3] seconds |
| `copy.stopTimer` | stop [who: Crab]'s timer [name: Nap] |
| **Traits** | |
| `trait.on` | turn on [trait: Solid] for [who: Door]; for a mover: switch [who: Lantern] to [trait: Chaser] |
| `trait.off` | turn off [trait: Solid] for [who: Door] |
| `trait.set` | set [who: Swab]'s [trait: Platform Walker] [setting: jump height] to [to: 40] |
| **Sound** | |
| `sound.play` | play sound [sound: Pop] at volume [volume: 100] |
| `sound.stopAll` | stop all sounds |
| `music.play` | play music [music: Theme] |
| `music.stop` | stop the music |
| `music.setVolume` | set the music volume to [volume: 50] |
| **Scene and game** | |
| `scene.go` | go to scene [scene: Beach] |
| `scene.next` | go to the next scene; from the last one, go to the first |
| `scene.restart` | restart this scene |
| `game.restart` | restart the game |
| `game.end` | end the game: [result: won / lost / neither], saying [words: You win!] |
| `saved.forget` | forget all saved values |
| `camera.shake` | shake the screen with strength [strength: 6] for [seconds: 0.3] seconds |
| `camera.zoom` | zoom the camera to [zoom: 150] % over [seconds: 0.4] seconds |
| `effect.burst` | burst [preset: confetti] at [at: Crab] |
| `juice.play` | show an effect on [who: Swab] |

Details that matter:

- **`copy.remove`** makes the Copy gone for rules, contacts and counting at once (section 5). If the Copy has **Fades** on, its picture then fades out as 03 describes. Rules cannot tell the difference. Removing twice does nothing.
- **`copy.create`** puts the new Copy on the layer, and at the height, of the Copy it is made at. `ahead` is measured along that Copy's facing. If `thing` is a Group, one member is chosen at random for each creation, and the slot is "the new Baddies". `copy.createAt` defaults to the layer where the Thing is first placed in the scene, else the front ground layer. New Copies start with the Thing's own settings, not those of any placed Copy.
- **Somewhere** (`copy.createSomewhere`, `copy.moveSomewhere`) is a place by chance where the Copy is free: its whole hit shape or footprint inside the scene, in no full tile and nothing Solid (whomever that stops), on no other Copy of its own Thing, and on none of those the rule has picked, even one it has just removed. So a new Coin never appears under the Player who took the last one. One that moves also leaves the place where it was.
  - All of them count as boxes. A Copy without a hit shape is a point. One larger than the scene is centred, as in `copy.keepInside`.
  - It takes the first free place of 100 tries, each of two random numbers from the rules' stream; if none is free, the freest, where lying in something Solid weighs most. When hundreds look for a place in one crowded step, the last of them get fewer tries: together they may look at a million Copies. So a replay finds the same places.
  - A new Copy goes on the layer that `copy.createAt` would choose by itself. In an isometric scene the place is on the ground, at height 0, also for one that moves.
  - *The view* is what the camera showed when the step began, as far as it is inside the scene. If too little of the scene is in view, any place in the scene will do. On a layer fixed to the screen both words mean the view.
- **`copy.keepInside`** moves the Copy the shortest distance that puts its whole hit shape or footprint inside, and removes the part of its velocity that points outward. If the shape is larger than the scene, it is centred. Under *always*, the Copy is never drawn outside, because rules run after movement. It is an action, not a trait, because the number of traits is capped. It does not raise "hits the scene's edge".
- **Placing** is a jump: nothing is swept or carried, and height is kept. Contacts notice next step. `copy.sendHome` restores the position, height and facing at creation, and stops the Copy.
- **Pointing and turning.** `copy.pointAt` and `copy.pointAtPosition` set `angle`, and the facing nearest to it. `copy.turn` does the same with a given direction. They do not change movement. A Copy looks towards its `angle` plus the `faces` of the Look it shows, if that Look has one facing. So a car drawn with its nose up has `faces` 270, and turned to face right it gets `angle` 90. Launching, "turn to face", a Projectile's "the way it is turned" and a Car's nose all count it. Setting `angle` itself does not.
- **Launching** sets the velocity exactly, and also `angle`, direction and facing. `way` is towards or away from. What happens next depends on the mover:
  - *Projectile* and *Bouncer* take the launch speed as their own from then on, so a launch in the rule that creates the Copy beats its starting settings.
  - *Bouncer* with `slowDown` above 0 loses speed until it stops. **That is a ball.** A kick is "launch Ball away from Player" or "in direction `[t_player.direction]`".
  - *Top-down Mover* and *Platform Walker* slow back to their own speeds. That gives a knock-back.
  - *Car* is shoved: the velocity changes, but the heading, `angle` and facing stay. Its grip and brakes then take over.
  - *Path Follower* and *Chaser* overrule it on the next step. With no mover on, the Copy does not move.
  - `copy.stop` sets velocity to 0.
- **Aiming at the pointer:** "create Shot at Player; launch the new Shot towards pointer x, pointer y at speed 400". For keyboard and gamepad use the direction `[t_player.direction]`.
- **Properties** for `copy.setProperty`: x, y, angle, size (percent), opacity (0 to 100), fill (0 to 100), z, speedX, speedY, flipX, flipY. `copy.changeProperty` takes the number ones. Opacity and fill are kept within their range.
- **Fill** is how much of the picture is drawn, from the side the Look names. "Set Bar's fill to `100 * [v_health] / [v_most]`" is a health bar. It changes the picture only: a wall at fill 10 blocks like a whole one. It has no effect on a text Thing.
- **`look.show`** does nothing if that Look is already showing, whether it is still playing or has finished. So it is safe under *always*.
  - **"From the beginning"** plays the Look from its first picture, even if it is already showing. Use it for something that has just happened: "when Ball touches Crab, show Ouch on Crab, from the beginning". Not under *always*: it would start again in every step, and never get past the first picture. The usual choice, "unless it already shows", is left unsaid.
  - **Of all the Looks that one step's rules show on a Copy, only the last counts.** Rules in between see the Look of the moment. If the Copy ends with the Look it began the step with, that one plays on as if nothing had been shown, with its facing too, and it still finishes once. If it ends with another, that one starts at its beginning. So "everybody who moves shows Run" may stand above "the one with the ball shows Carry". A Look told to start from the beginning does so, even if another is shown for a moment after that.
- **`look.speed`** plays the pictures of the Look faster or slower: 200 is twice as fast, 50 is half as fast, and 0 holds the picture still. It goes from 0 to 1000, and anything beyond is brought back to that.
  - It never starts the Look again, so it is safe under *always*: "always, play Crab's Look at `[t_crab.v_speed] / 2` % speed" keeps the feet in time with the ground.
  - **Each Look starts at its own speed.** The speed lasts until another Look starts, or this one starts from the beginning. So a fast Run does not make the next Look, Fall, fast too. Showing the Look that already shows changes nothing, its speed included. If several rules of one step show Looks, a speed set between them counts for the Look that the Copy goes back to, as a turn does.
  - A Look that plays once finishes sooner or later to match. At 0 it does not finish until it is given a speed again.
  - Only the pictures change. How fast the Copy moves, and the sound of the Look, stay as they are. A text Thing has no Look, so nothing happens.
- **`text.set`** replaces the text or its formula for that Copy. A formula in the action is worked out once, when the action runs, like every other gap: “All eaten! Score 40” stays as it is. A text Thing whose content is the formula `"Score: " & [v_score]` keeps itself up to date and needs no rule.
- **`timer.start`** on a running timer starts it again. It finishes once, after N seconds, at least one step. Timers end with the scene, or with their Copy.
- **`value.add`** and **`value.take`** work on numbers. To join text, use `value.set` with `&`.
- **`sound.play`** runs once per rule, as it mentions no Copy.
- **`juice.play`** does nothing but show its own `juice`, for rules with no other action to carry it. Without `juice` it is unfinished.

**Speech** is one box at a time, near the bottom of the screen, with the speaker's name and first Look. 04 draws it; how it works is simulation.

- Lines **queue** in the order asked for, up to 32. So a conversation is a list of *says* actions in one rule.
- Action 1 or the pointer moves on. For a question, up and down choose and Action 1 or a press accepts. Empty choices are left out. At least one is needed. Those presses go to the box, not to the rules.
- `freeze` is "scene waits" (the default) or "scene carries on". While the box is open with "scene waits", the scene is frozen as in section 5, and presses still reach the box.
- When a question is answered, `speech.answered` is true in the first step after that box closes and, if the scene was waiting, unfrozen. `[speech.choice]` holds the number, 1 to 4, until the next answer. If several questions were queued while the scene waited, every answer is raised in that first unfrozen step, each under its own name, and `[speech.choice]` holds the last; rules that must tell them apart use `speech.answered`. `speech.finishes` is a moment when the last box in the queue closes. If the answering rule asks for more lines, they open at once.
- [who] is a subject: if it is not narrowed and there are three Millers, three lines queue. The editor's label shows it.
- `camera.zoom` at 100 shows the view at its own size, 200 shows half as much, twice as large. It goes from 25 to 400, and anything beyond is brought back to that. Over 0 seconds it jumps. The camera moves at the end of the step, so `[camera.zoom]` gives the new zoom from the next step on. Asking again for the zoom already on its way changes nothing, so an *always* rule may ask; another zoom takes over from where the first has got to. Every scene starts at 100; to start closer, zoom over 0 seconds when the scene starts. Fixed layers do not zoom, and backdrops zoom less, by their parallax.
- `game.end` ends the run. The first one in a step counts, and the step is finished, later rules included. Then nothing moves: no steps, no timers, and the game gets no input. A scene change or restart asked for in the same step never comes. The words are worked out at that moment. Left out or empty, they are "You win!", "Game over" or "The end", by the result. The page around the game shows them on a panel with "Play again" (04 section 5), so no Words Thing is needed. If a Value of the whole project is called Score, the panel shows it too. A game with an ending of its own does without this action.
- Leaving the scene closes the box and clears the queue. All text appears at once; letter by letter is **later**.

**Later:** push a Copy; freeze and unfreeze the scene; move the camera other than by zoom; wait inside a rule; stop running this rule; pin one Copy to another; copy a Copy; save slots; write to a debug list. *Wait* is left out because picks would have to survive while the world changes. Timers do the job.

## 11. Formulas

A gap for a number, text, yes/no or direction holds either a plain value or `{ "f": "..." }`. Formulas are parsed by our own code when the project loads. **No `eval`, no `Function`, ever.**

Names are stored as ids: `[v_score] + 10`. The editor shows `Score + 10`, with the names as chips, so names may contain spaces and renaming breaks nothing.

```
formula    = or ;
or         = and , { "or" , and } ;
and        = not , { "and" , not } ;
not        = "not" , not | comparison ;
comparison = join , [ ( "=" | "!=" | "<" | "<=" | ">" | ">=" ) , join ] ;
join       = sum , { "&" , sum } ;
sum        = product , { ( "+" | "-" ) , product } ;
product    = sign , { ( "*" | "/" ) , sign } ;
sign       = "-" , sign | primary ;
primary    = number | text | "yes" | "no" | name | call | "(" , formula , ")" ;
call       = word , "(" , [ formula , { "," , formula } ] , ")" ;
name       = "[" , id , [ "~" , ( "other" | "new" ) ] , { "." , id } , "]" ;
number     = digit , { digit } , [ "." , digit , { digit } ] ;
text       = '"' , { any character except " and \ | '\"' | '\\' | '\n' } , '"' ;
word       = lower-case letter , { letter | digit } ;
```

`and`, `or`, `not`, `yes` and `no` are reserved. Spaces separate and mean nothing else.

**Names**

| Form | Meaning |
|---|---|
| `[v_score]` | A Project or Scene Value |
| `[t_crab.v_health]` | A Copy's Value. Also `[g_baddies.v_health]`, `[t_crab~other.v_health]`, `[t_crab~new.x]` |
| `[t_crab.x]` | A property: those in section 10, plus `visible`, `speed`, `direction`, `facing`, `height`, `width`, `depth`, `solidHeight`, `homeX`, `homeY`, `age` (seconds), `text`, `look` (its name) |
| `[t_swab.platformWalker.jumpHeight]` | A trait setting or reading (section 12) |
| `[scene.time]` `[scene.width]` `[scene.height]` | Time in seconds since the scene started; the size of its plane |
| `[pointer.x]` `[pointer.y]` | On the plane (section 4). The last position if a touch has ended |
| `[camera.x]` `[camera.y]` | The point on the plane at the centre of the view |
| `[camera.zoom]` | In percent, as it is in this step. The player's *less motion* setting never changes it |
| `[speech.choice]` | The last answer |
| `[loop.index]` | 1, 2, 3 in the nearest "for each" or "repeat"; 0 outside |

`width` and `depth` are the hit shape's size along x and y.

`direction` is the way the Copy last moved, or meant to move, as an exact angle. `facing` is the nearest drawn facing, so a Look with four facings can only give four answers. To aim a shot use `direction`. When the Copy is still, or slower than 5 px/s, `direction` keeps its last value; before it has ever moved, it is the facing it was created with. Turning and pointing do not change it.

**Functions**

| Group | Functions |
|---|---|
| Numbers | `abs(n)` `min(a, b, …)` `max(a, b, …)` `clamp(n, low, high)` `round(n)` `round(n, places)` `floor(n)` `ceil(n)` `mod(a, b)` `sqrt(n)` `pow(a, b)` `sign(n)` `lerp(a, b, t)` |
| Angles, degrees | `sin(d)` `cos(d)` `angle(x1, y1, x2, y2)` `distance(x1, y1, x2, y2)` |
| Chance | `random(low, high)` any number, low included; `randomWhole(low, high)` both ends included |
| Text | `length(t)` `upper(t)` `lower(t)` `contains(t, part)` `slice(t, start, count)` first letter is 1; `pad(n, digits)` `number(t)` |
| Time | `timeLeft("Tide")` seconds left on a scene timer, `timeLeft("Nap", [t_crab])` on a Copy's own; 0 if not running. The Copy is read, and picked, like `[t_crab.x]` |
| Choice | `if(test, a, b)` |
| Copies | `count([t_crab])` living; `picked([t_crab])` picked by this rule so far, or living if not narrowed; `total([t_crab.v_points])` `highest(…)` `lowest(…)` `average(…)` over all living |

The Copies functions never narrow anything and never make an action run more often. `highest` and the others give 0 if there are no Copies. `if`, `and` and `or` work out only the parts they need. `mod` takes the sign of the second number. `round` takes halves away from zero. `upper` and `lower` change A to Z only, because full case rules can vary between browsers.

**Types** are checked when loading. `+ - * /` and the order operators take numbers. `&` joins anything as text. `=` and `!=` take two of the same type, and text must match exactly, including capitals. There are no hidden conversions. As text, a number shows up to 3 decimal places without trailing zeros, always with a point; yes/no shows as "yes" or "no". The shared formatter is 03's.

**Nothing in a formula can stop a game.**

| Trouble | Result |
|---|---|
| Does not parse, wrong types, missing name, unknown function | Found on loading; the rule is unfinished. A text Thing's content shows as empty |
| Divide by zero, `mod` by zero, `sqrt(-1)`, any result that is not finite | 0, and a warning |
| No Copy to read | 0, "" or no, and a warning |
| A Copy without that Value or trait | 0, "" or no |
| `number("cat")` | 0 |
| `slice` past the end | What there is, or "" |
| `clamp` or `random` with ends reversed | The ends are swapped |
| Out of budget | The rule is abandoned for this step (section 7) |

`sin`, `cos`, `angle` and `pow` must use 03's `kmath`, since browsers may differ in the last digit. Chance uses 03's *rules* stream and no other.

## 12. Traits, as rules see them

03 owns the physics and every default. This is the contract between them.

```ts
interface TraitSpec {
  type: TraitType
  mover: boolean
  views: ('flat' | 'isometric')[]    // elsewhere it rests (section 4)
  settings: Record<string, { type: 'number' | 'yesNo' | 'option' | 'thing' | 'path' | 'control'; default: SettingData
                             min?: number; max?: number; options?: string[] }>   // read and write
  readings: Record<string, 'number' | 'text' | 'yesNo'>    // read only
  conditions: CatalogueEntry[]       // ids start with the trait's type
  actions: CatalogueEntry[]
}
```

- A trait condition takes one `who`, is a pure test of one Copy, and has the same picking rules as any other. A trait never picks, writes a Value or runs a rule itself.
- A trait raises its moments in phases 2 to 4, so that rules see them in the same step.
- A change made by a rule acts from the next step's phase 2.
- While a trait is off or resting, its conditions are false and its readings are 0, "" or no. Its settings can still be read and written, and are kept.
- `trait.on` for a trait the Copy does not have does nothing. Traits cannot be added in play.
- 03's `checkTraits` table still applies. A rule that would break it is refused with a warning.

**Movers.** Platform Walker, Top-down Mover, Projectile, Bouncer, Path Follower, Chaser and Car. A Thing may have several, but **at most one is on for a Copy**.

- *Default:* the first mover added is on. Movers added later start off. The editor lets the user choose another, or none. If a file has two on, the first in the list wins. Section 4 covers a mover that rests.
- `trait.on` for a mover turns the others off. Non-movers are unaffected.
- `trait.off` for the active mover leaves none, and the Copy stands still.
- If rules switch several times in a step, the last wins. 03 defines what happens to velocity.

| Trait | Settings that rules and files use | Readings | Conditions | Actions |
|---|---|---|---|---|
| `platformWalker` | controlledBy, topSpeed, speedUp, slowDown, airControl, jumpHeight, gravity, fallSpeed, shortHop, extraJumps, coyoteTime, jumpBuffer, turnAtEdges | | O `isOnGround` *is on the ground*; O `isRising`; O `isFalling`; M `jumps`; M `lands` | `jump` *make [who] jump*, even in the air |
| `topDownMover` | controlledBy, directions, topSpeed, speedUp, slowDown, turnToFace, keepInside, arrowsFollow, hopControl, hopHeight | | | |
| `projectile` | speed, direction, gravity, onSolid, lifetime, removeOutside, turnToFace | | M `hitsSolid` *hits something Solid* | |
| `bouncer` | speed, startAngle, edgeEast, edgeSouth, edgeWest, edgeNorth, energyKept, **slowDown**, gravity, avoidFlatAngles | | M `rebounds`; M `hitsEdge` *hits the scene's edge* [side] | |
| `pathFollower` | path, speed, atEnd, wait, startPosition, ease, turnToFace | progress (0 to 100) | M `reachesPoint`; M `reachesEnd` | `restart` *send [who] back to the start of its path* |
| `chaser` | target, speed, range, stopWithin, mode, turningLimit | | O `seesTarget` *has something to follow* | |
| `car` | controlledBy, steering, goesByItself, topSpeed, speedUp, slowDown, brake, reverseSpeed, turnRate, grip, slideControl, slideGrip, weight, bounce, bumpsCars, speedHere, gripHere | heading, forwardSpeed, sliding (all numbers) | O `isSliding` *is sliding* / *is not sliding*; O `isReversing` *is reversing* / *is not reversing*; M `hitsHard` *hits something hard* | `driveTowards` *drive [who] towards [target]⌖ at [power: 100] % power*; `driveTo` *drive [who] towards [x: 100], [y: 40] at [power: 100] % power* |
| `solid` | affects | | | |
| `oneWayLedge` | dropThrough | | | |
| `draggable` | direction, grid, blockedBySolids, returnUnlessOn, **notOn**, bringToFront | | M `isPickedUp`; O `isHeld`; M `isDropped`; O `canDrop` *can be put down here* / *cannot be put down here*; M `goesBack` *goes back to where it was picked up* | `letGo` *make the player let go of [who]* |
| `cameraTarget` | deadZoneWidth, deadZoneHeight, smoothing, lookAhead, keepInside | | | |
| `screenWrap` | direction, edge | | M `wraps` *goes round to the other side* | |
| `fades` | fadeIn, fadeOut, start, after | | M `timeUp` *time is up* | `restart` *start [who]'s time again* |

- `controlledBy` is `player1`, `player2`, `patrol` (Platform Walker only) or `rules`. Setting it by rule is how a football game changes the player you control.
- `arrowsFollow` is `screen` or `tiles`. `hopControl` is a control id, or `off`.
- **`car`** is defined in [09-car-mover.md](09-car-mover.md), with every default and range. It fits both views. `steering` is `automatic`, `wheel` or `point`. `slideControl` is a control id, `off`, or `action1` or `action2`, which mean that button of whoever controls the Car; the default is `action1`. For ice, mud and boosts, rules set `speedHere` and `gripHere` and leave the Car's own numbers alone.
- `projectile.direction` is a number, or the text `angle` for the Copy's own angle, which is the default.
- Screen Wrap overrides Top-down Mover's `keepInside` along the axes it wraps, so the two can be used together without changing a setting.
- `pathFollower.path` names a path of the project. The first point is always (0, 0); validation refuses anything else. *Loop* adds a leg from the last point back to the first. Its points are offsets from the Copy's starting position, so several Copies can share one path from different places.
- `draggable.returnUnlessOn` and `draggable.notOn` are each a Thing or Group id, or `off`, which is the default. To forbid several Things, make a Group of them. A Copy never counts itself.
- `draggable.canDrop` is true only while the Copy is held, and only if letting go now would leave it there. So its `not` form is also true for a Copy nobody is holding: pair it with `isHeld`, as in "Pallet is held, and Pallet cannot be put down here: show Cross on Footprint". The editor adds `isHeld` when it offers the `not` form.
- `draggable.isDropped` means *put down and staying*. A Copy let go where it may not be raises `goesBack` instead, and rules already find it back in its old place.
- `fades.start` is `whenRemoved` or `afterTime`; `after` is in seconds.
- **`bouncer.slowDown`**: speed lost each second, in px/s², default 0. With it above 0 the speed is not topped up, `speed` may be 0 at the start, and "avoid flat angles" is ignored. This is how a ball rolls to a stop.

**Fades and removal.** There is one kind of removal, and Fades only changes how it looks.

- *A rule removes the Copy:* it is gone for rules at once, and its picture fades.
- *The set time runs out:* the trait raises `fades.timeUp` before the rules of that step. The Copy is still alive, so that step's rules can match it, read it, count it, and make something in its place. At the end of the step it starts leaving, which is the same as being removed.
- *To save it,* a rule in that step may turn Fades off for it or use `fades.restart`. Once it is leaving, nothing brings it back.
- When the fade-out ends, the picture disappears. Rules are not told; they saw `timeUp`.

A Projectile that hits a Solid, runs out of time or leaves the scene is removed in the same way: at the end of the step, after rules have had one look.

## 13. A complete tiny project

A cut-down take on 01's Moth Supper. Crumb eats Jumpers and grows. A Mothball ends the game.

```json
{
  "format": 1,
  "id": "p_moth",
  "title": "Tiny Moth Supper",
  "author": "",
  "viewSize": {"width": 640, "height": 360},
  "picture": "pixel",
  "barColour": "#1c1a24",
  "firstScene": "s_wardrobe",
  "scenes": [
    {
      "id": "s_wardrobe",
      "name": "Wardrobe",
      "view": {"kind": "flat", "tile": {"width": 32, "height": 32}},
      "width": 640,
      "height": 360,
      "background": "#3a2f45",
      "layers": [
        {
          "id": "l_main",
          "name": "Main",
          "fixed": false,
          "parallax": {"x": 1, "y": 1},
          "opacity": 100,
          "visible": true
        },
        {
          "id": "l_words",
          "name": "Words",
          "fixed": true,
          "parallax": {"x": 1, "y": 1},
          "opacity": 100,
          "visible": true
        }
      ],
      "copies": [
        {"id": "c_crumb", "thing": "t_crumb", "layer": "l_main", "x": 320, "y": 180},
        {"id": "c_jumper1", "thing": "t_jumper", "layer": "l_main", "x": 90, "y": 80},
        {"id": "c_jumper2", "thing": "t_jumper", "layer": "l_main", "x": 540, "y": 290, "values": {"v_points": 25}},
        {
          "id": "c_ball",
          "thing": "t_mothball",
          "layer": "l_main",
          "x": 60,
          "y": 300,
          "traits": {"bouncer": {"settings": {"speed": 120}}}
        },
        {"id": "c_message", "thing": "t_message", "layer": "l_words", "x": 320, "y": 24}
      ],
      "values": [{"id": "v_over", "name": "Supper is over", "type": "yesNo", "start": false}],
      "useSharedRules": true,
      "rules": {
        "items": [
          {"kind": "note", "id": "r_note", "text": "Each Jumper has its own Points."},
          {
            "kind": "rule",
            "id": "r_eat",
            "when": [{"id": "x_eat1", "test": "copy.touches", "with": {"a": {"ref": "t_crumb"}, "b": {"ref": "t_jumper"}}}],
            "do": [
              {
                "id": "x_eat2",
                "act": "value.add",
                "with": {"amount": {"f": "[t_jumper.v_points]"}, "value": {"value": "v_score"}}
              },
              {"id": "x_eat3", "act": "copy.remove", "with": {"who": {"ref": "t_jumper"}}},
              {
                "id": "x_eat4",
                "act": "copy.changeProperty",
                "with": {"who": {"ref": "t_crumb"}, "property": "size", "by": 20}
              }
            ]
          },
          {
            "kind": "section",
            "id": "r_endings",
            "name": "Endings",
            "items": [
              {
                "kind": "rule",
                "id": "r_lose",
                "when": [
                  {
                    "id": "x_lose1",
                    "test": "copy.touches",
                    "with": {"a": {"ref": "t_mothball"}, "b": {"ref": "t_crumb"}}
                  },
                  {"id": "x_lose2", "test": "value.isYes", "with": {"value": {"value": "v_over"}}, "not": true}
                ],
                "do": [
                  {"id": "x_lose3", "act": "copy.remove", "with": {"who": {"ref": "t_crumb"}}},
                  {"id": "x_lose4", "act": "text.set", "with": {"who": {"ref": "t_message"}, "text": "Mothballed!"}},
                  {"id": "x_lose5", "act": "value.set", "with": {"value": {"value": "v_over"}, "to": true}},
                  {"id": "x_lose6", "act": "timer.start", "with": {"name": "Again", "seconds": 2}}
                ]
              },
              {
                "kind": "rule",
                "id": "r_win",
                "when": [
                  {"id": "x_win1", "test": "copy.noneLeft", "with": {"who": {"ref": "t_jumper"}}},
                  {"id": "x_win2", "test": "value.isYes", "with": {"value": {"value": "v_over"}}, "not": true}
                ],
                "do": [
                  {
                    "id": "x_win3",
                    "act": "text.set",
                    "with": {"who": {"ref": "t_message"}, "text": {"f": "\"All eaten! Score \" & [v_score]"}}
                  },
                  {"id": "x_win4", "act": "value.set", "with": {"value": {"value": "v_over"}, "to": true}},
                  {"id": "x_win5", "act": "timer.start", "with": {"name": "Again", "seconds": 2}}
                ]
              },
              {
                "kind": "rule",
                "id": "r_again",
                "when": [{"id": "x_again1", "test": "timer.finishes", "with": {"name": "Again"}}],
                "do": [{"id": "x_again2", "act": "game.restart", "with": {}}]
              }
            ]
          }
        ]
      },
      "cameraStart": {"x": 320, "y": 180}
    }
  ],
  "things": [
    {
      "id": "t_crumb",
      "name": "Crumb",
      "kind": "picture",
      "looks": [
        {
          "id": "k_crumb",
          "name": "Flutter",
          "madeFor": "flat",
          "facings": [
            {
              "frames": [
                {"image": "a_moth", "x": 0, "y": 0, "w": 24, "h": 24},
                {"image": "a_moth", "x": 24, "y": 0, "w": 24, "h": 24}
              ]
            }
          ],
          "fps": 8,
          "repeats": "loop",
          "anchor": {"x": 12, "y": 12},
          "shape": {"kind": "circle", "x": 0, "y": 0, "r": 9},
          "solidHeight": 16
        }
      ],
      "traits": [
        {"type": "topDownMover", "on": true, "settings": {"topSpeed": 160}},
        {"type": "screenWrap", "on": true, "settings": {}}
      ],
      "values": []
    },
    {
      "id": "t_jumper",
      "name": "Jumper",
      "kind": "picture",
      "looks": [
        {
          "id": "k_jumper",
          "name": "Woolly",
          "madeFor": "flat",
          "facings": [{"frames": [{"image": "a_jumper", "x": 0, "y": 0, "w": 32, "h": 32}]}],
          "fps": 1,
          "repeats": "loop",
          "anchor": {"x": 16, "y": 16},
          "shape": {"kind": "box", "x": -14, "y": -12, "w": 28, "h": 26},
          "solidHeight": 8
        }
      ],
      "traits": [],
      "values": [{"id": "v_points", "name": "Points", "type": "number", "start": 10}]
    },
    {
      "id": "t_mothball",
      "name": "Mothball",
      "kind": "picture",
      "looks": [
        {
          "id": "k_mothball",
          "name": "Roll",
          "madeFor": "flat",
          "facings": [{"frames": [{"image": "a_mothball", "x": 0, "y": 0, "w": 16, "h": 16}]}],
          "fps": 1,
          "repeats": "loop",
          "anchor": {"x": 8, "y": 8},
          "shape": {"kind": "circle", "x": 0, "y": 0, "r": 8},
          "solidHeight": 16
        }
      ],
      "traits": [{"type": "bouncer", "on": true, "settings": {"speed": 90, "startAngle": 45}}],
      "values": []
    },
    {
      "id": "t_message",
      "name": "Message",
      "kind": "text",
      "looks": [],
      "traits": [],
      "values": [],
      "text": {
        "content": {"f": "\"Score \" & [v_score] & \"   Best \" & [v_best]"},
        "size": 16,
        "colour": "#ffffff",
        "align": "centre",
        "width": 600,
        "height": 24
      }
    }
  ],
  "groups": [],
  "values": [
    {"id": "v_score", "name": "Score", "type": "number", "start": 0},
    {"id": "v_best", "name": "Best", "type": "number", "start": 0, "saved": true}
  ],
  "controls": [
    {
      "id": "i_left",
      "name": "Left",
      "player": 1,
      "role": "left",
      "keys": ["ArrowLeft", "KeyA"],
      "gamepad": ["dpadLeft"]
    },
    {
      "id": "i_right",
      "name": "Right",
      "player": 1,
      "role": "right",
      "keys": ["ArrowRight", "KeyD"],
      "gamepad": ["dpadRight"]
    },
    {"id": "i_up", "name": "Up", "player": 1, "role": "up", "keys": ["ArrowUp", "KeyW"], "gamepad": ["dpadUp"]},
    {
      "id": "i_down",
      "name": "Down",
      "player": 1,
      "role": "down",
      "keys": ["ArrowDown", "KeyS"],
      "gamepad": ["dpadDown"]
    }
  ],
  "paths": [],
  "tilesets": [],
  "palette": [],
  "sharedRules": {
    "items": [
      {
        "kind": "rule",
        "id": "r_best",
        "when": [
          {
            "id": "x_best1",
            "test": "value.compare",
            "with": {"left": {"f": "[v_score]"}, "op": ">", "right": {"f": "[v_best]"}}
          }
        ],
        "do": [{"id": "x_best2", "act": "value.set", "with": {"value": {"value": "v_best"}, "to": {"f": "[v_score]"}}}]
      }
    ]
  },
  "assets": [
    {
      "id": "a_moth",
      "name": "Moth",
      "kind": "image",
      "file": "assets/a7bd6196f4197aa89ead132ae0948f56759762566020b1c2d66f7865994f43b6.png",
      "bytes": 412,
      "author": "Knockabout",
      "sourceUrl": "",
      "licence": "CC0-1.0",
      "origin": "drawn",
      "width": 48,
      "height": 24
    },
    {
      "id": "a_jumper",
      "name": "Jumper",
      "kind": "image",
      "file": "assets/bf263da9cba1cbd2f4e4be2b830c1f226a9d357fd9e4184f476f67877993d7d4.png",
      "bytes": 388,
      "author": "Knockabout",
      "sourceUrl": "",
      "licence": "CC0-1.0",
      "origin": "drawn",
      "width": 32,
      "height": 32
    },
    {
      "id": "a_mothball",
      "name": "Mothball",
      "kind": "image",
      "file": "assets/84965e40b07c8df98b8951e181fd9bac87158ec74774afcee37d179b5b113209.png",
      "bytes": 201,
      "author": "Knockabout",
      "sourceUrl": "",
      "licence": "CC0-1.0",
      "origin": "drawn",
      "width": 16,
      "height": 16
    }
  ]
}
```

The hashes and byte counts are placeholders. If Crumb eats the last Jumper and is hit in the same step, the lose rule comes first and sets *Is over*, so the win rule does not run. Order decides ties, and the reader can see it.
