// Details open on top, never inline (APIARY#4338 addenda 2 and 3): request
// details as a drawer with collapsible Request and Response sections (URL,
// protocol, method, stream id, every pseudo-header and header including the
// cookie, the response status, headers and body as text or hex, all copyable),
// and the same pattern for a process, a file and a connection's network
// stream. The full-records rule applies: every header and the whole captured
// body, never a pointer to elsewhere.
import { useCallback, useMemo, useState } from 'react'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { Layout, LayoutContent } from '@astryxdesign/core/Layout'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@astryxdesign/core/SegmentedControl'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Switch } from '@astryxdesign/core/Switch'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Token } from '@astryxdesign/core/Token'
import { ActionLink } from '#/components/ActionLink'
import { AppDialog, AppDialogHeader } from '#/components/AppDialog'
import { SkeletonLines } from '#/components/EntityBlocks'
import { SuricataAlertDialog } from '#/components/SuricataAlertDialog'
import { RequestExplanation } from '#/components/workspace/RequestExplanation'
import { attackTechniquesQuery, liveStreamQuery } from '#/data/resources'
import { useBody, useRecordedStream } from '#/data/runArtifacts'
import type { LiveStream } from '#/data/types'
import { hexDump, marksOf, printableView } from '#/lib/capturedBytes'
import { formatBytes, formatNumber } from '#/lib/format'
import { useIsAdmin } from '#/lib/session'
import {
  bytesOf,
  CONTENT_COLOR,
  contentKind,
  fileTechniques,
  flagOf,
  indicatorsOf,
  procRows,
  protoLabel,
  registryTechniques,
  sha256Of,
  sliceStream,
  startOf,
  statusColor,
  techniquesOf,
  timeshift,
} from '#/lib/liveWorkspace'
import type {
  AlertRow,
  Conn,
  FileRow,
  GuestDnsRow,
  GuestNetRow,
  HttpRow,
  ProcRow,
  RegRow,
  SysmonRow,
  WorkspaceState,
} from '#/lib/liveWorkspace'
import { usePageQuery } from '#/lib/query'
import type { WebPages, WebRequest } from '#/lib/webPages'
import { INDICATOR_COLOR, INDICATOR_LABEL } from './WorkspaceSide'

type Pair = { name: string; value: string }

/** APIARY#4370: one Windows guest event opened from a row. */
export type GuestEvent =
  | { kind: 'reg'; row: RegRow }
  | { kind: 'gsys'; row: SysmonRow }
  | { kind: 'gnet'; row: GuestNetRow }
  | { kind: 'gdns'; row: GuestDnsRow }
  | { kind: 'alert'; row: AlertRow }

const SOURCE_LABEL: Record<string, string> = {
  guest: "Live, over the guest's telemetry line (Sysmon)",
  sysmon: 'From the end-of-run Sysmon export (the live line missed it)',
  // APIARY#4370: a CAPE task, from capemon inside the sample's processes.
  cape: "Live, from CAPE's monitor inside the sample's process (its API log on the sandbox host)",
}

/** Where a row's raw fields come from, for the raw view's title. */
const RAW_KIND: Record<string, string> = {
  cape: "the CAPE monitor's API call",
  guest: 'Sysmon EventData',
  sysmon: 'Sysmon EventData',
}

/** APIARY#4370: where a guest row came from, its boot, and whether it is the guest's own instrumentation. */
function Provenance({
  source,
  boot,
  tooling,
}: {
  source: string
  boot: number
  tooling: boolean
}) {
  if (!source) return null
  return (
    <>
      <MetadataListItem label="Source">
        {SOURCE_LABEL[source] ?? source}
      </MetadataListItem>
      <MetadataListItem label="Boot">
        {boot > 1 ? `${boot} (after the automation's reboot)` : String(boot)}
      </MetadataListItem>
      {tooling && (
        <MetadataListItem label="Instrumentation">
          The sandbox's own orchestrator, collector or their tools; not the
          sample's behaviour.
        </MetadataListItem>
      )}
    </>
  )
}

/** Every field the guest reported, as a table and as JSON (the raw view). */
function RawFields({
  raw,
  source = '',
}: {
  raw: Record<string, string>
  source?: string
}) {
  const entries = Object.entries(raw)
  if (!entries.length) return null
  const json = JSON.stringify(raw, null, 2)
  return (
    <Collapsible
      trigger={
        <Text weight="semibold">{`Raw fields (${formatNumber(entries.length)}, ${RAW_KIND[source] ?? 'as the guest reported them'})`}</Text>
      }
    >
      <VStack gap={2}>
        <PairTable
          rows={entries.map(([name, value]) => ({ name, value }))}
          empty="No fields."
        />
        <HStack gap={2}>
          <CopyText label="Copy JSON" text={json} />
        </HStack>
        <CodeBlock code={json} language="json" />
      </VStack>
    </Collapsible>
  )
}

