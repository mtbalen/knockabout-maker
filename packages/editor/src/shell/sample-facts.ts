// What is in a finished game, for its card on Home. Read when the editor is built, so that no card can be wrong.
import { allRules, type ProjectDoc } from '@knockabout/model'

export interface SampleFile {
  title: string
  /** Beside the page. Fetched only when it is chosen. */
  file: string
  bytes: number
  rules: number
  /** Everyone else whose pictures and sounds are in it. All of these games are ours. */
  by: string[]
}
export const factsOf = (project: ProjectDoc, file: string, bytes: number): SampleFile => ({
  ...{ title: project.title, file, bytes },
  // As the Rulebook has them: a rule inside a rule is one more, with its own When and Do.
  rules: allRules(project).length,
  by: [...new Set([project.author, ...project.assets.map(({ author }) => author)])].filter(
    (name) => name && name !== OURS,
  ),
})

/** What we call ourselves in the credits of a game. */
const OURS = 'Knockabout contributors'
/** A first game of one's own has five or ten rules. */
const MANY_RULES = 60
const megabytes = (bytes: number) => `${Math.max(1, Math.round(bytes / 1e6))}\u00a0MB`
export const sizeWords = ({ rules, bytes }: SampleFile): string =>
  `${rules > MANY_RULES ? 'Large: ' : ''}${rules} ${rules === 1 ? 'rule' : 'rules'}, ${megabytes(bytes)}`
export const fetchWords = ({ bytes }: SampleFile): string => `On its way: ${megabytes(bytes)}…`
