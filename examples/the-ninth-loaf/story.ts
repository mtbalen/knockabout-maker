// Every word that is spoken in The Ninth Loaf, as rules, in the order in which they are heard.
// One rule is one turn: when Juno talks to somebody at this point of the story, they say these lines, one after another,
// and perhaps ask something. An answer is a rule of its own.
import type { Rule } from '@knockabout/model'
import { act, any, comment, either, f, is, once, rule, section, value, when } from '../shared/parts.ts'

type Test = Rule['when'][number]
/** The world goes on while they speak: the river can be heard, and the dog wags. */
const freeze = 'sceneCarriesOn'
const curl = (text: string) => text.replaceAll("'", '’')
export const say = (who: string, text: string) =>
  act('speech.say', { who: any(`t_${who}`), text: curl(text), freeze })
export const ask = (who: string, name: string, text: string, ...choices: string[]) =>
  act('speech.ask', {
    ...{ who: any(`t_${who}`), text: curl(text), name, freeze },
    ...Object.fromEntries(choices.map((choice, i) => [`choice${i + 1}`, curl(choice)])),
  })
export const set = (id: string, to: number | string | boolean | { f: string }) =>
  act('value.set', { value: value(`v_${id}`), to })
const n = (id: string, op: string, right: number | string) => is(f(`[v_${id}]`), op, right)
export const chapter = (op: string, at: number) => n('chapter', op, at)
const yes = (id: string) => when('value.isYes', { value: value(`v_${id}`) })
const no = (id: string) => ({ ...yes(id), not: true })
export const called = (who: string) =>
  when('value.isYes', { value: { value: 'v_called', of: any(`t_${who}`) } })
/** How often Juno has talked to them since coming here, this time included. */
const times = (who: string, op: string, count: number) => is(f(`[t_${who}.v_talks]`), op, count)
/** Every second time. */
const even = (who: string) => is(f(`mod([t_${who}.v_talks], 2)`), '=', 0)
const odd = (who: string) => is(f(`mod([t_${who}.v_talks], 2)`), '=', 1)
const answered = (name: string, choice: number) => when('speech.answered', { name, choice })

const talk = (id: string, note: string, tests: Test[], actions: Rule['do']) =>
  rule(`say_${id}`, note, tests, actions)

// ---- Low Sallow
const take = () => [
  say('orla', 'The key. Is that lantern full? Things creep down there. Swing it at them.'),
  say('orla_hiding', "And don't stay longer than you must. Nobody should."),
  set('chapter', 2),
]
const BREAD = ['Is it a good one?', 'What if I eat it?'] as const
export const giveLoaf = (id: string, note: string, tests: Test[]) =>
  talk(
    id,
    note,
    [chapter('=', 2), ...tests],
    [
      say('bram', 'Got the key? Then take this. Tonight’s loaf. The ninth.'),
      ask('bram', 'Loaf', 'If somebody wants it, they can look you in the eye and ask.', ...BREAD),
    ],
  )

