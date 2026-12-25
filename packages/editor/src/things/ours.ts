import { OURS } from '@knockabout/format'

/** Is a picture one of our own? Games made before December 2026 have the shorter name. */
export const isOurs = (author = ''): boolean => author === OURS || author === 'Knockabout'
