import { useQuery } from '@tanstack/react-query'
import { VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { analyzerCatalogQuery } from '#/data/resources'
import type { AnalyzerId } from '#/data/types'

/** Says, above a route's result, why that route cannot run this payload (#4031).
 * Reads the same catalog the run dialog uses, so the reason matches what a
 * queue attempt would report. Renders nothing when the route is ready or not
 * applicable to this sample. */
export function RouteReadiness({
  hash,
  analyzers,
}: {
  hash: string
  analyzers: AnalyzerId[]
}) {
  const catalog = useQuery({
    ...analyzerCatalogQuery(hash),
    enabled: Boolean(hash),
  })
  const blocked = (catalog.data?.analyzers ?? []).filter(
    (a) =>
      analyzers.includes(a.id) &&
      a.applicable &&
      a.availability !== 'available',
  )
  if (blocked.length === 0) return null
  return (
    <VStack gap={1}>
      {blocked.map((a) => (
        <Text key={a.label} type="supporting">
          {`${a.label} is unavailable: ${a.availabilityNote ?? a.reason ?? 'not ready on this host'}`}
        </Text>
      ))}
    </VStack>
  )
}
