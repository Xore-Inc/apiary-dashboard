import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import {
  PayloadOrigins,
  usePayloadOriginsPage,
} from '#/components/PayloadOrigins'
import type { OriginsSearch } from '#/components/PayloadOrigins'
import { pageSsr } from '#/lib/pageSsr'
import { textParam } from '#/lib/searchParams'

const parent = getRouteApi('/_layout/payloads/$hash')

export const Route = createFileRoute('/_layout/payloads/$hash/origins')({
  ssr: pageSsr,
  validateSearch: (search: Record<string, unknown>): OriginsSearch => ({
    parents: textParam(search.parents),
    children: textParam(search.children),
  }),
  component: TabView,
  pendingComponent: TabView,
})

/** The runs that produced this file, and the files its runs produced (#664). */
function TabView() {
  const { hash } = parent.useParams()
  const search = Route.useSearch()
  const page = usePayloadOriginsPage(hash, search)
  return <PayloadOrigins hash={hash} search={search} page={page} />
}
