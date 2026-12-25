// Valibot's list and record collect every error, so a small hostile file could fill the memory with them.
// These stop once they hold enough. An object has a fixed number of fields, so the total has a limit too.
import * as v from 'valibot'

/** Shown to the maker. After these comes one that says there are more. */
export const MAX_ERRORS = 50
const ENOUGH = MAX_ERRORS + 1

type Schema = v.GenericSchema
type Name = v.BaseSchema<string, string, v.BaseIssue<unknown>>
type Result = v.OutputDataset<unknown, v.BaseIssue<unknown>>
type Run = Schema['~run']

/** Checks each part in turn and gives the errors their place. Returns false when there are enough of them. */
function part(
  result: { value: unknown; typed: boolean; issues?: v.BaseIssue<unknown>[] },
  schema: Schema,
  value: unknown,
  place: { type: 'array' | 'object'; origin: 'key' | 'value'; input: unknown; key: string | number },
  config: Parameters<Run>[1],
  keep: (value: unknown) => void,
): boolean {
  const inner = schema['~run']({ value }, config)
  if (!inner.typed) result.typed = false
  if (!inner.issues) {
    keep(inner.value)
    return true
  }
  result.issues ??= []
  for (const issue of inner.issues) {
    // An error in a key is about the entry, so it has only this place.
    const path = place.origin === 'key' ? [] : (issue.path ?? [])
    result.issues.push(Object.assign(issue, { path: [{ ...place, value }, ...path] }))
  }
  if (result.issues.length < ENOUGH) return true
  result.typed = false
  return false
}

export function list<T extends Schema>(item: T): v.ArraySchema<T, string> {
  const usual = v.array(item, 'should be a list')
  const run: Run = (dataset, config) => {
    const input = dataset.value
    if (!Array.isArray(input)) return usual['~run'](dataset, config) as Result
    const value: unknown[] = []
    const result = { value, typed: true }
    for (let key = 0; key < input.length; key++) {
      const place = { type: 'array', origin: 'value', input, key } as const
      if (!part(result, item, input[key], place, config, (x) => value.push(x))) break
    }
    return result as Result
  }
  return { ...usual, '~run': run as (typeof usual)['~run'] }
}

export function record<K extends Name, T extends Schema>(name: K, item: T): v.RecordSchema<K, T, undefined> {
  const usual = v.record(name, item)
  const run: Run = (dataset, config) => {
    const input = dataset.value
    if (typeof input !== 'object' || input === null || Array.isArray(input))
      return usual['~run'](dataset, config) as Result
    const value: Record<string, unknown> = {}
    const result = { value, typed: true }
    for (const [key, inside] of Object.entries(input)) {
      const place = { type: 'object', input, key } as const
      const good =
        part(result, name, key, { ...place, origin: 'key' }, config, () => {}) &&
        part(result, item, inside, { ...place, origin: 'value' }, config, (x) => {
          value[key] = x
        })
      if (!good) break
    }
    return result as Result
  }
  return { ...usual, '~run': run as (typeof usual)['~run'] }
}
