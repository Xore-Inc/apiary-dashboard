import { useReady } from '#/lib/earlyClick'
import { pageSsr } from '#/lib/pageSsr'
import { Pending } from '#/components/Pending'
import { ensure, usePageQuery } from '#/lib/query'
import { textParam } from '#/lib/searchParams'
import { Button } from '@astryxdesign/core/Button'
import { Icon } from '@astryxdesign/core/Icon'
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack'
import { pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Token } from '@astryxdesign/core/Token'
import { ArrowDownTrayIcon } from '@heroicons/react/24/outline'
import { entityHref } from '#/lib/entities'
import { createFileRoute } from '@tanstack/react-router'
import { RecordList } from '#/components/RecordList'
import { searchHistoryQuery } from '#/data/resources'
import { NOT_RUN, isRefused, refusalStatus } from '#/lib/refusal'
import { useSearchHint } from '#/lib/session'
import type { HoneypotEvent } from '#/data/types'
import { apiHref } from '#/lib/apiHref'
import { formatDateTime, formatNumber } from '#/lib/format'
import { pageParam, pageRequest, usePageRequest } from '#/lib/paging'
import { useQueryDraft } from '#/lib/useQueryDraft'

export const Route = createFileRoute('/_layout/history')({
  ssr: pageSsr,
  validateSearch: (
    search: Record<string, unknown>,
  ): { q?: string; page?: number } => ({
    q: textParam(search.q),
    page: pageParam(search.page),
  }),
  loaderDeps: ({ search }) => ({ q: search.q ?? '', page: search.page }),
  loader: async ({ deps, context }) =>
    ensure(
      context,
      searchHistoryQuery(deps.q, await pageRequest(context, deps.page)),
    ),
  component: HistoryPage,
  pendingComponent: HistoryPage,
})

const EXAMPLES = [
  'honeypot.event:command.input',
  'sensor:cowrie AND username:root',
  'protocol:smb AND country:CN',
]

const columns: TableColumn<HoneypotEvent>[] = [
  {
    key: 'timestamp',
    header: 'Time',
    width: pixel(184),
    renderCell: (row) => (
      <Text type="supporting">{formatDateTime(row.timestamp)}</Text>
    ),
  },
  {
    key: 'sensor',
    header: 'Sensor',
    width: pixel(152),
    renderCell: (row) => <Token label={row.sensor} size="sm" />,
  },
  { key: 'srcIp', header: 'Source IP', width: pixel(136) },
  {
    key: 'dstPort',
    header: 'Port',
    width: pixel(64),
    align: 'end',
    renderCell: (row) => `:${row.dstPort}`,
  },
  {
    key: 'summary',
    header: 'Detail',
    width: proportional(3),
    renderCell: (row) => <Text type="code">{row.summary}</Text>,
  },
]

function HistoryPage() {
  const ready = useReady()
  const deps = Route.useLoaderDeps()
  const request = usePageRequest(deps.page)
  const answer = usePageQuery(request && searchHistoryQuery(deps.q, request))
  // A search the backend refuses says why at the field; the text stays.
  const refused = isRefused(answer)
  const result = isRefused(answer) ? undefined : answer
  const hint = useSearchHint()
  const { q } = Route.useSearch()
  const navigate = Route.useNavigate()
  const [draft, setDraft, onSubmit, field] = useQueryDraft(q)
  const run = (text: string) => {
    const query = text.trim() || undefined
    onSubmit(query)
    void navigate({ search: { q: query } })
  }

  return (
    <RecordList
      title="Event history"
      description="Raw search across the full event archive: Lucene-style field:value terms joined with AND, 90-day window, exportable."
      actions={
        <>
          <Text type="supporting">
            <Pending>
              {result &&
                `${formatNumber(result.total)} matches${result.total === 500 ? ' (capped)' : ''}`}
            </Pending>
          </Text>
          <Button
            data-replay
            label="JSON"
            isDisabled={refused}
            size="sm"
            variant="secondary"
            icon={<Icon icon={ArrowDownTrayIcon} size="sm" />}
            href={apiHref('/api/export/history.json', { q })}
          />
        </>
      }
      toolbar={
        <VStack gap={2}>
          <HStack gap={2} vAlign="start">
            <StackItem size="fill" className="min-w-0">
              <TextInput
                ref={field}
                label="History search query"
                isLabelHidden
                placeholder="source.ip:203.0.113.7 AND honeypot.event:login.failed"
                status={refusalStatus(answer)}
                statusVariant="detached"
                value={draft}
                onChange={setDraft}
                onEnter={() => run(draft)}
              />
            </StackItem>
            <StackItem size="static" className="shrink-0">
              <Button
                label="Search"
                isDisabled={!ready}
                onClick={() => run(draft)}
              />
            </StackItem>
          </HStack>
          {hint && <Text type="supporting">{hint}</Text>}
          <HStack gap={1.5} wrap="wrap" vAlign="center">
            <Text type="supporting">Examples:</Text>
            {EXAMPLES.map((example) => (
              <Token
                key={example}
                size="sm"
                label={example}
                onClick={() => {
                  setDraft(example)
                  run(example)
                }}
              />
            ))}
          </HStack>
        </VStack>
      }
      rows={refused ? [] : result?.rows}
      paging={result}
      columns={columns}
      getHref={(row) => entityHref('event', row.id)!}
      getId={(row) => row.id}
      emptyState={
        refused
          ? NOT_RUN
          : {
              title: 'No matches',
              description: 'Check the field names, or loosen the query.',
            }
      }
    />
  )
}
