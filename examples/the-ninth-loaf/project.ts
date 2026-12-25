// The Ninth Loaf, as docs/spec/games/rpg.md designs it. Everything here is data that the editor could have made: Things,
// settings and rules. The words are in story.ts, the village and the cellar in their own files.
import { newProject, type ProjectDoc } from '@knockabout/model'
import { cellar, cellarPaths, room, sluiceBoard } from './cellar.ts'
import { morning, morningPaths, title } from './morning.ts'
import { shared } from './shared.ts'
import { groups, pack, things } from './things.ts'
import { village, villagePaths } from './village.ts'

export { pack }

const number = (id: string, name: string, start = 0, saved = true) => ({
  ...{ id: `v_${id}`, name, type: 'number' as const, start },
  ...(saved ? { saved } : {}),
})
const text = (id: string, name: string, note: string) => ({
  ...{ id: `v_${id}`, name, type: 'text' as const, start: '', saved: true, note },
})
const yesNo = (id: string, name: string, saved = true) => ({
  ...{ id: `v_${id}`, name, type: 'yesNo' as const, start: false },
  ...(saved ? { saved } : {}),
})
const control = (id: string, name: string, role: string, keys: string[], gamepad: string[]) =>
  ({ id, name, player: 1, role, keys, gamepad }) as ProjectDoc['controls'][number]

export function makeProject(): ProjectDoc {
  return {
    ...newProject('p_the_ninth_loaf', 'The Ninth Loaf'),
    ...{ author: 'Knockabout contributors', viewSize: { width: 640, height: 360 } },
    ...{ barColour: '#0b0a14', firstScene: 's_title' },
    scenes: [title, village, cellar, sluiceBoard, room, morning],
    things,
    groups,
    values: [
      {
        ...number('chapter', 'Chapter'),
        note: '1 the start, 2 lantern and key, 3 the loaf, 4 the gate is open, 5 the rota is read, 6 Orla comes along, 7 the end.',
      },
      number('ending', 'Ending'),
      text('seen', 'Endings seen', 'Their numbers, one after another, such as 31.'),
      text('where', 'Where', 'The scene Juno is in or on the way to, in one word.'),
      text('arrive', 'Arrive', 'The name of the Marker where Juno comes in.'),
      text('gears', 'Gears', 'The numbers of the gears Juno has found, such as 12.'),
      { ...number('hearts', 'Hearts', 3, false), note: 'A lost room gives them all back.' },
      { ...number('bram', 'Told Bram'), note: '1 somebody hungry, 2 somebody with no taste.' },
      { ...number('pip', 'Told Pip'), note: '1 listened, 2 said bed, 3 told the truth.' },
      ...[
        yesNo('asked', 'Asked why no crowd'),
        yesNo('petted', 'Knows Crust'),
        yesNo('told', 'Ansel has explained'),
      ],
      ...[yesNo('coin', 'Has the coin'), yesNo('ninth', 'Put the ninth coin in')],
      {
        ...number('flies', 'Fireflies'),
        note: 'How many Juno has woken. Each pushes the dark back a little.',
      },
      { ...number('aim', 'Aim'), saved: false, note: 'The Number of whoever the pointer was pressed on.' },
      { ...text('goal', 'Goal', 'What Juno is after, in a few words.'), saved: false },
      {
        ...text(
          'goal_shown',
          'Goal on the screen',
          'The same, one step later: so a rule can see that it has changed.',
        ),
        saved: false,
      },
      {
        ...yesNo('same_press', 'Same press', false),
        note: 'Yes from the start of a scene until Juno has let go of everything or gone away from the way, so that nobody runs back up the steps by holding on.',
      },
      yesNo('swing', 'Wants to swing', false),
      number('spoke', 'Who spoke last', 0, false),
      yesNo('steps_in', 'Steps in', false),
      yesNo('let_go', 'Has let go', false),
      yesNo('hurry', 'In a hurry', false),
      yesNo('fell', 'Has just fallen', false),
      text('out', 'Murks that have gone out', 'Their numbers, one after another, such as 13.'),
      yesNo('noise', 'Asked Dot about the noise'),
    ],
    controls: [
      control('i_left', 'Left', 'left', ['ArrowLeft', 'KeyA'], ['dpadLeft', 'leftStickLeft']),
      control('i_right', 'Right', 'right', ['ArrowRight', 'KeyD'], ['dpadRight', 'leftStickRight']),
      control('i_up', 'Up', 'up', ['ArrowUp', 'KeyW'], ['dpadUp', 'leftStickUp']),
      control('i_down', 'Down', 'down', ['ArrowDown', 'KeyS'], ['dpadDown', 'leftStickDown']),
      control('i_talk', 'Talk', 'action1', ['Space', 'KeyZ', 'Enter'], ['south']),
      control('i_swing', 'Swing', 'action2', ['KeyX', 'ShiftLeft', 'ShiftRight'], ['west']),
    ],
    paths: [...villagePaths, ...cellarPaths, ...morningPaths],
    tilesets: [],
    sharedRules: { items: shared },
    assets: pack.assets,
  }
}
