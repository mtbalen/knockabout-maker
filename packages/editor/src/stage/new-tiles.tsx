// Your own picture as tiles: how it is cut, how large that is in the game, and which of them stop a walker.
import type { SceneView, Thing } from '@knockabout/model'
import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react'
import { Sheet } from '../shell/sheet.tsx'
import { Button, NumberField, OneOf, TextField, useBench } from '../shell/ui/index.ts'
import { isSideOn } from '../things/fitting.ts'
import {
  type Cut,
  cellOf,
  cornerOf,
  densityFor,
  detailWords,
  drawnIn,
  faultOf,
  guessCut,
  guessDiamond,
  guessDiamondCut,
  guessHeight,
  guessShape,
  isWrongSlant,
  lastDrawn,
  squareOf,
  type TileShape,
} from './sheet-cut.ts'
import { takeTiles } from './take-tiles.ts'
import { type Opened, openPictures, tilesetOf } from './tile-picture.ts'

const SHAPES = [
  { id: 'open', words: 'Open' },
  { id: 'full', words: 'Solid' },
  { id: 'ledge', words: 'One-way Ledge' },
] as const
const wordsOf = (shape: TileShape) => (shape === 'full' ? 'Solid' : shape === 'ledge' ? 'One-way Ledge' : '')

export function NewTiles(props: { files: readonly File[]; view: SceneView; onClose(): void }) {
  const { files, onClose } = props
  const { tell } = useBench()
  const [opened, setOpened] = useState<Opened | null>(null)
  const last = useRef({ onClose, tell })
  last.current = { onClose, tell }
  useEffect(() => {
    let gone = false
    void openPictures(files)
      .catch(() => 'The picture could not be read. Nothing has changed.')
      .then((now) => {
        if (gone) return
        if (typeof now !== 'string') return setOpened(now)
        last.current.onClose()
        last.current.tell(now, { bad: true })
      })
    return () => {
      gone = true
    }
  }, [files])
  return (
    <Sheet title="Your own tiles" onClose={onClose} wide>
      {opened ? <Cutting {...props} opened={opened} /> : <p>Reading the picture…</p>}
    </Sheet>
  )
}

