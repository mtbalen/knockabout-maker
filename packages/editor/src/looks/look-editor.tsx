// The Look editor, in the Stage's place: tools, the drawing, colours. Spec 04 section 6.
import { newId } from '@knockabout/model'
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Button,
  Check,
  ChoiceField,
  ColourField,
  DoneField,
  Icon,
  IconButton,
  type IconName,
  keyWords,
  MenuButton,
  NumberField,
  OneOf,
  PopoverButton,
  type Shortcut,
  Tip,
  Toggle,
  useBench,
  useLocal,
  useProject,
  useShortcuts,
} from '../shell/ui/index.ts'
import { chance, freeName } from '../things/make.ts'
import { bringIn, readerOf, toFit } from './bring.ts'
import { addFrames, framesOf, nameDrawing, ownerOf, type Spot, setShape } from './commands.ts'
import { type Desk, goesOn, openDesk, strokesKept } from './desk.ts'
import { createEasel, type Easel } from './easel.ts'
import { FramesStrip } from './frames-strip.tsx'
import { guessFor, recordOf } from './guess.ts'
import { offerHero } from './hero-offer.ts'
import { colourOf, type Inside, insideOf, kit, PALETTE, type Thickness, type Tool } from './kit.ts'
import { densityOf, emptyFor, type Style } from './new-drawing.ts'
import { LARGEST } from './paper.ts'
import { pngOf } from './png.ts'
import { type Box, blank, coloursOf, flatBackground, isClear, type Raster, seeThrough } from './raster.ts'
import { createRasters, keyOf } from './rasters.ts'
import { resizeAll } from './resize.ts'
import { ShapeLayer, type Sight } from './shape-layer.tsx'
import { ShapePanel } from './shape-panel.tsx'
import { stepOf } from './walk.ts'
import { walkAlways, walkOf, walkOnly, walkRules } from './walk-rules.ts'
import './looks.css'

const TOOLS: readonly { id: Tool; words: string; keys: string; icon: IconName | ReactNode }[] = [
  { id: 'brush', words: 'Brush', keys: 'b', icon: 'brush' },
  { id: 'fill', words: 'Fill', keys: 'f', icon: 'fill' },
  { id: 'eraser', words: 'Rubber', keys: 'e', icon: 'eraser' },
  { id: 'line', words: 'Line', keys: 'i', icon: <path d="M4 16 16 4" /> },
  { id: 'box', words: 'Box', keys: 'r', icon: 'rectangle' },
  { id: 'circle', words: 'Circle', keys: 'c', icon: <path d="M10 3.5a6.5 6.5 0 1 0 .01 0Z" /> },
  { id: 'select', words: 'Move', keys: 'v', icon: 'select' },
  { id: 'pick', words: 'Pick', keys: 'p', icon: 'dropper' },
]
const THICK: readonly { id: Thickness; words: string; r: number }[] = [
  { id: 'thin', words: 'Thin', r: 1.5 },
  { id: 'middle', words: 'Middle', r: 3 },
  { id: 'thick', words: 'Thick', r: 6 },
]

const INSIDES: readonly { id: Inside; words: string }[] = [
  { id: 'outlined', words: 'Full, with a dark line' },
  { id: 'line', words: 'Only a line' },
  { id: 'full', words: 'Full' },
]

