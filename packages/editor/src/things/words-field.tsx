// Words that may show Values: "Score [Score]". Known names in brackets become the Value; for others it offers to make one.
import type { Reading } from '../rulebook/sentence.ts'
import { Button, DoneField, MenuButton, type Typing, useBench, useProject } from '../shell/ui/index.ts'
import type { Edits } from '../state/index.ts'
import { addValue } from './commands.ts'
import { firstName, nameIn, newNumber, shownWords, typedWords, type Words } from './value-words.ts'

export function WordsField(props: {
  label: string
  /** Null: the selected ones differ. */
  value: Words | null
  /** `edits`: the open step that this is part of. */
  onChange(words: Words, typing: Typing | undefined, edits: Edits): void
}) {
  const { label, value, onChange } = props
  const { bench } = useBench()
  const project = useProject((now) => now.project)
  // A Thing may be in any scene, so it can only show Values of the whole game.
  const readingNow = (): Reading => {
    const { committed, checked } = bench.project.get()
    return { project: committed, index: checked.index, book: 'shared', ground: 'flat' }
  }
  const reading = readingNow()
  const offer = value === null ? null : nameIn(project, value)
  const text = value === null ? null : shownWords(reading, value)
  /** Makes the Value and shows it, as one step. */
  const become = (name: string, isKnown: boolean, words: string) => {
    const step = bench.project.openStep(
      isKnown ? `show the Value ${name}` : `make the Value ${name}, and show it`,
    )
    try {
      if (!isKnown) step.run(addValue, { of: { project: true }, value: newNumber(name) })
      // Now that the name is known, the same words mean the Value.
      onChange(typedWords(readingNow(), words), undefined, step)
    } finally {
      step.close()
    }
  }
  const add = (name: string, isKnown: boolean) =>
    become(name, isKnown, `${text ?? ''}${text === '' || text?.endsWith(' ') ? '' : ' '}[${name}]`)
  const values = project.values.map((def) => ({
    ...{ id: def.id, words: def.name, run: () => add(def.name, true) },
  }))
  return (
    <>
      <DoneField
        label={label}
        mayBeEmpty
        value={text}
        onChange={(typed, typing) => onChange(typedWords(reading, typed), typing, bench.project)}
      />
      {offer && (
        <div className="note offer" role="status">
          <p>
            {offer.isKnown
              ? `Players see [${offer.name}] just as it is written.`
              : `There is no Value called ${offer.name}, so players see [${offer.name}] just as it is written.`}
          </p>
          <Button small onPress={() => become(offer.name, offer.isKnown, value as string)}>
            {offer.isKnown ? `Show the Value ${offer.name}` : `Make a Value called ${offer.name}`}
          </Button>
        </div>
      )}
      {typeof value === 'object' && value !== null && (
        <p className="quiet small">
          What is in [ ] is worked out while the game runs. Rules change a Value: “add 10 to {firstName(text)}
          ”.
        </p>
      )}
      {value !== null && !offer && (
        <MenuButton
          small
          label="Show a Value"
          list={
            values.length > 0
              ? values
              : [{ id: 'new', words: 'Score, a new one', run: () => add('Score', false) }]
          }
        >
          Show a Value
        </MenuButton>
      )}
    </>
  )
}
