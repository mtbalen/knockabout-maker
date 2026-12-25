// The speech box for people who cannot see it: spec 03 section 8. The picture of it is drawn by the runtime. Here are
// its words, read out politely, and a real button for each choice. Focus never moves to them by itself.
import type { Runtime, SpeechContent } from '@knockabout/runtime'

/** Gives back a way to tell it of a box that was already open, which raises no event. Null: there is none. */
export function mirrorSpeech(runtime: Runtime, home: HTMLElement): (speech: SpeechContent | null) => void {
  const words = document.createElement('p')
  words.className = 'words'
  words.setAttribute('aria-live', 'polite')
  const buttons = document.createElement('div')
  buttons.className = 'choices'
  home.append(words, buttons)
  const tell = (speech: SpeechContent | null) => {
    const hadFocus = buttons.contains(document.activeElement)
    words.textContent = speech ? [speech.speaker, speech.text].filter(Boolean).join(': ') : ''
    const choices = speech?.choices.flatMap((text, i) => (text === '' ? [] : [{ text, i }])) ?? []
    const button = (text: string, reply: 'continue' | 1 | 2 | 3 | 4) => {
      const made = document.createElement('button')
      made.type = 'button'
      made.textContent = text
      made.addEventListener('click', () => speech && runtime.replySpeech(speech.box, reply))
      return made
    }
    buttons.replaceChildren(
      ...(choices.length > 0
        ? choices.map(({ text, i }) => button(text, (i + 1) as 1 | 2 | 3 | 4))
        : speech
          ? [button('Continue', 'continue')]
          : []),
    )
    // The one that was pressed has gone, and focus would be lost with it.
    if (hadFocus) (buttons.querySelector('button') ?? document.querySelector('canvas'))?.focus()
  }
  runtime.on('speech', tell)
  return tell
}
