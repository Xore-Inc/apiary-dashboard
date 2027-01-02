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
import {
  bodyPreview,
  matchesFilter,
  parseRequest,
  urlOf,
} from '#/lib/runNetwork'
import type {
  BodyPreview,
  ConnectionRow,
  DnsRow,
  HttpRow,
  NetworkView,
  ThreatRow,
} from '#/lib/runNetwork'
import type { MitmBody } from '#/data/types'
import { ActionLink } from '#/components/ActionLink'
import {
  ALERT_LEVEL_COLOR,
  SuricataAlertDialog,
} from '#/components/SuricataAlertDialog'
import { useRowActivation } from '#/components/useRowActivation'
import { useIsAdmin } from '#/lib/session'

type NetTab = 'http' | 'connections' | 'dns' | 'threats'

export function NetworkTabs({ network }: { network: NetworkView }) {
  const [tab, setTab] = useState<NetTab>('http')
  const [filter, setFilter] = useState('')
  const [picked, setPicked] = useState<HttpRow | null>(null)
  const [alert, setAlert] = useState<ThreatRow | null>(null)
  const counts = {
    http: network.http.length,
    connections: network.connections.length,
    dns: network.dns.length,
    threats: network.threats.length,
  }
  return (
    <Panel title="Network">
      <VStack gap={3}>
        {network.gateway && <Text type="supporting">{network.gateway}</Text>}
        <TabList
          value={tab}
          onChange={(value) => setTab(value as NetTab)}
          size="sm"
        >
          <Tab
            value="http"
            label={`HTTP requests (${formatNumber(counts.http)})`}
          />
          <Tab
            value="connections"
            label={`Connections (${formatNumber(counts.connections)})`}
          />
          <Tab
            value="dns"
            label={`DNS requests (${formatNumber(counts.dns)})`}
          />
          <Tab
            value="threats"
            label={`Network threats (${formatNumber(counts.threats)})`}
          />
        </TabList>
        <HStack gap={3} wrap="wrap" vAlign="center">
          <TextInput
            label="Filter"
            isLabelHidden
            placeholder="Filter by PID, name or URL"
            value={filter}
            onChange={setFilter}
          />
          <Switch
            label="Hide whitelisted"
            value={false}
            onChange={() => undefined}
            isDisabled
          />
          <Text type="supporting">
            No whitelist is wired into the run report yet, so this toggle is off
            until one is.
          </Text>
        </HStack>
        {network.notes[tab].map((note) => (
          <Text key={note} type="supporting">
            {note}
          </Text>
        ))}
        {tab === 'http' && (
          <HttpTable
            rows={network.http.filter((r) =>
              matchesFilter(
                [
                  r.host,
                  r.uri,
                  r.method,
                  r.userAgent,
                  r.status,
                  r.contentType,
                  r.flag,
                  r.error,
                ],
                filter,
              ),
            )}
            onOpen={setPicked}
          />
        )}
        {tab === 'connections' && (
          <ConnectionTable
            rows={network.connections.filter((r) =>
              matchesFilter([r.src, r.dst, r.dport, r.proto], filter),
            )}
          />
        )}
        {tab === 'dns' && (
          <DnsTable
            rows={network.dns.filter((r) =>
              matchesFilter([r.query, r.answers], filter),
            )}
          />
        )}
        {tab === 'threats' && (
          <ThreatTable
            rows={network.threats.filter((r) =>
              matchesFilter(
                [r.signature, r.description, r.flow, r.sid],
                filter,
              ),
            )}
            onOpen={setAlert}
          />
        )}
        <Downloads network={network} />
      </VStack>
      <RequestDialog row={picked} onClose={() => setPicked(null)} />
      <SuricataAlertDialog
        raw={alert?.raw ?? null}
        when={alert?.offset}
        onClose={() => setAlert(null)}
      />
    </Panel>
  )
}