const bram = section('bram', 'Bram, the baker', [
  comment(
    'bram',
    'Bram sends Juno to the mayor, hands over the ninth loaf, and at last looks into the flour bin.',
  ),
  talk(
    'bram_first',
    'The first thing anybody says in this game.',
    [called('bram'), chapter('=', 1), n('bram', '=', 0)],
    [
      say('bram', 'Juno! Eight nights, eight loaves. Gone. And not even the good ones.'),
      ask('bram', 'Plain', 'Who steals a plain loaf?', 'Somebody hungry?', 'Somebody with no taste.'),
    ],
  ),
  talk(
    'bram_hungry',
    'Bram remembers this answer: see "They could not knock".',
    [answered('Plain', 1)],
    [
      set('bram', 1),
      say('bram', "Hungry people knock. I'd have given them a good one."),
      say(
        'bram_worried',
        'Wet footprints, every morning. Up from my cellar and down again. Never out the door.',
      ),
      say('bram', "The mayor's asking for my runner. Green roof, past the bell. Go on: run."),
    ],
  ),
  talk(
    'bram_taste',
    'And this one.',
    [answered('Plain', 2)],
    [
      set('bram', 2),
      say('bram_worried', "That's what keeps me up. That, and the flour rattling."),
      say(
        'bram_worried',
        'Wet footprints, every morning. Up from my cellar and down again. Never out the door.',
      ),
      say('bram', "The mayor's asking for my runner. Green roof, past the bell. Go on: run."),
    ],
  ),
  talk(
    'bram_go',
    'Asked again before Juno has seen the mayor.',
    [called('bram'), chapter('=', 1), n('bram', '>', 0)],
    [say('bram', "Green roof. Past the bell. I'd go myself, but I'm shaped like this.")],
  ),
  giveLoaf('bram_loaf', 'Juno has the key. Bram has the bait.', [called('bram')]),
  talk(
    'bram_good',
    'The bread is never the good one.',
    [answered('Loaf', 1)],
    [
      say('bram', "It's a loaf, Juno. Don't you start."),
      say('bram', "Mind the seventh stair. It's the eighth."),
      set('chapter', 3),
    ],
  ),
  talk(
    'bram_eat',
    'Bram counts.',
    [answered('Loaf', 2)],
    [
      say('bram', "Then I'll know. I count."),
      say('bram', "Mind the seventh stair. It's the eighth."),
      set('chapter', 3),
    ],
  ),
  talk(
    'bram_back',
    'Back too soon.',
    [called('bram'), chapter('>=', 3), chapter('<=', 4)],
    [say('bram', "Back already? I'm not paying you. I wasn't paying you before, either.")],
  ),
  talk(
    'bram_flour',
    'If Juno came up the ladder.',
    [called('bram'), chapter('=', 5), times('bram', '=', 1), n('arrive', '=', 'bin')],
    [say('bram', "I've had weevils in there. I've had mice. I've never had a Juno.")],
  ),
  talk(
    'bram_well',
    'Juno knows, and Bram does not.',
    [called('bram'), chapter('=', 5), times('bram', '=', 1)],
    [
      ask(
        'bram',
        'Thief',
        "Well? Who's been having my bread?",
        'Look in your flour bin.',
        'Somebody very tired.',
      ),
    ],
  ),
  talk(
    'bram_bin',
    'The flour has rattled for eight days.',
    [answered('Thief', 1)],
    [
      say('bram_worried', "…Coins. One for every loaf. And I'd blamed the weevils."),
      say('bram_worried', 'My father went down there, some nights. He said it was the yeast.'),
    ],
  ),
  talk(
    'bram_knock',
    'They could not knock: what Bram said at the start comes back.',
    [answered('Thief', 2), n('bram', '=', 1)],
    [
      say('bram_worried', "I said they'd knock. You'd need a hand free for that, wouldn't you."),
      say('bram_worried', 'My father went down there, some nights. He said it was the yeast.'),
    ],
  ),
  talk(
    'bram_sorry',
    'The same, for whoever joked about taste, or never spoke to Bram.',
    [answered('Thief', 2), n('bram', '!=', 1)],
    [
      say('bram_worried', "And I said they'd no taste. That's an apology I'll have to bake."),
      say('bram_worried', 'My father went down there, some nights. He said it was the yeast.'),
    ],
  ),
  talk(
    'bram_breakfast',
    'Bram leaves the choice to Juno.',
    [called('bram'), chapter('>=', 5), chapter('<=', 6), times('bram', '>', 1)],
    [say('bram_worried', 'Whatever you decide, tell me how many for breakfast.')],
  ),
  talk(
    'bram_walk',
    'Bram sees who is walking beside Juno.',
    [called('bram'), chapter('=', 6), times('bram', '=', 1)],
    [say('bram_worried', 'Evening, Orla. …Mind the seventh stair.')],
  ),
])

