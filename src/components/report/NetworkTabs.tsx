// The run report's network tabs (APIARY #4102, phase 2, slice 2): HTTP requests,
// connections, DNS requests and network threats, each with its count, a filter
// and what the sandbox does not record. Each HTTP request opens its full
// details, with every header and copy buttons.
import { useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import { Layout, LayoutContent } from '@astryxdesign/core/Layout'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Switch } from '@astryxdesign/core/Switch'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Token } from '@astryxdesign/core/Token'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { AppDialog, AppDialogHeader } from '#/components/AppDialog'
import { Panel } from '#/components/DashboardBlocks'
import { formatNumber } from '#/lib/format'
import { matchesFilter, parseRequest } from '#/lib/runNetwork'
import type { ConnectionRow, DnsRow, HttpRow, NetworkView, ThreatRow } from '#/lib/runNetwork'
import { ActionLink } from '#/components/ActionLink'

type NetTab = 'http' | 'connections' | 'dns' | 'threats'

export function NetworkTabs({ network }: { network: NetworkView }) {
  const [tab, setTab] = useState<NetTab>('http')
  const [filter, setFilter] = useState('')
  const [picked, setPicked] = useState<HttpRow | null>(null)
  const counts = { http: network.http.length, connections: network.connections.length, dns: network.dns.length, threats: network.threats.length }
  return (
    <Panel title="Network">
      <VStack gap={3}>
        <TabList value={tab} onChange={(value) => setTab(value as NetTab)} size="sm">
          <Tab value="http" label={`HTTP requests (${formatNumber(counts.http)})`} />
          <Tab value="connections" label={`Connections (${formatNumber(counts.connections)})`} />
          <Tab value="dns" label={`DNS requests (${formatNumber(counts.dns)})`} />
          <Tab value="threats" label={`Network threats (${formatNumber(counts.threats)})`} />
        </TabList>
        <HStack gap={3} wrap="wrap" vAlign="center">
          <TextInput label="Filter" isLabelHidden placeholder="Filter by PID, name or URL" value={filter} onChange={setFilter} />
          <Switch label="Hide whitelisted" value={false} onChange={() => undefined} isDisabled />
          <Text type="supporting">No whitelist is wired into the run report yet, so this toggle is off until one is.</Text>
        </HStack>
        {network.notes[tab].map((note) => (
          <Text key={note} type="supporting">
            {note}
          </Text>
        ))}
        {tab === 'http' && <HttpTable rows={network.http.filter((r) => matchesFilter([r.host, r.uri, r.method, r.userAgent], filter))} onOpen={setPicked} />}
        {tab === 'connections' && <ConnectionTable rows={network.connections.filter((r) => matchesFilter([r.src, r.dst, r.dport, r.proto], filter))} />}
        {tab === 'dns' && <DnsTable rows={network.dns.filter((r) => matchesFilter([r.query, r.answers], filter))} />}
        {tab === 'threats' && <ThreatTable rows={network.threats.filter((r) => matchesFilter([r.signature, r.description], filter))} />}
        <Downloads network={network} />
      </VStack>
      <RequestDialog row={picked} onClose={() => setPicked(null)} />
    </Panel>
  )
}

function HttpTable({ rows, onOpen }: { rows: HttpRow[]; onOpen: (row: HttpRow) => void }) {
  if (rows.length === 0) return <Text type="supporting">No HTTP requests match.</Text>
  return (
    <Table
      data={rows}
      idKey="id"
      density="compact"
      columns={[
        { key: 'offset', header: 'Time', width: pixel(96), renderCell: (row) => <Text type="code">{row.offset}</Text> },
        { key: 'version', header: 'Version', width: pixel(84), renderCell: (row) => <Text type="code">{row.version}</Text> },
        { key: 'method', header: 'Method', width: pixel(72), renderCell: (row) => <Token size="sm" label={row.method || '—'} /> },
        { key: 'url', header: 'URL', width: proportional(3), renderCell: (row) => <Text type="code">{`${row.host}${row.uri}`}</Text> },
        { key: 'agent', header: 'User agent', width: proportional(2), renderCell: (row) => <Text type="supporting">{row.userAgent || '—'}</Text> },
        { key: 'details', header: 'Details', width: pixel(112), renderCell: (row) => <Button label={`Details for ${row.method} ${row.host}${row.uri}`} size="sm" variant="secondary" onClick={() => onOpen(row)}>Details</Button> },
      ]}
    />
  )
}

function ConnectionTable({ rows }: { rows: ConnectionRow[] }) {
  if (rows.length === 0) return <Text type="supporting">No connections match.</Text>
  return (
    <Table
      data={rows}
      idKey="id"
      density="compact"
      columns={[
        { key: 'offset', header: 'Time', width: pixel(96), renderCell: (row) => <Text type="code">{row.offset}</Text> },
        { key: 'proto', header: 'Proto', width: pixel(64), renderCell: (row) => <Token size="sm" label={row.proto} /> },
        { key: 'src', header: 'Source', width: proportional(2), renderCell: (row) => <Text type="code">{row.sport === null ? row.src : `${row.src}:${row.sport}`}</Text> },
        { key: 'dst', header: 'Destination', width: proportional(2), renderCell: (row) => <Text type="code">{row.dport === null ? row.dst : `${row.dst}:${row.dport}`}</Text> },
        { key: 'result', header: 'Result', width: pixel(96), renderCell: (row) => <Text type="code">{row.result}</Text> },
      ]}
    />
  )
}

