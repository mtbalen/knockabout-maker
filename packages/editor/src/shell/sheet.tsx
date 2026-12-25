import type { ReactNode } from 'react'
import { Dialog as AriaDialog, Heading, Modal, ModalOverlay } from 'react-aria-components'
import { IconButton } from './ui/index.ts'

/** A sheet over the bench: the only third level there is. Esc closes it and focus goes back. */
export function Sheet(props: { title: string; onClose(): void; children: ReactNode; wide?: boolean }) {
  return (
    <ModalOverlay
      className="behind"
      isOpen
      isDismissable
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
    >
      <Modal className={`sheet${props.wide ? ' wide' : ''}`}>
        <AriaDialog>
          <header className="pane-head">
            <Heading slot="title" level={2}>
              {props.title}
            </Heading>
            <span className="push" />
            <IconButton icon="close" name="Close" keys="esc" look="bare" onPress={props.onClose} />
          </header>
          <div className="sheet-body">{props.children}</div>
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  )
}
