// Where a sound is chosen outside a rule's gap: a button that says which one it is, and a sheet with the picker.
import type { Asset, AssetId, Juice, Look, LookSound, Thing } from '@knockabout/model'
import { useCallback, useId, useRef, useState } from 'react'
import { Button, ChoiceField, Dialog, Icon, NumberField, useBench, useProject } from '../shell/ui/index.ts'
import { addSound, setLookSound } from './commands.ts'
import { listen } from './listen.ts'
import { SoundPicker } from './picker.tsx'
import { assetOfReady, readyForJuice } from './ready.ts'
import type { Files } from './trying.ts'

function PickerSheet(props: {
  title: string
  value?: AssetId | null
  use?(name: string): string
  onTry(asset: Asset | null, files: Files, isMade: boolean): void
  onUse(asset: Asset): void
  onClose(): void
  isNamed?: boolean
}) {
  const { title, onUse, onClose, ...rest } = props
  return (
    <Dialog title={title} isOpen onClose={onClose}>
      <SoundPicker {...rest} onUse={onUse}>
        {(field, box) => (
          <div className="so-sheet field">
            {field}
            {box}
          </div>
        )}
      </SoundPicker>
    </Dialog>
  )
}

/** From the Finder: a sound joins the game, ready for its rules. */
export function SoundsSheet({ onClose }: { onClose(): void }) {
  const { bench, tell } = useBench()
  const merge = useId()
  const atFirst = useRef(bench.project.get().project.assets)
  /** What was made or brought in while the sheet was open. */
  const made = useRef<Asset | null>(null)
  const close = (chosen = made.current) => {
    onClose()
    if (!chosen) return
    const { id, name } = chosen
    const old = atFirst.current.find((each) => each.id === id)
    if (old && chosen === made.current) return tell(`${name} is changed, everywhere it is used.`)
    tell(`${name} is in ${old ? 'the game' : 'the game now'}. A rule can play it: “play sound ${name}”.`)
  }
  const assets = useProject((now) => now.project.assets)
  return (
    <PickerSheet
      title="Sounds"
      use={(name) =>
        assets.some((each) => each.name === name && each.kind !== 'image')
          ? 'It is in the game'
          : `Add ${name} to the game`
      }
      isNamed={false}
      // Going through ours is only listening. What was made or brought in is work, and stays.
      onTry={(asset, { bring, drop }, isMade) => {
        made.current = isMade ? asset : null
        const isThere = ({ id }: Asset) => bench.project.get().project.assets.some((each) => each.id === id)
        const files = { drop, bring: isMade ? bring : bring.filter(isThere) }
        bench.project.run(addSound, { asset: made.current, files }, { merge })
      }}
      onUse={(asset) => {
        bench.project.run(addSound, { asset }, { merge })
        close(asset)
      }}
      onClose={() => close()}
    />
  )
}

export function SoundButton(props: {
  label: string
  value: AssetId | null
  /** What it says while nothing is chosen. */
  none: string
  /** Null: there is none, as before. `merge`: all of one visit to the list is one undo step. */
  onChange(asset: Asset | null, files: Files, merge: string): void
}) {
  const { label, value, none, onChange } = props
  const [visit, setVisit] = useState(0)
  const [isOpen, setOpen] = useState(false)
  const id = useId()
  const name = useProject((now) => now.project.assets.find(({ id }) => id === value)?.name)
  const words = name ?? (value ? 'a missing sound' : none)
  return (
    <div className="so-field">
      <span aria-hidden="true">{label}</span>
      <Button
        small
        aria-label={`${label}: ${words}. Choose another`}
        onPress={() => {
          setVisit(visit + 1)
          setOpen(true)
        }}
      >
        <Icon name="sound" /> {words}
      </Button>
      {isOpen && (
        <PickerSheet
          title={label}
          value={value}
          onTry={(asset, files) => onChange(asset, files, `${id}${visit}`)}
          onUse={() => setOpen(false)}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  )
}

/** In Details: what is heard while a Look shows. Spec 02 on the sound of a Look. */
export function SoundOfLook({ thing, look }: { thing: Thing; look: Look }) {
  const { bench } = useBench()
  const { sound } = look
  const set = (next: LookSound | null, files?: Files, merge?: string) =>
    bench.project.run(
      setLookSound,
      { thing: thing.id, look: look.id, sound: next, ...(files ? { files } : {}) },
      merge ? { merge } : {},
    )
  const plays = sound?.plays
  return (
    <div className="stack">
      <h4>{thing.looks.length > 1 ? `Sound of the look ${look.name}` : 'Sound'}</h4>
      <SoundButton
        label="While it shows"
        value={sound?.sound ?? null}
        none="No sound"
        onChange={(asset, files, merge) =>
          set(
            asset && { plays: { kind: 'everyDistance', distance: 32 }, ...sound, sound: asset.id },
            files,
            merge,
          )
        }
      />
      {sound && plays && (
        <>
          <ChoiceField
            label="It plays"
            value={plays.kind}
            onChange={(kind) =>
              set({
                ...sound,
                plays:
                  kind === 'steady'
                    ? { kind }
                    : kind === 'bySpeed'
                      ? { kind, fullSpeed: 200 }
                      : { kind, distance: 32 },
              })
            }
            choices={[
              { id: 'everyDistance', words: 'as it moves along' },
              { id: 'bySpeed', words: 'faster with speed' },
              { id: 'steady', words: 'all the time' },
            ]}
          />
          {plays.kind === 'everyDistance' && (
            <NumberField
              {...{ label: 'Once every', unit: 'px', min: 1, value: plays.distance }}
              onChange={(distance) => set({ ...sound, plays: { ...plays, distance } })}
            />
          )}
          {plays.kind === 'bySpeed' && (
            <NumberField
              {...{ label: 'Full speed', min: 1, value: plays.fullSpeed }}
              onChange={(fullSpeed) => set({ ...sound, plays: { ...plays, fullSpeed } })}
            />
          )}
          <NumberField
            {...{ label: 'Volume', min: 0, max: 100, value: sound.volume ?? 100 }}
            onChange={(volume) => set({ ...sound, volume })}
          />
          <Button small onPress={() => set(null)}>
            No sound
          </Button>
        </>
      )}
    </div>
  )
}

/** For the Rulebook: the sound that belongs to a kind of juice, and the sound of juice that is tried. */
export function useJuiceSounds() {
  const { bench, session } = useBench()
  const bringSound = useCallback(
    (preset: Juice['preset']): Asset | null => {
      if (!session) return null
      try {
        return assetOfReady(readyForJuice(preset), session, bench.project.get().project.assets)
      } catch {
        return null
      }
    },
    [bench, session],
  )
  const hearJuice = useCallback(
    ({ parts }: Juice) => {
      const sound = parts?.sound
      const asset = bench.project.get().project.assets.find(({ id }) => id === sound?.sound)
      if (sound && asset && session)
        void listen(session.asset(asset.file.replace(/^assets\/|\.\w+$/g, '')), { volume: sound.volume })
    },
    [bench, session],
  )
  return { bringSound, hearJuice }
}
