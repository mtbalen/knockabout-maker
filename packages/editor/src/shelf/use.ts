// What a click in the Shelf does. Nothing here is a dead end: if a file cannot be had, it says so and nothing changes.
import type { Asset, ProjectDoc, Scene, Thing } from '@knockabout/model'
import { offerHero } from '../looks/hero-offer.ts'
import { walkRules } from '../looks/walk-rules.ts'
import { useBench } from '../shell/ui/index.ts'
import { addSound } from '../sounds/commands.ts'
import { assetOfReady, type Keep } from '../sounds/ready.ts'
import { addTileset, gridOf, paintTiles } from '../stage/commands.ts'
import { coverGround } from '../stage/ground.ts'
import { takeTiles } from '../stage/take-tiles.ts'
import { addThing } from '../things/commands.ts'
import { drawingFor } from '../things/drawings.ts'
import { assetOfDrawing, freeName, plainTiles, thingOfReady } from '../things/make.ts'
import { useNewThing } from '../things/new-thing.tsx'
import { dress, setBackdrop, setMusic } from './commands.ts'
import type { Entry } from './entries.ts'
import { contentsOf } from './fetch.ts'
import type { Library, LibraryMusic, LibrarySound } from './library.ts'
import { assetOfHeard, backdropParts, bringFile, looksOf, type Placed, thingOf, tilesetOf } from './make.ts'
import { closeShelf, type Want } from './open.ts'

/** Is there anything in this scene to stand on? */
export function hasGround(project: ProjectDoc, scene: Scene): boolean {
  const solid = new Set(
    project.things.flatMap(({ id, traits }) =>
      traits.some(({ type, on }) => on && (type === 'solid' || type === 'oneWayLedge')) ? [id] : [],
    ),
  )
  return (
    scene.copies.some(({ thing }) => solid.has(thing)) ||
    scene.layers.some(({ tiles }) => tiles !== undefined && /[^A=]/.test(tiles.cells))
  )
}
/** What a Look is called that shows something on its way. */
const MOVING = ['Walk', 'Drives', 'Rolls', 'Fly']
/** Shows Walk, or the like, while it moves. */
export function walkingRules(thing: Thing) {
  const [stand] = thing.looks
  const walk = thing.looks.find(({ name }) => MOVING.includes(name))
  return stand && walk && walk !== stand ? walkRules(thing, stand, walk.id) : undefined
}

const walks = (thing: Thing) =>
  walkingRules(thing) !== undefined ||
  thing.traits.some(({ type }) => type === 'platformWalker' || type === 'topDownMover')

