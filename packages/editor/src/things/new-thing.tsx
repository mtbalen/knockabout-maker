// Making a Thing: a picture from the computer, one of ours, words or a button.
import type { Scene } from '@knockabout/model'
import { useEffect, useRef } from 'react'
import { offerHero } from '../looks/hero-offer.ts'
import { useDrawing } from '../looks/new-drawing.ts'
import { walkRules } from '../looks/walk-rules.ts'
import { openShelf } from '../shelf/open.ts'
import { Button, createLocal, Icon, PopoverButton, useBench, useLocal } from '../shell/ui/index.ts'
import { addSound, assetOfSound, isSoundFile } from '../sounds/index.ts'
import { type Job, whileMaking } from '../stage/making.ts'
import { pointing, putAside } from '../stage/pointing.ts'
import { addThing } from './commands.ts'
import { type Drawing, drawingFor, PICTURES } from './drawings.ts'
import {
  assetOfDrawing,
  assetOfFile,
  freeName,
  guessDensity,
  scoreCounter,
  thingOfPicture,
  thingOfReady,
  thingOfWords,
} from './make.ts'
import { ReadyPictures } from './ready-pictures.tsx'

const PICTURE_FILES = 'image/png,image/webp,image/jpeg,image/svg+xml'

/** For the strip, the menu, and a file dropped on the bench. */
export function useNewThing() {
  const { bench, session, tell, announce } = useBench()
  const scene = () => {
    const { project } = bench.project.get()
    return (project.scenes.find(({ id }) => id === bench.view.get().scene) ?? project.scenes[0]) as Scene
  }
  type Adding = Parameters<typeof addThing.run>[1]
  /** Adds it, and takes it in hand if the maker is still there for that. Gives its id. */
  const add = (adding: Adding, inHand = () => true) => {
    const { thing } = adding
    const takes = inHand()
    if (bench.project.run(addThing, adding) !== 'changed') return null
    if (takes) bench.view.set({ selection: { kind: 'things', ids: [thing.id] } })
    announce(`${thing.name} added.${takes ? ' Click the Stage to place it.' : ''}`)
    return thing.id
  }
  /** From here on, a click on the Stage is for the new Thing. Whatever is chosen or asked later comes first. */
  const watching = (job: Job) => {
    putAside()
    let { scene: at, selection: seen } = bench.view.get()
    return {
      add(adding: Adding) {
        const made = add(adding, () => {
          const now = bench.view.get()
          return job.attends() && now.selection === seen && now.scene === at && !pointing.get().question
        })
        if (job.attends()) ({ scene: at, selection: seen } = bench.view.get())
        return made
      },
    }
  }
  /** A sound that is dropped on the bench joins the game, ready for its rules. */
  const bringSound = async (file: File) => {
    if (!session) return
    const { author, assets } = bench.project.get().project
    const read = await assetOfSound(file, session, { author, kind: 'sound', known: assets }).catch(() => null)
    if (!read?.ok) return tell(read?.words ?? `${file.name} could not be brought in. Nothing has changed.`)
    bench.project.run(addSound, { asset: read.asset })
    tell(`${read.asset.name} is in the game now. A rule can play it: “play sound ${read.asset.name}”.`)
  }
  /** One that takes a moment to make. `sorry`: what to say if it cannot be. */
  const slowly = async (
    doing: string,
    sorry: string,
    what: () => Promise<Adding>,
  ): Promise<string | null> => {
    let made: string | null = null
    await whileMaking(doing, async (job) => {
      const watch = watching(job)
      try {
        made = watch.add(await what())
      } catch {
        tell(sorry)
      }
      return made
    })
    return made
  }
  return {
    slowly,
    view: () => scene().view.kind,
    drawing: async (drawing: Drawing) => {
      if (!session) return
      await whileMaking(`Making ${drawing.name}…`, async (job) => {
        const watch = watching(job)
        try {
          const { project } = bench.project.get()
          const { view } = scene()
          const made = await assetOfDrawing(drawingFor(drawing, view.kind), session, project.assets)
          const name = freeName(bench.project.get().project.things, drawing.name)
          const thing = thingOfReady(name, drawing, made, view)
          const [stand, walk] = thing.looks
          const rules = drawing.walks && stand && walk ? walkRules(thing, stand, walk.id) : undefined
          const id = watch.add({ thing, assets: [made.asset], rules })
          if (id && rules && !offerHero({ bench, tell, announce }, id))
            tell(`Two rules show when ${name} walks. They are in the Rulebook, under ${rules.name}.`)
          return id
        } catch {
          tell(`${drawing.name} could not be drawn. Try again.`)
          return null
        }
      })
    },
    words: (kind: 'text' | 'button') =>
      add({ thing: thingOfWords(bench.project.get().project, kind, scene().background) }),
    score: () => add(scoreCounter(bench.project.get().project, scene().background)),
    /** One Thing for each picture. What cannot be read is said, and the rest go on. */
    files: async (files: Iterable<File>) => {
      if (!session) return
      const pictures: File[] = []
      // A sound makes no Thing, so it leaves the choice and the next click on the Stage alone.
      for (const file of files) {
        if (isSoundFile(file)) await bringSound(file)
        else pictures.push(file)
      }
      if (pictures.length === 0) return
      await whileMaking('Bringing in…', async (job) => {
        const watch = watching(job)
        let last: string | null = null
        for (const file of pictures) {
          const { project } = bench.project.get()
          const read = await assetOfFile(file, session, project.author).catch(() => null)
          if (!read?.ok) {
            tell(read?.words ?? `${file.name} could not be brought in. Nothing has changed.`)
            continue
          }
          const known = project.assets.find((each) => each.file === read.made.asset.file)
          const made = known ? { ...read.made, asset: known } : read.made
          const name = freeName(bench.project.get().project.things, read.name)
          const density = project.picture === 'pixel' ? 1 : guessDensity(made.height)
          const thing = thingOfPicture(name, made, density, scene().view)
          last = watch.add({ thing, assets: [made.asset] }) ?? last
        }
        return last
      })
    },
  }
}

