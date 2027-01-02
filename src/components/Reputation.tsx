// APIARY#4339 feeds-2: reputation of an address, a payload hash or a domain.
// Every upstream feed (Spamhaus DROP, FireHOL, abuse.ch, MISP, ...) and lookup
// service (AbuseIPDB, GreyNoise, VirusTotal, OTX, ...) that knows the indicator
// is one row with its verdict, its own words, the version it came from and
// when it was looked up. Feeds are matched at ingest and on read; lookup
// services are asked for hashes, addresses and domains only.
import { Tooltip } from '@astryxdesign/core/Tooltip'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { Link } from '@astryxdesign/core/Link'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import type {
  RepBadge,
  RepEntry,
  RepLevel,
  Relevance,
  Reputation,
} from '#/data/types'
import { isBackendGap } from '#/lib/backendGap'
import type { BackendGap } from '#/lib/backendGap'
import { formatDateTime } from '#/lib/format'
import { tableDensity, usePreferences } from '#/lib/prefs'
import { Panel } from './DashboardBlocks'
import { PanelBackendGap } from './PanelBackendGap'
import { SkeletonTable } from './SkeletonTable'

const LEVEL_COLOR: Record<RepLevel, 'red' | 'orange' | 'green' | 'gray'> = {
  malicious: 'red',
  suspicious: 'orange',
  benign: 'green',
  unknown: 'gray',
}

const LEVEL_LABEL: Record<RepLevel, string> = {
  malicious: 'malicious',
  suspicious: 'suspicious',
  benign: 'clean',
  unknown: 'unknown',
}

/** The worst verdict as one token: how many sources flagged it, or "clean". */
export function RepToken({ rep }: { rep?: RepBadge }) {
  if (!rep || rep.level === 'unknown')
    return (
      <Text type="supporting" color="secondary">
        –
      </Text>
    )
  const label =
    rep.flagged > 0
      ? `${LEVEL_LABEL[rep.level]} · ${rep.flagged}`
      : LEVEL_LABEL[rep.level]
  return (
    <Tooltip
      content={
        rep.names.length
          ? `Flagged by ${rep.names.join(', ')}`
          : 'No source flagged it'
      }
    >
      <Token size="sm" color={LEVEL_COLOR[rep.level]} label={label} />
    </Tooltip>
  )
}

/** Verdict of one source. */
export function VerdictToken({ verdict }: { verdict: RepLevel }) {
  return (
    <Token
      size="sm"
      color={LEVEL_COLOR[verdict]}
      label={LEVEL_LABEL[verdict]}
    />
  )
}

const columns: TableColumn<RepEntry>[] = [
  {
    key: 'source',
    header: 'Source',
    width: proportional(1.4, { minWidth: 110 }),
    renderCell: (row) => (
      <VStack gap={0.5}>
        {row.reference ? (
          <Link href={row.reference} isExternalLink>
            {row.source}
          </Link>
        ) : (
          <Text>{row.source}</Text>
        )}
        <Text type="supporting" color="secondary">
          {row.kind === 'feed' ? 'feed' : 'lookup service'}
        </Text>
      </VStack>
    ),
  },
  {
    key: 'verdict',
    header: 'Verdict',
    width: pixel(112),
    renderCell: (row) => <VerdictToken verdict={row.verdict} />,
  },
  {
    key: 'detail',
    header: 'What it says',
    width: proportional(3, { minWidth: 240 }),
    renderCell: (row) => (
      <VStack gap={0.5}>
        <Text maxLines={3}>{row.summary || '–'}</Text>
        {(row.malware.length > 0 || row.tags.length > 0) && (
          <HStack gap={1} wrap="wrap">
            {row.malware.slice(0, 4).map((m) => (
              <Token key={`m-${m}`} size="sm" color="red" label={m} />
            ))}
            {row.tags.slice(0, 5).map((t) => (
              <Token key={`t-${t}`} size="sm" label={t} />
            ))}
          </HStack>
        )}
        {row.ports.length > 0 && (
          <Text type="supporting">
            Open ports {row.ports.slice(0, 12).join(', ')}
          </Text>
        )}
        {row.cves.length > 0 && (
          <Text type="supporting">{`${row.cves.length} CVE${row.cves.length === 1 ? '' : 's'}: ${row.cves.slice(0, 4).join(', ')}`}</Text>
        )}
      </VStack>
    ),
  },
  {
    key: 'pulses',
    header: 'Pulses / events',
    width: proportional(2, { minWidth: 150 }),
    renderCell: (row) =>
      row.pulses.length === 0 ? (
        <Text type="supporting" color="secondary">
          –
        </Text>
      ) : (
        <VStack gap={0.5}>
          {row.pulses.slice(0, 4).map((p) =>
            p.url ? (
              <Link key={p.id} href={p.url} isExternalLink>
                {p.name || p.id}
              </Link>
            ) : (
              <Text key={p.id} maxLines={2}>
                {p.name || p.id}
              </Text>
            ),
          )}
          {row.pulses.length > 4 && (
            <Text type="supporting">{`+${row.pulses.length - 4} more`}</Text>
          )}
        </VStack>
      ),
  },
  {
    key: 'version',
    header: 'Version',
    width: pixel(132),
    renderCell: (row) => (
      <Text type="code" wordBreak="break-all">
        {row.version || '–'}
      </Text>
    ),
  },
  {
    key: 'checked',
    header: 'Looked up',
    width: pixel(152),
    renderCell: (row) => (
      <Text type="supporting">
        {row.lookedUpAt ? formatDateTime(row.lookedUpAt) : 'with the feed'}
      </Text>
    ),
  },
]

