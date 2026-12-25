// Values of a Thing, a Group, a scene or the project, and where one Copy starts differently.
import { type CopyPlacement, newId, type ValueData, type ValueDef } from '@knockabout/model'
import {
  Button,
  Check,
  ChoiceField,
  DoneField,
  Icon,
  NumberField,
  PopoverButton,
  type Typing,
  useBench,
  useIsPlaying,
} from '../shell/ui/index.ts'
import { addValue, changeValue, deleteValue, setCopyValue, type ValueOwner } from './commands.ts'
import { chance, freeName } from './make.ts'

const START: Record<ValueDef['type'], ValueData> = { number: 0, text: '', yesNo: false }

function StartField(props: {
  label: string
  type: ValueDef['type']
  value: ValueData | null
  onChange(value: ValueData, typing?: Typing): void
}) {
  const { label, type, value, onChange } = props
  if (type === 'number')
    return (
      <NumberField
        label={label}
        value={value === null ? null : Number(value)}
        onChange={(n) => onChange(n)}
      />
    )
  if (type === 'yesNo')
    return (
      <Check isSelected={value === null ? null : value === true} onChange={(on) => onChange(on)}>
        {label}
      </Check>
    )
  return (
    <DoneField mayBeEmpty label={label} value={value === null ? null : String(value)} onChange={onChange} />
  )
}

/** The bar over a running game says "Score 1", and the fields under this still say 0. It adds no line, or they move. */
export function ValuesTitle({ playing, children }: { playing: string; children: string }) {
  return useIsPlaying() ? playing : children
}

/** The list, each with its start. Its name opens the rest: spec 04 section 3, "Properties". */
export function ValueList({
  of,
  values,
  saved,
  none = 'No Values yet, such as Health or Points.',
}: {
  of: ValueOwner
  values: readonly ValueDef[]
  saved?: boolean
  /** Said while there are none. */
  none?: string
}) {
  const { bench, tell } = useBench()
  const add = () => {
    const value: ValueDef = {
      ...{ id: newId('value', chance), name: freeName(values, 'Value'), type: 'number', start: 0 },
    }
    bench.project.run(addValue, { of, value })
  }
  const change = (id: string, set: Partial<Omit<ValueDef, 'id'>>, typing?: Typing) =>
    bench.project.run(changeValue, { of, id, set }, typing)
  return (
    <div className="values">
      {values.length === 0 && <p className="quiet small">{none}</p>}
      {values.map((value) => (
        <div key={value.id} className="value" data-value={value.id}>
          <StartField
            label={value.name}
            type={value.type}
            value={value.start}
            onChange={(start, typing) => change(value.id, { start }, typing)}
          />
          <PopoverButton
            label={`About ${value.name}`}
            button={
              <Button small look="bare" className="square" aria-label={`About ${value.name}`}>
                <Icon name="more" />
              </Button>
            }
          >
            {(close) => (
              <div className="stack">
                <DoneField
                  label="Name"
                  isName
                  value={value.name}
                  onChange={(name, typing) => change(value.id, { name }, typing)}
                />
                <ChoiceField
                  label="It holds"
                  value={value.type}
                  onChange={(type) => change(value.id, { type, start: START[type] })}
                  choices={[
                    { id: 'number', words: 'a number' },
                    { id: 'text', words: 'some text' },
                    { id: 'yesNo', words: 'yes or no' },
                  ]}
                />
                {saved && (
                  <Check isSelected={value.saved === true} onChange={(on) => change(value.id, { saved: on })}>
                    Kept between plays
                  </Check>
                )}
                <Button
                  small
                  look="bad"
                  onPress={() => {
                    close()
                    bench.project.run(deleteValue, { of, id: value.id })
                    tell(`${value.name} is deleted. Rules that use it are now unfinished.`, {
                      actions: [{ words: 'Undo', run: () => bench.project.undo() }],
                    })
                  }}
                >
                  Delete this Value
                </Button>
              </div>
            )}
          </PopoverButton>
        </div>
      ))}
      <Button small onPress={add}>
        <Icon name="plus" /> Value
      </Button>
    </div>
  )
}

/** How these Copies start. What differs says so, and can be put back. */
export function CopyValues(props: {
  scene: string
  copies: readonly CopyPlacement[]
  values: readonly ValueDef[]
}) {
  const { scene, copies, values } = props
  const { bench } = useBench()
  const ids = copies.map(({ id }) => id)
  const set = (value: string, start: ValueData | undefined, typing?: Typing) =>
    bench.project.run(setCopyValue, { scene, ids, value, start }, typing)
  return (
    <div className="values">
      {values.map((value) => {
        const starts = new Set(copies.map((copy) => copy.values?.[value.id] ?? value.start))
        const [only] = starts
        const changed = copies.some((copy) => copy.values && value.id in copy.values)
        return (
          <div key={value.id} className="value">
            <StartField
              label={value.name}
              type={value.type}
              value={starts.size === 1 ? (only as ValueData) : null}
              onChange={(start, typing) => set(value.id, start, typing)}
            />
            {changed && <PutBack name={value.name} onPress={() => set(value.id, undefined)} />}
          </div>
        )
      })}
    </div>
  )
}
export function PutBack({ name, onPress }: { name: string; onPress(): void }) {
  return (
    <span className="changed">
      Changed
      <Button small look="bare" className="link" onPress={onPress} aria-label={`Put ${name} back`}>
        Put back
      </Button>
    </span>
  )
}
