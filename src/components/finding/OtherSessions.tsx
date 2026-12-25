// The sessions an id stands for, or the others on the same network flows
// (APIARY#5328): each leads to its own page. The backend names, orders and
// counts them.
import { Link } from '@astryxdesign/core/Link'
import { List, ListItem } from '@astryxdesign/core/List'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { Panel } from '#/components/DashboardBlocks'
import { EntityLink } from '#/components/EntityLink'
import type { OtherSessionList } from '#/data/contracts/findings'
import { formatDateTime, formatNumber } from '#/lib/format'

export function OtherSessions({ list }: { list: OtherSessionList }) {
  if (!list.count && !list.other_events) return null
  return (
    <Panel title={`${list.label} (${formatNumber(list.count)})`}>
      <VStack gap={1}>
        {list.more && (
          <Text type="supporting">
            The newest {formatNumber(list.rows.length)} are listed.
          </Text>
        )}
        {list.rows.length > 0 && (
          <List density="compact" hasDividers aria-label={list.label}>
            {list.rows.map((row) => (
              <ListItem
                key={row.href || row.id}
                label={
                  row.href ? (
                    <Link href={row.href} hasUnderline>
                      <Text type="code" color="inherit" wordBreak="break-all">
                        {row.id}
                      </Text>
                    </Link>
                  ) : (
                    <Text type="code" wordBreak="break-all">
                      {row.id}
                    </Text>
                  )
                }
                description={
                  <HStack gap={2} vAlign="center" wrap="wrap">
                    {row.sensor && <EntityLink kind="sensor" id={row.sensor} />}
                    {row.ip && <EntityLink kind="source" id={row.ip} />}
                    <Text type="supporting">
                      {formatDateTime(row.first)} to {formatDateTime(row.last)}
                    </Text>
                    <Text type="supporting">
                      {formatNumber(row.events)} events
                    </Text>
                  </HStack>
                }
              />
            ))}
          </List>
        )}
        {list.other_events > 0 && (
          <Text type="supporting">
            {formatNumber(list.other_events)} events of other sessions on the
            same network flows are left out of this page.
          </Text>
        )}
      </VStack>
    </Panel>
  )
}
