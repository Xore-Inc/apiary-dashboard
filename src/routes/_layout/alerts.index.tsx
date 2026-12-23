import { pageSsr } from '#/lib/pageSsr'
import { useState } from 'react'
import { ConfirmDialog } from '#/components/AppDialog'
import { Button } from '@astryxdesign/core/Button'
import { HStack, StackItem } from '@astryxdesign/core/Stack'
import { pixel, proportional } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { useToast } from '@astryxdesign/core/Toast'
import { Token } from '@astryxdesign/core/Token'
import { createFileRoute, useSearch } from '@tanstack/react-router'
import { searchTabs } from '#/components/ViewTabs'
import { RecordList } from '#/components/RecordList'
import { SeverityToken } from '#/components/SeverityToken'
import { alertKeyOf } from '#/data/queries'
import { acknowledgeAllAlertsWrite } from '#/data/writes'
import { useDataMutation } from '#/lib/mutation'
import type { AlertGroup, AlertPageData, OpenAlertCount } from '#/data/types'
import { formatNumber, formatTime } from '#/lib/format'
import { AckButton } from '#/components/details/Alert'
import { useGuardedAction } from '#/lib/useGuardedAction'
import { useIsAdmin } from '#/lib/session'
import { useTypedText } from '#/lib/useTypedText'
import { FieldStatus } from '@astryxdesign/core/FieldStatus'
import { ensure, usePageQuery } from '#/lib/query'
import { alertsQuery, openAlertCountQuery } from '#/data/resources'
import { useQueries, useQueryClient } from '@tanstack/react-query'
import { eventWindow, isRange } from '#/lib/range'
import type { RangeId, WindowParams } from '#/lib/range'
import type { RoomyColumn } from '#/lib/columns'

type View = 'new' | 'acknowledged'

export const Route = createFileRoute('/_layout/alerts/')({
  ssr: pageSsr,
  staticData: {
    viewTabs: searchTabs({
      label: 'Alert views',
      param: 'view',
      tabs: (loaded) => {
        const groups = (loaded as AlertPageData | undefined)?.groups
        return [
          {
            id: 'new',
            label: 'New',
            count: groups?.filter((g) => !g.acknowledged).length,
          },
          {
            id: 'acknowledged',
            label: 'Acknowledged',
            count: groups?.filter((g) => g.acknowledged).length,
          },
        ]
      },
    }),
  },
  validateSearch: (search: Record<string, unknown>): { view?: View } => ({
    view: search.view === 'acknowledged' ? 'acknowledged' : undefined,
  }),
  // The first page of the window the picker chose (?range=, All time by default, APIARY#426).
  loaderDeps: ({ search }) => ({ range: search.range }),
  loader: ({ deps, context }) =>
    ensure(
      context,
      alertsQuery({ window: eventWindow(alertRangeOf(deps.range)) }),
    ),
  component: AlertsPage,
  // The page itself while its data loads: its own layout, skeleton rows.
  pendingComponent: AlertsPage,
})

const columns: RoomyColumn<AlertGroup>[] = [
  {
    key: 'severity',
    header: 'Severity',
    width: pixel(96),
    renderCell: (row) => <SeverityToken severity={row.severity} />,
  },
  {
    key: 'kind',
    header: 'Kind',
    width: pixel(104),
    deskWidth: 128,
    renderCell: (row) => <Token label={row.kind} size="sm" />,
  },
  {
    key: 'message',
    header: 'Message',
    // The message is the alert: it is never cut. It wraps, and on a phone
    // the column ends with the screen, so the whole message is read without
    // moving the table; one line of it showed 11 of 78 characters.
    width: proportional(4, { minWidth: 176 }),
    renderCell: (row) => (
      <HStack gap={1.5} vAlign="start">
        {row.members.length > 1 && (
          <Token label={`×${row.members.length}`} size="sm" />
        )}
        {/* Fills the cell, and breaks a hash that has no space in it. Text
            applies its word break only together with a line limit, so the
            limit is one that no alert reaches. */}
        <StackItem size="fill">
          <Text textWrap="wrap" wordBreak="break-word" maxLines={40}>
            {row.message}
          </Text>
        </StackItem>
      </HStack>
    ),
  },
  {
    key: 'count',
    header: 'Observed',
    width: pixel(88),
    align: 'end',
    renderCell: (row) => formatNumber(row.count),
  },
  {
    key: 'lastSeen',
    header: 'Last seen',
    width: pixel(104),
    renderCell: (row) => (
      <Text type="supporting">{formatTime(row.lastSeen)}</Text>
    ),
  },
  {
    key: 'acknowledged',
    header: '',
    width: pixel(176),
    renderCell: (row) => <AckButton group={row} />,
  },
]

