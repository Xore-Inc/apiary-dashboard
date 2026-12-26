import { PayloadAnalysisFrame } from '#/components/PayloadAnalysisFrame'
import { pageSsr } from '#/lib/pageSsr'
import { Grid } from '@astryxdesign/core/Grid'
import { Link } from '@astryxdesign/core/Link'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { Panel } from '#/components/DashboardBlocks'
import { SkeletonTable } from '#/components/SkeletonTable'
import { NotFound } from '#/components/NotFound'
import { payloadAnalysisSummaryQuery } from '#/data/resources'
import type { PayloadAnalysisSummary } from '#/data/types'
import { browserTimeZone } from '#/lib/browserZone'
import { payloadAnalysisTabs } from '#/lib/navFamilies'
import { ensure, usePageQuery } from '#/lib/query'
import { TrailRegion } from '#/components/finding/TrailRegion'

type Rule = PayloadAnalysisSummary['rules'][number]

const RULE_COLUMNS: TableColumn<Rule>[] = [
  {
    key: 'name',
    header: 'Rule',
    width: proportional(1),
    renderCell: (row) => <Text type="code">{row.name}</Text>,
  },
  { key: 'severity', header: 'Severity', width: pixel(96) },
  { key: 'description', header: 'Description', width: proportional(2) },
]

/** The payload's latest deterministic analysis (apiary-dashboard#579): one
 * backend read, written out by the backend. Its indicators and the
 * payload's runs are sub-pages of their own. */
export const Route = createFileRoute('/_layout/payload-analysis/$hash/')({
  ssr: pageSsr,
  staticData: { viewTabs: payloadAnalysisTabs },
  loader: async ({ params, context }) => {
    const summary = await ensure(
      context,
      payloadAnalysisSummaryQuery(params.hash, browserTimeZone()),
    )
    if (!summary) throw notFound()
    return summary
  },
  notFoundComponent: () => (
    <NotFound
      title="Payload analysis"
      description="No captured payload has this hash."
    />
  ),
  component: PayloadAnalysisPage,
  pendingComponent: PayloadAnalysisPage,
})

function PayloadAnalysisPage() {
  const { hash } = Route.useParams()
  const summary = usePageQuery(
    payloadAnalysisSummaryQuery(hash, browserTimeZone()),
  )
  return (
    <PayloadAnalysisFrame hash={hash}>
      <TrailRegion kind="file" id={hash} />
      <Panel title="Latest analysis">
        {!summary ? (
          <VStack gap={2} aria-busy>
            <Skeleton width={240} height={24} />
            <Skeleton width="60%" height={16} />
          </VStack>
        ) : summary.state !== 'result' ? (
          <Text type="supporting">{summary.text}</Text>
        ) : (
          <HStack gap={3} vAlign="center" wrap="wrap">
            {summary.risk && (
              <Token
                size="md"
                color={summary.risk.color}
                label={summary.risk.label}
              />
            )}
            <Text type="supporting">{summary.facts_text}</Text>
          </HStack>
        )}
      </Panel>
      <Grid columns={{ minWidth: 340, repeat: 'fit' }} gap={4}>
        <Panel title={summary?.rules_title ?? 'Rule matches'}>
          {!summary ? (
            <SkeletonTable columns={RULE_COLUMNS} rows={3} density="compact" />
          ) : summary.rules.length ? (
            <Table
              data={summary.rules}
              columns={RULE_COLUMNS}
              idKey="id"
              density="compact"
            />
          ) : (
            <Text type="supporting">{summary.rules_empty}</Text>
          )}
        </Panel>
        <Panel title="Indicators">
          {!summary ? (
            <Skeleton width="80%" height={16} />
          ) : (
            <VStack gap={2}>
              <Text type="supporting">{summary.indicators_text}</Text>
              <Link
                href={`/payload-analysis/${encodeURIComponent(hash)}/indicators`}
              >
                Open Indicators
              </Link>
            </VStack>
          )}
        </Panel>
      </Grid>
      {summary && summary.yara.length > 0 && (
        <Panel title={summary.yara_title}>
          <VStack gap={1}>
            {summary.yara.map((name) => (
              <Text key={name} type="code">
                {name}
              </Text>
            ))}
          </VStack>
        </Panel>
      )}
      <Panel title="Legacy static document">
        {!summary ? (
          <Skeleton width="70%" height={16} />
        ) : (
          <VStack gap={2}>
            <Text type="supporting">{summary.legacy.text}</Text>
            <Link href={summary.legacy.href}>{summary.legacy.label}</Link>
          </VStack>
        )}
      </Panel>
    </PayloadAnalysisFrame>
  )
}