const orla = section('orla', 'Orla, the mayor', [
  comment(
    'orla',
    'Every line of Orla’s is true. Read them again once you know whose name is second on the rota.',
  ),
  talk(
    'orla_first',
    'The mayor asks for a favour.',
    [called('orla'), chapter('=', 1)],
    [
      say('orla', "Juno Pell. You're quick, and you're discreet."),
      ask('orla', 'Job', 'There is someone under the bakery.', 'The thief?', "I'm mostly quick."),
    ],
  ),
  talk(
    'orla_someone',
    'Orla never says thief.',
    [answered('Job', 1)],
    [
      ask(
        'orla',
        'Crowd',
        'Someone. Send them home. No fuss, no bell, no crowd.',
        'Why no crowd?',
        'Leave it to me.',
      ),
    ],
  ),
  talk(
    'orla_quick',
    'Orla can be funny.',
    [answered('Job', 2)],
    [
      ask(
        'orla',
        'Crowd',
        "Then be quick, and I'll be discreet for both of us. No bell. No crowd.",
        'Why no crowd?',
        'Leave it to me.',
      ),
    ],
  ),
  talk(
    'orla_asked',
    'Orla remembers that Juno asked.',
    [answered('Crowd', 1)],
    [set('asked', true), say('orla_hiding', 'Because I asked nicely.'), ...take()],
  ),
  talk(
    'orla_hoped',
    'Days, says Orla.',
    [answered('Crowd', 2)],
    [
      set('asked', false),
      say('orla_hiding', "I hoped you'd say that. I've been hoping for days."),
      ...take(),
    ],
  ),
  talk(
    'orla_done',
    'Come back too soon.',
    [called('orla'), chapter('>=', 2), chapter('<=', 4), odd('orla')],
    [say('orla_hiding', 'Is it done? Then why are you up here?')],
  ),
  talk(
    'orla_busy',
    'An excuse. It is as thin as it sounds.',
    [called('orla'), chapter('>=', 2), chapter('<=', 4), even('orla')],
    [say('orla_hiding', "I'd have gone myself. I had a… thing. Tonight. And the other nights.")],
  ),
  talk(
    'orla_know',
    'If Juno asked why.',
    [called('orla'), chapter('=', 5), times('orla', '=', 1), yes('asked')],
    [say('orla_found', 'You asked me why no crowd. I very nearly told you.')],
  ),
  talk(
    'orla_know_not',
    'And if not.',
    [called('orla'), chapter('=', 5), times('orla', '=', 1), no('asked')],
    [say('orla_found', 'You never asked me why. I was grateful. Then I was ashamed.')],
  ),
  talk(
    'orla_stair',
    'The truth.',
    [called('orla'), chapter('=', 5), times('orla', '=', 1)],
    [
      say('orla_found', 'My turn came up eight days ago. Every night I got as far as the top stair.'),
      ask(
        'orla_found',
        'Truth',
        "It's a very ordinary stair.",
        'You were frightened.',
        "Ansel's still down there.",
        'The village should know.',
      ),
    ],
  ),
  talk(
    'orla_wall',
    'Why.',
    [answered('Truth', 1)],
    [
      say('orla_found', 'I was seven when the wall went. I still hear it. Mostly at night. Mostly now.'),
      ask(
        'orla_found',
        'Walk',
        'Would you walk down with me? Just as far as the wheel.',
        'Come on, then.',
        'Not yet.',
      ),
    ],
  ),
  talk(
    'orla_counted',
    'Orla knows what it cost.',
    [answered('Truth', 2)],
    [
      say('orla_found', 'I know. I heard every loaf go.'),
      ask(
        'orla_found',
        'Walk',
        'Would you walk down with me? Just as far as the wheel.',
        'Come on, then.',
        'Not yet.',
      ),
    ],
  ),
  talk(
    'orla_again',
    'Asked once more.',
    [called('orla'), chapter('=', 5), times('orla', '>', 1)],
    [
      ask(
        'orla_found',
        'Still',
        "It's louder tonight, isn't it?",
        'Walk down with me.',
        'The village should know.',
        'Not yet.',
      ),
    ],
  ),
  talk(
    'orla_ring',
    'Orla does not stop Juno.',
    [answered('Truth', 3)],
    [say('orla_found', "Then ring it. I'd only stand there holding the rope. I've tried that as well.")],
  ),
  talk(
    'orla_ring_still',
    'The same, asked later.',
    [answered('Still', 2)],
    [say('orla_found', "Then ring it. I'd only stand there holding the rope. I've tried that as well.")],
  ),
  talk(
    'orla_wait',
    'Not yet.',
    [answered('Walk', 2)],
    [say('orla_found', "I'll be here. It's what I'm good at.")],
  ),
  talk(
    'orla_wait_still',
    'Not yet, again.',
    [answered('Still', 3)],
    [say('orla_found', "I'll be here. It's what I'm good at.")],
  ),
  talk(
    'orla_walks',
    'From here on Orla follows Juno.',
    [answered('Walk', 1)],
    [say('orla_found', 'Not too fast. No: fast. No.'), set('chapter', 6)],
  ),
  talk(
    'orla_walks_still',
    'The same, asked later.',
    [answered('Still', 1)],
    [say('orla_found', 'Not too fast. No: fast. No.'), set('chapter', 6)],
  ),
  talk(
    'orla_bread',
    'On the way to the cellar.',
    [called('orla'), chapter('=', 6), odd('orla')],
    [say('orla_found', 'Keep talking. Anything. Bread.')],
  ),
  talk(
    'orla_bread_more',
    'Still on the way.',
    [called('orla'), chapter('=', 6), even('orla')],
    [say('orla_found', "If I turn round, don't be kind about it.")],
  ),
])

