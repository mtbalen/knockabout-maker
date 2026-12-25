// Choosing a sound: listen, choose, done. One field with a list under it, in a rule's gap and in a sheet alike. Focus
// stays in the field, as in the rest of the Rulebook.
import type { Asset, AssetId } from '@knockabout/model'
import type { Recipe } from '@knockabout/soundmaker'
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { bytesFor, useLibrary } from '../shelf/fetch.ts'
import type { LibraryFile } from '../shelf/library.ts'
import { assetOfHeard, bringFile } from '../shelf/make.ts'
import { Button, Icon, useBench, useProject } from '../shell/ui/index.ts'
import { freeName } from '../things/make.ts'
import { addSound } from './commands.ts'
import { assetOfSound, SOUND_FILES } from './import.ts'
import { hush, listen } from './listen.ts'
import { type Made, SoundMaker } from './maker.tsx'
import {
  assetOfOwn,
  assetOfReady,
  findRows,
  isAsset,
  type Keep,
  type Row,
  recipeOf,
  rowsOf,
  soundOf,
} from './ready.ts'
import { createTrying, type Files, usesOfSound } from './trying.ts'
import './sounds.css'

export type How = 'click' | 'enter'
/** The sound maker, while it is open. */
interface Making {
  from: { old: Asset; recipe: Recipe } | null
  /** Nothing else uses the old one, so it can change without a question. */
  isOnlyHere: boolean
  /** What was chosen when it opened. Cancel goes back to that. */
  before: Asset | null
  /** The new one, once there is something to keep. It is the same one until the maker closes. */
  made: Asset | null
}
export function SoundPicker(props: {
  /** The one that is chosen now. */
  value?: AssetId | null
  kind?: 'sound' | 'music'
  /** What choosing does: "Use Jump". */
  use?(name: string): string
  /**
   * It is chosen or made, and belongs in the game from now on, however the maker leaves. Null: what was there before
   * the picker opened is back, and that was nothing. `isMade`: made or brought in, so work would be lost.
   */
  onTry(asset: Asset | null, files: Files, isMade: boolean): void
  /** The maker is done with choosing. onTry has had it already. */
  onUse(asset: Asset, how: How): void
  /** False where a sound is only added to the game, and nothing names it yet. */
  isNamed?: boolean
  /** Esc with nothing typed. Without it, whatever is around the picker hears the key. */
  onEscape?(): void
  fieldClass?: string
  children(field: ReactNode, box: ReactNode): ReactNode
}) {
  const {
    value = null,
    kind = 'sound',
    use = (name) => `Use ${name}`,
    onTry,
    onUse,
    onEscape,
    isNamed = true,
    fieldClass = 'input',
    children,
  } = props
  const { bench, session, tell } = useBench()
  const assetsNow = () => bench.project.get().project.assets
  const [trying] = useState(() => createTrying(assetsNow()))
  const [assets, setAssets] = useState(trying.before)
  const author = useProject((now) => now.project.author)
  const [making, setMaking] = useState<Making | null>(null)
  const [typed, setTyped] = useState('')
  /** Files that were read after something else had been chosen. */
  const [late, setLate] = useState<readonly Asset[]>([])
  const shelf = useLibrary()
  const library = shelf.is === 'ready' ? shelf.library : null
  const all = useMemo(() => rowsOf(assets, { kind, brought: late, library }), [assets, kind, late, library])
  const groups = useMemo(() => findRows(all, typed), [all, typed])
  const rows = useMemo(() => groups.flatMap((group) => group.rows), [groups])
  const [chosen, setChosen] = useState<string | null>(value)
  const [problem, setProblem] = useState('')
  const at = rows.findIndex(({ key }) => key === chosen)
  const now = rows[at]
  const field = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const files = useRef<HTMLInputElement>(null)
  const id = useId()
  // Also when the sound maker closes.
  useLayoutEffect(() => {
    if (making === null) field.current?.focus()
  }, [making])
  useEffect(() => hush, [])
  useLayoutEffect(() => {
    if (at >= 0) list.current?.querySelector(`[data-at="${at}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [at])

  const hear = (row: Row) => {
    const { from } = row
    const bytes =
      'recipe' in from && !isAsset(from)
        ? soundOf(from.recipe).bytes
        : isAsset(from)
          ? (session?.asset(from.file.replace(/^assets\/|\.\w+$/g, '')) ?? null)
          : bytesFor(from.file, session)
    void listen(bytes).then((heard) =>
      setProblem(
        heard
          ? ''
          : isAsset(from) || 'recipe' in from
            ? `${row.name} cannot be played here.`
            : `${row.name} could not be fetched. It needs the internet the first time.`,
      ),
    )
  }
  // ---- Choosing puts it in the game
  /** Counts the choices. Everything here happens at once, except for reading a file from outside. */
  const turn = useRef(0)
  const isOpen = useRef(true)
  useEffect(() => {
    isOpen.current = true
    return () => {
      isOpen.current = false
    }
  }, [])
  const held = useRef<Asset | null>(assets.find(({ id }) => id === value) ?? null)
  const latest = useRef(onTry)
  latest.current = onTry
  const put = (asset: Asset | null, isMade = false) => {
    held.current = asset
    latest.current(asset, trying.only(asset), isMade)
  }
  /** What is there now stays, also if something else is chosen after it. */
  const settle = () => {
    trying.settle(assetsNow())
    setAssets(trying.before())
  }
  const pick = (row: Row | undefined): Asset | null => {
    turn.current++
    setChosen(row?.key ?? null)
    if (!row) {
      put(assets.find(({ id }) => id === value) ?? null)
      return null
    }
    const { from } = row
    if (!isAsset(from) && !session) return null
    try {
      const asset = isAsset(from)
        ? from
        : 'recipe' in from
          ? assetOfReady(from, session as Keep, assets)
          : assetOfHeard(from, { sources: library?.sources ?? [], assets })
      put(asset)
      // The list says all about it, so the game has it at once. Its file follows: shelf/fetch.ts.
      if (!isAsset(from) && !('recipe' in from)) follow(asset, from.file)
      return asset
    } catch {
      tell(`${row.name} could not be added. Nothing has changed.`)
      return null
    }
  }
  // Somebody typed faster than the library came: the first that fits is chosen now, as it would have been then.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the library comes
  useEffect(() => {
    if (library && typed.trim() !== '' && at < 0) pick(rows[0])
  }, [library])
  const follow = (asset: Asset, file: LibraryFile) => {
    if (!session) return
    void bringFile(file, session).catch(() => {
      const words = `${asset.name} could not be fetched. It needs the internet the first time.`
      if (isOpen.current && held.current === asset) {
        pick(undefined)
        setProblem(words)
      } else if (bench.project.get().project.assets.some(({ id }) => id === asset.id))
        tell(`${words} It comes by itself once there is internet.`)
    })
  }
  const take = (row: Row, how: How) => {
    const asset = pick(row)
    if (asset) onUse(asset, how)
  }
  const move = (event: KeyboardEvent, to: number) => {
    event.preventDefault()
    const next = rows[(to + rows.length) % rows.length]
    if (next) pick(next)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    const empty = typed === ''
    if (event.key === 'ArrowDown') move(event, at + 1)
    else if (event.key === 'ArrowUp') move(event, at < 0 ? rows.length - 1 : at - 1)
    else if (empty && at >= 0 && event.key === 'ArrowRight') move(event, at + 1)
    else if (empty && at > 0 && event.key === 'ArrowLeft') move(event, at - 1)
    else if (empty && now && event.key === ' ') {
      event.preventDefault()
      hear(now)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (now) take(now, 'enter')
    } else if (event.key === 'Escape' && (typed !== '' || onEscape)) {
      event.preventDefault()
      event.stopPropagation()
      if (typed !== '') setTyped('')
      else onEscape?.()
    }
  }
  const recipe = now && isAsset(now.from) ? recipeOf(now.from) : null
  const bring = async (file: File) => {
    if (!session) return
    const mine = ++turn.current
    const read = await assetOfSound(file, session, { author, kind, known: assets }).catch(() => null)
    if (!read?.ok) {
      const words = read?.words ?? `${file.name} could not be brought in. Nothing has changed.`
      return isOpen.current ? setProblem(words) : tell(words)
    }
    const { asset } = read
    if (!isOpen.current) {
      // The rule is done, and keeps what it had. The file was asked for, so it is not lost.
      bench.project.run(addSound, { asset })
      return tell(`${asset.name} is in the game now. A rule can play it: “play sound ${asset.name}”.`)
    }
    if (mine !== turn.current) {
      // Something else was chosen meanwhile, and that counts. This one stands in the list.
      setLate((before) => [...before.filter(({ id }) => id !== asset.id), asset])
      return
    }
    put(asset, true)
    settle()
    setTyped('')
    setChosen(asset.id)
    hear({ key: asset.id, name: asset.name, about: '', words: '', from: asset })
  }
  const ask = kind === 'music' ? 'which music?' : 'which sound?'
  /** The sound in the maker, in the game. `replace`: in the place of the one it was made from. */
  const make = (now: Making, { name, recipe, replace }: Made): Asset | null => {
    if (!session) return null
    const old = replace && now.from ? now.from.old : now.made
    const own = old && old === now.from?.old ? name : freeName(assets, name)
    try {
      const asset = assetOfOwn(own, recipe, session, author, old ?? undefined)
      if (asset.id !== now.from?.old.id) now.made = asset
      put(asset, true)
      return asset
    } catch {
      tell(`${name} could not be kept. Try again.`)
      return null
    }
  }
  const openMaker = (from: Making['from']) => {
    turn.current++
    const named = from ? usesOfSound(bench.project.get().project, from.old.id) : 0
    setMaking({ from, isOnlyHere: named <= (isNamed ? 1 : 0), before: held.current, made: null })
  }
  const closeMaker = () => {
    settle()
    setChosen(held.current?.id ?? null)
    setMaking(null)
  }
  /** To what was chosen before the maker opened. */
  const goBack = () => put(making?.before ?? null)
  if (making !== null)
    return children(
      <span className={fieldClass === 'input' ? '' : 'rb-field-text'}>
        {making.from ? making.from.old.name : 'a new sound'}
      </span>,
      <SoundMaker
        from={making.from && { name: making.from.old.name, recipe: making.from.recipe }}
        freeName={(name) => freeName(assets, name)}
        onMade={(made) => {
          // Other rules that use the old one do not change unless the maker says so.
          if (made) make(making, { ...made, replace: making.isOnlyHere })
          else goBack()
        }}
        onKeep={(made) => {
          const asset = make(making, made)
          if (asset) onUse(asset, 'click')
        }}
        onLeave={closeMaker}
        onCancel={() => {
          goBack()
          setMaking(null)
        }}
      />,
    )
  let count = 0
  return children(
    <input
      ref={field}
      className={fieldClass}
      data-own-focus=""
      role="combobox"
      aria-label={ask}
      aria-expanded
      aria-autocomplete="list"
      aria-controls={`${id}list`}
      aria-describedby={`${id}help`}
      {...(now ? { 'aria-activedescendant': `${id}${at}` } : {})}
      placeholder={ask}
      size={14}
      spellCheck={false}
      autoComplete="off"
      value={typed}
      onChange={({ target }) => {
        setTyped(target.value)
        const [first] = findRows(all, target.value).flatMap((group) => group.rows)
        pick(target.value.trim() === '' ? undefined : first)
      }}
      onKeyDown={onKeyDown}
    />,
    <div className="so-box">
      <p id={`${id}help`} className="quiet small">
        Click a sound to hear it. <span className="unseen">With the keys: </span>Arrows to move, Space to
        hear, Enter to use.
      </p>
      <div
        ref={list}
        id={`${id}list`}
        role="listbox"
        aria-label="Sounds"
        // Room for the library's list before it comes, or the buttons below would move under a finger.
        className={typed === '' && (shelf.is === 'loading' || library) ? 'so-list so-room' : 'so-list'}
        onMouseDown={(event) => event.preventDefault()}
      >
        {groups.map(({ title, rows: some }) => (
          // biome-ignore lint/a11y/useSemanticElements: a listbox may only hold groups and options
          <div key={title} role="group" aria-label={title || 'Found'}>
            {title && <div className="so-title">{title}</div>}
            <div className="so-options">
              {some.map((row) => {
                const n = count++
                return (
                  // biome-ignore lint/a11y/useKeyWithClickEvents: the field has the keys
                  <div
                    key={row.key}
                    id={`${id}${n}`}
                    data-at={n}
                    role="option"
                    // Focus stays in the field.
                    tabIndex={-1}
                    aria-selected={n === at}
                    aria-label={`${row.name}. ${row.about}`}
                    className="so-option"
                    onClick={() => {
                      hear(row)
                      pick(row)
                    }}
                  >
                    <Icon name="sound" />
                    {row.name}
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </div>
      {rows.length === 0 && (
        <p className="quiet">
          {typed.trim() === ''
            ? 'There is no music here yet. Bring in a file: a WAV or an MP3.'
            : 'No sound is called that. Try fewer letters.'}
        </p>
      )}
      <p className="so-about" role="status">
        {problem || (now ? now.about : '')}
      </p>
      <div className="so-buttons so-foot">
        <Button look="main" small isDisabled={!now} onPress={() => now && take(now, 'click')}>
          {now ? use(now.name) : 'Use it'}
        </Button>
        <Button small isDisabled={!now} onPress={() => now && hear(now)}>
          Hear it
        </Button>
        {recipe && now && isAsset(now.from) && (
          <Button small onPress={() => openMaker({ old: now.from as Asset, recipe })}>
            Change this sound
          </Button>
        )}
      </div>
      <div className="so-buttons so-more">
        {kind === 'sound' && (
          <Button small onPress={() => openMaker(null)}>
            <Icon name="plus" /> Make a new one
          </Button>
        )}
        <Button small onPress={() => files.current?.click()}>
          From a file
        </Button>
        <input
          ref={files}
          type="file"
          className="unseen"
          tabIndex={-1}
          aria-label="Sound file"
          accept={SOUND_FILES}
          onChange={({ target }) => {
            const [file] = target.files ?? []
            target.value = ''
            if (file) void bring(file)
          }}
        />
      </div>
    </div>,
  )
}