function DnsTable({ rows }: { rows: DnsRow[] }) {
  if (rows.length === 0) return <Text type="supporting">No DNS requests match.</Text>
  return (
    <Table
      data={rows}
      idKey="id"
      density="compact"
      columns={[
        { key: 'offset', header: 'Time', width: pixel(96), renderCell: (row) => <Text type="code">{row.offset}</Text> },
        { key: 'query', header: 'Query', width: proportional(2), renderCell: (row) => <Text type="code">{row.query}</Text> },
        { key: 'type', header: 'Type', width: pixel(72), renderCell: (row) => <Text type="code">{row.type}</Text> },
        { key: 'answers', header: 'Answers', width: proportional(2), renderCell: (row) => <Text type="code">{row.answers}</Text> },
      ]}
    />
  )
}

function ThreatTable({ rows }: { rows: ThreatRow[] }) {
  if (rows.length === 0) return <Text type="supporting">No network threats match.</Text>
  return (
    <Table
      data={rows}
      idKey="id"
      density="compact"
      columns={[
        { key: 'severity', header: 'Severity', width: pixel(88), renderCell: (row) => <Token size="sm" color={row.severity >= 3 ? 'red' : 'orange'} label={String(row.severity)} /> },
        { key: 'signature', header: 'Signature', width: proportional(2), renderCell: (row) => <Text type="code">{row.signature}</Text> },
        { key: 'description', header: 'Description', width: proportional(3), renderCell: (row) => <Text>{row.description}</Text> },
        { key: 'categories', header: 'Categories', width: proportional(1), renderCell: (row) => <Text type="supporting">{row.categories}</Text> },
      ]}
    />
  )
}

/** The PCAP downloads, and SSL keys, which need MITM mode (Phase 3) and say so. */
function Downloads({ network }: { network: NetworkView }) {
  return (
    <HStack gap={2} wrap="wrap" vAlign="center">
      {network.pcaps.map((pcap) => (
        <ActionLink key={pcap.href} href={pcap.href}>{pcap.label}</ActionLink>
      ))}
      {network.pcaps.length === 0 && <Text type="supporting">{network.pcapNote}</Text>}
      <Button label="SSL keys" size="sm" variant="secondary" isDisabled tooltip="TLS keys come from MITM mode, which is Phase 3 of the run-options epic." />
    </HStack>
  )
}

/** Every header of one request, in full, with copy buttons; then the raw request as recorded. */
function RequestDialog({ row, onClose }: { row: HttpRow | null; onClose: () => void }) {
  const [copied, setCopied] = useState('')
  const copy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(label)
    } catch {
      setCopied('')
    }
  }
  if (!row) return null
  const parsed = parseRequest(row.raw)
  const headerLines = parsed.headers.map((h) => `${h.name}: ${h.value}`).join('\n')
  return (
    <AppDialog isOpen onClose={onClose} kind="large">
      <Layout
        header={<AppDialogHeader title={`${row.method} ${row.host}${row.uri}`} hasDivider={false} />}
        content={
          <LayoutContent>
            <VStack gap={4}>
              <MetadataList orientation="vertical">
                <MetadataListItem label="Time">{row.offset}</MetadataListItem>
                <MetadataListItem label="Version">{row.version}</MetadataListItem>
                <MetadataListItem label="Port">{row.port === null ? 'Not recorded' : String(row.port)}</MetadataListItem>
                <MetadataListItem label="Requests seen">{String(row.count)}</MetadataListItem>
                <MetadataListItem label="PID, process, status, reputation, country">Not recorded for CAPE HTTP records</MetadataListItem>
              </MetadataList>
              <HStack gap={2} wrap="wrap" vAlign="center">
                <Button label="Copy request line" size="sm" variant="secondary" onClick={() => void copy('line', parsed.requestLine)} />
                <Button label="Copy all headers" size="sm" variant="secondary" onClick={() => void copy('headers', headerLines)} />
                <Button label="Copy raw request" size="sm" variant="secondary" onClick={() => void copy('raw', row.raw)} />
                {copied && <Text type="supporting">{`Copied the ${copied}.`}</Text>}
              </HStack>
              <Text weight="semibold">Request line</Text>
              <CodeBlock code={parsed.requestLine} language="text" hasCopyButton={false} />
              <Text weight="semibold">Request headers</Text>
              <Table
                data={parsed.headers.map((h, i) => ({ ...h, id: String(i) }))}
                idKey="id"
                density="compact"
                columns={[
                  { key: 'name', header: 'Header', width: pixel(200), renderCell: (h) => <Text type="code">{h.name}</Text> },
                  { key: 'value', header: 'Value', width: proportional(3), renderCell: (h) => <Text type="code">{h.value}</Text> },
                ]}
              />
              <Text weight="semibold">Raw request, as recorded</Text>
              <CodeBlock code={row.raw || 'Not recorded.'} language="text" hasCopyButton />
              <Text type="supporting">{"The response is not recorded in CAPE's HTTP record, so there are no response headers to show."}</Text>
            </VStack>
          </LayoutContent>
        }
      />
    </AppDialog>
  )
}
