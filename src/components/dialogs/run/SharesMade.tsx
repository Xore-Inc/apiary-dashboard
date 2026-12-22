import { Banner } from '@astryxdesign/core/Banner'
import { Card } from '@astryxdesign/core/Card'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { VStack } from '@astryxdesign/core/Stack'
import { Heading, Text } from '@astryxdesign/core/Text'
import type { QueuedShare } from '#/data/types'

/** The links made when the run was queued, each with its code once. */
export function SharesMade({ shares }: { shares: QueuedShare[] }) {
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  return (
    <VStack gap={4}>
      <Heading level={3}>Share links made</Heading>
      <Banner
        status="warning"
        title="Copy each code now"
        description="An access code is shown only here. The server keeps its salted hash; five wrong codes lock that link. Signed-in users open a link without its code. Revoke a link on the run’s report."
      />
      {shares.map((share, i) => (
        <Card key={share.shareId ?? i} variant="muted" padding={3}>
          {share.error || !share.token ? (
            <Text type="supporting">{`${share.label || `Link ${i + 1}`}: not created (${share.error ?? 'no token'}).`}</Text>
          ) : (
            <MetadataList orientation="vertical">
              <MetadataListItem label="Label">
                {share.label || '—'}
              </MetadataListItem>
              <MetadataListItem label="Link">
                <Text type="code">{`${origin}/shared/${share.token}`}</Text>
              </MetadataListItem>
              <MetadataListItem label="Access code">
                {share.code ? (
                  <Text type="code">{share.code}</Text>
                ) : (
                  'No code was issued: the link opens for signed-in users only.'
                )}
              </MetadataListItem>
              <MetadataListItem label="Expires">
                {share.expiresAt
                  ? new Date(share.expiresAt).toUTCString()
                  : '—'}
              </MetadataListItem>
            </MetadataList>
          )}
        </Card>
      ))}
    </VStack>
  )
}
