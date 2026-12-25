// Double-click words on the Stage, and type. They change as they are typed, all in one undo step, so whatever ends it
// keeps them. In [ ] stands a Value, as in Details.
import { indexProject, type Scene } from '@knockabout/model'
import { type KeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useBench, useLocal, useProject, useView } from '../shell/ui/index.ts'
import { allOf, forgetWords, rememberWords, sayingIt, wordsBefore } from '../things/apart.ts'
import { changeText } from '../things/commands.ts'
import { useApart } from '../things/only-these.tsx'
import { shownWords, typedWords } from '../things/value-words.ts'
import { changeCopies } from './commands.ts'
import { placed, toPane } from './geometry.ts'
import type { Hand } from './hand.ts'
import { writing } from './writing.ts'

export function WordsBox({ hand, scene, goBack }: { hand: Hand; scene: Scene; goBack(): void }) {
  const id = useLocal(writing, (now) => now.copy)
  const copy = scene.copies.find((each) => each.id === id)
  const thing = useProject(({ project }) => project.things.find((each) => each.id === copy?.thing))
  const selection = useView((view) => view.selection)
  const isChosen = selection.kind === 'copies' && selection.ids.length === 1 && selection.ids[0] === id
  useEffect(() => {
    if (id !== null && !(copy && thing?.text && isChosen)) writing.set({ copy: null })
  }, [id, copy, thing, isChosen])
  useEffect(() => () => writing.set({ copy: null }), [])
  const chosen = selection.kind === 'copies' ? selection.ids.join() : ''
  // biome-ignore lint/correctness/useExhaustiveDependencies: another choice ends it
  useEffect(() => forgetWords, [chosen])
  if (!copy || !thing?.text || !isChosen) return null
  return <Box key={copy.id} {...{ hand, scene, copy, thing, goBack }} text={thing.text} />
}
function Box(props: {
  hand: Hand
  scene: Scene
  copy: Scene['copies'][number]
  thing: Parameters<typeof placed>[3] & {}
  text: NonNullable<(Parameters<typeof placed>[3] & {})['text']>
  goBack(): void
}) {
  const { hand, scene, copy, thing, text, goBack } = props
  const { bench, tell } = useBench()
  const apart = useApart()
  const project = useProject((now) => now.project)
  const camera = useView((view) => view.cameras[view.scene]) ?? hand.camera()
  const size = useLocal(hand.state, (now) => now.size)
  const field = useRef<HTMLTextAreaElement>(null)
  /** A Copy with words of its own changes only those. */
  const own = copy.text !== undefined
  const reading = { project, index: indexProject(project), book: 'shared', ground: 'flat' } as const
  const says = own ? copy.text : text.content
  const [typed, setTyped] = useState(() =>
    shownWords(reading, typeof says === 'object' && says !== null ? says : String(says ?? '')),
  )
  useLayoutEffect(() => {
    bench.project.seal()
    field.current?.focus({ preventScroll: true })
    field.current?.select()
    return () => bench.project.seal()
  }, [bench])
  const isChanged = useRef(false)
  const [first] = useState(() => wordsBefore(copy.id) ?? text.content)
  // What was meant for one has changed others: said when it is done, as every letter is an edit that ends a message.
  const sayWhom = () => {
    const { project: now } = bench.project.get()
    const count = own ? 1 : sayingIt(now, thing.id)
    if (!isChanged.current || count < 2) return
    const words = `${allOf(count).replace(/^./, (first) => first.toUpperCase())} have changed.`
    tell(words, {
      actions: [{ words: 'Only this one', run: () => void apart(scene.id, [copy.id], thing.id, first) }],
    })
  }
  const say = useRef(sayWhom)
  say.current = sayWhom
  useEffect(() => () => say.current(), [])
  const write = (next: string) => {
    setTyped(next)
    isChanged.current = true
    rememberWords(copy.id, text.content)
    const content = typedWords(reading, next)
    const typing = { merge: `words on the Stage ${copy.id}` }
    if (own)
      bench.project.run(
        changeCopies,
        { scene: scene.id, ids: [copy.id], what: 'words', set: { text: content } },
        typing,
      )
    else bench.project.run(changeText, { id: thing.id, set: { content } }, typing)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return
    if (event.key !== 'Escape' && (event.key !== 'Enter' || event.shiftKey)) return
    event.preventDefault()
    event.stopPropagation()
    writing.set({ copy: null })
    goBack()
  }
  const { frame } = placed(project, scene, copy, thing)
  const [a, b] = [
    toPane({ x: frame.x0, y: frame.y0 }, camera, size),
    toPane({ x: frame.x1, y: frame.y1 }, camera, size),
  ]
  const letters = Math.max(14, Math.min(72, (text.size * (copy.size ?? 100) * camera.zoom) / 100))
  const [width, height] = [Math.max(140, b.x - a.x), Math.max(letters * 1.4 + 8, b.y - a.y)]
  const middle = (a.x + b.x) / 2
  return (
    <textarea
      ref={field}
      className="words-box"
      data-own-pointer=""
      aria-label={`Words of ${thing.name}`}
      spellCheck
      value={typed}
      style={{
        left: Math.max(4, Math.min(size.width - width - 4, middle - width / 2)),
        top: Math.max(4, Math.min(size.height - height - 4, a.y)),
        ...{ width, height, fontSize: letters },
        textAlign: text.align === 'centre' ? 'center' : text.align,
      }}
      onChange={({ target }) => write(target.value)}
      onKeyDown={onKeyDown}
      onBlur={() => writing.set({ copy: null })}
    />
  )
}
