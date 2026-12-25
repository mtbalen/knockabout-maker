// Traits in Details: one plain line each, and every setting behind "Settings".
import {
  type CopyPlacement,
  type ProjectDoc,
  type Scene,
  type SettingData,
  type SettingSpec,
  type Thing,
  TRAIT_TYPES,
  TRAITS,
  type TraitAttachment,
  type TraitType,
} from '@knockabout/model'
import { checkTraits } from '@knockabout/runtime'
import { useState } from 'react'
import {
  Button,
  Check,
  ChoiceField,
  countOf,
  Icon,
  More,
  NumberField,
  OneOf,
  PopoverButton,
  TextField,
  useBench,
  useProject,
} from '../shell/ui/index.ts'
import { addTrait, removeTrait, setCopyTrait, setStraight, setTrait, switchTrait } from './commands.ts'
import { controlsFor } from './controls.ts'
import { firstTraits, fitsView, hasGround, isAimless, onlyHero, suits } from './fitting.ts'
import { chance } from './make.ts'
import { partsOf, straightOf } from './straight.ts'
import { StraightCard } from './straight-card.tsx'
import { REFUSALS, settingOf, TRAIT_WORDS, traitLine } from './trait-words.ts'
import { PutBack } from './value-fields.tsx'

const MOVES = 'How it moves'
const FITS_INSTEAD = 'Not in isometric scenes'

export function Traits(props: { thing: Thing; scene: Scene; copies: readonly CopyPlacement[] }) {
  const { thing, scene, copies } = props
  const { bench } = useBench()
  const project = useProject((now) => now.project)
  const refused = checkTraits(thing.traits, scene.view)
  const [straight, parts] = [straightOf(thing), partsOf(thing)]
  const falls = (type: TraitType) => type === 'platformWalker' && !hasGround(project, scene, thing)
  return (
    <div className="traits">
      {thing.traits.map((trait) => {
        const { type } = trait
        if (parts.has(type))
          // One card, where the first of them stands.
          return straight && type === [...parts][0] ? (
            <StraightCard key="straight" {...{ thing, scene, copies }} now={straight} />
          ) : null
        const [no] = refused.filter((each) => each.trait === type)
        const rests = !fitsView(type, scene)
        const own = copies.filter((copy) => copy.traits?.[type]).length
        const isIdle = type === 'chaser' && !rests && !no && isAimless(project, thing)
        return (
          <article key={type} className="trait" aria-label={TRAITS[type].name}>
            <Check
              isSelected={trait.on}
              onChange={(on) => bench.project.run(switchTrait, { id: thing.id, type, on })}
              name={`${TRAITS[type].name} is on`}
            >
              <strong>{TRAITS[type].name}</strong>
            </Check>
            <p className={rests || no ? 'note' : 'quiet'}>
              {rests
                ? FITS_INSTEAD
                : no
                  ? (REFUSALS[no.reason] ?? 'It rests in this scene.')
                  : isIdle
                    ? null
                    : traitLine(project, trait)}
            </p>
            {trait.on && !rests && !no && falls(type) && (
              <p className="note">
                It will fall: nothing in this scene is Solid. For a scene seen from above, use Top-down Mover.
              </p>
            )}
            {isIdle && (
              <div className="note whom">
                <p>It stands still until it has somebody to follow.</p>
                <Setting
                  {...{ type, project, name: 'target', value: '' }}
                  spec={TRAITS.chaser.settings.target as SettingSpec}
                  onChange={(value) =>
                    bench.project.run(setTrait, { id: thing.id, type, key: 'target', value })
                  }
                />
              </div>
            )}
            <div className="under">
              <PopoverButton
                label={`Settings of ${TRAITS[type].name}`}
                placement="top start"
                button={
                  <Button small aria-label={`Settings of ${TRAITS[type].name}`}>
                    Settings
                  </Button>
                }
              >
                {(close) => (
                  <TraitSettings thing={thing} trait={trait} scene={scene} copies={copies} close={close} />
                )}
              </PopoverButton>
              {own > 0 && <span className="quiet small">Changed here</span>}
            </div>
          </article>
        )
      })}
      <AddTrait thing={thing} scene={scene} />
    </div>
  )
}