function PairTable({ rows, empty }: { rows: Pair[]; empty: string }) {
  if (!rows.length) return <Text type="supporting">{empty}</Text>
  return (
    <Table
      data={rows.map((h, i) => ({ ...h, id: String(i) }))}
      idKey="id"
      density="compact"
      columns={[
        {
          key: 'name',
          header: 'Name',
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

function CopyText({ label, text }: { label: string; text: string }) {
  const [done, setDone] = useState(false)
  return (
    <Button
      label={done ? 'Copied' : label}
      size="sm"
      variant="ghost"
      isDisabled={!text}
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setDone(true)
          setTimeout(() => setDone(false), 2000)
        })
      }}
    />
  )
}

export function Bytes({
  bytes,
  label,
  loading = false,
}: {
  bytes: Uint8Array
  label: string
  loading?: boolean
}) {
  const [view, setView] = useState<'text' | 'hex'>('text')
  if (loading) return <SkeletonLines count={2} />
  if (!bytes.length) return <Text type="supporting">No body.</Text>
  return (
    <VStack gap={2}>
      <HStack gap={2} vAlign="center" wrap="wrap">
        <SegmentedControl
          value={view}
          onChange={(v) => setView(v as 'text' | 'hex')}
          label={`${label} view`}
          size="sm"
        >
          <SegmentedControlItem value="text" label="Text" />
          <SegmentedControlItem value="hex" label="Hex" />
        </SegmentedControl>
        <Text type="supporting">{`${formatNumber(bytes.length)} bytes`}</Text>
      </HStack>
      <CodeBlock
        code={
          view === 'hex'
            ? hexDump(bytes, bytes.length)
            : printableView(bytes, bytes.length)
        }
        language="text"
        hasCopyButton
      />
    </VStack>
  )
}

/** The web-page analysis's record of a decrypted row: same start time and URL. */
export function gatewayRecord(
  webPages: WebPages | null | undefined,
  row: HttpRow,
): WebRequest | undefined {
  if (!webPages || row.source !== 'mitm') return undefined
  return (
    webPages.requests.find(
      (r) => r.url === row.url && Math.abs(r.t - row.t) < 0.01,
    ) ??
    webPages.requests.find((r) => r.url === row.url && r.method === row.method)
  )
}

/** HTTP/2 pseudo-headers as the client sent them: from the gateway's record, else derived from the row (same values). */
function pseudoHeaders(row: HttpRow, rec: WebRequest | undefined): Pair[] {
  if (rec?.pseudoHeaders.length)
    return rec.pseudoHeaders.map(([name, value]) => ({ name, value }))
  if (protoLabel(row.version) !== 'H2') return []
  try {
    const u = new URL(row.url)
    return [
      { name: ':method', value: row.method },
      { name: ':authority', value: u.host },
      { name: ':scheme', value: u.protocol.replace(':', '') },
      { name: ':path', value: `${u.pathname}${u.search}` },
    ]
  } catch {
    return []
  }
}

export function RequestDetails({
  row,
  s,
  webPages,
  recorded,
  runId,
  analyzer,
  onClose,
  onStream,
}: {
  row: HttpRow | null
  s: WorkspaceState
  webPages: WebPages | null | undefined
  recorded: boolean
  runId: string
  analyzer: string
  onClose: () => void
  onStream: (conn: string) => void
}) {
  const isAdmin = useIsAdmin()
  const rec = row ? gatewayRecord(webPages, row) : undefined
  // Plaintext rows: the bodies are cut from the connection's stream (live, or the recorded stream file).
  const live = usePageQuery(
    row && !recorded && row.source === 'pcap' && row.conn
      ? liveStreamQuery(runId, analyzer, row.conn)
      : undefined,
  )
  const recordedStream = useRecordedStream(
    runId,
    analyzer,
    row && recorded && row.source === 'pcap' ? row.conn : null,
  )
  const stream: LiveStream | null | undefined = recorded
    ? recordedStream.data
    : live
  // Decrypted rows: the whole bodies from the run's bodies file, once the run kept it.
  const reqFull = useBody(runId, analyzer, rec?.requestBody ?? null)
  const respFull = useBody(runId, analyzer, rec?.responseBody ?? null)
  if (!row) return null
  const fromStream = (
    dir: 'out' | 'in',
    offset: number | null,
    len: number,
    preview: string,
  ) =>
    stream && !stream.error && offset !== null
      ? sliceStream(stream.messages, dir, offset, len)
      : bytesOf(preview)
  const reqBody =
    reqFull.data ??
    fromStream('out', row.reqBodyOffset, row.reqBodyLen, row.reqBodyPreview)
  const respBody =
    respFull.data ??
    fromStream('in', row.respBodyOffset, row.respBodyLen, row.respBodyPreview)
  const reqHeaders: Pair[] = rec
    ? rec.requestHeaders.map(([name, value]) => ({ name, value }))
    : row.reqHeaders
  const respHeaders: Pair[] = rec
    ? rec.responseHeaders.map(([name, value]) => ({ name, value }))
    : row.respHeaders
  const cookie = reqHeaders
    .filter((h) => h.name.toLowerCase() === 'cookie')
    .map((h) => h.value)
    .join('; ')
  const cookies: Pair[] = cookie
    ? cookie
        .split(/;\s*/)
        .filter(Boolean)
        .map((c) => ({
          name: c.split('=')[0] ?? c,
          value: c.includes('=') ? c.slice(c.indexOf('=') + 1) : '',
        }))
    : []
  const pseudo = pseudoHeaders(row, rec)
  const raw = [...pseudo, ...reqHeaders]
    .map((h) => `${h.name}: ${h.value}`)
    .join('\n')
  const kind = contentKind(row.contentType)
  const preview =
    row.source === 'mitm' &&
    !rec &&
    (row.mitmTruncated.request || row.mitmTruncated.response)
  return (
    <AppDialog isOpen onClose={onClose} kind="drawer">
      <Layout
        header={
          <AppDialogHeader
            title="Request details"
            subtitle={`${row.method} ${row.host || row.url.slice(0, 80)}`}
            hasDivider={false}
          />
        }
        content={
          <LayoutContent>
            <VStack gap={3}>
              {row.error && (
                <Banner
                  status="warning"
                  title="The exchange failed"
                  description={row.error}
                />
              )}
              {isAdmin && recorded && (
                <RequestExplanation
                  key={row.id}
                  runId={runId}
                  analyzer={analyzer}
                  request={row.id}
                />
              )}
              <Collapsible
                trigger={<Text weight="semibold">Request</Text>}
                defaultIsOpen
              >
                <VStack gap={3}>
                  <MetadataList orientation="vertical">
                    <MetadataListItem label="URL">
                      <Text type="code">{row.url}</Text>
                    </MetadataListItem>
                    <MetadataListItem label="Protocol">{`${protoLabel(row.version)} (${row.version || 'unknown'})${row.sni || rec?.tlsVersion ? ` over ${rec?.tlsVersion || 'TLS'}${rec?.alpn ? `, ALPN ${rec.alpn}` : ''}` : ''}`}</MetadataListItem>
                    <MetadataListItem label="Method">
                      <Token size="sm" label={row.method || '—'} />
                    </MetadataListItem>
                    <MetadataListItem label="Stream id">
                      {row.conn || (rec ? `gateway flow ${rec.i}` : '—')}
                    </MetadataListItem>
                    <MetadataListItem label="Time">
                      {timeshift(row.t, startOf(s))}
                    </MetadataListItem>
                    <MetadataListItem label="Client → server">{`${row.client || '—'} → ${rec?.serverIp ? `${rec.serverIp}:${rec.serverPort}` : row.server}${rec?.country ? ` ${flagOf(rec.country)} ${rec.country}` : ''}`}</MetadataListItem>
                    {(row.sni || rec?.sni) && (
                      <MetadataListItem label="TLS server name">
                        {row.sni || rec?.sni}
                      </MetadataListItem>
                    )}
                    <MetadataListItem label="Seen in">
                      {row.source === 'mitm'
                        ? 'the interception gateway (decrypted)'
                        : 'the guest capture (plaintext)'}
                    </MetadataListItem>
                    <MetadataListItem label="Process">
                      Not attributable from the network capture
                    </MetadataListItem>
                  </MetadataList>
                  <HStack gap={2} wrap="wrap">
                    {row.conn && (
                      <Button
                        label="Open the connection's stream"
                        size="sm"
                        variant="secondary"
                        onClick={() => onStream(row.conn)}
                      />
                    )}
                    <CopyText label="Copy all headers" text={raw} />
                  </HStack>
                  {pseudo.length > 0 && (
                    <>
                      <Text weight="semibold">Pseudo-headers</Text>
                      <PairTable rows={pseudo} empty="" />
                    </>
                  )}
                  <Text weight="semibold">{`Headers (${formatNumber(reqHeaders.length)})`}</Text>
                  <PairTable rows={reqHeaders} empty="No headers." />
                  {cookies.length > 0 && (
                    <>
                      <Text weight="semibold">{`Cookie (${formatNumber(cookies.length)})`}</Text>
                      <PairTable rows={cookies} empty="" />
                    </>
                  )}
                  <Text weight="semibold">Body</Text>
                  <Bytes
                    bytes={reqBody}
                    label="Request body"
                    loading={
                      reqFull.isLoading ||
                      (row.source === 'pcap' && !stream && row.reqBodyLen > 0)
                    }
                  />
                </VStack>
              </Collapsible>
              <Collapsible
                trigger={<Text weight="semibold">Response</Text>}
                defaultIsOpen
              >
                <VStack gap={3}>
                  <HStack gap={2} vAlign="center" wrap="wrap">
                    <Token
                      size="sm"
                      color={statusColor(row.status)}
                      label={
                        row.status
                          ? `${row.status} ${row.reason}`.trim()
                          : 'No response'
                      }
                    />
                    {row.contentType && (
                      <Token
                        size="sm"
                        color={CONTENT_COLOR[kind]}
                        label={row.contentType}
                      />
                    )}
                    <Text type="supporting">
                      {formatBytes(rec?.responseBody.size || row.respBodySize)}
                    </Text>
                  </HStack>
                  <Text weight="semibold">{`Headers (${formatNumber(respHeaders.length)})`}</Text>
                  <PairTable rows={respHeaders} empty="No headers." />
                  <Text weight="semibold">Body</Text>
                  <Bytes
                    bytes={respBody}
                    label="Response body"
                    loading={
                      respFull.isLoading ||
                      (row.source === 'pcap' && !stream && row.respBodyLen > 0)
                    }
                  />
                  {rec && (
                    <Text type="supporting">
                      Decoded as the browser received it (Content-Encoding
                      removed).
                    </Text>
                  )}
                  {!rec && row.contentEncoding && (
                    <Text type="supporting">{`Content-Encoding ${row.contentEncoding}: shown as it went over the wire.`}</Text>
                  )}
                  {preview && (
                    <Text type="supporting">
                      While the run is live the gateway passes the first 4 KiB
                      of each decrypted body; the whole body is here once the
                      run has ended.
                    </Text>
                  )}
                  {rec?.responseBody.truncated && (
                    <Text type="supporting">
                      This body was over 4 MiB; the first 4 MiB are kept, the
                      PCAP with the TLS keys has all of it.
                    </Text>
                  )}
                  {stream?.error && (
                    <Text type="supporting">{`The full body could not be read from the capture (${stream.error}).`}</Text>
                  )}
                </VStack>
              </Collapsible>
            </VStack>
          </LayoutContent>
        }
      />
    </AppDialog>
  )
}

/** One message's bytes, with the sought characters coloured. No line marks:
 * the code block's marked line is unreadable in this theme. */
function StreamText({ code, mark }: { code: string; mark: string }) {
  const marks = useMemo(() => marksOf(code, mark), [code, mark])
  const tokenizer = useCallback(() => marks, [marks])
  return (
    <CodeBlock
      code={code}
      language="text"
      hasCopyButton
      tokenizer={mark ? tokenizer : undefined}
    />
  )
}

export function StreamViewer({
  conn,
  s,
  recorded,
  runId,
  analyzer,
  onClose,
}: {
  conn: Conn | null
  s: WorkspaceState
  recorded: boolean
  runId: string
  analyzer: string
  onClose: () => void
}) {
  const live = usePageQuery(
    conn && !recorded ? liveStreamQuery(runId, analyzer, conn.conn) : undefined,
  )
  const kept = useRecordedStream(
    runId,
    analyzer,
    conn && recorded ? conn.conn : null,
  )
  const stream: LiveStream | null | undefined = recorded ? kept.data : live
  const [index, setIndex] = useState(0)
  const [view, setView] = useState<'text' | 'hex'>('text')
  const [all, setAll] = useState(false)
  const [mark, setMark] = useState('')
  if (!conn) return null
  const messages = stream?.messages ?? []
  const i = Math.min(index, Math.max(0, messages.length - 1))
  const shown = all ? messages : messages.slice(i, i + 1)
  const sent = messages
    .filter((m) => m.dir === 'out')
    .reduce((n, m) => n + m.size, 0)
  const received = messages
    .filter((m) => m.dir === 'in')
    .reduce((n, m) => n + m.size, 0)
  const download = () => {
    const blob = new Blob(messages.map((m) => bytesOf(m.data)) as BlobPart[], {
      type: 'application/octet-stream',
    })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${conn.conn}.bin`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  }
  return (
    <AppDialog isOpen onClose={onClose} kind="drawer">
      <Layout
        header={
          <AppDialogHeader
            title="Network stream"
            subtitle={`${conn.client} → ${conn.server}${conn.sni ? ` (${conn.sni})` : ''}`}
            hasDivider={false}
          />
        }
        content={
          <LayoutContent>
            <VStack gap={3}>
              {!stream && <SkeletonLines count={3} />}
              {stream?.error && (
                <Banner
                  status="warning"
                  title="No stream"
                  description={stream.error}
                />
              )}
              {stream && !stream.error && (
                <>
                  <HStack gap={2} wrap="wrap" vAlign="center">
                    <Token size="sm" label={conn.proto.toUpperCase()} />
                    <Text type="supporting">{`Sent ${formatBytes(sent)} · received ${formatBytes(received)} · ${formatNumber(messages.length)} messages`}</Text>
                    <Button
                      label="Download"
                      size="sm"
                      variant="secondary"
                      onClick={download}
                      isDisabled={!messages.length}
                    />
                  </HStack>
                  {messages.length ? (
                    <>
                      <HStack gap={2} wrap="wrap" vAlign="center">
                        <Button
                          label="Previous"
                          size="sm"
                          variant="secondary"
                          isDisabled={all || i === 0}
                          onClick={() => setIndex(i - 1)}
                        />
                        <Text>{`${formatNumber(i + 1)} of ${formatNumber(messages.length)}`}</Text>
                        <Button
                          label="Next"
                          size="sm"
                          variant="secondary"
                          isDisabled={all || i >= messages.length - 1}
                          onClick={() => setIndex(i + 1)}
                        />
                        <SegmentedControl
                          value={view}
                          onChange={(v) => setView(v as 'text' | 'hex')}
                          label="Stream view"
                          size="sm"
                        >
                          <SegmentedControlItem value="text" label="Text" />
                          <SegmentedControlItem value="hex" label="Hex" />
                        </SegmentedControl>
                        <Switch
                          label="Show all messages"
                          value={all}
                          onChange={setAll}
                          size="sm"
                        />
                        {view === 'text' && (
                          <TextInput
                            label="Highlight characters"
                            isLabelHidden
                            placeholder="Highlight characters"
                            size="sm"
                            hasClear
                            value={mark}
                            onChange={setMark}
                          />
                        )}
                      </HStack>
                      {shown.map((msg, k) => {
                        const bytes = bytesOf(msg.data)
                        return (
                          <VStack key={`${msg.t}-${k}`} gap={1}>
                            <HStack gap={2} vAlign="center" wrap="wrap">
                              <Token
                                size="sm"
                                color={msg.dir === 'out' ? 'orange' : 'blue'}
                                label={
                                  msg.dir === 'out'
                                    ? 'guest sent'
                                    : 'guest received'
                                }
                              />
                              <Text type="supporting">{`${formatNumber(msg.size)} bytes at ${timeshift(msg.t, startOf(s))}`}</Text>
                            </HStack>
                            <StreamText
                              code={
                                view === 'hex'
                                  ? hexDump(bytes)
                                  : printableView(bytes)
                              }
                              mark={view === 'text' ? mark : ''}
                            />
                          </VStack>
                        )
                      })}
                      <Text type="supporting">
                        In the text view, bytes that are not printable show as
                        dots; the hex view has every byte.
                      </Text>
                    </>
                  ) : (
                    <Text type="supporting">
                      This connection carried no payload.
                    </Text>
                  )}
                  {stream.truncated && (
                    <Text type="supporting">
                      The kept stream is cut per direction; the PCAP has the
                      rest.
                    </Text>
                  )}
                </>
              )}
            </VStack>
          </LayoutContent>
        }
      />
    </AppDialog>
  )
}

const SCORE: Partial<Record<string, number>> = {
  persistence: 30,
  evasion: 25,
  privilege: 20,
  'tmp-exec': 15,
  network: 10,
  script: 5,
  discovery: 5,
  permissions: 5,
}

/** Where the host counts per instance its number is the one shown, so the
 * details and the process list agree; "not recorded" is not 0 (APIARY#4399). */
function filesWritten(s: WorkspaceState, proc: ProcRow, seen: number): string {
  if (!s.hello?.perProcessNote || !proc.inst)
    return seen ? formatNumber(seen) : 'none attributed'
  const counted = s.perProcess.get(proc.inst)?.files
  if (counted !== undefined) return formatNumber(counted)
  return s.hello.sources.files.live ? '0' : 'not recorded'
}

export function ProcessDetails({
  proc,
  s,
  onClose,
}: {
  proc: ProcRow | null
  s: WorkspaceState
  onClose: () => void
}) {
  // APIARY#4370: on Windows, what the process did to the registry and the files it wrote count too.
  // APIARY#4399: a pid can be used twice; where the host names the instance,
  // only that instance's rows are its own.
  const ownReg = proc
    ? s.reg.filter((r) =>
        proc.inst
          ? r.inst === proc.inst
          : r.pid === proc.pid && r.boot === proc.boot,
      )
    : []
  const ownFiles = proc
    ? s.files.filter((f) =>
        proc.inst
          ? f.inst === proc.inst
          : f.pid !== null
            ? f.pid === proc.pid && f.boot === proc.boot
            : f.process && f.process.toLowerCase() === proc.exe.toLowerCase(),
      )
    : []
  const hits = proc
    ? [
        ...techniquesOf(proc),
        ...(proc.tooling
          ? []
          : [...registryTechniques(ownReg), ...fileTechniques(ownFiles)]),
      ].filter((h, i, all) => all.findIndex((x) => x.id === h.id) === i)
    : []
  const known = usePageQuery(
    hits.length ? attackTechniquesQuery(hits.map((h) => h.id)) : undefined,
  )
  const validated = useMemo(
    () =>
      hits.flatMap((h) => {
        const t = known?.find((k) => k.id === h.id)
        return t
          ? [
              {
                ...h,
                name: t.name,
                url: t.url,
                tactic: t.tactics[0] ?? 'Other',
              },
            ]
          : []
      }),
    [hits, known],
  )
  if (!proc) return null
  const indicators = indicatorsOf(proc)
  const score = Math.min(
    100,
    indicators.reduce((n, i) => n + (SCORE[i] ?? 0), 0) + validated.length * 10,
  )
  const children = procRows(s).filter((p) => p.ppid === proc.pid)
  const files = ownFiles
  const net = s.gnet.filter((g) => g.pid === proc.pid && g.boot === proc.boot)
  const dns = s.gdns.filter((g) => g.pid === proc.pid && g.boot === proc.boot)
  const sha = sha256Of(proc.hashes)
  const tactics = [...new Set(validated.map((v) => v.tactic))]
  return (
    <AppDialog isOpen onClose={onClose} kind="drawer">
      <Layout
        header={
          <AppDialogHeader
            title="Process details"
            subtitle={`${proc.name} (pid ${proc.pid})`}
            hasDivider={false}
          />
        }
        content={
          <LayoutContent>
            <VStack gap={3}>
              <HStack gap={2} vAlign="center" wrap="wrap">
                <Token
                  size="sm"
                  color={score >= 50 ? 'red' : score >= 20 ? 'orange' : 'green'}
                  label={`Danger ${score} / 100`}
                />
                {indicators.map((i) => (
                  <Token
                    key={i}
                    size="sm"
                    color={INDICATOR_COLOR[i] ?? 'gray'}
                    label={INDICATOR_LABEL[i]}
                  />
                ))}
              </HStack>
              <Text type="supporting">
                The danger score adds up the indicators in this process's own
                command line and the ATT&CK techniques it shows; it is not a
                verdict.
              </Text>
              <MetadataList orientation="vertical">
                <MetadataListItem label="Command line">
                  <Text type="code">{proc.cmd || '—'}</Text>
                </MetadataListItem>
                <MetadataListItem label="Executable">
                  <Text type="code">{proc.exe || '—'}</Text>
                </MetadataListItem>
                {proc.cwd && (
                  <MetadataListItem label="Working directory">
                    {proc.cwd}
                  </MetadataListItem>
                )}
                <MetadataListItem label="Parent">{`pid ${proc.ppid}${s.procs[proc.ppid] ? ` (${s.procs[proc.ppid]?.name ?? ''})` : ''}`}</MetadataListItem>
                <MetadataListItem label="User">
                  {proc.user ||
                    (proc.uid === 0
                      ? 'root (0)'
                      : proc.uid >= 0
                        ? String(proc.uid)
                        : '—')}
                </MetadataListItem>
                {proc.integrity && (
                  <MetadataListItem label="Integrity">
                    {proc.integrity}
                  </MetadataListItem>
                )}
                <MetadataListItem label="Started">{`${timeshift(proc.t, startOf(s))}${proc.exited ? `, exited ${timeshift(proc.exited, startOf(s))}` : ''}`}</MetadataListItem>
                <MetadataListItem label="Children">
                  {children.length
                    ? children.map((c) => `${c.name} (${c.pid})`).join(', ')
                    : 'none'}
                </MetadataListItem>
                <MetadataListItem label="Files written">
                  {filesWritten(s, proc, files.length)}
                </MetadataListItem>
                {proc.parentExe && (
                  <MetadataListItem label="Parent executable">
                    <Text type="code">{proc.parentExe}</Text>
                  </MetadataListItem>
                )}
                {proc.parentCmd && (
                  <MetadataListItem label="Parent command line">
                    <Text type="code">{proc.parentCmd}</Text>
                  </MetadataListItem>
                )}
                {(proc.company || proc.description || proc.originalName) && (
                  <MetadataListItem label="File version info">
                    {[
                      proc.description,
                      proc.company,
                      proc.originalName && `original name ${proc.originalName}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </MetadataListItem>
                )}
                {proc.hashes && (
                  <MetadataListItem label="Hashes">
                    <VStack gap={0}>
                      <Text type="code">{proc.hashes}</Text>
                      {sha && (
                        <ActionLink href={`/payloads/${sha}`}>
                          Open the SHA-256 as a payload
                        </ActionLink>
                      )}
                    </VStack>
                  </MetadataListItem>
                )}
                {ownReg.length > 0 && (
                  <MetadataListItem label="Registry changes">
                    {ownReg
                      .slice(0, 20)
                      .map(
                        (r) =>
                          `${r.op} ${r.key}${r.details ? ` = ${r.details}` : ''}`,
                      )
                      .join('\n')}
                  </MetadataListItem>
                )}
                {net.length > 0 && (
                  <MetadataListItem label="Connections">
                    {net
                      .slice(0, 20)
                      .map(
                        (g) =>
                          `${g.proto} ${g.dst}:${g.dport}${g.dstHost ? ` (${g.dstHost})` : ''}`,
                      )
                      .join(', ')}
                  </MetadataListItem>
                )}
                {dns.length > 0 && (
                  <MetadataListItem label="DNS queries">
                    {[...new Set(dns.map((q) => q.qname))]
                      .slice(0, 20)
                      .join(', ')}
                  </MetadataListItem>
                )}
                <Provenance
                  source={proc.source}
                  boot={proc.boot}
                  tooling={proc.tooling}
                />
              </MetadataList>
              <RawFields raw={proc.raw} source={proc.source} />
              <Text weight="semibold">Behaviour by MITRE ATT&CK technique</Text>
              {validated.length ? (
                tactics.map((tactic) => (
                  <VStack key={tactic} gap={1}>
                    <Text type="supporting">{tactic}</Text>
                    <Table
                      data={validated
                        .filter((v) => v.tactic === tactic)
                        .map((v) => ({ ...v, rowId: v.id }))}
                      idKey="rowId"
                      density="compact"
                      columns={[
                        {
                          key: 'id',
                          header: 'Technique',
                          width: pixel(110),
                          renderCell: (v) => (
                            <ActionLink
                              href={
                                v.url ||
                                `https://attack.mitre.org/techniques/${v.id.replace('.', '/')}/`
                              }
                            >
                              {v.id}
                            </ActionLink>
                          ),
                        },
                        {
                          key: 'name',
                          header: 'Name',
                          width: proportional(1),
                          renderCell: (v) => <Text>{v.name}</Text>,
                        },
                        {
                          key: 'evidence',
                          header: 'Observed',
                          width: proportional(2),
                          renderCell: (v) => (
                            <Text type="code">{v.evidence}</Text>
                          ),
                        },
                      ]}
                    />
                  </VStack>
                ))
              ) : (
                <Text type="supporting">
                  {hits.length && !known
                    ? 'Checking the techniques against the ATT&CK knowledge index…'
                    : 'No technique follows from what this process was seen doing.'}
                </Text>
              )}
              <Text type="supporting">
                Only ids the ATT&CK knowledge index defines are listed, each
                from observed behaviour.
              </Text>
            </VStack>
          </LayoutContent>
        }
      />
    </AppDialog>
  )
}