function HttpTable({
  rows,
  onOpen,
}: {
  rows: HttpRow[]
  onOpen: (row: HttpRow) => void
}) {
  if (rows.length === 0)
    return <Text type="supporting">No HTTP requests match.</Text>
  return (
    <Table
      data={rows}
      idKey="id"
      density="compact"
      columns={[
        {
          key: 'offset',
          header: 'Time',
          width: pixel(96),
          renderCell: (row) => <Text type="code">{row.offset}</Text>,
        },
        {
          key: 'version',
          header: 'Version',
          width: pixel(84),
          renderCell: (row) => <Text type="code">{row.version}</Text>,
        },
        {
          key: 'method',
          header: 'Method',
          width: pixel(72),
          renderCell: (row) => <Token size="sm" label={row.method || '—'} />,
        },
        {
          key: 'status',
          header: 'Status',
          width: pixel(72),
          renderCell: (row) => (
            <Text type="code">{row.status ? String(row.status) : '—'}</Text>
          ),
        },
        // The floors follow the proportions (80 px a part), or the largest
        // one widens all three and the table outgrows the window (dash#836).
        {
          key: 'url',
          header: 'URL',
          width: proportional(3, { minWidth: 240 }),
          renderCell: (row) =>
            row.flag ? (
              <VStack gap={1}>
                <HStack gap={2} wrap="wrap" vAlign="center">
                  <Token size="sm" color="red" label={row.flag} />
                  <Text type="code">{row.host}</Text>
                </HStack>
                {row.error && <Text type="supporting">{row.error}</Text>}
              </VStack>
            ) : (
              <Text type="code">{urlOf(row)}</Text>
            ),
        },
        {
          key: 'size',
          header: 'Response',
          width: proportional(1, { minWidth: 80 }),
          renderCell: (row) => (
            <Text type="supporting">{responseLabel(row)}</Text>
          ),
        },
        {
          key: 'agent',
          header: 'User agent',
          width: proportional(2, { minWidth: 160 }),
          renderCell: (row) => (
            <Text type="supporting">{row.userAgent || '—'}</Text>
          ),
        },
        {
          key: 'details',
          header: 'Details',
          width: pixel(112),
          renderCell: (row) => (
            <Button
              label={`Details for ${row.flag || row.method} ${row.flag ? row.host : urlOf(row)}`}
              size="sm"
              variant="secondary"
              onClick={() => onOpen(row)}
            >
              Details
            </Button>
          ),
        },
      ]}
    />
  )
}

/** The response's size and type, for the table: `1.2 KB · text/html`. Only rows that carry a response have one. */
function responseLabel(row: HttpRow): string {
  if (row.responseSize === null && !row.contentType) return '—'
  const size =
    row.responseSize === null
      ? ''
      : row.responseSize < 1024
        ? `${formatNumber(row.responseSize)} B`
        : `${(row.responseSize / 1024).toFixed(1)} KB`
  return [size, row.contentType].filter(Boolean).join(' · ')
}

function ConnectionTable({ rows }: { rows: ConnectionRow[] }) {
  if (rows.length === 0)
    return <Text type="supporting">No connections match.</Text>
  return (
    <Table
      data={rows}
      idKey="id"
      density="compact"
      columns={[
        {
          key: 'offset',
          header: 'Time',
          width: pixel(96),
          renderCell: (row) => <Text type="code">{row.offset}</Text>,
        },
        {
          key: 'proto',
          header: 'Proto',
          width: pixel(64),
          renderCell: (row) => <Token size="sm" label={row.proto} />,
        },
        {
          key: 'src',
          header: 'Source',
          width: proportional(2),
          renderCell: (row) => (
            <Text type="code">
              {row.sport === null ? row.src : `${row.src}:${row.sport}`}
            </Text>
          ),
        },
        {
          key: 'dst',
          header: 'Destination',
          width: proportional(2),
          renderCell: (row) => (
            <Text type="code">
              {row.dport === null ? row.dst : `${row.dst}:${row.dport}`}
            </Text>
          ),
        },
        {
          key: 'result',
          header: 'Result',
          width: pixel(96),
          renderCell: (row) => <Text type="code">{row.result}</Text>,
        },
      ]}
    />
  )
}

function DnsTable({ rows }: { rows: DnsRow[] }) {
  if (rows.length === 0)
    return <Text type="supporting">No DNS requests match.</Text>
  return (
    <Table
      data={rows}
      idKey="id"
      density="compact"
      columns={[
        {
          key: 'offset',
          header: 'Time',
          width: pixel(96),
          renderCell: (row) => <Text type="code">{row.offset}</Text>,
        },
        {
          key: 'query',
          header: 'Query',
          width: proportional(2),
          renderCell: (row) => <Text type="code">{row.query}</Text>,
        },
        {
          key: 'type',
          header: 'Type',
          width: pixel(72),
          renderCell: (row) => <Text type="code">{row.type}</Text>,
        },
        {
          key: 'answers',
          header: 'Answers',
          width: proportional(2),
          renderCell: (row) => <Text type="code">{row.answers}</Text>,
        },
        ...(rows.some((row) => row.origin)
          ? [
              {
                key: 'origin',
                header: 'Origin',
                width: pixel(200),
                renderCell: (row: DnsRow) => <Text>{row.origin}</Text>,
              },
            ]
          : []),
      ]}
    />
  )
}

