# Contributing

Two parts of the specification are here, because tests read them: [rules and the project file](spec/02-rules-and-model.md) and [the Car trait](spec/09-car-mover.md). Comments in the code that name other files in `docs/spec`, `docs/decisions` or `prototypes` point at working notes that are not in this repository.

## Commands

Use Node 26.15.1 (`.nvmrc`). Install with `npm ci`; install scripts are off.

| Command | Does |
|---|---|
| `npm run check` | Types, public types, Biome, imports, determinism, licences |
| `npm test` | Vitest, in Node |
| `npm run build` | Declarations, and the page for the browser tests |
| `npm run test:browsers` | The same replays in Chromium, Firefox and WebKit. First: `npx playwright install chromium firefox webkit` |
| `npm run golden -- <group>` | Stores the hashes of one group of scenarios again. Only when a step's result is meant to change. `core` and `maths` also need a flag, which it tells you |
| `npm run fix` | Formats, and applies safe lint fixes |
| `node --expose-gc scripts/measure-snapshot.ts` | Snapshot size and time with 1,000 Copies |

## Who owns what

Edit only your own folder, and three files that carry its name (for sound, `input`):

- `tests/replays/scenarios/<name>.ts`: your replays. All browsers run them.
- `tests/replays/golden/<name>.json`: their hashes, written by `npm run golden -- <name>`.
- `docs/decisions/<name>.md`: choices the specification left open, with file and section.

Your folder's `index.ts` holds stand-ins: replace the bodies, keep the names and signatures. Everything else that is shared belongs to the integrator: `RUNTIME_VERSION`, `docs/decisions.md`, and the scenarios `core` and `games`.

| Folder | Owner | May import |
|---|---|---|
| `packages/model` | C1 | Nothing of ours |
| `packages/runtime/src/*.ts`, `sim/core` | C2 | |
| `packages/runtime/src/sim/rules` | A | `sim/core/index.ts`, `view/index.ts`, and `roomFor()` |
| `packages/runtime/src/sim/collision` | B1, parting Cars included | `sim/core/index.ts` |
| `packages/runtime/src/sim/traits` | B2 | `sim/core/index.ts`, `view/index.ts`, and `sweep()` and `overlapping()` |
| `packages/runtime/src/view` | V. Also finds blocks under a point: `blockItems()` | Only the model |
| `packages/runtime/src/presenter/render` | Ca | `view`, `sim/core`, PixiJS |
| `packages/runtime/src/presenter/input`, `audio` | Cb | `view`, `sim/core` |
| `packages/runtime/src/history` | D | The public runtime |

## World state

It is in `sim/core/world.ts`. Each field has one folder that writes it, given in the tables there. Take `WorldFor<'traits'>` (or your folder) and TypeScript makes the rest read-only. Change what you do not own through the functions in `sim/core/change.ts`. Do not cast.

**To ask for a field,** do not add it. Tell the owner of C2: its name and type, which folder writes it, whether it can affect a later step, and what reads it. Ask the same way for a phase, or for a function in `change.ts`. Something private to one trait needs no field: use `trait.memory`.

- State is plain data: no classes, functions, Maps or hidden caches, or `snapshot()` throws. Keep work derived from the document in a `WeakMap` keyed by `world.game`.
- Use `sim/core/kmath.ts`, not `Math.sin`, `**` and the like. Use `chance()`, not `Math.random`. No dates, no `localeCompare`, no lists or `let` at module level. `check:determinism` refuses them.
- Every loop is over a fixed list or spends a budget with `spend()`.
- Sounds, effects and juice are cues. They never change state.

## Stored fields

A project with a field we do not know is refused (02). So after the first public release, **every new stored field must raise `format`**, even an optional one: older versions would refuse the file without saying why. With a higher `format` they say that it needs a newer Knockabout. Add the migration, and a stored file of the old format that must still open.

`validate()` must take time and memory in proportion to the file. When you add a check, look things up with `packages/model/src/lookups.ts`, not by searching a list, shorten names in messages with `short()`, and add a costly case to `validate/hostile.ts`.

## Tests

- Put unit tests beside the code, as `name.test.ts`.
- Every step of every scenario is compared with a stored hash, in Node and in each browser. The hashes of `games` will change when your work lands. Run `npm run golden -- games`, and say why in the commit. If two branches both changed it, run it again after merging. A change in `core` means you have altered something that is not yours, unless you are V: only V and C2 may store it.
- `tests/replays/math-bits.json` holds what `kmath` gives for very many numbers, bit for bit, and is checked in the same places. It changes only with `kmath`, which only C2 changes. If it differs in one browser, that browser computes differently: do not store it again.
- `makeRuntime(options, phases)` runs the real loop with your own phases in place of the stand-ins.
- `fc.assert` returns a promise: **await it**. Lint refuses it otherwise.
- See each property fail once, by breaking the code on purpose.
- If a step's result changes, tell the integrator, who changes `RUNTIME_VERSION`. Otherwise old replays will be blamed on the player.

## Done means

1. It does what the specification says, and its tests are in.
2. `check`, `test`, `build` and `test:browsers` pass from a clean `npm ci`.
3. You touched only your own folder and your three files, or `games.json` by `npm run golden -- games`. V may also store `core.json`, when a change to `view` is meant to move it.
4. Choices the specification left open are in your decisions file, with file and section.
5. You said plainly what is missing, skipped or untested.
