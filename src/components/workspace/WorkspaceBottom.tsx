// The live workspace's bottom panel (APIARY#4338): HTTP requests, connections,
// DNS, threats (Suricata), files and debug, each with its count, a filter and
// "only important"; a row opens its request details (every header, the full
// body from the connection's stream) or the connection's network stream (both
// directions, request by request, hex or text, with a download); the run's
// PCAP and TLS key log downloads.
import { useMemo, useState } from 'react'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import { Layout, LayoutContent } from '@astryxdesign/core/Layout'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Switch } from '@astryxdesign/core/Switch'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Token } from '@astryxdesign/core/Token'
import { ActionLink } from '#/components/ActionLink'
import { AppDialog, AppDialogHeader } from '#/components/AppDialog'
import { SkeletonLines } from '#/components/EntityBlocks'
import { liveStreamQuery } from '#/data/resources'
import type { LiveStream } from '#/data/types'
import { hexDump, printableView } from '#/lib/capturedBytes'
import { formatBytes, formatNumber } from '#/lib/format'
import { bytesOf, connRows, httpRows, important, matches, sliceStream, startOf, timeshift } from '#/lib/liveWorkspace'
import type { AlertRow, Conn, HttpRow, WorkspaceState } from '#/lib/liveWorkspace'
import { usePageQuery } from '#/lib/query'
import { SourceGap } from './WorkspaceSide'

type BottomTab = 'http' | 'conns' | 'dns' | 'threats' | 'files' | 'debug'
const LEVEL_COLOR: Record<string, 'red' | 'orange' | 'blue' | 'gray'> = { high: 'red', medium: 'orange', low: 'blue', info: 'gray' }
const MAGIC_COLOR: Record<string, 'red' | 'orange' | 'blue' | 'gray'> = { elf: 'red', pe: 'red', script: 'orange', zip: 'blue', gzip: 'blue', xz: 'blue', bzip2: 'blue', text: 'gray', binary: 'gray' }

