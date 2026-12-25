import { test } from 'vitest'
import { everyKey } from './every-key.ts'

test(
  'in every moment each round button and each player that can be tapped does what the strip says, and one without a word does nothing',
  { timeout: 900000 },
  () => everyKey('touch'),
)
