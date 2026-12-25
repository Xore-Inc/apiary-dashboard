import { pageSsr } from '#/lib/pageSsr'
import { Pending } from '#/components/Pending'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { Outlet, createFileRoute, notFound } from '@tanstack/react-router'
import { AckButton } from '#/components/details/Alert'
import { EntityFrame } from '#/components/EntityFrame'
import { entityTabs } from '#/components/ViewTabs'
import type { ViewTab } from '#/components/ViewTabs'
import { NotFound } from '#/components/NotFound'
import { SeverityToken } from '#/components/SeverityToken'
import { ensure, usePageQuery } from '#/lib/query'
import { alertDetailQuery } from '#/data/resources'
import { browserTimeZone } from '#/lib/browserZone'
import { useShownAcknowledged } from '#/lib/alertIntent'

export const Route = createFileRoute('/_layout/alerts/$key')({
  ssr: pageSsr,
  staticData: {
    viewTabs: entityTabs({
      label: 'Alert views',
      basePath: (params) => `/alerts/${encodeURIComponent(params.key)}`,
      tabs: tabsFor,
    }),
  },
  loader: async ({ params, context }) => {
    const detail = await ensure(
      context,
      alertDetailQuery(params.key, browserTimeZone()),
    )
    if (!detail) throw notFound()
    return detail
  },
  notFoundComponent: () => (
    <NotFound
      title="Alert"
      description="No alert of this class is on record."
    />
  ),
  component: AlertLayout,
  pendingComponent: AlertLayout,
})

/** Title, severity with who says so, state and the acknowledge button: the
 * first line of the page. The rest is the tabs'. */
function AlertLayout() {
  const { key } = Route.useParams()
  const alert = usePageQuery(alertDetailQuery(key, browserTimeZone()))
  const shown = useShownAcknowledged()
  const acknowledged = alert ? shown(key, alert.acknowledged) : false
  return (
    <EntityFrame
      kind={alert ? `Alert · ${alert.label}` : 'Alert'}
      title={<Pending width={320}>{alert?.title}</Pending>}
      basePath={`/alerts/${encodeURIComponent(key)}`}
      tokens={
        alert && (
          <>
            <SeverityToken severity={alert.severity || undefined} />
            {alert.severity_from && (
              <Text type="supporting">{alert.severity_from}</Text>
            )}
            <Token
              label={acknowledged ? 'acknowledged' : 'new'}
              size="sm"
              color={acknowledged ? 'gray' : 'orange'}
            />
          </>
        )
      }
      actions={
        alert && <AckButton group={{ acknowledged, members: [{ key }] }} />
      }
    >
      <Outlet />
    </EntityFrame>
  )
}

/** The top-bar tabs: static until the loader data arrives, then with counts. */
function tabsFor(loaded: unknown): ViewTab[] {
  if (!loaded)
    return [
      { id: 'overview', label: 'Overview' },
      { id: 'members', label: 'Members' },
      { id: 'evidence', label: 'Evidence' },
    ]
  const alert = loaded as ReturnType<typeof Route.useLoaderData>
  return [
    { id: 'overview', label: 'Overview' },
    { id: 'members', label: 'Members', count: 1 },
    {
      id: 'evidence',
      label: 'Evidence',
      count: alert.sources.length + alert.files.length,
    },
  ]
}
