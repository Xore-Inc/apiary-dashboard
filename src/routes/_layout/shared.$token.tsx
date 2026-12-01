// /shared/{token} — a read-only report shared from one analysis run (APIARY #4102).
// Signed-in users only (Xore, 2026-12-01: a visitor with no session gets
// nothing): the page sits under the signed-in layout, so the session guard
// sends a visitor to sign in first and back here after. The signed, expiring,
// revocable link is then an extra grant: it shows a signed-in user who could
// not otherwise see the run (a viewer, an admin's run) its state and its
// analyzers' summaries, and nothing else: no owner, no samples.
import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Card } from '@astryxdesign/core/Card'
import { Heading } from '@astryxdesign/core/Heading'
import { List, ListItem } from '@astryxdesign/core/List'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { getSharedRun } from '#/data/queries'
import { formatDateTime } from '#/lib/format'
import { RunStateToken } from '#/components/analyzers/RunStateToken'

export const Route = createFileRoute('/_layout/shared/$token')({
  component: SharedRunPage,
})

const REFUSED: Record<string, string> = {
  expired: 'This link has expired.',
  malformed: 'This link is not valid.',
  signature: 'This link is not valid.',
  unavailable: 'This link has been revoked or is no longer available.',
}

function SharedRunPage() {
  const { token } = Route.useParams()
  const shared = useQuery({ queryKey: ['getSharedRun', token], queryFn: () => getSharedRun(token), retry: false })

  if (shared.isPending) return <Text type="supporting">Loading the shared report…</Text>
  if (shared.isError) return <Banner status="error" title="Report unavailable" description="The report could not be loaded. Try again later." />
  if (!shared.data.ok) return <Banner status="warning" title="Report unavailable" description={REFUSED[shared.data.reason] ?? 'This link is not available.'} />

  const { run, share } = shared.data.view
  return (
    // A named region: what the link grants, apart from the signed-in shell around it.
    <section aria-label="Shared analysis report">
    <VStack gap={4}>
      <Heading level={2} accessibilityLevel={1}>
        Shared analysis report
      </Heading>
      <Card padding={4}>
        <MetadataList orientation="vertical">
          <MetadataListItem label="Run">{run.id}</MetadataListItem>
          <MetadataListItem label="Status">
            <RunStateToken state={run.state} />
          </MetadataListItem>
          <MetadataListItem label="Started">{formatDateTime(run.createdAt)}</MetadataListItem>
          <MetadataListItem label="Last update">{formatDateTime(run.updatedAt)}</MetadataListItem>
          <MetadataListItem label="Link expires">{formatDateTime(share.expiresAt)}</MetadataListItem>
        </MetadataList>
      </Card>
      <List density="compact" hasDividers>
        {run.children.map((child) => (
          <ListItem
            key={child.analyzerId}
            label={
              <VStack gap={0.5}>
                <Text weight="semibold">{child.displayName}</Text>
                <RunStateToken state={child.state} />
              </VStack>
            }
            description={<Text type="supporting">{child.summary || 'No summary.'}</Text>}
          />
        ))}
      </List>
    </VStack>
    </section>
  )
}