/** A viewer reads alerts and changes none of them (APIARY#3857): no ack
 * column, no bulk action. */
const viewerColumns = columns.filter((column) => column.key !== 'acknowledged')

/** The range a route was given, or All time: the alert list's own default. */
function alertRangeOf(raw: unknown): RangeId {
  return typeof raw === 'string' && isRange(raw) ? raw : 'all'
}

/** The alert list in the chosen window, newest first, one page of 100 at a time. Each
 * older page is its own cached query, so an acknowledgement reaches every page shown. */
function AlertsPage() {
  // Undefined while the route is pending (this component is its own
  // pending state).
  const range = useSearch({
    strict: false,
    select: (search: Record<string, unknown>) => alertRangeOf(search.range),
  })
  const timeWindow = eventWindow(range)
  const windowKey = JSON.stringify(timeWindow)
  const first = usePageQuery(alertsQuery({ window: timeWindow }))
  // Cursors of the older pages asked for, in order; they belong to one window.
  const [walk, setWalk] = useState<{ window: string; cursors: string[] }>()
  const cursors = walk?.window === windowKey ? walk.cursors : []
  const olderPages = useQueries({
    queries: cursors.map((after) => alertsQuery({ window: timeWindow, after })),
  })
  const tail = olderPages.length ? olderPages[olderPages.length - 1] : undefined
  const next = tail ? (tail.data?.next ?? null) : (first?.next ?? null)
  // The newest older page asked for that has not answered yet, or failed: it
  // keeps its button, which retries it (#696).
  const pendingTail = tail && !tail.data ? tail : undefined
  const loadingOlder = tail ? tail.isFetching : false
  const groups: AlertGroup[] | undefined = first
    ? [
        ...first.groups,
        ...olderPages.flatMap((page) => page.data?.groups ?? []),
      ]
    : undefined
  const loadOlder = () => {
    if (pendingTail) return void pendingTail.refetch()
    if (!next) return
    setWalk({ window: windowKey, cursors: [...cursors, next] })
  }
  const acknowledgeAll = useDataMutation(acknowledgeAllAlertsWrite())
  const isAdmin = useIsAdmin()
  const [filter, setFilter, field] = useTypedText('filter')
  // The open alerts the confirmation is about, as the backend counted them.
  const [confirming, setConfirming] = useState<{
    window: WindowParams
    count: OpenAlertCount
  }>()
  const { error, guard } = useGuardedAction()
  const [acking, setAcking] = useState(false)
  const [counting, setCounting] = useState(false)
  const toast = useToast()
  const queryClient = useQueryClient()
  const { view = 'new' } = Route.useSearch()

  const open = groups?.filter((g) => !g.acknowledged)
  const acked = groups?.filter((g) => g.acknowledged)
  const askAll = async () => {
    setCounting(true)
    try {
      await guard(async () => {
        const count = await queryClient.fetchQuery(
          openAlertCountQuery(timeWindow),
        )
        if (count.matching) setConfirming({ window: timeWindow, count })
        else void toast({ body: 'No open alerts in the range' })
      })
    } finally {
      setCounting(false)
    }
  }
  const needle = filter.trim().toLowerCase()
  const rows = (view === 'new' ? open : acked)?.filter(
    (g) =>
      !needle ||
      g.message.toLowerCase().includes(needle) ||
      g.members.some((m) => m.key.toLowerCase().includes(needle)),
  )

  return (
    <>
      <RecordList
        title="Alerts"
        description="Persistent alert state, cooldowns, and acknowledgments. Acknowledging moves an alert from New to Acknowledged until it is reopened."
        actions={
          <HStack gap={2} vAlign="center">
            {error && (
              <FieldStatus type="error" variant="detached" message={error} />
            )}
            {isAdmin && (
              <Button
                label="Acknowledge all"
                size="sm"
                variant="secondary"
                isLoading={counting}
                isDisabled={!first?.total}
                onClick={() => void askAll()}
              />
            )}
          </HStack>
        }
        toolbar={
          <HStack gap={3} vAlign="center" wrap="wrap">
            <TextInput
              ref={field}
              label="Filter alerts"
              isLabelHidden
              size="sm"
              width={260}
              placeholder="Filter by message or key"
              value={filter}
              onChange={setFilter}
            />
          </HStack>
        }
        summary={
          first ? (
            // Wraps: on a phone the sentence took the row and the button
            // beside it was left with "Load older …".
            <HStack gap={2} vAlign="center" wrap="wrap">
              <Text type="supporting">
                Showing {formatNumber(groups?.length ?? 0)} of{' '}
                {formatNumber(first.total)} alerts in the range, newest first
              </Text>
              {(next || pendingTail) && (
                <Button
                  label={
                    loadingOlder
                      ? 'Loading older alerts'
                      : pendingTail?.isError
                        ? 'Retry older alerts'
                        : 'Load older alerts'
                  }
                  variant="secondary"
                  size="sm"
                  isDisabled={loadingOlder}
                  onClick={loadOlder}
                />
              )}
            </HStack>
          ) : undefined
        }
        rows={rows}
        columns={isAdmin ? columns : viewerColumns}
        getId={(row) => row.id}
        getHref={(row) => `/alerts/${encodeURIComponent(alertKeyOf(row))}`}
        emptyState={
          next || pendingTail || needle
            ? {
                title: 'No matching alerts loaded',
                description:
                  next || pendingTail
                    ? 'Older alerts in the range are not loaded yet.'
                    : 'No alert in the range matches the filter.',
              }
            : view === 'new'
              ? {
                  title: 'No new alerts',
                  description: 'Everything open has been acknowledged.',
                }
              : {
                  title: 'Nothing acknowledged yet',
                  description:
                    'Acknowledged alerts collect here until reopened.',
                }
        }
      />
      <ConfirmDialog
        isOpen={confirming !== undefined}
        onOpenChange={(isOpen) => !isOpen && setConfirming(undefined)}
        title={`Acknowledge ${formatNumber(confirming?.count.matching ?? 0)} open alerts?`}
        description="Every open alert of the chosen time range moves to Acknowledged, also those not loaded here. One that arrives or fires again from now on stays open. Each can be reopened individually."
        actionLabel="Acknowledge all"
        actionVariant="primary"
        isActionLoading={acking}
        onAction={async () => {
          if (!confirming) return
          setAcking(true)
          try {
            await guard(async () => {
              const { acknowledged, remaining } =
                await acknowledgeAll.mutateAsync([
                  confirming.window,
                  confirming.count.asOf,
                ])
              void toast({
                body:
                  `${formatNumber(acknowledged)} alerts acknowledged` +
                  (remaining
                    ? `, ${formatNumber(remaining)} still open: acknowledge all again to go on`
                    : ''),
              })
            })
          } finally {
            setAcking(false)
            setConfirming(undefined)
          }
        }}
      />
    </>
  )
}
