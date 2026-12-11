import { textParam } from '#/lib/searchParams'
import { createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { clusterHref, isClusterKind } from '#/lib/entities'
import type { ClusterKind } from '#/data/types'

// Moved to the cluster (or ASN) entity page (epic #25).
export const Route = createFileRoute('/_layout/investigate/cluster')({
  // Only a known kind is redirected: the target is built from this query
  // string, so anything else would be a 301 to a path the caller chose.
  validateSearch: (
    search: Record<string, unknown>,
  ): { kind?: ClusterKind; value?: string } => ({
    kind: isClusterKind(search.kind) ? search.kind : undefined,
    value: textParam(search.value),
  }),
  beforeLoad: ({ search }) => {
    if (!search.kind || !search.value) throw notFound()
    // nosemgrep: AIK_ts_express_open_redirect -- kind is whitelisted by isClusterKind and clusterHref encodes value, so the target is /clusters/<kind>/... or /asn/AS<n>
    throw redirect({
      href: clusterHref(search.kind, search.value),
      statusCode: 301,
    })
  },
})