const RELEVANCE_COLOR: Record<Relevance['state'], 'red' | 'orange' | 'gray'> = {
  active: 'red',
  review_due: 'orange',
  expired: 'gray',
  unknown: 'gray',
}

/** Whether the warnings still matter, beside the sources' own verdicts. */
export function RelevanceBlock({ relevance }: { relevance: Relevance }) {
  return (
    <VStack gap={2}>
      <HStack gap={2} wrap="wrap" align="center">
        <Token
          size="sm"
          color={RELEVANCE_COLOR[relevance.state]}
          label={relevance.label}
        />
        {relevance.nextReview && (
          <Text type="supporting">{relevance.nextReview}</Text>
        )}
      </HStack>
      {relevance.reasons.map((reason) => (
        <Text key={reason.text}>{reason.text}</Text>
      ))}
      <Collapsible trigger="What this is based on">
        <MetadataList label={{ position: 'start', width: 144 }}>
          {relevance.evidence.map((item) => (
            <MetadataListItem key={item.source + item.text} label={item.source}>
              {item.text}
            </MetadataListItem>
          ))}
          <MetadataListItem label="Rules and settings">
            {`version ${relevance.policy}`}
          </MetadataListItem>
        </MetadataList>
      </Collapsible>
    </VStack>
  )
}

/** One indicator's answer; none when no source knows it. */
const repOf = (
  data: Record<string, Reputation>,
  indicator: string,
): Reputation | undefined => data[indicator]

/** The per-source reputation of one indicator. `rep` undefined = still
 * loading; absent = no source knows it. */
export function ReputationPanel({
  what,
  data,
  indicator,
}: {
  what: string
  data: Record<string, Reputation> | BackendGap | undefined
  indicator: string
}) {
  const prefs = usePreferences()
  const title = 'Reputation'
  if (isBackendGap(data)) {
    return (
      <Panel title={title}>
        <PanelBackendGap detail={data.gap} />
      </Panel>
    )
  }
  if (!data) {
    return (
      <Panel title={title}>
        <SkeletonTable columns={columns} rows={3} density="compact" />
      </Panel>
    )
  }
  const rep = repOf(data, indicator)
  return (
    <Panel
      title={title}
      action={
        rep ? (
          <RepToken
            rep={{
              level: rep.level,
              flagged: rep.flagged,
              names: rep.sources
                .filter(
                  (s) =>
                    s.verdict === 'malicious' || s.verdict === 'suspicious',
                )
                .map((s) => s.source),
            }}
          />
        ) : undefined
      }
    >
      {rep?.relevance && <RelevanceBlock relevance={rep.relevance} />}
      {rep?.notAsked ? (
        <Text type="supporting">{`Not looked up: ${rep.notAsked}.`}</Text>
      ) : rep && rep.sources.length > 0 ? (
        <Table
          data={rep.sources.map((s) => ({ ...s, id: `${s.kind}:${s.source}` }))}
          columns={columns}
          idKey="id"
          density={tableDensity(prefs)}
          aria-label={`Reputation of this ${what}, source by source`}
        />
      ) : (
        <Text type="supporting">{`No upstream feed or lookup service has anything on this ${what} yet. Feeds are matched as they are indexed; lookup services are asked for the busiest addresses, payload hashes and domains within their quotas.`}</Text>
      )}
    </Panel>
  )
}