function Cutting({ opened, view, onClose }: Parameters<typeof NewTiles>[0] & { opened: Opened }) {
  const { bench, session, tell, announce } = useBench()
  const { pixels, canvas } = opened
  const isometric = view.kind === 'isometric'
  const square = squareOf(view)
  const { project } = bench.project.get()
  const sideOn = useMemo(() => {
    const scene = project.scenes.find(({ id }) => id === bench.view.get().scene) ?? project.scenes[0]
    return Boolean(scene && isSideOn(project, scene, { id: '' } as Thing))
  }, [project, bench])
  const [name, setName] = useState(opened.name)
  const [cut, setCut] = useState<Cut>(
    () => opened.cut ?? (isometric ? guessDiamondCut : guessCut)(pixels, opened.name),
  )
  const [marks, setMarks] = useState<ReadonlyMap<number, TileShape>>(new Map())
  const [mark, setMark] = useState<TileShape>('full')
  const [shown, setShown] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)

  const cell = cellOf(canvas, cut)
  const tooMany = cell.width < 1 || cell.height < 1 || faultOf(canvas, cut, 1) !== null
  const drawn = useMemo(() => (tooMany ? [] : drawnIn(pixels, cut)), [pixels, cut, tooMany])
  const diamond = useMemo(
    () => (isometric ? guessDiamond(drawn, cellOf(pixels, cut)) : null),
    [isometric, drawn, pixels, cut],
  )
  const density = densityFor(diamond?.width ?? cell.width, square.width)
  const fault = faultOf(canvas, cut, density)
  const count = lastDrawn(drawn)
  const tiles = drawn.slice(0, count).map((each, i) => {
    const height = diamond ? guessHeight(each, cell, diamond, square) : 0
    const guess = isometric ? (height > 0 ? 'full' : 'open') : guessShape(each, sideOn)
    return { shape: marks.get(i) ?? guess, height, isEmpty: each.box === null }
  })
  const first = Math.max(
    0,
    tiles.findIndex(({ isEmpty }) => !isEmpty),
  )
  const example = shown !== null && shown < count ? shown : first
  const change = (part: Partial<Cut>) => {
    setCut({ ...cut, ...part })
    setMarks(new Map())
    setShown(null)
  }
  const setTo = (i: number) => {
    setShown(i)
    setMarks((before) => new Map(before).set(i, mark))
  }
  const [wide, high] = [cell.width / density, cell.height / density]
  const isPixel = project.picture === 'pixel'
  const add = async () => {
    if (!session || busy) return
    setBusy(true)
    const made = await tilesetOf(opened, { name, cut, tiles, diamond }, view, project, session).catch(
      () => 'The tiles could not be stored. Nothing has changed.',
    )
    if (typeof made === 'string') {
      setBusy(false)
      tell(made, { bad: true })
      return
    }
    // In hand is the first tile with something on it.
    takeTiles(bench, made, first + 1)
    onClose()
    announce(`${made.tileset.name} added, ${tiles.length === 1 ? '1 tile' : `${tiles.length} tiles`}.`)
  }
  const round = (n: number) => Math.round(n * 10) / 10
  return (
    <div className="new-tiles">
      <Cells {...{ opened, cut, tiles, example, isPixel }} onMark={setTo} onShow={setShown} />
      <div className="about-tiles">
        <TextField label="Name" isName value={name} onChange={setName} maxLength={60} />
        <h3>How it is cut</h3>
        <div className="numbers">
          <NumberField
            label="Columns"
            value={cut.columns}
            min={1}
            max={999}
            onChange={(columns) => change({ columns })}
          />
          <NumberField
            label="Rows"
            value={cut.rows}
            min={1}
            max={999}
            onChange={(rows) => change({ rows })}
          />
          <NumberField
            label="Margin"
            value={cut.margin}
            min={0}
            max={512}
            onChange={(margin) => change({ margin })}
          />
          <NumberField
            label="Spacing"
            value={cut.spacing}
            min={0}
            max={512}
            onChange={(spacing) => change({ spacing })}
          />
        </div>
        {fault ? (
          <p className="fault" role="alert">
            {fault}
          </p>
        ) : (
          <>
            <p>
              One tile is {cell.width} × {cell.height} pixels, and {round(wide)} × {round(high)} in the game.{' '}
              <b>{detailWords(density, isPixel)}</b>
            </p>
            {!isometric && Math.abs(high - square.height) > 0.01 && (
              <p>
                The squares of this scene are {square.width} × {square.height}, so these tiles{' '}
                {high > square.height ? 'will overlap' : 'will leave gaps'}.
              </p>
            )}
            {diamond && isWrongSlant(diamond) && (
              <p>
                This art is drawn at a different slant, so ground tiles will show gaps. It will still work for
                things that stand on them.
              </p>
            )}
            <Laid {...{ opened, cut, isPixel }} view={view} density={density} tile={example} />
          </>
        )}
        <h3>What stops a walker</h3>
        <OneOf<TileShape>
          name="Mark tiles as"
          small
          value={mark}
          onChange={setMark}
          choices={isometric ? SHAPES.slice(0, 2) : SHAPES}
        />
        <p>Click the tiles that are {wordsOf(mark) || 'Open'}. You can change this later, too.</p>
        <div className="actions">
          <Button look="main" isDisabled={fault !== null || count === 0 || busy} onPress={() => void add()}>
            {count === 1 ? 'Add 1 tile' : `Add ${count} tiles`}
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </div>
      </div>
    </div>
  )
}

