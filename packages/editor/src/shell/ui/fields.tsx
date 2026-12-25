import { type ReactNode, useId, useRef, useState } from 'react'
import {
  Checkbox as AriaCheckbox,
  NumberField as AriaNumber,
  Select as AriaSelect,
  TextField as AriaText,
  Button,
  Group,
  Input,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  SearchField,
  SelectValue,
  TextArea,
} from 'react-aria-components'
import { useBench } from './bench.tsx'
import { IconButton } from './buttons.tsx'
import { Icon } from './icons.tsx'

interface Common {
  label: string
  /** The label is for screen readers only. */
  unseenLabel?: boolean
  /** The label stands above the field. */
  above?: boolean
  isDisabled?: boolean
}
const box = (kind: string, above?: boolean) => `field ${kind}${above ? ' above' : ''}`

export interface TextFieldProps extends Common {
  /** Null: the selected ones differ, and it reads "Mixed". */
  value: string | null
  /** At each letter. Give the edit a `merge` key. */
  onChange(value: string): void
  /** Focus has left, or Enter was pressed. Call `project.seal()`. */
  onDone?(): void
  placeholder?: string
  lines?: number
  autoFocus?: boolean
  maxLength?: number
  /** For names: the first click takes all of it, as in a number, so that typing replaces "My drawing". */
  isName?: boolean
}
export function TextField(props: TextFieldProps) {
  const { label, unseenLabel, above, value, onChange, onDone, placeholder, lines, isName, ...rest } = props
  const takeAll = useTakeAll()
  const hint = value === null ? 'Mixed' : placeholder
  const field = { className: 'input', ...(hint ? { placeholder: hint } : {}) }
  return (
    <AriaText
      {...rest}
      className={box('text', above)}
      value={value ?? ''}
      onChange={onChange}
      onBlur={() => onDone?.()}
      {...(unseenLabel ? { 'aria-label': label } : {})}
    >
      {!unseenLabel && <Label>{label}</Label>}
      {lines ? (
        <TextArea {...field} rows={lines} />
      ) : (
        <Input
          {...field}
          {...(isName ? takeAll : {})}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) onDone?.()
          }}
        />
      )}
    </AriaText>
  )
}

/** What to hand to `project.run` with each letter, so that they are one step. */
export type Typing = { merge: string }
/**
 * Text of the project. Every letter changes it, so that autosave has them all, and all of them are one step in Undo.
 * Enter or leaving ends that step, and Esc takes it back. Unless `mayBeEmpty`, an empty one goes back to what it was.
 */
export function DoneField(
  props: Omit<TextFieldProps, 'onDone' | 'onChange'> & {
    mayBeEmpty?: boolean
    onChange(value: string, typing: Typing): void
  },
) {
  const { value, onChange, mayBeEmpty = false, ...rest } = props
  const { project } = useBench().bench
  const merge = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const typing = useRef<{ from: object; last: string } | null>(null)
  const type = (text: string) => {
    if (!typing.current) {
      project.seal()
      typing.current = { from: project.get().project, last: text }
    }
    typing.current.last = text
    setDraft(text)
    if (mayBeEmpty) onChange(text, { merge })
    else if (text.trim()) onChange(text.trim(), { merge })
  }
  const end = (keep: boolean) => {
    const now = typing.current
    if (!now) return
    typing.current = null
    setDraft(null)
    if (!keep && project.get().project !== now.from) project.undo()
    project.seal()
  }
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: it only hears the field's own Esc
    <div
      className="done-field"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !typing.current) return
        event.stopPropagation()
        end(false)
      }}
    >
      <TextField
        {...rest}
        value={draft ?? value}
        onChange={type}
        onDone={() => end(mayBeEmpty || Boolean(typing.current?.last.trim()))}
      />
    </div>
  )
}