export function BottomPanel({ s }: { s: WorkspaceState }) {
  const [tab, setTab] = useState<BottomTab>('http')
  const [filter, setFilter] = useState('')
  const [onlyImportant, setOnlyImportant] = useState(false)
  const [request, setRequest] = useState<HttpRow | null>(null)
  const [stream, setStream] = useState<Conn | null>(null)
  const start = startOf(s)
  const http = useMemo(() => httpRows(s), [s])
  const conns = useMemo(() => connRows(s), [s])
  const counts = { http: http.length, conns: conns.length, dns: s.dns.filter((d) => !d.response).length, threats: s.alerts.length, files: s.files.length, debug: s.debug.length }
  const rowsHttp = http.filter((r) => matches(filter, r.method, r.url, r.host, r.status, r.contentType, r.server) && (!onlyImportant || important.http(r, s.alerts)))
  const rowsConn = conns.filter((c) => matches(filter, c.client, c.server, c.sni, c.proto) && (!onlyImportant || important.conn(c, s.alerts)))
  const rowsDns = s.dns.filter((d) => matches(filter, d.qname, d.qtype, d.answers.map((a) => a.value).join(' ')) && (!onlyImportant || important.dns(d)))
  const rowsAlert = s.alerts.filter((a) => matches(filter, a.signature, a.category, a.src, a.dst) && (!onlyImportant || important.alert(a)))
  const rowsFile = s.files.filter((f) => matches(filter, f.path, f.op, f.sha256, f.magic) && (!onlyImportant || important.file(f)))
  const rowsDebug = s.debug.filter((d) => matches(filter, d.kind, d.text))
  const sources = s.hello?.sources
  return (
    <VStack gap={3}>
      <TabList value={tab} onChange={(v) => setTab(v as BottomTab)} size="sm">
        <Tab value="http" label={`HTTP requests (${formatNumber(counts.http)})`} />
        <Tab value="conns" label={`Connections (${formatNumber(counts.conns)})`} />
        <Tab value="dns" label={`DNS (${formatNumber(counts.dns)})`} />
        <Tab value="threats" label={`Threats (${formatNumber(counts.threats)})`} />
        <Tab value="files" label={`Files (${formatNumber(counts.files)})`} />
        <Tab value="debug" label={`Debug (${formatNumber(counts.debug)})`} />
      </TabList>
      <HStack gap={3} wrap="wrap" vAlign="center">
        <TextInput label="Filter" isLabelHidden placeholder="Filter this tab" value={filter} onChange={setFilter} size="sm" />
        <Switch label="Only important" value={onlyImportant} onChange={setOnlyImportant} size="sm" isDisabled={tab === 'debug'} />
        <Downloads s={s} />
      </HStack>
      {tab === 'http' && (
        <>
          <SourceGap source={sources?.network} />
          {sources?.network.live && !sources.http_decrypted.live && <Text type="supporting">{sources.http_decrypted.reason}</Text>}
          <HttpTable rows={rowsHttp} start={start} onOpen={setRequest} />
        </>
      )}
      {tab === 'conns' && (
        <>
          <SourceGap source={sources?.network} />
          <ConnTable rows={rowsConn} start={start} alerts={s.alerts} onOpen={setStream} />
        </>
      )}
      {tab === 'dns' && (
        <>
          <SourceGap source={sources?.network} />
          {rowsDns.length ? (
            <Table
              data={rowsDns}
              idKey="id"
              density="compact"
              columns={[
                { key: 't', header: 'Time', width: pixel(80), renderCell: (d) => <Text type="code">{timeshift(d.t, start)}</Text> },
                { key: 'dir', header: '', width: pixel(80), renderCell: (d) => <Token size="sm" label={d.response ? 'answer' : 'query'} color={d.response ? 'gray' : 'blue'} /> },
                { key: 'qname', header: 'Name', width: proportional(2), renderCell: (d) => <Text type="code">{d.qname}</Text> },
                { key: 'qtype', header: 'Type', width: pixel(64), renderCell: (d) => <Text type="code">{d.qtype}</Text> },
                { key: 'answers', header: 'Answers', width: proportional(2), renderCell: (d) => <Text type="code">{d.response ? (d.answers.length ? d.answers.map((a) => a.value).join(', ') : d.rcode ? `rcode ${d.rcode}` : 'none') : ''}</Text> },
              ]}
            />
          ) : (
            <Text type="supporting">No DNS requests match.</Text>
          )}
        </>
      )}
      {tab === 'threats' && (
        <>
          <SourceGap source={sources?.threats} />
          {rowsAlert.length ? (
            <Table
              data={rowsAlert}
              idKey="id"
              density="compact"
              columns={[
                { key: 't', header: 'Time', width: pixel(80), renderCell: (a) => <Text type="code">{timeshift(a.t, start)}</Text> },
                { key: 'level', header: 'Class', width: pixel(88), renderCell: (a) => <Token size="sm" color={LEVEL_COLOR[a.level] ?? 'gray'} label={a.level} /> },
                { key: 'signature', header: 'Message', width: proportional(3), renderCell: (a) => <Text>{a.signature}</Text> },
                { key: 'category', header: 'Category', width: proportional(2), renderCell: (a) => <Text type="supporting">{a.category}</Text> },
                { key: 'flow', header: 'Flow', width: proportional(2), renderCell: (a) => <Text type="code">{`${a.src} → ${a.dst}`}</Text> },
              ]}
            />
          ) : (
            sources?.threats.live && <Text type="supporting">No alerts yet.</Text>
          )}
        </>
      )}
      {tab === 'files' && (
        <>
          <SourceGap source={sources?.files} />
          {rowsFile.length ? (
            <Table
              data={rowsFile}
              idKey="id"
              density="compact"
              columns={[
                { key: 't', header: 'Time', width: pixel(80), renderCell: (f) => <Text type="code">{timeshift(f.t, start)}</Text> },
                { key: 'op', header: 'Change', width: pixel(96), renderCell: (f) => <Token size="sm" label={f.op} color={f.op === 'delete' ? 'gray' : f.op === 'chmod-exec' ? 'orange' : 'blue'} /> },
                { key: 'path', header: 'Path', width: proportional(3), renderCell: (f) => <Text type="code">{f.path}</Text> },
                { key: 'magic', header: 'Type', width: pixel(88), renderCell: (f) => (f.magic ? <Token size="sm" color={MAGIC_COLOR[f.magic] ?? 'gray'} label={f.magic} /> : <Text type="supporting">—</Text>) },
                { key: 'size', header: 'Size', width: pixel(88), renderCell: (f) => <Text type="supporting">{f.size >= 0 ? formatBytes(f.size) : '—'}</Text> },
                {
                  key: 'sha256',
                  header: 'Payload',
                  width: proportional(2),
                  renderCell: (f) => (f.sha256 ? <ActionLink href={`/payloads/${f.sha256}`}>{f.sha256.slice(0, 16)}</ActionLink> : <Text type="supporting">{f.op === 'write' ? 'over 8 MiB, not hashed live' : '—'}</Text>),
                },
              ]}
            />
          ) : (
            sources?.files.live && <Text type="supporting">No file changes match.</Text>
          )}
          {sources?.files.live && <Text type="supporting">Written files are captured into the payload inventory when the run ends (never executed outside the guest); the payload link opens once it is there.</Text>}
        </>
      )}
      {tab === 'debug' &&
        (rowsDebug.length ? (
          <Table
            data={rowsDebug}
            idKey="id"
            density="compact"
            columns={[
              { key: 't', header: 'Time', width: pixel(80), renderCell: (d) => <Text type="code">{timeshift(d.t, start)}</Text> },
              { key: 'kind', header: 'Source', width: pixel(120), renderCell: (d) => <Token size="sm" label={d.kind} /> },
              { key: 'text', header: 'Message', width: proportional(1), renderCell: (d) => <Text type="code">{d.text}</Text> },
            ]}
          />
        ) : (
          <Text type="supporting">{`Nothing yet. ${formatNumber(s.events)} live events received.`}</Text>
        ))}
      <RequestDetails row={request} s={s} onClose={() => setRequest(null)} onStream={(conn) => setStream(s.conns[conn] ?? null)} />
      <StreamViewer conn={stream} s={s} onClose={() => setStream(null)} />
    </VStack>
  )
}

