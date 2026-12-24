// One process of a run (APIARY #4102, phase 2, slice 3): verdict and counters,
// the event categories with their items, the full command line, the timeline of
// its API calls, and the process tree to move between processes. What CAPE or
// the Linux sandbox does not record per process is said so, not invented.
import { PageFrame, PageTrail } from '#/components/PageFrame'
import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import { Grid } from '@astryxdesign/core/Grid'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { TreeList } from '@astryxdesign/core/TreeList'
import type { TreeListItemData } from '@astryxdesign/core/TreeList'
import { ActionLink } from '#/components/ActionLink'
import { Panel, StatTile } from '#/components/DashboardBlocks'
import { formatNumber } from '#/lib/format'
import { flattenProcesses } from '#/lib/runReport'
import type { ReportProcess } from '#/lib/runReport'
import type { RunReportModel } from '#/lib/runReportModel'

const VERDICT_COLOR = {
  malicious: 'red',
  suspicious: 'orange',
  key: 'blue',
  benign: 'gray',
} as const
const VERDICT_LABEL = {
  malicious: 'Malicious',
  suspicious: 'Suspicious',
  key: 'Key (the sample)',
  benign: 'Benign',
} as const
const NOT_PER_PROCESS = 'Not recorded per process by this sandbox.'

const records = (value: unknown): Array<Record<string, unknown>> =>
  Array.isArray(value)
    ? value.filter(
        (v): v is Record<string, unknown> =>
          typeof v === 'object' && v !== null,
      )
    : []
const strings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string')
    : []

