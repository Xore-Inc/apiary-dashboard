import { pageSsr } from '#/lib/pageSsr'
import { ActionLink } from '#/components/ActionLink'
import { useState } from 'react'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { VStack } from '@astryxdesign/core/Stack'
import { createFileRoute } from '@tanstack/react-router'
import { searchTabs } from '#/components/ViewTabs'
import { CanaryTokenDialog } from '#/components/dialogs/CanaryTokenDialog'
import { RecordList } from '#/components/RecordList'
import type { CanaryPlacement, CanaryToken, CanaryTrigger } from '#/data/types'
import { formatDateTime, formatTime } from '#/lib/format'
import { EntityLink } from '#/components/EntityLink'
import { ensure, usePageQuery } from '#/lib/query'
import type { ResourceData } from '#/lib/query'
import { canarytokensQuery } from '#/data/resources'
import { useIsAdmin } from '#/lib/session'
import { useHandedState } from '#/lib/useTypedText'

type View = 'deployed' | 'placed' | 'fired'

export const Route = createFileRoute('/_layout/canarytokens/')({
  ssr: pageSsr,
  staticData: {
    viewTabs: searchTabs({
      label: 'Canarytoken views',
      param: 'view',
      tabs: (loaded) => {
        const d = loaded as ResourceData<typeof canarytokensQuery> | undefined
        // Counted by the backend over everything, not over the rows here;
        // left out for this caller: no count rather than a zero.
        return [
          { id: 'deployed', label: 'Minted', count: d?.totals?.minted },
          { id: 'placed', label: 'Placed', count: d?.totals?.placements },
          { id: 'fired', label: 'Fired', count: d?.triggersTotal },
        ]
      },
    }),
  },
  validateSearch: (search: Record<string, unknown>): { view?: View } => ({
    view:
      search.view === 'fired' || search.view === 'placed'
        ? search.view
        : undefined,
  }),
  loader: ({ context }) => ensure(context, canarytokensQuery()),
  component: CanarytokensPage,
  pendingComponent: CanarytokensPage,
})

const tokenColumns: TableColumn<CanaryToken>[] = [
  {
    key: 'createdAt',
    header: 'Created',
    width: pixel(184),
    renderCell: (row) => (
      <Text type="supporting">{formatDateTime(row.createdAt)}</Text>
    ),
  },
  {
    key: 'type',
    header: 'Type',
    width: pixel(120),
    renderCell: (row) => <Token size="sm" label={row.type} />,
  },
  {
    key: 'memo',
    header: 'Memo',
    width: proportional(3),
    renderCell: (row) => row.memo || <Text type="supporting">(no memo)</Text>,
  },
  {
    key: 'placement',
    header: 'Placement',
    width: pixel(136),
    renderCell: (row) => <Text type="supporting">{row.placement}</Text>,
  },
  {
    key: 'retirement',
    header: 'Status',
    width: pixel(152),
    renderCell: (row) =>
      row.retirement ? (
        <Token size="sm" color="orange" label={row.retirement} />
      ) : (
        <Text type="supporting">in service</Text>
      ),
  },
  {
    key: 'url',
    header: 'Token URL',
    width: proportional(2),
    renderCell: (row) => (
      <Text type="code" maxLines={1}>
        {row.url}
      </Text>
    ),
  },
]

const placementColumns: TableColumn<CanaryPlacement>[] = [
  { key: 'label', header: 'Place', width: proportional(2) },
  { key: 'category', header: 'Kind', width: pixel(184) },
  { key: 'team', header: 'Team', width: pixel(120) },
  { key: 'evidence', header: 'Evidence', width: proportional(2) },
  {
    key: 'confirmedAt',
    header: 'When',
    width: pixel(184),
    renderCell: (row) => (
      <Text type="supporting">{formatDateTime(row.confirmedAt)}</Text>
    ),
  },
  { key: 'memo', header: 'Token', width: proportional(3) },
]

