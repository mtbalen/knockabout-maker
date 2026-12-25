// What this browser keeps for days without internet. What was used once is kept anyway, and games have their own copies.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '../shell/ui/index.ts'
import { canKeep, contentsOf, forget, isKept, keep, keptFiles } from './fetch.ts'
import type { Library, LibraryFile } from './library.ts'

interface Part {
  id: string
  title: string
  about: string
  bytes: number
  files(): Promise<LibraryFile[]>
}
const sum = (files: readonly LibraryFile[]) => files.reduce((all, { bytes }) => all + bytes, 0)
export const sizeOf = (bytes: number) =>
  bytes < 950_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1e6).toFixed(1)} MB`

const rowOf = (button: Element) => button.closest('li')

export function OfflineList({ library }: { library: Library }) {
  const [state, setState] = useState<Record<string, { kept: number; all: number }> | null>(null)
  const [busy, setBusy] = useState<{ id: string; done: number; stop: AbortController } | null>(null)
  const [said, setSaid] = useState('')
  const running = useRef<AbortController | null>(null)
  const [parts] = useState((): Part[] => {
    const filesIn = (list: readonly object[]) =>
      list.flatMap((each) => ('file' in each ? [each.file as LibraryFile] : []))
    const [music, sounds] = [filesIn(library.music), filesIn(library.sounds)]
    return [
      {
        ...{ id: 'music', title: 'All music', about: `${library.music.length} tracks`, bytes: sum(music) },
        files: async () => music,
      },
      {
        ...{ id: 'sounds', title: 'All sounds', bytes: sum(sounds), files: async () => sounds },
        about: `${library.sounds.length} sounds. ${library.sounds.length - sounds.length} of them always work`,
      },
      ...library.sets.map((set) => ({
        ...{
          id: set.id,
          title: set.title,
          about: `${set.items.length} pictures. ${set.about}`,
          bytes: set.bytes,
        },
        files: async () => [
          ...new Map(
            [set.small, ...(await contentsOf(set.id)).items.flatMap(({ stored }) => stored)].map((file) => [
              file.sha,
              file,
            ]),
          ).values(),
        ],
      })),
    ]
  })
  const look = useCallback(async () => {
    if (!canKeep()) return
    const kept = await keptFiles()
    const now = await Promise.all(
      parts.map(async (part) => {
        const files = await part.files().catch(() => [])
        return [part.id, { kept: sum(files.filter((file) => isKept(kept, file))), all: sum(files) }] as const
      }),
    )
    setState(Object.fromEntries(now))
  }, [parts])
  useEffect(() => {
    void look()
    return () => running.current?.abort()
  }, [look])

  const get = async (part: Part) => {
    const stop = new AbortController()
    running.current = stop
    setBusy({ id: part.id, done: 0, stop })
    setSaid('')
    try {
      const kept = await keptFiles()
      const files = (await part.files()).filter((file) => !isKept(kept, file))
      const room = await navigator.storage?.estimate?.().catch(() => undefined)
      if (room?.quota && room.usage !== undefined && room.quota - room.usage < sum(files) * 1.1) {
        setSaid(`This browser has no room for ${part.title}. Remove something else first.`)
        return
      }
      await keep(files, {
        signal: stop.signal,
        onBytes: (bytes) => setBusy((now) => now && { ...now, done: now.done + bytes }),
      })
      setSaid(`${part.title}: ready for offline.`)
    } catch {
      setSaid(
        stop.signal.aborted
          ? `Stopped. What has come so far stays.`
          : `${part.title} did not come completely. Look at the internet connection, then try again.`,
      )
    } finally {
      running.current = null
      setBusy(null)
      await look()
    }
  }
  if (!canKeep())
    return (
      <p>
        This page cannot keep files for offline work yet. Load it once more, or open it in a window that is
        not private.
      </p>
    )
  if (!state) return <p role="status">One moment…</p>
  const kept = Object.values(state).reduce((all, each) => all + each.kept, 0)
  return (
    <div className="sh-offline">
      <p>
        What you use once is kept, and your games have their own copies: they always work. For days without
        internet, get all of something now.
      </p>
      <p className="quiet">Kept now: {sizeOf(kept)}. Removing frees room and never changes a game.</p>
      <ul className="plain">
        {parts.map((part) => {
          const has = state[part.id]
          const isAll = has !== undefined && has.all > 0 && has.kept >= has.all
          const now = busy?.id === part.id ? busy : null
          const left = part.bytes - (has?.kept ?? 0)
          return (
            // Its buttons come and go, and the focus stays in the row.
            <li key={part.id} aria-label={part.title} tabIndex={-1}>
              <div>
                <b>{part.title}</b> <span className="quiet small">{part.about}</span>
                <br />
                <span className="small">
                  {isAll ? 'Ready offline' : has && has.kept > 0 ? 'Partly here' : 'Needs the internet'},{' '}
                  {sizeOf(part.bytes)}
                </span>
              </div>
              {!now && has !== undefined && has.kept > 0 && (
                <Button
                  small
                  isDisabled={busy !== null}
                  aria-label={`Remove ${part.title}`}
                  onPress={(event) => {
                    rowOf(event.target)?.focus()
                    void part
                      .files()
                      .then(forget)
                      .then(look)
                      .then(() => setSaid(`${part.title}: removed.`))
                  }}
                >
                  Remove
                </Button>
              )}
              {/* This place stays, so that Remove is never where Stop was a moment ago. */}
              <div className="sh-get">
                {now ? (
                  <Button
                    small
                    onPress={(event) => {
                      rowOf(event.target)?.focus()
                      now.stop.abort()
                    }}
                  >
                    {Math.min(99, Math.round((now.done / Math.max(1, left)) * 100))}%, stop
                  </Button>
                ) : (
                  !isAll && (
                    <Button
                      small
                      isDisabled={busy !== null}
                      aria-label={`Keep ${part.title}, ${sizeOf(left)}`}
                      onPress={(event) => {
                        rowOf(event.target)?.focus()
                        void get(part)
                      }}
                    >
                      Keep, {sizeOf(left)}
                    </Button>
                  )
                )}
              </div>
            </li>
          )
        })}
      </ul>
      <p className="sh-said" role="status">
        {said}
      </p>
    </div>
  )
}
