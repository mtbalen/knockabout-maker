// "Update ready", on Home and on the bench. Nothing changes until it is asked for.
import { useState } from 'react'
import { Strip, useLocal } from '../shell/ui/index.ts'
import { offline, restart } from './offline.ts'

/** `leave` writes all work and closes the game; false if the user chose to stay. */
export function UpdateStrip({ leave }: { leave(): Promise<boolean> }) {
  const update = useLocal(offline, (now) => now.update)
  const [others, setOthers] = useState(false)
  if (!update) return null
  const run = () => void restart(leave).then((answer) => setOthers(answer === 'others'))
  return (
    <Strip actions={[{ words: 'Restart', run }]} onClose={() => offline.set({ update: false })}>
      {others
        ? 'Knockabout is open in another tab too. Close that tab first, then restart.'
        : 'Update ready. Your work is stored before Knockabout restarts.'}
    </Strip>
  )
}
