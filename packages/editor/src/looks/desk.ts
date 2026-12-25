// The picture in hand, and the way from a stroke to the project. Each stroke becomes a file and one step in Undo. That
// takes a few milliseconds, and the maker draws on meanwhile, so strokes wait in line. No canvas here.
import type { Asset, Frame, ProjectDoc, SceneView } from '@knockabout/model'
import type { Bench, Drag } from '../state/index.ts'
import { type Deed, frameAt, lookOf, type NewName, putPicture, type Spot } from './commands.ts'
import { followOn, guessFor, recordOf } from './guess.ts'
import { pngOf } from './png.ts'
import type { Raster } from './raster.ts'
import { keyOf, type Rasters } from './rasters.ts'

export interface DeskOptions {
  bench: Bench
  at: Spot
  keep(bytes: Uint8Array<ArrayBuffer>): Promise<string>
  rasters: Rasters
  /** The picture in hand has changed for another reason than `put`: it was read, or Undo took something back. */
  changed(raster: Raster | null): void
  /** Undo was pressed during a stroke. */
  dropStroke(): void
  /** It could not be stored. The picture is as before. */
  failed(): void
}
export interface Desk {
  /** Null while it is being read, or if it cannot be. */
  readonly raster: Raster | null
  /** A stroke begins: until `put` or `drop`, Undo takes back that stroke and nothing else. */
  begin(): void
  drop(): void
  /** `from`: the record of a picture that was brought in, for its credit. */
  put(raster: Raster, deed: Deed, set?: { density?: number; from?: Asset; name?: NewName }): void
  close(): void
}

/** Strokes on their way into the project. The shell waits for them before it plays, saves or closes. */
const onTheWay = new Set<Promise<void>>()
export function goesOn(work: Promise<void>): void {
  onTheWay.add(work)
  void work.finally(() => onTheWay.delete(work))
}
/** Only the strokes: for work that is itself waited for. */
const strokes = new Set<Promise<void>>()
export async function strokesKept(): Promise<void> {
  while (strokes.size > 0) await Promise.allSettled(strokes)
}
export async function drawingsKept(): Promise<void> {
  while (onTheWay.size > 0) await Promise.allSettled(onTheWay)
}

export function openDesk(options: DeskOptions): Desk {
  const { bench, at, keep, rasters } = options
  const { project } = bench
  interface Job {
    before: Raster
    after: Raster
    deed: Deed
    density: number | undefined
    from: Asset | undefined
    name: NewName | undefined
  }
  const jobs: Job[] = []
  let raster: Raster | null = null
  let shown: string | null | undefined
  let stroke = false
  let closed = false
  let running = false
  let hold: Drag<Parameters<typeof putPicture.run>[1]> | null = null
  let commits = 0

  /** While something is on its way, Undo must mean that. The open step of the project makes sure of it. */
  const hang = () => {
    if (!hold && (stroke || jobs.length > 0)) hold = project.drag(putPicture)
  }
  const release = () => {
    const old = hold
    hold = null
    old?.cancel()
  }
  const view = (now: ProjectDoc): SceneView =>
    (now.scenes.find(({ id }) => id === bench.view.get().scene) ?? now.scenes[0])?.view ?? {
      kind: 'flat',
      tile: { width: 32, height: 32 },
    }

  const store = async (job: Job) => {
    const bytes = await pngOf(job.after)
    const sha = await keep(bytes)
    if (jobs[0] !== job) return // Undone meanwhile.
    const { committed } = project.get()
    const look = lookOf(committed, at.look)
    const old = frameAt(committed, at)
    jobs.shift()
    if (!look || !old) return
    release()
    const { width, height } = job.after
    const from = job.from ?? committed.assets.find(({ id }) => id === old.image)
    const asset = recordOf({ sha, bytes: bytes.length, width, height }, from, {
      name: look.name,
      author: committed.author,
    })
    const frame: Frame = { image: asset.id, x: 0, y: 0, w: width, h: height }
    const first =
      at.frame === 0 && look.facings.findIndex((facing) => facing && 'frames' in facing) === at.facing
    const dense = look.density ?? 1
    const set = {
      ...(job.density === undefined ? {} : { density: job.density }),
      ...(first
        ? followOn(
            look,
            guessFor(job.before, dense, view(committed)),
            guessFor(job.after, job.density ?? dense, view(committed)),
          )
        : {}),
    }
    const key = `${asset.file} 0 0 ${width} ${height}`
    rasters.set(key, job.after)
    shown = key
    project.run(putPicture, {
      ...{ at, deed: job.deed, asset, frame, set },
      ...(job.name ? { name: job.name } : {}),
    })
    // Exactly the same pixels: the record that was there stays, and so does what we show.
    hang()
  }
  const run = async () => {
    running = true
    for (let job = jobs[0]; job; job = jobs[0]) {
      try {
        await store(job)
      } catch {
        if (jobs[0] !== job) continue
        jobs.length = 0
        release()
        raster = job.before
        options.changed(raster)
        options.failed()
      }
    }
    running = false
  }

  const follow = () => {
    if (hold && !hold.active) {
      hold = null
      // Another edit, such as a new name, ends the open step too. Then its commit comes at once, before this runs.
      const seen = commits
      queueMicrotask(() => {
        // After closing, a step begun elsewhere may have ended it: then the stroke is still wanted.
        if (commits === seen && !closed) {
          if (stroke) {
            stroke = false
            options.dropStroke()
          } else {
            const last = jobs.pop()
            if (last) {
              raster = last.before
              options.changed(raster)
            }
          }
        }
        hang()
      })
    }
    if (closed || hold || jobs.length > 0) return
    const { committed } = project.get()
    const frame = frameAt(committed, at)
    const key = keyOf(committed, frame)
    if (key === shown) return
    shown = key
    const have = key === null ? null : rasters.get(key)
    if (have || !frame || key === null) {
      raster = have ?? null
      options.changed(raster)
      return
    }
    raster = null
    options.changed(null)
    void rasters.read(committed, frame).then((found) => {
      if (closed || shown !== key || raster) return
      raster = found
      options.changed(found)
    })
  }
  const stops = [
    project.subscribe(follow),
    project.onCommit(() => {
      commits++
    }),
  ]
  follow()

  return {
    get raster() {
      return raster
    },
    begin() {
      stroke = true
      hang()
    },
    drop() {
      stroke = false
      if (jobs.length === 0) release()
    },
    put(after, deed, set) {
      stroke = false
      if (!raster) return release()
      jobs.push({ before: raster, after, deed, density: set?.density, from: set?.from, name: set?.name })
      raster = after
      hang()
      if (running) return
      const work = run()
      strokes.add(work)
      void work.finally(() => strokes.delete(work))
      goesOn(work)
    },
    close() {
      closed = true
      stroke = false
      if (jobs.length === 0) release()
      // Strokes that wait are still stored. Undo can no longer mean one of them, so it is not watched.
      void Promise.allSettled(onTheWay).then(() => {
        for (const stop of stops) stop()
      })
    },
  }
}