/** APIARY#4369: the run's Suricata alerts (each opens its full EVE record) and, on CAPE, its network signatures. */
function ThreatTable({
  rows,
  onOpen,
}: {
  rows: ThreatRow[]
  onOpen: (row: ThreatRow) => void
}) {
  const activation = useRowActivation<ThreatRow>({
    onActivate: (row) => row.raw && onOpen(row),
  })
  if (rows.length === 0)
    return <Text type="supporting">No network threats match.</Text>
  return (
    <Table
      data={rows}
      idKey="id"
      density="compact"
      hasHover
      plugins={{ activation }}
      columns={[
        {
          key: 'offset',
          header: 'Time',
          width: pixel(96),
          renderCell: (row) => <Text type="code">{row.offset ?? '—'}</Text>,
        },
        {
          key: 'severity',
          header: 'Severity',
          width: pixel(96),
          renderCell: (row) =>
            row.source === 'suricata' ? (
              <Token
                size="sm"
                color={ALERT_LEVEL_COLOR[row.level ?? 'low'] ?? 'gray'}
                label={row.level ?? 'low'}
              />
            ) : (
              <Token
                size="sm"
                color={row.severity >= 3 ? 'red' : 'orange'}
                label={String(row.severity)}
              />
            ),
        },
        {
          key: 'source',
          header: 'Source',
          width: pixel(88),
          renderCell: (row) => (
            <Token
              size="sm"
              color="gray"
              label={row.source === 'cape' ? 'CAPE' : 'Suricata'}
            />
          ),
        },
        {
          key: 'signature',
          header: 'Signature',
          width: proportional(3),
          renderCell: (row) => <Text type="code">{row.signature}</Text>,
        },
        {
          key: 'flow',
          header: 'Flow',
          width: proportional(2),
          renderCell: (row) => <Text type="code">{row.flow ?? '—'}</Text>,
        },
        {
          key: 'description',
          header: 'Class',
          width: proportional(2),
          renderCell: (row) => (
            <Text type="supporting">
              {row.source === 'suricata' ? row.description : row.categories}
            </Text>
          ),
        },
        {
          key: 'details',
          header: '',
          width: pixel(96),
          renderCell: (row) =>
            row.raw ? (
              <Button
                label={`Full record of ${row.signature}`}
                size="sm"
                variant="secondary"
                onClick={() => onOpen(row)}
              >
                Record
              </Button>
            ) : (
              <Text type="supporting">{row.description}</Text>
            ),
        },
      ]}
    />
  )
}

/** The PCAP downloads and the TLS session keys. The keys are a real download when the run intercepted TLS;
 * otherwise the control stays off and says why. Run artifacts are administrators' only (APIARY#3976,
 * dash#546): a viewer sees no link, only why. */
function Downloads({ network }: { network: NetworkView }) {
  const isAdmin = useIsAdmin()
  const keys = network.sslKeys
  if (!isAdmin)
    return (
      <Text type="supporting">
        Captures and TLS keys are run artifacts, for administrators only.
      </Text>
    )
  return (
    <HStack gap={2} wrap="wrap" vAlign="center">
      {network.pcaps.map((pcap) => (
        <ActionLink key={pcap.href} href={pcap.href}>
          {pcap.label}
        </ActionLink>
      ))}
      {network.pcaps.length === 0 && (
        <Text type="supporting">{network.pcapNote}</Text>
      )}
      {keys.href !== null ? (
        <ActionLink href={keys.href}>{keys.label}</ActionLink>
      ) : (
        <>
          <Button
            label="SSL keys"
            size="sm"
            variant="secondary"
            isDisabled
            tooltip={keys.reason}
          />
          <Text type="supporting">{keys.reason}</Text>
        </>
      )}
    </HStack>
  )
}

