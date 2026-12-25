import { type ReactNode, useSyncExternalStore } from 'react'
import { Button as AriaButton, Disclosure, DisclosurePanel, Heading } from 'react-aria-components'
import { useBench, useProject } from './bench.tsx'
import { Button } from './buttons.tsx'
import { Icon } from './icons.tsx'
import type { PortraitOf } from './pictures.ts'

/** A Thing's picture. It is decoration: always put the name beside it, or in the name of the control. */
export function Portrait({ thing, size = 24 }: { thing: PortraitOf; size?: number }) {
  const { pictures, bench } = useBench()
  const hard = useProject(({ project }) => project.picture === 'pixel')
  const look = thing.looks[0]
  const url = useSyncExternalStore(pictures.subscribe, () =>
    look ? pictures.portrait(bench.project.get().project, look) : null,
  )
  const plain = thing.kind === 'picture' ? null : <Icon name={thing.kind} />
  return (
    <span
      className={`portrait${hard ? ' hard' : ''}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {url ? (
        <img src={url} alt="" draggable={false} />
      ) : (
        (plain ?? <span className="empty">{[...thing.name][0] ?? '?'}</span>)
      )}
    </span>
  )
}

/** The blue or orange tape at the start of a line. */
export function Tape({ side }: { side: 'when' | 'do' }) {
  return <span className={`tape ${side}`}>{side === 'when' ? 'When' : 'Do'}</span>
}

/** A message in the page, not a dialog. Say what happened, where the work stands, and what to do. */
export function Strip(props: {
  children: ReactNode
  bad?: boolean
  actions?: readonly { words: string; run(): void }[]
  onClose?(): void
}) {
  return (
    <div className={`strip${props.bad ? ' bad' : ''}`}>
      <p>{props.children}</p>
      {props.actions?.map(({ words, run }, i) => (
        <Button key={words} small onPress={run} {...(i === 0 ? { look: 'main' as const } : {})}>
          {words}
        </Button>
      ))}
      {props.onClose && (
        <Button small look="bare" onPress={props.onClose} aria-label="Close this message">
          <Icon name="close" />
        </Button>
      )}
    </div>
  )
}

/** Rarer settings, folded away. */
export function More({
  children,
  words = 'More',
  name,
}: {
  children: ReactNode
  words?: string
  name?: string
}) {
  return (
    <Disclosure className="more">
      <Heading className="more-head">
        <AriaButton slot="trigger" {...(name ? { 'aria-label': name } : {})}>
          {words} <Icon name="down" />
        </AriaButton>
      </Heading>
      <DisclosurePanel>{children}</DisclosurePanel>
    </Disclosure>
  )
}
