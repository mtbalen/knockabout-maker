// Details: the only panel of properties. It shows whatever is selected.
import type { CopyPlacement, GroupId, Look, Scene, Thing } from '@knockabout/model'
import { cellAt } from '@knockabout/runtime/view'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { useDrawing } from '../looks/new-drawing.ts'
import { openShelf } from '../shelf/open.ts'
import {
  Button,
  Check,
  ChoiceField,
  ColourField,
  countOf,
  DoneField,
  Icon,
  keyWords,
  More,
  NumberField,
  Portrait,
  pluralOf,
  type Typing,
  useBench,
  useProject,
  useView,
} from '../shell/ui/index.ts'
import { SoundOfLook } from '../sounds/index.ts'
import { type CopyChange, changeCopies, keepOnScreen, whichCopies } from '../stage/commands.ts'
import { leftBehind, onScreen, screenLayer, withLayer } from '../stage/on-screen.ts'
import { useChangeCopies } from '../stage/outside.ts'
import { PathDetails, PathOffer } from '../stage/path-details.tsx'
import { copyNames } from '../stage/words.ts'
import { allOf, rememberWords } from './apart.ts'
import { changeLook, changeText, changeThing } from './commands.ts'
import { chance } from './make.ts'
import { PictureOf, SharedWords } from './only-these.tsx'
import { ruleCounts } from './rules-about.ts'
import { GroupDetails, usesOf } from './things.tsx'
import { Traits } from './trait-fields.tsx'
import { CopyValues, ValueList, ValuesTitle } from './value-fields.tsx'
import type { Words } from './value-words.ts'
import { WordsField } from './words-field.tsx'

/** `scene` is what the shell shows while nothing is selected. */
export function Details(props: {
  folded: boolean
  onFold(folded: boolean): void
  onList(): void
  /** Opens the Rulebook at the rules about this Thing. */
  onRules(thing: string): void
  scene: ReactNode
}) {
  const { folded, onFold, onList, onRules, scene: aboutScene } = props
  const selection = useView((view) => view.selection)
  const sceneId = useView((view) => view.scene)
  const project = useProject((now) => now.project)
  const scene = (project.scenes.find(({ id }) => id === sceneId) ?? project.scenes[0]) as Scene
  const copies =
    selection.kind === 'copies' ? scene.copies.filter(({ id }) => selection.ids.includes(id)) : []
  const kinds = [...new Set(copies.map(({ thing }) => thing))]
  const thingId = selection.kind === 'things' ? selection.ids[0] : kinds.length === 1 ? kinds[0] : undefined
  const thing = project.things.find(({ id }) => id === thingId)
  const group =
    selection.kind === 'groups' ? project.groups.find(({ id }) => id === selection.ids[0]) : undefined
  const [first] = copies
  const title = first
    ? copies.length === 1
      ? copyNames(project, scene).get(first.id)
      : whichCopies(project, copies)
    : (thing?.name ?? group?.name ?? scene.name)
  const index = useProject(({ checked }) => checked.index)
  const { here: rules, elsewhere } = useMemo(
    () => (thingId ? ruleCounts(index, sceneId, thingId) : { here: 0, elsewhere: 0 }),
    [index, sceneId, thingId],
  )
  const place = elsewhere > 0 ? ' here' : ''
  return (
    <section className={`details${folded ? ' folded' : ''}`} data-pane="details" aria-label="Details">
      <header className="pane-head">
        <h2>Details</h2>
        <strong className="who">
          {thing && <Portrait thing={thing} />}
          <span>{title}</span>
        </strong>
        {thing && rules === 0 && <span className="quiet">0 rules{place}</span>}
        {thing && rules > 0 && (
          <Button
            small
            look="bare"
            className="link"
            aria-label={`${rules} ${rules === 1 ? 'rule' : 'rules'} about ${thing.name}. Show in the Rulebook`}
            onPress={() => onRules(thing.id)}
          >
            {rules} {rules === 1 ? 'rule' : 'rules'}
            {place}
          </Button>
        )}
        {thing && elsewhere > 0 && <span className="quiet">{elsewhere} in other scenes</span>}
        <span className="push" />
        <Button small onPress={onList}>
          Placement list <kbd>{keyWords('l')}</kbd>
        </Button>
        <Button small onPress={() => onFold(!folded)} aria-expanded={!folded}>
          {folded ? 'Unfold' : 'Fold'}
        </Button>
      </header>
      {!folded && (
        <Body>
          {copies.length > 0 ? (
            <CopyDetails
              key={copies.map(({ id }) => id).join()}
              copies={copies}
              thing={thing}
              scene={scene}
            />
          ) : thing ? (
            <ThingDetails key={thing.id} thing={thing} scene={scene} />
          ) : group ? (
            <GroupDetails key={group.id} group={group} />
          ) : (
            aboutScene
          )}
        </Body>
      )}
    </section>
  )
}

