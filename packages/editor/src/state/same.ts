/**
 * `next`, using the objects of `before` wherever the two hold the same data. If everything is the same, it is `before`
 * itself. Parts that are already shared cost nothing.
 */
export function reuse<T>(before: T, next: T): T {
  if (before === next) return before
  if (typeof before !== 'object' || typeof next !== 'object' || before === null || next === null) return next
  if (Array.isArray(before) !== Array.isArray(next)) return next
  const old = before as Record<string, unknown>
  const now = next as Record<string, unknown>
  const keys = Object.keys(now)
  let same = keys.length === Object.keys(old).length
  const out = (Array.isArray(next) ? [] : {}) as Record<string, unknown>
  for (const key of keys) {
    const had = Object.hasOwn(old, key)
    out[key] = had ? reuse(old[key], now[key]) : now[key]
    if (!had || out[key] !== old[key]) same = false
  }
  return same ? before : (out as T)
}
