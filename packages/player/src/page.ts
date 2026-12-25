// The whole page of the Play frame, as text. `playerPlugin()` of `@knockabout/player/build` puts the real one in place
// of this file.
const absent = (): never => {
  throw new Error('playerPlugin() is missing from the Vite configuration.')
}
export const PAGE: string = absent()
