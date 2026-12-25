// "Do it for me": the lesson does the step itself, as one Undo step, so that the next ones still work.
import { type Condition, newId, type ProjectDoc, type Rule, type Scene, type Thing } from '@knockabout/model'
import { READY_SOUNDS } from '@knockabout/soundmaker'
import { insert, setRule } from '../rulebook/commands.ts'
import { bookOf, locate } from '../rulebook/rule-edits.ts'
import { assetOfReady } from '../sounds/ready.ts'
import { placeCopies } from '../stage/commands.ts'
import type { Command } from '../state/index.ts'
import { addThing, addTrait, switchTrait } from '../things/commands.ts'
import { controlsFor } from '../things/controls.ts'
import { drawingFor, PICTURES } from '../things/drawings.ts'
import { firstTraits } from '../things/fitting.ts'
import { assetOfDrawing, chance, freeName, type Keep, thingOfReady } from '../things/make.ts'
import type { Facts, StepId } from './steps.ts'

type Change = (project: ProjectDoc) => ProjectDoc
export const lessonHelp: Command<{ label: string; changes: readonly Change[]; scene: string }> = {
  id: 'shell.lessonHelp',
  label: (_, { label }) => label,
  run: (project, { changes }) => changes.reduce((now, change) => change(now), project),
  where: (_, { scene }) => ({ scene }),
}
type Help = Parameters<typeof lessonHelp.run>[1]

/** What does the step. Null: only the maker can. */
export async function helpWith(step: StepId, facts: Facts, keep: Keep): Promise<Help | null> {
  const { project, hero, other, waiting, rule } = facts
  const scene = project.scenes.find(({ id }) => id === facts.scene) ?? (project.scenes[0] as Scene)
  const help = (label: string, ...changes: Change[]): Help => ({ label, changes, scene: scene.id })
  switch (step) {
    case 'somebody':
    case 'catch': {
      const made = waiting ? null : await newThing(step === 'catch' ? 'Star' : 'Crab', project, scene, keep)
      const thing = waiting ?? (made as NonNullable<typeof made>).thing
      const layer = scene.layers.find(({ fixed, editor }) => !fixed && !editor?.locked) ?? scene.layers[0]
      const copy = {
        ...{ id: newId('placement', chance), thing: thing.id, layer: layer?.id ?? '' },
        ...placeFor(scene, step === 'catch' ? hero : undefined),
      }
      return help(
        `place ${thing.name}`,
        (now) => (made ? addThing.run(now, made) : now),
        (now) => placeCopies.run(now, { scene: scene.id, copies: [copy] }),
      )
    }
    case 'walk': {
      if (!hero) return null
      const type = firstTraits(project, scene, hero)[0]?.type ?? 'topDownMover'
      const controls = controlsFor(project, type, undefined, chance)
      const has = hero.traits.some((each) => each.type === type)
      return help(`let ${hero.name} walk`, (now) =>
        has
          ? switchTrait.run(now, { id: hero.id, type, on: true })
          : addTrait.run(now, { id: hero.id, type, use: true, controls }),
      )
    }
    case 'rule': {
      if (!hero || !other) return null
      const touch: Condition = {
        ...{ id: newId('step', chance), test: 'copy.touches' },
        with: { a: { ref: hero.id }, b: { ref: other.id } },
      }
      const made: Rule = {
        ...{ kind: 'rule', id: newId('rule', chance), when: [touch] },
        do: [{ id: newId('step', chance), act: 'copy.remove', with: { who: { ref: other.id } } }],
      }
      const index = bookOf(project, scene.id)?.items.length ?? 0
      const label = 'add a rule'
      return help(label, (now) =>
        insert.run(now, { book: scene.id, place: { parent: null, index }, rows: [made], label }),
      )
    }
    case 'sound': {
      const found = rule && locate(project, rule.id)
      const ready = READY_SOUNDS.find(({ id }) => id === 'pick-up')
      if (!found || !ready) return null
      const asset = assetOfReady(ready, keep, project.assets)
      const play = { id: newId('step', chance), act: 'sound.play', with: { sound: asset.id } }
      const { book, rule: old } = found
      return help(`play the sound ${asset.name}`, (now) =>
        setRule.run(now, {
          ...{ book, rule: { ...old, do: [...old.do, play] } },
          files: { bring: [asset], drop: [] },
        }),
      )
    }
    case 'play':
      return null
  }
}
async function newThing(picture: 'Crab' | 'Star', project: ProjectDoc, scene: Scene, keep: Keep) {
  const drawing = PICTURES.find(({ name }) => name === picture) as (typeof PICTURES)[number]
  const made = await assetOfDrawing(drawingFor(drawing, scene.view.kind), keep, project.assets)
  const thing = thingOfReady(freeName(project.things, picture), drawing, made, scene.view)
  return { thing, assets: [made.asset] }
}
/** The middle of the scene, or a little walk away from whoever is to come there. */
function placeFor(scene: Scene, from: Thing | undefined) {
  const { width, height } = scene
  const middle = { x: Math.round(width / 2), y: Math.round(height / 2) }
  const copy = from && scene.copies.find(({ thing }) => thing === from.id)
  if (!copy) return middle
  return { x: copy.x > middle.x ? copy.x - width / 4 : copy.x + width / 4, y: copy.y }
}