const pip = section('pip', 'Pip, who should be in bed', [
  comment('pip', 'Pip has all the clues, and nobody asks a child.'),
  talk(
    'pip_first',
    'Pip knows what Gran said.',
    [called('pip'), chapter('<=', 4), n('pip', '=', 0)],
    [
      say('pip_sleepy', "I'm not up. You're dreaming."),
      ask('pip', 'Gran', 'My gran says the river used to live here.', 'Here where?', 'Bed, Pip.'),
    ],
  ),
  talk(
    'pip_turns',
    'The clue that says it out loud.',
    [answered('Gran', 1)],
    [set('pip', 1), ask('pip', 'Turns', 'Right here. So everybody took turns.', 'Turns at what?')],
  ),
  talk(
    'pip_kettle',
    'As far as Gran went.',
    [answered('Turns', 1)],
    [say('pip', "That's when she went to see to the kettle. We haven't got a kettle.")],
  ),
  talk(
    'pip_bed',
    'Wednesday: Ansel asks about it later.',
    [answered('Gran', 2)],
    [set('pip', 2), say('pip', "Can't. It's too loud. It got loud last Wednesday, and nobody says so.")],
  ),
  talk(
    'pip_rook',
    'Whose dog it is.',
    [called('pip'), chapter('<=', 2), n('pip', '>', 0), times('pip', '=', 2)],
    [
      say('pip', "That's Mr Rook's dog. Mr Rook's gone to stay with his sister."),
      say('pip', "He hasn't got a sister."),
    ],
  ),
  talk(
    'pip_crust',
    'And where the dog has gone.',
    [called('pip'), chapter('>=', 3), chapter('<=', 4), n('pip', '>', 0), times('pip', '=', 1)],
    [say('pip_beaming', 'Crust went down with you! He never goes anywhere. Only to Mr Rook.')],
  ),
  ...[
    "I'm asleep now. This is snoring.",
    'Still asleep. This is a different snore.',
    "I'm having a dream. You're in it. You're being nosy.",
  ].map((words, i) =>
    talk(
      `pip_snore_${i + 1}`,
      'Pip is asleep, each time in another way.',
      [
        ...[called('pip'), chapter('<=', 4), n('pip', '>', 0), is(f('mod([t_pip.v_talks], 3)'), '=', i)],
        either(
          [times('pip', '>', 2)],
          [chapter('<=', 2), times('pip', '=', 1)],
          [chapter('>=', 3), times('pip', '=', 2)],
        ),
      ],
      [say('pip_sleepy', words)],
    ),
  ),
  talk(
    'pip_found',
    'If Juno listened.',
    [called('pip'), chapter('=', 5), times('pip', '=', 1), n('pip', '=', 1)],
    [
      ask(
        'pip',
        'Found',
        'Did you find out? What they took turns at?',
        'Holding up the river.',
        'Ask me tomorrow.',
      ),
    ],
  ),
  talk(
    'pip_noise',
    'And if Juno sent Pip to bed.',
    [called('pip'), chapter('=', 5), times('pip', '=', 1), n('pip', '!=', 1)],
    [
      ask(
        'pip',
        'Found',
        'I did try bed. What IS that noise?',
        "The river. Somebody's holding it up.",
        'Ask me tomorrow.',
      ),
    ],
  ),
  talk(
    'pip_hand',
    'Pip is told, and Bram speaks of it in the morning.',
    [answered('Found', 1)],
    [set('pip', 3), say('pip_beaming', 'By HAND? …Can I have a turn?')],
  ),
  talk(
    'pip_tomorrow',
    'Like everybody else.',
    [answered('Found', 2)],
    [say('pip', "That's what Gran says.")],
  ),
  talk(
    'pip_bit',
    'Pip offers.',
    [called('pip'), chapter('=', 5), times('pip', '>', 1)],
    [say('pip', 'I could hold a bit of it. A small bit.')],
  ),
  talk(
    'pip_mayor',
    'Pip sees the mayor.',
    [called('pip'), chapter('=', 6)],
    [say('pip', "Why's the mayor holding your sleeve?")],
  ),
])

