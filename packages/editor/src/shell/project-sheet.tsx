// The project as a whole: title, size, pictures, controls, Values, credits, versions and recent changes.
import { type Control, noTouchButtons, type ProjectDoc } from '@knockabout/model'
import type { VersionInfo } from '@knockabout/store'
import { useCallback, useEffect, useState } from 'react'
import { chance, missingControls, ValueList } from '../things/index.ts'
import { addControls, changeControl, changeProject, useVersion as goBackTo } from './commands.ts'
import { whenWords } from './home.tsx'
import { Sheet } from './sheet.tsx'
import {
  Button,
  Check,
  ColourField,
  DoneField,
  NumberField,
  OneOf,
  TextField,
  useBench,
  useProject,
} from './ui/index.ts'

const WHY: Record<VersionInfo['why'], string> = {
  ...{ timed: 'Kept every ten minutes', named: 'Kept by you', replaced: 'Kept before it was replaced' },
  ...{ otherTab: 'From another tab', beforeUpdate: 'Kept before an update' },
}
export function ProjectSheet({ onClose }: { onClose(): void }) {
  const { bench } = useBench()
  const project = useProject((now) => now.project)
  const change = (what: string, set: Parameters<typeof changeProject.run>[1]['set'], merge?: string) =>
    bench.project.run(changeProject, { what, set }, merge ? { merge } : {})
  const { width, height } = project.viewSize
  return (
    <Sheet title="Project" onClose={onClose} wide>
      <div className="project">
        <section className="stack">
          <h3>About</h3>
          <DoneField
            label="Title"
            isName
            value={project.title}
            onChange={(title, { merge }) => change('title', { title }, merge)}
          />
          <DoneField
            label="Made by"
            isName
            mayBeEmpty
            value={project.author}
            onChange={(author, { merge }) => change('author', { author }, merge)}
          />
          <h3>Pictures</h3>
          <OneOf
            name="Pictures"
            value={project.picture}
            onChange={(picture) => change('pictures', { picture })}
            choices={[
              { id: 'smooth', words: 'Smooth' },
              { id: 'pixel', words: 'Hard pixels' },
            ]}
          />
          <p className="quiet small">
            {project.picture === 'smooth'
              ? 'Pictures stay sharp at any size.'
              : 'Every pixel is a clear square. Extra detail in pictures is reduced.'}
          </p>
          <h3>What the player sees</h3>
          <div className="row">
            <NumberField
              label="Wide"
              value={width}
              min={64}
              max={1920}
              onChange={(next) => change('size', { viewSize: { width: Math.round(next), height } })}
            />
            <NumberField
              label="High"
              value={height}
              min={64}
              max={1080}
              onChange={(next) => change('size', { viewSize: { width, height: Math.round(next) } })}
            />
          </div>
          <ColourField
            label="Bars at the sides"
            value={project.barColour}
            onChange={(barColour) => change('bars', { barColour }, 'bars')}
            onDone={() => bench.project.seal()}
          />
        </section>
        <Controls project={project} />
        <section className="stack">
          <h3>Values of the whole game</h3>
          <ValueList of={{ project: true }} values={project.values} saved />
          <Check
            isSelected={project.remembers !== false}
            onChange={(remembers) => change('memory of where one stopped', { remembers })}
          >
            This game remembers where one stopped
          </Check>
          <p className="quiet small">
            Whoever closes a finished game can go on from there. Play in the editor always starts afresh.
          </p>
        </section>
        <Credits project={project} />
        <Versions />
        <Recent />
      </div>
    </Sheet>
  )
}

