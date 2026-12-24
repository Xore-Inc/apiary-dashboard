import { pageSsr } from '#/lib/pageSsr'
import { Pending } from '#/components/Pending'
import { useState } from 'react'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Token } from '@astryxdesign/core/Token'
import { createFileRoute } from '@tanstack/react-router'
import { Panel } from '#/components/DashboardBlocks'
import { RecordList } from '#/components/RecordList'
import { SeverityToken } from '#/components/SeverityToken'
import { semanticSearch } from '#/data/queries'
import type {
  LlmAnalysis,
  SemanticHit,
  SemanticSearchResult,
} from '#/data/types'
import { formatNumber, formatTime } from '#/lib/format'
import { EntityLink } from '#/components/EntityLink'
import { EvidenceLink } from '#/components/details/LlmAnalysis'
import { useShellConfig } from '#/lib/session'
import { ensure, usePageQuery } from '#/lib/query'
import { llmAnalysesQuery } from '#/data/resources'
import { pageParam, pageRequest, usePageRequest } from '#/lib/paging'
import { useTypedText } from '#/lib/useTypedText'
import type { RoomyColumn } from '#/lib/columns'

export const Route = createFileRoute('/_layout/llm-analysis/')({
  ssr: pageSsr,
  validateSearch: (search: Record<string, unknown>): { page?: number } => ({
    page: pageParam(search.page),
  }),
  loaderDeps: ({ search }) => ({ page: search.page }),
  loader: async ({ deps, context }) =>
    ensure(context, llmAnalysesQuery(await pageRequest(context, deps.page))),
  component: LlmAnalysisPage,
  pendingComponent: LlmAnalysisPage,
})

const columns: RoomyColumn<LlmAnalysis>[] = [
  {
    key: 'timestamp',
    header: 'Analyzed',
    width: pixel(96),
    renderCell: (row) => (
      <Text type="supporting">{formatTime(row.timestamp)}</Text>
    ),
  },
  {
    key: 'docType',
    header: 'Type',
    width: pixel(168),
    // Both labels whole: "AI-generated" says where the row comes from.
    deskWidth: 216,
    renderCell: (row) => (
      <HStack gap={1} vAlign="center">
        <Token label={row.docType} size="sm" color="blue" />
        <Token label="AI-generated" size="sm" />
      </HStack>
    ),
  },
  {
    key: 'severity',
    header: 'Severity (AI)',
    width: pixel(104),
    renderCell: (row) => <SeverityToken severity={row.severity} />,
  },
  { key: 'intent', header: 'Intent', width: pixel(136), deskWidth: 160 },
  {
    key: 'summary',
    header: 'Summary',
    width: proportional(3),
    // Two lines: the columns beside it are as wide as their values at a
    // desk, and one line of the summary showed less for it.
    renderCell: (row) =>
      row.summary ? (
        <Text maxLines={2} textWrap="wrap">
          {row.summary}
        </Text>
      ) : (
        <Text type="supporting">(no summary)</Text>
      ),
  },
  {
    key: 'sessionId',
    header: 'Evidence',
    width: pixel(88),
    deskWidth: 96,
    renderCell: (row) => <EvidenceLink row={row} />,
  },
]

const hitColumns: TableColumn<SemanticHit>[] = [
  {
    key: 'score',
    header: 'Score',
    width: pixel(72),
    align: 'end',
    renderCell: (row) => row.score?.toFixed(3) ?? '—',
  },
  {
    key: 'severity',
    header: 'Severity',
    width: pixel(96),
    renderCell: (row) => <SeverityToken severity={row.severity} />,
  },
  { key: 'summary', header: 'Summary', width: proportional(3) },
  {
    key: 'sessionId',
    header: 'Session',
    width: pixel(152),
    renderCell: (row) =>
      row.sessionId ? <EntityLink kind="session" id={row.sessionId} /> : '—',
  },
]

const unscoredColumns = hitColumns.slice(1)

function SemanticSearch() {
  const [query, setQuery, field] = useTypedText('semantic search')
  const [submitted, setSubmitted] = useState('')
  const [result, setResult] = useState<SemanticSearchResult | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    const q = query.trim()
    if (!q || busy) return
    setBusy(true)
    try {
      setResult(await semanticSearch(q))
      setSubmitted(q)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="Semantic search">
      <Text color="secondary">
        Search session summaries by meaning rather than keywords. Results are
        AI-generated and unverified.
      </Text>
      <HStack gap={2} vAlign="end">
        <StackItem size="fill">
          <TextInput
            ref={field}
            label="Semantic search query"
            isLabelHidden
            placeholder='e.g. "attacker installed a cryptominer via wget"'
            value={query}
            onChange={setQuery}
            onEnter={submit}
          />
        </StackItem>
        <Button
          label="Run search"
          variant="secondary"
          isLoading={busy}
          isDisabled={!query.trim()}
          onClick={submit}
        />
      </HStack>
      {result && !result.available && (
        <Text color="secondary">{result.reason}</Text>
      )}
      {result?.available && result.hits.length === 0 && (
        <EmptyState
          isCompact
          title="No semantic matches"
          description={`Nothing close to “${submitted}”.`}
        />
      )}
      {result?.available && result.hits.length > 0 && (
        <Table
          data={result.hits}
          // A viewer's hits carry no score, any of them: no column for it.
          columns={
            result.hits[0].score === undefined ? unscoredColumns : hitColumns
          }
          idKey="id"
          density="compact"
        />
      )}
    </Panel>
  )
}

function LlmAnalysisPage() {
  const aiDisclaimer = useShellConfig().presentation.aiDisclaimer
  const request = usePageRequest(Route.useLoaderDeps().page)
  const analyses = usePageQuery(request && llmAnalysesQuery(request))
  return (
    <RecordList
      title="LLM analysis"
      description="Model-annotated sessions, payloads, and reports. Every judgment here is AI-guessed and unverified until a human confirms it."
      actions={
        <Text type="supporting">
          <Pending>
            {analyses && `${formatNumber(analyses.total)} analyses`}
          </Pending>
        </Text>
      }
      summary={
        <VStack gap={4}>
          <SemanticSearch />
          <Banner
            status="warning"
            title="AI-generated content"
            description={`Every row below is model output about attacker-controlled input. ${aiDisclaimer}`}
          />
        </VStack>
      }
      rows={analyses?.rows}
      paging={analyses}
      columns={columns}
      getId={(row) => row.id}
      getHref={(row) => `/llm-analysis/${encodeURIComponent(row.id)}`}
      emptyState={{
        title: 'No LLM analysis documents yet',
        description: 'llm-worker writes one per analysed event batch.',
      }}
    />
  )
}
