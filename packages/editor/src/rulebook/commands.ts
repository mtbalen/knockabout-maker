// Every change the Rulebook makes. Shell hands RULEBOOK_COMMANDS to createBench.
import {
  type Control,
  type CopyPlacement,
  type Id,
  type Layer,
  type ProjectDoc,
  type Rule,
  type SceneId,
  type SettingData,
  type Thing,
  type ThingId,
  TRAITS,
  type TraitType,
  type ValueData,
  type ValueDef,
} from '@knockabout/model'
import { withFiles } from '../sounds/commands.ts'
import { type Files, NO_FILES } from '../sounds/trying.ts'
import { withLayer } from '../stage/on-screen.ts'
import type { AnyCommand, Command, Place } from '../state/index.ts'
import {
  bookOf,
  changeBook,
  changeRow,
  findRow,
  insertRows,
  locate,
  moveRow,
  numbersIn,
  type Row,
  type RowPlace,
  rowsAt,
  setOff,
} from './rule-edits.ts'
import type { Book } from './sentence.ts'

/** "rule 4", "a rule inside rule 4", "the section Endings". */
export function rowName(project: ProjectDoc, id: Id): string {
  const found = locate(project, id)
  if (found) {
    const number = numbersIn(bookOf(project, found.book)?.items ?? []).get(found.top.id)
    const name = `${found.book === 'shared' ? 'shared ' : ''}rule ${number}`
    return found.top.id === id ? name : `a rule inside ${name}`
  }
  for (const { items } of [project.sharedRules, ...project.scenes.map(({ rules }) => rules)]) {
    const row = findRow(items, id)
    if (row?.kind === 'section') return row.name ? `the section ${row.name}` : 'a section'
    if (row?.kind === 'note') return 'a note'
  }
  return 'a rule'
}
const many = (project: ProjectDoc, ids: readonly Id[]) =>
  ids.length === 1 ? rowName(project, ids[0] as Id) : `${ids.length} rules`
const at = (book: Book, ids: readonly Id[]): Place => ({
  ...(book === 'shared' ? {} : { scene: book }),
  selection: { kind: 'rules', ids },
})

/** Puts a changed rule in the place of the old one. `label` says what changed: "change what rule 4 adds". */
export const setRule: Command<{
  book: Book
  rule: Rule
  label?: string
  /** Files that the rule brings with it, such as a sound. They come and go with it in Undo. */
  files?: Files
  /** A Value that a sum in the rule names, and that comes with it. */
  made?: ValueDef
}> = {
  id: 'rulebook.setRule',
  label: (project, { rule, label }) => label ?? `change ${rowName(project, rule.id)}`,
  run: (project, { book, rule, files = NO_FILES, made }) => {
    const whole = withFiles(project, files)
    const there = made ? { ...whole, values: [...whole.values, made] } : whole
    return changeBook(there, book, (rows) => changeRow(rows, rule.id, () => [rule]))
  },
  where: (_, { book, rule }) => at(book, [rule.id]),
}
export const insert: Command<{ book: Book; place: RowPlace; rows: readonly Row[]; label: string }> = {
  id: 'rulebook.insert',
  label: (_, { label }) => label,
  run: (project, { book, place, rows }) => changeBook(project, book, (old) => insertRows(old, place, rows)),
  where: (_, { book, rows }) =>
    at(
      book,
      rows.map(({ id }) => id),
    ),
}
export const remove: Command<{ book: Book; ids: readonly Id[]; label?: string }> = {
  id: 'rulebook.remove',
  label: (project, { ids, label }) => label ?? `delete ${many(project, ids)}`,
  run: (project, { book, ids }) =>
    changeBook(project, book, (rows) => ids.reduce<Row[]>((left, id) => changeRow(left, id, () => []), rows)),
  where: (_, { book, ids }) => at(book, ids),
}
export const move: Command<{ book: Book; id: Id; to: RowPlace }> = {
  id: 'rulebook.move',
  label(project, { book, id, to }) {
    const parent = to.parent === null ? undefined : findRow(bookOf(project, book)?.items ?? [], to.parent)
    const here = rowsAt(bookOf(project, book)?.items ?? [], to.parent).some((row) => row.id === id)
    const into = !here && parent?.kind === 'section' && parent.name ? ` to ${parent.name}` : ''
    return `move ${rowName(project, id)}${into}`
  },
  run: (project, { book, id, to }) => changeBook(project, book, (rows) => moveRow(rows, id, to)),
  where: (_, { book, id }) => at(book, [id]),
}
/** To the end of the shared rules, or out of them to the end of a scene's. */
export const moveToBook: Command<{ from: Book; to: Book; id: Id }> = {
  id: 'rulebook.moveToBook',
  label: (project, { id, to }) => {
    const scene = project.scenes.find((each) => each.id === to)?.name
    return `move ${rowName(project, id)} to ${scene ?? 'the shared rules'}`
  },
  run(project, { from, to, id }) {
    const row = findRow(bookOf(project, from)?.items ?? [], id)
    if (!row) return project
    const without = changeBook(project, from, (rows) => changeRow(rows, id, () => []))
    return changeBook(without, to, (rows) => [...rows, row])
  },
  where: (_, { to, id }) => at(to, [id]),
}
export const turn: Command<{ book: Book; id: Id; off: boolean }> = {
  id: 'rulebook.turn',
  label: (project, { id, off }) => `turn ${rowName(project, id)} ${off ? 'off' : 'on'}`,
  run: (project, { book, id, off }) =>
    changeBook(project, book, (rows) =>
      changeRow(rows, id, (row) => [row.kind === 'note' ? row : setOff(row, off)]),
    ),
  where: (_, { book, id }) => at(book, [id]),
}
export const nameSection: Command<{ book: Book; id: Id; name: string }> = {
  id: 'rulebook.nameSection',
  label: (_, { name }) => (name ? `call the section ${name}` : 'name a section'),
  run: (project, { book, id, name }) =>
    changeBook(project, book, (rows) =>
      changeRow(rows, id, (row) => [row.kind === 'section' ? { ...row, name } : row]),
    ),
  where: (_, { book, id }) => at(book, [id]),
}
/** Takes the heading away and leaves its rules where they are. */
export const openSection: Command<{ book: Book; id: Id }> = {
  id: 'rulebook.openSection',
  label: (project, { id }) => `take away ${rowName(project, id)}`,
  run: (project, { book, id }) =>
    changeBook(project, book, (rows) =>
      changeRow(rows, id, (row) => (row.kind === 'section' ? row.items : [row])),
    ),
  where: (_, { book }) => at(book, []),
}
export const setNote: Command<{ book: Book; id: Id; text: string }> = {
  id: 'rulebook.setNote',
  label: (project, { id }) =>
    findNote(project, id) ? 'change a note' : `write a note on ${rowName(project, id)}`,
  run: (project, { book, id, text }) =>
    changeBook(project, book, (rows) =>
      changeRow(rows, id, (row) => {
        if (row.kind === 'note') return [{ ...row, text }]
        if (row.kind === 'section') return [row]
        const { note: _, ...rest } = row
        return [text ? { ...rest, note: text } : rest]
      }),
    ),
  where: (_, { book, id }) => at(book, [id]),
}
const findNote = (project: ProjectDoc, id: Id) =>
  [project.sharedRules, ...project.scenes.map(({ rules }) => rules)].some(
    ({ items }) => findRow(items, id)?.kind === 'note',
  )