interface CellsProps {
  opened: Opened
  cut: Cut
  tiles: readonly { shape: TileShape; isEmpty: boolean }[]
  example: number
  isPixel: boolean
  onMark(i: number): void
  onShow(i: number): void
}
/** The picture with its lines. A click or a stroke marks; with keys: arrows, and Space or Enter. */
function Cells({ opened: { canvas }, cut, tiles, example, isPixel, onMark, onShow }: CellsProps) {
  const host = useRef<HTMLDivElement>(null)
  const paper = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const pen = paper.current?.getContext('2d')
    pen?.clearRect(0, 0, canvas.width, canvas.height)
    pen?.drawImage(canvas, 0, 0)
  }, [canvas])
  const cell = cellOf(canvas, cut)
  const part = (n: number, of: number) => `${(n / of) * 100}%`
  const go = (i: number) => {
    onShow(i)
    host.current?.querySelector<HTMLElement>(`[data-cell="${i}"]`)?.focus()
  }
  // Small pictures are shown larger, by whole steps, and never wider than there is room for.
  const by = Math.max(1, Math.floor(480 / Math.max(canvas.width, canvas.height)))
  const look: CSSProperties = {
    width: canvas.width * by,
    aspectRatio: `${canvas.width} / ${canvas.height}`,
  }
  return (
    <div className="cells-room">
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset would be a box of its own */}
      <div className="cells" ref={host} role="group" aria-label="Tiles in the picture" style={look}>
        <canvas
          ref={paper}
          width={canvas.width}
          height={canvas.height}
          className={by > 1 || isPixel ? 'hard' : ''}
        />
        {tiles.map(({ shape, isEmpty }, i) => {
          const { x, y } = cornerOf(cut, cell, i)
          const said = isEmpty ? ', empty' : wordsOf(shape) && `, ${wordsOf(shape)}`
          return (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: a tile is its place
              key={i}
              type="button"
              data-cell={i}
              data-shape={isEmpty ? 'empty' : shape}
              data-shown={i === example || undefined}
              tabIndex={i === example ? 0 : -1}
              aria-label={`Tile ${i + 1}${said}`}
              style={{
                left: part(x, canvas.width),
                top: part(y, canvas.height),
                width: part(cell.width, canvas.width),
                height: part(cell.height, canvas.height),
              }}
              onPointerDown={(event) => {
                event.currentTarget.releasePointerCapture(event.pointerId)
                if (event.button === 0) onMark(i)
              }}
              onPointerEnter={(event) => {
                if (event.buttons === 1) onMark(i)
              }}
              onClick={(event) => {
                if (event.detail === 0) onMark(i)
              }}
              onKeyDown={(event) => {
                const way = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cut.columns, ArrowUp: -cut.columns }[
                  event.key
                ]
                if (way === undefined) return
                event.preventDefault()
                event.stopPropagation()
                if (tiles[i + way]) go(i + way)
              }}
            />
          )
        })}
      </div>
    </div>
  )
}

/** One tile laid several times over, at its size in the game, so that seams show. */
function Laid(props: {
  opened: Opened
  cut: Cut
  isPixel: boolean
  view: SceneView
  density: number
  tile: number
}) {
  const { opened, cut, isPixel, view, density, tile } = props
  const paper = useRef<HTMLCanvasElement>(null)
  const { width, height } = squareOf(view)
  const isometric = view.kind === 'isometric'
  const [across, down] = [Math.min(256, width * 4), Math.min(128, height * 3)]
  useEffect(() => {
    const pen = paper.current?.getContext('2d')
    if (!pen) return
    const cell = cellOf(opened.canvas, cut)
    const { x, y } = cornerOf(cut, cell, tile)
    const [w, h] = [cell.width / density, cell.height / density]
    const fine = devicePixelRatio || 1
    pen.canvas.width = across * fine
    pen.canvas.height = down * fine
    pen.scale(fine, fine)
    pen.imageSmoothingEnabled = !isPixel
    // On a paper of its own, or smoothing would mix in the edge of its neighbours.
    const one = document.createElement('canvas')
    Object.assign(one, cell)
    one.getContext('2d')?.drawImage(opened.canvas, -x, -y)
    const put = (left: number, top: number) => pen.drawImage(one, left, top, w, h)
    if (!isometric) {
      for (let row = 0; row * height < down; row++)
        for (let column = 0; column * width < across; column++) put(column * width, row * height)
      return
    }
    for (let row = 0; row < 8; row++)
      for (let column = -1; column < 6; column++) {
        const left = column * width + (row % 2 ? width / 2 : 0)
        put(left - w / 2, (row * height) / 2 + height - h)
      }
  }, [opened, cut, density, tile, across, down, width, height, isometric, isPixel])
  return (
    <figure className="laid">
      <canvas ref={paper} style={{ width: across, height: down }} />
      <figcaption>Tile {tile + 1} side by side, as in the game</figcaption>
    </figure>
  )
}
