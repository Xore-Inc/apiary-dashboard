// The watchlist's Updates tab (#728, APIARY#4705): the finished runs an
// account asked to be told of, and what it asked for. Pins follow nothing.
// Everything is matched, counted and worded by the backend, for the caller's
// rights of the moment. Only what is chosen here is marked as read.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Link } from '@astryxdesign/core/Link'
import { Pagination } from '@astryxdesign/core/Pagination'
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack'
import { Switch } from '@astryxdesign/core/Switch'
import {
  Table,
  pixel,
  proportional,
  useTableSelection,
  useTableSelectionState,
} from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Heading, Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import type { TokenColor } from '@astryxdesign/core/Token'
import { ConfirmDialog } from '#/components/AppDialog'
import { PageFrame } from '#/components/PageFrame'
import { SkeletonTable } from '#/components/SkeletonTable'
import { FollowRunsDialog } from '#/components/dialogs/FollowRunsDialog'
import { runSubscriptionsQuery, runUpdatesQuery } from '#/data/resources'
import type { RunSubscription, RunUpdate } from '#/data/types'
import {
  deleteRunSubscriptionWrite,
  markRunUpdatesReadWrite,
  saveRunSubscriptionWrite,
} from '#/data/writes'
import { describeError } from '#/lib/actionError'
import { browserTimeZone } from '#/lib/browserZone'
import { useDataMutation } from '#/lib/mutation'
import { keepWithin } from '#/lib/query'
import { useIsAdmin } from '#/lib/session'

export type WatchlistSearch = {
  view?: 'updates'
  subscription?: string
  unread?: true
  page?: number
}

const STATE_COLOR: Record<RunSubscription['state'], TokenColor> = {
  active: 'green',
  paused: 'gray',
  limited: 'orange',
  delayed: 'orange',
}

const UPDATE_COLUMNS: TableColumn<RunUpdate>[] = [
  {
    key: 'target',
    header: 'Run',
    width: proportional(3, { minWidth: 200 }),
    renderCell: (row) => (
      <VStack gap={0}>
        <Link href={row.href} maxLines={1}>
          {row.target}
        </Link>
        <Text type="supporting">{row.analyzers}</Text>
      </VStack>
    ),
  },
  {
    key: 'outcome',
    header: 'Outcome',
    width: pixel(140),
    renderCell: (row) => row.outcome_text,
  },
  {
    key: 'subscription',
    header: 'Followed as',
    width: proportional(2, { minWidth: 180 }),
    renderCell: (row) => (
      <VStack gap={0}>
        <Text>{row.subscription}</Text>
        <Text type="supporting">
          {row.why}
          {row.older_filter && ' (its filter at that time)'}
        </Text>
      </VStack>
    ),
  },
  { key: 'matched', header: 'Matched', width: pixel(190) },
  {
    key: 'unread',
    header: 'Read',
    width: pixel(96),
    renderCell: (row) =>
      row.unread ? (
        <Token size="sm" color="blue" label="Unread" />
      ) : (
        <Text type="supporting">Read</Text>
      ),
  },
]

