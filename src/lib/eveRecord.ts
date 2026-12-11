// One Suricata alert as the sandbox's IDS pass wrote it (APIARY#4369): the
// run's own Suricata reads the guest capture and keeps every EVE field. This
// turns the record into what the details view shows: the alert and flow facts,
// the rule's metadata, each app-layer section, the payload and packet decoded
// from base64, and every field as a dotted path, nothing left out. Pure: no I/O.

export type EveRecord = Record<string, unknown>
export type FieldRow = { name: string; value: string }

export interface EveView {
  signature: string
  sid: number | null
  gid: number | null
  rev: number | null
  category: string
  /** Suricata's severity: 1 high, 2 medium, 3 low, 4 informational. */
  severity: number
  level: 'high' | 'medium' | 'low' | 'info'
  action: string
  time: string
  proto: string
  src: string
  dst: string
  appProto: string
  communityId: string
  flowId: string
  direction: string
  /** The rule's metadata keywords, one row per key (values joined). */
  metadata: FieldRow[]
  /** dns, http, tls, smb, ... and the flow counters, each as its own rows. */
  sections: Array<{ name: string; rows: FieldRow[] }>
  payload: Uint8Array | null
  packet: Uint8Array | null
  /** Fields Suricata wrote but the record dropped for size (packet, bodies). */
  dropped: string[]
  /** Every leaf of the record, dotted path and value. */
  fields: FieldRow[]
}

const record = (value: unknown): EveRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as EveRecord)
    : {}
const text = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number' || typeof value === 'boolean'
      ? String(value)
      : ''
const int = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

/** The top-level keys that are not an app-layer section of their own. */
const CORE = new Set([
  'timestamp',
  'flow_id',
  'pcap_cnt',
  'event_type',
  'src_ip',
  'src_port',
  'dest_ip',
  'dest_port',
  'proto',
  'pkt_src',
  'ip_v',
  'app_proto',
  'direction',
  'community_id',
  'alert',
  'payload',
  'payload_printable',
  'payload_length',
  'packet',
  'packet_info',
  'stream',
  'tx_id',
  'in_iface',
  'vlan',
  'icmp_type',
  'icmp_code',
  'tx_guessed',
  'verdict',
  'capture_file',
  '_dropped',
  'host',
  'ether',
])

export const LEVEL_OF: Record<number, EveView['level']> = {
  1: 'high',
  2: 'medium',
  3: 'low',
  4: 'info',
}

/** Every leaf as `a.b[0].c = value`; arrays of scalars are one row. */
export function flattenRecord(
  value: unknown,
  prefix = '',
  out: FieldRow[] = [],
): FieldRow[] {
  if (Array.isArray(value)) {
    if (value.every((v) => typeof v !== 'object' || v === null)) {
      out.push({ name: prefix, value: value.map((v) => text(v)).join(', ') })
      return out
    }
    value.forEach((item, i) => flattenRecord(item, `${prefix}[${i}]`, out))
    return out
  }
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value as EveRecord)
    if (!entries.length && prefix) out.push({ name: prefix, value: '{}' })
    for (const [key, child] of entries)
      flattenRecord(child, prefix ? `${prefix}.${key}` : key, out)
    return out
  }
  if (prefix)
    out.push({ name: prefix, value: value === null ? 'null' : text(value) })
  return out
}

/** Base64 to bytes; null when the value is not base64. */
export function base64Bytes(value: unknown): Uint8Array | null {
  if (
    typeof value !== 'string' ||
    !value ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(value)
  )
    return null
  try {
    const binary = atob(value)
    const out = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
    return out
  } catch {
    return null
  }
}

export function eveView(raw: EveRecord): EveView {
  const alert = record(raw.alert)
  const severity = int(alert.severity) ?? 3
  const port = (p: unknown) => (int(p) !== null ? `:${int(p)}` : '')
  const metadata = Object.entries(record(alert.metadata)).map(
    ([name, value]) => ({
      name,
      value: Array.isArray(value)
        ? value.map((v) => text(v)).join(', ')
        : text(value),
    }),
  )
  const sections = Object.entries(raw)
    .filter(
      ([key, value]) =>
        !CORE.has(key) && typeof value === 'object' && value !== null,
    )
    .map(([name, value]) => ({ name, rows: flattenRecord(value) }))
    .filter((s) => s.rows.length > 0)
  return {
    signature: text(alert.signature),
    sid: int(alert.signature_id),
    gid: int(alert.gid),
    rev: int(alert.rev),
    category: text(alert.category),
    severity,
    level: LEVEL_OF[severity] ?? 'low',
    action: text(alert.action),
    time: text(raw.timestamp),
    proto: text(raw.proto),
    src: `${text(raw.src_ip)}${port(raw.src_port)}`,
    dst: `${text(raw.dest_ip)}${port(raw.dest_port)}`,
    appProto: text(raw.app_proto),
    communityId: text(raw.community_id),
    flowId: text(raw.flow_id),
    direction: text(raw.direction),
    metadata,
    sections,
    payload: base64Bytes(raw.payload),
    packet: base64Bytes(raw.packet),
    dropped: Array.isArray(raw._dropped)
      ? raw._dropped.map((d) => text(d))
      : [],
    fields: flattenRecord(raw),
  }
}