/** Every header of one request, in full, with copy buttons; then the raw request as recorded. */
function RequestDialog({
  row,
  onClose,
}: {
  row: HttpRow | null
  onClose: () => void
}) {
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
  if (row.mitm)
    return (
      <MitmRequestDialog
        row={row}
        flow={row.mitm}
        onClose={onClose}
        copied={copied}
        copy={copy}
      />
    )
  const parsed = parseRequest(row.raw)
  const headerLines = parsed.headers
    .map((h) => `${h.name}: ${h.value}`)
    .join('\n')
  return (
    <AppDialog isOpen onClose={onClose} kind="large">
      <Layout
        header={
          <AppDialogHeader
            title={`${row.method} ${urlOf(row)}`}
            hasDivider={false}
          />
        }
        content={
          <LayoutContent>
            <VStack gap={4}>
              <MetadataList orientation="vertical">
                <MetadataListItem label="Time">{row.offset}</MetadataListItem>
                <MetadataListItem label="Version">
                  {row.version}
                </MetadataListItem>
                <MetadataListItem label="Port">
                  {row.port === null ? 'Not recorded' : String(row.port)}
                </MetadataListItem>
                <MetadataListItem label="Requests seen">
                  {String(row.count)}
                </MetadataListItem>
                <MetadataListItem label="PID, process, status, reputation, country">
                  Not recorded for CAPE HTTP records
                </MetadataListItem>
              </MetadataList>
              <HStack gap={2} wrap="wrap" vAlign="center">
                <Button
                  label="Copy request line"
                  size="sm"
                  variant="secondary"
                  onClick={() => void copy('line', parsed.requestLine)}
                />
                <Button
                  label="Copy all headers"
                  size="sm"
                  variant="secondary"
                  onClick={() => void copy('headers', headerLines)}
                />
                <Button
                  label="Copy raw request"
                  size="sm"
                  variant="secondary"
                  onClick={() => void copy('raw', row.raw)}
                />
                {copied && (
                  <Text type="supporting">{`Copied the ${copied}.`}</Text>
                )}
              </HStack>
              <Text weight="semibold">Request line</Text>
              <CodeBlock
                code={parsed.requestLine}
                language="text"
                hasCopyButton={false}
              />
              <Text weight="semibold">Request headers</Text>
              <Table
                data={parsed.headers.map((h, i) => ({ ...h, id: String(i) }))}
                idKey="id"
                density="compact"
                columns={[
                  {
                    key: 'name',
                    header: 'Header',
                    width: pixel(200),
                    renderCell: (h) => <Text type="code">{h.name}</Text>,
                  },
                  {
                    key: 'value',
                    header: 'Value',
                    width: proportional(3),
                    renderCell: (h) => <Text type="code">{h.value}</Text>,
                  },
                ]}
              />
              <Text weight="semibold">Raw request, as recorded</Text>
              <CodeBlock
                code={row.raw || 'Not recorded.'}
                language="text"
                hasCopyButton
              />
              <Text type="supporting">
                {
                  "The response is not recorded in CAPE's HTTP record, so there are no response headers to show."
                }
              </Text>
            </VStack>
          </LayoutContent>
        }
      />
    </AppDialog>
  )
}

function HeaderTable({
  headers,
}: {
  headers: Array<{ name: string; value: string }>
}) {
  if (headers.length === 0)
    return <Text type="supporting">No headers were recorded.</Text>
  return (
    <Table
      data={headers.map((h, i) => ({ ...h, id: String(i) }))}
      idKey="id"
      density="compact"
      columns={[
        {
          key: 'name',
          header: 'Header',
          width: pixel(200),
          renderCell: (h) => <Text type="code">{h.name}</Text>,
        },
        {
          key: 'value',
          header: 'Value',
          width: proportional(3),
          renderCell: (h) => <Text type="code">{h.value}</Text>,
        },
      ]}
    />
  )
}

const headerText = (headers: Array<{ name: string; value: string }>) =>
  headers.map((h) => `${h.name}: ${h.value}`).join('\n')

