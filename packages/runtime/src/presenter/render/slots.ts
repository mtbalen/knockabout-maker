// Sprites used again and again, in drawing order. The first thing drawn gets the first sprite, and so on, so nothing has
// to be sorted or moved inside PixiJS, and a scene that only moves is one batch with new numbers.
import { Container, Sprite, type Texture } from 'pixi.js'
import { asSilhouette } from './engine.ts'

export interface Look2D {
  texture: Texture
  x: number
  y: number
  /** Where the point (x, y) is on the texture, as a share of its width and height. */
  pivotX: number
  pivotY: number
  scaleX: number
  scaleY: number
  /** Radians. */
  turn: number
  alpha: number
  tint: number
}
interface Slot {
  sprite: Sprite
  silhouette: boolean
}
export class Slots {
  readonly container = new Container()
  #slots: Slot[] = []
  #spare: Sprite[] = []
  #used = 0
  #shown = 0

  begin(): void {
    this.#used = 0
  }
  /** `silhouette` paints the shape of the texture in one colour, the tint. */
  draw(look: Look2D, silhouette = false): void {
    const { sprite } = this.#take(silhouette)
    if (sprite.texture !== look.texture) sprite.texture = look.texture
    sprite.anchor.set(look.pivotX, look.pivotY)
    sprite.position.set(look.x, look.y)
    sprite.scale.set(look.scaleX, look.scaleY)
    sprite.rotation = look.turn
    sprite.alpha = look.alpha
    sprite.tint = look.tint
    sprite.visible = true
  }
  end(): void {
    for (let i = this.#used; i < this.#shown; i++) (this.#slots[i] as Slot).sprite.visible = false
    this.#shown = this.#used
  }
  get count(): number {
    return this.#used
  }
  /** Lets go of textures that are about to be thrown away. */
  clear(): void {
    this.#used = 0
    this.#shown = 0
    for (const { sprite } of this.#slots) sprite.destroy()
    for (const sprite of this.#spare) sprite.destroy()
    this.#slots = []
    this.#spare = []
  }
  destroy(): void {
    this.clear()
    this.container.destroy()
  }
  #take(silhouette: boolean): Slot {
    const at = this.#used++
    // Flashes are few and short, so a sprite for one is put in where it is needed and taken out again.
    for (;;) {
      const slot = this.#slots[at]
      if (slot?.silhouette === silhouette) return slot
      if (slot?.silhouette) {
        this.#slots.splice(at, 1)
        this.container.removeChild(slot.sprite)
        this.#spare.push(slot.sprite)
        this.#shown = Math.max(0, this.#shown - 1)
        continue
      }
      let sprite = silhouette ? this.#spare.pop() : undefined
      if (!sprite) {
        sprite = new Sprite()
        if (silhouette) asSilhouette(sprite)
      }
      const made = { sprite, silhouette }
      this.#slots.splice(at, 0, made)
      this.container.addChildAt(sprite, at)
      this.#shown++
      return made
    }
  }
}
