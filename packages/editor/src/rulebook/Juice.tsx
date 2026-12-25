import {
  type Action,
  BURSTS,
  isSaturatedRed,
  JUICE_PRESET_IDS,
  JUICE_PRESETS,
  type Juice,
  juiceVolume,
  type RuleId,
} from '@knockabout/model'
import { Button, Check, ChoiceField, ColourField, More, NumberField, OneOf } from '../shell/ui/index.ts'
import { type Files, SoundButton } from '../sounds/index.ts'
import { usePane } from './context.ts'

type Parts = NonNullable<Juice['parts']>
type PartName = keyof Parts
const PARTS: readonly [PartName, string][] = [
  ['shake', 'Shake'],
  ['squash', 'Squash'],
  ['flash', 'Flash'],
  ['burst', 'Burst'],
  ['sound', 'Sound'],
]
const STRENGTHS = [
  { id: '1', words: 'Faint' },
  { id: '2', words: 'Light' },
  { id: '3', words: 'Medium' },
  { id: '4', words: 'Big' },
  { id: '5', words: 'Huge' },
] as const
const WHITE = '#ffffff'

/** The sound grows with the strength, unless the maker has set a volume of their own. */
export function withStrength(juice: Juice, strength: Juice['strength']): Juice {
  const { sound } = juice.parts ?? {}
  if (!sound || sound.volume !== juiceVolume(juice.strength)) return { ...juice, strength }
  return { ...juice, strength, parts: { ...juice.parts, sound: { ...sound, volume: juiceVolume(strength) } } }
}
/** Spec 07 section 1: how an action feels, under its line. */
export function JuiceStrip({ rule, act }: { rule: RuleId; act: Action }) {
  const { desk } = usePane()
  const { juice } = act
  if (!juice) return null
  const preset = JUICE_PRESETS[juice.preset]
  const change = (next: Juice, show = true, files?: Files, merge?: string) =>
    desk.juice.set(rule, act, next, show, files, merge)
  const withPart = <K extends PartName>(name: K, value: Parts[K] | undefined): Juice => {
    const { [name]: _, ...left } = juice.parts ?? {}
    const parts: Parts = value === undefined ? left : { ...left, [name]: value }
    const { parts: __, ...rest } = juice
    return Object.keys(parts).length > 0 ? { ...rest, parts } : rest
  }
  /** What a part is when it is the preset's own. */
  const usual = {
    shake: preset.shake ?? { pixels: 4, seconds: 0.2 },
    squash: preset.squash,
    flash: { colour: WHITE, seconds: preset.flash?.seconds ?? 0.1 },
    burst: { preset: preset.burst.preset, count: preset.burst.count },
  }
  const has = (name: PartName) => {
    const own = juice.parts?.[name]
    if (own !== undefined) return own !== null
    return name === 'sound' || preset[name] !== null
  }
  const turn = (name: PartName, on: boolean) => {
    if (name === 'sound')
      return on
        ? desk.juice.setWithSound(rule, act, withPart('sound', undefined))
        : desk.juice.silence(rule, act, withPart('sound', null))
    if (!on) return change(withPart(name, null))
    change(withPart(name, preset[name] === null ? usual[name] : undefined))
  }
  const now = {
    ...usual,
    ...Object.fromEntries(Object.entries(juice.parts ?? {}).filter(([, part]) => part)),
  } as typeof usual
  const sound = juice.parts?.sound
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be laid out like this in every browser
    <div className="rb-box rb-juice" role="group" aria-label="Effect" data-focus="juice">
      <OneOf
        name="Kind of effect"
        small
        value={juice.preset}
        onChange={(next) => {
          const { parts: _, ...rest } = juice
          if (juice.parts?.sound === null) change({ ...rest, preset: next, parts: { sound: null } })
          else desk.juice.setWithSound(rule, act, { ...rest, preset: next })
        }}
        choices={JUICE_PRESET_IDS.map((id) => ({ id, words: JUICE_PRESETS[id].name }))}
      />
      <div className="rb-strength">
        <span className="quiet">Strength</span>
        <OneOf
          name="Strength"
          small
          value={String(juice.strength) as (typeof STRENGTHS)[number]['id']}
          onChange={(next) => change(withStrength(juice, Number(next) as Juice['strength']))}
          choices={STRENGTHS}
        />
      </div>
      <div className="rb-checks">
        {PARTS.map(([name, words]) => (
          <Check key={name} isSelected={has(name)} onChange={(on) => turn(name, on)}>
            {words}
          </Check>
        ))}
      </div>
      <More words="Adjust">
        <div className="rb-adjust">
          {has('shake') && (
            <>
              <NumberField
                label="Shake"
                unit="px"
                min={0}
                max={12}
                value={now.shake.pixels}
                onChange={(pixels) => change(withPart('shake', { ...now.shake, pixels }))}
              />
              <NumberField
                label="Shake for"
                unit="seconds"
                min={0}
                max={2}
                value={now.shake.seconds}
                onChange={(seconds) => change(withPart('shake', { ...now.shake, seconds }))}
              />
            </>
          )}
          {has('squash') && (
            <>
              <NumberField
                label="Squash"
                unit="%"
                min={0}
                max={90}
                value={now.squash.percent}
                onChange={(percent) => change(withPart('squash', { ...now.squash, percent }))}
              />
              <NumberField
                label="Squash for"
                unit="seconds"
                min={0}
                max={2}
                value={now.squash.seconds}
                onChange={(seconds) => change(withPart('squash', { ...now.squash, seconds }))}
              />
              <OneOf
                name="Squash goes first"
                small
                value={now.squash.first}
                onChange={(first) => change(withPart('squash', { ...now.squash, first }))}
                choices={[
                  { id: 'flat', words: 'Flat first' },
                  { id: 'tall', words: 'Tall first' },
                ]}
              />
            </>
          )}
          {has('flash') && (
            <>
              <ColourField
                label="Flash"
                value={now.flash.colour}
                // Bright red flashes are never shown, so they cannot be chosen: 07 on photosensitivity.
                onChange={(colour) => {
                  if (!isSaturatedRed(colour)) change(withPart('flash', { ...now.flash, colour }), false)
                }}
                onDone={() => desk.juice.try(rule, act)}
              />
              <NumberField
                label="Flash for"
                unit="seconds"
                min={0}
                max={1}
                value={now.flash.seconds}
                onChange={(seconds) => change(withPart('flash', { ...now.flash, seconds }))}
              />
            </>
          )}
          {has('burst') && (
            <>
              <ChoiceField
                label="Burst"
                value={now.burst.preset}
                onChange={(next) => change(withPart('burst', { ...now.burst, preset: next }))}
                choices={BURSTS.map((id) => ({ id, words: id }))}
              />
              <NumberField
                label="How many"
                min={1}
                max={200}
                value={now.burst.count}
                onChange={(count) => change(withPart('burst', { ...now.burst, count }))}
              />
            </>
          )}
          {has('sound') && (
            <>
              <SoundButton
                label="Sound"
                value={sound?.sound ?? null}
                none="Choose one"
                onChange={(asset, files, merge) => {
                  const volume = sound?.volume ?? juiceVolume(juice.strength)
                  const next = asset ? { sound: asset.id, volume } : undefined
                  // The list plays the sound by itself.
                  change(withPart('sound', next), false, files, merge)
                }}
              />
              {sound && (
                <NumberField
                  label="Volume"
                  min={0}
                  max={100}
                  value={sound.volume}
                  onChange={(volume) => change(withPart('sound', { ...sound, volume }))}
                />
              )}
            </>
          )}
        </div>
      </More>
      <div className="rb-buttons">
        <Button look="main" small onPress={() => desk.closeGap(`juice:${act.id}`)}>
          Done
        </Button>
        <Button small onPress={() => desk.juice.try(rule, act)}>
          Try it
        </Button>
        <Button small onPress={() => desk.juice.remove(rule, act)}>
          Remove
        </Button>
      </div>
    </div>
  )
}