function AddTrait({ thing, scene }: { thing: Thing; scene: Scene }) {
  const { bench, tell, announce } = useBench()
  const has = new Set(thing.traits.map(({ type }) => type))
  const moving = thing.traits.find(({ type, on }) => on && TRAITS[type].mover)
  const add = (type: TraitType, use = false, given: TraitAttachment['settings'] = {}) => {
    const hero = type === 'chaser' ? onlyHero(bench.project.get().project, scene, thing) : null
    const settings = hero ? { ...given, target: hero.id } : given
    const by = settings.controlledBy as string | undefined
    const controls = controlsFor(bench.project.get().project, type, by, chance)
    bench.project.run(addTrait, { id: thing.id, type, use, controls, settings })
    announce(`${TRAITS[type].name} added`)
    if (!use && TRAITS[type].mover && moving)
      tell(
        `${TRAITS[type].name} is added, but off: ${thing.name} already moves by ${TRAITS[moving.type].name}, and only one can be on.`,
        {
          actions: [
            {
              words: `Use ${TRAITS[type].name}`,
              run: () => bench.project.run(switchTrait, { id: thing.id, type, on: true }),
            },
          ],
        },
      )
  }
  const goStraight = () => {
    bench.project.run(setStraight, { id: thing.id, set: { direction: 0, on: true } })
    announce('Straight on added')
  }
  const choose = (type: TraitType) => {
    if (fitsView(type, scene)) return add(type)
    const instead = type === 'platformWalker'
    tell(
      instead
        ? 'Platform Walker needs a side-on scene, where down the screen means falling. Top-down Mover walks and can hop.'
        : 'One-way Ledge needs a side-on scene, where down the screen means falling.',
      {
        actions:
          instead && !has.has('topDownMover')
            ? [{ words: 'Use Top-down Mover', run: () => add('topDownMover') }]
            : [],
      },
    )
  }
  const project = useProject((now) => now.project)
  const free = TRAIT_TYPES.filter((type) => !has.has(type))
  if (free.length === 0) return null
  const fit = free.filter((type) => suits(type, project, scene, thing))
  const sections = [
    { heading: MOVES, types: fit.filter((type) => TRAITS[type].mover) },
    { heading: 'What else it does', types: fit.filter((type) => !TRAITS[type].mover) },
    { heading: 'For side-on scenes', types: free.filter((type) => !fit.includes(type)) },
  ].filter(({ types }) => types.length > 0)
  const first = thing.traits.length === 0 ? firstTraits(project, scene, thing) : []
  return (
    <>
      {first.map(({ id, type, words, settings }) => (
        <Button
          key={id}
          small
          className="first-trait"
          data-first-trait={id}
          onPress={() => (id === 'straight' ? goStraight() : add(type, false, settings))}
        >
          {/* With the name that it has from then on, or one would not find it again. */}
          <span>{words}</span> {id !== 'straight' && <small>{TRAITS[type].name}</small>}
        </Button>
      ))}
      <PopoverButton
        label="Add a trait"
        placement="top start"
        button={
          <Button small className="add-trait-button">
            <Icon name="plus" /> Trait
          </Button>
        }
      >
        {(close) => (
          <div className="add-trait">
            {sections.map(({ heading, types }) => (
              <section key={heading}>
                <h3>{heading}</h3>
                {types.map((type) => (
                  <Button
                    key={type}
                    look="bare"
                    onPress={() => {
                      close()
                      choose(type)
                    }}
                  >
                    <span>
                      <strong>{TRAITS[type].name}</strong>
                      <small>{fitsView(type, scene) ? TRAIT_WORDS[type].about : FITS_INSTEAD}</small>
                    </span>
                  </Button>
                ))}
                {/* After the movers: whoever puts somebody in wants to steer them first. */}
                {heading === MOVES && !straightOf(thing) && (
                  <Button
                    look="bare"
                    onPress={() => {
                      close()
                      goStraight()
                    }}
                  >
                    <span>
                      <strong>Straight on</strong>
                      <small>To the right, left, up or down, for ever. For cars, logs and clouds.</small>
                    </span>
                  </Button>
                )}
              </section>
            ))}
          </div>
        )}
      </PopoverButton>
    </>
  )
}

