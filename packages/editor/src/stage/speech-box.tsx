import { indexProject, type Scene } from '@knockabout/model'
import { drawSpeech } from '@knockabout/runtime'
import { useEffect, useRef } from 'react'
import { wordsToText } from '../rulebook/formula-text.ts'
import { groundOf } from '../rulebook/sentence.ts'
import { useBench, useLocal, useProject, useView } from '../shell/ui/index.ts'
import { startFrame, toPane } from './geometry.ts'
import type { Hand } from './hand.ts'
import { pointing } from './pointing.ts'

/** The line being written, in the real box, where the game would show it. */
export function SpeechBox({ hand, scene }: { hand: Hand; scene: Scene }) {
  const speech = useLocal(pointing, (now) => now.speech)
  const { tell } = useBench()
  const project = useProject((now) => now.project)
  const camera = useView((view) => view.cameras[view.scene]) ?? hand.camera()
  const size = useLocal(hand.state, (now) => now.size)
  const paper = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!speech) return
    let gone = false
    const who = speech.who?.ref
    const speaker = [...project.things, ...project.groups].find(({ id }) => id === who)
    const thing = project.things.find(({ id }) => id === who)?.id ?? null
    // A Value in the words shows its name, [Score], as in the field. So a letter's place means the same in both.
    const { id: book } = scene
    const reading = { project, index: indexProject(project), book, ground: groundOf(project, book) }
    const read = (words: string | { f: string }) => wordsToText(reading, words)
    const content = {
      ...{ box: 0, thing, speaker: speaker?.name ?? '', highlight: 1 },
      ...{ text: read(speech.text), choices: speech.choices.map(read) },
    }
    drawSpeech(content, project.viewSize).then(
      ({ picture, stopsAt }) => {
        const on = paper.current
        if (!gone && on) {
          on.width = picture.width
          on.height = picture.height
          on.getContext('2d')?.drawImage(picture, 0, 0)
          speech.onFit?.(stopsAt)
        }
        picture.close()
      },
      () => {
        if (!gone) tell('This browser cannot show the speech box here. The game is not affected.')
      },
    )
    return () => {
      gone = true
    }
  }, [speech, project, scene, tell])
  if (!speech) return null
  const { x0, y0, x1, y1 } = startFrame(project, scene)
  const [a, b] = [toPane({ x: x0, y: y0 }, camera, size), toPane({ x: x1, y: y1 }, camera, size)]
  return (
    // biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas takes no focus, and the field says the same words
    <canvas
      ref={paper}
      className="speech"
      aria-hidden="true"
      style={{ left: a.x, top: a.y, width: b.x - a.x, height: b.y - a.y }}
    />
  )
}
