// Sounds and music in the Shelf. A click plays, another one stops, and the strip below uses it. Nothing plays by itself.
import type { Asset, Scene } from '@knockabout/model'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Icon, useBench, useProject, useView } from '../shell/ui/index.ts'
import { assetOfSound, SOUND_FILES } from '../sounds/import.ts'
import { hush, listen } from '../sounds/listen.ts'
import { lengthOf, soundOf } from '../sounds/ready.ts'
import { moodName, wordsOfMusic, wordsOfSound } from './entries.ts'
import { bytesFor } from './fetch.ts'
import type { Library, LibraryMusic, LibrarySound, LibraryTheme } from './library.ts'
import { originOf } from './make.ts'
import { closeShelf } from './open.ts'
import { type Findable, search } from './search.ts'
import { Chips } from './shelf.tsx'
import { useShelf } from './use.ts'

type Item = LibrarySound | LibraryMusic | Asset
interface Row extends Findable {
  key: string
  part: string
  about: string
  item: Item
}
const isAsset = (item: Item): item is Asset => 'kind' in item

export function HeardList({
  show,
  typed,
  library,
  theme,
}: {
  show: 'sounds' | 'music'
  typed: string
  library: Library
  /** What the game is about, as it was chosen among the pictures. Its music comes first. */
  theme: LibraryTheme | null
}) {
  const { bench, session } = useBench()
  const use = useShelf({ for: 'game' })
  const assets = useProject(({ project }) => project.assets)
  const at = useView((view) => view.scene)
  const scene = useProject(
    ({ project }) => (project.scenes.find(({ id }) => id === at) ?? project.scenes[0]) as Scene,
  )
  const isMusic = show === 'music'
  const [part, setPart] = useState<string | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  /** What is heard now. `loading`: its file is on the way. */
  const [playing, setPlaying] = useState<{ key: string; loading: boolean } | null>(null)
  const [said, setSaid] = useState('')
  const files = useRef<HTMLInputElement>(null)
  useEffect(() => hush, [])

  const rows = useMemo(() => {
    const own = assets.flatMap((asset): Row[] => {
      if (!isMusic || (asset.kind !== 'music' && asset.kind !== 'sound')) return []
      // Only what may be music: a click would not do.
      if (asset.kind === 'sound' && (asset.seconds ?? 0) < 8) return []
      if (library.music.some(({ file }) => asset.file.includes(file.sha))) return []
      const about = asset.seconds === undefined ? '' : lengthOf(asset.seconds)
      return [{ key: asset.id, name: asset.name, words: '', about, part: 'In this game', item: asset }]
    })
    const ours = isMusic
      ? library.music.map(
          (item): Row => ({
            ...{ key: item.id, name: item.name, about: item.about, part: moodName(item.mood), item },
            words: wordsOfMusic(item),
          }),
        )
      : library.sounds.map(
          (item): Row => ({
            ...{ key: item.id, name: item.name, part: item.group, item },
            about: `${item.about}. ${item.loops ? 'Goes on and on' : lengthOf(item.seconds)}`,
            words: wordsOfSound(item),
          }),
        )
    return [...own, ...ours]
  }, [assets, isMusic, library])
  const parts = useMemo(() => [...new Set(rows.map((row) => row.part))], [rows])
  const isSearching = typed.trim() !== ''
  const found = useMemo(() => search(rows, typed), [rows, typed])
  const fits = part ? found.filter((row) => row.part === part) : found
  const sections = isSearching
    ? [{ title: '', list: fits }]
    : [
        ...(isMusic && theme && !part
          ? [{ title: `For ${theme.name}`, list: rows.filter(({ key }) => theme.music.includes(key)) }]
          : []),
        ...parts.map((title) => ({ title, list: fits.filter((row) => row.part === title) })),
      ]
  const row = rows.find(({ key }) => key === chosen)
  const inScene = (item: Item) =>
    isAsset(item)
      ? item.id === scene.music
      : 'file' in item && assets.some(({ id, file }) => id === scene.music && file.includes(item.file.sha))
  const inGame = (item: Item) =>
    isAsset(item) ||
    assets.some(({ file, recipe }) =>
      'recipe' in item ? recipe === JSON.stringify(item.recipe) : file.includes(item.file.sha),
    )
  const isDone = row !== undefined && (isMusic ? inScene(row.item) : inGame(row.item))
  const music = assets.find(({ id }) => id === scene.music)

  const stop = () => {
    hush()
    setPlaying(null)
  }
  const play = async ({ key, name, item }: Row) => {
    setSaid('')
    setPlaying({ key, loading: true })
    const bytes = isAsset(item)
      ? (session?.asset(item.file.replace(/^assets\/|\.\w+$/g, '')) ?? null)
      : 'recipe' in item
        ? soundOf(item.recipe).bytes
        : bytesFor(item.file, session).catch(() => null)
    const loop =
      'recipe' in item
        ? 'loops' in item && item.loops
          ? { from: 0, to: item.seconds }
          : undefined
        : item.loopEnd !== undefined
          ? { from: item.loopStart ?? 0, to: item.loopEnd }
          : isMusic
            ? { from: 0, to: item.seconds ?? 0 }
            : undefined
    const isHeard = await listen(bytes, {
      ...(loop ? { loop } : {}),
      onEnd: () => setPlaying((now) => (now?.key === key ? null : now)),
    })
    if (isHeard) return setPlaying((now) => (now?.key === key ? { key, loading: false } : now))
    setPlaying((now) => (now?.key === key ? null : now))
    setSaid(`${name} could not be fetched. It needs the internet the first time.`)
  }
  const press = (row: Row) => {
    setChosen(row.key)
    if (playing?.key === row.key) stop()
    else void play(row)
  }
  const take = async ({ item, name }: Row) => {
    const done = isMusic
      ? await use.music(item as LibraryMusic | Asset, library)
      : await use.sound(item as LibrarySound, library)
    setSaid(
      !done
        ? `${name} could not be fetched. It needs the internet the first time. Nothing has changed.`
        : isMusic
          ? `${scene.name} plays ${name} now. Press Play to hear it in the game.`
          : `${name} is in the game now. A rule can play it: “play sound ${name}”.`,
    )
  }
  const bring = async (file: File) => {
    if (!session) return
    const { author, assets: known } = bench.project.get().project
    const read = await assetOfSound(file, session, { author, kind: 'music', known }).catch(() => null)
    if (!read?.ok) return setSaid(read?.words ?? `${file.name} could not be brought in. Nothing has changed.`)
    await use.music(read.asset, library)
    setChosen(read.asset.id)
    setSaid(`${scene.name} plays ${read.asset.name} now.`)
  }
  const first = sections.find(({ list }) => list.length > 0)?.list[0]?.key
  const current = fits.some(({ key }) => key === chosen) ? chosen : first
  return (
    <div className="sh-heard">
      <Chips
        label={isMusic ? 'Moods' : 'Kinds of sounds'}
        value={part}
        onChange={setPart}
        choices={[{ id: null, words: 'All' }, ...parts.map((each) => ({ id: each, words: each }))]}
      />
      {isMusic && (
        <div className="sh-row">
          <p className="sh-plays">
            {music ? (
              <>
                {scene.name} plays <b>{music.name}</b>.
              </>
            ) : (
              `${scene.name} has no music yet.`
            )}
          </p>
          <Button small onPress={() => files.current?.click()}>
            Music from a file
          </Button>
          <input
            ref={files}
            type="file"
            className="unseen"
            tabIndex={-1}
            aria-label="Music file"
            accept={SOUND_FILES}
            onChange={({ target }) => {
              const [file] = target.files ?? []
              target.value = ''
              if (file) void bring(file)
            }}
          />
          {music && (
            <Button
              small
              onPress={(event) => {
                // This button goes, so the focus goes on.
                if (event.target.parentElement?.querySelector('button'))
                  event.target.parentElement?.querySelector('button')?.focus()
                void use.music(null, library).then(() => setSaid(''))
              }}
            >
              No music
            </Button>
          )}
        </div>
      )}
      <p className="unseen" role="status">
        {isSearching ? `${fits.length} found.` : ''}
      </p>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: it scrolls, so the keys must reach it */}
      <section className="sh-many" aria-label={isMusic ? 'Music' : 'Sounds'} tabIndex={0}>
        {sections.map(
          ({ title, list }) =>
            list.length > 0 && (
              <section key={title} aria-label={title || 'Found'}>
                {title && <h3>{title}</h3>}
                <div className="sh-tracks">
                  {list.map((each) => {
                    const isOn = playing?.key === each.key
                    return (
                      <Button
                        key={each.key}
                        look="bare"
                        data-picture={each.name}
                        className={`sh-track${each.key === chosen ? ' chosen' : ''}${isOn ? ' on' : ''}`}
                        excludeFromTabOrder={each.key !== current}
                        aria-label={`${each.name}. ${each.about}. ${isOn ? 'Stop' : 'Hear it'}`}
                        onPress={() => press(each)}
                      >
                        <PlayMark isOn={isOn} />
                        <span className="sh-name">
                          {each.name}
                          {isMusic && <span className="quiet small">{each.about}</span>}
                        </span>
                        <span className="sh-tick">
                          {(isMusic ? inScene(each.item) : inGame(each.item)) && <Icon name="tick" />}
                        </span>
                      </Button>
                    )
                  })}
                </div>
              </section>
            ),
        )}
        {fits.length === 0 && (
          <p className="quiet">
            Nothing here is called that. Try another word, or{' '}
            {isMusic ? 'bring in a file of your own.' : 'make it yourself: Sounds, then Make a new one.'}
          </p>
        )}
      </section>
      {/* What comes late is on top or has its place already: the buttons stay where they are. */}
      <div className="sh-foot">
        <p className="sh-said" role="status">
          {said}
        </p>
        {row ? (
          <>
            <Button className="sh-hear" onPress={() => press(row)}>
              {playing?.key === row.key ? (playing.loading ? 'Getting it…' : 'Stop') : 'Hear it'}
            </Button>
            <div className="sh-what">
              <b>{row.name}</b> {row.about}
              {!isAsset(row.item) && (
                <span className="quiet small"> {originOf(library.sources, row.item)}</span>
              )}
            </div>
            {/* It is never switched off under the finger: the focus would be lost, and with it Esc. */}
            <Button look="main" onPress={() => (isDone ? closeShelf() : void take(row))}>
              {isDone ? 'Done' : isMusic ? `Use in ${scene.name}` : `Add ${row.name} to the game`}
            </Button>
          </>
        ) : (
          <p className="quiet">Click one to hear it.</p>
        )}
      </div>
    </div>
  )
}
const PlayMark = ({ isOn }: { isOn: boolean }) => (
  <svg className="sh-mark" viewBox="0 0 20 20" aria-hidden="true">
    <path d={isOn ? 'M5 5h10v10H5Z' : 'M6 3.5v13l11-6.5Z'} />
  </svg>
)
