// Our ready-made pictures, to choose one. Up to sixteen are simply there. More come in their groups, with a search.
import type { SceneView } from '@knockabout/model'
import { type KeyboardEvent, useState } from 'react'
import { useFilter } from 'react-aria-components'
import { Button, Icon, Search } from '../shell/ui/index.ts'
import { type Drawing, drawingFor } from './drawings.ts'

const FEW = 16

/** The arrows go from picture to picture as they lie, over the edge of a group too. Down leads into them from the search. */
export function arrows(event: KeyboardEvent<HTMLElement>) {
  const { key, currentTarget, target } = event
  if (!key.startsWith('Arrow') || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const all = [...currentTarget.querySelectorAll<HTMLElement>('[data-picture]')]
  const at = all.indexOf(target as HTMLElement)
  // In the search, and on the list itself, the other arrows mean what they always do.
  if (at < 0 && (key !== 'ArrowDown' || !(target instanceof HTMLInputElement))) return
  const go = (to: HTMLElement | undefined) => {
    event.preventDefault()
    event.stopPropagation()
    to?.focus()
  }
  if (at < 0) return go(all[0])
  if (key === 'ArrowLeft' || key === 'ArrowRight') return go(all[at + (key === 'ArrowLeft' ? -1 : 1)])
  const here = (target as HTMLElement).getBoundingClientRect()
  const way = key === 'ArrowUp' ? -1 : 1
  const beyond = all.map((each) => ({ each, box: each.getBoundingClientRect() }))
  const rows = beyond.filter(({ box }) => (box.top - here.top) * way > here.height / 2)
  const near = Math.min(...rows.map(({ box }) => Math.abs(box.top - here.top)))
  const [next] = rows
    .filter(({ box }) => Math.abs(box.top - here.top) < near + here.height / 2)
    .sort((a, b) => Math.abs(a.box.left - here.left) - Math.abs(b.box.left - here.left))
  if (next || way > 0) return go(next?.each)
  go(currentTarget.querySelector('input') ?? undefined)
}

export function ReadyPictures(props: {
  pictures: readonly Drawing[]
  view: SceneView['kind']
  onChoose(drawing: Drawing): void
  /** Where there are more: the Shelf. */
  onMore?(typed: string): void
}) {
  const { pictures, view, onChoose, onMore } = props
  const [typed, setTyped] = useState('')
  const { contains } = useFilter({ sensitivity: 'base' })
  const isMany = pictures.length > FEW
  const found = pictures.filter(({ name, group = '', words = '' }) =>
    typed
      .trim()
      .split(/\s+/)
      .every((word) => contains(`${name} ${group} ${words}`, word)),
  )
  const groups = isMany ? [...new Set(found.map(({ group }) => group ?? 'More'))] : [null]
  const grid = (some: readonly Drawing[]) => (
    <div className="ours">
      {some.map((drawing) => {
        const { name, svg } = drawingFor(drawing, view)
        return (
          <Button key={name} look="bare" data-picture={name} onPress={() => onChoose(drawing)}>
            <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`} alt="" />
            {name}
          </Button>
        )
      })}
    </div>
  )
  if (!isMany) return grid(pictures)
  return (
    <div className="ready-pictures" onKeyDownCapture={arrows}>
      <Search
        label="Find a picture"
        value={typed}
        onChange={setTyped}
        onSubmit={() => {
          const [first] = found
          if (typed.trim() === '') return
          if (first) onChoose(first)
          else onMore?.(typed.trim())
        }}
      />
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: it scrolls, so the keys must reach it */}
      <section className="many" aria-label="Our pictures" tabIndex={0}>
        {groups.map((group) => (
          <section key={group} aria-label={group ?? ''}>
            <h4>{group}</h4>
            {grid(found.filter((each) => (each.group ?? 'More') === group))}
          </section>
        ))}
        {found.length === 0 && !onMore && (
          <p className="quiet">None of ours is called that. You can draw it.</p>
        )}
        {onMore && typed.trim() !== '' && (
          <Button onPress={() => onMore(typed.trim())}>
            <Icon name="search" /> Look for “{typed.trim()}” on the Shelf
          </Button>
        )}
      </section>
      <p className="unseen" role="status">
        {typed === '' ? '' : `${found.length} found.`}
      </p>
    </div>
  )
}
