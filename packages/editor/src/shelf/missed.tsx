// Notes the words that found nothing, and shows them to whoever wants to see or forget them.
import { useEffect, useState } from 'react'
import { Button } from '../shell/ui/index.ts'
import { missedWords, putWords, withWord } from './missed-words.ts'

/** Notes the word when it is left standing for a moment, not every letter on the way to it. */
export function useMissed(typed: string, foundNothing: boolean) {
  useEffect(() => {
    if (!foundNothing) return
    const timer = setTimeout(() => putWords(withWord(missedWords(), typed)), 1500)
    return () => clearTimeout(timer)
  }, [typed, foundNothing])
}

export function Missed() {
  const [words, setWords] = useState(missedWords)
  const [isOpen, setOpen] = useState(false)
  const [said, setSaid] = useState('')
  if (words.length === 0) return said ? <p role="status">{said}</p> : null
  return (
    <div className="sh-missed">
      <Button small aria-expanded={isOpen} onPress={() => setOpen(!isOpen)}>
        Words that found nothing: {words.length}
      </Button>
      {isOpen && (
        <>
          <p>{words.join(', ')}</p>
          <p className="quiet small">Only this browser remembers them. They are sent to nobody.</p>
          <div className="sh-row">
            <Button
              small
              onPress={() =>
                void navigator.clipboard.writeText(words.join('\n')).then(
                  () => setSaid('Copied.'),
                  () => setSaid('This browser does not let me copy. Select the words instead.'),
                )
              }
            >
              Copy them
            </Button>
            <Button
              small
              onPress={() => {
                putWords([])
                setWords([])
                setSaid('Forgotten.')
              }}
            >
              Forget them
            </Button>
            <span role="status">{said}</span>
          </div>
        </>
      )}
    </div>
  )
}
