import { pageSsr } from '#/lib/pageSsr'
import { Grid } from '@astryxdesign/core/Grid'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { IndicatorList } from '#/components/EntityBlocks'
import { usePageQuery } from '#/lib/query'
import { identityQuery } from '#/data/resources'
import { useIsAdmin } from '#/lib/session'

const parent = getRouteApi('/_layout/identities/$id')

export const Route = createFileRoute('/_layout/identities/$id/indicators')({
  ssr: pageSsr,
  component: TabView,
  pendingComponent: TabView,
})

/** Each list is paged and searched on the server, so the tab never holds
 * the identity's full indicator lists (tens of thousands of values). */
function TabView() {
  const id = parent.useParams().id
  // The identity document carries the full counts (its lists are previews).
  const counts = usePageQuery(identityQuery(id))?.identity.indicatorCounts
  // A viewer reads the accounts only; the backend removes the passwords (APIARY#3976).
  const isAdmin = useIsAdmin()
  return (
    <Grid columns={{ minWidth: 300, repeat: 'fit' }} gap={4}>
      <IndicatorList
        title="Fingerprints"
        kind="fingerprints"
        identity={id}
        count={counts?.fingerprints}
      />
      <IndicatorList
        title="Payloads"
        kind="payloads"
        identity={id}
        count={counts?.payloads}
      />
      <IndicatorList
        title={isAdmin ? 'Credential pairs' : 'Accounts tried'}
        kind="credentials"
        identity={id}
        count={counts?.credentials}
      />
      <IndicatorList
        title="Sensors"
        kind="sensors"
        identity={id}
        count={counts?.sensors}
      />
    </Grid>
  )
}