const KEY_WORDS: Record<string, string> = {
  ...{ ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Space: 'Space', Escape: 'Esc' },
  ...{ ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift' },
}
const keyWord = (code: string) => KEY_WORDS[code] ?? code.replace(/^(Key|Digit)/, '')

const isWay = ({ role }: Control) => role !== undefined && ['left', 'right', 'up', 'down'].includes(role)

function Controls({ project }: { project: ProjectDoc }) {
  const { bench, announce } = useBench()
  const [waiting, setWaiting] = useState<string | null>(null)
  const missing =
    project.controls.length === 0 ? 1 : project.controls.some(({ player }) => player === 2) ? null : 2
  const press = (control: Control, code: string) => {
    setWaiting(null)
    if (control.keys.includes(code)) return
    bench.project.run(changeControl, { id: control.id, set: { keys: [...control.keys, code] } })
    announce(`${keyWord(code)} added to ${control.name}`)
  }
  return (
    <section className="stack">
      <h3>Controls</h3>
      <table className="controls">
        <tbody>
          {project.controls.map((control) => (
            <tr key={control.id}>
              <th scope="row">{control.name}</th>
              <td>
                {control.keys.map((code) => (
                  <Button
                    key={code}
                    small
                    aria-label={`Take ${keyWord(code)} from ${control.name}`}
                    onPress={() =>
                      bench.project.run(changeControl, {
                        id: control.id,
                        set: { keys: control.keys.filter((each) => each !== code) },
                      })
                    }
                  >
                    {keyWord(code)} <span aria-hidden="true">×</span>
                  </Button>
                ))}
                <button
                  type="button"
                  className={`button small${waiting === control.id ? ' main' : ''}`}
                  aria-label={
                    waiting === control.id
                      ? `Press a key for ${control.name}`
                      : `Add a key to ${control.name}`
                  }
                  onClick={() => setWaiting(control.id)}
                  onBlur={() => setWaiting(null)}
                  onKeyDown={(event) => {
                    if (waiting !== control.id || event.key === 'Tab') return
                    event.preventDefault()
                    event.stopPropagation()
                    press(control, event.code)
                  }}
                >
                  {waiting === control.id ? 'Press a key' : '+ Key'}
                </button>
                {control.player === 1 && !isWay(control) && (
                  <Check
                    name={`Button for ${control.name} on touch screens`}
                    isSelected={control.touch !== false}
                    onChange={(touch) => bench.project.run(changeControl, { id: control.id, set: { touch } })}
                  >
                    Button on touch screens
                  </Check>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {noTouchButtons(project.controls) && (
        <p className="quiet" role="status">
          No control has a button on touch screens. On a phone one can only press what the game itself shows.
        </p>
      )}
      {missing && (
        <Button
          small
          onPress={() =>
            bench.project.run(addControls, { controls: missingControls(project, missing, chance) })
          }
        >
          {missing === 1 ? 'Add the usual controls' : 'Add a second player'}
        </Button>
      )}
    </section>
  )
}
function Credits({ project }: { project: ProjectDoc }) {
  return (
    <section className="stack">
      <h3>Pictures and sounds in it</h3>
      {project.assets.length === 0 && <p className="quiet">None yet.</p>}
      <ul className="plain">
        {project.assets.map(({ id, name, author, licence, licenceText }) => (
          <li key={id}>
            {name}{' '}
            <span className="quiet small">
              {author || 'Maker not stated'},{' '}
              {licence === 'custom' ? (licenceText ?? 'licence not stated') : licence}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
function Versions() {
  const { bench, session, tell } = useBench()
  const [versions, setVersions] = useState<VersionInfo[]>([])
  const [name, setName] = useState('')
  const look = useCallback(() => void session?.versions().then(setVersions, () => {}), [session])
  useEffect(look, [look])
  if (!session) return null
  return (
    <section className="stack">
      <h3>Versions</h3>
      <p className="quiet small">
        One is kept every ten minutes. They are in this browser, which may delete them.
      </p>
      <div className="row">
        <TextField label="Name" isName value={name} onChange={setName} />
        <Button
          small
          onPress={async () => {
            const kept = await session.keepVersion(name.trim() || 'My version')
            if (!kept) tell('This version could not be kept. Save a file instead.')
            setName('')
            look()
          }}
        >
          Keep this version
        </Button>
      </div>
      <ul className="plain">
        {versions.map((version) => {
          const when = whenWords(version.at, Date.now())
          const words = version.name ?? `the version from ${when}`
          return (
            <li key={version.id}>
              <span>
                {version.name ?? WHY[version.why]} <span className="quiet small">{when}</span>
              </span>
              <Button
                small
                aria-label={`Go back to ${words}`}
                onPress={async () => {
                  const project = await session.readVersion(version.id)
                  if (!project) return tell('That version is damaged or gone. Nothing has changed.')
                  bench.project.run(goBackTo, { project, from: words })
                  tell(`You are back at ${words}.`, {
                    actions: [{ words: 'Undo', run: () => bench.project.undo() }],
                  })
                }}
              >
                Go back to it
              </Button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
function Recent() {
  const { bench } = useBench()
  useProject((now) => now.committed)
  const steps = bench.project.steps().slice(-12).reverse()
  return (
    <section className="stack">
      <h3>Recent changes</h3>
      {steps.length === 0 && <p className="quiet">None since you opened it.</p>}
      <ol className="plain">
        {steps.map(({ id, label, done }) => (
          <li key={id} className={done ? '' : 'quiet'}>
            {capital(label)} {!done && '(undone)'}
          </li>
        ))}
      </ol>
    </section>
  )
}
const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1)
