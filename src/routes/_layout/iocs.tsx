import { pageSsr } from '#/lib/pageSsr'
import { ensure, usePageQuery } from '#/lib/query'
import { HStack } from '@astryxdesign/core/Stack'
import { pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { createFileRoute } from '@tanstack/react-router'
import { IocLookup } from '#/components/IocLookup'
import { RepToken } from '#/components/Reputation'
import { RecordList } from '#/components/RecordList'
import { searchTabs } from '#/components/ViewTabs'
import { iocCatalogQuery } from '#/data/resources'
import type { IocHubKind, IocRow } from '#/data/types'
import { iocHref } from '#/lib/entities'
import { IOC_KINDS, iocKindTab } from '#/lib/navFamilies'
import { formatNumber, formatTime } from '#/lib/format'
import { CommandValue } from '#/components/CommandValue'
import { useIsAdmin } from '#/lib/session'
import { useTypedText } from '#/lib/useTypedText'

const LEDES: Record<(typeof IOC_KINDS)[number]['id'], string> = {
  hash: 'Payloads captured from download events.',
  domain: 'Hosts named in downloader commands.',
  url: 'Fetch URLs from executed commands and paths requested from web sensors.',
  credential: 'Username and password pairs tried.',
  command: 'Shell commands attackers ran.',
  fingerprint: 'Client fingerprints (HASSH and the like) that join addresses.',
  cve: 'Vulnerabilities named by IDS rules, sensors and exploit patterns, each checked against the CVE Program list.',
  technique:
    'MITRE ATT&CK techniques the sensors and IDS rules observed, each checked against MITRE’s list.',
  signature: 'IDS signatures that fired.',
}
const KINDS = IOC_KINDS.map((k) => ({ ...k, lede: LEDES[k.id] }))
const isKind = (value: unknown): value is IocHubKind =>
  KINDS.some((k) => k.id === value)

/** The catalog, and a few of its own values to try in the lookup. Nothing
 * else is read for them, so nothing else can hold up the page (#699). */
const withExamples = (catalog: Record<IocHubKind, IocRow[]>) => ({
  catalog,
  examples: [
    catalog.hash[0]?.value,
    catalog.domain[0]?.value,
    catalog.cve[0]?.value,
    catalog.credential[0]?.value,
  ].filter((v): v is string => Boolean(v)),
})

export const Route = createFileRoute('/_layout/iocs')({
  ssr: pageSsr,
  staticData: {
    viewTabs: searchTabs({
      label: 'Indicator kinds',
      param: 'kind',
      tabs: (loaded) =>
        IOC_KINDS.map((k) =>
          iocKindTab(
            k,
            (loaded as { catalog?: Record<string, unknown[]> } | undefined)
              ?.catalog?.[k.id].length,
          ),
        ),
    }),
  },
  validateSearch: (search: Record<string, unknown>): { kind?: IocHubKind } => ({
    kind:
      isKind(search.kind) && search.kind !== 'hash' ? search.kind : undefined,
  }),
  loader: async ({ context }) =>
    withExamples(await ensure(context, iocCatalogQuery())),
  component: IocsPage,
  pendingComponent: IocsPage,
})

const columns: TableColumn<IocRow>[] = [
  {
    key: 'value',
    header: 'Indicator',
    width: proportional(4),
    renderCell: (row) =>
      row.kind === 'command' ? (
        <CommandValue raw={row.value} maxLines={1} />
      ) : (
        <Text type="code" maxLines={1}>
          {row.value}
        </Text>
      ),
  },
  {
    key: 'events',
    header: 'Events',
    width: pixel(88),
    align: 'end',
    renderCell: (row) => formatNumber(row.events),
  },
  {
    key: 'sources',
    header: 'Sources',
    width: pixel(88),
    align: 'end',
    renderCell: (row) => formatNumber(row.sources),
  },
  {
    key: 'sessions',
    header: 'Sessions',
    width: pixel(88),
    align: 'end',
    renderCell: (row) => formatNumber(row.sessions),
  },
  {
    key: 'last',
    header: 'Last seen',
    width: pixel(104),
    renderCell: (row) => (
      <Text type="supporting">{row.last ? formatTime(row.last) : '—'}</Text>
    ),
  },
]

/** APIARY#4339: what the upstream feeds and lookup services say, for the kinds they know (payload hashes, domains). */
const REP_KINDS: readonly IocHubKind[] = ['hash', 'domain']
const repColumn: TableColumn<IocRow> = {
  key: 'rep',
  header: 'Rep',
  width: pixel(132),
  renderCell: (row) => <RepToken rep={row.rep} />,
}

/** Every indicator in one place, by kind; each opens its own page. */
function IocsPage() {
  const catalog = usePageQuery(iocCatalogQuery())
  const data = catalog && withExamples(catalog)
  const { kind = 'hash' } = Route.useSearch()
  const [filter, setFilter, field] = useTypedText('filter')
  const current = KINDS.find((k) => k.id === kind)!
  const needle = filter.trim().toLowerCase()
  const rows = data?.catalog[kind].filter(
    (row) => !needle || row.value.toLowerCase().includes(needle),
  )
  // Credential pairs are admin-only (APIARY#3976): the backend sends a viewer none.
  const isAdmin = useIsAdmin()
  const adminOnly = kind === 'credential' && !isAdmin

  return (
    <RecordList
      title="Indicators"
      description="Hashes, domains, URLs, credentials, commands, fingerprints, CVEs and signatures seen across the fleet: the 100 busiest of each kind in the last 30 days. Look up any other value to jump to its page."
      summary={<IocLookup examples={data?.examples ?? []} />}
      toolbar={
        <HStack gap={3} vAlign="center" wrap="wrap">
          <TextInput
            ref={field}
            label={`Filter ${current.label.toLowerCase()}`}
            isLabelHidden
            size="sm"
            width={320}
            placeholder={`Filter ${current.label.toLowerCase()}`}
            value={filter}
            onChange={setFilter}
          />
          <Text type="supporting">{current.lede}</Text>
        </HStack>
      }
      rows={rows}
      columns={
        REP_KINDS.includes(kind)
          ? [...columns.slice(0, 4), repColumn, ...columns.slice(4)]
          : columns
      }
      getId={(row) => row.id}
      getHref={(row) => iocHref(row.kind, row.value)}
      emptyState={
        adminOnly
          ? {
              title: 'Credential pairs are for administrators',
              description:
                'Your role sees the accounts tried on event, session and identity pages, not the passwords.',
            }
          : needle
            ? {
                title: `No match among the listed ${current.label.toLowerCase()}`,
                description:
                  'The list holds the 100 busiest of the last 30 days. Look the value up above to search beyond it.',
              }
            : {
                title: `No ${current.label.toLowerCase()} seen`,
                description:
                  'Nothing of this kind was captured in the last 30 days.',
              }
      }
    />
  )
}