function TraitSettings(props: {
  thing: Thing
  trait: TraitAttachment
  scene: Scene
  copies: readonly CopyPlacement[]
  close(): void
}) {
  const { thing, trait, scene, copies, close } = props
  const { type } = trait
  const { bench } = useBench()
  const project = useProject((now) => now.project)
  const [scope, setScope] = useState<'every' | 'these'>('every')
  const words = TRAIT_WORDS[type]
  const keys = Object.keys(words.settings)
  const these = scope === 'these' && copies.length > 0
  const ids = copies.map(({ id }) => id)
  const count = project.scenes.reduce(
    (sum, { copies: all }) => sum + all.filter((copy) => copy.thing === thing.id).length,
    0,
  )
  const field = (key: string) => {
    const spec = TRAITS[type].settings[key] as SettingSpec
    const usual = settingOf(trait, key)
    const values = new Set(
      these ? copies.map((copy) => copy.traits?.[type]?.settings?.[key] ?? usual) : [usual],
    )
    const [only] = values
    const changed = these && copies.some((copy) => copy.traits?.[type]?.settings?.[key] !== undefined)
    const set = (value: SettingData) => {
      if (these) return bench.project.run(setCopyTrait, { scene: scene.id, ids, type, key, value })
      const controls = key === 'controlledBy' ? controlsFor(project, type, value, chance) : []
      return bench.project.run(setTrait, { id: thing.id, type, key, value, controls })
    }
    const { words: label } = words.settings[key] as { words: string }
    return (
      <div key={key} className="setting">
        <Setting
          type={type}
          name={key}
          spec={spec}
          value={values.size === 1 ? (only as SettingData) : null}
          onChange={set}
          project={project}
        />
        {changed && (
          <PutBack
            name={label}
            onPress={() =>
              bench.project.run(setCopyTrait, { scene: scene.id, ids, type, key, value: undefined })
            }
          />
        )}
      </div>
    )
  }
  const onHere = new Set(copies.map((copy) => copy.traits?.[type]?.on ?? trait.on))
  const [isOn] = onHere
  return (
    <div className="trait-settings">
      <h3>{TRAITS[type].name}</h3>
      {copies.length > 0 && (
        <OneOf
          name="Whose settings"
          small
          value={scope}
          onChange={setScope}
          choices={[
            { id: 'every', words: `Every ${thing.name}` },
            {
              id: 'these',
              words: copies.length === 1 ? `This ${thing.name}` : `These ${countOf(copies.length, thing)}`,
            },
          ]}
        />
      )}
      <p className="quiet small">
        {these
          ? 'Only what is selected changes.'
          : `This changes ${count === 1 ? 'one Copy' : `all ${count} Copies`}, and those that rules make.`}
      </p>
      {these && (
        <div className="setting">
          <Check
            isSelected={onHere.size === 1 ? (isOn as boolean) : null}
            onChange={(on) => bench.project.run(setCopyTrait, { scene: scene.id, ids, type, on })}
          >
            On
          </Check>
          {copies.some((copy) => copy.traits?.[type]?.on !== undefined) && (
            <PutBack
              name="On"
              onPress={() => bench.project.run(setCopyTrait, { scene: scene.id, ids, type, on: undefined })}
            />
          )}
        </div>
      )}
      {keys.slice(0, words.main).map(field)}
      {type === 'pathFollower' && project.paths.length === 0 && (
        <p className="note">
          It needs a path to follow, so it stays where it is. Select one on the Stage, then “Draw a path”.
        </p>
      )}
      {type === 'draggable' && <p className="quiet small">Anywhere else, it goes back.</p>}
      {keys.length > words.main && (
        <More name={`More settings of ${TRAITS[type].name}`}>{keys.slice(words.main).map(field)}</More>
      )}
      <Button
        small
        look="bad"
        onPress={() => {
          close()
          bench.project.run(removeTrait, { id: thing.id, type })
        }}
      >
        Take this trait away
      </Button>
    </div>
  )
}

/** One setting, by what it holds. A number may also be a word, such as "by chance". */
function Setting(props: {
  type: TraitType
  name: string
  spec: SettingSpec
  value: SettingData | null
  onChange(value: SettingData): void
  project: ProjectDoc
}) {
  const { type, name, spec, value, onChange, project } = props
  const {
    words: label,
    unit,
    options = {},
  } = TRAIT_WORDS[type].settings[name] as (typeof TRAIT_WORDS)[TraitType]['settings'][string]
  if (spec.type === 'yesNo')
    return (
      <Check isSelected={value as boolean | null} onChange={onChange}>
        {label}
      </Check>
    )
  if (spec.type === 'number') {
    const [word] = spec.options ?? []
    const isWord = typeof value === 'string'
    const number = (
      <NumberField
        label={label}
        {...(unit ? { unit } : {})}
        value={typeof value === 'number' ? value : null}
        {...(spec.min === undefined ? {} : { min: spec.min })}
        {...(spec.max === undefined ? {} : { max: spec.max })}
        onChange={onChange}
      />
    )
    if (word === undefined) return number
    return (
      <div className="either">
        <ChoiceField
          label={label}
          value={value === null ? null : isWord ? 'word' : 'number'}
          onChange={(next) => onChange(next === 'word' ? word : 0)}
          choices={[
            { id: 'word', words: options[word] ?? word },
            { id: 'number', words: 'An angle' },
          ]}
        />
        {!isWord && value !== null && (
          <NumberField
            label={`${label}, angle`}
            unseenLabel
            value={value as number}
            {...(unit ? { unit } : {})}
            onChange={onChange}
          />
        )}
      </div>
    )
  }
  const named = {
    option: () => [],
    thing: () => [...project.things, ...project.groups].map(({ id, name: words }) => ({ id, words })),
    path: () => project.paths.map(({ id, name: words }) => ({ id, words })),
    control: () =>
      project.controls.filter(({ role }) => role !== 'pause').map(({ id, name: words }) => ({ id, words })),
  }[spec.type as 'option' | 'thing' | 'path' | 'control']
  if (!named) return <TextField label={label} value={value as string | null} onChange={onChange} />
  // `action1` stands for the control with that role, so its name is shown.
  const fixed = (spec.options ?? []).map((id) => ({
    id,
    words: options[id] ?? project.controls.find(({ role }) => role === id)?.name ?? id,
  }))
  const choices = [...fixed, ...named()]
  return (
    <ChoiceField
      label={label}
      value={value === '' ? null : (value as string | null)}
      placeholder={value === '' ? (choices.length === 0 ? 'None yet' : 'Choose') : 'Mixed'}
      onChange={onChange}
      choices={choices}
      isDisabled={choices.length === 0}
    />
  )
}
