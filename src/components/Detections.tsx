// APIARY#4339: Sigma detections. The upstream SigmaHQ rules (core+ and
// emerging threats, plus apiary/custom) run every 15 minutes over the event
// indices; every hit is one row here with the rule's level, its ATT&CK
// techniques and the event, session and source it matched.
import { Link } from '@astryxdesign/core/Link'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import type { Detection, DetectionRule } from '#/data/types'
import { EntityLink } from '#/components/EntityLink'
import { SkeletonTable } from '#/components/SkeletonTable'
import { formatDateTime, formatNumber, formatRelative } from '#/lib/format'
import { tableDensity, usePreferences } from '#/lib/prefs'
import { useDeskWidths } from '#/lib/columns'
import type { RoomyColumn } from '#/lib/columns'

const LEVEL_COLOR: Record<
  string,
  'red' | 'orange' | 'yellow' | 'blue' | 'gray'
> = {
  critical: 'red',
  high: 'orange',
  medium: 'yellow',
  low: 'blue',
  informational: 'gray',
}

export function LevelToken({ level }: { level: string }) {
  if (!level) return <Text type="supporting">—</Text>
  return <Token size="sm" color={LEVEL_COLOR[level] ?? 'gray'} label={level} />
}

export const detectionsHref = (ruleId?: string) =>
  ruleId ? `/detections?rule=${encodeURIComponent(ruleId)}` : '/detections'

function Techniques({ ids }: { ids: string[] }) {
  if (!ids.length)
    return (
      <Text type="supporting" color="secondary">
        –
      </Text>
    )
  return (
    <HStack gap={1} wrap="wrap">
      {ids.map((id) => (
        <EntityLink key={id} kind="technique" id={id} />
      ))}
    </HStack>
  )
}

/** What the event carried that the rule looked at, in one line. */
function excerptOf(d: Detection): string {
  const e = d.excerpt
  return (
    e['zeek.uri'] ??
    e['url.path'] ??
    e['process.command_line'] ??
    e['zeek.query'] ??
    e['zeek.user_agent'] ??
    e['user_agent.original'] ??
    ''
  )
}

const detectionColumns = (withSession: boolean): TableColumn<Detection>[] => [
  {
    key: 'timestamp',
    header: 'Time',
    width: pixel(152),
    renderCell: (row) => (
      <Text type="supporting">{formatDateTime(row.timestamp)}</Text>
    ),
  },
  {
    key: 'level',
    header: 'Level',
    width: pixel(96),
    renderCell: (row) => <LevelToken level={row.level} />,
  },
  {
    key: 'rule',
    header: 'Rule',
    width: proportional(2, { minWidth: 220 }),
    renderCell: (row) => (
      <VStack gap={0.5}>
        <Link href={detectionsHref(row.ruleId)}>
          {row.ruleTitle || row.ruleId}
        </Link>
        {excerptOf(row) && (
          <Text
            type="code"
            color="secondary"
            maxLines={1}
            wordBreak="break-all"
          >
            {excerptOf(row)}
          </Text>
        )}
      </VStack>
    ),
  },
  {
    key: 'attack',
    header: 'ATT&CK',
    width: pixel(112),
    renderCell: (row) => <Techniques ids={row.attack} />,
  },
  {
    key: 'source',
    header: 'Source',
    width: pixel(136),
    renderCell: (row) => <EntityLink kind="source" id={row.srcIp} />,
  },
  ...(withSession
    ? [
        {
          key: 'session',
          header: 'Session',
          width: pixel(124),
          renderCell: (row: Detection) => (
            <EntityLink kind="session" id={row.sessionId} />
          ),
        },
      ]
    : []),
  {
    key: 'event',
    header: 'Event',
    width: pixel(120),
    renderCell: (row) => (
      <VStack gap={0.5}>
        <Link href={`/events/${encodeURIComponent(row.eventId)}`}>
          {row.sensor || row.category || 'event'}
        </Link>
        <Text type="supporting" color="secondary">
          {row.target}
        </Text>
      </VStack>
    ),
  },
]

export function DetectionsTable({
  rows,
  withSession = true,
  label,
}: {
  rows: Detection[] | undefined
  withSession?: boolean
  label: string
}) {
  const prefs = usePreferences()
  const columns = detectionColumns(withSession)
  if (!rows)
    return <SkeletonTable columns={columns} rows={8} density="compact" />
  if (!rows.length)
    return (
      <Text type="supporting">
        No upstream Sigma rule matched in this window.
      </Text>
    )
  return (
    <Table
      data={rows}
      columns={columns}
      idKey="id"
      density={tableDensity(prefs)}
      aria-label={label}
    />
  )
}

const ruleColumns: RoomyColumn<DetectionRule>[] = [
  {
    key: 'level',
    header: 'Level',
    width: pixel(96),
    renderCell: (row) => <LevelToken level={row.level} />,
  },
  {
    key: 'title',
    header: 'Rule',
    width: proportional(3, { minWidth: 200 }),
    renderCell: (row) => (
      <VStack gap={0.5}>
        <Link href={detectionsHref(row.id)}>{row.title || row.id}</Link>
        <Text type="supporting" color="secondary" maxLines={2}>
          {row.description}
        </Text>
      </VStack>
    ),
  },
  {
    key: 'attack',
    header: 'ATT&CK',
    width: pixel(112),
    renderCell: (row) => <Techniques ids={row.attack} />,
  },
  {
    key: 'count',
    header: 'Hits',
    width: pixel(76),
    align: 'end',
    renderCell: (row) => formatNumber(row.count),
  },
  {
    key: 'sessions',
    header: 'Sessions',
    width: pixel(76),
    deskWidth: 88,
    align: 'end',
    renderCell: (row) => formatNumber(row.sessions),
  },
  {
    key: 'sources',
    header: 'Sources',
    width: pixel(76),
    deskWidth: 88,
    align: 'end',
    renderCell: (row) => formatNumber(row.sources),
  },
  {
    key: 'provenance',
    header: 'Source, licence',
    width: proportional(1, { minWidth: 120 }),
    renderCell: (row) => (
      <VStack gap={0.5}>
        <Text color="inherit">
          {row.source === 'apiary/custom'
            ? 'apiary/custom'
            : `SigmaHQ ${row.release}`}
        </Text>
        <Text type="supporting" color="secondary">
          {[
            row.package.replace('sigma_', '').replace('_plus', '+'),
            row.license,
          ]
            .filter(Boolean)
            .join(', ')}
        </Text>
      </VStack>
    ),
  },
  {
    key: 'last',
    header: 'Last hit',
    width: pixel(120),
    renderCell: (row) => (
      <Text type="supporting">{formatRelative(row.last)}</Text>
    ),
  },
]

export function DetectionRulesTable({
  rows,
}: {
  rows: DetectionRule[] | undefined
}) {
  const prefs = usePreferences()
  const columns = useDeskWidths(ruleColumns)
  if (!rows)
    return <SkeletonTable columns={columns} rows={6} density="compact" />
  if (!rows.length)
    return <Text type="supporting">No rule matched in this window.</Text>
  return (
    <Table
      data={rows}
      columns={columns}
      idKey="id"
      density={tableDensity(prefs)}
      aria-label="Sigma rules with hits, most hits first"
    />
  )
}
