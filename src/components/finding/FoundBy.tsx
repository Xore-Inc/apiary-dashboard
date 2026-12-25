// "Findings that name this" (APIARY#5328): the way back from a record to
// every finding that names it. The backend searches, orders and counts; this
// lists what it answers, and says so where a part is empty or unread.
import type { ReactNode } from 'react'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { Link } from '@astryxdesign/core/Link'
import { List, ListItem } from '@astryxdesign/core/List'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { Panel } from '#/components/DashboardBlocks'
import { LevelToken } from '#/components/Detections'
import type {
  FoundKind,
  FoundPart,
  FoundRow,
  Trail,
  TrailKind,
} from '#/data/contracts/findings'
import { formatDateTime, formatNumber } from '#/lib/format'
import { Why, saysWhy } from './Why'

const PARTS: Array<{ kind: FoundKind; title: string; none: string }> = [
  { kind: 'alerts', title: 'Alerts', none: 'No alert' },
  { kind: 'detections', title: 'Rule matches', none: 'No rule match' },
  {
    kind: 'analyses',
    title: 'Analyses of the language model',
    none: 'No analysis of the language model',
  },
  { kind: 'anomalies', title: 'Anomalies', none: 'No anomaly' },
  {
    kind: 'agent_campaigns',
    title: 'Agent activity',
    none: 'No agent activity',
  },
  { kind: 'campaigns', title: 'Campaigns', none: 'No campaign' },
  { kind: 'attackers', title: 'Identities', none: 'No identity' },
]

/** The record the trail is of, in a sentence. */
const RECORD: Record<TrailKind, string> = {
  'llm-analysis': 'analysis',
  'ml-anomaly': 'anomaly',
  detection: 'rule match',
  'agent-campaign': 'activity',
  campaign: 'campaign',
  attacker: 'identity',
  file: 'file',
  session: 'session',
  event: 'event',
  source: 'source address',
}

/** A part with more rows than this starts closed, so that one busy part does
 * not push the page's own content away. */
const OPEN_UP_TO = 5

export function FoundBy({ trail, of }: { trail: Trail; of: TrailKind }) {
  // A part that was not asked for this kind of record is left out.
  const asked = (kind: FoundKind) =>
    trail.found_by[kind] !== undefined || saysWhy(trail, kind)
  if (!PARTS.some(({ kind }) => asked(kind))) return null
  return (
    <Panel title="Findings that name this">
      <VStack gap={2}>
        {PARTS.map(({ kind, title, none }) =>
          asked(kind) ? (
            <Part
              key={kind}
              part={trail.found_by[kind]}
              title={title}
              none={`${none} names this ${RECORD[of]}.`}
            >
              <Why finding={trail} what={kind} />
            </Part>
          ) : null,
        )}
      </VStack>
    </Panel>
  )
}

function Part({
  part,
  title,
  none,
  children,
}: {
  part: FoundPart | undefined
  title: string
  none: string
  /** Why it could not be read. */
  children: ReactNode
}) {
  if (!part)
    return (
      <VStack gap={0.5}>
        <Text weight="semibold">{title}</Text>
        {children}
      </VStack>
    )
  if (part.count === 0 && part.rows.length === 0)
    return <Text type="supporting">{none}</Text>
  const count = `${part.more ? 'more than ' : ''}${formatNumber(part.count)}`
  return (
    <Collapsible
      trigger={`${title} (${count})`}
      defaultIsOpen={part.rows.length <= OPEN_UP_TO}
    >
      <VStack gap={1}>
        {part.count > part.rows.length && (
          <Text type="supporting">
            The newest {formatNumber(part.rows.length)} are listed.
          </Text>
        )}
        <List density="compact" hasDividers>
          {part.rows.map((row) => (
            <ListItem
              key={row.id}
              label={<Title row={row} />}
              description={
                <HStack gap={2} vAlign="center" wrap="wrap">
                  {row.severity && <LevelToken level={row.severity} />}
                  <Text type="supporting">{formatDateTime(row.at)}</Text>
                  {row.through && <Text type="supporting">{row.through}</Text>}
                </HStack>
              }
            />
          ))}
        </List>
      </VStack>
    </Collapsible>
  )
}

function Title({ row }: { row: FoundRow }) {
  const title = row.title || row.id
  return row.href ? (
    <Link href={row.href} hasUnderline>
      <Text color="inherit" wordBreak="break-word">
        {title}
      </Text>
    </Link>
  ) : (
    <Text wordBreak="break-word">{title}</Text>
  )
}
