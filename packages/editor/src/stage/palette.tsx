// The drawing tools, and the tiles or the Thing they paint with.
import type { Asset, Scene, Tileset } from '@knockabout/model'
import { type CSSProperties, useEffect, useRef, useState } from 'react'
import { openShelf } from '../shelf/open.ts'
import {
  Button,
  Check,
  ChoiceField,
  countOf,
  Icon,
  OneOf,
  PopoverButton,
  Portrait,
  useBench,
  useLocal,
  useProject,
  useView,
} from '../shell/ui/index.ts'
import { plainTiles } from '../things/make.ts'
import { setTile } from './commands.ts'
import { isGround } from './geometry.ts'
import type { Hand } from './hand.ts'
import { whileMakingTiles } from './making.ts'
import { NewTiles } from './new-tiles.tsx'
import { takeTiles } from './take-tiles.ts'
import { TILE_FILES } from './tile-picture.ts'
import { isPainted } from './tiles.ts'
import { isBlockTool, type Tool, tools } from './tools.ts'

const FLAT_TOOLS = [
  { id: 'brush', words: 'Brush', icon: 'brush' },
  { id: 'rectangle', words: 'Rectangle', icon: 'rectangle' },
  { id: 'fill', words: 'Fill', icon: 'fill' },
  { id: 'eraser', words: 'Eraser', icon: 'eraser' },
  { id: 'dropper', words: 'Pick a tile from the Stage', icon: 'dropper' },
] as const
const BLOCK_TOOLS = [
  { id: 'stack', words: 'Stack blocks', icon: 'stack' },
  { id: 'takeOff', words: 'Take off a block', icon: 'takeOff' },
] as const
const SHOWN = 32
const FIRST_TILE = { columns: 1, rows: 1, tiles: [1] }

export function Palette({ hand, scene }: { hand: Hand; scene: Scene }) {
  const { bench, session, tell } = useBench()
  const { tool, stamp, drop } = useLocal(tools, (now) => now)
  const tilesets = useProject(({ project }) => project.tilesets)
  const thingId = useView(({ selection }) => (selection.kind === 'things' ? selection.ids[0] : undefined))
  const thing = useProject(({ project }) => project.things.find(({ id }) => id === thingId))
  useLocal(tools, (now) => now.tileset)
  const [busy, setBusy] = useState(false)
  const set = hand.tilesetInHand()
  const layer = hand.layer()
  const blocks = scene.view.kind === 'isometric' && isGround(layer)
  const kind = blocks ? 'isometric' : 'flat'
  const fits = tilesets.filter(({ view }) => view === kind)
  const chosen = stamp.tiles.find((tile) => tile > 0) ?? 1
  const add = async () => {
    if (!session) return
    setBusy(true)
    await whileMakingTiles('Making tiles…', async () => {
      try {
        const { project } = bench.project.get()
        const made = await plainTiles({ ...scene.view, kind }, session, project.assets)
        takeTiles(bench, made)
        return true
      } catch {
        tell('The tiles could not be drawn. Try again.')
        return false
      }
    })
    setBusy(false)
  }
  // A layer that is painted shows what it is painted with. A set chosen on it stays in hand until another is used.
  const isUsed = isPainted(layer.tiles)
  const before = useRef(layer.id)
  useEffect(() => {
    if (before.current !== layer.id && isUsed) tools.set({ tileset: null, stamp: FIRST_TILE })
    before.current = layer.id
  }, [layer.id, isUsed])
  const [files, setFiles] = useState<readonly File[] | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const own = () => input.current?.click()
  const mark = set?.tiles[chosen - 1]
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset would be a box of its own
    <div
      className="palette"
      role="group"
      aria-label="Paint"
      onDrop={(event) => {
        const pictures = [...event.dataTransfer.files].filter(({ type }) => type.startsWith('image/'))
        if (pictures.length === 0) return
        event.preventDefault()
        event.stopPropagation()
        setFiles(pictures)
      }}
    >
      <OneOf<Tool>
        name="Tool"
        small
        value={tool}
        onChange={(next) => tools.set({ tool: next })}
        choices={blocks ? [...FLAT_TOOLS, ...BLOCK_TOOLS] : FLAT_TOOLS}
      />
      {thing && !isBlockTool(tool) && tool !== 'eraser' ? (
        <div className="filling">
          <Portrait thing={thing} size={28} />
          <span>Fill with {countOf(2, thing).slice(2)}</span>
          <Button small onPress={() => bench.view.set({ selection: { kind: 'nothing' } })}>
            Use tiles instead
          </Button>
        </div>
      ) : set ? (
        <>
          <Tiles set={set} />
          {mark && !isBlockTool(tool) && (
            <ChoiceField
              label={`Tile ${chosen} is`}
              unseenLabel
              value={mark.shape}
              onChange={(shape) =>
                bench.project.run(setTile, { tileset: set.id, tile: chosen, set: { shape } })
              }
              choices={[
                { id: 'open', words: 'Open' },
                { id: 'full', words: 'Solid' },
                { id: 'ledge', words: 'One-way Ledge', isDisabled: blocks },
              ]}
            />
          )}
          {tool === 'takeOff' && (
            <Check isSelected={drop} onChange={(next) => tools.set({ drop: next })}>
              Let blocks drop
            </Check>
          )}
          {fits.length > 1 && (
            <ChoiceField
              label="Tiles"
              unseenLabel
              value={set.id}
              onChange={(tileset) => tools.set({ tileset, stamp: FIRST_TILE })}
              choices={fits.map(({ id, name }) => ({ id, words: name }))}
            />
          )}
          <PopoverButton
            label="More tiles"
            placement="top end"
            button={
              <Button small className="more-tiles" aria-label="More tiles">
                <Icon name="plus" /> Tiles
              </Button>
            }
          >
            {(close) => (
              <div className="row">
                <Button
                  look="main"
                  onPress={() => {
                    close()
                    own()
                  }}
                >
                  <Icon name="picture" /> Your own picture
                </Button>
                {!fits.some(({ name }) => name === 'Plain tiles') && (
                  <Button
                    isDisabled={busy}
                    onPress={() => {
                      close()
                      void add()
                    }}
                  >
                    Plain tiles
                  </Button>
                )}
                <Button
                  onPress={() => {
                    close()
                    openShelf({ for: 'tiles' })
                  }}
                >
                  From the Shelf
                </Button>
              </div>
            )}
          </PopoverButton>
        </>
      ) : (
        <div className="filling">
          <span>No tiles yet. Start with ours, bring in your own, or choose a Thing to fill with.</span>
          <Button small look="main" isDisabled={busy} onPress={() => void add()}>
            Plain tiles
          </Button>
          <Button small onPress={own}>
            Your own picture
          </Button>
          <Button small onPress={() => openShelf({ for: 'tiles' })}>
            From the Shelf
          </Button>
        </div>
      )}
      <input
        ref={input}
        type="file"
        className="unseen"
        tabIndex={-1}
        aria-label="Pictures of tiles"
        accept={TILE_FILES}
        multiple
        onChange={({ target }) => {
          const chosen = [...(target.files ?? [])]
          target.value = ''
          if (chosen.length > 0) setFiles(chosen)
        }}
      />
      {files && <NewTiles files={files} view={{ ...scene.view, kind }} onClose={() => setFiles(null)} />}
    </div>
  )
}

