import { FieldStatus } from '@astryxdesign/core/FieldStatus'
import { Grid } from '@astryxdesign/core/Grid'
import { VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { useQuery } from '@tanstack/react-query'
import {
  CountTable,
  NotAvailable,
  Panel,
  StatTile,
} from '#/components/DashboardBlocks'
import { SkeletonBlock } from '#/components/EntityBlocks'
import { WorldMap } from '#/components/WorldMap'
import type {
  GeographyState,
  SourcesGeography,
  SourcesListPage,
} from '#/data/types'
import { useDeferredData } from '#/lib/pending'
import type { ResourceOptions } from '#/lib/query'

const MAP_HEIGHT = 420
/** About what the two texts take, so little moves when they arrive. */
const TEXT_HEIGHT = 64

/** A region's window and what it leaves out, always in view (#717). */
function Coverage({
  region,
  failed,
}: {
  failed: boolean
  region:
    | {
        state: GeographyState
        caption: string
        coverage_text: string
        empty_text: string
      }
    | undefined
}) {
  if (!region) return failed ? null : <SkeletonBlock height={TEXT_HEIGHT} />
  return (
    <VStack gap={1}>
      {region.empty_text && <Text>{region.empty_text}</Text>}
      {region.state === 'current' ? (
        <Text type="supporting">{region.caption}</Text>
      ) : (
        <FieldStatus
          type="warning"
          variant="detached"
          message={region.caption}
        />
      )}
      {region.coverage_text && (
        <Text type="supporting">{region.coverage_text}</Text>
      )}
    </VStack>
  )
}

/** Above the list of sources: where they are and how many. The map and the
 * country totals are a read of their own, so neither a filter nor a page
 * redraws them, and either half shows without the other. */
export function SourcesSummary({
  stats,
  note,
  geography,
}: {
  stats: SourcesListPage['stats'] | undefined
  note: string | null | undefined
  geography: ResourceOptions<SourcesGeography>
}) {
  const { data: answer, isError } = useQuery(geography)
  // The answer can be there before the page is hydrated, over the server's
  // skeleton: it is drawn after that, as on the overview.
  const data = useDeferredData(answer)
  const failed = isError && answer === undefined
  const map = data?.map
  const countries = data?.countries
  const byCountry = countries?.rows.map((c) => ({
    id: c.country,
    label: c.country,
    count: c.events,
  }))
  return (
    <Grid columns={{ minWidth: 320, repeat: 'fit' }} gap={4}>
      <Panel
        title="Attack origins"
        action={
          <Text type="supporting">Click a country to see its events</Text>
        }
      >
        {failed || map?.state === 'unavailable' ? (
          <NotAvailable />
        ) : map ? (
          <WorldMap points={map.points} range={map.events_range} />
        ) : (
          <SkeletonBlock height={MAP_HEIGHT} />
        )}
        <Coverage region={map} failed={failed} />
      </Panel>
      <VStack gap={4}>
        <Grid columns={{ minWidth: 150, repeat: 'fit' }} gap={3}>
          <StatTile label="Unique source IPs" value={stats?.unique} />
          <StatTile
            label="Countries"
            value={failed ? null : countries?.total}
          />
          <StatTile label="Sessions" value={stats?.sessions} />
          <StatTile
            label="Login attempts"
            value={stats?.logins}
            href="/events?kind=login"
          />
        </Grid>
        <Text type="supporting">
          {`The filter narrows the list below, not the map or the totals. ${note ?? ''}`}
        </Text>
        <Panel title="By country">
          <CountTable
            header="Country"
            countHeader="Events"
            rows={
              failed || countries?.state === 'unavailable' ? null : byCountry
            }
            linkTo={(country) =>
              countries?.rows.find((c) => c.country === country)?.href ?? ''
            }
          />
          <Coverage region={countries} failed={failed} />
        </Panel>
      </VStack>
    </Grid>
  )
}
