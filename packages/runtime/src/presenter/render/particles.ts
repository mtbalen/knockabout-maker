// Bursts: spec 03 section 4. Pure. They are counted in steps, drawn between them, and nothing else can see them.
const MOST = 500
/** Juice may hold this many of them. */
const MOST_JUICE = 300
/** A burst from something with this half size is as it is written below. From larger things it is larger, up to so many times. */
const USUAL = 20
const LARGEST = 2.5
/** Where it starts, from the middle to the edge. */
const START = 0.7
/** These fill what they come from. The few of the others start at its edge, where they can be seen. */
const FILLING: readonly Shape[] = ['puff', 'confetti', 'drip']

export type Shape = 'puff' | 'spark' | 'confetti' | 'drip' | 'dust' | 'stars'
interface Preset {
  shape: Shape
  colours: string[]
  count: number
  /** px/s, least and most. */
  speed: [number, number]
  /** Added to the start speed. Negative is up. */
  lift: number
  gravity: number
  /** Share of the speed kept each second. */
  drag: number
  seconds: [number, number]
  size: [number, number]
  grow: number
  spin: number
}
/** In a view 360 px high. */
export const PRESETS: Readonly<Record<string, Preset>> = {
  puff: {
    ...{ shape: 'puff', colours: ['#f4f0e6', '#d9d2c5', '#b9b2a8'], count: 12, speed: [20, 90], lift: -14 },
    ...{ gravity: -10, drag: 0.08, seconds: [0.35, 0.7], size: [10, 18], grow: 1.7, spin: 1 },
  },
  spark: {
    ...{
      shape: 'spark',
      colours: ['#fff3b0', '#ffc23d', '#ff8f2e'],
      count: 10,
      speed: [120, 260],
      lift: -40,
    },
    ...{ gravity: 420, drag: 0.2, seconds: [0.18, 0.4], size: [7, 12], grow: 0.4, spin: 0 },
  },
  confetti: {
    ...{ shape: 'confetti', colours: ['#ffc23d', '#3a9d6e', '#4f8fd9', '#e8618c', '#f4f0e6'], count: 40 },
    ...{
      speed: [80, 260],
      lift: -150,
      gravity: 320,
      drag: 0.12,
      seconds: [0.9, 1.6],
      size: [5, 8],
      grow: 1,
      spin: 9,
    },
  },
  drip: {
    ...{ shape: 'drip', colours: ['#7cc7f0', '#4f9fd9'], count: 8, speed: [10, 60], lift: -40, gravity: 620 },
    ...{ drag: 0.9, seconds: [0.35, 0.6], size: [5, 8], grow: 0.8, spin: 0 },
  },
  dust: {
    ...{ shape: 'dust', colours: ['#cdb892', '#b39c74'], count: 6, speed: [15, 55], lift: -10, gravity: 10 },
    ...{ drag: 0.05, seconds: [0.25, 0.5], size: [6, 11], grow: 1.5, spin: 1 },
  },
  stars: {
    ...{
      shape: 'stars',
      colours: ['#ffd84d', '#fff3b0'],
      count: 8,
      speed: [70, 150],
      lift: -60,
      gravity: 90,
    },
    ...{ drag: 0.15, seconds: [0.45, 0.8], size: [17, 26], grow: 0.4, spin: 4 },
  },
}

export interface Particle {
  shape: Shape
  colour: string
  /** The layer it belongs to, so that it moves with it. */
  layer: string
  juice: boolean
  x: number
  y: number
  beforeX: number
  beforeY: number
  vx: number
  vy: number
  gravity: number
  drag: number
  age: number
  life: number
  size: number
  grow: number
  angle: number
  spin: number
}
export interface Particles {
  readonly alive: readonly Particle[]
  burst(
    preset: string,
    /** `around` is half the size of what it comes from, in units, so that it starts at the edge and not behind it. */
    at: { x: number; y: number; layer: string; around?: number },
    more?: { colour?: string | null; count?: number; share?: number; juice?: boolean },
  ): void
  step(): void
  clear(): void
}
/** `viewHeight` scales sizes and speeds, so that a burst looks the same in any project. */
export function createParticles(viewHeight: number): Particles {
  const k = viewHeight / 360
  let alive: Particle[] = []
  // Not the game's random numbers: drawing never changes state.
  let seed = 1
  const chance = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) | 0
    return ((seed >>> 8) & 0xffff) / 0x10000
  }
  const between = ([least, most]: [number, number]) => least + (most - least) * chance()
  const trim = (list: Particle[], most: number, which: (p: Particle) => boolean) => {
    let over = list.filter(which).length - most
    return over <= 0 ? list : list.filter((p) => !(which(p) && over-- > 0))
  }
  return {
    get alive() {
      return alive
    },
    burst(name, at, { colour = null, count, share = 1, juice = false } = {}) {
      const preset = Object.hasOwn(PRESETS, name) ? PRESETS[name] : undefined
      if (!preset) return
      const { around = 0 } = at
      const large = Math.min(LARGEST, Math.max(1, Math.sqrt(around / (USUAL * k))))
      const many = Math.min(MOST, Math.round((count ?? preset.count) * share))
      for (let i = 0; i < many; i++) {
        // Spread evenly round the circle, with a little chance.
        const way = ((i + chance()) / many) * 2 * Math.PI
        const speed = between(preset.speed) * k * large
        const from = around * START * (FILLING.includes(preset.shape) ? Math.sqrt(chance()) : 1)
        // Dust lies along the ground.
        const x = at.x + Math.cos(way) * from
        const y = at.y + (preset.shape === 'dust' ? 0 : Math.sin(way) * from)
        alive.push({
          shape: preset.shape,
          colour: colour ?? (preset.colours[Math.floor(chance() * preset.colours.length)] as string),
          layer: at.layer,
          juice,
          ...{ x, y, beforeX: x, beforeY: y },
          vx: Math.cos(way) * speed,
          vy: Math.sin(way) * speed + preset.lift * k,
          gravity: preset.gravity * k,
          drag: preset.drag ** (1 / 60),
          age: 0,
          life: Math.max(1, Math.round(between(preset.seconds) * 60)),
          size: between(preset.size) * k * large,
          grow: preset.grow,
          angle: preset.shape === 'spark' ? way : chance() * 6.28,
          spin: (chance() - 0.5) * 2 * preset.spin,
        })
      }
      alive = trim(alive, MOST_JUICE, (p) => p.juice)
      alive = trim(alive, MOST, () => true)
    },
    step() {
      for (const p of alive) {
        p.age++
        p.beforeX = p.x
        p.beforeY = p.y
        p.vx *= p.drag
        p.vy = p.vy * p.drag + p.gravity / 60
        p.x += p.vx / 60
        p.y += p.vy / 60
        p.angle = p.shape === 'spark' ? Math.atan2(p.vy, p.vx) : p.angle + p.spin / 60
      }
      alive = alive.filter((p) => p.age < p.life)
    },
    clear() {
      alive = []
    },
  }
}