export function useShelf(want: Want) {
  const { bench, session, tell, announce } = useBench()
  const make = useNewThing()
  const now = () => {
    const { project } = bench.project.get()
    const { scene: at } = bench.view.get()
    return { project, scene: (project.scenes.find(({ id }) => id === at) ?? project.scenes[0]) as Scene }
  }
  const sorry = (name: string) =>
    `${name} could not be fetched. It needs the internet the first time. Nothing has changed.`
  const itemOf = async ({ key, from }: Entry): Promise<Placed | null> => {
    if (!('set' in from)) return null
    return (await contentsOf(from.set.id)).items.find(({ id }) => id === key) ?? null
  }
  const putGround = async () => {
    if (!session) return
    try {
      const { project, scene } = now()
      const made = await plainTiles(scene.view, session, project.assets)
      const layer = scene.layers.find(({ fixed, parallax: { x, y } }) => !fixed && x === 1 && y === 1)
      if (!layer) return
      const known = project.tilesets.find(({ image }) => image === made.tileset.image)
      const tileset = known ?? made.tileset
      if (!known) bench.project.run(addTileset, made)
      const { columns, rows } = gridOf(scene)
      const painted = Array.from({ length: columns }, (_, column) => [column, rows - 1, EARTH] as const)
      bench.project.run(paintTiles, { scene: scene.id, layer: layer.id, tileset: tileset.id, painted })
      tell('There is ground along the bottom now. The brush paints more of it.')
    } catch {
      tell('The ground could not be drawn. Try again.')
    }
  }
  /** Words for what still needs doing, so that it does something sensible in Play. */
  const advise = (thing: Thing) => {
    const { project, scene } = now()
    const has = (type: string) => thing.traits.find((each) => each.type === type && each.on)
    const chaser = has('chaser')
    if (has('platformWalker') && !hasGround(project, scene))
      tell(`${thing.name} falls until there is something to stand on.`, {
        actions: [{ words: 'Put ground under it', run: () => void putGround() }],
      })
    else if (chaser && !chaser.settings.target) tell(`${thing.name} chases somebody once Details says whom.`)
    else if (has('pathFollower'))
      tell(`${thing.name} moves along a path. Place it, then draw its path from Details.`)
  }

  const newThing = async (entry: Entry, library: Library | null) => {
    if (!session) return
    const { name, from } = entry
    if ('drawing' in from) return void make.drawing(from.drawing)
    let made: Thing | null = null
    const id = await make.slowly(`Getting ${name}…`, sorry(name), async () => {
      const item = await itemOf(entry)
      if (!item?.thing || !library) throw new Error(`${name} is not in the library.`)
      const { sources } = library
      const all = await thingOf({ ...item, thing: item.thing }, { ...now(), sources, session })
      made = all.thing
      return { ...all, rules: walkingRules(all.thing) }
    })
    // One sentence at a time: who is to walk comes first.
    if (id && made && !(walks(made) && offerHero({ bench, tell, announce }, id))) advise(made)
  }
  /** For all but a new Thing: gets it, and says so if it cannot. */
  const get = async (name: string, what: () => Promise<void>) => {
    announce(`Getting ${name}…`)
    try {
      await what()
    } catch {
      tell(sorry(name))
    }
  }

  /** Into the game, with the sheet still open and nothing in hand. Null: its files could not be had. */
  const collect = async (entry: Entry, library: Library | null): Promise<{ thing: Thing | null } | null> => {
    if (!session) return null
    const { name, from, kind } = entry
    try {
      const around = now()
      const { project, scene } = around
      if ('drawing' in from) {
        const made = await assetOfDrawing(drawingFor(from.drawing, scene.view.kind), session, project.assets)
        const thing = thingOfReady(freeName(now().project.things, name), from.drawing, made, scene.view)
        bench.project.run(addThing, { thing, assets: [made.asset], rules: walkingRules(thing) })
        return { thing }
      }
      const item = await itemOf(entry)
      if (!item || !library) return null
      const { thing, tileset } = item
      const more = { ...around, sources: library.sources, session }
      if (kind === 'thing' && thing) {
        const made = await thingOf({ ...item, thing }, more)
        bench.project.run(addThing, { ...made, rules: walkingRules(made.thing) })
        return { thing: made.thing }
      }
      if (kind === 'tiles' && tileset) {
        const made = await tilesetOf({ ...item, tileset }, more)
        if (!project.tilesets.some(({ id }) => id === made.tileset.id)) bench.project.run(addTileset, made)
      } else bench.project.run(setBackdrop, { scene: scene.id, backdrop: await backdropParts(item, more) })
      return { thing: null }
    } catch {
      return null
    }
  }

  return {
    collect,
    /** Done with taking several: the first is in hand, and it is said what is missing. */
    collected(things: readonly Thing[]) {
      closeShelf()
      const [first] = things
      if (!first) return
      bench.view.set({ selection: { kind: 'things', ids: [first.id] } })
      const walker = things.find(({ traits }) => traits.some(({ type }) => type === 'platformWalker'))
      const { project, scene } = now()
      if (walker && !hasGround(project, scene)) return advise(walker)
      tell(
        things.length === 1
          ? `Click the Stage to place ${first.name}.`
          : `Click the Stage to place ${first.name}. The others wait under Things.`,
      )
    },
    async picture(entry: Entry, library: Library | null) {
      if (!session) return
      const { name, from, kind } = entry
      closeShelf()
      if (want.for === 'picture')
        return get(name, async () => {
          const around = now()
          const { project, scene } = around
          if ('drawing' in from) {
            const made = await assetOfDrawing(
              drawingFor(from.drawing, scene.view.kind),
              session,
              project.assets,
            )
            const { looks } = thingOfReady(name, from.drawing, made, scene.view)
            bench.project.run(dress, { thing: want.thing, looks, assets: [made.asset] })
          } else {
            const item = await itemOf(entry)
            if (!item?.thing || !library) throw new Error(name)
            const { sources } = library
            const made = await looksOf({ ...item, thing: item.thing }, { ...around, sources, session })
            bench.project.run(dress, { thing: want.thing, ...made })
          }
          announce('The picture is changed.')
        })
      if (kind === 'thing') return newThing(entry, library)
      return get(name, async () => {
        const item = await itemOf(entry)
        if (!item || !library) throw new Error(name)
        const around = { ...now(), sources: library.sources, session }
        const { tileset } = item
        if (kind === 'tiles' && tileset && want.for === 'ground') {
          const isThere = coverGround(bench, await tilesetOf({ ...item, tileset }, around), item.first)
          tell(
            isThere
              ? `The ground of ${around.scene.name} is ${name} now.`
              : `${name} has only Solid tiles, and nobody could move on them. Nothing has changed.`,
          )
        } else if (kind === 'tiles' && tileset) {
          takeTiles(bench, await tilesetOf({ ...item, tileset }, around), item.first)
          tell(`In your hand: ${name}. Paint on the Stage.`)
        } else {
          const scene = around.scene.id
          bench.project.run(setBackdrop, { scene, backdrop: await backdropParts(item, around) })
          tell(`${name} is behind ${around.scene.name} now.`)
        }
      })
    },
    noBackdrop() {
      closeShelf()
      bench.project.run(setBackdrop, { scene: now().scene.id, backdrop: null })
    },
    /** Into the game, ready for its rules. False: its file could not be had. */
    async sound(item: LibrarySound, library: Library): Promise<boolean> {
      if (!session) return false
      const { project } = bench.project.get()
      try {
        let asset: Asset
        if ('recipe' in item) asset = assetOfReady(item, session as Keep, project.assets)
        else {
          asset = assetOfHeard(item, { sources: library.sources, assets: project.assets })
          await bringFile(item.file, session)
        }
        bench.project.run(addSound, { asset })
        announce(`${item.name} is in the game now.`)
        return true
      } catch {
        return false
      }
    },
    async music(item: LibraryMusic | Asset | null, library: Library): Promise<boolean> {
      const { scene, project } = now()
      if (!session) return false
      try {
        let asset: Asset | null = null
        if (item && 'mood' in item) {
          asset = assetOfHeard(item, { sources: library.sources, assets: project.assets })
          await bringFile(item.file, session)
        } else if (item) asset = item
        bench.project.run(setMusic, { scene: scene.id, asset })
        announce(asset ? `${scene.name} plays ${asset.name} now.` : `${scene.name} has no music now.`)
        return true
      } catch {
        return false
      }
    },
  }
}
/** Among our plain tiles, which count from 1. */
const EARTH = 5
