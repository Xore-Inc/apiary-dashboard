// The events behind a finding (APIARY#5328): what was recorded, when and by
// which sensor, each opening as one event. The backend picks them, counts
// them and names the page with all of them.
import { Link } from '@astryxdesign/core/Link'
import { List, ListItem } from '@astryxdesign/core/List'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { ActionLink } from '#/components/ActionLink'
import { CommandValue } from '#/components/CommandValue'
import { Panel } from '#/components/DashboardBlocks'
import { EntityLink } from '#/components/EntityLink'
import { ReadingLine, RecordedLine } from '#/components/LineReading'
import type { Finding, FindingEvent } from '#/data/contracts/findings'
import { formatDateTime, formatNumber } from '#/lib/format'
import { Why, saysWhy } from './Why'

export function FindingEvents({
  finding,
  isBounded = false,
  here,
}: {
  finding: Finding
  /** Scrolls in a box of its own, where the page has more to show below. */
  isBounded?: boolean
  /** The page this stands on: no link from a page to itself. */
  here?: string
}) {
  const { count, count_of: countOf, more, rows, href } = finding.events
  const marked = finding.events.marked ?? []
  const markedWhy = finding.events.marked_why
  if (!rows.length && !saysWhy(finding, 'events') && count === null) return null
  return (
    <Panel
      title="Events"
      action={
        href && href !== here ? (
          <ActionLink href={href}>All events</ActionLink>
        ) : undefined
      }
    >
      {/* What the backend set apart comes before the whole list. */}
      {marked.length > 0 && (
        <VStack gap={1}>
          <Text weight="semibold">Picked out</Text>
          <List density="compact" hasDividers aria-label="Picked out">
            {marked.map((row) => (
              <ListItem
                key={row.id}
                label={<Recorded row={row} />}
                description={<Where row={row} />}
              />
            ))}
          </List>
        </VStack>
      )}
      {markedWhy && <Text type="supporting">{markedWhy}</Text>}
      {count !== null && (
        <Text type="supporting">
          {more ? `${formatNumber(rows.length)} of ` : ''}
          {formatNumber(count)} {countOf}
        </Text>
      )}
      <Why finding={finding} what="events" />
      {rows.length > 0 && (
        <VStack
          gap={0}
          isScrollable={isBounded}
          className={isBounded ? 'max-h-80' : undefined}
        >
          <List density="compact" hasDividers aria-label="Events behind it">
            {rows.map((row) => (
              <ListItem
                key={row.id}
                label={<Recorded row={row} />}
                description={<Where row={row} />}
              />
            ))}
          </List>
        </VStack>
      )}
    </Panel>
  )
}

/** Their words, whole and on tape, with what our rules read in them. */
function Recorded({ row }: { row: FindingEvent }) {
  if (!row.stored)
    return <Text type="supporting">This event is no longer stored.</Text>
  const command = row.pivots?.command
  if (command) return <CommandValue raw={command} />
  return (
    <VStack gap={0.5}>
      <RecordedLine text={row.detail || '—'} reading={row.reading} />
      <ReadingLine reading={row.reading} />
    </VStack>
  )
}

function Where({ row }: { row: FindingEvent }) {
  const time = row.time ? formatDateTime(row.time) : ''
  return (
    <HStack gap={2} vAlign="center" wrap="wrap">
      {row.href ? (
        <Link href={row.href} label={`Open the event of ${time}`}>
          {time}
        </Link>
      ) : (
        time && <Text type="supporting">{time}</Text>
      )}
      {row.mark && <Text type="supporting">{row.mark}</Text>}
      {row.note && <Text type="supporting">{row.note}</Text>}
      {row.sensor && <EntityLink kind="sensor" id={row.sensor} />}
      {row.src_ip && <EntityLink kind="source" id={row.src_ip} />}
    </HStack>
  )
}
