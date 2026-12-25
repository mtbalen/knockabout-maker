// The few pictures of our own: particles and shadows. White, so that a tint gives them any colour.
import { CanvasSource, Rectangle, Texture } from 'pixi.js'
import type { Engine } from './engine.ts'
import type { Shape } from './particles.ts'

const SIDE = 64
export type Mark = Shape | 'shadow'
const NAMES: readonly Mark[] = ['puff', 'spark', 'confetti', 'drip', 'dust', 'stars', 'shadow']

function draw(pen: CanvasRenderingContext2D, name: Mark): void {
  pen.fillStyle = '#ffffff'
  pen.beginPath()
  if (name === 'shadow') {
    // Soft at its edge. The outline of the ellipse is where it has faded by half.
    const soft = pen.createRadialGradient(0, 0, 0, 0, 0, 30)
    for (const [at, alpha] of [
      [0, 1],
      [0.7, 1],
      [1, 0],
    ] as const)
      soft.addColorStop(at, `rgba(255,255,255,${alpha})`)
    pen.fillStyle = soft
    pen.arc(0, 0, 30, 0, 7)
  } else if (name === 'puff') {
    for (const [x, y, r] of [
      [0, -8, 16],
      [-11, 4, 15],
      [11, 5, 15],
    ] as const) {
      pen.moveTo(x + r, y)
      pen.arc(x, y, r, 0, 7)
    }
  } else if (name === 'dust') pen.arc(0, 0, 24, 0, 7)
  else if (name === 'spark') pen.ellipse(0, 0, 28, 7, 0, 0, 7)
  else if (name === 'confetti') pen.rect(-26, -14, 52, 28)
  else if (name === 'drip') {
    pen.moveTo(0, -28)
    pen.quadraticCurveTo(18, 2, 16, 10)
    pen.arc(0, 10, 16, 0, Math.PI)
    pen.quadraticCurveTo(-18, 2, 0, -28)
  } else {
    // A glow round it, or a yellow star would be lost beside a yellow Thing.
    const glow = pen.createRadialGradient(0, 0, 0, 0, 0, 31)
    for (const [at, alpha] of [
      [0, 0.75],
      [0.5, 0.45],
      [1, 0],
    ] as const)
      glow.addColorStop(at, `rgba(255,255,255,${alpha})`)
    pen.fillStyle = glow
    pen.arc(0, 0, 31, 0, 7)
    pen.fill()
    pen.beginPath()
    pen.fillStyle = '#ffffff'
    for (let i = 0; i < 10; i++) {
      const [r, a] = [i % 2 === 0 ? 24 : 10, (i * Math.PI) / 5 - Math.PI / 2]
      pen.lineTo(Math.cos(a) * r, Math.sin(a) * r)
    }
  }
  pen.fill()
}
export const MARK_SIDE = SIDE
export function createMarks(engine: Engine): { textures: Record<Mark, Texture>; destroy(): void } {
  const canvas = document.createElement('canvas')
  Object.assign(canvas, { width: SIDE * NAMES.length, height: SIDE })
  const pen = canvas.getContext('2d') as CanvasRenderingContext2D
  NAMES.forEach((name, i) => {
    pen.setTransform(1, 0, 0, 1, (i + 0.5) * SIDE, SIDE / 2)
    draw(pen, name)
  })
  const source = new CanvasSource({
    resource: canvas,
    autoGenerateMipmaps: true,
    scaleMode: 'linear',
    autoGarbageCollect: false,
  })
  engine.renderer.texture.initSource(source)
  const textures = Object.fromEntries(
    NAMES.map((name, i) => [name, new Texture({ source, frame: new Rectangle(i * SIDE, 0, SIDE, SIDE) })]),
  ) as unknown as Record<Mark, Texture>
  return {
    textures,
    destroy() {
      for (const texture of Object.values(textures)) texture.destroy()
      source.destroy()
    },
  }
}
