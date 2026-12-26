// What the analyses of a run's sample name it (APIARY#4399): each name with
// its source and how far it can be trusted, as the backend words them. A
// source that could not be read is said, so it never looks like "none".
import { useQuery } from '@tanstack/react-query'
import { Link } from '@astryxdesign/core/Link'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { runFamilyHintsQuery } from '#/data/resources'
import { describeError } from '#/lib/actionError'

export function FamilyHints({ runId }: { runId: string }) {
  const query = useQuery(runFamilyHintsQuery(runId))
  if (query.isPending) return <Skeleton height={24} />
  if (query.isError)
    return (
      <Text type="supporting">{`Family hints could not be read: ${describeError(query.error)}`}</Text>
    )
  if (!query.data) return null
  const { hints, note, unread } = query.data
  return (
    <VStack gap={1}>
      <Text type="supporting">Family</Text>
      {hints.map((h) => (
        <HStack
          key={`${h.source}-${h.name}`}
          gap={1}
          wrap="wrap"
          vAlign="center"
        >
          {/* In full: a rule's name is often too long for a token. */}
          <Text weight="semibold" wordBreak="break-all">
            {h.name}
          </Text>
          <Text type="supporting">{`${h.kind === 'rule' ? `${h.source} rule` : h.source}, ${h.certainty}: ${h.basis}`}</Text>
          {h.url && (
            <Link href={h.url} isExternalLink>
              Search Malpedia
            </Link>
          )}
        </HStack>
      ))}
      {note && <Text type="supporting">{note}</Text>}
      {unread.map((source) => (
        <Text key={source} type="supporting">
          {`${source} could not be read.`}
        </Text>
      ))}
    </VStack>
  )
}
