import { test } from 'vitest'
import { everyKey } from './every-key.ts'

test(
  'in every moment each button of a pad does what the strip says, and one without a word does nothing',
  { timeout: 900000 },
  () => everyKey('gamepad'),
)
