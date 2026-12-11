import { pageSsr } from '#/lib/pageSsr'
import { Grid } from '@astryxdesign/core/Grid'
import { Link } from '@astryxdesign/core/Link'
import { Pagination } from '@astryxdesign/core/Pagination'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { Panel } from '#/components/DashboardBlocks'
import { formatDateTime, formatNumber } from '#/lib/format'
import { loadPayloadPage, usePayloadPage } from '#/data/pageData'
import type {
  DeterministicResult,
  PayloadWorkbenchAnalysis,
} from '#/data/types'

/** IOCs per page: one screenful, however many the analysis found. */
const IOC_PAGE = 25

const riskColor = (risk: number) =>
  risk > 70 ? 'red' : risk > 40 ? 'orange' : 'default'

/** The payload's latest deterministic analysis, from the same Workbench card
 * as the payload page and the results list, with its earlier runs and the
 * legacy static document as history. */
export const Route = createFileRoute('/_layout/payload-analysis/$hash')({
  ssr: pageSsr,
  loader: async ({ params, context }) => {
    const page = await loadPayloadPage(context, params.hash)
    if (!page) throw notFound()
    return page
  },
  notFoundComponent: () => (
    <Text type="supporting">No captured payload has this hash.</Text>
  ),
  component: PayloadAnalysis,
  pendingComponent: PayloadAnalysis,
})

function PayloadAnalysis() {
  const { hash } = Route.useParams()
  const a = usePayloadPage(hash)?.analysis
  const wb = a?.workbench
  return (
    <VStack gap={4}>
      <Panel title="Latest analysis">
        {!a ? (
          <Text type="supporting">Loading the analysis…</Text>
        ) : !wb ? (
          <Text type="supporting">
            No Workbench run has analysed this payload yet. Start one from
            Analysis results.
          </Text>
        ) : wb.deterministic ? (
          <CurrentResult workbench={wb} result={wb.deterministic} />
        ) : (
          <Text type="supporting">{`Run ${wb.runId} (${formatDateTime(wb.createdAt)}): ${wb.summary}. It was recorded before the full result was kept.`}</Text>
        )}
      </Panel>
      <Panel title="History">
        <VStack gap={3}>
          {wb && wb.history.length > 0 ? (
            <Table
              data={wb.history.map((entry) => ({ ...entry, id: entry.runId }))}
              columns={[
                {
                  key: 'createdAt',
                  header: 'Run',
                  width: pixel(184),
                  renderCell: (row) => (
                    <Text type="supporting">
                      {formatDateTime(row.createdAt)}
                    </Text>
                  ),
                },
                {
                  key: 'state',
                  header: 'State',
                  width: pixel(112),
                  renderCell: (row) => <Token size="sm" label={row.state} />,
                },
                {
                  key: 'summary',
                  header: 'Result',
                  width: proportional(3),
                  renderCell: (row) =>
                    row.hasResult
                      ? row.summary
                      : `${row.summary} (summary only)`,
                },
              ]}
              idKey="id"
              density="compact"
            />
          ) : (
            <Text type="supporting">No earlier deterministic runs.</Text>
          )}
          <Text type="supporting">
            {a
              ? `Legacy static document (recorded before the workbench): score ${a.staticRisk}/100. It is not the current analysis.`
              : ''}
          </Text>
          <Link href={`/payloads/${encodeURIComponent(hash)}/static`}>
            Open the legacy static document
          </Link>
        </VStack>
      </Panel>
    </VStack>
  )
}

function CurrentResult({
  workbench,
  result,
}: {
  workbench: PayloadWorkbenchAnalysis
  result: DeterministicResult
}) {
  return (
    <VStack gap={4}>
      <HStack gap={3}>
        <Token
          size="md"
          color={riskColor(result.riskScore)}
          label={`Risk ${result.riskScore}/100 (${result.riskLevel})`}
        />
        <Text type="supporting">{`Run ${workbench.runId} · ${formatDateTime(workbench.createdAt)} · ${formatNumber(result.sizeBytes)} bytes · entropy ${result.entropy.toFixed(2)}${result.packedLikely ? ' · packed' : ''}${result.truncated ? ' · read truncated' : ''}`}</Text>
      </HStack>
      <Grid columns={{ minWidth: 340, repeat: 'fit' }} gap={4}>
        <Panel title={`Rule matches (${result.rules.length})`}>
          {result.rules.length ? (
            <Table
              data={result.rules.map((rule) => ({ ...rule, id: rule.name }))}
              columns={[
                {
                  key: 'name',
                  header: 'Rule',
                  width: proportional(1),
                  renderCell: (row) => <Text type="code">{row.name}</Text>,
                },
                {
                  key: 'severity',
                  header: 'Severity',
                  width: pixel(96),
                  renderCell: (row) => row.severity,
                },
                {
                  key: 'description',
                  header: 'Description',
                  width: proportional(2),
                },
              ]}
              idKey="id"
              density="compact"
            />
          ) : (
            <Text type="supporting">No rule matched.</Text>
          )}
        </Panel>
        <Panel title={`Indicators (${formatNumber(result.iocs.length)})`}>
          <PagedIocs values={result.iocs} />
        </Panel>
      </Grid>
      {result.yaraMatches.length > 0 && (
        <Panel title={`YARA matches (${result.yaraMatches.length})`}>
          <VStack gap={1}>
            {result.yaraMatches.map((name) => (
              <Text key={name} type="code">
                {name}
              </Text>
            ))}
          </VStack>
        </Panel>
      )}
    </VStack>
  )
}

/** The IOCs one page at a time, so the page never renders a long list at once. */
function PagedIocs({ values }: { values: string[] }) {
  const [page, setPage] = useState(1)
  const pageCount = Math.max(1, Math.ceil(values.length / IOC_PAGE))
  const current = Math.min(page, pageCount)
  const rows = useMemo(
    () =>
      values
        .slice((current - 1) * IOC_PAGE, current * IOC_PAGE)
        .map((value) => ({ id: value, value })),
    [values, current],
  )
  if (!values.length) return <Text type="supporting">No indicators found.</Text>
  return (
    <VStack gap={2}>
      <Table
        data={rows}
        columns={[
          {
            key: 'value',
            header: 'Indicator',
            width: proportional(1),
            renderCell: (row) => <Text type="code">{row.value}</Text>,
          },
        ]}
        idKey="id"
        density="compact"
      />
      {values.length > IOC_PAGE && (
        <Pagination
          page={current}
          onChange={setPage}
          totalItems={values.length}
          pageSize={IOC_PAGE}
          variant="count"
        />
      )}
    </VStack>
  )
}
