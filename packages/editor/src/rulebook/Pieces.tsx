import type { Id, ProjectIndex } from '@knockabout/model'
import { Fragment } from 'react'
import { Portrait } from '../shell/ui/index.ts'
import type { Piece } from './names.ts'
import type { Phrase } from './sentence.ts'

/** Words, with a portrait before each name of a Thing. */
export function Words({
  index,
  pieces,
  size = 22,
}: {
  index: ProjectIndex
  pieces: readonly Piece[]
  size?: number
}) {
  let at = 0
  return pieces.map(({ text, thing, chip }) => {
    const known = thing === undefined ? undefined : index.things.get(thing)
    const words = chip ? <span className="rb-chip">{text}</span> : text
    if (thing === undefined) return <Fragment key={at++}>{words}</Fragment>
    // The picture and the first word stay on one line.
    const [first = '', ...rest] = text.split(' ')
    return (
      <b key={at++} className="rb-thing">
        <span className="rb-stay">
          {known && <Portrait thing={known} size={size} />}
          {first}
        </span>
        {rest.length > 0 && ` ${rest.join(' ')}`}
      </b>
    )
  })
}
export const phraseClass = ({ gap, state }: Phrase): string =>
  `rb-phrase${gap === null ? ' fixed' : ''}${state ? ` ${state}` : ''}`

export type Look = 'looks' | 'changes' | 'makes' | 'removes'
/** A small sign on a portrait: arrows mean changed, a slash removed, a plus made. */
export function MarkedPortrait({ index, id, touch }: { index: ProjectIndex; id: Id; touch: Look }) {
  const thing = index.things.get(id)
  const value = index.values.get(id)?.def
  if (!thing && !value) return null
  return (
    <span className={`rb-mark ${touch}`}>
      {thing ? (
        <Portrait thing={thing} size={22} />
      ) : (
        <span className="rb-value-mark">{value?.name.slice(0, 1)}</span>
      )}
    </span>
  )
}
