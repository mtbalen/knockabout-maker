// The player in a frame of this page, for the bench and for Home.
import { createHost, type Host, openFrame } from './host.ts'
import type { PlayParts } from './session.ts'

/** Fetched with the bench, so that Play does not wait for it. */
const page = import('@knockabout/player/page').then(({ PAGE }) => PAGE)
page.catch(() => {}) // openFrame tells.
export const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0] as number

/** `player`: another page in place of ours, for tests. */
export const createFrameHost = (
  place: HTMLElement,
  told: Parameters<PlayParts['open']>[0],
  player?: string,
): Host =>
  createHost(openFrame(place, player === undefined ? page : Promise.resolve(player)), {
    ...told,
    now: () => performance.now(),
    every(ms, run) {
      const timer = setInterval(run, ms)
      return () => clearInterval(timer)
    },
  })
