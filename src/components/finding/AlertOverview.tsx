// The first screen of an alert (APIARY#5328): why it is one, where it comes
// from, what was recorded, then what is known about it. Under that the rules,
// the records it names and the whole answer.
import { Link } from '@astryxdesign/core/Link'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { ActionLink } from '#/components/ActionLink'
import { Panel } from '#/components/DashboardBlocks'
import { JsonBlock } from '#/components/EntityBlocks'
import type { AlertFinding } from '#/data/contracts/findings'
import { formatDateTime, formatNumber } from '#/lib/format'
import { AlertReviewPanel } from './AlertReviewPanel'
import { FindingEvents } from './FindingEvents'
import { FindingLinks } from './FindingLinks'
import { Rest, Why, saysWhy } from './Why'

export function AlertOverview({ alert }: { alert: AlertFinding }) {
  return (
    <VStack gap={4}>
      <VStack gap={2}>
        {alert.reason && (
          <Text size="lg" wordBreak="break-word">
            {alert.reason}
          </Text>
        )}
        {alert.href && (
          <ActionLink href={alert.href}>
            Open the finding&apos;s page
          </ActionLink>
        )}
      </VStack>
      {alert.review && (
        <AlertReviewPanel alertKey={alert.key} review={alert.review} />
      )}
      <FindingLinks finding={alert} />
      <FindingEvents finding={alert} />
      <Panel title="Facts">
        <Why finding={alert} what="facts" />
        <MetadataList label={{ position: 'start', width: 128 }}>
          {[
            ...alert.facts.map((fact) => (
              <MetadataListItem key={fact.label} label={fact.label}>
                <Text wordBreak="break-word">{fact.value}</Text>
              </MetadataListItem>
            )),
            <MetadataListItem key="first" label="First seen">
              {formatDateTime(alert.first_seen)}
            </MetadataListItem>,
            <MetadataListItem key="last" label="Last seen">
              {formatDateTime(alert.last_seen)}
            </MetadataListItem>,
            alert.last_notified ? (
              <MetadataListItem key="notified" label="Notified">
                {formatDateTime(alert.last_notified)}
              </MetadataListItem>
            ) : null,
          ]}
        </MetadataList>
        <Rest finding={alert} what="facts" />
        <Text type="supporting">
          The alert worker has checked this condition{' '}
          {formatNumber(alert.checked)} times. That is not a number of events.
        </Text>
      </Panel>
      {alert.rules.length > 0 && (
        <Panel title="Rules">
          <HStack gap={1} wrap="wrap">
            {alert.rules.map((rule) => (
              <Token key={rule} size="sm" label={rule} />
            ))}
          </HStack>
          <Rest finding={alert} what="rules" />
        </Panel>
      )}
      {(alert.records.length > 0 || saysWhy(alert, 'records')) && (
        <Panel title="Records">
          <Why finding={alert} what="records" />
          <VStack gap={1}>
            {alert.records.map((record) => (
              <HStack key={`${record.store}:${record.id}`} gap={2} wrap="wrap">
                <Text type="supporting">{record.store}</Text>
                {record.href ? (
                  <Link href={record.href} hasUnderline>
                    <Text type="code" color="inherit" wordBreak="break-all">
                      {record.id}
                    </Text>
                  </Link>
                ) : (
                  <Text type="code" wordBreak="break-all">
                    {record.id}
                  </Text>
                )}
              </HStack>
            ))}
          </VStack>
          <Rest finding={alert} what="records" />
        </Panel>
      )}
      <Panel title="Raw record">
        <JsonBlock value={alert} maxHeight={360} />
      </Panel>
    </VStack>
  )
}
