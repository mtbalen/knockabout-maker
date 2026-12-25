import type { Asset, LookId, LookSound, ProjectDoc, ThingId } from '@knockabout/model'
import { produce } from 'immer'
import type { AnyCommand, Command } from '../state/index.ts'
import { type Files, NO_FILES } from './trying.ts'

/** The project with these files in it. One that it has already takes the place of the old one. */
export function withAssets(project: ProjectDoc, assets: readonly Asset[]): ProjectDoc {
  const known = new Map(project.assets.map((asset) => [asset.id, asset]))
  const news = assets.filter((asset) => known.get(asset.id) !== asset)
  if (news.length === 0) return project
  for (const asset of news) known.set(asset.id, asset)
  return { ...project, assets: [...known.values()] }
}
/** The project after some files came and others went. */
export function withFiles(project: ProjectDoc, { bring, drop }: Files): ProjectDoc {
  const gone = new Set(drop)
  const left = project.assets.some(({ id }) => gone.has(id))
    ? { ...project, assets: project.assets.filter(({ id }) => !gone.has(id)) }
    : project
  return withAssets(left, bring)
}
/** `asset` is what the step is called after. Null: what was tried goes again. */
export const addSound: Command<{ asset: Asset | null; files?: Files }> = {
  id: 'sounds.add',
  label: ({ assets }, { asset }) =>
    asset === null
      ? 'take a sound out again'
      : `${assets.some(({ id }) => id === asset.id) ? 'change' : 'add'} the sound ${asset.name}`,
  run: (project, { asset, files }) => withFiles(project, files ?? { bring: asset ? [asset] : [], drop: [] }),
}
/** What is heard while a Look shows. Null: nothing. */
export const setLookSound: Command<{
  thing: ThingId
  look: LookId
  sound: LookSound | null
  files?: Files
}> = {
  id: 'sounds.setLookSound',
  label: (project, { thing }) =>
    `change what ${project.things.find(({ id }) => id === thing)?.name ?? 'it'} sounds like`,
  run: (project, { thing, look, sound, files = NO_FILES }) =>
    produce(withFiles(project, files), (draft) => {
      const found = draft.things.find(({ id }) => id === thing)?.looks.find(({ id }) => id === look)
      if (!found) return
      if (sound) found.sound = sound
      else delete found.sound
    }),
  where: (_, { thing }) => ({ selection: { kind: 'things', ids: [thing] } }),
}
export const SOUNDS_COMMANDS: readonly AnyCommand[] = [addSound, setLookSound]
