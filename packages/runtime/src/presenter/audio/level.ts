// One number of the sound graph that changes over time: a volume or a speed. The browser cannot be asked what an
// AudioParam will be at a given time, and not every browser can hold one in the middle of a change, so we keep the
// plan ourselves: straight lines between points.

/** The part of AudioParam that we use. */
export interface ParamLike {
  value: number
  setValueAtTime(value: number, time: number): unknown
  linearRampToValueAtTime(value: number, time: number): unknown
  cancelScheduledValues(time: number): unknown
}
interface Point {
  time: number
  value: number
}
export class Level {
  private points: Point[]
  private readonly param: ParamLike

  constructor(param: ParamLike, value: number, time: number) {
    this.param = param
    this.points = [{ time, value }]
    param.value = value
    param.setValueAtTime(value, time)
  }
  at(time: number): number {
    const after = this.points.findIndex((point) => point.time > time)
    const b = this.points[after]
    if (!b) return (this.points.at(-1) as Point).value
    const a = this.points[after - 1]
    if (!a) return b.value
    return a.value + ((b.value - a.value) * (time - a.time)) / (b.time - a.time)
  }
  /** Where it is going. */
  get target(): number {
    return (this.points.at(-1) as Point).value
  }
  /** From wherever it is at `time`, evenly to `value`. Never a jump, or it would click. */
  go(value: number, time: number, seconds: number): void {
    this.follow([{ time: time + Math.max(0.001, seconds), value }], time)
  }
  /** From wherever it is at `time`, through these points. */
  follow(points: readonly Point[], time: number): void {
    const here = this.at(time)
    const moving = this.points.some((point) => point.time > time)
    this.param.cancelScheduledValues(time)
    // The line it was on is cut short here, not taken away.
    if (moving) this.param.linearRampToValueAtTime(here, time)
    else this.param.setValueAtTime(here, time)
    for (const point of points) this.param.linearRampToValueAtTime(point.value, point.time)
    const past = this.points.filter((point) => point.time < time).slice(-1)
    this.points = [...past, { time, value: here }, ...points]
  }
}
