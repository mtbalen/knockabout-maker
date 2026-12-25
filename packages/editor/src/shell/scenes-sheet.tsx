// The scenes as cards: add, rename, reorder, choose the first, change the view. Spec 04 section 3.1.
import type { ProjectDoc, Scene, SceneView } from '@knockabout/model'
import { type ReactNode, useEffect, useState } from 'react'
import { isGround } from '../stage/geometry.ts'
import { followsNow } from '../stage/steered.ts'
import { freeName, standInTiles } from '../things/index.ts'
import { addScene, changeScene, changeView, deleteScene, moveScene, setFirstScene } from './commands.ts'
import { drawScenes } from './cover.ts'
import { Sheet } from './sheet.tsx'
import { newScene } from './starters.ts'
import { Button, Dialog, DoneField, IconButton, useBench, useProject, useView } from './ui/index.ts'

type Kind = 'side-on' | 'from above' | 'isometric'
const SKETCH: Record<Kind, ReactNode> = {
  'side-on': (
    <>
      <path d="M4 60h112M66 40h34" strokeWidth="5" />
      <path className="moving hop" d="M26 40h14v18H26Z" fill="var(--court-2)" stroke="none" />
    </>
  ),
  'from above': (
    <>
      <path d="M8 8h104v56H8ZM8 38h28M84 64V42h28" strokeWidth="4" />
      <circle className="moving walk" cx="54" cy="28" r="8" fill="var(--court-1)" stroke="none" />
    </>
  ),
  isometric: (
    <>
      <path d="M60 12 112 38 60 64 8 38Z" />
      <path className="moving hop" d="M60 18l16 8v16l-16 8-16-8V26Z" fill="var(--court-3)" stroke="none" />
    </>
  ),
}
export const Sketch = ({ kind }: { kind: Kind }) => (
  <svg className="sketch" viewBox="0 0 120 72" aria-hidden="true">
    {SKETCH[kind]}
  </svg>
)
/** A side-on scene is a flat one where something falls or stands on ledges. */
const looksSideOn = (scene: Scene, falling: ReadonlySet<string>) =>
  scene.view.kind === 'flat' && scene.copies.some(({ thing }) => falling.has(thing))

/** Addresses of small pictures of the scenes. They come one by one, and a sketch stands in until then. */
function useScenePictures(project: ProjectDoc): ReadonlyMap<string, string> {
  const { pictures } = useBench()
  const [urls, setUrls] = useState<ReadonlyMap<string, string>>(new Map())
  useEffect(() => {
    let here = true
    const made: string[] = []
    // After the sheet itself is on the screen, and not for every letter of a new name.
    const timer = setTimeout(() => {
      const ids = project.scenes.map(({ id }) => id)
      drawScenes(project, ids, pictures.blob, (id, picture) => {
        if (!here) return false
        const url = URL.createObjectURL(new Blob([picture], { type: 'image/png' }))
        made.push(url)
        setUrls((before) => new Map(before).set(id, url))
        return true
      }).catch((fault) => console.warn('The scenes could not be drawn.', fault))
    }, 100)
    return () => {
      here = false
      clearTimeout(timer)
      for (const url of made) URL.revokeObjectURL(url)
    }
  }, [project, pictures])
  return urls
}

