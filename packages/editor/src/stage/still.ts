// The picture that stands in the place of the game until the game has drawn its first: the scene as it starts, without
// marks. Without it, Play begins with a black flash.
type Take = () => Promise<HTMLCanvasElement | null>

let take: Take | null = null
/** The Stage offers it while it is there. Gives how to take that back. */
export function offerStill(from: Take): () => void {
  take = from
  return () => {
    if (take === from) take = null
  }
}
/** Null: there is no Stage, or it cannot draw. */
export const takeStill = async (): Promise<HTMLCanvasElement | null> =>
  (await take?.().catch(() => null)) ?? null