/** It scrolls. While there is more below, its last line fades under an arrow, because some systems hide the scroll bar. */
function Body({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState(false)
  useEffect(() => {
    const it = box.current
    const inside = it?.firstElementChild
    if (!it || !inside) return
    const look = () => setMore(it.scrollHeight - it.scrollTop - it.clientHeight > 8)
    const watch = new ResizeObserver(look)
    watch.observe(it)
    watch.observe(inside)
    it.addEventListener('scroll', look, { passive: true })
    return () => {
      watch.disconnect()
      it.removeEventListener('scroll', look)
    }
  }, [])
  return (
    <div className="body-room">
      <div className="body" ref={box}>
        <div>{children}</div>
      </div>
      {more && (
        <span className="more-below" aria-hidden="true">
          <Icon name="down" />
        </span>
      )}
    </div>
  )
}

/** Formulas are objects, so they are compared by what they say. */
function ownWords(copies: readonly CopyPlacement[]): Words | null {
  const same = shared(copies, ({ text }) => JSON.stringify(text ?? ''))
  if (same === null) return null
  const words: unknown = JSON.parse(same)
  return typeof words === 'object' && words !== null ? (words as { f: string }) : String(words)
}
const hasOwnWords = (copies: readonly CopyPlacement[]) => copies.some(({ text }) => text !== undefined)
function OwnWords({ copies, scene }: { copies: readonly CopyPlacement[]; scene: Scene }) {
  const ids = copies.map(({ id }) => id)
  return (
    <WordsField
      label="Its own words"
      value={ownWords(copies)}
      onChange={(text, typing, edits) =>
        edits.run(
          changeCopies,
          { scene: scene.id, ids, what: 'words', set: { text: text === '' ? undefined : text } },
          typing,
        )
      }
    />
  )
}
/** Counters that the view would leave behind, and the cure. `copies`: what is selected, or none for all of this scene. */
function LeftBehind(props: { thing: Thing; scene: Scene; copies: readonly CopyPlacement[] }) {
  const { thing, scene } = props
  const { bench } = useBench()
  const project = useProject((now) => now.project)
  const some = props.copies.length > 0 ? props.copies : scene.copies.filter((copy) => copy.thing === thing.id)
  const behind = leftBehind(project, scene, thing, some)
  if (behind.length === 0) return null
  const keep = () => {
    const layer = screenLayer(scene, chance)
    const at = withLayer(scene, layer)
    const each = Object.fromEntries(
      behind.map((copy) => [copy.id, onScreen(project, at, thing, copy, layer)]),
    )
    bench.project.run(keepOnScreen, { scene: scene.id, layer, each })
  }
  return (
    <div className="note offer" role="status">
      <p>
        {behind.length === 1 ? 'It lies' : 'They lie'} in the scene. When the view moves,{' '}
        {behind.length === 1 ? 'it leaves' : 'they leave'} the screen.
      </p>
      <Button small onPress={keep}>
        Keep {behind.length === 1 ? 'it' : 'them'} on the screen
      </Button>
    </div>
  )
}
/** The number they share, or null when they differ. */
function shared<T>(copies: readonly CopyPlacement[], get: (copy: CopyPlacement) => T): T | null {
  const values = new Set(copies.map(get))
  const [only] = values
  return values.size === 1 ? (only as T) : null
}

function CopyDetails(props: { copies: readonly CopyPlacement[]; thing: Thing | undefined; scene: Scene }) {
  const { copies, thing, scene } = props
  const project = useProject((now) => now.project)
  const ids = copies.map(({ id }) => id)
  const run = useChangeCopies()
  const change = (what: string, set: CopyChange) => run({ scene: scene.id, ids, what, set })
  const flat = scene.view.kind === 'flat'
  const [one] = copies
  const cell = copies.length === 1 && one ? cellAt(scene.view, one) : null
  const values = thing ? valuesOf(project.groups, thing) : []
  const number = (
    ...[label, key, usual, more = {}]: [
      label: string,
      key: 'x' | 'y' | 'height' | 'size' | 'angle' | 'opacity' | 'z' | 'fill',
      usual: number,
      more?: { min?: number; max?: number; unit?: string; what?: string },
    ]
  ) => {
    const { what = label.toLowerCase(), ...rest } = more
    const value = shared(copies, (copy) => copy[key] ?? usual)
    return (
      <NumberField label={label} value={value} {...rest} onChange={(next) => change(what, { [key]: next })} />
    )
  }
  const yesNo = (words: string, key: 'visible' | 'flipX' | 'flipY', usual: boolean, what: string) => (
    <Check
      isSelected={shared(copies, (copy) => copy[key] ?? usual)}
      onChange={(on) => change(what, { [key]: on })}
    >
      {words}
    </Check>
  )
  return (
    <div className="columns">
      {thing?.text && <WordsOf thing={thing} text={thing.text} scene={scene} copies={copies} />}
      <section className="this">
        <h3>
          {copies.length === 1 && thing ? `This ${thing.name}` : `These ${whichCopies(project, copies)}`}
        </h3>
        <div className="grid">
          {number('X', 'x', 0, { what: 'place' })}
          {number('Y', 'y', 0, { what: 'place' })}
          {!flat && number('Height', 'height', 0, { min: 0 })}
          {number('Size', 'size', 100, { min: 0, max: 10000 })}
          {number('Turn', 'angle', 0, { what: 'angle' })}
        </div>
        {!flat && cell && (
          <p className="quiet small">
            Column {cell.column + 1}, row {cell.row + 1}
          </p>
        )}
        {thing && <PictureOf thing={thing} scene={scene} copies={copies} />}
        {copies.length === 1 && thing && <PathOffer thing={thing} copy={one as CopyPlacement} />}
        {copies.length > 1 && <ChangeBy copies={copies} scene={scene} />}
        <More name="More about what is selected">
          <div className="grid">
            {number('Opacity', 'opacity', 100, { min: 0, max: 100 })}
            {flat && number('Order', 'z', 0)}
            {number('Fill', 'fill', 100, { min: 0, max: 100 })}
          </div>
          <div className="stack">
            {yesNo('Visible at start', 'visible', true, 'start')}
            {yesNo('Flipped left to right', 'flipX', false, 'flip')}
            {yesNo('Flipped upside down', 'flipY', false, 'flip')}
            <ChoiceField
              label="Layer"
              value={shared(copies, ({ layer }) => layer)}
              onChange={(layer) => change('layer', { layer })}
              choices={scene.layers.map(({ id, name }) => ({ id, words: name }))}
            />
            {thing && thing.looks.length > 1 && (
              <ChoiceField
                label="Look"
                value={shared(copies, ({ look }) => look ?? 'usual')}
                onChange={(look) => change('Look', { look: look === 'usual' ? undefined : look })}
                choices={[
                  { id: 'usual', words: 'The usual' },
                  ...thing.looks.map(({ id, name }) => ({ id, words: name })),
                ]}
              />
            )}
            {thing?.text && !hasOwnWords(copies) && <OwnWords copies={copies} scene={scene} />}
          </div>
          <p className="quiet small">Fill shows part of the picture. It still touches as if whole.</p>
        </More>
        {values.length > 0 && (
          <>
            <h3>It starts with</h3>
            <CopyValues scene={scene.id} copies={copies} values={values} />
          </>
        )}
      </section>
      {copies.length === 1 && thing && <PathDetails />}
      {thing ? (
        <ThingParts thing={thing} scene={scene} copies={copies} />
      ) : (
        <section className="wide">
          <p className="quiet">These are different Things, so only what they share is shown.</p>
        </section>
      )}
    </div>
  )
}
const valuesOf = (
  groups: readonly { id: GroupId; things: string[]; values: Thing['values'] }[],
  thing: Thing,
) => [
  ...thing.values,
  ...groups.filter(({ things }) => things.includes(thing.id)).flatMap(({ values }) => values),
]

/** "Change by" adds to each instead of setting all. */
function ChangeBy({ copies, scene }: { copies: readonly CopyPlacement[]; scene: Scene }) {
  const change = useChangeCopies()
  const [key, setKey] = useState<'x' | 'y' | 'size' | 'angle' | 'height'>('x')
  const [by, setBy] = useState(10)
  const usual = { x: 0, y: 0, size: 100, angle: 0, height: 0 }
  const words = { x: 'X', y: 'Y', size: 'Size', angle: 'Turn', height: 'Height' }
  const keys = (['x', 'y', 'size', 'angle', 'height'] as const).filter(
    (each) => each !== 'height' || scene.view.kind === 'isometric',
  )
  const run = () => {
    const each = Object.fromEntries(
      copies.map((copy) => {
        const next = (copy[key] ?? usual[key]) + by
        return [copy.id, { [key]: key === 'size' || key === 'height' ? Math.max(0, next) : next }]
      }),
    )
    const what = key === 'x' || key === 'y' ? 'place' : key === 'angle' ? 'angle' : key
    change({ scene: scene.id, ids: copies.map(({ id }) => id), what, each })
  }
  return (
    <div className="change-by">
      <ChoiceField
        label="Change"
        value={key}
        onChange={setKey}
        choices={keys.map((id) => ({ id, words: words[id] }))}
      />
      <NumberField label="by" value={by} onChange={setBy} />
      <Button small onPress={run}>
        Change each
      </Button>
    </div>
  )
}

function ThingDetails({ thing, scene }: { thing: Thing; scene: Scene }) {
  const drawing = useDrawing()
  const { bench } = useBench()
  const project = useProject((now) => now.project)
  const { copies, scenes } = usesOf(project, thing.id)
  const change = (set: Parameters<typeof changeThing.run>[1]['set'], typing?: Typing) =>
    bench.project.run(changeThing, { id: thing.id, set }, typing)
  return (
    <div className="columns">
      {thing.text && <WordsOf thing={thing} text={thing.text} scene={scene} copies={[]} />}
      <section className="this">
        <h3>This Thing</h3>
        <div className="stack">
          <DoneField
            label="Name"
            isName
            value={thing.name}
            onChange={(name, typing) => change({ name }, typing)}
          />
          {thing.looks.length > 0 && (
            <Button onPress={() => drawing.change(thing)}>
              <Icon name="brush" /> Change the picture
            </Button>
          )}
          {thing.kind === 'picture' && (
            <Button onPress={() => openShelf({ for: 'picture', thing: thing.id })}>
              <Icon name="picture" /> Picture from the Shelf
            </Button>
          )}
          <p className="quiet small">
            {copies === 0
              ? 'Not placed yet. Click the Stage.'
              : `${countOf(copies, thing)} in ${scenes} ${scenes === 1 ? 'scene' : 'scenes'}.`}
          </p>
          <More name={`More about ${thing.name}`}>
            <div className="stack">
              <DoneField
                label="More than one are called"
                mayBeEmpty
                value={pluralOf(thing)}
                onChange={(plural, typing) => {
                  const usual = plural.trim() === '' || plural === pluralOf({ name: thing.name })
                  change({ plural: usual ? undefined : plural.trim() }, typing)
                }}
              />
              <DoneField
                label="Note to yourself"
                mayBeEmpty
                value={thing.note ?? ''}
                onChange={(note, typing) => change({ note: note || undefined }, typing)}
              />
            </div>
          </More>
        </div>
      </section>
      <ThingParts thing={thing} scene={scene} copies={[]} />
    </div>
  )
}

/** What holds for every Copy: traits, looks, words and Values. */
function ThingParts({
  thing,
  scene,
  copies,
}: {
  thing: Thing
  scene: Scene
  copies: readonly CopyPlacement[]
}) {
  const { bench } = useBench()
  const project = useProject((now) => now.project)
  const isometric = scene.view.kind === 'isometric'
  const { copies: count } = usesOf(project, thing.id)
  return (
    <section className="wide">
      <h3>
        Every {thing.name}{' '}
        {count > 0 && <span className="quiet small">{count === 1 ? '1 Copy' : allOf(count)}</span>}
      </h3>
      {thing.traits.length === 0 && (
        <p className="quiet">
          It stays where you put it, and nothing bumps into it.
          {thing.kind === 'picture' && ' Give it something to do:'}
        </p>
      )}
      <Traits thing={thing} scene={scene} copies={copies} />
      <div className="parts">
        {thing.looks.map((look) => (
          <LookOf key={look.id} thing={thing} look={look} isometric={isometric} />
        ))}
        {thing.looks.map((look) => (
          <SoundOfLook key={look.id} thing={thing} look={look} />
        ))}
        <div>
          <h4>
            <ValuesTitle playing="Each one starts with">Values</ValuesTitle>
          </h4>
          <ValueList of={{ thing: thing.id }} values={thing.values} />
        </div>
        {isometric && (
          <div className="stack">
            <h4>In front of others</h4>
            <Check
              isSelected={thing.neverFades === true}
              onChange={(on) =>
                bench.project.run(changeThing, { id: thing.id, set: { neverFades: on || undefined } })
              }
            >
              Never fades
            </Check>
            <More name={`More about how ${thing.name} stands`}>
              <ChoiceField
                label="Shadow"
                value={thing.shadow === undefined ? 'usual' : thing.shadow ? 'always' : 'never'}
                onChange={(shadow) =>
                  bench.project.run(changeThing, {
                    id: thing.id,
                    set: { shadow: shadow === 'usual' ? undefined : shadow === 'always' },
                  })
                }
                choices={[
                  { id: 'usual', words: 'Usual' },
                  { id: 'always', words: 'Always' },
                  { id: 'never', words: 'Never' },
                ]}
              />
            </More>
          </div>
        )}
      </div>
    </section>
  )
}

/** First, because the words are what it is about. */
function WordsOf(props: {
  thing: Thing
  text: NonNullable<Thing['text']>
  scene: Scene
  copies: readonly CopyPlacement[]
}) {
  const { thing, text, scene, copies } = props
  const { bench } = useBench()
  const change = (set: Partial<NonNullable<Thing['text']>>, merge?: string) =>
    bench.project.run(changeText, { id: thing.id, set }, merge ? { merge } : {})
  return (
    <section className="this words">
      <h3>Words</h3>
      <div className="stack">
        <LeftBehind thing={thing} scene={scene} copies={copies} />
        {hasOwnWords(copies) && <OwnWords copies={copies} scene={scene} />}
        <WordsField
          label={hasOwnWords(copies) ? 'The others say' : 'It says'}
          value={typeof text.content === 'object' ? text.content : String(text.content)}
          onChange={(content, typing, edits) => {
            if (copies[0]) rememberWords(copies[0].id, text.content)
            edits.run(changeText, { id: thing.id, set: { content } }, typing)
          }}
        />
        {!hasOwnWords(copies) && <SharedWords thing={thing} scene={scene} copies={copies} />}
        <div className="grid">
          <NumberField
            label="Letters"
            value={text.size}
            min={1}
            max={1000}
            onChange={(size) => change({ size })}
          />
          <NumberField
            label="Wide"
            value={text.width}
            min={1}
            max={10000}
            onChange={(width) => change({ width })}
          />
          <NumberField
            label="High"
            value={text.height}
            min={1}
            max={10000}
            onChange={(height) => change({ height })}
          />
        </div>
        <ChoiceField
          label="Lines up"
          value={text.align}
          onChange={(align) => change({ align })}
          choices={[
            { id: 'left', words: 'left' },
            { id: 'centre', words: 'in the centre' },
            { id: 'right', words: 'right' },
          ]}
        />
        <ColourField
          label="Colour"
          value={text.colour}
          onChange={(colour) => change({ colour }, `colour of ${thing.id}`)}
          onDone={() => bench.project.seal()}
        />
      </div>
    </section>
  )
}

function LookOf({ thing, look, isometric }: { thing: Thing; look: Look; isometric: boolean }) {
  const { bench } = useBench()
  const change = (set: Parameters<typeof changeLook.run>[1]['set']) =>
    bench.project.run(changeLook, { id: thing.id, look: look.id, set })
  const { shape } = look
  return (
    <div className="stack">
      <h4>{thing.looks.length > 1 ? `Shape in the look ${look.name}` : 'Shape'}</h4>
      <ChoiceField
        label="Touches as"
        value={shape.kind}
        onChange={(kind) => change({ shape: reshaped(shape, kind) })}
        choices={[
          { id: 'box', words: 'a box' },
          { id: 'circle', words: 'a circle' },
          { id: 'none', words: 'nothing' },
        ]}
      />
      {shape.kind !== 'none' && (
        <More name={`More about the shape of ${look.name}`}>
          <div className="grid">
            {shape.kind === 'box' ? (
              <>
                <NumberField
                  label="Wide"
                  value={shape.w}
                  min={1}
                  onChange={(w) => change({ shape: { ...shape, w } })}
                />
                <NumberField
                  label={isometric ? 'Deep' : 'High'}
                  value={shape.h}
                  min={1}
                  onChange={(h) => change({ shape: { ...shape, h } })}
                />
              </>
            ) : (
              <NumberField
                label="Radius"
                value={shape.r}
                min={0.5}
                onChange={(r) => change({ shape: { ...shape, r } })}
              />
            )}
            <NumberField
              label="Solid height"
              value={look.solidHeight}
              min={0}
              onChange={(solidHeight) => change({ solidHeight })}
            />
          </div>
          <ChoiceField
            label="Fill grows from"
            value={look.fillFrom ?? 'bottom'}
            onChange={(fillFrom) => change({ fillFrom })}
            choices={(['bottom', 'top', 'left', 'right'] as const).map((id) => ({ id, words: `the ${id}` }))}
          />
        </More>
      )}
    </div>
  )
}
/** About as large as before, round the same middle. */
export function reshaped(shape: Look['shape'], kind: Look['shape']['kind']): Look['shape'] {
  if (kind === shape.kind) return shape
  if (kind === 'none') return { kind }
  const box =
    shape.kind === 'box'
      ? shape
      : shape.kind === 'circle'
        ? { x: shape.x - shape.r, y: shape.y - shape.r, w: 2 * shape.r, h: 2 * shape.r }
        : { x: -16, y: -16, w: 32, h: 32 }
  if (kind === 'box') return { kind, x: box.x, y: box.y, w: box.w, h: box.h }
  return { kind, x: box.x + box.w / 2, y: box.y + box.h / 2, r: Math.min(box.w, box.h) / 2 }
}
