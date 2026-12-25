import type { ProjectDoc, Rule, Rulebook, RuleId, SceneId } from '../document.ts'

export interface RulePlace {
  book: SceneId | 'shared'
  /** From the project: ['scenes', 0, 'rules', 'items', 2]. */
  path: (string | number)[]
  rule: Rule
  /** 0 for a top rule. */
  level: number
  /** The rule just above at the same level, which an "otherwise" would follow. A section starts afresh. */
  above: Rule | null
  /** The top rule it is nested in, or itself. */
  top: Rule
}

/** Every rule in a Rulebook, nested ones after their parent, in the order they run. */
export function rulesIn(book: Rulebook, place: SceneId | 'shared', path: (string | number)[]): RulePlace[] {
  const out: RulePlace[] = []
  const visit = (items: Rulebook['items'], at: (string | number)[], level: number, top: Rule | null) => {
    let above: Rule | null = null
    items.forEach((item, i) => {
      if (item.kind === 'section') {
        visit(item.items, [...at, i, 'items'], 0, null)
        above = null
      } else if (item.kind === 'rule') {
        out.push({ book: place, path: [...at, i], rule: item, level, above, top: top ?? item })
        if (item.rules) visit(item.rules, [...at, i, 'rules'], level + 1, top ?? item)
        above = item
      }
    })
  }
  visit(book.items, [...path, 'items'], 0, null)
  return out
}

export function allRules(project: ProjectDoc): RulePlace[] {
  return [
    ...rulesIn(project.sharedRules, 'shared', ['sharedRules']),
    ...project.scenes.flatMap((scene, i) => rulesIn(scene.rules, scene.id, ['scenes', i, 'rules'])),
  ]
}
export function findRule(project: ProjectDoc, id: RuleId): RulePlace | undefined {
  return allRules(project).find((place) => place.rule.id === id)
}
