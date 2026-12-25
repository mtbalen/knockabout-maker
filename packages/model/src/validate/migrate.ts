/** Goes up by one whenever a field is added, removed or changes meaning. */
export const FORMAT = 1

export type Migration = (json: Record<string, unknown>) => Record<string, unknown>
/**
 * migrations[n] turns format n into n + 1. Pure, kept for ever, and each needs a stored before-and-after
 * file in fixtures/migrations. The step sets "format" itself.
 */
export const MIGRATIONS: Readonly<Record<number, Migration>> = {}

export type MigrateResult =
  | { ok: true; json: Record<string, unknown>; from: number }
  | { ok: false; code: 'no-format' | 'newer-format'; message: string }

export function migrate(
  json: Record<string, unknown>,
  migrations: Readonly<Record<number, Migration>> = MIGRATIONS,
  target = FORMAT,
): MigrateResult {
  const from = json.format
  if (typeof from !== 'number' || !Number.isInteger(from) || from < 1) {
    return {
      ok: false,
      code: 'no-format',
      message: 'This is not a Knockabout project: it has no format number.',
    }
  }
  if (from > target) {
    return { ok: false, code: 'newer-format', message: 'This project was made with a newer Knockabout.' }
  }
  let current = json
  for (let step = from; step < target; step++) {
    const next = migrations[step]
    if (!next) throw new Error(`No migration from format ${step}`)
    current = { ...next(current), format: step + 1 }
  }
  return { ok: true, json: current, from }
}