export function ScenesSheet({ onClose }: { onClose(): void }) {
  const { bench, tell, announce, session } = useBench()
  const project = useProject((now) => now.project)
  const now = useView((view) => view.scene)
  const urls = useScenePictures(project)
  const [changing, setChanging] = useState<Scene | null>(null)
  const falling = new Set(
    project.things
      .filter(({ traits }) => traits.some(({ type }) => type === 'platformWalker'))
      .map(({ id }) => id),
  )
  const go = (id: string) => bench.view.set({ scene: id, selection: { kind: 'nothing' }, layer: null })
  const add = (kind: Kind) => {
    const { scenes, viewSize } = project
    const scene = newScene(
      freeName(scenes, `Scene ${scenes.length + 1}`),
      kind === 'isometric' ? kind : 'flat',
      viewSize,
    )
    bench.project.run(addScene, { scene, after: now })
    go(scene.id)
    onClose()
  }
  const move = (scene: Scene, to: number) => {
    bench.project.run(moveScene, { id: scene.id, to })
    announce(`${scene.name} is now ${to + 1} of ${project.scenes.length}`)
  }
  const applyView = async (scene: Scene) => {
    setChanging(null)
    const view: SceneView = { ...scene.view, kind: scene.view.kind === 'flat' ? 'isometric' : 'flat' }
    const used = new Set(scene.layers.filter(isGround).flatMap(({ tiles }) => tiles?.tileset ?? []))
    const swap = []
    try {
      for (const old of project.tilesets.filter(({ id }) => used.has(id))) {
        if (!session) break
        const { tileset, asset } = await standInTiles(old, view, session, project.assets)
        swap.push({ from: old.id, to: tileset, asset })
      }
    } catch {
      return tell('The new tiles could not be drawn, so nothing has changed. Try again.')
    }
    const was = bench.project.get().project
    bench.project.run(changeView, { id: scene.id, view, swap })
    const follows = followsNow(was, bench.project.get().project, scene.id)
    tell(`${scene.name} is now ${view.kind}.${follows ? ` ${follows}` : ''}`, {
      actions: [{ words: 'Undo', run: () => bench.project.undo() }],
    })
  }
  return (
    <Sheet title="Scenes" onClose={onClose} wide>
      <ul className="scenes">
        {project.scenes.map((scene, i) => {
          const kind: Kind =
            scene.view.kind === 'isometric'
              ? 'isometric'
              : looksSideOn(scene, falling)
                ? 'side-on'
                : 'from above'
          const isFirst = scene.id === project.firstScene
          return (
            <li key={scene.id} className={scene.id === now ? 'current' : ''}>
              <span className="picture" style={{ background: scene.background }} aria-hidden="true">
                {urls.has(scene.id) ? <img src={urls.get(scene.id)} alt="" /> : <Sketch kind={kind} />}
              </span>
              <div className="stack">
                <DoneField
                  label={`Name of scene ${i + 1}`}
                  unseenLabel
                  isName
                  value={scene.name}
                  onChange={(name, typing) =>
                    bench.project.run(changeScene, { id: scene.id, what: 'name', set: { name } }, typing)
                  }
                />
                <p className="quiet small">
                  {scene.view.kind === 'isometric' ? 'Isometric' : 'Flat'}, {scene.width} × {scene.height},{' '}
                  {scene.copies.length} {scene.copies.length === 1 ? 'Copy' : 'Copies'}
                  {isFirst && <strong>. The game starts here</strong>}
                </p>
                <div className="row">
                  <Button
                    small
                    look="main"
                    aria-label={`Open ${scene.name}`}
                    onPress={() => {
                      go(scene.id)
                      onClose()
                    }}
                  >
                    Open
                  </Button>
                  <Button
                    small
                    aria-label={`Change view of ${scene.name}`}
                    onPress={() => setChanging(scene)}
                  >
                    Change view…
                  </Button>
                  {!isFirst && (
                    <Button
                      small
                      aria-label={`Start with ${scene.name}`}
                      onPress={() => bench.project.run(setFirstScene, { id: scene.id })}
                    >
                      Start here
                    </Button>
                  )}
                  <IconButton
                    small
                    look="bare"
                    icon="up"
                    name={`Move ${scene.name} earlier`}
                    isDisabled={i === 0}
                    onPress={() => move(scene, i - 1)}
                  />
                  <IconButton
                    small
                    look="bare"
                    icon="down"
                    name={`Move ${scene.name} later`}
                    isDisabled={i === project.scenes.length - 1}
                    onPress={() => move(scene, i + 1)}
                  />
                  <Button
                    small
                    look="bad"
                    isDisabled={project.scenes.length === 1}
                    aria-label={`Delete ${scene.name}`}
                    onPress={() => {
                      bench.project.run(deleteScene, { id: scene.id })
                      tell(`${scene.name} is deleted, with its Copies and rules.`, {
                        actions: [{ words: 'Undo', run: () => bench.project.undo() }],
                      })
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            </li>
          )
        })}
      </ul>
      <h3>New scene</h3>
      <div className="kinds">
        {(['side-on', 'from above', 'isometric'] as const).map((kind) => (
          <Button key={kind} onPress={() => add(kind)}>
            <Sketch kind={kind} />
            {{ 'side-on': 'Side-on', 'from above': 'From above', isometric: 'Isometric' }[kind]}
          </Button>
        ))}
      </div>
      {changing && (
        <ChangeView
          scene={changing}
          isSideOn={looksSideOn(changing, falling)}
          onClose={() => setChanging(null)}
          onChange={() => void applyView(changing)}
        />
      )}
    </Sheet>
  )
}

/** Before and after, and what will differ. Nothing is thrown away. */
function ChangeView(props: { scene: Scene; isSideOn: boolean; onClose(): void; onChange(): void }) {
  const { scene, isSideOn, onClose, onChange } = props
  const project = useProject((now) => now.project)
  const toFlat = scene.view.kind === 'isometric'
  const here = new Set(scene.copies.map(({ thing }) => thing))
  const rests = project.things.filter(
    ({ id, traits }) =>
      here.has(id) && traits.some(({ type }) => type === 'platformWalker' || type === 'oneWayLedge'),
  )
  const raised = scene.copies.filter(({ height = 0 }) => height > 0).length
  const { width } = scene.view.tile
  const before: Kind = toFlat ? 'isometric' : isSideOn ? 'side-on' : 'from above'
  return (
    <Dialog
      title={`Change the view of ${scene.name}`}
      isOpen
      onClose={onClose}
      actions={
        <>
          <Button look="main" onPress={onChange}>
            Make it {toFlat ? 'flat' : 'isometric'}
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="before-after">
        <figure>
          <Sketch kind={before} />
          <figcaption>Now</figcaption>
        </figure>
        <figure>
          <Sketch kind={toFlat ? 'from above' : 'isometric'} />
          <figcaption>After</figcaption>
        </figure>
      </div>
      <ul>
        <li>Places, sizes on the ground and rules stay as they are.</li>
        {!toFlat && (
          <li>
            A {width} px square becomes a diamond of {width * 2} × {width}.
          </li>
        )}
        {scene.layers.some(({ tiles }) => tiles) && (
          <li>
            Your tiles are shown as plain coloured shapes, still Solid or open, until you choose others.
          </li>
        )}
        {!toFlat && rests.length > 0 && (
          <li>
            {rests.map(({ name }) => name).join(', ')}: Platform Walker and One-way Ledge rest in this scene.
            They stay for flat scenes.
          </li>
        )}
        {!toFlat && isSideOn && <li>Its floor will become a line of tiles seen from above.</li>}
        {toFlat && raised > 0 && (
          <li>
            {raised} raised {raised === 1 ? 'Copy' : 'Copies'} will sit on the ground and may now touch. The
            heights are remembered.
          </li>
        )}
      </ul>
      <p className="quiet small">It is one step in Undo.</p>
    </Dialog>
  )
}
