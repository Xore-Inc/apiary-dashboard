import { pageSsr } from '#/lib/pageSsr'
import { Grid } from '@astryxdesign/core/Grid'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@astryxdesign/core/SegmentedControl'
import { Text } from '@astryxdesign/core/Text'
import { createFileRoute } from '@tanstack/react-router'
import { ActionLink } from '#/components/ActionLink'
import { Panel, StatTile } from '#/components/DashboardBlocks'
import { DetectionRulesTable, DetectionsTable } from '#/components/Detections'
import { PageFrame } from '#/components/PageFrame'
import type { DetectionFilter } from '#/data/types'
import { textParam } from '#/lib/searchParams'
import { ensure, usePageQuery } from '#/lib/query'
import { detectionsQuery, feedsQuery } from '#/data/resources'

const LEVELS = ['critical', 'high', 'medium', 'low', 'informational'] as const
type Search = { level?: (typeof LEVELS)[number]; rule?: string }

/** The app-wide range as the detections read takes it: the day for the
 * shorter presets, 90 days (the retention) for All time. */
const windowOf = (
  range: string | undefined,
): NonNullable<DetectionFilter['range']> =>
  range === '7d'
    ? '7d'
    : range === '30d'
      ? '30d'
      : range === 'all'
        ? '90d'
        : '24h'

const filterOf = (s: Search & { range?: string }): DetectionFilter => ({
  range: windowOf(s.range),
  level: s.level,
  ruleId: s.rule,
  size: 200,
})

export const Route = createFileRoute('/_layout/detections')({
  ssr: pageSsr,
  validateSearch: (search: Record<string, unknown>): Search => ({
    level: LEVELS.find((l) => l === search.level),
    rule: textParam(search.rule),
  }),
  loaderDeps: ({ search }) => filterOf(search),
  loader: ({ deps, context }) => ensure(context, detectionsQuery(deps)),
  component: DetectionsPage,
  pendingComponent: DetectionsPage,
})

function DetectionsPage() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const data = usePageQuery(detectionsQuery(filterOf(search)))
  const feeds = usePageQuery(feedsQuery())
  const sigma = feeds?.sources.find((f) => f.source === 'sigma-active')
  const run = feeds?.sources.find((f) => f.source === 'sigma-run')
  const rule = search.rule
    ? data?.rules.find((r) => r.id === search.rule)
    : undefined
  const level = (key: string) =>
    data?.levels.find((l) => l.key === key)?.count ?? 0

  return (
    <PageFrame
      title={rule ? rule.title : 'Sigma detections'}
      description={
        rule
          ? rule.description
          : 'Upstream SigmaHQ rules (core+ and emerging threats) and apiary/custom rules, run every 15 minutes over the Zeek, Traefik and sensor events. Every row is one rule matching one event.'
      }
      actions={
        search.rule ? (
          <ActionLink href="/detections">All rules</ActionLink>
        ) : undefined
      }
      toolbar={
        <HStack gap={3} vAlign="center" wrap="wrap">
          <SegmentedControl
            label="Level"
            value={search.level ?? 'all'}
            onChange={(value) =>
              void navigate({
                search: {
                  ...search,
                  level:
                    value === 'all' ? undefined : (value as Search['level']),
                },
              })
            }
          >
            <SegmentedControlItem value="all" label="All" />
            {LEVELS.slice(0, 4).map((l) => (
              <SegmentedControlItem key={l} value={l} label={l} />
            ))}
          </SegmentedControl>
        </HStack>
      }
    >
      <VStack gap={6}>
        <Grid columns={{ minWidth: 180, repeat: 'fit' }} gap={4}>
          <StatTile
            label="Detections"
            value={data?.total}
            caption={`in the last ${windowOf(search.range)}`}
          />
          <StatTile
            label="Rules with hits"
            value={data?.rules.length}
            caption={
              data ? `${level('critical')} critical, ${level('high')} high` : ''
            }
          />
          <StatTile
            label="Active rules"
            // Feeds answered without the set: not available, not loading (#704).
            value={sigma ? sigma.counts.active : feeds && null}
            caption={
              sigma
                ? `SigmaHQ ${sigma.upstreamRelease}, ${sigma.counts.quarantined ?? 0} quarantined`
                : 'no active Sigma set yet'
            }
            href="/source-health"
          />
          <StatTile
            label="Minutes since the last run"
            value={
              run?.ageHours === null || run?.ageHours === undefined
                ? feeds && null
                : Math.round(run.ageHours * 60)
            }
            caption={
              run ? `run ${run.state}, every 15 min` : 'no run recorded yet'
            }
            href="/source-health"
          />
        </Grid>
        {!rule && (
          <Panel title="Rules with hits">
            <DetectionRulesTable rows={data?.rules} />
          </Panel>
        )}
        <Panel title={rule ? 'Hits of this rule' : 'Newest detections'}>
          <VStack gap={2}>
            <DetectionsTable
              rows={data?.detections}
              label="Sigma detections, newest first"
            />
            {data && data.total > data.detections.length && (
              <Text
                type="supporting"
                color="secondary"
              >{`Showing the newest ${data.detections.length} of ${data.total}. Narrow by rule or level for the rest.`}</Text>
            )}
          </VStack>
        </Panel>
      </VStack>
    </PageFrame>
  )
}