const triggerColumns: TableColumn<CanaryTrigger>[] = [
  {
    key: 'triggeredAt',
    header: 'Fired',
    width: pixel(112),
    renderCell: (row) => (
      <Text type="supporting">{formatTime(row.triggeredAt)}</Text>
    ),
  },
  {
    key: 'type',
    header: 'Type',
    width: pixel(120),
    renderCell: (row) => <Token size="sm" color="red" label={row.type} />,
  },
  { key: 'memo', header: 'Token', width: proportional(3) },
  {
    key: 'srcIp',
    header: 'Source',
    width: pixel(136),
    renderCell: (row) => <EntityLink kind="source" id={row.srcIp} />,
  },
  { key: 'location', header: 'Location', width: pixel(144) },
]

function CanarytokensPage() {
  const data = usePageQuery(canarytokensQuery())
  const types = data?.types ?? []
  const { view = 'deployed' } = Route.useSearch()
  const [creating, setCreating] = useHandedState('create open', false)
  const [minted, setMinted] = useState<CanaryToken | null>(null)
  const isAdmin = useIsAdmin()
  // Planting a token is a write: an admin's alone (APIARY#3857).
  const create = isAdmin && (
    <>
      <Button
        data-replay
        label="Create token"
        size="sm"
        onClick={() => setCreating(true)}
      />
      {/* The kinds come with the data; the dialog opens once they are here. */}
      {data && (
        <CanaryTokenDialog
          types={types}
          isOpen={creating}
          onOpenChange={setCreating}
          onCreated={(token) => {
            // The dialog's write invalidated the tokens read (data/writes.ts).
            setMinted(token)
          }}
        />
      )}
    </>
  )

  // The tokens and what fired them are an admin's: anyone else gets the page's
  // place and why it is empty.
  if (!isAdmin)
    return (
      <RecordList
        title="Canarytokens"
        description="Decoy documents, URLs, and hostnames that phone home the moment an attacker touches them."
        rows={[]}
        columns={tokenColumns}
        getId={(row) => row.id}
        getHref={(row) => `/canarytokens/${encodeURIComponent(row.id)}`}
        emptyState={{
          title: 'Admin rights needed',
          description:
            'Only administrators see the canarytokens and what has fired. A hit on one is still listed among the events.',
        }}
      />
    )

  if (view === 'placed')
    return (
      <RecordList
        title="Canarytokens"
        description="Where tokens were put: an administrator's confirmation, or the decoy file writer's record."
        actions={create}
        summary={<Text type="supporting">{data?.totalsText}</Text>}
        rows={data?.placements}
        columns={placementColumns}
        getId={(row) => row.id}
        getHref={(row) =>
          `/canarytokens/${encodeURIComponent(row.tokenId ?? '')}`
        }
        emptyState={{
          title: 'No confirmed placement',
          description:
            'Open a token and confirm where you put it. Creating or downloading one does not place it.',
        }}
      />
    )

  return view === 'deployed' ? (
    <RecordList
      title="Canarytokens"
      description="Decoy documents, URLs, and hostnames that phone home the moment an attacker touches them."
      actions={create}
      summary={
        <VStack gap={2}>
          <Text type="supporting">{data?.totalsText}</Text>
          {minted && (
            <Banner
              status="success"
              title={`Token created: ${minted.memo}`}
              description={minted.url}
              isDismissable
              onDismiss={() => setMinted(null)}
              endContent={
                <ActionLink
                  href={`/canarytokens/${encodeURIComponent(minted.id)}`}
                >
                  Open token
                </ActionLink>
              }
            />
          )}
        </VStack>
      }
      rows={data?.tokens}
      columns={tokenColumns}
      getId={(row) => row.id}
      getHref={(row) => `/canarytokens/${encodeURIComponent(row.id)}`}
      emptyState={{
        title: 'No tokens minted yet',
        description: 'Use Create token to mint your first one.',
      }}
    />
  ) : (
    <RecordList
      title="Canarytokens"
      description="Tokens that phoned home in the last year, the newest listed. Benchmark firings are marked and not counted."
      actions={create}
      rows={data?.triggers}
      columns={triggerColumns}
      getId={(row) => row.id}
      getHref={(row) => `/canarytokens/triggers/${encodeURIComponent(row.id)}`}
      emptyState={{
        title: 'Nothing has fired',
        description: 'No planted token has been touched yet.',
      }}
    />
  )
}