export function RunUpdates({ search }: { search: WatchlistSearch }) {
  const navigate = useNavigate()
  const isAdmin = useIsAdmin()
  const tz = browserTimeZone()
  const followed = useQuery(runSubscriptionsQuery(tz))
  const updates = useQuery(
    keepWithin(
      0,
      runUpdatesQuery(
        {
          subscription: search.subscription,
          unread: search.unread,
          page: search.page,
        },
        tz,
      ),
    ),
  )
  const [dialog, setDialog] = useState<{ edited?: RunSubscription }>()
  const show = (patch: WatchlistSearch) =>
    void navigate({
      to: '/watchlist',
      search: { ...search, page: undefined, ...patch },
      replace: true,
    })
  const list = followed.data
  const failed = followed.error ?? updates.error
  return (
    <PageFrame
      title="Watchlist"
      description="Finished runs you asked to be told of. Your account sees them in every browser."
      actions={
        isAdmin && (
          <Button
            label="Follow finished runs"
            variant="primary"
            isDisabled={!list}
            onClick={() => setDialog({})}
          />
        )
      }
    >
      <VStack gap={6}>
        {failed ? (
          <Banner
            status="error"
            title="The updates could not be read"
            description={describeError(failed)}
            endContent={
              <Button
                label="Try again"
                size="sm"
                variant="secondary"
                onClick={() => {
                  void followed.refetch()
                  void updates.refetch()
                }}
              />
            }
          />
        ) : (
          <>
            <VStack gap={2}>
              <HStack gap={2} vAlign="center" wrap="wrap">
                <Heading level={2}>Updates</Heading>
                {list && list.unread > 0 && (
                  <Token
                    size="sm"
                    color="blue"
                    label={`${list.unread_text} unread`}
                  />
                )}
                <StackItem size="fill" />
                <Switch
                  label="Unread only"
                  value={search.unread === true}
                  onChange={(on) => show({ unread: on || undefined })}
                />
              </HStack>
              {search.subscription && (
                <HStack>
                  <Button
                    label="Show the updates of every filter"
                    size="sm"
                    variant="ghost"
                    onClick={() => show({ subscription: undefined })}
                  />
                </HStack>
              )}
              {updates.data ? (
                <UpdateTable
                  // A choice belongs to the rows it was made in.
                  key={JSON.stringify([
                    search.subscription,
                    search.unread,
                    updates.data.pager.page,
                  ])}
                  rows={updates.data.rows}
                  emptyText={updates.data.empty_text}
                  canMark={isAdmin}
                />
              ) : (
                <SkeletonTable columns={UPDATE_COLUMNS} rows={5} />
              )}
              {updates.data && updates.data.pager.pages > 1 && (
                <Pagination
                  page={updates.data.pager.page}
                  onChange={(page) => show({ page })}
                  totalItems={updates.data.pager.total}
                  pageSize={updates.data.pager.size}
                  variant="count"
                />
              )}
              {updates.data?.note && (
                <Text type="supporting">{updates.data.note}</Text>
              )}
            </VStack>
            <VStack gap={2}>
              <Heading level={2}>What you follow</Heading>
              {!list ? (
                <SkeletonTable columns={FOLLOWED_COLUMNS} rows={2} />
              ) : list.subscriptions.length === 0 ? (
                <Text>
                  {list.empty_text}
                  {!isAdmin && ' Only administrators can follow runs.'}
                </Text>
              ) : (
                <FollowedTable
                  rows={list.subscriptions}
                  canChange={isAdmin}
                  onShow={(id) => show({ subscription: id })}
                  onEdit={(edited) => setDialog({ edited })}
                />
              )}
              {list && <Text type="supporting">{list.options.kept_text}</Text>}
            </VStack>
          </>
        )}
      </VStack>
      {dialog && list && (
        <FollowRunsDialog
          options={list.options}
          edited={dialog.edited}
          onClose={() => setDialog(undefined)}
        />
      )}
    </PageFrame>
  )
}

function UpdateTable({
  rows,
  emptyText,
  canMark,
}: {
  rows: RunUpdate[]
  emptyText: string
  canMark: boolean
}) {
  const mark = useDataMutation(markRunUpdatesReadWrite())
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set())
  const { selectionConfig, selectionState } = useTableSelectionState<RunUpdate>(
    {
      data: rows,
      idKey: 'id',
      selectedKeys,
      setSelectedKeys,
      getIsItemSelectable: (row) => row.unread,
    },
  )
  const selection = useTableSelection<RunUpdate>({
    ...selectionConfig,
    getRowLabel: (row) => `Select the run of ${row.target}, ${row.matched}`,
  })
  if (rows.length === 0) return <EmptyState title={emptyText} />
  return (
    <VStack gap={2}>
      {canMark && (
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Button
            label="Mark selected as read"
            size="sm"
            variant="secondary"
            isDisabled={!selectionState.hasSelection}
            isLoading={mark.isPending}
            onClick={() =>
              mark.mutate([[...selectedKeys]], {
                onSuccess: () => selectionState.clearSelection(),
              })
            }
          />
          {mark.error ? (
            <Text type="supporting" role="alert">
              {describeError(mark.error)}
            </Text>
          ) : null}
        </HStack>
      )}
      <Table
        data={rows}
        columns={UPDATE_COLUMNS}
        idKey="id"
        aria-label="Updates"
        plugins={canMark ? { selection } : undefined}
      />
    </VStack>
  )
}