export function FileDetails({
  file,
  s,
  onClose,
}: {
  file: FileRow | null
  s: WorkspaceState
  onClose: () => void
}) {
  if (!file) return null
  return (
    <AppDialog isOpen onClose={onClose} kind="drawer">
      <Layout
        header={
          <AppDialogHeader
            title="File details"
            subtitle={file.path}
            hasDivider={false}
          />
        }
        content={
          <LayoutContent>
            <MetadataList orientation="vertical">
              <MetadataListItem label="Path">
                <Text type="code">{file.path}</Text>
              </MetadataListItem>
              <MetadataListItem label="Change">{file.op}</MetadataListItem>
              <MetadataListItem label="When">
                {timeshift(file.t, startOf(s))}
              </MetadataListItem>
              <MetadataListItem label="Process">
                {file.process ||
                  'Not attributed (the Linux guest monitor watches the file system, not the writer)'}
              </MetadataListItem>
              <MetadataListItem label="Size">
                {file.size >= 0 ? formatBytes(file.size) : '—'}
              </MetadataListItem>
              <MetadataListItem label="Type">
                {file.magic || '—'}
              </MetadataListItem>
              <MetadataListItem label="SHA-256">
                {file.sha256 ? (
                  <ActionLink href={`/payloads/${file.sha256}`}>
                    {file.sha256}
                  </ActionLink>
                ) : (
                  '—'
                )}
              </MetadataListItem>
              {file.pid !== null && (
                <MetadataListItem label="Process id">
                  {String(file.pid)}
                </MetadataListItem>
              )}
              {file.hashes && (
                <MetadataListItem label="Hashes">
                  <Text type="code">{file.hashes}</Text>
                </MetadataListItem>
              )}
              <Provenance
                source={file.source}
                boot={file.boot}
                tooling={file.tooling}
              />
            </MetadataList>
            <RawFields raw={file.raw} source={file.source} />
          </LayoutContent>
        }
      />
    </AppDialog>
  )
}