/** One captured body: its size and hash, then UTF-8 text when the preview decodes, else a hex dump. */
function BodyBlock({ title, body }: { title: string; body: MitmBody | null }) {
  const preview: BodyPreview = bodyPreview(body)
  return (
    <VStack gap={2}>
      <Text weight="semibold">{title}</Text>
      {preview.kind === 'empty' && <Text type="supporting">No body.</Text>}
      {preview.kind !== 'empty' && body && (
        <>
          <Text type="supporting">{`${formatNumber(preview.size)} bytes${body.size !== body.decodedSize ? ` decoded (${formatNumber(body.size)} on the wire)` : ''}${preview.truncated ? ', preview truncated' : ''}${body.sha256 ? `, SHA-256 ${body.sha256}` : ''}`}</Text>
          {preview.kind === 'text' ? (
            <CodeBlock code={preview.text} language="text" hasCopyButton />
          ) : (
            <CodeBlock
              code={preview.hex || 'The preview could not be decoded.'}
              language="text"
              hasCopyButton
            />
          )}
          {preview.kind === 'hex' && (
            <Text type="supporting">Not valid UTF-8, so shown as hex.</Text>
          )}
        </>
      )}
    </VStack>
  )
}

/** The details of one intercepted flow: every request and response header, both body previews and the TLS details. */
function MitmRequestDialog({
  row,
  flow,
  onClose,
  copied,
  copy,
}: {
  row: HttpRow
  flow: NonNullable<HttpRow['mitm']>
  onClose: () => void
  copied: string
  copy: (label: string, value: string) => Promise<void>
}) {
  const title = row.flag
    ? `${row.flag}: ${row.host}`
    : `${row.method} ${urlOf(row)}`
  const duration =
    flow.tsStart !== null && flow.tsEnd !== null
      ? `${(flow.tsEnd - flow.tsStart).toFixed(2)} s`
      : 'Not recorded'
  return (
    <AppDialog isOpen onClose={onClose} kind="large">
      <Layout
        header={<AppDialogHeader title={title} hasDivider={false} />}
        content={
          <LayoutContent>
            <VStack gap={4}>
              <MetadataList orientation="vertical">
                <MetadataListItem label="Time">{row.offset}</MetadataListItem>
                <MetadataListItem label="Duration">{duration}</MetadataListItem>
                {!row.flag && (
                  <MetadataListItem label="Version">
                    {row.version}
                  </MetadataListItem>
                )}
                {!row.flag && (
                  <MetadataListItem label="Status">
                    {flow.status
                      ? `${flow.status}${flow.reason ? ` ${flow.reason}` : ''}`
                      : 'Not recorded'}
                  </MetadataListItem>
                )}
                {!row.flag && (
                  <MetadataListItem label="Content type">
                    {flow.contentType || 'Not recorded'}
                  </MetadataListItem>
                )}
                <MetadataListItem label="Client">
                  {flow.client || 'Not recorded'}
                </MetadataListItem>
                <MetadataListItem label="Server">
                  {flow.serverAddr || 'Not recorded'}
                </MetadataListItem>
                <MetadataListItem label="SNI">
                  {flow.sni || 'Not recorded'}
                </MetadataListItem>
                <MetadataListItem label="TLS version">
                  {flow.tlsVersion || 'Not recorded'}
                </MetadataListItem>
                <MetadataListItem label="Cipher">
                  {flow.cipher || 'Not recorded'}
                </MetadataListItem>
                {row.flag && (
                  <MetadataListItem label="Error">
                    {flow.error || 'Not recorded'}
                  </MetadataListItem>
                )}
              </MetadataList>
              {!row.flag && (
                <>
                  <HStack gap={2} wrap="wrap" vAlign="center">
                    <Button
                      label="Copy URL"
                      size="sm"
                      variant="secondary"
                      onClick={() => void copy('URL', urlOf(row))}
                    />
                    <Button
                      label="Copy all request headers"
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        void copy(
                          'request headers',
                          headerText(flow.requestHeaders),
                        )
                      }
                    />
                    <Button
                      label="Copy all response headers"
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        void copy(
                          'response headers',
                          headerText(flow.responseHeaders),
                        )
                      }
                    />
                    {copied && (
                      <Text type="supporting">{`Copied the ${copied}.`}</Text>
                    )}
                  </HStack>
                  <Text weight="semibold">{`Request headers (${flow.requestHeaders.length})`}</Text>
                  <HeaderTable headers={flow.requestHeaders} />
                  <Text weight="semibold">{`Response headers (${flow.responseHeaders.length})`}</Text>
                  <HeaderTable headers={flow.responseHeaders} />
                  <BodyBlock title="Request body" body={flow.requestBody} />
                  <BodyBlock title="Response body" body={flow.responseBody} />
                </>
              )}
            </VStack>
          </LayoutContent>
        }
      />
    </AppDialog>
  )
}