function HttpTable({ rows, start, onOpen }: { rows: HttpRow[]; start: number; onOpen: (r: HttpRow) => void }) {
  if (!rows.length) return <Text type="supporting">No HTTP requests match.</Text>
  return (
    <Table
      data={rows}
      idKey="id"
      density="compact"
      columns={[
        { key: 't', header: 'Time', width: pixel(80), renderCell: (r) => <Text type="code">{timeshift(r.t, start)}</Text> },
        { key: 'method', header: 'Method', width: pixel(80), renderCell: (r) => <Token size="sm" label={r.method || '—'} /> },
        { key: 'status', header: 'Status', width: pixel(64), renderCell: (r) => <Text type="code">{r.status ? String(r.status) : '…'}</Text> },
        { key: 'url', header: 'URL', width: proportional(4), renderCell: (r) => <Text type="code">{r.url}</Text> },
        { key: 'type', header: 'Content', width: proportional(2), renderCell: (r) => <Text type="supporting">{[r.respBodySize ? formatBytes(r.respBodySize) : '', r.contentType].filter(Boolean).join(' · ') || '—'}</Text> },
        { key: 'source', header: 'Seen in', width: pixel(96), renderCell: (r) => <Token size="sm" color={r.source === 'mitm' ? 'green' : 'gray'} label={r.source === 'mitm' ? 'decrypted' : 'plaintext'} /> },
        { key: 'open', header: '', width: pixel(96), renderCell: (r) => <Button label={`Details of ${r.method} ${r.url}`} size="sm" variant="secondary" onClick={() => onOpen(r)}>Details</Button> },
      ]}
    />
  )
}

