import { pageSsr } from '#/lib/pageSsr'
import { ActionLink } from '#/components/ActionLink'
import { VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { createFileRoute, useSearch } from '@tanstack/react-router'
import { weekRangeOf } from '#/lib/range'
import {
  CampaignTimeline,
  CoverageHeatmap,
  FlowSankey,
} from '#/components/charts'
import { SessionClassData } from '#/components/ChartData'
import { Panel } from '#/components/DashboardBlocks'
import { SkeletonBlock } from '#/components/EntityBlocks'
import { PageFrame } from '#/components/PageFrame'
import { ensure, usePageQuery } from '#/lib/query'
import { killChainQuery } from '#/data/resources'

export const Route = createFileRoute('/_layout/kill-chain')({
  ssr: pageSsr,
  // The flow and the coverage read the range the picker chose, seven days at most (APIARY#426).
  loaderDeps: ({ search }) => ({ range: search.range }),
  loader: ({ deps, context }) =>
    ensure(context, killChainQuery(sinceOf(deps.range))),
  component: KillChainPage,
  pendingComponent: KillChainPage,
})

/** The window the page reads for a range: its presets, seven days for the rest. */
function sinceOf(raw: unknown): string {
  return weekRangeOf(typeof raw === 'string' ? raw : undefined)
}

function KillChainPage() {
  const range = useSearch({
    strict: false,
    select: (search: Record<string, unknown>) =>
      typeof search.range === 'string' ? search.range : undefined,
  })
  const data = usePageQuery(killChainQuery(sinceOf(range)))
  return (
    <PageFrame
      title="Kill-chain analytics"
      description="How attackers progress through MITRE ATT&CK tactics. Behavior context only, never actor attribution."
      actions={
        <>
          <ActionLink href="/campaigns">Network campaigns</ActionLink>
          <ActionLink href="/attackers">Attacker identities</ActionLink>
        </>
      }
    >
      <VStack gap={6}>
        <Panel title="Kill-chain flow">
          <Text color="secondary">
            Each attacker session contributes one flow unit between every pair
            of tactics its traffic touched, in kill-chain order.
          </Text>
          {data ? (
            <FlowSankey flow={data.flow} />
          ) : (
            <SkeletonBlock height={360} />
          )}
        </Panel>
        <Panel
          title="Campaign timeline"
          action={<ActionLink href="/campaigns">All campaigns</ActionLink>}
        >
          <Text color="secondary">
            Current network campaigns, from first to last observed activity.
            Every campaign on record; the range does not narrow this list.
          </Text>
          {data ? (
            <CampaignTimeline rows={data.timeline} />
          ) : (
            <SkeletonBlock height={240} />
          )}
        </Panel>
        <Panel title="ATT&CK coverage">
          <Text color="secondary">
            Every technique this deployment has evidence for, grouped by tactic.
            Darker cells mean more observed events, not more severe activity.
          </Text>
          {data?.coverage_note && (
            <Text color="secondary">{data.coverage_note}</Text>
          )}
          {data ? (
            <CoverageHeatmap tactics={data.tactics} cells={data.coverage} />
          ) : (
            <SkeletonBlock height={420} />
          )}
        </Panel>
        {data?.session_classes && (
          <Panel title="Sessions that only looked around">
            <Text color="secondary">{data.session_classes.note}</Text>
            <SessionClassData rows={data.session_classes.rows} />
          </Panel>
        )}
      </VStack>
    </PageFrame>
  )
}
