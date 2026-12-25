import type { ReactNode } from 'react'
import {
  Dialog as AriaDialog,
  Menu as AriaMenu,
  DialogTrigger,
  Header,
  Heading,
  MenuItem,
  MenuSection,
  MenuTrigger,
  Modal,
  ModalOverlay,
  Popover,
  type PopoverProps,
  Separator,
} from 'react-aria-components'
import { Button, type ButtonProps } from './buttons.tsx'
import { Icon } from './icons.tsx'
import { Keys } from './keys.tsx'

export interface MenuEntry {
  id: string
  words: string
  /** For a screen reader, if the words are not enough. */
  name?: string
  keys?: string
  run(): void
  isDisabled?: boolean
  /** It removes something. */
  bad?: boolean
  /** One of a set, and the chosen one. */
  isChosen?: boolean
}
export type MenuList = readonly (MenuEntry | 'line' | { heading: string; entries: readonly MenuEntry[] })[]

/** The list alone, for a menu that opens at a point. */
export function MenuItems({ label, list, onClose }: { label: string; list: MenuList; onClose?(): void }) {
  const item = ({ id, words, name, keys, run, isDisabled, bad, isChosen }: MenuEntry) => (
    <MenuItem
      key={id}
      id={id}
      textValue={words}
      className="item"
      onAction={run}
      isDisabled={isDisabled ?? false}
      {...(name ? { 'aria-label': name } : {})}
    >
      <span className={bad ? 'bad' : ''}>{words}</span>
      {isChosen && <Icon name="tick" />}
      {isChosen && <span className="unseen">, chosen</span>}
      {keys && <Keys keys={keys} />}
    </MenuItem>
  )
  let lines = 0
  return (
    <AriaMenu className="list" aria-label={label} {...(onClose ? { onClose } : {})}>
      {list.map((entry) => {
        if (entry === 'line') return <Separator key={`line${lines++}`} />
        if (!('entries' in entry)) return item(entry)
        return (
          <MenuSection key={entry.heading}>
            <Header className="heading">{entry.heading}</Header>
            {entry.entries.map(item)}
          </MenuSection>
        )
      })}
    </AriaMenu>
  )
}

export interface MenuButtonProps extends Omit<ButtonProps, 'onPress'> {
  /** The name of the menu, and of the button if it has no words. */
  label: string
  list: MenuList
  placement?: PopoverProps['placement']
}
export function MenuButton({ label, list, placement, children, ...button }: MenuButtonProps) {
  return (
    <MenuTrigger>
      {children ? (
        <Button {...button}>
          {children}
          <Icon name="down" />
        </Button>
      ) : (
        <Button {...button} className="square" aria-label={label}>
          <Icon name="more" />
        </Button>
      )}
      <Popover className="popover" placement={placement ?? 'bottom start'}>
        <MenuItems label={label} list={list} />
      </Popover>
    </MenuTrigger>
  )
}

/** A small panel under its button. The first child is the button. */
export function PopoverButton(props: {
  button: ReactNode
  label: string
  placement?: PopoverProps['placement']
  children: ReactNode | ((close: () => void) => ReactNode)
  /** For a panel that something else opens too. */
  isOpen?: boolean
  onOpenChange?(open: boolean): void
}) {
  const { children, isOpen, onOpenChange } = props
  return (
    <DialogTrigger
      {...(isOpen === undefined ? {} : { isOpen })}
      {...(onOpenChange === undefined ? {} : { onOpenChange })}
    >
      {props.button}
      <Popover className="popover" placement={props.placement ?? 'bottom start'}>
        <AriaDialog aria-label={props.label}>
          {({ close }) => (
            <div className="inside">{typeof children === 'function' ? children(close) : children}</div>
          )}
        </AriaDialog>
      </Popover>
    </DialogTrigger>
  )
}

/** A question that must be answered first. Focus stays inside, Esc closes it, and focus goes back. */
export function Dialog(props: {
  title: string
  isOpen: boolean
  onClose(): void
  children: ReactNode
  /** Buttons, the usual answer first. */
  actions?: ReactNode
  role?: 'dialog' | 'alertdialog'
}) {
  const { title, isOpen, onClose, children, actions, role = 'dialog' } = props
  return (
    <ModalOverlay
      className="behind"
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      isDismissable={role === 'dialog'}
    >
      <Modal>
        <AriaDialog className="dialog" role={role}>
          <Heading slot="title" level={2}>
            {title}
          </Heading>
          {children}
          {actions && <div className="actions">{actions}</div>}
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  )
}
