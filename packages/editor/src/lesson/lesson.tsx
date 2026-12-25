// The card of the first lesson. It dims and locks nothing, and never takes the focus.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PlayMarks } from '../rulebook/index.ts'
import { Button, IconButton, useBench, useLocal, useProject, useView } from '../shell/ui/index.ts'
import { openNewThing } from '../things/index.ts'
import { helpWith, lessonHelp } from './help.ts'
import { lesson } from './kept.ts'
import { factsOf, NEXT, type NextId, STEPS, stepOf, targetsOf, wordsOf } from './steps.ts'
import './lesson.css'

const NOD = 1200
const PATIENCE = 25_000

export function LessonCard(props: {
  playing: boolean
  marks: PlayMarks
  onShare(): void
  onOwnGame(hero: string): void
}) {
  const { session } = useBench()
  const isOpen = useLocal(lesson, (now) => now.open && now.project === session?.id)
  return isOpen ? <Card {...props} /> : null
}
function Card({ playing, marks, onShare, onOwnGame }: Parameters<typeof LessonCard>[0]) {
  const { bench, session, announce, tell, focusPane } = useBench()
  const project = useProject((now) => now.committed)
  const scene = useView((view) => view.scene)
  const drawing = useView((view) => view.selection.kind === 'look')
  const played = useLocal(lesson, (now) => now.played)
  const facts = useMemo(() => factsOf(project, scene), [project, scene])
  const now = stepOf(facts, played)
  // A step that is done is nodded at. One that is undone comes back at once.
  const [at, setAt] = useState(now)
  const shown = Math.min(at, now)
  const nods = now > at
  useEffect(() => {
    if (now === at) return
    if (now < at) return setAt(now)
    const timer = setTimeout(() => setAt(now), NOD)
    return () => clearTimeout(timer)
  }, [now, at])
  const [next, setNext] = useState<NextId | null>(null)
  const step = STEPS[shown]
  const says = useMemo(() => {
    if (step) return wordsOf(step, facts, drawing)
    if (next) return { id: next, words: NEXT[next].words }
    return { id: 'end', words: 'That is a game, and it is yours. What next?' }
  }, [step, facts, drawing, next])

  const { rule } = facts
  useEffect(() => {
    if (!rule || !playing) return
    const look = () => {
      if (marks.phase() === 'playing' && (marks.mark(rule.id)?.times ?? 0) > 0) lesson.set({ played: true })
    }
    return marks.subscribe(look)
  }, [rule, playing, marks])

  // Each new sentence is heard once.
  const heard = useRef<string | null>(null)
  useEffect(() => {
    if (nods || says.id === heard.current) return
    heard.current = says.id
    if (!says.quiet) announce(`${step ? `Lesson, ${shown + 1} of 6. ` : ''}${says.words.replaceAll('*', '')}`)
  }, [nods, says, step, shown, announce])

  const points = !playing && !nods && step !== undefined
  const targets = useMemo(() => (points && step ? targetsOf(step, facts) : []), [points, step, facts])
  const [strong, setStrong] = useState(false)
  usePointer(targets, strong)
  // Once in each step, and only if nothing happens for a while.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new step starts the wait again
  useEffect(() => {
    setStrong(false)
    let timer = 0
    const wait = () => {
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        setStrong(true)
        stop()
      }, PATIENCE)
    }
    const stop = () => {
      clearTimeout(timer)
      for (const type of ['keydown', 'pointerdown']) removeEventListener(type, wait, true)
    }
    for (const type of ['keydown', 'pointerdown']) addEventListener(type, wait, true)
    wait()
    return stop
  }, [says.id])

  const showMe = () => {
    if (!step) return
    setStrong(true)
    const { waiting, hero } = facts
    if (step === 'somebody' || step === 'catch') return waiting ? focusPane('stage') : openNewThing()
    if (step === 'walk' && hero) bench.view.set({ selection: { kind: 'things', ids: [hero.id] } })
    const { panes } = bench.view.get()
    const hidden = step === 'walk' ? 'rulebook' : step === 'play' ? null : 'stage'
    const other = step === 'walk' ? 'stage' : 'rulebook'
    if (panes === hidden || innerWidth < 1024) bench.view.set({ panes: innerWidth < 1024 ? other : 'both' })
    // Once, when it is drawn. A second focus later would take the keys away from what was begun meanwhile.
    requestAnimationFrame(() => find(targets)?.focus())
  }
  const working = useRef(false)
  const skip = useCallback(async () => {
    if (!step || !session || working.current) return
    if (step === 'play') return lesson.set({ played: true })
    working.current = true
    try {
      const help = await helpWith(step, facts, session)
      if (help) bench.project.run(lessonHelp, help)
    } catch {
      tell('That could not be done for you. Try it yourself, or try again.', { bad: true })
    } finally {
      working.current = false
    }
  }, [step, facts, session, bench, tell])

  const folds = useLocal(lesson, (kept) => kept.folded)
  return (
    <section
      className={`lesson${playing ? ' playing' : ''}${folds ? ' folded' : ''}`}
      aria-label="First lesson"
    >
      <header>
        <h2>{step ? `${shown + 1} of 6` : 'First lesson'}</h2>
        <span className="row">
          <IconButton
            icon={folds ? 'up' : 'down'}
            name={folds ? 'Unfold the lesson' : 'Fold the lesson'}
            small
            look="bare"
            aria-expanded={!folds}
            onPress={() => lesson.set({ folded: !folds })}
          />
          <IconButton
            icon="close"
            name="Leave the lesson"
            small
            look="bare"
            onPress={() => lesson.set({ open: false })}
          />
        </span>
      </header>
      {!folds && (
        <>
          {nods ? <p className="nod">Done.</p> : <Sentence words={says.words} />}
          {!step && (
            <div className="row">
              {(Object.keys(NEXT) as NextId[]).map(
                (id) =>
                  id !== next && (
                    <Button key={id} small onPress={() => setNext(id)}>
                      {NEXT[id].button}
                    </Button>
                  ),
              )}
              <Button small onPress={onShare}>
                Share it
              </Button>
              {facts.hero && (
                <Button small look="main" onPress={() => facts.hero && onOwnGame(facts.hero.id)}>
                  Start your own game
                </Button>
              )}
            </div>
          )}
          {step && !playing && (
            <div className="row">
              <Button small onPress={showMe} isDisabled={nods}>
                Show me
              </Button>
              <Button small look="bare" onPress={() => void skip()} isDisabled={nods}>
                {step === 'play' ? 'Skip this' : 'Do it for me'}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
/** What stands between stars is on a button, or to be typed as it is. */
function Sentence({ words }: { words: string }) {
  // biome-ignore lint/suspicious/noArrayIndexKey: parts of one sentence, which never change places
  return <p>{words.split('*').map((part, i) => (i % 2 === 1 ? <b key={`${i} ${part}`}>{part}</b> : part))}</p>
}

const find = (targets: readonly string[]) => {
  for (const target of targets)
    for (const each of document.querySelectorAll<HTMLElement>(target)) if (each.offsetParent) return each
  return null
}
/** A faint outline round the control that is meant, wherever it is by now. */
function usePointer(targets: readonly string[], strong: boolean) {
  useEffect(() => {
    let on: HTMLElement | null = null
    const point = () => {
      const next = find(targets)
      if (on !== next) on?.removeAttribute('data-lesson')
      on = next
      const how = strong ? 'strong' : 'faint'
      if (on && on.dataset.lesson !== how) on.dataset.lesson = how
    }
    let asked = 0
    const watch = new MutationObserver(() => {
      cancelAnimationFrame(asked)
      asked = requestAnimationFrame(point)
    })
    watch.observe(document.body, { childList: true, subtree: true })
    point()
    return () => {
      watch.disconnect()
      cancelAnimationFrame(asked)
      on?.removeAttribute('data-lesson')
    }
  }, [targets, strong])
}
