import type { ReactNode } from 'react'
import {
  Button as AriaButton,
  type ButtonProps as AriaButtonProps,
  ToggleButton as AriaToggle,
  ToggleButtonGroup,
  Tooltip,
  TooltipTrigger,
} from 'react-aria-components'
import { Icon, type IconName } from './icons.tsx'
import { Keys } from './keys.tsx'

type Look = 'main' | 'bad' | 'bare' | 'play'
export interface ButtonProps extends Omit<AriaButtonProps, 'className' | 'children' | 'style'> {
  children?: ReactNode
  /** `main`: the one to press. `bad`: it removes. `bare`: no outline. `play`: the Play button only. */
  look?: Look
  small?: boolean
  className?: string
}
const names = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' ')

export function Button({ look, small, className, ...rest }: ButtonProps) {
  return <AriaButton {...rest} className={names('button', look, small && 'small', className)} />
}

export interface IconButtonProps extends Omit<ButtonProps, 'children'> {
  icon: IconName
  /** Its accessible name, and its tooltip. */
  name: string
  /** Shown in the tooltip: `mod+z`. */
  keys?: string
}
export function IconButton({ icon, name, keys, look, small, className, ...rest }: IconButtonProps) {
  return (
    <Tip words={name} {...(keys ? { keys } : {})}>
      <AriaButton
        {...rest}
        aria-label={name}
        className={names('button', 'square', look, small && 'small', className)}
      >
        <Icon name={icon} />
      </AriaButton>
    </Tip>
  )
}

/** A tooltip for the one control inside it. Never the only place for something the maker must know. */
export function Tip({ words, keys, children }: { words: ReactNode; keys?: string; children: ReactNode }) {
  return (
    <TooltipTrigger delay={500} closeDelay={0}>
      {children}
      <Tooltip className="tip" offset={8}>
        {words} {keys && <Keys keys={keys} />}
      </Tooltip>
    </TooltipTrigger>
  )
}

export interface ToggleProps {
  children?: ReactNode
  /** Stands alone, with `name` as its name. */
  icon?: IconName
  name?: string
  keys?: string
  isSelected: boolean
  onChange(selected: boolean): void
  small?: boolean
  isDisabled?: boolean
}
export function Toggle({ children, icon, name, keys, small, ...rest }: ToggleProps) {
  const button = (
    <AriaToggle
      {...rest}
      {...(name ? { 'aria-label': name } : {})}
      className={names('button', icon && 'square', small && 'small')}
    >
      {icon ? <Icon name={icon} /> : children}
    </AriaToggle>
  )
  return icon && name ? (
    <Tip words={name} {...(keys ? { keys } : {})}>
      {button}
    </Tip>
  ) : (
    button
  )
}

export interface OneOfProps<T extends string> {
  /** What the choice is about. */
  name: string
  value: T
  onChange(value: NoInfer<T>): void
  choices: readonly { id: NoInfer<T>; words: string; icon?: IconName; drawing?: ReactNode; keys?: string }[]
  small?: boolean
  isDisabled?: boolean
}
/** Two to five joined buttons, one of them pressed. Arrows move between them. */
export function OneOf<T extends string>({
  name,
  value,
  onChange,
  choices,
  small,
  isDisabled,
}: OneOfProps<T>) {
  return (
    <ToggleButtonGroup
      aria-label={name}
      className="joined"
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[value]}
      isDisabled={isDisabled ?? false}
      onSelectionChange={(keys) => {
        const [next] = keys
        if (next !== undefined) onChange(next as T)
      }}
    >
      {choices.map(({ id, words, icon, drawing, keys }) => {
        const alone = icon !== undefined || drawing !== undefined
        const button = (
          <AriaToggle
            key={id}
            id={id}
            {...(alone ? { 'aria-label': words } : {})}
            className={names('button', alone && 'square', small && 'small')}
          >
            {icon ? <Icon name={icon} /> : (drawing ?? words)}
          </AriaToggle>
        )
        return alone ? (
          <Tip key={id} words={words} {...(keys ? { keys } : {})}>
            {button}
          </Tip>
        ) : (
          button
        )
      })}
    </ToggleButtonGroup>
  )
}
