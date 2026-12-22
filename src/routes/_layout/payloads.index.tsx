import { pageSsr } from '#/lib/pageSsr'
import { ActionLink } from '#/components/ActionLink'
import { useState } from 'react'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { FilterSelect } from '#/components/FilterSelect'
import { listParam, toParam } from '#/lib/searchParams'
import { AnalysisRunDialog } from '#/components/dialogs/AnalysisRunDialog'
import { RecordList } from '#/components/RecordList'
import type { PageRequest, PayloadRow, WorkbenchRun } from '#/data/types'
import { queuedMessage } from '#/components/analyzers/WorkbenchRuns'
import { eventWindow } from '#/lib/range'
import { useIsAdmin } from '#/lib/session'
import { ensure, usePageQuery } from '#/lib/query'
import { payloadsPageQuery } from '#/data/resources'
import { pageParam, pageRequest, usePageRequest } from '#/lib/paging'
import { browserTimeZone } from '#/lib/browserZone'

interface PayloadsSearch {
  source?: string
  kind?: string
  platform?: string
  page?: number
}

/** What the page asks the backend for: the window, the picks as the URL
 * carries them, and the page at the operator's page size (#578). */
const pageArgs = (
  deps: PayloadsSearch & { range?: string },
  request: Required<PageRequest>,
) => ({
  ...eventWindow(deps.range),
  kind: deps.kind,
  platform: deps.platform,
  source: deps.source,
  page: deps.page ?? 1,
  size: request.limit,
  tz: browserTimeZone(),
})

export const Route = createFileRoute('/_layout/payloads/')({
  ssr: pageSsr,
  validateSearch: (search: Record<string, unknown>): PayloadsSearch => ({
    source: toParam(listParam(search.source)),
    kind: toParam(listParam(search.kind)),
    platform: toParam(listParam(search.platform)),
    page: pageParam(search.page),
  }),
  // The app-wide range (?range=) bounds the list; the kind, platform and
  // sensor picks narrow it, all in the backend's query (#430, #578).
  loaderDeps: ({ search }) => ({
    range: (search as { range?: string }).range,
    kind: search.kind,
    platform: search.platform,
    source: search.source,
    page: search.page,
  }),
  loader: async ({ deps, context }) =>
    ensure(
      context,
      payloadsPageQuery(pageArgs(deps, await pageRequest(context, deps.page))),
    ),
  component: PayloadsPage,
  pendingComponent: PayloadsPage,
})

// A row opens the payload; what can be done with one is on its page. Every
// cell is the backend's text (#578): the page only lays it out.
const columns: TableColumn<PayloadRow>[] = [
  {
    key: 'hash',
    header: 'SHA-256',
    width: proportional(2),
    renderCell: (row) => (
      <Text type="code" maxLines={1}>
        {row.hash_short}
      </Text>
    ),
  },
  { key: 'kind', header: 'Kind', width: pixel(104) },
  { key: 'platform', header: 'Platform', width: pixel(120) },
  {
    key: 'size',
    header: 'Size',
    width: pixel(88),
    align: 'end',
    renderCell: (row) => row.size_display,
  },
  {
    key: 'sources',
    header: 'Captured by',
    width: pixel(144),
    renderCell: (row) => row.sources_display,
  },
  { key: 'copies', header: 'Copies', width: pixel(72), align: 'end' },
  {
    key: 'captured_at',
    header: 'Captured',
    width: pixel(104),
    renderCell: (row) => <Text type="supporting">{row.captured_display}</Text>,
  },
]

/** Every captured file as one row; its bytes, verdicts and analyses live on
 * the payload's own page. */
function PayloadsPage() {
  const isAdmin = useIsAdmin()
  const deps = Route.useLoaderDeps()
  const request = usePageRequest(deps.page)
  const data = usePageQuery(
    request && payloadsPageQuery(pageArgs(deps, request)),
  )
  // undefined: closed; '' opens with no sample picked; a hash opens with it.
  const [analyzing, setAnalyzing] = useState<string | undefined>(undefined)
  const [queued, setQueued] = useState<{
    run: WorkbenchRun
    reused: boolean
  } | null>(null)
  const navigate = useNavigate()
  // A pick changes the list, so it starts again at its first page.
  const pick = (key: 'kind' | 'platform' | 'source', values: string[]) =>
    void navigate({
      to: '.',
      search: (prev: Record<string, unknown>) => ({
        ...prev,
        [key]: toParam(values),
        page: undefined,
      }),
    })

  return (
    <>
      <RecordList
        title="Captured payloads"
        description="Every file attackers dropped or downloaded, with its verdict and where it was captured. Open one for its bytes and every analysis."
        actions={
          isAdmin ? (
            <Button
              label="New analysis run"
              size="sm"
              onClick={() => setAnalyzing('')}
            />
          ) : undefined
        }
        summary={
          <VStack gap={3}>
            {queued && (
              <Banner
                status={queued.reused ? 'info' : 'success'}
                {...queuedMessage(queued)}
                isDismissable
                onDismiss={() => setQueued(null)}
                endContent={
                  <ActionLink href="/payload-workbench/results">
                    Analysis results
                  </ActionLink>
                }
              />
            )}
            {data?.summary_text && (
              <Text type="supporting">{data.summary_text}</Text>
            )}
          </VStack>
        }
        toolbar={
          <HStack gap={2} vAlign="center" wrap="wrap">
            <FilterSelect
              label="Kind"
              isLabelHidden
              size="sm"
              width={200}
              placeholder="Any kind"
              options={data?.kinds ?? []}
              value={listParam(deps.kind)}
              onChange={(values) => pick('kind', values)}
            />
            <FilterSelect
              label="Platform"
              isLabelHidden
              size="sm"
              width={180}
              placeholder="Any platform"
              options={data?.platforms ?? []}
              value={listParam(deps.platform)}
              onChange={(values) => pick('platform', values)}
            />
            <FilterSelect
              label="Captured by"
              isLabelHidden
              size="sm"
              width={220}
              placeholder="Captured by any sensor"
              options={data?.sources ?? []}
              value={listParam(deps.source)}
              onChange={(values) => pick('source', values)}
            />
          </HStack>
        }
        rows={data?.rows}
        paging={data && { total: data.pageable, offset: data.offset }}
        columns={columns}
        getId={(row) => row.hash}
        getHref={(row) => row.href}
        emptyState={{
          title: 'No payloads match',
          description: 'Widen the time range, or pick another source.',
        }}
      />
      <AnalysisRunDialog
        isOpen={analyzing !== undefined}
        onOpenChange={(open) => !open && setAnalyzing(undefined)}
        initialHash={analyzing || undefined}
        onQueued={setQueued}
      />
    </>
  )
}