/** An alert from a bridge that predates the full record: the fields the feed carried, in EVE's shape. */
function alertFallback(a: AlertRow): Record<string, unknown> {
  const split = (hp: string) => {
    const at = hp.lastIndexOf(':')
    return at > 0
      ? [hp.slice(0, at), Number(hp.slice(at + 1)) || hp.slice(at + 1)]
      : [hp, '']
  }
  const [srcIp, srcPort] = split(a.src)
  const [dstIp, dstPort] = split(a.dst)
  return {
    timestamp: typeof a.t === 'string' ? a.t : '',
    src_ip: srcIp,
    src_port: srcPort,
    dest_ip: dstIp,
    dest_port: dstPort,
    proto: a.proto,
    app_proto: a.app_proto,
    alert: {
      signature: a.signature,
      signature_id: a.sid,
      category: a.category,
      severity: a.severity,
    },
  }
}

const REG_OP: Record<string, string> = {
  set: 'Value set',
  create: 'Key created',
  delete: 'Key deleted',
  delete_value: 'Value deleted',
  rename: 'Renamed',
}

/** APIARY#4370: a registry change, connection, DNS query or other Sysmon event of the Windows guest, every field readable and raw. */
export function EventDetails({
  event,
  s,
  onClose,
}: {
  event: GuestEvent | null
  s: WorkspaceState
  onClose: () => void
}) {
  if (!event) return null
  // APIARY#4369: a Suricata alert opens its whole EVE record.
  if (event.kind === 'alert')
    return (
      <SuricataAlertDialog
        raw={event.row.raw ?? alertFallback(event.row)}
        when={timeshift(event.row.t, startOf(s))}
        onClose={onClose}
      />
    )
  const r = event.row
  const when = timeshift(r.t, startOf(s))
  const title = {
    reg: 'Registry change',
    gsys: 'System event',
    gnet: 'Connection (guest view)',
    gdns: 'DNS query (guest view)',
  }[event.kind]
  const subtitle =
    event.kind === 'reg'
      ? event.row.key
      : event.kind === 'gsys'
        ? event.row.what
        : event.kind === 'gnet'
          ? `${event.row.dst}:${event.row.dport}`
          : event.row.qname
  return (
    <AppDialog isOpen onClose={onClose} kind="drawer">
      <Layout
        header={
          <AppDialogHeader
            title={title}
            subtitle={subtitle}
            hasDivider={false}
          />
        }
        content={
          <LayoutContent>
            <VStack gap={3}>
              <MetadataList orientation="vertical">
                <MetadataListItem label="When">{when}</MetadataListItem>
                <MetadataListItem label="Process">
                  <Text type="code">{`${r.process || '—'}${r.pid !== null ? ` (pid ${r.pid})` : ''}`}</Text>
                </MetadataListItem>
                {event.kind === 'reg' && (
                  <>
                    <MetadataListItem label="Change">
                      {REG_OP[event.row.op] ?? event.row.op}
                    </MetadataListItem>
                    <MetadataListItem label="Key">
                      <Text type="code">{event.row.key}</Text>
                    </MetadataListItem>
                    {event.row.details && (
                      <MetadataListItem label="Value">
                        <Text type="code">{event.row.details}</Text>
                      </MetadataListItem>
                    )}
                    {event.row.newName && (
                      <MetadataListItem label="New name">
                        <Text type="code">{event.row.newName}</Text>
                      </MetadataListItem>
                    )}
                  </>
                )}
                {event.kind === 'gsys' && (
                  <>
                    <MetadataListItem label="Event">
                      {event.row.source === 'cape'
                        ? `${event.row.what} (${event.row.raw.Api || 'CAPE monitor'})`
                        : `${event.row.what} (Sysmon ${event.row.eid})`}
                    </MetadataListItem>
                    {event.row.target && (
                      <MetadataListItem label="Target">
                        <Text type="code">{`${event.row.target}${event.row.targetPid !== null ? ` (pid ${event.row.targetPid})` : ''}`}</Text>
                      </MetadataListItem>
                    )}
                    {event.row.access && (
                      <MetadataListItem label="Access granted">
                        {event.row.access}
                      </MetadataListItem>
                    )}
                    {event.row.signature && (
                      <MetadataListItem label="Signature">{`${event.row.signature}${event.row.signed ? ` (signed: ${event.row.signed})` : ''}`}</MetadataListItem>
                    )}
                  </>
                )}
                {event.kind === 'gnet' && (
                  <>
                    <MetadataListItem label="Direction">
                      {event.row.initiated
                        ? 'Outgoing (the guest connected)'
                        : 'Incoming'}
                    </MetadataListItem>
                    <MetadataListItem label="Flow">
                      <Text type="code">{`${event.row.proto} ${event.row.src}:${event.row.sport} → ${event.row.dst}:${event.row.dport}`}</Text>
                    </MetadataListItem>
                    {event.row.dstHost && (
                      <MetadataListItem label="Host name">
                        {event.row.dstHost}
                      </MetadataListItem>
                    )}
                  </>
                )}
                {event.kind === 'gdns' && (
                  <>
                    <MetadataListItem label="Name">
                      <Text type="code">{event.row.qname}</Text>
                    </MetadataListItem>
                    <MetadataListItem label="Status">
                      {event.row.status === 0
                        ? 'answered'
                        : `status ${event.row.status}`}
                    </MetadataListItem>
                    {event.row.results && (
                      <MetadataListItem label="Results">
                        <Text type="code">{event.row.results}</Text>
                      </MetadataListItem>
                    )}
                  </>
                )}
                <Provenance
                  source={r.source}
                  boot={r.boot}
                  tooling={r.tooling}
                />
              </MetadataList>
              <RawFields raw={r.raw} source={r.source} />
            </VStack>
          </LayoutContent>
        }
      />
    </AppDialog>
  )
}
