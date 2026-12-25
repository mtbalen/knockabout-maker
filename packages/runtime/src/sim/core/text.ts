// Numbers and yes/no as text. Formulas and drawing both use this, and nothing in it depends on the language of the device.

/** A number as a player sees it: up to 3 decimal places, no trailing zeros, always a point. Never an exponent. */
export function numberText(n: number): string {
  if (!Number.isFinite(n)) return '0'
  if (Math.abs(n) >= 1e21) return BigInt(n).toString()
  // toFixed() is exactly specified: the nearest, and halves away from zero.
  const text = n.toFixed(3).replace(/\.?0+$/, '')
  return text === '-0' ? '0' : text
}
export function asText(value: number | string | boolean): string {
  if (typeof value === 'number') return numberText(value)
  return typeof value === 'string' ? value : value ? 'yes' : 'no'
}