const FOLLOWED_COLUMNS: TableColumn<RunSubscription>[] = [
  {
    key: 'name',
    header: 'Name',
    width: proportional(3, { minWidth: 220 }),
    renderCell: (row) => (
      <VStack gap={0}>
        <Text weight="semibold">{row.name}</Text>
        <Text type="supporting">
          {row.filter_text}. {row.since_text}.
        </Text>
      </VStack>
    ),
  },
  {
    key: 'state',
    header: 'State',
    width: proportional(2, { minWidth: 200 }),
    renderCell: (row) => (
      <VStack gap={0} hAlign="start">
        <Token
          size="sm"
          color={STATE_COLOR[row.state]}
          label={row.state_label}
        />
        <Text type="supporting">{row.state_text}</Text>
      </VStack>
    ),
  },
  {
    key: 'unread',
    header: 'Unread',
    width: pixel(88),
    align: 'end',
    renderCell: (row) => row.unread_text,
  },
]

function FollowedTable({
  rows,
  canChange,
  onShow,
  onEdit,
}: {
  rows: RunSubscription[]
  canChange: boolean
  onShow: (id: string) => void
  onEdit: (row: RunSubscription) => void
}) {
  const save = useDataMutation(saveRunSubscriptionWrite())
  const remove = useDataMutation(deleteRunSubscriptionWrite())
  const [removing, setRemoving] = useState<RunSubscription>()
  const failed = save.error ?? remove.error
  const columns: TableColumn<RunSubscription>[] = [
    ...FOLLOWED_COLUMNS,
    {
      key: 'id',
      header: '',
      width: pixel(400),
      renderCell: (row) => (
        <HStack gap={1} wrap="wrap">
          <Button
            label="Show updates"
            aria-label={`Show the updates of ${row.name}`}
            size="sm"
            variant="ghost"
            onClick={() => onShow(row.id)}
          />
          {canChange && (
            <>
              <Button
                label={row.paused ? 'Resume' : 'Pause'}
                aria-label={`${row.paused ? 'Resume' : 'Pause'} ${row.name}`}
                size="sm"
                variant="ghost"
                isDisabled={save.isPending}
                onClick={() =>
                  save.mutate([
                    {
                      id: row.id,
                      name: row.name,
                      filter: row.filter,
                      paused: !row.paused,
                    },
                  ])
                }
              />
              <Button
                label="Change"
                aria-label={`Change ${row.name}`}
                size="sm"
                variant="ghost"
                onClick={() => onEdit(row)}
              />
              <Button
                label="Remove"
                aria-label={`Remove ${row.name}`}
                size="sm"
                variant="ghost"
                onClick={() => setRemoving(row)}
              />
            </>
          )}
        </HStack>
      ),
    },
  ]
  return (
    <>
      <Table
        data={rows}
        columns={columns}
        idKey="id"
        aria-label="What you follow"
      />
      {failed ? (
        <Text type="supporting" role="alert">
          {describeError(failed)}
        </Text>
      ) : null}
      <ConfirmDialog
        isOpen={removing !== undefined}
        onOpenChange={(open) => !open && setRemoving(undefined)}
        title={`Stop following “${removing?.name ?? ''}”?`}
        description="Its updates are removed with it. The runs stay."
        actionLabel="Stop following"
        actionVariant="destructive"
        isActionLoading={remove.isPending}
        onAction={() =>
          removing &&
          remove.mutate([removing.id], {
            onSettled: () => setRemoving(undefined),
          })
        }
      />
    </>
  )
}
