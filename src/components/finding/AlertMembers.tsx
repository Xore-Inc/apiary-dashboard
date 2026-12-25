// The record behind an alert: its key, how long it has been seen and its
// state. One alert is one record.
import { List, ListItem } from '@astryxdesign/core/List'
import { HStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { Panel } from '#/components/DashboardBlocks'
import type { AlertFinding } from '#/data/contracts/findings'
import { formatDateTime, formatNumber } from '#/lib/format'

export function AlertMembers({ alert }: { alert: AlertFinding }) {
  return (
    <Panel title="Members (1)">
      <List density="compact" hasDividers>
        <ListItem
          label={
            <Text type="code" maxLines={3} wordBreak="break-all">
              {alert.key}
            </Text>
          }
          description={`${formatDateTime(alert.first_seen)} → ${formatDateTime(alert.last_seen)}`}
          endContent={
            <HStack gap={2} vAlign="center">
              <Token
                size="sm"
                label={alert.acknowledged ? 'acknowledged' : 'new'}
                color={alert.acknowledged ? 'gray' : 'orange'}
              />
              <Text type="supporting">
                checked {formatNumber(alert.checked)} times
              </Text>
            </HStack>
          }
        />
      </List>
    </Panel>
  )
}