/** Several rules at once, such as a question and the rules that wait for its answer. */
export const setRules: Command<{ rules: readonly Rule[]; label: string }> = {
  id: 'rulebook.setRules',
  label: (_, { label }) => label,
  run: (project, { rules }) =>
    rules.reduce((now, rule) => {
      const found = locate(now, rule.id)
      return found ? changeBook(now, found.book, (rows) => changeRow(rows, rule.id, () => [rule])) : now
    }, project),
  where: (project, { rules: [first] }) =>
    first ? at(locate(project, first.id)?.book ?? 'shared', [first.id]) : {},
}
/** All the rows of a Rulebook, for changes that touch several places at once. */
export const setRows: Command<{ book: Book; rows: readonly Row[]; label: string; show?: Id }> = {
  id: 'rulebook.setRows',
  label: (_, { label }) => label,
  run: (project, { book, rows }) => changeBook(project, book, () => [...rows]),
  where: (_, { book, show }) => at(book, show ? [show] : []),
}
export const shareRules: Command<{ scene: SceneId; on: boolean }> = {
  id: 'rulebook.shareRules',
  label: (project, { scene, on }) =>
    `${on ? 'use' : 'leave out'} the shared rules in ${project.scenes.find(({ id }) => id === scene)?.name ?? 'a scene'}`,
  run: (project, { scene, on }) => ({
    ...project,
    scenes: project.scenes.map((each) => (each.id === scene ? { ...each, useSharedRules: on } : each)),
  }),
  where: (_, { scene }) => ({ scene }),
}
/** `of`: the Thing that gets it. Without one, it is the whole game's. */
export const addValue: Command<{ def: ValueDef; of?: Id }> = {
  id: 'rulebook.addValue',
  label: (_, { def }) => `make the Value ${def.name}`,
  run: (project, { def, of }) =>
    of === undefined
      ? { ...project, values: [...project.values, def] }
      : {
          ...project,
          things: project.things.map((thing) =>
            thing.id === of ? { ...thing, values: [...thing.values, def] } : thing,
          ),
        },
}
/** What a Value holds when the game starts, wherever it belongs. */
export const setStart: Command<{ id: Id; start: ValueData }> = {
  id: 'rulebook.setStart',
  label: (project, { id, start }) => {
    const all = [project, ...project.scenes, ...project.things, ...project.groups]
    const name = all.flatMap(({ values }) => values).find((each) => each.id === id)?.name ?? 'the Value'
    return `let ${name} start at ${start}`
  },
  run: (project, { id, start }) => {
    const change = <T extends { values: ValueDef[] }>(owner: T): T =>
      owner.values.some((each) => each.id === id)
        ? { ...owner, values: owner.values.map((each) => (each.id === id ? { ...each, start } : each)) }
        : owner
    return {
      ...change(project),
      scenes: project.scenes.map(change),
      things: project.things.map(change),
      groups: project.groups.map(change),
    }
  },
}
/** Off until a rule turns it on. */
export const giveTrait: Command<{
  thing: ThingId
  type: TraitType
  settings?: Record<string, SettingData>
  /** What it listens to, if the game has none yet. */
  controls?: readonly Control[]
}> = {
  id: 'rulebook.giveTrait',
  label: (project, { thing, type }) =>
    `give ${project.things.find(({ id }) => id === thing)?.name ?? 'a Thing'} ${TRAITS[type].name}`,
  run: (project, { thing, type, settings = {}, controls = [] }) => ({
    ...project,
    controls: [...project.controls, ...controls],
    things: project.things.map((each) =>
      each.id === thing && !each.traits.some((has) => has.type === type)
        ? { ...each, traits: [...each.traits, { type, on: false, settings }] }
        : each,
    ),
  }),
}
/** What a Thing is from the start: the trait is on with these settings, and it moves in no other way. */
function withAlways(
  thing: Thing,
  { trait, settings }: { trait: TraitType; settings: Record<string, SettingData> },
): Thing {
  const isMover = TRAITS[trait].mover
  const others = thing.traits.map((each) =>
    each.type === trait
      ? { ...each, on: true, settings: { ...each.settings, ...settings } }
      : isMover && TRAITS[each.type].mover
        ? { ...each, on: false }
        : each,
  )
  const has = thing.traits.some(({ type }) => type === trait)
  return { ...thing, traits: has ? others : [...others, { type: trait, on: true, settings }] }
}
export const setAlways: Command<{
  thing: ThingId
  trait: TraitType
  settings: Record<string, SettingData>
  words: string
  controls?: readonly Control[]
}> = {
  id: 'rulebook.setAlways',
  label: (project, { thing, words }) =>
    `change ${project.things.find(({ id }) => id === thing)?.name ?? 'a Thing'}: ${words}`,
  run: (project, { thing, trait, settings, controls = [] }) => ({
    ...project,
    controls: [...project.controls, ...controls],
    things: project.things.map((each) => (each.id === thing ? withAlways(each, { trait, settings }) : each)),
  }),
}
/** A Thing of words, and one of it on the screen of each of these scenes. */
export const placeWords: Command<{
  thing: Thing
  at: readonly { scene: SceneId; copy: CopyPlacement; layer?: Layer }[]
}> = {
  id: 'rulebook.placeWords',
  label: (_, { thing }) => `add and place ${thing.name}`,
  run: (project, { thing, at }) => ({
    ...project,
    things: [...project.things, thing],
    scenes: project.scenes.map((scene) => {
      const here = at.filter((each) => each.scene === scene.id)
      return here.reduce((made, { layer }) => (layer ? withLayer(made, layer) : made), {
        ...scene,
        copies: [...scene.copies, ...here.map(({ copy }) => copy)],
      })
    }),
  }),
}
/** Puts other names in place of missing ones, all through some rows. */
export const matchNames: Command<{ book: Book; ids: readonly Id[]; from: Id; to: Id; label: string }> = {
  id: 'rulebook.matchNames',
  label: (_, { label }) => label,
  run: (project, { book, ids, from, to }) =>
    changeBook(project, book, (rows) =>
      ids.reduce<Row[]>((now, id) => changeRow(now, id, (row) => [swapId(row, from, to)]), rows),
    ),
  where: (_, { book, ids }) => at(book, ids),
}
/** Swaps an id wherever it stands, inside formulas too. */
export function swapId<T>(value: T, from: Id, to: Id): T {
  if (typeof value === 'string') return (value === from ? to : value) as T
  if (Array.isArray(value)) return value.map((each) => swapId(each, from, to)) as T
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(
    Object.entries(value).map(([key, inner]) => [
      key,
      key === 'f' && typeof inner === 'string'
        ? inner.replace(/\[[^\]"]*\]/g, (name) => name.replace(/[\w-]+/g, (id) => (id === from ? to : id)))
        : swapId(inner, from, to),
    ]),
  ) as T
}

export const RULEBOOK_COMMANDS: readonly AnyCommand[] = [
  setRule,
  insert,
  remove,
  move,
  moveToBook,
  turn,
  nameSection,
  openSection,
  setNote,
  setRules,
  setRows,
  shareRules,
  addValue,
  setStart,
  giveTrait,
  setAlways,
  placeWords,
  matchNames,
]
