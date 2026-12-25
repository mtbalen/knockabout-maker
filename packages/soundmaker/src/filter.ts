import { tanHalfTurn } from './exact.ts'

/** Samples a second, everywhere in this package. docs/spec/05 stores effects at this rate. */
export const RATE = 44100

/** A two-pole filter that can be swept without clicks: the trapezoidal state-variable form. */
export class Filter {
  private kind: 'low' | 'band' | 'high'
  private a = 0
  private b = 0
  private c = 0
  private damping = 1
  private s1 = 0
  private s2 = 0

  constructor(kind: 'low' | 'band' | 'high', hertz: number, focus: number) {
    this.kind = kind
    this.tune(hertz, focus)
  }

  tune(hertz: number, focus: number): void {
    const g = tanHalfTurn(Math.min(0.47, Math.max(5, hertz) / RATE))
    this.damping = 1 / focus
    this.a = 1 / (1 + g * (g + this.damping))
    this.b = g * this.a
    this.c = g * this.b
  }

  next(x: number): number {
    const v3 = x - this.s2
    const band = this.a * this.s1 + this.b * v3
    const low = this.s2 + this.b * this.s1 + this.c * v3
    this.s1 = 2 * band - this.s1
    this.s2 = 2 * low - this.s2
    if (this.kind === 'low') return low
    if (this.kind === 'band') return band * this.damping
    return x - this.damping * band - low
  }
}
