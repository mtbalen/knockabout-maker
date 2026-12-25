// Whatever is chosen or made is in the game at once, so that no way of leaving can lose it. Only the last one stays:
// what was tried before it leaves the game again, and what it replaced comes back.
import type { Asset, AssetId, ProjectDoc } from '@knockabout/model'

/** Files that come with a change, and those that go with it. */
export interface Files {
  bring: readonly Asset[]
  drop: readonly AssetId[]
}
export const NO_FILES: Files = { bring: [], drop: [] }

export interface Trying {
  /** What was in the game before anything was tried. The list shows these, so nothing jumps under the pointer. */
  before(): readonly Asset[]
  /** What has to change so that of all that was tried only this is in the game. Null: none of it. */
  only(asset: Asset | null): Files
  /** What is there now stays, whatever is tried later. */
  settle(assets: readonly Asset[]): void
}
export function createTrying(assets: readonly Asset[]): Trying {
  let base = assets
  let tried = new Set<AssetId>()
  return {
    before: () => base,
    only(asset) {
      if (asset) tried.add(asset.id)
      const others = [...tried].filter((id) => id !== asset?.id)
      const was = others.map((id) => base.find((each) => each.id === id) ?? id)
      return {
        bring: [
          ...was.flatMap((each) => (typeof each === 'string' ? [] : [each])),
          ...(asset ? [asset] : []),
        ],
        drop: was.flatMap((each) => (typeof each === 'string' ? [each] : [])),
      }
    },
    settle(now) {
      base = now
      tried = new Set()
    },
  }
}
/** In how many places the game names it. Its own record does not count. */
export function usesOfSound({ assets: _, ...rest }: ProjectDoc, id: AssetId): number {
  return JSON.stringify(rest).split(JSON.stringify(id)).length - 1
}