const others = section('others', 'Dot, Wilf and Crust', [
  comment(
    'others',
    'Dot is at the well. Wilf stands on the bridge and has never noticed a river. Crust says what Crust thinks.',
  ),
  talk(
    'dot_first',
    'Dot has seen Juno coming.',
    [called('dot'), chapter('<=', 4), times('dot', '=', 1)],
    [
      ask(
        'dot',
        'Late',
        "You're out late, dear. Is it the bread, or the noise?",
        'The bread.',
        'What noise?',
      ),
    ],
  ),
  talk(
    'dot_bread',
    'Dot has a theory.',
    [answered('Late', 1)],
    [set('noise', false), say('dot', "My money's on Wilf. No alibi, and crumbs.")],
  ),
  talk(
    'dot_noise',
    'Dot has said too much, and remembers it at night.',
    [answered('Late', 2)],
    [set('noise', true), say('dot', 'Did I say noise? I said nice. It’s nice out.')],
  ),
  talk(
    'dot_asked',
    'Dot does remember.',
    [called('dot'), chapter('>=', 5), chapter('<=', 6), times('dot', '=', 1), yes('noise')],
    [say('dot', 'You did ask me about the noise. I did hear you.')],
  ),
  talk(
    'dot_full',
    'A clue, taken for good news.',
    [called('dot'), chapter('<=', 4), times('dot', '>', 1), odd('dot')],
    [say('dot', "The well's never been so full. I've decided it's good news.")],
  ),
  talk(
    'dot_wall',
    'No reason.',
    [called('dot'), chapter('<=', 4), even('dot')],
    [say('dot', "I wouldn't lean on that wall, dear. No reason.")],
  ),
  talk(
    'dot_turn',
    'Dot half knew.',
    [called('dot'), chapter('>=', 5), chapter('<=', 6), odd('dot')],
    [say('dot', "You're wet through, dear. …Oh. Is it our turn already?")],
  ),
  talk(
    'dot_boots',
    'Everybody half knew.',
    [called('dot'), chapter('>=', 5), chapter('<=', 6), even('dot')],
    [say('dot', "My mother kept a pair of boots by the door for it. We weren't to ask.")],
  ),
  talk(
    'wilf_first',
    'Wilf is standing on the bridge.',
    [called('wilf'), chapter('<=', 4), times('wilf', '=', 1)],
    [
      ask(
        'wilf',
        'Bridge',
        "If anybody asks, I'm admiring the bridge.",
        "What's under it?",
        "It's a fine bridge.",
      ),
    ],
  ),
  talk(
    'wilf_under',
    'True, in a way.',
    [answered('Bridge', 1)],
    [say('wilf', 'Another bridge. Upside down.')],
  ),
  talk(
    'wilf_fine',
    'Wilf hears himself say it.',
    [answered('Bridge', 2)],
    [say('wilf', "It is. You'd hardly know why it's there.")],
  ),
  talk(
    'wilf_what',
    'There is no river.',
    [called('wilf'), chapter('<=', 4), times('wilf', '>', 1), odd('wilf')],
    [say('wilf', 'River? What river?')],
  ),
  talk(
    'wilf_up',
    'How Low Sallow talks about it.',
    [called('wilf'), chapter('<=', 4), even('wilf')],
    [say('wilf', "Oh. That. We don't bring it up. It might come up.")],
  ),
  talk(
    'wilf_rota',
    'The whole history of the village.',
    [called('wilf'), chapter('>=', 5), chapter('<=', 6), odd('wilf')],
    [say('wilf', 'We were going to mend that wall. Then we made a rota. It was cheaper.')],
  ),
  talk(
    'wilf_river',
    'Wilf admits it.',
    [called('wilf'), chapter('>=', 5), chapter('<=', 6), even('wilf')],
    [say('wilf', '…All right. River.')],
  ),
  talk(
    'dog_look',
    'The dog knows everything.',
    [called('dog'), chapter('<=', 3), times('dog', '=', 1)],
    [set('petted', true), say('dog', '(Looks at you. Looks at the cellar. Looks at you.)')],
  ),
  talk(
    'dog_door',
    'And says so.',
    [called('dog'), chapter('<=', 3), times('dog', '>', 1), even('dog')],
    [say('dog', '(Would like it known that the door is SHUT.)')],
  ),
  talk(
    'dog_lean',
    'Again and again.',
    [called('dog'), chapter('<=', 3), times('dog', '>', 1), odd('dog')],
    [say('dog', '(Leans on your leg. Is heavier than expected.)')],
  ),
])