/** Whether the panel of the strip is open: the Rulebook and an empty Play open it too. */
const panel = createLocal({ open: false })
export const openNewThing = () => panel.set({ open: true })

export function NewThing({ wide }: { wide?: boolean }) {
  const make = useNewThing()
  const { drawIt } = useDrawing()
  const input = useRef<HTMLInputElement>(null)
  const isOpen = useLocal(panel, (now) => now.open)
  useEffect(() => () => panel.set({ open: false }), [])
  return (
    <PopoverButton
      label="New Thing"
      placement="right bottom"
      {...(wide ? {} : { isOpen, onOpenChange: (open) => panel.set({ open }) })}
      button={
        <Button className={wide ? '' : 'new-thing'} {...(wide ? {} : { look: 'bare' as const })}>
          <Icon name="plus" /> New
        </Button>
      }
    >
      {(close) => {
        const run = async (what: () => unknown) => {
          close()
          await what()
        }
        return (
          <div className="new-things">
            <h3>New Thing</h3>
            <div className="ways">
              <Button look="main" onPress={() => void run(drawIt)}>
                <Icon name="brush" /> Draw it
              </Button>
              <Button onPress={() => input.current?.click()}>
                <Icon name="picture" /> Picture from a file
              </Button>
              <Button onPress={() => void run(() => make.words('text'))}>
                <Icon name="text" /> Words
              </Button>
              <Button onPress={() => void run(() => make.words('button'))}>
                <Icon name="button" /> Button
              </Button>
              <Button onPress={() => void run(() => make.score())}>
                <Icon name="text" /> Score counter
              </Button>
            </div>
            <input
              ref={input}
              type="file"
              className="unseen"
              tabIndex={-1}
              aria-label="Picture files"
              accept={PICTURE_FILES}
              multiple
              onChange={({ target }) => {
                const files = [...(target.files ?? [])]
                target.value = ''
                if (files.length > 0) void run(() => make.files(files))
              }}
            />
            <div className="ways">
              <Button onPress={() => void run(() => openShelf())}>
                <Icon name="search" /> All pictures on the Shelf
              </Button>
            </div>
            <h3>Or one of ours</h3>
            <ReadyPictures
              pictures={PICTURES}
              view={make.view()}
              onChoose={(drawing) => void run(() => make.drawing(drawing))}
              onMore={(typed) => void run(() => openShelf({ for: 'game', typed }))}
            />
          </div>
        )
      }}
    </PopoverButton>
  )
}
