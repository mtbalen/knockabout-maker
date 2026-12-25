import { isTraitType, TRAITS } from '../catalogue/index.ts'
import type { SceneId } from '../document.ts'
import { namesCopies } from '../ids.ts'
import { copiesExist, type ProjectIndex } from '../project-index.ts'
import { short } from '../validate/findings.ts'
import type { FormulaScope } from './check.ts'
import { COPY_READS, GAME_READS } from './names.ts'
import type { FormulaType, NameNode } from './types.ts'

const own = <T>(table: Readonly<Record<string, T>>, key: string | undefined): T | undefined =>
  key !== undefined && Object.hasOwn(table, key) ? table[key] : undefined

/**
 * Where a formula stands. A scene id: a scene's own rules and Copies. 'shared': the shared Rulebook, which
 * may not use Scene Values. 'thing': the words of a text Thing, which can be placed in any scene.
 */
export type FormulaPlace = SceneId | 'shared' | 'thing'

export function projectScope(index: ProjectIndex, place: FormulaPlace): FormulaScope {
  return {
    nameType(node: NameNode): { type: FormulaType } | { problem: string } {
      const [first, second, ...rest] = node.path
      if (namesCopies(node.id)) {
        if (!copiesExist(index, node.id)) return { problem: 'This Thing or Group is missing.' }
        if (first === undefined || rest.length > 0) return { problem: 'This name is not complete.' }
        if (isTraitType(first)) {
          const spec = TRAITS[first]
          const setting = own(spec.settings, second)
          if (setting) {
            return { type: setting.type === 'number' || setting.type === 'yesNo' ? setting.type : 'text' }
          }
          const reading = own(spec.readings, second)
          return reading ? { type: reading } : { problem: `${spec.name} has no “${second ?? ''}”.` }
        }
        if (second !== undefined) return { problem: `There is no trait called “${first}”.` }
        const property = own(COPY_READS, first)
        if (property) return { type: property }
        const value = index.values.get(first)
        if (!value) return { problem: 'This Value is missing.' }
        if (value.home === 'project' || value.home === 'scene') {
          return { problem: `${short(value.def.name)} does not belong to a Copy.` }
        }
        return { type: value.def.type }
      }
      if (node.as) return { problem: 'Only a Thing can be “other” or “new”.' }
      if (node.id.startsWith('v_')) {
        const value = index.values.get(node.id)
        if (!value) return { problem: 'This Value is missing.' }
        if (first !== undefined) return { problem: 'A Value has nothing inside it to read.' }
        if (value.home === 'project') return { type: value.def.type }
        if (value.home === 'scene') {
          if (place === 'shared') return { problem: 'Shared rules cannot use the Values of one scene.' }
          if (place !== 'thing' && value.owner !== place) {
            return { problem: `${short(value.def.name)} belongs to another scene.` }
          }
          return { type: value.def.type }
        }
        return { problem: `Say whose ${short(value.def.name)} you mean.` }
      }
      const type = second === undefined ? own(own(GAME_READS, node.id) ?? {}, first) : undefined
      return type ? { type } : { problem: 'There is nothing with this name.' }
    },
  }
}