const things = section('things', 'The bell, the board and the flour bin', [
  comment(
    'things',
    'Three things in the village can be looked at. The bell is also one of the three ways to end the story.',
  ),
  talk(
    'bell_rope',
    'Nobody rings it.',
    [called('bell'), chapter('<=', 4), odd('bell')],
    [say('bell', 'The rope is tied up high, out of reach of children and bad news.')],
  ),
  talk(
    'bell_paint',
    'A clue, under the paint.',
    [called('bell'), chapter('<=', 4), even('bell')],
    [say('bell', 'RING FOR THE NEXT IN TURN. Somebody has painted over it. Twice.')],
  ),
  talk(
    'bell_pull',
    'One of the three choices.',
    [called('bell'), chapter('=', 5)],
    [ask('bell', 'Pull', 'The knot comes undone as if it had been waiting.', 'Ring it.', 'Leave it.')],
  ),
  talk(
    'bell_orla',
    'With Orla beside Juno, it stays quiet.',
    [called('bell'), chapter('=', 6)],
    [say('bell', 'Orla looks at the rope, and then very hard at a tree.')],
  ),
  talk(
    'sign_arms',
    'Three arms, and one of them is a clue.',
    [called('signpost'), chapter('<=', 4), odd('signpost')],
    [say('signpost', 'MAYOR, up there. BREAD, over there. The third arm points straight down.')],
  ),
  talk(
    'sign_third',
    'Somebody has been at it.',
    [called('signpost'), chapter('<=', 4), even('signpost')],
    [say('signpost', 'The third arm is blank. It has been sanded. Thoroughly.')],
  ),
  talk(
    'sign_river',
    'It never moved.',
    [called('signpost'), chapter('>=', 5), chapter('<=', 6)],
    [say('signpost', 'You can still feel the letters. RIVER. And it does point the right way.')],
  ),
  talk(
    'board_new',
    'What everybody can read.',
    [called('notice_board'), chapter('<=', 4), odd('notice_board')],
    [say('notice_board', 'WANTED: BREAD THIEF. REWARD: TWO BUNS. The two is crossed out. ONE BUN.')],
  ),
  talk(
    'board_old',
    'And what is under it: a clue.',
    [called('notice_board'), chapter('<=', 4), even('notice_board')],
    [say('notice_board', 'There is an older one underneath. “BRING YOUR OWN BOOTS. NO SWAPPING.”')],
  ),
  talk(
    'board_later',
    'The same words, later.',
    [called('notice_board'), chapter('>=', 5), chapter('<=', 6)],
    [say('notice_board', '“BRING YOUR OWN BOOTS. NO SWAPPING.” …Oh.')],
  ),
  talk(
    'bin_rattle',
    'A clue that can be heard.',
    [called('bin'), chapter('<=', 4), odd('bin')],
    [say('bin', 'Flour. It rattles.')],
  ),
  talk(
    'bin_should',
    'And once more.',
    [called('bin'), chapter('<=', 4), even('bin')],
    [say('bin', 'Flour should not rattle.')],
  ),
  talk(
    'bin_nine',
    'All nine.',
    [called('bin'), chapter('>=', 5), chapter('<=', 6), yes('ninth')],
    [say('bin', 'Nine. It hardly rattles at all now.')],
  ),
  talk(
    'bin_ninth',
    'Juno puts the ninth coin in.',
    [called('bin'), chapter('>=', 5), chapter('<=', 6), no('ninth')],
    [set('ninth', true), say('bin', 'Eight coins, all floury. You add the ninth.')],
  ),
])
const by = (who: string, ending: number, first: string, again?: string) => {
  const line = (id: string, tests: Test[], text: string) =>
    talk(
      `day_${who}_${ending}${id}`,
      'By day.',
      [called(who), chapter('=', 7), n('ending', '=', ending), ...tests],
      [say(who, text)],
    )
  return again ? [line('', [odd(who)], first), line('_again', [even(who)], again)] : [line('', [], first)]
}
const dayTalk = section(
  'day_talk',
  'What people say by day, after each of the three mornings',
  [
    comment('day_talk', 'Low Sallow a few hours later. It is allowed to say river now, and mostly does not.'),
    ...by(
      'ansel',
      1,
      "I'd forgotten how much sky there is. It goes right to the edges.",
      'Nine coins, nine loaves. Bram says we’re square. Bram had something in both eyes.',
    ),
    ...by(
      'ansel',
      2,
      'Orla took the lantern down. And a book. Nobody ever told me one could take a book.',
      'I keep listening for Orla. All I can hear is birds. Loud, aren’t they?',
    ),
    ...by(
      'ansel',
      3,
      "There's forty of them down there. Somebody has brought a cushion.",
      'Eleven years on the rota, and I never once thought of ringing the bell.',
    ),
    ...by('orla', 1, "I've put my name under yours. In ink, this time.", 'Lovely weather. …Sorry. Habit.'),
    ...by(
      'orla',
      3,
      "Nobody shouted. I'd got myself all ready for shouting.",
      "I'm eleventh in the queue. I've counted twice. I'm still eleventh.",
    ),
    ...by(
      'pip',
      1,
      "I've SEEN it. It's huge. It's just water, though.",
      "Gran's looking for her boots. She says she isn't.",
    ),
    ...by(
      'pip',
      2,
      "They say the mayor's gone to stay with a sister. I know where the mayor is.",
      "I'm not telling. …Is this how it starts?",
    ),
    ...by(
      'pip',
      3,
      "I'm on the rota! Gran wrote “when you are taller”. I'm standing on a brick.",
      "I've been taller since breakfast.",
    ),
    ...by('dot', 1, "Well's gone down a foot. I've decided that's good news as well."),
    ...by('dot', 2, 'Somebody ought to say something. …It is a nice day, dear.'),
    ...by('dot', 3, "Mother's boots fit me. I was rather hoping they wouldn't."),
    ...by('wilf', 1, 'Lovely river, that.'),
    ...by('wilf', 2, 'River? …I heard it, you know. All night. Lovely bridge.'),
    ...by('wilf', 3, "I'm last in the queue. I keep letting people go first. I'm very polite."),
    ...by('bell', 1, 'The rope is tied up again. Not quite so high.'),
    ...by('bell', 2, 'The rope is still tied up. The knot is very neat. It is the mayor’s.'),
    ...by('bell', 3, 'RING FOR THE NEXT IN TURN. Somebody has scraped all the paint off. Twice.'),
    ...by('notice_board', 1, 'FOUND: ONE ANSEL. REWARD: PAID, IN BUNS.'),
    ...by('notice_board', 2, 'The notice is gone. Somebody has crossed out the NO in NO SWAPPING.'),
    ...by('notice_board', 3, 'A rota. Two sheets, forty names. The ink is still wet.'),
    ...by('signpost', 1, 'Somebody has written on the third arm, in pencil: river, sort of.'),
    ...by('signpost', 2, 'The third arm still points straight down. There is a jam sandwich on it.'),
    ...by('signpost', 3, 'The third arm has been painted. RIVER. MIND YOUR HEAD.'),
    talk(
      'day_bin',
      'Nothing rattles.',
      [called('bin'), chapter('=', 7)],
      [say('bin', 'Flour. It sounds a little lonely.')],
    ),
    talk(
      'day_dog',
      'Asleep.',
      [called('dog'), chapter('=', 7)],
      [say('dog', '(Asleep. One ear is still on duty.)')],
    ),
    ...(
      [
        [1, 'Ansel ate four. Good ones. I stood there and watched.'],
        [2, "I'm on tonight. I've packed a loaf. A good one. I'm only human."],
        [3, "Forty breakfasts. I've run out of plain ones. Imagine."],
      ] as const
    ).map(([ending, text]) =>
      talk(
        `day_bram_${ending}`,
        'Bram first says how it is.',
        [called('bram'), chapter('=', 7), n('ending', '=', ending), odd('bram')],
        [say('bram_pleased', text)],
      ),
    ),
    talk(
      'day_bram_ask',
      'And then asks what now.',
      [called('bram'), chapter('=', 7), even('bram')],
      [
        ask(
          'bram',
          'Day',
          "Well? You've got the look of somebody who'd do it differently.",
          'The last choice again.',
          'No. Just looking.',
          'Enough for today.',
        ),
      ],
    ),
  ],
  true,
)
export const villageTalk = [bram, orla, pip, others, things, dayTalk]

