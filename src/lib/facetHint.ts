import type { FacetCoverage } from '#/data/types'

export function facetHint(meta?: FacetCoverage): string | undefined {
  if (!meta) return 'List coverage and count accuracy unknown.'
  if (!meta.available) return 'Choices unavailable for this filter.'
  const list = meta.partial
    ? 'Partial results.'
    : meta.clipped || meta.upstream_omitted
      ? 'Top values only.'
      : meta.partial == null || meta.upstream_omitted == null
        ? 'List coverage unknown.'
        : ''
  const counts =
    meta.partial || (meta.count_error_upper_bound ?? 0) > 0
      ? 'Counts may be approximate.'
      : meta.count_error_upper_bound == null || meta.partial == null
        ? 'Count accuracy unknown.'
        : ''
  return (list + ' ' + counts).trim() || undefined
}
