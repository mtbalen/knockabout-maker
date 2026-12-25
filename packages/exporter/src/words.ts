// Every sentence a maker can see. For a twelve-year-old: what happened, where the work stands, what to do.
import { showName } from '@knockabout/format'
import type { Asset, ProjectDoc, RuleId } from '@knockabout/model'
import { allRules } from '@knockabout/model'

export const CANNOT =
  'Something in this game is broken, so it cannot be exported. Your work is still here. Undo your last change and try again.'

const list = (names: readonly string[], most = 3) => {
  const shown = names.slice(0, most)
  const more = names.length - shown.length
  if (more > 0) return `${shown.join(', ')} and ${more} more`
  return shown.length < 2 ? (shown[0] ?? '') : `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`
}
export function unfinishedWords(project: ProjectDoc, unfinished: ReadonlySet<RuleId>): string[] {
  if (unfinished.size === 0) return []
  const books = new Set(
    allRules(project).flatMap(({ rule, book }) => (unfinished.has(rule.id) ? [book] : [])),
  )
  const names = [
    ...(books.has('shared') ? ['the shared rules'] : []),
    ...project.scenes.filter(({ id }) => books.has(id)).map(({ name }) => showName(name)),
  ]
  const [is, it] = unfinished.size === 1 ? ['1 rule is', 'it'] : [`${unfinished.size} rules are`, 'them']
  return [`${is} not finished, in ${list(names)}. The game leaves ${it} out.`]
}
export function missingWords(assets: readonly Asset[]): string[] {
  const kinds = [
    ['image', 'Pictures', 'A chequered square shows instead.'],
    ['sound', 'Sounds', 'They will be silent.'],
    ['music', 'Music', 'It will be silent.'],
    ['font', 'Fonts', 'Another font is used instead.'],
  ] as const
  return kinds.flatMap(([kind, words, instead]) => {
    const names = assets.filter((asset) => asset.kind === kind).map(({ name }) => showName(name))
    return names.length === 0 ? [] : [`${words} missing or damaged: ${list(names)}. ${instead}`]
  })
}
export const sizeWords = (bytes: number): string => {
  if (bytes < 1000) return `${bytes} bytes`
  if (bytes < 1e6) return `${Math.round(bytes / 1000)} KB`
  return `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`
}
export const LARGE = 'This is a large file. Some phones and email services may refuse it.'
