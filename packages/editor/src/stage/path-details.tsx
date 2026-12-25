// A Copy's path in Details: how it goes, and every point as a row that keys can add, move and delete. Spec 04 section 3.3.
import type { CopyPlacement, Thing } from '@knockabout/model'
import { newId } from '@knockabout/model'
import { type KeyboardEvent, useEffect, useMemo, useRef } from 'react'
import {
  Button,
  Check,
  ChoiceField,
  countOf,
  DoneField,
  Icon,
  More,
  NumberField,
  useBench,
  useLocal,
  useProject,
  useView,
} from '../shell/ui/index.ts'
import { chance, freeName } from '../things/make.ts'
import { type AtEnd, crossings, fromWords, otherMovers, walkersOf, wayOf } from './path.ts'
import { changeWalk, drawPath, namePath, usePath } from './path-commands.ts'
import { ghostSteps, isStill } from './path-marks.tsx'
import { createPaths, isShown, pathing } from './paths.ts'
import { tools } from './tools.ts'
import { shortNumber } from './words.ts'

function usePaths() {
  const { bench, announce, tell } = useBench()
  return useMemo(() => createPaths({ bench, tools, announce, tell, random: chance }), [bench, announce, tell])
}

/** For a Copy that follows no path yet. */
export function PathOffer({ thing, copy }: { thing: Thing; copy: CopyPlacement }) {
  const paths = usePaths()
  const project = useProject((now) => now.project)
  const drawing = useLocal(pathing, (now) => now.drawing === copy.id)
  if (drawing || wayOf(project, thing, copy)?.on) return null
  return (
    <div className="path-offer">
      <Button small onPress={() => paths.start()}>
        <Icon name="brush" /> Draw a path
      </Button>
    </div>
  )
}