export function LookEditor({ id, onDone }: { id: string; onDone(): void }) {
  const { bench, session, pictures, tell, announce } = useBench()
  const thing = useProject(({ project }) => ownerOf(project, id))
  const readOnly = useProject((now) => now.readOnly)
  const look = thing?.looks.find((each) => each.id === id)
  const drawn = look?.facings.flatMap((each, i) => (each && 'frames' in each ? [i] : [])) ?? []
  const [wanted, setFacing] = useState(0)
  const facing = drawn.includes(wanted) ? wanted : (drawn[0] ?? 0)
  const [chosen, setFrame] = useState(0)
  // Undo may have taken the last frames away.
  const frame = Math.min(chosen, Math.max(0, framesOf(look, facing).length - 1))
  const at: Spot = useMemo(() => ({ look: id, facing, frame }), [id, facing, frame])
  const density = look?.density ?? 1
  const hard = density === 1

  const host = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const desk = useRef<Desk | null>(null)
  const easel = useRef<Easel | null>(null)
  const now = useRef({ density, hard, readOnly })
  now.current = { density, hard, readOnly }
  const [raster, setRaster] = useState<Raster | null>(null)
  const [missing, setMissing] = useState(false)
  const [says, setSays] = useState('')
  const [zoom, setZoom] = useState(100)
  const [part, setPart] = useState<Box | null>(null)
  const [sight, setSight] = useState<Sight>({ zoom: 1, left: 0, top: 0 })
  const [panel, setPanel] = useState<'colours' | 'shape'>('colours')
  const [showsBefore, setShowsBefore] = useState(true)
  const [busy, setBusy] = useState(false)
  const [larger, setLarger] = useState<(() => Raster) | null>(null)
  now.current.readOnly = readOnly || busy
  const picker = useRef<HTMLInputElement>(null)
  const read = useMemo(() => readerOf(pictures), [pictures])
  const rasters = useMemo(() => createRasters(read), [read])
  const say = useCallback(
    (words: string) => {
      setSays(words)
      announce(words)
    },
    [announce],
  )

  useEffect(() => {
    if (!host.current || !canvas.current) return
    const hand = createEasel({
      ...{ host: host.current, canvas: canvas.current },
      desk: () => desk.current as Desk,
      density: () => now.current.density,
      hard: () => now.current.hard,
      mayDraw: () => !now.current.readOnly && desk.current?.raster != null,
      say,
      selected: setPart,
      zoomed: setZoom,
      cutOff: (whole) => setLarger(() => whole),
      moved: setSight,
    })
    easel.current = hand
    return () => {
      hand.destroy()
      easel.current = null
    }
  }, [say])
  useEffect(() => {
    if (!session) return
    let slow: ReturnType<typeof setTimeout> | undefined
    const changed = (next: Raster | null) => {
      clearTimeout(slow)
      easel.current?.show(next)
      setRaster(next)
      setLarger(null)
      setMissing(false)
      if (!next) slow = setTimeout(() => setMissing(true), 4000)
    }
    const opened = openDesk({
      ...{ bench, at, rasters, changed },
      keep: (bytes) => session.addAsset(bytes),
      dropStroke: () => easel.current?.dropStroke(),
      failed: () => tell('That stroke could not be kept, so it was taken back. Try it again.', { bad: true }),
    })
    desk.current = {
      ...opened,
      get raster() {
        return opened.raster
      },
      put(next, deed, set) {
        setRaster(next)
        setLarger(null)
        setSays('')
        opened.put(next, deed, set)
      },
    }
    changed(opened.raster)
    return () => {
      clearTimeout(slow)
      easel.current?.dropStroke()
      opened.close()
      desk.current = null
    }
  }, [bench, session, rasters, at, tell])

  const frames = framesOf(look, facing)
  const before = frame > 0 ? frames[frame - 1] : undefined
  const beforeKey = useProject(({ committed }) => keyOf(committed, before))
  useEffect(() => {
    let gone = false
    easel.current?.behind(null)
    if (before && beforeKey && showsBefore)
      void rasters.read(bench.project.get().committed, before).then((found) => {
        if (!gone) easel.current?.behind(found)
      })
    return () => {
      gone = true
    }
  }, [before, beforeKey, showsBefore, rasters, bench])

  const chosenKit = useLocal(kit, (all) => all)
  const { tool, thickness, both } = chosenKit
  const [inside, colour] = [insideOf(chosenKit, hard), colourOf(chosenKit, hard)]
  const own = useMemo(() => (raster ? coloursOf(raster) : []), [raster])
  const empty = useMemo(() => raster !== null && isClear(raster), [raster])
  const flat = useMemo(() => raster !== null && flatBackground(raster) !== null, [raster])
  const view = () => {
    const { project } = bench.project.get()
    const scene = project.scenes.find((each) => each.id === bench.view.get().scene) ?? project.scenes[0]
    return scene?.view ?? { kind: 'flat' as const, tile: { width: 32, height: 32 } }
  }
  const isometric = useProject(
    ({ project }) =>
      project.scenes.find((each) => each.id === bench.view.get().scene)?.view.kind === 'isometric',
  )
  const choose = (next: Tool) => {
    kit.set({ tool: next })
    announce(TOOLS.find((each) => each.id === next)?.words ?? '')
  }
  const bothSides = (on: boolean) => kit.set({ both: on, bothAtFirst: on })
  const paint = (next: string) =>
    kit.set({
      colour: next,
      ...(['eraser', 'pick', 'select'].includes(tool) ? { tool: 'brush' as const } : {}),
    })
  const done = async () => {
    // A new drawing in which nothing was drawn would be a Thing that nobody can see.
    if (empty && frames.length === 1 && thing && bench.project.get().undo === `add ${thing.name}`) {
      bench.view.set({ selection: { kind: 'nothing' } })
      bench.project.undo()
      return announce('Nothing was drawn, so nothing was added.')
    }
    onDone()
    // The last stroke may still be on its way, and a message goes away at the next change.
    await strokesKept()
    if (thing && !empty) offerHero({ bench, tell, announce }, thing.id)
  }
  /** Work that takes a moment, during which nothing is drawn. The shell waits for it, as for strokes. */
  const during = (work: () => Promise<void>) => {
    setBusy(true)
    goesOn(
      work()
        .catch(() => tell('That did not work. Nothing has changed. Try again.', { bad: true }))
        .finally(() => setBusy(false)),
    )
  }
  const strip = { look: id, facing }
  /** New frames of pixels that are not in the project yet. */
  const addPictures = async (all: readonly Raster[], walk: boolean) => {
    if (!session || !thing) return
    await strokesKept()
    const { committed } = bench.project.get()
    const made = await Promise.all(
      all.map(async (each) => {
        const bytes = await pngOf(each)
        const file = {
          sha: await session.addAsset(bytes),
          bytes: bytes.length,
          width: each.width,
          height: each.height,
        }
        const old = walk ? committed.assets.find((asset) => asset.id === frames[frame]?.image) : undefined
        const asset = recordOf(file, old, { name: thing.name, author: committed.author })
        const to = { image: asset.id, x: 0, y: 0, w: each.width, h: each.height }
        rasters.set(keyOf({ assets: [asset] }, to) as string, each)
        return { asset, to }
      }),
    )
    const result = bench.project.run(addFrames, {
      ...{ in: strip, to: frame + 1, walk },
      frames: made.map(({ to }) => to),
      assets: made.map(({ asset }) => asset),
    })
    if (result === 'changed') setFrame(frame + 1)
  }
  const makeWalk = () =>
    during(async () => {
      if (!raster || !look) return
      const { anchor } = guessFor(raster, density, { kind: 'isometric', tile: { width: 64, height: 32 } })
      await addPictures([stepOf(raster, density, { x: anchor.x * density, y: anchor.y * density })], true)
      say('It moves. This is the second frame: draw on it as you like.')
    })
  const walks = useProject(({ project }) => project)
  const pair = useMemo(() => walkOf(walks, id), [walks, id])
  const onlyMoving = (on: boolean) => {
    if (!thing || !look) return
    if (on) {
      const walk = newId('look', chance)
      const rules = walkRules(thing, look, walk)
      if (bench.project.run(walkOnly, { look: id, walk, rules }) !== 'changed') return
      bench.view.set({ selection: { kind: 'look', id: walk } })
      tell(`Two rules now show when ${thing.name} walks. They are in the Rulebook, under ${rules.name}.`)
    } else if (pair && !pair.mayUndo)
      tell(
        `You have changed the rules of ${thing.name}, so they stay. Delete them in the Rulebook if you like.`,
      )
    else if (pair && bench.project.run(walkAlways, pair) === 'changed')
      bench.view.set({ selection: { kind: 'look', id: pair.stand } })
  }
  const enlarge = () => {
    if (!larger || !session) return
    during(async () => {
      const whole = larger()
      const size = { width: whole.width / density, height: whole.height / density }
      const keep = (bytes: Uint8Array<ArrayBuffer>) => session.addAsset(bytes)
      const drawn = { at, raster: whole }
      if (await resizeAll({ bench, rasters, keep }, { look: id }, size, view(), drawn)) {
        easel.current?.fit()
        say('The paper is larger now.')
      }
    })
  }
  const bring = (files: readonly File[]) => {
    const [file] = files
    if (!file || !session) return
    during(async () => {
      const paper = desk.current?.raster
      if (!paper) return
      const { project } = bench.project.get()
      const brought = await bringIn(file, session, read, project.author, project.picture === 'pixel')
      if (typeof brought === 'string') return tell(brought)
      now.current.readOnly = readOnly
      const alone = isClear(paper) && frames.length === 1 && drawn.length === 1
      if (alone) {
        // What was drawn elsewhere may not be the same on both sides.
        kit.set({ both: false })
        easel.current?.replace(brought.raster, 'bring a picture into', {
          density: brought.density,
          from: brought.asset,
          ...(thing && /^My drawing( \d+)?$/.test(thing.name)
            ? { name: { from: thing.name, to: freeName(project.things, brought.asset.name) } }
            : {}),
        })
      } else easel.current?.paste(toFit(brought, paper, density), brought.asset)
      if (!brought.words) return
      // A message goes away at the next change, so the picture has to be in the project first.
      await strokesKept()
      tell(brought.words)
    })
  }
  const clearBackground = () => {
    const next = raster && seeThrough(raster, hard)
    if (next) easel.current?.replace(next, 'make a see-through background for')
    else say('The background is not one flat colour. Use the rubber, or Fill with nothing.')
  }
  // Copy and paste as the browser does them, so that a picture from another program can come in.
  useEffect(() => {
    const inside = () => host.current?.closest('.look-editor')?.contains(document.activeElement) ?? false
    const typing = (event: Event) => event.target instanceof HTMLInputElement
    const copy = (event: ClipboardEvent) => {
      if (!inside() || typing(event) || !easel.current?.copy()) return
      event.preventDefault()
      event.clipboardData?.setData('text/plain', 'A part of a drawing, from Knockabout')
      if (event.type === 'cut') easel.current.clear()
    }
    const paste = (event: ClipboardEvent) => {
      if (!inside() || typing(event)) return
      event.preventDefault()
      const files = [...(event.clipboardData?.files ?? [])].filter(({ type }) => type.startsWith('image/'))
      if (files.length > 0) latestBring.current(files)
      else easel.current?.paste()
    }
    document.addEventListener('copy', copy)
    document.addEventListener('cut', copy)
    document.addEventListener('paste', paste)
    return () => {
      document.removeEventListener('copy', copy)
      document.removeEventListener('cut', copy)
      document.removeEventListener('paste', paste)
    }
  }, [])
  const latestBring = useRef(bring)
  latestBring.current = bring
  const act = (keys: string, words: string, run: () => unknown): Shortcut => ({ keys, words, run })
  useShortcuts('stage', [
    ...TOOLS.map(({ id: next, words, keys }) => act(keys, words, () => choose(next))),
    act('1', 'Thin line', () => kit.set({ thickness: 'thin' })),
    act('2', 'Middle line', () => kit.set({ thickness: 'middle' })),
    act('3', 'Thick line', () => kit.set({ thickness: 'thick' })),
    act('+', 'Zoom in', () => easel.current?.zoomStep(1)),
    act('-', 'Zoom out', () => easel.current?.zoomStep(-1)),
    act('m', 'Draw on both sides', () => bothSides(!kit.get().both)),
    act(',', 'Frame before', () => frame > 0 && setFrame(frame - 1)),
    act('.', 'Next frame', () => frame < frames.length - 1 && setFrame(frame + 1)),
    act('0', 'Show the whole drawing', () => easel.current?.fit()),
    act('mod+a', 'Select all of the drawing', () => easel.current?.selectAll()),
    act('delete', 'Clear the selected part', () => easel.current?.clear()),
    act('esc', 'Take back the stroke, or let go', () => easel.current?.cancel()),
  ])
  if (!thing || !look) return null
  const change = (style: Style) =>
    easel.current?.replace(emptyFor(style), 'resize', { density: densityOf(style) })
  return (
    <section className="look-editor" data-pane="stage" aria-label={`Drawing of ${thing.name}`}>
      <header className="pane-head">
        <DoneField
          label="Name"
          isName
          value={thing.name}
          onChange={(name, typing) => bench.project.run(nameDrawing, { look: id, name }, typing)}
        />
        {thing.looks.length > 1 && (
          <ChoiceField
            label="Look"
            value={id}
            onChange={(next) => bench.view.set({ selection: { kind: 'look', id: next } })}
            choices={thing.looks.map((each) => ({ id: each.id, words: each.name }))}
          />
        )}
        {empty && frames.length === 1 && (
          <OneOf
            name="Way of drawing"
            value={hard ? 'pixels' : 'smooth'}
            onChange={change}
            choices={[
              { id: 'smooth', words: 'Smooth' },
              { id: 'pixels', words: 'Pixels' },
            ]}
          />
        )}
        {drawn.length > 1 && (
          <ChoiceField
            label="Direction"
            value={String(facing)}
            onChange={(next) => setFacing(Number(next))}
            choices={drawn.map((each) => ({
              id: String(each),
              words: directionOf(each, look.facings.length),
            }))}
          />
        )}
        <span className="push" />
        <Button onPress={() => picker.current?.click()} isDisabled={readOnly || busy}>
          <Icon name="picture" /> From a file
        </Button>
        <MenuButton
          label="More"
          isDisabled={readOnly || busy}
          list={[
            { id: 'clear', words: 'Make the background see-through', run: clearBackground },
            { id: 'across', words: 'Flip left to right', run: () => easel.current?.flip('across') },
            { id: 'down', words: 'Flip upside down', run: () => easel.current?.flip('down') },
            'line',
            {
              ...{ id: 'empty', words: 'Clear the whole drawing', bad: true, isDisabled: empty },
              run: () => raster && easel.current?.replace(blank(raster.width, raster.height), 'clear'),
            },
          ]}
        />
        <input
          ref={picker}
          type="file"
          className="unseen"
          tabIndex={-1}
          aria-label="Picture to draw on"
          accept="image/png,image/webp,image/jpeg,image/svg+xml"
          onChange={({ target }) => {
            const files = [...(target.files ?? [])]
            target.value = ''
            bring(files)
          }}
        />
        <Button look="main" onPress={() => void done()}>
          Done
        </Button>
      </header>
      <div className="look-room">
        <div className="look-side">
          <fieldset className="look-tools" aria-label="Tools">
            {TOOLS.map(({ id: each, words, keys, icon }) => (
              <Tip key={each} words={words} keys={keys}>
                <Toggle isSelected={tool === each} onChange={() => choose(each)}>
                  {typeof icon === 'string' ? (
                    <Icon name={icon as IconName} />
                  ) : (
                    <svg className="icon" viewBox="0 0 20 20" aria-hidden="true">
                      {icon}
                    </svg>
                  )}
                  {words}
                </Toggle>
              </Tip>
            ))}
          </fieldset>
          <OneOf
            name="Thickness"
            value={thickness}
            onChange={(next) => kit.set({ thickness: next })}
            choices={THICK.map(({ id: each, words, r }, i) => ({
              ...{ id: each, words, keys: String(i + 1) },
              drawing: (
                <svg className="look-dot" viewBox="0 0 20 20" aria-hidden="true">
                  <circle cx="10" cy="10" r={r} />
                </svg>
              ),
            }))}
          />
          <Toggle isSelected={both} onChange={bothSides}>
            Both sides
          </Toggle>
          {(tool === 'box' || tool === 'circle') && (
            <OneOf
              name="Inside"
              value={inside}
              onChange={(next) => kit.set({ inside: next })}
              choices={INSIDES.map(({ id: each, words }) => ({
                ...{ id: each, words },
                drawing: (
                  <svg className={`look-inside ${each}`} viewBox="0 0 20 20" aria-hidden="true">
                    {tool === 'box' ? (
                      <rect x="3.5" y="3.5" width="13" height="13" />
                    ) : (
                      <circle cx="10" cy="10" r="6.5" />
                    )}
                  </svg>
                ),
              }))}
            />
          )}
          {(tool === 'select' || part) && (
            <div className="look-part">
              <Button small onPress={() => easel.current?.flip('across')}>
                Flip
              </Button>
              <Button small onPress={() => easel.current?.clear()} isDisabled={!part}>
                Clear
              </Button>
            </div>
          )}
        </div>
        <div className="look-middle">
          <div
            ref={host}
            className={`look-paper tool-${tool}`}
            role="application"
            aria-label={`Paper, ${thing.name}`}
            aria-describedby="look-keys"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: it is worked with keys, as the Stage is
            tabIndex={0}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault()
              // The bench would make a new Thing of it.
              event.stopPropagation()
              bring([...event.dataTransfer.files].filter(({ type }) => type.startsWith('image/')))
            }}
          >
            <canvas ref={canvas} />
            {(says || empty) && (
              <p className="look-caption">
                {says || (both ? 'Draw here. One eye makes two, because Both sides is on.' : 'Draw here.')}
              </p>
            )}
            {missing && (
              <p className="look-missing">This picture could not be read. Its file may be missing.</p>
            )}
          </div>
          {panel === 'shape' && raster && (
            <ShapeLayer
              {...{ look, sight, density }}
              ground={isometric}
              onChange={(set) => bench.project.run(setShape, { look: id, set })}
            />
          )}
          {larger && (
            <div className="look-offer">
              <span className="look-cut">The edge of the paper cut that off.</span>
              <Button small look="main" onPress={enlarge} isDisabled={readOnly || busy}>
                Make the paper larger
              </Button>
            </div>
          )}
          {flat && !larger && (
            <div className="look-offer">
              <Button small onPress={clearBackground}>
                Make the background see-through
              </Button>
            </div>
          )}
          <p id="look-keys" className="unseen">
            The arrows move a cross. Space puts the pen down, and lifts it again. Shift with an arrow goes
            further.
          </p>
          <FramesStrip
            {...{ look, frame, rasters, hard }}
            in={strip}
            onFrame={setFrame}
            onWalk={makeWalk}
            walks={pair !== null}
            before={frame > 0 ? showsBefore : null}
            onBefore={setShowsBefore}
            onEmpty={() =>
              during(() => addPictures(raster ? [blank(raster.width, raster.height)] : [], false))
            }
            isDisabled={readOnly || busy || empty}
          />
          {(pair || frames.length > 1) && (
            <div className="look-only">
              <Check isSelected={pair !== null} onChange={onlyMoving} isDisabled={readOnly || busy || empty}>
                Only while it moves
              </Check>
              {!pair && <span className="quiet small">Adds two rules</span>}
            </div>
          )}
          <div className="look-foot">
            <span className="push" />
            {raster && (
              <SizeButton
                {...{ raster, density }}
                onChange={(width, height) =>
                  during(async () => {
                    if (!session) return
                    const keep = (bytes: Uint8Array<ArrayBuffer>) => session.addAsset(bytes)
                    await resizeAll({ bench, rasters, keep }, { look: id }, { width, height }, view())
                    easel.current?.fit()
                  })
                }
              />
            )}
            <IconButton
              small
              icon="minus"
              name="Zoom out"
              keys="-"
              onPress={() => easel.current?.zoomStep(-1)}
            />
            <Button
              small
              look="bare"
              aria-label="Show the whole drawing"
              onPress={() => easel.current?.fit()}
            >
              {zoom}%
            </Button>
            <IconButton
              small
              icon="plus"
              name="Zoom in"
              keys="+"
              onPress={() => easel.current?.zoomStep(1)}
            />
          </div>
        </div>
        <div className="look-colours">
          <OneOf
            name="Beside the drawing"
            value={panel}
            onChange={setPanel}
            choices={[
              { id: 'colours', words: 'Colours' },
              { id: 'shape', words: 'Shape' },
            ]}
          />
          {panel === 'shape' ? (
            raster && (
              <ShapePanel
                {...{ look, raster, density, isometric }}
                onChange={(set) => bench.project.run(setShape, { look: id, set })}
                fitted={guessFor(raster, density, view())}
              />
            )
          ) : (
            <>
              <div className="look-now">
                <ColourField label="Colour" value={colour} onChange={paint} />
              </div>
              <Swatches name="Our colours" colours={PALETTE} colour={colour} onChange={paint} />
              {own.length > 0 && (
                <>
                  <h4>In this picture</h4>
                  <Swatches
                    name="Colours in this picture"
                    colours={own.map((each) => ({ name: nameOfColour(each), colour: each }))}
                    colour={colour}
                    onChange={paint}
                  />
                </>
              )}
              <p className="quiet small">{keyWords('p')} picks a colour from the drawing.</p>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
/** Facings go round from the right, by way of down. */
const directionOf = (facing: number, count: number) =>
  ['Right', 'Down right', 'Down', 'Down left', 'Left', 'Up left', 'Up', 'Up right'][(facing * 8) / count] ??
  `${(facing * 360) / count} degrees`
const nameOfColour = (colour: string) => PALETTE.find((each) => each.colour === colour)?.name ?? colour

function Swatches(props: {
  name: string
  colours: readonly { name: string; colour: string }[]
  colour: string
  onChange(colour: string): void
}) {
  return (
    <fieldset className="look-swatches" aria-label={props.name}>
      {props.colours.map(({ name, colour }) => (
        <button
          key={colour}
          type="button"
          title={name}
          aria-label={name}
          aria-pressed={colour === props.colour}
          style={{ background: colour }}
          onClick={() => props.onChange(colour)}
        />
      ))}
    </fieldset>
  )
}

/** How large the paper is, in units of the game. */
function SizeButton(props: {
  raster: Raster
  density: number
  onChange(width: number, height: number): void
}) {
  const { raster, density, onChange } = props
  const [wide, high] = [Math.round(raster.width / density), Math.round(raster.height / density)]
  const set = onChange
  return (
    <PopoverButton
      label="Size of the paper"
      button={
        <Button small look="bare">
          {wide} × {high} in the game
        </Button>
      }
    >
      {() => (
        <div className="look-size">
          <h3>Size of the paper</h3>
          <div className="grid">
            <NumberField label="Wide" value={wide} min={4} max={LARGEST} onChange={(w) => set(w, high)} />
            <NumberField label="High" value={high} min={4} max={LARGEST} onChange={(h) => set(wide, h)} />
          </div>
          <p className="quiet small">
            A tile is 32. The largest is {LARGEST}: for something larger, use a backdrop or make a Copy
            bigger.
          </p>
        </div>
      )}
    </PopoverButton>
  )
}
