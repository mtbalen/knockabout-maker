import { useEffect, useState } from 'react'
import { useLocal } from '../shell/ui/index.ts'
import { notStored, offline } from './offline.ts'

const NONE: ReadonlySet<string> = new Set()
/** The files that cannot be had now: nobody answers, and this browser has not stored them. */
export function useNotStored(files: readonly string[]): ReadonlySet<string> {
  const away = useLocal(offline, (now) => now.away)
  const [missing, setMissing] = useState(NONE)
  useEffect(() => {
    if (!away) return setMissing(NONE)
    let isLast = true
    void notStored(files).then((found) => isLast && setMissing(found))
    return () => {
      isLast = false
    }
  }, [away, files])
  return missing
}
