// Free text from the URL. The router parses search values as JSON, so a
// hand-typed `?q=192` or `?q=198.51` (an IP prefix) arrives as a number;
// it is still text the operator typed.
export function textParam(value: unknown): string | undefined {
  if (typeof value === 'string') return value.trim() ? value : undefined
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return undefined
}

/** Values kept in one search param as a comma list (?sensor=a,b), so single
 * deep links like ?sensor=a keep working. */
export const listParam = (raw: unknown): string[] =>
  typeof raw === 'string'
    ? (raw.match(/[^,]+/g) ?? [])
    : typeof raw === 'number'
      ? [String(raw)]
      : []
export const toParam = (values: string[]): string | undefined =>
  values.length ? values.join(',') : undefined
/** Like toParam, but a single number stays a number, so the URL reads
 * ?port=22 rather than the router's quoted ?port="22". */
export const toNumericParam = (values: string[]): string | number | undefined =>
  values.length === 1 && /^\d+$/.test(values[0])
    ? Number(values[0])
    : toParam(values)
