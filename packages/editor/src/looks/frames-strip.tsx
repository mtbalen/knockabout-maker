// The frames of a Look in a row, with a small picture that runs.
import type { Frame, Look } from '@knockabout/model'
import { useEffect, useRef, useState } from 'react'
import {
  Button,
  ChoiceField,
  IconButton,
  MenuButton,
  NumberField,
  PopoverButton,
  useBench,
  useProject,
} from '../shell/ui/index.ts'
import {
  addFrames,
  deleteFrame,
  framesOf,
  holdFrame,
  MOST_FRAMES,
  moveFrame,
  type Strip,
  setTiming,
} from './commands.ts'
import { orderOf } from './order.ts'
import type { Raster } from './raster.ts'
import { keyOf, type Rasters } from './rasters.ts'

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Draws a picture as large as fits, in the middle. */
function show(canvas: HTMLCanvasElement, raster: Raster | null, hard: boolean) {
  const dpr = window.devicePixelRatio || 1
  const side = Math.round(canvas.clientWidth * dpr)
  if (canvas.width !== side) canvas.width = canvas.height = side
  const pen = canvas.getContext('2d')
  if (!pen) return
  pen.clearRect(0, 0, side, side)
  if (!raster) return
  const whole = document.createElement('canvas')
  whole.width = raster.width
  whole.height = raster.height
  whole.getContext('2d')?.putImageData(new ImageData(raster.data, raster.width, raster.height), 0, 0)
  const scale = Math.min(side / raster.width, side / raster.height)
  const [w, h] = [raster.width * scale, raster.height * scale]
  pen.imageSmoothingEnabled = !hard
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(whole, (side - w) / 2, (side - h) / 2, w, h)
}
function usePicture(frame: Frame | undefined, rasters: Rasters, hard: boolean) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const { bench } = useBench()
  const key = useProject(({ committed }) => keyOf(committed, frame))
  useEffect(() => {
    let gone = false
    if (key && frame)
      void rasters.read(bench.project.get().committed, frame).then((raster) => {
        if (!gone && canvas.current) show(canvas.current, raster, hard)
      })
    return () => {
      gone = true
    }
  }, [key, frame, rasters, bench, hard])
  return canvas
}

