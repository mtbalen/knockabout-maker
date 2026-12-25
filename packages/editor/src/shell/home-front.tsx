// The top of Home: one of our games, large, that starts on one press; the first lesson; and more to play.
import type { Front } from './front.ts'
import { fetchWords, type SampleFile } from './sample-facts.ts'
import type { Sample } from './samples.ts'
import { Button } from './ui/index.ts'

export function HomeFront(props: {
  front: Front
  fetched: { file: SampleFile; why: 'play' | 'copy' } | null
  outOfReach(sample: Sample): boolean
  onPlay(sample: Sample): void
  onOpen(sample: Sample): void
  onStop(): void
  onAll(): void
  /** Null: whoever has games here knows what this is, and finds the lesson elsewhere. */
  onLesson: (() => void) | null
}) {
  const { front, fetched, outOfReach, onPlay, onOpen, onStop, onAll, onLesson } = props
  const { big, more } = front
  const isOnItsWay = ({ from }: Sample) => fetched !== null && fetched.file === from
  const canPlay = 'file' in big.from
  const about =
    isOnItsWay(big) && 'file' in big.from
      ? fetchWords(big.from)
      : outOfReach(big)
        ? 'Needs the internet the first time.'
        : `Made with Knockabout. ${big.about}`
  const start = () => (isOnItsWay(big) ? onStop() : canPlay ? onPlay(big) : onOpen(big))
  const words = isOnItsWay(big) ? 'Stop' : canPlay ? 'Play' : 'Open'
  return (
    <div className={onLesson ? 'front' : 'front known'}>
      <section className="big-game" aria-label={big.name}>
        {/* The picture starts it too. The button beneath says so to everybody else. */}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: "Play" does the same by keys */}
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: as above */}
        <span className="picture" onClick={start}>
          {(big.wide ?? big.picture) && <img src={big.wide ?? big.picture ?? ''} alt="" />}
        </span>
        <div className="game-foot">
          <Button look="play" onPress={start} aria-label={`${words}: ${big.name}`}>
            {words === 'Play' && (
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                <path d="M3 1.5v13l11-6.5z" fill="currentColor" />
              </svg>
            )}
            {words}
          </Button>
          <div>
            <h2>{big.name}</h2>
            <p role="status">{about}</p>
          </div>
          {canPlay && (
            <Button
              look="bare"
              className="link"
              aria-label={`Look inside: ${big.name}`}
              onPress={() => onOpen(big)}
            >
              Look inside
            </Button>
          )}
        </div>
      </section>
      <div className="beside">
        {onLesson && (
          <>
            <p className="what">
              <strong>Make your own games.</strong> Put Things on a Stage, say in plain words what they do,
              press Play.
            </p>
            <section className="first-lesson">
              <Button look="main" onPress={onLesson}>
                Make your first game
              </Button>
              <p className="quiet">Six small steps, about five minutes. It stays yours.</p>
            </section>
          </>
        )}
        <section className="more">
          <div className="row">
            <h2>{more.length > 0 ? 'More to play' : 'More'}</h2>
            <span className="push" />
            <Button small look="bare" className="link" onPress={onAll}>
              See all
            </Button>
          </div>
          <ul>
            {more.map((sample) => (
              <li key={sample.name}>
                <Button
                  aria-label={`${sample.name}: ${isOnItsWay(sample) ? 'stop fetching it' : 'play'}`}
                  onPress={() => (isOnItsWay(sample) ? onStop() : onPlay(sample))}
                >
                  {sample.picture && <img src={sample.picture} alt="" />}
                  <span>
                    <strong>{sample.name}</strong>
                    <small role="status">
                      {isOnItsWay(sample) && 'file' in sample.from
                        ? fetchWords(sample.from)
                        : outOfReach(sample) && 'Needs the internet'}
                    </small>
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