export interface NumberFieldProps extends Common {
  /** Null: the selected ones differ, and it reads "Mixed". */
  value: number | null
  /** When it is finished: on Enter, on leaving, or at each press of an arrow (1, or `big` with Shift). */
  onChange(value: number): void
  min?: number
  max?: number
  big?: number
  /** After the field: `px/s`. It is part of the name that is read out. */
  unit?: string
  autoFocus?: boolean
}
/** The first click into a number takes all of it, so that typing replaces it. The next one places the cursor. */
function useTakeAll() {
  const isFirst = useRef(false)
  /** Enter has finished it, so a click begins anew. */
  const isDone = useRef(false)
  return {
    onPointerDown({ currentTarget }: { currentTarget: HTMLInputElement }) {
      isFirst.current = isDone.current || document.activeElement !== currentTarget
      isDone.current = false
    },
    onKeyUp({ key }: { key: string }) {
      isDone.current = key === 'Enter'
    },
    onClick({ currentTarget }: { currentTarget: HTMLInputElement }) {
      // Whoever has pulled over a part of it wants that part.
      const isPulled = currentTarget.selectionStart !== currentTarget.selectionEnd
      if (isFirst.current && !isPulled) currentTarget.select()
      isFirst.current = false
    },
  }
}
const PLAIN: Intl.NumberFormatOptions = { useGrouping: false, maximumFractionDigits: 3 }
export function NumberField(props: NumberFieldProps) {
  const { label, unseenLabel, above, value, onChange, min, max, big = 10, unit, ...rest } = props
  const takeAll = useTakeAll()
  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n))
  return (
    <AriaNumber
      {...rest}
      className={box('number', above)}
      value={value ?? Number.NaN}
      onChange={(next) => {
        if (!Number.isNaN(next) && next !== value) onChange(next)
      }}
      formatOptions={PLAIN}
      isWheelDisabled
      {...(min === undefined ? {} : { minValue: min })}
      {...(max === undefined ? {} : { maxValue: max })}
      {...(unseenLabel ? { 'aria-label': unit ? `${label} (${unit})` : label } : {})}
    >
      {!unseenLabel && (
        <Label>
          {label}
          {unit && <span className="unseen"> ({unit})</span>}
        </Label>
      )}
      <Input
        className="input"
        {...(value === null ? { placeholder: 'Mixed' } : {})}
        {...takeAll}
        onKeyDownCapture={(event) => {
          const way = event.key === 'ArrowUp' ? 1 : event.key === 'ArrowDown' ? -1 : 0
          if (!way || !event.shiftKey || value === null) return
          event.preventDefault()
          event.stopPropagation()
          onChange(clamp(value + way * big))
        }}
      />
      {unit && (
        <span className="unit" aria-hidden="true">
          {unit}
        </span>
      )}
    </AriaNumber>
  )
}

export interface Choice<T extends string> {
  id: T
  words: string
  isDisabled?: boolean
}
export interface ChoiceFieldProps<T extends string> extends Common {
  /** Null: the selected ones differ, or nothing is chosen. */
  value: T | null
  onChange(value: NoInfer<T>): void
  choices: readonly Choice<NoInfer<T>>[]
  placeholder?: string
}
/** One of a list. For two to five short words, OneOf is quicker. For a long list with search, use React Aria's ComboBox. */
export function ChoiceField<T extends string>(props: ChoiceFieldProps<T>) {
  const { label, unseenLabel, above, value, onChange, choices, placeholder = 'Mixed', ...rest } = props
  return (
    <AriaSelect
      {...rest}
      className={box('one', above)}
      value={value}
      onChange={(next) => {
        if (next !== null && next !== value) onChange(next as T)
      }}
      placeholder={placeholder}
      {...(unseenLabel ? { 'aria-label': label } : {})}
    >
      {!unseenLabel && <Label>{label}</Label>}
      <Button className="choice">
        <SelectValue />
        <Icon name="down" />
      </Button>
      <Popover className="popover">
        <ListBox className="list" items={choices}>
          {({ id, words, isDisabled }) => (
            <ListBoxItem id={id} textValue={words} className="item" isDisabled={isDisabled ?? false}>
              {words}
            </ListBoxItem>
          )}
        </ListBox>
      </Popover>
    </AriaSelect>
  )
}

export interface CheckProps {
  children: ReactNode
  /** Null: the selected ones differ. */
  isSelected: boolean | null
  onChange(selected: boolean): void
  isDisabled?: boolean
  /** Its name, if the words beside it are not enough. */
  name?: string
}
export function Check({ children, isSelected, onChange, isDisabled, name }: CheckProps) {
  return (
    <AriaCheckbox
      className="check"
      isSelected={isSelected ?? false}
      isIndeterminate={isSelected === null}
      onChange={onChange}
      isDisabled={isDisabled ?? false}
      {...(name ? { 'aria-label': name } : {})}
    >
      <span className="box">
        <Icon name={isSelected === null ? 'minus' : 'tick'} />
      </span>
      {children}
    </AriaCheckbox>
  )
}

export function Search(props: {
  label: string
  value: string
  onChange(value: string): void
  placeholder?: string
  autoFocus?: boolean
  /** Enter. */
  onSubmit?(value: string): void
}) {
  const { label, placeholder, ...rest } = props
  return (
    <SearchField {...rest} className="field search" aria-label={label}>
      <Input className="input" placeholder={placeholder ?? label} />
      <IconButton icon="close" name="Clear" look="bare" small className="clear" />
    </SearchField>
  )
}

/** The browser's own colour picker, and the code beside it for typing. */
export function ColourField(props: {
  label: string
  value: string | null
  onChange(value: string): void
  onDone?(): void
}) {
  const { label, value, onChange, onDone } = props
  const id = useId()
  const [typed, setTyped] = useState<string | null>(null)
  return (
    <Group className="colour" aria-label={label}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="color"
        value={value ?? '#808080'}
        onChange={(event) => onChange(event.target.value)}
        onBlur={() => onDone?.()}
      />
      <span className="field number">
        <input
          className="input"
          aria-label={`${label}, as a code`}
          value={typed ?? value ?? ''}
          placeholder="Mixed"
          onChange={({ target }) => {
            setTyped(target.value)
            const code = target.value.trim().replace(/^#?/, '#').toLowerCase()
            if (/^#[0-9a-f]{6}$/.test(code)) onChange(code)
          }}
          onBlur={() => {
            setTyped(null)
            onDone?.()
          }}
        />
      </span>
    </Group>
  )
}