function ConnTable({ rows, start, alerts, onOpen }: { rows: Conn[]; start: number; alerts: AlertRow[]; onOpen: (c: Conn) => void }) {
  if (!rows.length) return <Text type="supporting">No connections match.</Text>
  return (
    <Table
      data={rows.map((c) => ({ ...c, id: c.conn }))}
      idKey="id"
      density="compact"
      columns={[
        { key: 't', header: 'Time', width: pixel(80), renderCell: (c) => <Text type="code">{timeshift(c.first, start)}</Text> },
        { key: 'proto', header: 'Proto', width: pixel(64), renderCell: (c) => <Token size="sm" label={c.proto} /> },
        { key: 'server', header: 'Destination', width: proportional(2), renderCell: (c) => <Text type="code">{c.sni ? `${c.server} (${c.sni})` : c.server}</Text> },
        { key: 'bytes', header: 'Sent / received', width: proportional(1), renderCell: (c) => <Text type="supporting">{`${formatBytes(c.bytesOut)} / ${formatBytes(c.bytesIn)}`}</Text> },
        { key: 'state', header: 'State', width: pixel(80), renderCell: (c) => <Text type="code">{c.state}</Text> },
        { key: 'alert', header: '', width: pixel(80), renderCell: (c) => (important.conn(c, alerts) && alerts.some((a) => a.dst.startsWith(`${c.serverIp}:`)) ? <Token size="sm" color="red" label="alert" /> : null) },
        { key: 'open', header: '', width: pixel(96), renderCell: (c) => <Button label={`Stream of ${c.client} to ${c.server}`} size="sm" variant="secondary" onClick={() => onOpen(c)}>Stream</Button> },
      ]}
    />
  )
}

function HeaderTable({ headers }: { headers: Array<{ name: string; value: string }> }) {
  if (!headers.length) return <Text type="supporting">No headers.</Text>
  return (
    <Table
      data={headers.map((h, i) => ({ ...h, id: String(i) }))}
      idKey="id"
      density="compact"
      columns={[
        { key: 'name', header: 'Header', width: pixel(200), renderCell: (h) => <Text type="code">{h.name}</Text> },
        { key: 'value', header: 'Value', width: proportional(3), renderCell: (h) => <Text type="code">{h.value}</Text> },
      ]}
    />
  )
}

function Bytes({ bytes, label }: { bytes: Uint8Array; label: string }) {
  const [view, setView] = useState<'text' | 'hex'>('text')
  if (!bytes.length) return <Text type="supporting">No body.</Text>
  const limit = 1024 * 1024
  return (
    <VStack gap={2}>
      <HStack gap={2} vAlign="center" wrap="wrap">
        <SegmentedControl value={view} onChange={(v) => setView(v as 'text' | 'hex')} label={`${label} view`} size="sm">
          <SegmentedControlItem value="text" label="Text" />
          <SegmentedControlItem value="hex" label="Hex" />
        </SegmentedControl>
        <Text type="supporting">{`${formatNumber(bytes.length)} bytes${bytes.length > limit ? ', first 1 MiB shown; download for all' : ''}`}</Text>
      </HStack>
      <CodeBlock code={view === 'hex' ? hexDump(bytes, limit) : printableView(bytes, limit)} language="text" hasCopyButton />
    </VStack>
  )
}

