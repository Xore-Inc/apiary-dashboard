import { useReady } from '#/lib/earlyClick'
import { pageSsr } from '#/lib/pageSsr'
import { textParam } from '#/lib/searchParams'
import { useState } from 'react'
import { ConfirmDialog } from '#/components/AppDialog'
import { Button } from '@astryxdesign/core/Button'
import { HStack, StackItem } from '@astryxdesign/core/Stack'
import { pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { useToast } from '@astryxdesign/core/Toast'
import { Token } from '@astryxdesign/core/Token'
import { createFileRoute } from '@tanstack/react-router'
import { RecordList } from '#/components/RecordList'
import { purgeDeadLettersWrite } from '#/data/writes'
import { useDataMutation } from '#/lib/mutation'
import { describeError } from '#/lib/actionError'
import { useIsAdmin } from '#/lib/session'
import { FieldStatus } from '@astryxdesign/core/FieldStatus'
import type { DeadLetter } from '#/data/types'
import { formatDateTime, formatNumber } from '#/lib/format'
import { healthTabs } from '#/lib/navFamilies'
import { ensure, usePageQuery } from '#/lib/query'
import { deadLettersQuery } from '#/data/resources'
import { useQueryDraft } from '#/lib/useQueryDraft'

export const Route = createFileRoute('/_layout/dead-letters/')({
  ssr: pageSsr,
  staticData: { viewTabs: healthTabs },
  validateSearch: (search: Record<string, unknown>): { q?: string } => ({
    q: textParam(search.q),
  }),
  loaderDeps: ({ search }) => ({ q: search.q ?? '' }),
  loader: ({ deps, context }) => ensure(context, deadLettersQuery(deps.q)),
  component: DeadLettersPage,
  pendingComponent: DeadLettersPage,
})

const columns: TableColumn<DeadLetter>[] = [
  {
    key: 'timestamp',
    header: 'Time',
    width: pixel(184),
    renderCell: (row) => (
      <Text type="supporting">{formatDateTime(row.timestamp)}</Text>
    ),
  },
  {
    key: 'source',
    header: 'Source',
    width: pixel(104),
    renderCell: (row) => <Token size="sm" label={row.source} />,
  },
  {
    key: 'reason',
    header: 'Reason',
    width: proportional(4),
    renderCell: (row) => (
      <Text type="code" maxLines={1}>
        {row.reason}
      </Text>
    ),
  },
]

function DeadLettersPage() {
  const ready = useReady()
  const list = usePageQuery(deadLettersQuery(Route.useLoaderDeps().q))
  const { total = 0, rows } = list ?? {}
  const { q } = Route.useSearch()
  const navigate = Route.useNavigate()
  const purge = useDataMutation(purgeDeadLettersWrite())
  const toast = useToast()
  const [draft, setDraft, onSubmit, field] = useQueryDraft(q)
  const run = () => {
    const query = draft.trim() || undefined
    onSubmit(query)
    void navigate({ search: { q: query } })
  }
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const isAdmin = useIsAdmin()

  return (
    <>
      <RecordList
        title="Ingest dead letters"
        description="Documents Elasticsearch rejected, with their original error and field shape for remediation. An empty list is the healthy state."
        actions={
          <HStack gap={2} vAlign="center">
            {error && (
              <FieldStatus type="error" variant="detached" message={error} />
            )}
            {isAdmin && (
              <Button
                label={q ? 'Purge all matching' : 'Purge all'}
                size="sm"
                variant="destructive"
                // The purge takes the applied query: not while the box holds
                // another one, or while its count is still loading (#692).
                isDisabled={!total || draft.trim() !== (q ?? '')}
                onClick={() => setConfirmOpen(true)}
              />
            )}
          </HStack>
        }
        toolbar={
          <HStack gap={2} vAlign="end">
            <StackItem size="fill">
              <TextInput
                ref={field}
                label="Query"
                isLabelHidden
                placeholder="Optional query, e.g. mapper_parsing_exception"
                value={draft}
                onChange={setDraft}
                onEnter={run}
              />
            </StackItem>
            <Button
              label="Filter"
              variant="secondary"
              isDisabled={!ready}
              onClick={run}
            />
          </HStack>
        }
        rows={rows}
        columns={columns}
        getId={(row) => row.id}
        getHref={(row) => `/dead-letters/${encodeURIComponent(row.id)}`}
        emptyState={
          q
            ? {
                title: 'No matching dead letters',
                description:
                  'Clear the query to see whether others were rejected.',
              }
            : {
                title: 'No dead letters',
                description:
                  'Every document was accepted. This is the healthy state.',
              }
        }
      />
      <ConfirmDialog
        isOpen={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Purge ${formatNumber(total)} dead letters?`}
        description={
          q
            ? `Deletes every document matching “${q}”, including those not listed here and any that arrive before you confirm. This cannot be undone.`
            : 'No query is set, so this deletes every dead letter, including those not listed here and any that arrive before you confirm. This cannot be undone.'
        }
        actionLabel="Purge"
        isActionLoading={busy}
        onAction={async () => {
          setBusy(true)
          setError(undefined)
          try {
            // The query, not the rows: the backend purges the `q` scope its
            // own list searched, which is what the dialog describes.
            const deleted = await purge.mutateAsync([q ?? ''])
            void toast({ body: `${formatNumber(deleted)} dead letters purged` })
          } catch (e) {
            setError(describeError(e))
          } finally {
            setBusy(false)
            setConfirmOpen(false)
          }
        }}
      />
    </>
  )
}