export function ProcessPage({
  model,
  process,
}: {
  model: RunReportModel
  process: ReportProcess
}) {
  const record = process.record ?? {}
  const environ = (record.environ ?? {}) as Record<string, unknown>
  const activity = (record.file_activities ?? {}) as Record<string, unknown>
  const calls = records(record.calls)
  const apis = calls
    .map((c) => (typeof c.api === 'string' ? c.api : ''))
    .filter(Boolean)
  const pick = (re: RegExp) => apis.filter((api) => re.test(api))
  const fileRows = [
    ...strings(activity.write_files).map((path) => ({
      id: `w-${path}`,
      action: 'write',
      path,
    })),
    ...strings(activity.delete_files).map((path) => ({
      id: `d-${path}`,
      action: 'delete',
      path,
    })),
    ...strings(activity.read_files).map((path) => ({
      id: `r-${path}`,
      action: 'read',
      path,
    })),
  ]
  const timeline = calls.map((call, i) => ({
    id: `c-${i}`,
    index: String(i + 1),
    api: typeof call.api === 'string' ? call.api : '—',
    arguments: Array.isArray(call.arguments) ? call.arguments.length : 0,
  }))
  const counters = process.counters
  const tree = model.processes
  const treeItems: TreeListItemData[] = tree.map(
    toNav(model.basePath, process.pid),
  )
  const commandLine = process.commandLine || process.path

  return (
    <PageFrame
      title={process.name || 'unnamed'}
      tokens={
        <>
          <Token
            size="sm"
            color={VERDICT_COLOR[process.verdict]}
            label={VERDICT_LABEL[process.verdict]}
          />
          <Text type="code">{`pid ${process.pid}`}</Text>
          {process.parentPid !== null && (
            <Text type="supporting">{`parent pid ${process.parentPid}`}</Text>
          )}
        </>
      }
      // The page's own crumb is left out: the trail ends at its report.
      trail={
        <PageTrail
          title="Run report"
          parent={{ href: model.basePath, title: model.title }}
        />
      }
      actions={
        <ActionLink href={model.basePath}>Back to the report</ActionLink>
      }
    >
      <Grid columns={{ minWidth: 360, repeat: 'fit' }} gap={4}>
        <VStack gap={4}>
          <Panel title="Counters">
            {counters ? (
              <Grid columns={{ minWidth: 120, repeat: 'fit' }} gap={3}>
                <StatTile label="API calls" value={counters.apiCalls} />
                <StatTile label="Files" value={counters.files} />
                <StatTile label="Registry" value={counters.registry} />
                <StatTile label="Modules" value={counters.modules} />
                <StatTile label="Network" value={counters.network} />
              </Grid>
            ) : (
              <Text type="supporting">
                {model.kind === 'cape'
                  ? 'CAPE recorded no behavior for this process.'
                  : `The ${model.sandbox} records the process list only, so this process has no counters.`}
              </Text>
            )}
          </Panel>
          <Panel title="Command line">
            <CodeBlock
              code={commandLine || 'Not recorded.'}
              language="text"
              hasCopyButton
            />
          </Panel>
          <Panel title="Event categories">
            <Table
              data={[
                {
                  id: 'files',
                  category: 'Files',
                  count: fileRows.length,
                  items:
                    fileRows.map((f) => `${f.action} ${f.path}`).join('\n') ||
                    '—',
                },
                {
                  id: 'registry',
                  category: 'Registry',
                  count: pick(
                    /(OpenKey|CreateKey|SetValue|DeleteKey|DeleteValue|QueryValue|EnumerateKey|EnumerateValue|QueryKey)/i,
                  ).length,
                  items:
                    pick(
                      /(OpenKey|CreateKey|SetValue|DeleteKey|DeleteValue|QueryValue|EnumerateKey|EnumerateValue|QueryKey)/i,
                    ).join('\n') || '—',
                },
                {
                  id: 'modules',
                  category: 'Modules',
                  count: pick(/(LdrLoadDll|LoadLibrary|LdrGetDllHandle)/i)
                    .length,
                  items:
                    pick(/(LdrLoadDll|LoadLibrary|LdrGetDllHandle)/i).join(
                      '\n',
                    ) || '—',
                },
                {
                  id: 'network',
                  category: 'Network calls',
                  count: pick(
                    /^(WSA|socket|connect|send|recv|getaddrinfo|GetAddrInfo|InternetConnect|InternetOpen|HttpOpenRequest|HttpSendRequest|WinHttp|DnsQuery)/,
                  ).length,
                  items:
                    pick(
                      /^(WSA|socket|connect|send|recv|getaddrinfo|GetAddrInfo|InternetConnect|InternetOpen|HttpOpenRequest|HttpSendRequest|WinHttp|DnsQuery)/,
                    ).join('\n') || '—',
                },
                {
                  id: 'sync',
                  category: 'Synchronization',
                  count: 0,
                  items: NOT_PER_PROCESS,
                },
                {
                  id: 'http',
                  category: 'HTTP requests',
                  count: 0,
                  items: NOT_PER_PROCESS,
                },
                {
                  id: 'connections',
                  category: 'Connections',
                  count: 0,
                  items: NOT_PER_PROCESS,
                },
                {
                  id: 'threats',
                  category: 'Network threats',
                  count: 0,
                  items: NOT_PER_PROCESS,
                },
                {
                  id: 'debug',
                  category: 'Debug',
                  count: 0,
                  items:
                    "Run-wide: CAPE's debug log belongs to the run, not to one process.",
                },
              ]}
              idKey="id"
              density="compact"
              columns={[
                {
                  key: 'category',
                  header: 'Category',
                  width: pixel(150),
                  renderCell: (row) => (
                    <Text weight="semibold">{row.category}</Text>
                  ),
                },
                {
                  key: 'count',
                  header: 'Count',
                  width: pixel(72),
                  renderCell: (row) => (
                    <Text type="code">{formatNumber(row.count)}</Text>
                  ),
                },
                {
                  key: 'items',
                  header: 'Items',
                  width: proportional(4),
                  renderCell: (row) => <Text type="code">{row.items}</Text>,
                },
              ]}
            />
          </Panel>
          <Panel title="Timeline of API calls">
            {timeline.length === 0 ? (
              <Text type="supporting">{NOT_PER_PROCESS}</Text>
            ) : (
              <Table
                data={timeline}
                idKey="id"
                density="compact"
                columns={[
                  {
                    key: 'index',
                    header: '#',
                    width: pixel(64),
                    renderCell: (row) => <Text type="code">{row.index}</Text>,
                  },
                  {
                    key: 'api',
                    header: 'API',
                    width: proportional(2),
                    renderCell: (row) => <Text type="code">{row.api}</Text>,
                  },
                  {
                    key: 'arguments',
                    header: 'Arguments',
                    width: pixel(96),
                    renderCell: (row) => (
                      <Text type="code">{String(row.arguments)}</Text>
                    ),
                  },
                ]}
              />
            )}
          </Panel>
        </VStack>
        <VStack gap={4}>
          <Panel title="Process information">
            <MetadataList orientation="vertical">
              <MetadataListItem label="Image path">
                {process.path || 'Not recorded'}
              </MetadataListItem>
              <MetadataListItem label="Started">
                {typeof record.first_seen === 'string'
                  ? record.first_seen
                  : 'Not recorded'}
              </MetadataListItem>
              <MetadataListItem label="Bitness">
                {typeof environ.Bitness === 'string'
                  ? environ.Bitness
                  : 'Not recorded'}
              </MetadataListItem>
              <MetadataListItem label="User, SID, integrity level">
                Not recorded by this sandbox.
              </MetadataListItem>
              <MetadataListItem label="Code signing">
                Not recorded per process; CAPE signs the sample only.
              </MetadataListItem>
              <MetadataListItem label="Company, description, version">
                Not recorded for this process.
              </MetadataListItem>
              <MetadataListItem label="Process dump">
                Not recorded per process.
              </MetadataListItem>
            </MetadataList>
          </Panel>
          <Panel title="Process tree">
            <TreeList items={treeItems} density="compact" />
            <Text type="supporting">{`${formatNumber(flattenProcesses(tree).length)} processes in this run`}</Text>
          </Panel>
        </VStack>
      </Grid>
    </PageFrame>
  )
}

function toNav(basePath: string, current: number) {
  return (process: ReportProcess): TreeListItemData => ({
    id: process.key,
    // The closing space parts the two lines in the link's text (dash#838).
    label: `${process.name || 'unnamed'} `,
    description: `pid ${process.pid}`,
    href: `${basePath}/process/${process.pid}`,
    isSelected: process.pid === current,
    isExpanded: true,
    children:
      process.children.length > 0
        ? process.children.map(toNav(basePath, current))
        : undefined,
  })
}