function RequestDetails({ row, s, onClose, onStream }: { row: HttpRow | null; s: WorkspaceState; onClose: () => void; onStream: (conn: string) => void }) {
  const route = s.grant?.analyzerId ?? s.hello?.route ?? ''
  const run = s.grant?.runId ?? s.hello?.run ?? ''
  // Plaintext requests: the full bodies come from the connection's stream.
  const stream = usePageQuery(row && row.source === 'pcap' && row.conn ? liveStreamQuery(run, route, row.conn) : undefined)
  if (!row) return null
  const full = (dir: 'out' | 'in', offset: number | null, len: number, preview: string) =>
    stream && !stream.error && offset !== null ? sliceStream(stream.messages, dir, offset, len) : bytesOf(preview)
  const reqBody = full('out', row.reqBodyOffset, row.reqBodyLen, row.reqBodyPreview)
  const respBody = full('in', row.respBodyOffset, row.respBodyLen, row.respBodyPreview)
  const fromStream = Boolean(stream && !stream.error)
  return (
    <AppDialog isOpen onClose={onClose} kind="large">
      <Layout
        header={<AppDialogHeader title={`${row.method} ${row.url}`} hasDivider={false} />}
        content={
          <LayoutContent>
            <VStack gap={4}>
              <MetadataList orientation="vertical">
                <MetadataListItem label="Time">{timeshift(row.t, startOf(s))}</MetadataListItem>
                <MetadataListItem label="Status">{row.status ? `${row.status} ${row.reason}` : 'No response yet'}</MetadataListItem>
                <MetadataListItem label="Client → server">{`${row.client} → ${row.server}`}</MetadataListItem>
                <MetadataListItem label="Version">{row.version || '—'}</MetadataListItem>
                {row.sni && <MetadataListItem label="TLS server name">{row.sni}</MetadataListItem>}
                <MetadataListItem label="Seen in">{row.source === 'mitm' ? 'the interception gateway (decrypted)' : 'the guest capture (plaintext)'}</MetadataListItem>
                <MetadataListItem label="Process">Not attributable from the network capture</MetadataListItem>
              </MetadataList>
              {row.error && <Banner status="warning" title="The exchange failed" description={row.error} />}
              {row.conn && (
                <HStack gap={2}>
                  <Button label="Open the connection's stream" size="sm" variant="secondary" onClick={() => onStream(row.conn)} />
                </HStack>
              )}
              <Text weight="semibold">Request headers</Text>
              <HeaderTable headers={row.reqHeaders} />
              <Text weight="semibold">Request body</Text>
              {row.source === 'pcap' && !stream && row.reqBodyLen > 0 ? <SkeletonLines count={2} /> : <Bytes bytes={reqBody} label="Request body" />}
              <Text weight="semibold">Response headers</Text>
              <HeaderTable headers={row.respHeaders} />
              <Text weight="semibold">Response body</Text>
              {row.source === 'pcap' && !stream && row.respBodyLen > 0 ? <SkeletonLines count={2} /> : <Bytes bytes={respBody} label="Response body" />}
              {row.contentEncoding && <Text type="supporting">{`Content-Encoding ${row.contentEncoding}: shown as it went over the wire.`}</Text>}
              {row.source === 'mitm' && (row.mitmTruncated.request || row.mitmTruncated.response) && (
                <Text type="supporting">The interception gateway records the first 4 KiB of each decrypted body; the whole exchange is in the PCAP, readable with the run's TLS keys.</Text>
              )}
              {row.source === 'pcap' && fromStream && stream?.truncated && <Text type="supporting">This connection carried more than the stream viewer keeps per direction (4 MiB); the PCAP has all of it.</Text>}
              {stream?.error && <Text type="supporting">{`The full body could not be read from the capture (${stream.error}); the preview the feed carried is shown.`}</Text>}
            </VStack>
          </LayoutContent>
        }
      />
    </AppDialog>
  )
}

