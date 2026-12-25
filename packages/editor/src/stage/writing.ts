import { createLocal } from '../shell/ui/local.ts'

/** The Copy whose words are being typed on the Stage. */
export const writing = createLocal<{ copy: string | null }>({ copy: null })
