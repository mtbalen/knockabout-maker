// Every shared control on one page, for looking at and for tests. It is not in the app. See vite.config.ts.
import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './tokens.css'
import './controls.css'
import { type Drawing, PICTURES } from '../../things/drawings.ts'
import { ReadyPictures } from '../../things/ready-pictures.tsx'
import '../../things/things.css'
import {
  Button,
  Check,
  ChoiceField,
  ColourField,
  Dialog,
  Icon,
  IconButton,
  type IconName,
  MenuButton,
  More,
  NumberField,
  OneOf,
  PopoverButton,
  Search,
  Strip,
  Tape,
  TextField,
  Toggle,
} from './index.ts'

/** As many pictures as there may be one day: ten of ours, five times over. */
const TEN = ['Moth', 'Jumper', 'Mothball', 'Crab', 'Bubble', 'Ball', 'Star', 'Key', 'Crate', 'Tree']
const MANY = ['People', 'Animals', 'Food', 'Things to find', 'Plants'].flatMap((group, g) =>
  TEN.map((ours) => ({
    ...(PICTURES.find(({ name }) => name === ours) as Drawing),
    ...{ name: `${ours} ${g + 1}`, group, words: ours === 'Star' ? 'gold treasure' : '' },
  })),
)
const ICONS: IconName[] = ['undo', 'redo', 'minus', 'plus', 'close', 'search', 'select', 'brush', 'rectangle']
const MORE: IconName[] = ['fill', 'eraser', 'dropper', 'stack', 'takeOff', 'eye', 'eyeShut', 'lock', 'unlock']

function Gallery() {
  const [text, setText] = useState('Crab')
  const [number, setNumber] = useState(212)
  const [view, setView] = useState<'both' | 'stage' | 'rules'>('both')
  const [end, setEnd] = useState('loop')
  const [on, setOn] = useState(true)
  const [colour, setColour] = useState('#1d4fc4')
  const [open, setOpen] = useState(false)
  const [said, setSaid] = useState('')
  const row = { display: 'flex', gap: 12, padding: 12, alignItems: 'center', flexWrap: 'wrap' } as const
  return (
    <main style={{ background: 'var(--panel)', maxWidth: 960 }}>
      <h1 style={{ padding: 12 }}>Shared controls</h1>
      <div style={row}>
        <Button onPress={() => setSaid('pressed')}>+ Rule</Button>
        <Button look="main">Save a file</Button>
        <Button look="bad">Delete</Button>
        <Button look="bare">Later</Button>
        <Button small>Fit</Button>
        <Button isDisabled>Undo</Button>
        <Button look="play">Play</Button>
        <IconButton icon="undo" name="Undo" keys="mod+z" onPress={() => {}} />
        <Toggle isSelected={on} onChange={setOn}>
          Compact
        </Toggle>
        <MenuButton
          label="More for this rule"
          list={[
            { id: 'copy', words: 'Duplicate', keys: 'shift+d', run: () => setSaid('duplicated') },
            'line',
            { id: 'delete', words: 'Delete', keys: 'delete', bad: true, run: () => setSaid('deleted') },
          ]}
        >
          More
        </MenuButton>
        <PopoverButton button={<Button>Why?</Button>} label="Why">
          Picked by: Bubble touches Crab.
        </PopoverButton>
        <PopoverButton button={<Button>Pictures</Button>} label="Pictures">
          {(close) => (
            <div className="new-things">
              <ReadyPictures
                pictures={MANY}
                view="flat"
                onChoose={({ name }) => {
                  close()
                  setSaid(name)
                }}
              />
            </div>
          )}
        </PopoverButton>
      </div>
      <div style={row}>
        <TextField label="Name" value={text} onChange={setText} />
        <NumberField label="X" value={number} onChange={setNumber} min={0} max={1000} />
        <NumberField label="Speed" unit="px/s" value={null} onChange={setNumber} />
        <ChoiceField
          label="At the end"
          value={end}
          onChange={setEnd}
          choices={[
            { id: 'loop', words: 'Loop' },
            { id: 'stop', words: 'Stop' },
          ]}
        />
        <Check isSelected={on} onChange={setOn}>
          Turns to face
        </Check>
        <Check isSelected={null} onChange={setOn}>
          Mixed
        </Check>
      </div>
      <div style={row}>
        <OneOf
          name="Panes"
          value={view}
          onChange={setView}
          choices={[
            { id: 'stage', words: 'Stage only' },
            { id: 'both', words: 'Both' },
            { id: 'rules', words: 'Rulebook only' },
          ]}
        />
        <Search label="Find a rule" value={text} onChange={setText} />
        <ColourField label="Background" value={colour} onChange={setColour} />
      </div>
      <div style={row}>
        <Tape side="when" /> Bubble touches Crab <Tape side="do" /> remove those Crabs
      </div>
      <div style={row}>
        {[...ICONS, ...MORE].map((name) => (
          <Icon key={name} name={name} />
        ))}
      </div>
      <div style={row}>
        <More>
          <NumberField label="Slows down" value={3} onChange={() => {}} />
        </More>
        <Button onPress={() => setOpen(true)}>Ask</Button>
        <output>{said}</output>
      </div>
      <Strip actions={[{ words: 'Undo', run: () => setSaid('undone') }]} onClose={() => {}}>
        Crab is in 3 scenes and 9 rules. Those rules will be unfinished.
      </Strip>
      <Dialog
        title="You already have Tide Out here"
        isOpen={open}
        onClose={() => setOpen(false)}
        actions={<Button look="main">Open as a copy</Button>}
      >
        This file was saved on Monday.
      </Dialog>
    </main>
  )
}
createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <Gallery />
  </StrictMode>,
)