function StreamViewer({ conn, s, onClose }: { conn: Conn | null; s: WorkspaceState; onClose: () => void }) {
  const route = s.grant?.analyzerId ?? s.hello?.route ?? ''
  const run = s.grant?.runId ?? s.hello?.run ?? ''
  const stream: LiveStream | null | undefined = usePageQuery(conn ? liveStreamQuery(run, route, conn.conn) : undefined)
  const [index, setIndex] = useState(0)
  const [view, setView] = useState<'text' | 'hex'>('text')
  if (!conn) return null
  const messages = stream?.messages ?? []
  const i = Math.min(index, Math.max(0, messages.length - 1))
  const msg = messages.at(i)
  const bytes = msg ? bytesOf(msg.data) : new Uint8Array()
  const sent = messages.filter((m) => m.dir === 'out').reduce((n, m) => n + m.size, 0)
  const received = messages.filter((m) => m.dir === 'in').reduce((n, m) => n + m.size, 0)
  const download = () => {
    const all = messages.map((m) => bytesOf(m.data))
    const blob = new Blob(all as BlobPart[], { type: 'application/octet-stream' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${conn.conn}.bin`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  }
  return (
    <AppDialog isOpen onClose={onClose} kind="large">
      <Layout
        header={<AppDialogHeader title={`Network stream: ${conn.client} → ${conn.server}`} hasDivider={false} />}
        content={
          <LayoutContent>
            <VStack gap={3}>
              {!stream && <SkeletonLines count={3} />}
              {stream?.error && <Banner status="warning" title="No stream" description={stream.error} />}
              {stream && !stream.error && (
                <>
                  <MetadataList orientation="vertical">
                    <MetadataListItem label="Protocol">{conn.proto.toUpperCase()}</MetadataListItem>
                    {conn.sni && <MetadataListItem label="TLS server name">{conn.sni}</MetadataListItem>}
                    <MetadataListItem label="Sent / received">{`${formatBytes(sent)} / ${formatBytes(received)}`}</MetadataListItem>
                    <MetadataListItem label="Messages">{formatNumber(messages.length)}</MetadataListItem>
                  </MetadataList>
                  {messages.length ? (
                    <>
                      <HStack gap={2} wrap="wrap" vAlign="center">
                        <Button label="Previous message" size="sm" variant="secondary" isDisabled={i === 0} onClick={() => setIndex(i - 1)} />
                        <Text>{`${formatNumber(i + 1)} of ${formatNumber(messages.length)}`}</Text>
                        <Button label="Next message" size="sm" variant="secondary" isDisabled={i >= messages.length - 1} onClick={() => setIndex(i + 1)} />
                        <Token size="sm" color={msg?.dir === 'out' ? 'orange' : 'blue'} label={msg?.dir === 'out' ? 'guest sent' : 'guest received'} />
                        <Text type="supporting">{`${formatNumber(msg?.size ?? 0)} bytes at ${timeshift(msg?.t ?? 0, startOf(s))}`}</Text>
                        <SegmentedControl value={view} onChange={(v) => setView(v as 'text' | 'hex')} label="Stream view" size="sm">
                          <SegmentedControlItem value="text" label="Text" />
                          <SegmentedControlItem value="hex" label="Hex" />
                        </SegmentedControl>
                        <Button label="Download stream" size="sm" variant="secondary" onClick={download} />
                      </HStack>
                      <CodeBlock code={view === 'hex' ? hexDump(bytes) : printableView(bytes)} language="text" hasCopyButton />
                    </>
                  ) : (
                    <Text type="supporting">This connection carried no payload yet.</Text>
                  )}
                  {stream.truncated && <Text type="supporting">The viewer keeps the first 4 MiB of each direction; the PCAP has the rest.</Text>}
                </>
              )}
            </VStack>
          </LayoutContent>
        }
      />
    </AppDialog>
  )
}

function Downloads({ s }: { s: WorkspaceState }) {
  const run = s.grant?.runId ?? s.hello?.run ?? ''
  const route = s.grant?.analyzerId ?? s.hello?.route ?? ''
  if (!run || (route !== 'windows-sandbox' && route !== 'linux-sandbox')) return null
  return (
    <HStack gap={2} wrap="wrap" vAlign="center">
      <ActionLink href={`/api/run-artifact/${run}/${route}/pcap`}>PCAP</ActionLink>
      {s.hello?.sources.http_decrypted.live ? <ActionLink href={`/api/run-artifact/${run}/${route}/sslkeys`}>SSL keys</ActionLink> : <Text type="supporting">No SSL keys: HTTPS is not intercepted in this run.</Text>}
      {!s.ended && <Text type="supporting">Both are written when the run ends.</Text>}
    </HStack>
  )
}