export function PathDetails() {
  const paths = usePaths()
  const { bench } = useBench()
  const project = useProject((now) => now.project)
  useView((view) => view.selection)
  const now = useLocal(pathing, (all) => all)
  const walker = paths.walker()
  const drawing = walker !== null && now.drawing === walker.copy.id
  const list = useRef<HTMLDivElement>(null)
  // By keyboard one goes on in the list. A click on the Stage takes the focus there, as ever.
  useEffect(() => {
    if (drawing) list.current?.focus({ preventScroll: true })
  }, [drawing])
  const { point } = now
  useEffect(() => {
    // Those who use the keys see where they are. By mouse, what one looks at is the Stage.
    if (point !== null && list.current?.matches(':focus-visible'))
      list.current.children[point]?.scrollIntoView({ block: 'nearest' })
  }, [point])
  const way = walker?.way
  const crossed = useMemo(
    () =>
      walker && way?.path && way.on
        ? crossings(project, walker.scene, walker.it, way.path.points, way.atEnd)
        : [],
    [project, walker, way],
  )
  if (!walker || !(drawing || way?.on)) return null
  const { scene, copy, thing, name, points } = walker
  const at = { scene: scene.id, copy: copy.id }
  const path = way?.on ? way.path : null
  const shared = path ? walkersOf(project, path).length : 0
  const change = (key: string, value: string | number | boolean, what: string) =>
    bench.project.run(changeWalk, { ...at, key, value, what })
  const chosen = now.point === null ? null : Math.min(now.point, points.length - 1)
  const p = chosen === null ? null : points[chosen]
  const row = (i: number) => `path-point-${i}`
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const ways = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as const
    const arrow = ways[event.key as keyof typeof ways]
    const i = chosen ?? 0
    if (arrow && now.lifted) paths.nudge(arrow, event.shiftKey)
    else if (arrow === 'up' || arrow === 'down')
      paths.choose(chosen === null ? 0 : i + (arrow === 'up' ? -1 : 1))
    else if (event.key === 'Home') paths.choose(0)
    else if (event.key === 'End') paths.choose(points.length - 1)
    else if (event.key === 'Enter') {
      if (chosen === null) paths.choose(0)
      else paths.lift()
    } else if (event.key === 'n' || event.key === 'N') paths.add(chosen ?? points.length - 1)
    else if (event.key === 'Delete' || event.key === 'Backspace') paths.remove(i)
    else if (event.key === 'Escape') {
      if (!paths.letGo() && !paths.finish()) return
    } else return
    event.preventDefault()
    event.stopPropagation()
  }
  const everyone = way && !way.own && path
  return (
    <section className="path">
      <h3>
        Its path{' '}
        {everyone && shared > 1 && <span className="quiet small">Every {thing.name} goes this way</span>}
      </h3>
      {points.length < 2 && <p className="note">Add a point, or {name} will stay still.</p>}
      <div className="row">
        {drawing ? (
          <Button small look="main" onPress={() => paths.finish()}>
            Done
          </Button>
        ) : (
          <Button small onPress={() => paths.start()}>
            <Icon name="brush" /> {points.length > 1 ? 'Add points' : 'Draw a path'}
          </Button>
        )}
        {path && points.length > 1 && <Shown />}
      </div>
      {way && path && (
        <>
          <div className="row">
            <NumberField
              label="Speed"
              unit="px/s"
              min={0}
              value={way.speed}
              onChange={(speed) => change('speed', speed, 'the speed')}
            />
            <ChoiceField
              label="At the end"
              value={way.atEnd}
              onChange={(end: AtEnd) => change('atEnd', end, 'the end of the path')}
              choices={[
                { id: 'backAndForth', words: 'back and forth' },
                { id: 'loop', words: 'round again' },
                { id: 'stop', words: 'stop' },
              ]}
            />
          </div>
          {crossed.map(({ leg, to, what }) => (
            <p key={leg} className="quiet small">
              {name} will pass through {what} between points {leg} and {to}.
            </p>
          ))}
          {shared > 1 && (
            <div className="row">
              <span className="quiet small">{countOf(shared, thing)} use this path.</span>
              <Button
                small
                onPress={() =>
                  bench.project.run(drawPath, {
                    ...at,
                    own: true,
                    path: {
                      id: newId('path', chance),
                      name: freeName(project.paths, `Path of ${name}`),
                      points: path.points,
                    },
                  })
                }
              >
                Give this one its own
              </Button>
            </div>
          )}
        </>
      )}
      <div
        ref={list}
        className="points"
        role="listbox"
        tabIndex={0}
        aria-label={`Points of the path of ${name}`}
        aria-describedby="path-keys"
        {...(chosen === null ? {} : { 'aria-activedescendant': row(chosen) })}
        onKeyDown={onKeyDown}
        // What was picked up is put down where it is.
        onBlur={() => now.lifted && paths.lift()}
      >
        {points.map((point, i) => (
          // biome-ignore lint/a11y/useKeyWithClickEvents: the list has the keys
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: a point is known by its number
            key={i}
            id={row(i)}
            role="option"
            aria-selected={chosen === i}
            tabIndex={-1}
            className={chosen === i && now.lifted ? 'lifted' : ''}
            onClick={() => {
              paths.choose(i)
              list.current?.focus({ preventScroll: true })
            }}
          >
            <b>{i + 1}</b> {i === 0 ? 'Start' : fromWords(scene, points[i - 1] ?? point, point)}
          </div>
        ))}
      </div>
      <p id="path-keys" className="unseen">
        Up and Down choose a point. N adds one after it. Delete removes it. Enter picks it up, the arrows move
        it, and Enter puts it down.
      </p>
      {chosen !== null && chosen > 0 && p && (
        <div className="row">
          <NumberField
            label={`X of point ${chosen + 1}`}
            value={Number(shortNumber(copy.x + p.x))}
            onChange={(x) => paths.set(chosen, { x })}
          />
          <NumberField
            label="Y"
            value={Number(shortNumber(copy.y + p.y))}
            onChange={(y) => paths.set(chosen, { y })}
          />
        </div>
      )}
      {way?.on && (path || project.paths.length > 0) && (
        <More name="More about its path">
          <div className="stack">
            {way && path && (
              <>
                <NumberField
                  label="Waits at each point"
                  unit="s"
                  min={0}
                  value={way.wait}
                  onChange={(wait) => change('wait', wait, 'the waiting')}
                />
                <NumberField
                  label="Starts part-way"
                  unit="%"
                  min={0}
                  max={100}
                  value={way.startPosition}
                  onChange={(start) => change('startPosition', start, 'the start on the path')}
                />
                <Check
                  isSelected={way.ease}
                  onChange={(ease) => change('ease', ease, 'starting and stopping')}
                >
                  Starts and stops gently
                </Check>
                <DoneField
                  label="Name of the path"
                  isName
                  value={path.name}
                  onChange={(words, typing) =>
                    bench.project.run(namePath, { ...at, path: path.id, name: words }, typing)
                  }
                />
              </>
            )}
            <ChoiceField
              label="Path"
              value={path?.id ?? null}
              placeholder="None"
              onChange={(id: string) => bench.project.run(usePath, { ...at, path: id })}
              choices={project.paths.map(({ id, name: words }) => ({ id, words }))}
            />
            {path && (
              <Button
                small
                onPress={() => {
                  paths.finish()
                  bench.project.run(usePath, { ...at, path: '' })
                }}
              >
                Take the path off
              </Button>
            )}
          </div>
        </More>
      )}
      {otherOnes(thing) && crossed.length > 0 && (
        <p className="quiet small">
          After moving in another way, it goes straight back to its path, through walls too.
        </p>
      )}
    </section>
  )
}
const otherOnes = (thing: Thing) =>
  otherMovers({ ...thing, traits: thing.traits.map((trait) => ({ ...trait, on: true })) }).length > 0

/** The ghost on the Stage, for as long as it is wanted. With less motion set, it goes from point to point. */
function Shown() {
  const shown = useLocal(pathing, (now) => isShown(now, isStill()))
  if (shown && isStill())
    return (
      <Button small onPress={() => ghostSteps.next()}>
        Next point
      </Button>
    )
  return (
    <Button small onPress={() => pathing.set({ shown: !shown })}>
      {shown ? 'Stop' : 'Show me'}
    </Button>
  )
}