interface FramesProps {
  look: Look
  in: Strip
  frame: number
  onFrame(frame: number): void
  rasters: Rasters
  hard: boolean
  onWalk(): void
  /** It has a Look for walking already. */
  walks: boolean
  /** Null: there is no frame before. */
  before: boolean | null
  onBefore(shown: boolean): void
  onEmpty(): void
  isDisabled: boolean
}
export function FramesStrip(props: FramesProps) {
  const {
    look,
    in: strip,
    frame,
    onFrame,
    rasters,
    hard,
    onWalk,
    walks,
    before,
    onBefore,
    onEmpty,
    isDisabled,
  } = props
  const { bench, announce } = useBench()
  const frames = framesOf(look, strip.facing)
  const now = frames[frame]
  const copy = () => {
    if (!now) return
    const { hold: _, ...picture } = now
    if (bench.project.run(addFrames, { in: strip, to: frame + 1, frames: [picture] }) !== 'changed') return
    onFrame(frame + 1)
    announce(`Frame ${frame + 2} added. It is a copy: change it a little.`)
  }
  const isFull = frames.length >= MOST_FRAMES
  if (frames.length < 2)
    return (
      <div className="look-frames">
        {!walks && (
          <Button small onPress={onWalk} isDisabled={isDisabled}>
            Make it walk
          </Button>
        )}
        <Button small look="bare" onPress={copy} isDisabled={isDisabled}>
          Add a frame
        </Button>
      </div>
    )
  const move = (to: number) => {
    bench.project.run(moveFrame, { in: strip, from: frame, to })
    onFrame(to)
  }
  return (
    <div className="look-frames">
      <Preview look={look} frames={frames} rasters={rasters} hard={hard} />
      <fieldset className="look-strip" aria-label="Frames">
        {frames.map((each, i) => (
          <Thumb
            // biome-ignore lint/suspicious/noArrayIndexKey: a frame is its place in the row
            key={i}
            {...{ frame: each, rasters, hard }}
            name={`Frame ${i + 1} of ${frames.length}`}
            number={i + 1}
            isChosen={i === frame}
            onChoose={() => onFrame(i)}
          />
        ))}
        <IconButton
          icon="plus"
          name="Add a copy of this frame"
          keys="n"
          onPress={copy}
          isDisabled={isDisabled || isFull}
        />
      </fieldset>
      <MenuButton
        small
        label={`Frame ${frame + 1}`}
        isDisabled={isDisabled}
        list={[
          { id: 'earlier', words: 'Move earlier', run: () => move(frame - 1), isDisabled: frame === 0 },
          {
            id: 'later',
            words: 'Move later',
            run: () => move(frame + 1),
            isDisabled: frame === frames.length - 1,
          },
          { id: 'empty', words: 'Add an empty frame', run: onEmpty, isDisabled: isFull },
          ...(before === null
            ? []
            : [
                {
                  id: 'before',
                  words: before ? 'Hide the frame before' : 'Show the frame before',
                  run: () => onBefore(!before),
                },
              ]),
          'line',
          {
            ...{ id: 'delete', words: 'Delete this frame', bad: true },
            run: () => {
              bench.project.run(deleteFrame, { in: strip, frame })
              onFrame(Math.max(0, frame - 1))
            },
          },
        ]}
      />
      <PopoverButton label="How it moves" button={<Button small>Speed</Button>}>
        {() => (
          <div className="look-size">
            <h3>How it moves</h3>
            <NumberField
              label="Pictures a second"
              value={look.fps}
              min={0}
              max={60}
              onChange={(fps) => bench.project.run(setTiming, { look: look.id, set: { fps } })}
            />
            <NumberField
              label={`Frame ${frame + 1} stays, in beats`}
              value={now?.hold ?? 1}
              min={1}
              max={100}
              onChange={(hold) => bench.project.run(holdFrame, { in: strip, frame, hold })}
            />
            <ChoiceField
              label="Plays"
              value={look.repeats}
              onChange={(repeats) => bench.project.run(setTiming, { look: look.id, set: { repeats } })}
              choices={[
                { id: 'loop', words: 'Again and again' },
                { id: 'backAndForth', words: 'There and back' },
                { id: 'once', words: 'Once' },
              ]}
            />
          </div>
        )}
      </PopoverButton>
    </div>
  )
}

function Thumb(props: {
  frame: Frame
  rasters: Rasters
  hard: boolean
  name: string
  number: number
  isChosen: boolean
  onChoose(): void
}) {
  const canvas = usePicture(props.frame, props.rasters, props.hard)
  const button = useRef<HTMLButtonElement>(null)
  const { isChosen } = props
  useEffect(() => {
    if (isChosen) button.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [isChosen])
  return (
    <button
      ref={button}
      type="button"
      aria-label={props.name}
      aria-pressed={isChosen}
      onClick={props.onChoose}
    >
      <canvas ref={canvas} />
      <span aria-hidden="true">{props.number}</span>
    </button>
  )
}

/** It runs by itself, unless the computer is set to show less movement. */
function Preview({
  look,
  frames,
  rasters,
  hard,
}: {
  look: Look
  frames: readonly Frame[]
  rasters: Rasters
  hard: boolean
}) {
  const [runs, setRuns] = useState(() => !still())
  const [at, setAt] = useState(0)
  const order = orderOf(frames, look.repeats)
  const beat = order[at % Math.max(1, order.length)] ?? 0
  const canvas = usePicture(frames[beat], rasters, hard)
  const { fps } = look
  useEffect(() => {
    if (!runs || !(fps > 0)) return
    const timer = setInterval(() => setAt((n) => n + 1), 1000 / fps)
    return () => clearInterval(timer)
  }, [runs, fps])
  return (
    <button
      type="button"
      className="look-preview"
      aria-label={runs ? 'Stop the small picture' : 'Run the small picture'}
      aria-pressed={runs}
      onClick={() => setRuns(!runs)}
    >
      <canvas ref={canvas} data-frame={beat + 1} />
    </button>
  )
}
