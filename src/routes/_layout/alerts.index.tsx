import { pageSsr } from '#/lib/pageSsr'
import { useState } from 'react'
import { ConfirmDialog } from '#/components/AppDialog'
import { Button } from '@astryxdesign/core/Button'
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack'
import { Link } from '@astryxdesign/core/Link'
import { pixel, proportional } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { useToast } from '@astryxdesign/core/Toast'
import { Token } from '@astryxdesign/core/Token'
import { Tooltip } from '@astryxdesign/core/Tooltip'
import { EntityLink } from '#/components/EntityLink'
import { createFileRoute, useSearch } from '@tanstack/react-router'
import { searchTabs } from '#/components/ViewTabs'
import { RecordList } from '#/components/RecordList'
import { SeverityToken } from '#/components/SeverityToken'
import { alertKeyOf } from '#/data/queries'
import { acknowledgeAllAlertsWrite } from '#/data/writes'
import { useDataMutation } from '#/lib/mutation'
import { ALERT_REVIEW_FILTERS } from '#/data/types'
import type {
  AlertGroup,
  AlertPageData,
  AlertReviewFilter,
  OpenAlertCount,
} from '#/data/types'
import { FilterSelect } from '#/components/FilterSelect'
import { formatNumber, formatTime } from '#/lib/format'
import { AckButton } from '#/components/details/Alert'
import { useGuardedAction } from '#/lib/useGuardedAction'
import { useIsAdmin, useSearchHint } from '#/lib/session'
import { useTypedText } from '#/lib/useTypedText'
import { FieldStatus } from '@astryxdesign/core/FieldStatus'
import { ensure, usePageQuery } from '#/lib/query'
import { alertsQuery, openAlertCountQuery } from '#/data/resources'
import { useShownAlert } from '#/lib/alertIntent'
import { NOT_RUN, isRefused, refusalStatus } from '#/lib/refusal'
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { describeError } from '#/lib/actionError'
import { orPending } from '#/lib/pending'
import { useDebouncedValue } from '#/lib/useDebouncedValue'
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
      // The backend's counts over the whole range, not of the rows loaded.
      tabs: (loaded) => {
        const counts = (loaded as AlertPageData | undefined)?.counts
        return [
          { id: 'new', label: 'New', count: counts?.new },
          {
            id: 'acknowledged',
            label: 'Acknowledged',
            count: counts?.acknowledged,
          },
        ]
      },
    }),
  },
  validateSearch: (
    search: Record<string, unknown>,
  ): { view?: View; review?: AlertReviewFilter } => ({
    view: search.view === 'acknowledged' ? 'acknowledged' : undefined,
    review: ALERT_REVIEW_FILTERS.find((one) => one.value === search.review)
      ?.value,
  }),
  // The first page of the window the picker chose (?range=, All time by default, APIARY#426).
  loaderDeps: ({ search }) => ({
    range: search.range,
    view: search.view,
    review: search.review,
  }),
  loader: ({ deps, context }) =>
    ensure(
      context,
      alertsQuery({
        window: eventWindow(alertRangeOf(deps.range)),
        state: deps.view ?? 'new',
        ...(deps.review ? { review: deps.review } : {}),
      }),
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
    renderCell: (row) =>
      row.severity ? (
        <SeverityToken severity={row.severity} />
      ) : (
        <Tooltip
          content="This alert was written before alerts stored a severity."
          focusTrigger="always"
        >
          <Text type="supporting">not stated</Text>
        </Tooltip>
      ),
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
    header: 'Alert',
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
          <AlertText group={row} />
        </StackItem>
      </HStack>
    ),
  },
  {
    key: 'events',
    header: 'Events',
    width: pixel(120),
    align: 'end',
    renderCell: (row) => <EventTally group={row} />,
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

/** What the alert says: its title and why it is one, or, for an alert written
 * before these were stored, its message; then where it comes from. */
function AlertText({ group }: { group: AlertGroup }) {
  const sensors = group.sensors ?? []
  const sources = group.sources ?? []
  return (
    <VStack gap={0.5}>
      <Text textWrap="wrap" wordBreak="break-word" maxLines={40}>
        {group.title || group.message}
      </Text>
      {group.title && group.reason && (
        <Text
          type="supporting"
          textWrap="wrap"
          wordBreak="break-word"
          maxLines={40}
        >
          {group.reason}
        </Text>
      )}
      {(group.severityFrom ||
        shownReview(group) ||
        group.isHeld ||
        sensors.length > 0 ||
        sources.length > 0) && (
        <HStack gap={2} vAlign="center" wrap="wrap">
          {group.severityFrom && (
            <Text type="supporting">Severity: {group.severityFrom}</Text>
          )}
          {shownReview(group) && (
            <Token label={shownReview(group)!} size="sm" />
          )}
          {group.isHeld && <HeldMark />}
          {sensors.map((sensor) => (
            <EntityLink key={sensor} kind="sensor" id={sensor} />
          ))}
          {sources.map((source) => (
            <EntityLink key={source} kind="source" id={source} />
          ))}
        </HStack>
      )}
    </VStack>
  )
}

/** Recorded and listed, but not sent. The windows are an administrator's. */
function HeldMark() {
  const isAdmin = useIsAdmin()
  return (
    <HStack gap={1} vAlign="center">
      <Token label="Not sent: maintenance window" size="sm" color="orange" />
      {isAdmin && (
        <Link href="/admin?pane=alert-windows">Show the windows</Link>
      )}
    </HStack>
  )
}

/** Nothing for an alert nobody has touched. */
function shownReview({ review }: AlertGroup): string | undefined {
  if (!review) return undefined
  if (review.state !== 'unassigned')
    return review.owner ? `${review.label}: ${review.owner}` : review.label
  return review.occurrence > 1 ? 'Opened again by new evidence' : undefined
}

/** The events behind the alert and what was counted. An alert that stores no
 * count has only how often the worker checked, which is not a count of
 * events. */
function EventTally({ group }: { group: AlertGroup }) {
  if (group.eventCount === undefined || group.eventCount === null)
    return (
      <Text type="supporting" textWrap="wrap" justify="end">
        checked {formatNumber(group.count)} times
      </Text>
    )
  return (
    <VStack gap={0} hAlign="end">
      <Text>{formatNumber(group.eventCount)}</Text>
      <Text type="supporting" textWrap="wrap" justify="end">
        {group.eventCountOf}
      </Text>
    </VStack>
  )
}

/** A viewer reads alerts and changes none of them (APIARY#3857): no ack
 * column, no bulk action. */
const viewerColumns = columns.filter((column) => column.key !== 'acknowledged')

/** A viewer holds nothing, so is not offered what they hold. */
const VIEWER_REVIEW_FILTERS = [
  ...ALERT_REVIEW_FILTERS.slice(0, 2),
  ...ALERT_REVIEW_FILTERS.slice(3),
]

/** The range a route was given, or All time: the alert list's own default. */
function alertRangeOf(raw: unknown): RangeId {
  return typeof raw === 'string' && isRange(raw) ? raw : 'all'
}

/** The alert list in the chosen window, newest first, one page of 100 at a time. The
 * backend keeps the tab's state and the typed text before it pages, so a match older
 * than the loaded page is found. Each older page is its own cached query, so an
 * acknowledgement reaches every page shown. */
function AlertsPage() {
  // Undefined while the route is pending (this component is its own
  // pending state).
  const range = useSearch({
    strict: false,
    select: (search: Record<string, unknown>) => alertRangeOf(search.range),
  })
  const timeWindow = eventWindow(range)
  const windowKey = JSON.stringify(timeWindow)
  const { view = 'new', review } = Route.useSearch()
  const navigate = Route.useNavigate()
  const [filter, setFilter, field] = useTypedText('filter')
  // Typing settles before the backend is asked.
  const text = useDebouncedValue(filter.trim(), 300)
  const list = {
    window: timeWindow,
    state: view,
    ...(review ? { review } : {}),
  }
  // The unfiltered list stays read while a text is typed: the tabs' counts
  // come with it, and an acknowledgement refreshes them.
  const base = usePageQuery(alertsQuery(list))
  const search = useQuery({
    ...alertsQuery({ ...list, text }),
    enabled: text !== '',
    // The rows on screen stay while the next text of the same list loads.
    placeholderData: (previous, before) => {
      const was = before?.queryKey[1] as typeof list | undefined
      return was?.state === view &&
        was.review === review &&
        JSON.stringify(was.window) === windowKey
        ? previous
        : undefined
    },
  })
  const found = orPending(search.data)
  // A search the backend refuses says why at the field; the text stays.
  const refused = text !== '' && isRefused(found)
  // The unfiltered list carries no text, so it is never refused.
  const answered = text ? found : base
  const first = isRefused(answered) ? undefined : answered
  const searching = text !== '' && (search.isPlaceholderData || !found)
  // Cursors of the older pages asked for, in order; they belong to one list.
  const listKey = JSON.stringify([timeWindow, view, review, text])
  const [walk, setWalk] = useState<{ list: string; cursors: string[] }>()
  const cursors = walk?.list === listKey ? walk.cursors : []
  const olderPages = useQueries({
    queries: cursors.map((after) =>
      alertsQuery({ ...list, text: text || undefined, after }),
    ),
  })
  const tail = olderPages.length ? olderPages[olderPages.length - 1] : undefined
  const next = searching
    ? null
    : tail
      ? isRefused(tail.data)
        ? null
        : (tail.data?.next ?? null)
      : (first?.next ?? null)
  // The newest older page asked for that has not answered yet, or failed: it
  // keeps its button, which retries it (#696).
  const pendingTail = tail && !tail.data ? tail : undefined
  const loadingOlder = tail ? tail.isFetching : false
  const rows: AlertGroup[] | undefined = refused
    ? []
    : first
      ? [
          ...first.groups,
          ...olderPages.flatMap((page) =>
            isRefused(page.data) ? [] : (page.data?.groups ?? []),
          ),
        ]
      : undefined
  const loadOlder = () => {
    if (pendingTail) return void pendingTail.refetch()
    if (!next) return
    setWalk({ list: listKey, cursors: [...cursors, next] })
  }
  const shown = useShownAlert()
  const acknowledgeAll = useDataMutation(acknowledgeAllAlertsWrite())
  const isAdmin = useIsAdmin()
  const hint = useSearchHint()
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
  // What the text finds under the other tab, so it is not missed.
  const other = view === 'new' ? 'acknowledged' : 'new'
  const elsewhere = text ? (first?.matching?.[other] ?? 0) : 0
  const problem = error ?? (search.error && describeError(search.error))

  return (
    <>
      <RecordList
        title="Alerts"
        description="Persistent alert state, cooldowns, and acknowledgments. Acknowledging moves an alert from New to Acknowledged until it is reopened."
        actions={
          <HStack gap={2} vAlign="center">
            {problem && (
              <FieldStatus type="error" variant="detached" message={problem} />
            )}
            {isAdmin && (
              <Button
                label="Acknowledge all"
                size="sm"
                variant="secondary"
                isLoading={counting}
                isDisabled={!base || isRefused(base) || base.counts?.new === 0}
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
              status={
                search.isPlaceholderData ? undefined : refusalStatus(found)
              }
              statusVariant="detached"
              value={filter}
              onChange={setFilter}
            />
            {hint && <Text type="supporting">{hint}</Text>}
            <FilterSelect
              label="Review"
              mode="single"
              placeholder="Any review state"
              options={(isAdmin
                ? ALERT_REVIEW_FILTERS
                : VIEWER_REVIEW_FILTERS
              ).map((one) => ({
                ...one,
                count: first?.reviewCounts?.[one.value],
              }))}
              value={review ? [review] : []}
              onChange={([picked]) =>
                void navigate({
                  search: (previous) => ({
                    ...previous,
                    review: picked as AlertReviewFilter | undefined,
                  }),
                  replace: true,
                })
              }
            />
            {first && first.waiting.length > 0 && (
              <Text type="supporting">
                Open and unassigned:{' '}
                {first.waiting
                  .map(
                    (one) =>
                      `${formatNumber(one.count)} ${one.severity}${one.oldest ? ` (oldest ${formatTime(one.oldest)})` : ''}`,
                  )
                  .join(', ')}
              </Text>
            )}
          </HStack>
        }
        summary={
          first ? (
            // Wraps: on a phone the sentence took the row and the button
            // beside it was left with "Load older …".
            <HStack gap={2} vAlign="center" wrap="wrap">
              <Text type="supporting">
                Showing {formatNumber(rows?.length ?? 0)} of{' '}
                {formatNumber(first.total)} alerts in the range
                {text ? ' that match' : ''}, newest first
                {elsewhere
                  ? `; ${formatNumber(elsewhere)} more match under ${other === 'new' ? 'New' : 'Acknowledged'}`
                  : ''}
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
        rows={rows?.map(shown)}
        columns={isAdmin ? columns : viewerColumns}
        getId={(row) => row.id}
        getHref={(row) => `/alerts/${encodeURIComponent(alertKeyOf(row))}`}
        emptyState={
          refused
            ? NOT_RUN
            : text
              ? {
                  title: 'No matching alerts',
                  description: elsewhere
                    ? `${formatNumber(elsewhere)} match under ${other === 'new' ? 'New' : 'Acknowledged'}.`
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
