import { Button } from '@astryxdesign/core/Button'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import type { CanaryDetail, CanaryTrigger } from '#/data/types'
import { ActionLink } from '#/components/ActionLink'
import {
  CanaryPlacements,
  CanaryRetirement,
} from '#/components/details/CanaryLifecycle'
import { apiHref } from '#/lib/apiHref'
import { formatDateTime } from '#/lib/format'
import { EntityLink } from '#/components/EntityLink'

const tokenHref = (id: string) => `/canarytokens/${encodeURIComponent(id)}`

export function TokenInspector({ detail }: { detail: CanaryDetail }) {
  const { token, firings, actions, replaces, replacedBy } = detail
  return (
    <VStack gap={4}>
      <HStack gap={2} vAlign="center" wrap="wrap">
        <Token size="sm" label={token.type} />
        {firings.total > 0 ? (
          <Token size="sm" color="red" label={`fired ${firings.total}×`} />
        ) : (
          <Token size="sm" label="never fired" />
        )}
        {token.retirement ? (
          <Token size="sm" color="orange" label={token.retirement} />
        ) : null}
      </HStack>
      <Text>{token.memo}</Text>
      <MetadataList label={{ position: 'start', width: 96 }}>
        <MetadataListItem label="URL">
          <Text type="code" wordBreak="break-all">
            {token.url}
          </Text>
        </MetadataListItem>
        <MetadataListItem label="Hostname">
          <Text type="code" wordBreak="break-all">
            {token.hostname}
          </Text>
        </MetadataListItem>
        <MetadataListItem label="Created">
          {formatDateTime(token.createdAt)}
        </MetadataListItem>
        <MetadataListItem label="Created by">
          {token.createdBy}
        </MetadataListItem>
        <MetadataListItem label="ID">
          <Text type="code" wordBreak="break-all">
            {token.id}
          </Text>
        </MetadataListItem>
        {replaces ? (
          <MetadataListItem label="Replaces">
            <ActionLink href={tokenHref(replaces)}>Earlier token</ActionLink>
          </MetadataListItem>
        ) : null}
        {replacedBy.map((id) => (
          <MetadataListItem key={id} label="Replaced by">
            <ActionLink href={tokenHref(id)}>Later token</ActionLink>
          </MetadataListItem>
        ))}
      </MetadataList>
      <HStack gap={2} wrap="wrap">
        <Button
          label="Copy URL"
          size="sm"
          variant="secondary"
          onClick={() => void navigator.clipboard.writeText(token.url)}
        />
        {token.artifact && actions.download && (
          <Button
            label="Download artifact"
            size="sm"
            variant="secondary"
            href={apiHref(
              `/api/canarytoken/${encodeURIComponent(token.id)}/download`,
            )}
          />
        )}
      </HStack>
      <CanaryPlacements detail={detail} />
      <CanaryRetirement detail={detail} />
      {firings.rows.length > 0 && (
        <VStack gap={1}>
          <Text weight="semibold">
            {firings.total > firings.rows.length
              ? `Firings (newest ${firings.rows.length} of ${firings.total})`
              : 'Firings'}
          </Text>
          {firings.rows.map((f) => (
            <HStack key={f.id} gap={2} wrap="wrap">
              {/* A benchmark firing is no event of its own; the rest
                  opens as one, however old. */}
              {f.hasEvent ? (
                <ActionLink href={`/events/${encodeURIComponent(f.id)}`}>
                  {formatDateTime(f.triggeredAt)}
                </ActionLink>
              ) : (
                <Text>{formatDateTime(f.triggeredAt)}</Text>
              )}
              <Text type="supporting">{f.about}</Text>
            </HStack>
          ))}
        </VStack>
      )}
    </VStack>
  )
}

export function TriggerInspector({ trigger }: { trigger: CanaryTrigger }) {
  return (
    <VStack gap={4}>
      {/* In a row of its own, as the button below: a token straight in
          the column stretched into a bar across the page. */}
      <HStack>
        <Token size="sm" color="red" label={trigger.type} />
      </HStack>
      <Text>{trigger.memo}</Text>
      <MetadataList label={{ position: 'start', width: 96 }}>
        <MetadataListItem label="Fired">
          {formatDateTime(trigger.triggeredAt)}
        </MetadataListItem>
        <MetadataListItem label="Source">
          <EntityLink kind="source" id={trigger.srcIp} />
        </MetadataListItem>
        <MetadataListItem label="Location">{trigger.location}</MetadataListItem>
        <MetadataListItem label="User agent">
          <Text type="code">{trigger.userAgent}</Text>
        </MetadataListItem>
      </MetadataList>
      {trigger.manageUrl && (
        <HStack>
          <Button
            label="Manage token"
            size="sm"
            variant="secondary"
            href={trigger.manageUrl}
            target="_blank"
            rel="noopener noreferrer"
          />
        </HStack>
      )}
    </VStack>
  )
}