/** Drag across several for a stamp. With keys: arrows, and Shift for more. */
function Tiles({ set }: { set: Tileset }) {
  const stamp = useLocal(tools, (now) => now.stamp)
  const asset = useProject(({ project }) => project.assets.find(({ id }) => id === set.image))
  const url = useAsset(asset)
  const row = useRef<HTMLDivElement>(null)
  const from = useRef<number | null>(null)
  const wide = asset?.width ?? set.tileWidth
  const columns = Math.max(
    1,
    Math.floor((wide - 2 * set.margin + set.spacing) / (set.tileWidth + set.spacing)),
  )
  const scale = SHOWN / Math.max(set.tileWidth, set.tileHeight)
  const picked = new Set(stamp.tiles)
  const pick = (a: number, b: number) => {
    const at = (tile: number) => [(tile - 1) % columns, Math.floor((tile - 1) / columns)] as const
    const [[ac, ar], [bc, br]] = [at(a), at(b)]
    const [c0, c1, r0, r1] = [Math.min(ac, bc), Math.max(ac, bc), Math.min(ar, br), Math.max(ar, br)]
    const tiles: number[] = []
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) tiles.push(Math.min(set.tiles.length, r * columns + c + 1))
    const { tool } = tools.get()
    tools.set({
      stamp: { columns: c1 - c0 + 1, rows: r1 - r0 + 1, tiles },
      ...(tool === 'eraser' || tool === 'dropper' ? { tool: 'brush' as const } : {}),
    })
  }
  const focusOn = (tile: number) => row.current?.querySelector<HTMLElement>(`[data-tile="${tile}"]`)?.focus()
  const first = stamp.tiles[0] || 1
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset would be a box of its own
    <div
      className="tiles"
      ref={row}
      role="group"
      aria-label={set.name}
      onPointerUp={() => {
        from.current = null
      }}
    >
      {set.tiles.map(({ shape }, i) => {
        const tile = i + 1
        const [column, down] = [i % columns, Math.floor(i / columns)]
        const x = set.margin + column * (set.tileWidth + set.spacing)
        const y = set.margin + down * (set.tileHeight + set.spacing)
        const look: CSSProperties = url
          ? {
              backgroundImage: `url(${url})`,
              backgroundPosition: `${-x * scale}px ${-y * scale}px`,
              backgroundSize: `${wide * scale}px auto`,
              width: set.tileWidth * scale,
              height: set.tileHeight * scale,
            }
          : {}
        return (
          <button
            // biome-ignore lint/suspicious/noArrayIndexKey: a tile is its place
            key={i}
            type="button"
            data-tile={tile}
            tabIndex={tile === first ? 0 : -1}
            aria-pressed={picked.has(tile)}
            aria-label={`Tile ${tile}${shape === 'full' ? ', Solid' : shape === 'ledge' ? ', One-way Ledge' : ''}`}
            onPointerDown={(event) => {
              event.currentTarget.releasePointerCapture(event.pointerId)
              from.current = tile
              pick(tile, tile)
            }}
            onPointerEnter={() => {
              if (from.current !== null) pick(from.current, tile)
            }}
            onClick={(event) => {
              if (event.detail === 0) pick(tile, tile)
            }}
            onKeyDown={(event) => {
              const way = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }[event.key]
              if (way === undefined) return
              event.preventDefault()
              event.stopPropagation()
              const next = Math.min(set.tiles.length, Math.max(1, tile + way))
              if (event.shiftKey) from.current ??= tile
              else from.current = null
              pick(from.current ?? next, next)
              focusOn(next)
            }}
          >
            <span style={look} />
          </button>
        )
      })}
    </div>
  )
}
function useAsset(asset: Asset | undefined): string | null {
  const { pictures } = useBench()
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!asset) return
    let made: string | null = null
    let gone = false
    void pictures.blob(asset).then((file) => {
      if (!file || gone) return
      made = URL.createObjectURL(file)
      setUrl(made)
    })
    return () => {
      gone = true
      if (made) URL.revokeObjectURL(made)
    }
  }, [asset, pictures])
  return url
}
