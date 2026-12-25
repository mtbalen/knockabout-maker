import type { ProjectDoc } from '@knockabout/model'
import { recordEdges } from '../../../src/edge-record.ts'
import { createGamePicture } from '../../../src/presenter/render/index.ts'
import type { CopyState } from '../../../src/sim/core/world.ts'
import { arriving, closeArriving } from './arriving.ts'
import { sourceOf } from './art.ts'
import { bleedAt } from './bleed.ts'
import { speech } from './boxes.ts'
import { coming } from './coming.ts'
import { copies } from './copies.ts'
import { effects } from './effects.ts'
import { meadow } from './meadow.ts'
import { pace } from './pace.ts'
import { pictures } from './pictures.ts'
import { endAll, type Game, newCanvas, play, worldOf } from './shot.ts'
import { speed } from './speed.ts'
import { closeStages, stages } from './stage-cases.ts'
import { trimming } from './trimming.ts'
import { counts, pageSizes, pagesMB } from './watch-gl.ts' // First: it listens to WebGL.
import { isometric } from './yard.ts'

const groups: Record<string, Record<string, () => Promise<void>>> = {
  pictures,
  trimming,
  coming,
  arriving,
  copies,
  effects,
  isometric,
  speech,
  pace,
  stages,
}
let shown: Game | null = null
const tools = {
  counts,
  names: () => Object.keys(groups),
  cases: (group: string) => Object.keys(groups[group] ?? {}),
  /** Runs the cases of a group and gives back what went wrong. */
  async run(group: string, only = '') {
    const wrong: string[] = []
    let count = 0
    for (const [name, test] of Object.entries(groups[group] ?? {})) {
      if (!name.includes(only)) continue
      count++
      try {
        await test()
      } catch (fault) {
        const why = fault instanceof Error ? `${fault.message}\n${(fault.stack ?? '').slice(0, 300)}` : fault
        wrong.push(`- ${name}\n    ${why}`)
      }
      endAll()
      closeStages()
      closeArriving()
    }
    return { count, wrong }
  },
  /** How much of its neighbours shows round a picture: see bleed.ts. */
  bleed: bleedAt,
  speeds: () => Object.keys(speed),
  async speed(what: string) {
    const times = await speed[what]?.()
    endAll()
    return times
  },
  /** Shows a project whose files are at these addresses, for pictures made by scripts. */
  async show(doc: ProjectDoc, urls: Record<string, string>, width: number, height: number) {
    const game = await play(
      doc,
      { get: async (id) => (await fetch(urls[id] as string)).blob() },
      { width, height },
    )
    game.draw()
    shown = game
    return { missing: game.missing, MB: pagesMB(), pages: pageSizes() }
  },
  /** How long the pictures of a project take to load, once its files are here. `recorded`: as in an exported game. */
  async loadTime(
    doc: ProjectDoc,
    urls: Record<string, string>,
    { width, height, recorded }: { width: number; height: number; recorded: boolean },
  ) {
    const files: Record<string, Blob> = {}
    await Promise.all(
      Object.entries(urls).map(async ([id, url]) => {
        files[id] = await (await fetch(url)).blob()
      }),
    )
    const edges = recorded ? ((await recordEdges(doc, sourceOf(files))) ?? undefined) : undefined
    const bytes = JSON.stringify(edges ?? '').length
    const from = performance.now()
    const game = await play(doc, { ...sourceOf(files), edges }, { width, height })
    const ms = performance.now() - from
    return { ms, bytes, missing: game.missing.length, MB: pagesMB(), pages: pageSizes() }
  },
  /** Changes Copies of what is shown, takes a step and draws it. */
  move(changes: Record<string, Partial<CopyState>>) {
    for (const [id, change] of Object.entries(changes)) Object.assign(shown?.copy(id) ?? {}, change)
    shown?.step()
    shown?.draw()
  },
  /** Opens a speech box over what is shown. */
  say(thing: string, text: string, choices: string[], highlight: number) {
    if (!shown) return
    const { speech } = shown.world
    speech.open = { box: 1, speaker: 1, thing, text, name: '', choices, waits: true }
    speech.highlight = highlight
    shown.draw()
  },
  async look(width: number, height: number) {
    const { doc, assets } = await meadow()
    const game = createGamePicture(newCanvas(width, height))
    const missing = await game.load(doc, assets)
    const world = worldOf(doc)
    game.play(world)
    game.draw(world, 1, { highlight: false })
    return missing
  },
}
declare global {
  interface Window {
    tools: typeof tools
  }
}
window.tools = tools
