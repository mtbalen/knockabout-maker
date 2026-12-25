// "Something to try", under the rules of a sample that somebody looks into. It asks for nothing, and can be folded and closed.
import { useEffect, useRef } from 'react'
import { Icon, IconButton, useBench, useLocal, useProject } from '../shell/ui/index.ts'
import { isDone } from './checks.ts'
import { changeGame, type Game, games } from './kept.ts'
import './challenges.css'

export function Challenges() {
  const { session } = useBench()
  const game = useLocal(games, ({ all }) => all.find(({ project }) => project === session?.id))
  return game?.open ? <Card game={game} /> : null
}
function Card({ game }: { game: Game }) {
  const { announce } = useBench()
  const project = useProject((now) => now.committed)
  const { list, folded } = game
  const done = list.map((each) => isDone(project, each))
  const count = done.filter(Boolean).length
  const known = done.filter((each) => each !== null).length
  // Heard when a tick appears, and not for those that were there.
  const before = useRef(done)
  useEffect(() => {
    const fresh = list.find((_, i) => done[i] && !before.current[i])
    before.current = done
    if (fresh) announce(`Done: ${fresh.words}`)
  })
  return (
    <section className={`challenges${folded ? ' folded' : ''}`} aria-label="Something to try">
      <header>
        <h2>Something to try</h2>
        {count > 0 && (
          <span className="quiet small">
            {count} of {known} done
          </span>
        )}
        <span className="push" />
        <IconButton
          icon={folded ? 'up' : 'down'}
          name={folded ? 'Unfold what there is to try' : 'Fold what there is to try'}
          small
          look="bare"
          aria-expanded={!folded}
          onPress={() => changeGame(game.project, { folded: !folded })}
        />
        <IconButton
          icon="close"
          name="Close what there is to try"
          small
          look="bare"
          onPress={() => changeGame(game.project, { open: false })}
        />
      </header>
      {!folded && (
        <ul>
          {list.map(({ words }, i) => (
            <li key={words} className={done[i] ? 'done' : done[i] === null ? 'free' : ''}>
              <span className="mark" aria-hidden="true">
                {done[i] && <Icon name="tick" />}
              </span>
              <span>
                {words}
                {done[i] && <span className="unseen"> Done.</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
