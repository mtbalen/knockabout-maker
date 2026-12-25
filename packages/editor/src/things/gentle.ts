// What a trait starts with when somebody adds it. The command puts it in, so no way of adding one can forget it.
import type { TraitAttachment, TraitType } from '@knockabout/model'

export const GENTLE: Partial<Record<TraitType, TraitAttachment['settings']>> = {
  // A ball at the usual 200 px/s that begins by going down is lost before one has found the keys.
  bouncer: { speed: 130, startAngle: -45 },
  // The usual one notices within 300 px. Placed farther away it stands still, and nobody knows why.
  chaser: { range: 0 },
  // The usual one ends after 3 seconds. A shot is removed outside the scene anyway, and an enemy must not end by itself.
  projectile: { lifetime: 0 },
}
