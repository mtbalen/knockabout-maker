import type { ProjectDoc, ProjectIndex, Rule, SceneId, Thing } from '@knockabout/model'
import { touchOf } from '../rulebook/index.ts'

const written = new WeakMap<Rule, string>()
const textOf = (rule: Rule) => {
  const known = written.get(rule)
  if (known !== undefined) return known
  const text = JSON.stringify(rule)
  written.set(rule, text)
  return text
}
const rulesOf = (project: ProjectDoc) =>
  [project.sharedRules, ...project.scenes.map(({ rules }) => rules)].map(({ items }) =>
    items
      .flatMap((item) => (item.kind === 'section' ? item.items : [item]))
      .filter((item): item is Rule => item.kind === 'rule'),
  )
/**
 * How many rules speak of this Thing, by name or through a Group: `here` as the Rulebook counts them for this scene,
 * its own and the shared ones it uses, and `elsewhere` in the other scenes.
 */
export function ruleCounts(index: ProjectIndex, scene: SceneId, id: string) {
  const { project } = index
  const [shared = [], ...own] = rulesOf(project)
  const count = (rules: readonly Rule[]) => rules.filter((rule) => touchOf(index, rule, id) !== null).length
  let [here, elsewhere] = [0, 0]
  project.scenes.forEach((each, i) => {
    if (each.id === scene) here += count(own[i] ?? []) + (each.useSharedRules ? count(shared) : 0)
    else elsewhere += count(own[i] ?? [])
  })
  return { here, elsewhere }
}
/** How many top rules name this Thing itself, in every scene, and would be unfinished without it. */
export function rulesAbout(project: ProjectDoc, id: string): number {
  // An id is never part of another: they are all of one length, or end at a quote, a dot or a bracket.
  const named = new RegExp(`["\\[]${id}["\\].]`)
  return rulesOf(project)
    .flat()
    .filter((rule) => named.test(textOf(rule))).length
}
/** What to say of a Thing that was made out of another one, whose rules do not know it. */
export function apartWords(project: ProjectDoc, from: Thing, twin: Thing): string {
  const rules = rulesAbout(project, from.id)
  const words = `${twin.name} is a Thing of its own now.`
  if (rules === 0) return words
  return `${words} ${rules === 1 ? `The rule about ${from.name} does` : `The ${rules} rules about ${from.name} do`} not go for it.`
}