// ---- Ansel's room
const NOW = ['Give me the wheel.', "I'll talk to Orla.", "I'll ring the bell."] as const
const story = () => [
  set('told', true),
  set('coin', true),
  say('ansel_hopeful', "Is that the ninth? Then here's the ninth coin. Put it with the others."),
  say('ansel', 'Behind this wheel is a river. On top of us is your village. Somebody leans.'),
  say('ansel', "A shift is one day. I've done nine. It's on the rota, if you can bear to look."),
]
export const anselTalk = section('ansel', 'Ansel, and the rota', [
  comment(
    'ansel',
    'The middle of the story. Ansel explains, the rota gives it away, and then it is for Juno to choose.',
  ),
  talk(
    'ansel_first',
    'Nine days alone.',
    [called('ansel'), chapter('=', 4), no('told')],
    [
      say('ansel_hopeful', 'Crust! Oh, you daft old rug. Has anybody fed you?'),
      ask(
        'ansel',
        'Relief',
        "Don't mind if I don't get up. Is it Wednesday? Say you're the relief.",
        'Are you the thief?',
        'Relief from what?',
        'I brought a loaf.',
      ),
    ],
  ),
  talk(
    'ansel_thief',
    'Not a thief.',
    [answered('Relief', 1)],
    [
      say('ansel', "One loaf, one coin, every night, in the flour. That's no thief. That's a customer."),
      ...story(),
    ],
  ),
  talk(
    'ansel_what',
    'The wheel answers for itself.',
    [answered('Relief', 2)],
    [
      act('camera.shake', { strength: 3, seconds: 0.5 }),
      say('ansel', 'Put your hand on the wall. …That. Relief from that.'),
      ...story(),
    ],
  ),
  talk(
    'ansel_loaf',
    'Bram never leaves the good ones out.',
    [answered('Relief', 3)],
    [say('ansel_hopeful', "A plain one. …No, it's lovely. It's just that they're always plain."), ...story()],
  ),
  talk(
    'ansel_rota',
    'If Juno has not looked yet.',
    [called('ansel'), chapter('=', 4), yes('told')],
    [say('ansel', "On the wall, there. It's not a long read.")],
  ),
  talk(
    'rota_early',
    'The rota means nothing yet.',
    [called('rota'), chapter('=', 4), no('told')],
    [say('rota', 'A list of names. The ink has run.')],
  ),
  talk(
    'rota_again',
    'Juno looks again.',
    [called('rota'), chapter('>=', 5)],
    [say('rota', 'It still says Orla Tench.')],
  ),
  talk(
    'rota_read',
    'Everything turns round here. The music stops.',
    [called('rota'), chapter('=', 4), yes('told')],
    [
      act('music.stop'),
      say('rota', 'ANSEL ROOK. ORLA TENCH. BRAM DOW. One day each.'),
      say('rota', 'The second name is underlined. Twice.'),
      say('ansel_gentle', "Don't be hard on Orla. Orla was seven when the wall went, and down here with me."),
      ask('ansel', 'Now', "So. That's everything. What now?", ...NOW),
      set('chapter', 5),
    ],
  ),
  talk(
    'ansel_dog',
    'If Juno made friends with Crust.',
    [called('ansel'), chapter('=', 5), times('ansel', '=', 1), yes('petted')],
    [say('ansel_hopeful', "Crust says you're all right. Crust doesn't say that about anybody.")],
  ),
  talk(
    'ansel_still',
    'The choice, asked again.',
    [called('ansel'), chapter('>=', 5)],
    [ask('ansel', 'Now', "Still here. So's the river. What's it to be?", ...NOW)],
  ),
  talk(
    'ansel_sure',
    'The first of the three choices.',
    [answered('Now', 1)],
    [ask('ansel', 'Sure', "It's cold, it's dull, and it's till noon. Sure?", "I'm sure.", 'Let me think.')],
  ),
  talk(
    'ansel_think',
    'There is time.',
    [answered('Sure', 2)],
    [say('ansel', "Think all you like. I'm not going anywhere.")],
  ),
  talk(
    'ansel_orla',
    'The second.',
    [answered('Now', 2)],
    [say('ansel_gentle', 'Go gently. Take the ladder: it comes up in the flour. Sorry about that.')],
  ),
  talk(
    'ansel_bell',
    'The third.',
    [answered('Now', 3)],
    [
      say('ansel', "That'll wake the lot of them. I suppose that's what it's for."),
      say('ansel', "Take the ladder. It's quicker. It comes up in the flour. Sorry."),
    ],
  ),
])

