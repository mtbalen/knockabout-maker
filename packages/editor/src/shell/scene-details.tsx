import type { Scene } from '@knockabout/model'
import { useState } from 'react'
import { backdropOf } from '../shelf/commands.ts'
import { openShelf } from '../shelf/open.ts'
import { FollowsButton, fitsView, followedIn, followsNow, moveView, viewStart } from '../stage/index.ts'
import { ValueList, ValuesTitle } from '../things/index.ts'
import { changeScene } from './commands.ts'
import { GroundRow } from './ground-row.tsx'
import {
  Button,
  Check,
  ColourField,
  Icon,
  MenuButton,
  More,
  NumberField,
  Portrait,
  useBench,
  useProject,
  useView,
} from './ui/index.ts'

/** In Details, while nothing is selected. */
export function SceneDetails() {
  const { bench, tell } = useBench()
  const project = useProject((now) => now.project)
  const id = useView((view) => view.scene)
  const scene = (project.scenes.find((each) => each.id === id) ?? project.scenes[0]) as Scene
  const change = (what: string, set: Parameters<typeof changeScene.run>[1]['set'], merge?: string) => {
    const was = bench.project.get().project
    bench.project.run(changeScene, { id: scene.id, what, set }, merge ? { merge } : {})
    const words = followsNow(was, bench.project.get().project, scene.id)
    if (words) tell(words)
  }
  const [sought, setSought] = useState<string | null>(null)
  const isometric = scene.view.kind === 'isometric'
  const fades = scene.fadeFor ?? ['player']
  const named = [...project.things, ...project.groups]
  const nameOf = (each: string) =>
    each === 'player' ? 'the player' : (named.find((one) => one.id === each)?.name ?? 'something deleted')
  const setFades = (fadeFor: NonNullable<Scene['fadeFor']>) => change('fading', { fadeFor })
  const more = [{ id: 'player', name: 'the player' }, ...named].filter((each) => !fades.includes(each.id))
  return (
    <div className="columns scene">
      <section className="this">
        <h3>This scene</h3>
        <div className="grid">
          <NumberField
            label="Wide"
            value={scene.width}
            min={32}
            max={100000}
            onChange={(width) => change('size', { width: Math.round(width) })}
          />
          <NumberField
            label="High"
            value={scene.height}
            min={32}
            max={100000}
            onChange={(height) => change('size', { height: Math.round(height) })}
          />
        </div>
        <div className="stack">
          <ColourField
            label="Background"
            value={scene.background}
            onChange={(background) => {
              setSought(scene.id)
              change('background', { background }, `background ${scene.id}`)
            }}
            onDone={() => bench.project.seal()}
          />
          <GroundRow scene={scene} sought={sought === scene.id || backdropOf(project, scene) !== null} />
          <Button onPress={() => openShelf({ for: 'backdrop' })}>
            <Icon name="picture" /> Behind it: {backdropOf(project, scene)?.name ?? 'only the colour'}
          </Button>
          <Button onPress={() => openShelf({ for: 'music' })}>
            <Icon name="sound" /> Music:{' '}
            {project.assets.find((each) => each.id === scene.music)?.name ?? 'none'}
          </Button>
        </div>
      </section>
      <ViewDetails scene={scene} />
      <section>
        <h3>
          <ValuesTitle playing="The game starts with">Values of the game</ValuesTitle>
        </h3>
        <ValueList of={{ project: true }} values={project.values} saved />
      </section>
      <section>
        <h3>
          <ValuesTitle playing="This scene starts with">Values of this scene only</ValuesTitle>
        </h3>
        <ValueList of={{ scene: scene.id }} values={scene.values} none="They begin again with the scene." />
      </section>
      {isometric && (
        <section>
          <h3>Fade scenery that hides</h3>
          <div className="stack">
            {fades.length === 0 && <p className="quiet">Nothing fades.</p>}
            {fades.map((each) => {
              const thing = project.things.find((one) => one.id === each)
              return (
                <Button
                  key={each}
                  small
                  aria-label={`Take ${nameOf(each)} from the list`}
                  onPress={() => setFades(fades.filter((one) => one !== each))}
                >
                  {thing && <Portrait thing={thing} size={20} />} {nameOf(each)}{' '}
                  <span aria-hidden="true">×</span>
                </Button>
              )
            })}
            {more.length > 0 && (
              <MenuButton
                small
                label="Add to the list"
                list={more.map((each) => ({
                  id: each.id,
                  words: each.name,
                  run: () => setFades([...fades, each.id]),
                }))}
              >
                Add
              </MenuButton>
            )}
          </div>
        </section>
      )}
      <section>
        <More name="More about this scene">
          <Check
            isSelected={scene.useSharedRules}
            onChange={(useSharedRules) => change('shared rules', { useSharedRules })}
          >
            Shared rules run here too
          </Check>
        </More>
      </section>
    </div>
  )
}

/** What the player sees at the start, and what the view goes with. */
function ViewDetails({ scene }: { scene: Scene }) {
  const { bench } = useBench()
  const project = useProject((now) => now.project)
  const followed = followedIn(project, scene)
  const names = [...new Set(followed.map(({ thing }) => thing.name))]
  const { x, y } = viewStart(project, scene)
  // One that was moved off the middle by number can be moved back.
  const rests = fitsView(project, scene) && x === scene.width / 2 && y === scene.height / 2
  const move = (set: { x?: number; y?: number }) =>
    bench.project.run(moveView, { scene: scene.id, ...scene.cameraStart, ...set })
  return (
    <section className="view">
      <h3>The view</h3>
      <FollowsButton scene={scene} />
      {followed.length > 0 && !rests && (
        <p className="quiet small">
          {followed.length === 1
            ? `It starts where ${names[0]} is.`
            : `It keeps to the middle of ${followed.length} Copies.`}{' '}
          {names.join(' and ')} {names.length === 1 ? 'is' : 'are'} followed in every scene.
        </p>
      )}
      {rests && <p className="quiet small">The whole scene is seen at once, so the view rests.</p>}
      {followed.length === 0 && !rests && (
        <>
          <p className="quiet small">Its middle starts at</p>
          <div className="row">
            <NumberField label="X" value={scene.cameraStart.x} onChange={(x) => move({ x })} />
            <NumberField label="Y" value={scene.cameraStart.y} onChange={(y) => move({ y })} />
          </div>
        </>
      )}
    </section>
  )
}
