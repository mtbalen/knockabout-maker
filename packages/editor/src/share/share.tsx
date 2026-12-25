// The Share sheet: a file to edit, one HTML file to play, and a zip for a web host. Spec 04 section 2, 06 section 7.
import type { Credits, Export } from '@knockabout/exporter'
import { sizeWords } from '@knockabout/exporter/words'
import type { Asset } from '@knockabout/model'
import { useEffect, useState } from 'react'
import { fileName } from '../shell/files.ts'
import { Sheet } from '../shell/sheet.tsx'
import { Button, Check, More, Strip, TextField, useBench, useProject } from '../shell/ui/index.ts'
import { sayWhoMade } from './commands.ts'
import { download, type Made, prepare } from './make.ts'
import './share.css'

const FAILED =
  'The game could not be made. Nothing has changed. Reload this page and try again, or save a file to edit.'

export function Share({ onClose, onSaveFile }: { onClose(): void; onSaveFile(): void }) {
  const { session, pictures, announce } = useBench()
  const project = useProject((now) => now.committed)
  const [hideFree, setHideFree] = useState(false)
  const [made, setMade] = useState<Made | null>(null)
  /** `made` is of the last choice. Its lists stay, so that nothing folds up, but it cannot be saved. */
  const [isPacking, setIsPacking] = useState(true)
  const [refused, setRefused] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)

  useEffect(() => {
    if (!session) return
    let isOld = false
    setIsPacking(true)
    setRefused(null)
    prepare({ project, hideFree }, { session, pictures })
      .then((game) => {
        if (isOld) return
        if (game.ok) setMade({ game, single: game.single(), zip: game.zip() })
        else {
          console.error(game.detail)
          setMade(null)
          setRefused(game.message)
        }
      })
      .catch((fault: unknown) => {
        console.error(fault)
        if (isOld) return
        setMade(null)
        setRefused(FAILED)
      })
      .finally(() => {
        if (!isOld) setIsPacking(false)
      })
    return () => {
      isOld = true
    }
  }, [project, hideFree, session, pictures])

  const save = ({ bytes }: Export, ending: string) => {
    const name = `${fileName(project.title)}.${ending}`
    download(bytes, name)
    const words = `${name} was sent to your downloads.`
    setSaved(words)
    announce(words)
  }
  const ready = isPacking ? null : made
  const zip = ready && 'bytes' in ready.zip ? ready.zip : null
  const noZip = ready && 'refused' in ready.zip ? ready.zip.refused : null
  return (
    <Sheet title="Share" onClose={onClose}>
      <div className="share" aria-busy={isPacking}>
        {refused && <Strip bad>{refused}</Strip>}
        {made && made.game.problems.length > 0 && (
          <div className="stack">
            <p>The game can be played, but:</p>
            <ul>
              {made.game.problems.map((words) => (
                <li key={words}>{words}</li>
              ))}
            </ul>
          </div>
        )}
        <section className="stack">
          <h3>One file to play</h3>
          <p>It opens with a double click on a computer, also without the internet.</p>
          <p className="small">
            To go on working on it, keep a file to edit too (below). This one holds only what the game uses.
          </p>
          {!refused && (
            <Make made={ready?.single ?? null} words="Save the game" onSave={(file) => save(file, 'html')} />
          )}
        </section>
        <section className="stack">
          <h3>A zip for a web site</h3>
          <p>
            For itch.io or your own site. Then anyone with the address can play, on phones too. It does not
            start from a folder.
          </p>
          {noZip ? (
            <Strip bad>{noZip}</Strip>
          ) : (
            !refused && <Make made={zip} words="Save the zip" onSave={(file) => save(file, 'zip')} />
          )}
          <More words="How to put it on the web">
            <div className="stack">
              <p>
                <strong>itch.io:</strong> make a new project, choose HTML as its kind, upload the zip, and
                tick “This file will be played in the browser”.
              </p>
              <p>
                <strong>GitHub Pages:</strong> unpack the zip, upload all of its files to a new public
                repository, then turn on Pages in its settings.
              </p>
              <p>Knockabout does not host games. These sites have rules and age limits of their own.</p>
            </div>
          </More>
        </section>
        <section className="stack">
          <h3>A file to edit</h3>
          <p>For someone who has Knockabout. It holds everything, your notes and unused pictures too.</p>
          <div className="row">
            <Button
              onPress={() => {
                onClose()
                onSaveFile()
              }}
            >
              Save a file
            </Button>
          </div>
        </section>
        <p role="status" className="saved">
          {saved}
        </p>
        <section className="stack">
          <h3>What goes in</h3>
          <p>
            {project.author
              ? `The title, your name as “${project.author}”, and what the game uses.`
              : 'The title and what the game uses. Your name is not in it: you can add one under Project.'}{' '}
            Your other games, your notes and earlier versions stay here. Anyone who has the game can look
            inside it.
          </p>
          {made?.game.unstated.map((asset) => (
            <WhoMade key={asset.id} asset={asset} />
          ))}
          {made && <CreditList credits={made.game.credits} />}
          <Check isSelected={hideFree} onChange={setHideFree}>
            Leave out pictures and sounds that need no credit (CC0)
          </Check>
        </section>
      </div>
    </Sheet>
  )
}
function Make(props: { made: Export | null; words: string; onSave(file: Export): void }) {
  const { made, words, onSave } = props
  return (
    <>
      <div className="row">
        {/* Two buttons, not one that changes: its words would turn light before its ground turns dark. */}
        {made ? (
          <Button key="save" look="main" onPress={() => onSave(made)}>
            {words}
          </Button>
        ) : (
          <Button key="wait" isDisabled>
            Packing…
          </Button>
        )}
        {made && <span className="quiet">{sizeWords(made.size)}</span>}
      </div>
      {made?.warnings.map((warning) => (
        <p key={warning}>{warning}</p>
      ))}
    </>
  )
}
/** It is asked, and blocks nothing. */
function WhoMade({ asset }: { asset: Asset }) {
  const { bench } = useBench()
  const maker = useProject((now) => now.project.author)
  const [author, setAuthor] = useState(asset.author)
  const [may, setMay] = useState('')
  const say = (author: string, may: string) =>
    bench.project.run(sayWhoMade, { id: asset.id, author: author.trim(), may: may.trim() })
  return (
    <fieldset className="who">
      <legend>Who made {asset.name}?</legend>
      <Button small onPress={() => say(maker, 'Made for this game')}>
        I made it
      </Button>
      <TextField label="Made by" isName value={author} onChange={setAuthor} />
      <TextField label="Why you may use it" value={may} onChange={setMay} />
      <Button small isDisabled={!author.trim() || !may.trim()} onPress={() => say(author, may)}>
        Add to the credits
      </Button>
    </fieldset>
  )
}
function CreditList({ credits: { maker, people } }: { credits: Credits }) {
  return (
    <More words="Credits, as the player sees them">
      <ul className="plain">
        {maker && <li>Made by {maker}</li>}
        {people.map(({ name, credits }) => (
          <li key={name}>
            {name}{' '}
            <span className="quiet small">
              {credits.map(({ names, licence }) => `${names.join(', ')}: ${licence}`).join('; ')}
            </span>
          </li>
        ))}
      </ul>
    </More>
  )
}