// ---- The morning
/** The good news and the bad news have a face each. */
const GLAD = /^(Ansel slept|Pip|Orla’s in|Orla's in|The next name|Orla went)/
const line = (ending: number, i: number, text: string, more: Test[] = []) =>
  rule(
    `morning_${ending}_${i}`,
    i === 1 ? 'Bram tells how it went.' : 'And goes on.',
    [when('timer.finishes', { name: 'Speak' }), n('ending', '=', ending), ...more],
    [say(GLAD.test(text) ? 'bram_pleased' : 'bram_worried', text)],
  )
const LINES: Record<number, string[]> = {
  1: [
    'Ansel slept in a real bed. Crust slept on Ansel.',
    "Juno's on the wheel till noon. Fastest legs in the village, standing still for us.",
    'The mayor came for bread. We talked about the weather.',
    "Pip's taking breakfast down. The good one.",
  ],
  2: [
    'Orla went down at midnight with the lantern lit. I saw it go.',
    "Nobody else did. I haven't said anything. We're good at that, here.",
    'Juno sat at the top till it got light. Somebody ought to be there, Juno said.',
    "The next name is mine. I've baked early.",
  ],
  3: [
    'Forty people went down those stairs. Nobody said much. It’s a loud river.',
    'Two families packed a cart and left. Nobody blamed them.',
    "Orla's in the queue. Not at the front.",
    'The new rota needed a second sheet.',
  ],
}
export const morningTalk = section('morning', 'What Bram says', [
  comment(
    'morning',
    'Three mornings. Each has something to be sorry for and something to be glad of. The last line is always the same.',
  ),
  ...Object.entries(LINES).flatMap(([ending, lines]) =>
    lines.map((text, i) => line(Number(ending), i + 1, text)),
  ),
  line(3, 5, 'Pip signed it. In jam.', [n('pip', '=', 3)]),
  rule(
    'morning_last',
    'The same in every morning.',
    [when('timer.finishes', { name: 'Speak' })],
    [say('bram_pleased', 'Nine loaves gone. Nine coins in the flour bin.')],
  ),
])
export { answered, n as number, no, once, times, yes }
