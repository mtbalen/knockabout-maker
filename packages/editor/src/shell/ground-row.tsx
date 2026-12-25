// The ground in Details of the scene. It lies over the background, so a colour that is chosen may not be seen.
import type { Scene } from '@knockabout/model'
import { useMemo } from 'react'
import { openShelf } from '../shelf/open.ts'
import {
  changeGround,
  groundOf,
  groundPlace,
  groundsIn,
  layerBehind,
  NIGHT,
  plainIn,
} from '../stage/ground.ts'
import { chance } from '../things/make.ts'
import { Button, MenuButton, useBench, useProject } from './ui/index.ts'

const capital = (words: string) => words.replace(/^./, (first) => first.toUpperCase())

/** `sought`: somebody has just chosen what is behind it. */
export function GroundRow({ scene, sought }: { scene: Scene; sought: boolean }) {
  const { bench } = useBench()
  const project = useProject((now) => now.project)
  const covers = useMemo(() => groundOf(project, scene), [project, scene])
  const ground = covers ?? groundPlace(project, scene)
  if (!ground) return null
  // Isometric tiles make a diamond, and what is behind the scene shows all around it.
  const hidden = scene.view.kind !== 'isometric'
  const plain = plainIn(project, scene)
  const change = (tile: number, more: { words?: string; background?: string } = {}) =>
    bench.project.run(changeGround, {
      ...{ scene: scene.id, ground, behind: layerBehind(scene, chance), ...more },
      to: tile > 0 && plain ? { tileset: plain, tile } : null,
    })
  const on = scene.layers.find(({ id }) => id === ground.layer)?.tiles?.tileset
  const set = project.tilesets.find(({ id }) => id === on)
  const choices = plain ? groundsIn(project, plain.id) : []
  return (
    <>
      {covers && sought && hidden && (
        <div className="note offer" role="status">
          <p>
            {capital(covers.name ?? 'tiles')} {covers.name ? 'covers' : 'cover'} it, so nobody sees it.
          </p>
          <Button small onPress={() => change(0)}>
            Take away the {covers.name ?? 'tiles'}
          </Button>
        </div>
      )}
      <MenuButton
        label="Ground"
        list={[
          ...choices.map(({ tile, name }) => ({
            ...{
              id: name,
              words: name,
              isChosen: on === plain?.id && ground.tiles.length === 1 && ground.tiles[0] === tile,
            },
            run: () => change(tile, { words: name.toLowerCase() }),
          })),
          { id: 'more', words: 'More grounds…', run: () => openShelf({ for: 'ground' }) },
          'line',
          {
            ...{ id: 'night', words: NIGHT.words },
            run: () => change(0, { words: 'a night sky', background: NIGHT.background }),
          },
          ...(covers ? [{ id: 'none', words: 'None: only what is behind', run: () => change(0) }] : []),
        ]}
      >
        Ground: {covers ? (covers.name ?? set?.name ?? 'tiles') : 'none'}
      </MenuButton>
    </>
  )
}
