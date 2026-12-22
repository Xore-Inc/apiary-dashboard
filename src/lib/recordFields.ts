// Every field of a stored record, in plain words (APIARY#4373). The event and
// session pages hand the document exactly as stored to `recordFields`, which
// returns one row per leaf field, grouped, labelled and decoded: protocol
// codes become names, bytes become hex and text, times become local times,
// flags are explained. A field nobody wrote a decoder for still gets a row
// from the generic formatter, so a sensor's new field is never invisible.
//
// The field guard (recordFields.test.ts) runs this over every field the live
// indices carry (src/data/__fixtures__/field-inventory.json, written by
// APIARY scripts/es-field-inventory.py) and fails when one has no row.
import { capturedBytesOf, decodeBase64 } from '#/lib/capturedBytes'
import type { EntityKind } from '#/lib/entities'
import { formatAbsoluteDateTime } from '#/lib/format'
import {
  BACNET_BVLC,
  BACNET_PDU_TYPES,
  BACNET_SERVICES,
  CONPOT_DATA_TYPES,
  CONPOT_EVENTS,
  COTP_PDUS,
  COWRIE_EVENTS,
  DNP3_FUNCTIONS,
  DNP3_LINK_FUNCTIONS,
  DNS_FLAGS,
  DNS_RCODES,
  DNS_TYPES,
  ENIP_COMMANDS,
  HTTP_STATUS,
  IEC104_COT,
  IEC104_FORMATS,
  IEC104_TYPES,
  IEC104_U_FUNCTIONS,
  JA4_TLS,
  MODBUS_DEVICE_ID_CODES,
  MODBUS_DEVICE_OBJECTS,
  MODBUS_EXCEPTION_NAMES,
  MODBUS_EXCEPTIONS,
  MODBUS_FUNCTIONS,
  MODBUS_ZEEK_NAMES,
  P0F_QUIRKS,
  REPUTATION_LEVELS,
  S7_FUNCTIONS,
  S7_ROSCTR,
  S7_SZL,
  S7_USERDATA_GROUPS,
  SURICATA_SEVERITY,
  TCP_OPTIONS,
  TLS_VERSIONS,
  ZEEK_CONN_STATES,
  ZEEK_HISTORY,
} from '#/lib/fieldCodes'
import type { CodeName } from '#/lib/fieldCodes'

// ---- Rows -----------------------------------------------------------------

/** A leaf value as stored. Arrays of scalars stay one row. */
export type Scalar = string | number | boolean | null
export type LeafValue = Scalar | Scalar[] | Record<string, never> | []

/** What a field's value says, in plain words. */
export type Decoded = {
  /** The value as an operator reads it. */
  text: string
  /** The stored value, when `text` is a translation of it. */
  raw?: string
  /** What the value means, when the name alone does not say it. */
  note?: string
  /** A page the value opens. */
  link?: { kind: EntityKind; id: string }
  /** Binary content: shown as a hex dump and as printable text. */
  bytes?: Uint8Array
  /** A long or structured value: shown in a scrollable block. */
  block?: { code: string; language: 'json' | 'text' }
  /** Machine-produced evidence (hashes, banners, paths): set as code. */
  code?: boolean
  /** Where the page shows these bytes in full already. */
  shownIn?: string
  /** Which decoder made this, for the guard and the tests. */
  by: string
}

export type FieldRow = {
  /** The path with array positions, unique within the record: `threat.enrichments[1].feed.name`. */
  path: string
  /** The field's name as the mapping knows it (no positions): `threat.enrichments.feed.name`. */
  field: string
  label: string
  value: LeafValue
  decoded: Decoded
}

export type FieldGroup = { id: GroupId; title: string; rows: FieldRow[] }

type Ctx = {
  record: Record<string, unknown>
  /** The Zeek log, Suricata event type, or sensor that wrote the record. */
  log: string
  sensor: string
  /** Paths the Captured bytes block renders in full. */
  captured: Set<string>
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
const isScalar = (value: unknown): value is Scalar =>
  value === null || ['string', 'number', 'boolean'].includes(typeof value)

/** Every leaf of a document. Objects nest by `.`, array items by `[i]`;
 * an array of scalars is one leaf, and an empty object or array is a leaf
 * too (an empty `honeypot.data` is a fact about the record). */
export function flatten(
  record: Record<string, unknown>,
): Array<{ path: string; field: string; value: LeafValue }> {
  const out: Array<{ path: string; field: string; value: LeafValue }> = []
  const walk = (node: unknown, path: string, field: string) => {
    if (Array.isArray(node)) {
      if (node.length === 0 || node.every(isScalar)) {
        out.push({ path, field, value: node as Scalar[] })
        return
      }
      node.forEach((item, i) => walk(item, `${path}[${i}]`, field))
      return
    }
    if (isObject(node)) {
      const keys = Object.keys(node)
      if (keys.length === 0 && path) {
        out.push({ path, field, value: {} })
        return
      }
      for (const key of keys)
        walk(
          node[key],
          path ? `${path}.${key}` : key,
          field ? `${field}.${key}` : key,
        )
      return
    }
    if (path)
      out.push({
        path,
        field,
        value: node === undefined ? null : (node as Scalar),
      })
  }
  walk(record, '', '')
  return out
}

// ---- Groups ---------------------------------------------------------------

export type GroupId =
  | 'sensor'
  | 'connection'
  | 'enrichment'
  | 'feeds'
  | 'attck'
  | 'ingest'
  | 'other'

export const GROUP_TITLES: Record<GroupId, string> = {
  sensor: 'What the sensor recorded',
  connection: 'Connection',
  enrichment: 'Enrichment and reputation',
  feeds: 'Threat feed matches',
  attck: 'ATT&CK and CVE',
  ingest: 'Ingest and pipeline',
  other: 'Other fields',
}

/** Prefixes in order; the first that matches names the group and is left
 * out of the label (the group heading says it). */
const GROUPS: Array<{ prefix: string; group: GroupId; strip?: boolean }> = [
  { prefix: 'source.geo.', group: 'enrichment' },
  { prefix: 'destination.geo.', group: 'enrichment' },
  { prefix: 'source.as.', group: 'enrichment' },
  { prefix: 'apiary.reputation.', group: 'enrichment', strip: true },
  { prefix: 'threat.enrichments.', group: 'feeds' },
  { prefix: 'threat.', group: 'attck' },
  { prefix: 'vulnerability.', group: 'attck' },
  { prefix: 'apiary.enrichment.', group: 'attck', strip: true },
  { prefix: 'honeypot.canonical_attck_techniques', group: 'attck' },
  { prefix: 'honeypot.', group: 'sensor', strip: true },
  { prefix: 'zeek.', group: 'sensor', strip: true },
  { prefix: 'suricata.eve.', group: 'sensor', strip: true },
  { prefix: 'huginn.', group: 'sensor', strip: true },
  { prefix: 'portbridge.', group: 'sensor', strip: true },
  { prefix: 'traefik.', group: 'sensor', strip: true },
  { prefix: 'ot.', group: 'sensor' },
  { prefix: 'http.', group: 'sensor' },
  { prefix: 'url.', group: 'sensor' },
  { prefix: 'user.', group: 'sensor' },
  { prefix: 'user_agent.', group: 'sensor' },
  { prefix: 'process.', group: 'sensor' },
  { prefix: 'file.', group: 'sensor' },
  { prefix: 'fingerprint.', group: 'sensor' },
  { prefix: 'message', group: 'sensor' },
  { prefix: 'held_ms', group: 'sensor' },
  { prefix: 'source.', group: 'connection' },
  { prefix: 'destination.', group: 'connection' },
  { prefix: 'network.', group: 'connection' },
  { prefix: 'session.', group: 'connection' },
  { prefix: '@timestamp', group: 'ingest' },
  { prefix: 'event.', group: 'ingest' },
  { prefix: 'host.', group: 'ingest' },
  { prefix: 'log.', group: 'ingest' },
  { prefix: 'logset', group: 'ingest' },
  { prefix: 'pipeline', group: 'ingest' },
  { prefix: 'tags', group: 'ingest' },
  { prefix: '_zeek_suffix', group: 'ingest' },
  { prefix: 'zeek_log', group: 'ingest' },
  { prefix: 'zeek_kw.', group: 'ingest' },
  { prefix: 'agent.', group: 'ingest' },
  { prefix: 'ecs.', group: 'ingest' },
  { prefix: 'input.', group: 'ingest' },
]

export function groupOf(field: string): { group: GroupId; rest: string } {
  for (const { prefix, group, strip } of GROUPS) {
    if (
      field === prefix ||
      field.startsWith(prefix) ||
      (prefix.endsWith('.') && field === prefix.slice(0, -1))
    ) {
      return {
        group,
        rest:
          strip && field.startsWith(prefix) && prefix.endsWith('.')
            ? field.slice(prefix.length)
            : field,
      }
    }
  }
  return { group: 'other', rest: field }
}

// ---- Labels ---------------------------------------------------------------

/** Whole-field labels where the generic wording would mislead or say nothing. */
const LABELS: Record<string, string> = {
  '@timestamp': 'Indexed at',
  'zeek.ts': 'Zeek time',
  'zeek.uid': 'Zeek connection id',
  'zeek.uids': 'Zeek connection ids',
  'zeek.id.orig_h': 'Originator (client) address',
  'zeek.id.orig_p': 'Originator (client) port',
  'zeek.id.resp_h': 'Responder (server) address',
  'zeek.id.resp_p': 'Responder (server) port',
  'zeek.source_h': 'Sender address',
  'zeek.source_p': 'Sender port',
  'zeek.destination_h': 'Receiver address',
  'zeek.destination_p': 'Receiver port',
  'zeek.is_orig': 'Sent by the originator',
  'zeek.func': 'Function',
  'zeek.tid': 'Transaction id',
  'zeek.unit': 'Unit id',
  'zeek.matched': 'Matched request and response',
  'zeek.fc_request': 'Request function',
  'zeek.fc_reply': 'Reply function',
  'zeek.iin': 'Internal indications',
  'zeek.cot': 'Cause of transmission',
  'zeek.type_id': 'ASDU type',
  'zeek.asdu_addr': 'Common address (station)',
  'zeek.u_function': 'Control function',
  'zeek.rosctr_code': 'Message type code',
  'zeek.rosctr_name': 'Message type',
  'zeek.conn_state': 'Connection state',
  'zeek.history': 'Connection history',
  'zeek.local_orig': 'Originator is local',
  'zeek.local_resp': 'Responder is local',
  'zeek.orig_bytes': 'Bytes from the originator',
  'zeek.resp_bytes': 'Bytes from the responder',
  'zeek.orig_pkts': 'Packets from the originator',
  'zeek.resp_pkts': 'Packets from the responder',
  'zeek.orig_ip_bytes': 'IP bytes from the originator',
  'zeek.resp_ip_bytes': 'IP bytes from the responder',
  'zeek.missed_bytes': 'Bytes missed (capture gaps)',
  'zeek.ip_proto': 'IP protocol number',
  'zeek.AA': 'Authoritative answer',
  'zeek.TC': 'Truncated',
  'zeek.RD': 'Recursion desired',
  'zeek.RA': 'Recursion available',
  'zeek.Z': 'Reserved bit',
  'zeek.TTLs': 'Answer TTLs',
  'zeek.hassh': 'HASSH (client)',
  'zeek.hasshServer': 'HASSH (server)',
  'zeek.hasshAlgorithms': 'HASSH algorithms (client)',
  'zeek.hasshServerAlgorithms': 'HASSH algorithms (server)',
  'zeek.cshka': 'Client host key algorithms',
  'zeek.sshka': 'Server host key algorithms',
  'zeek.ja4': 'JA4 (TLS client)',
  'zeek.ja4s': 'JA4S (TLS server)',
  'zeek.ja4h': 'JA4H (HTTP client)',
  'zeek.ja4t': 'JA4T (TCP client)',
  'zeek.ja4ts': 'JA4TS (TCP server)',
  'zeek.ja4l': 'JA4L (client latency)',
  'zeek.ja4ls': 'JA4LS (server latency)',
  'zeek.ja4ssh': 'JA4SSH (SSH traffic)',
  'zeek.ja4d': 'JA4D (DHCP client)',
  'zeek.mei_type': 'MEI type',
  // MQTT (#574). The event's own line, written by the backend, says what
  // they add up to.
  'zeek.client_id': 'MQTT client id',
  'zeek.connect_status': 'Broker answer',
  'zeek.proto_name': 'Protocol name',
  'zeek.proto_version': 'Protocol version',
  'zeek.from_client': 'Sent by the client',
  'zeek.qos': 'QoS requested',
  'zeek.retain': 'Retain flag',
  'zeek.payload_len': 'Message size (bytes)',
  'zeek.qos_levels': 'QoS requested per topic',
  'zeek.granted_qos_level': 'QoS granted by the broker',
  'zeek.ack': 'Acknowledged by the broker',
  'suricata.eve.alert.signature_id': 'Rule id (SID)',
  'suricata.eve.alert.gid': 'Generator id',
  'suricata.eve.alert.rev': 'Rule revision',
  'suricata.eve.dest_ip': 'Destination address',
  'suricata.eve.dest_port': 'Destination port',
  'suricata.eve.src_ip': 'Source address',
  'suricata.eve.src_port': 'Source port',
  'suricata.eve.in_iface': 'Capture interface',
  'suricata.eve.pkt_src': 'Packet source',
  'suricata.eve.tx_id': 'Transaction id',
  'suricata.eve.ip_v': 'IP version',
  'honeypot.src_ip': 'Source address',
  'honeypot.src_port': 'Source port',
  'honeypot.dst_ip': 'Destination address',
  'honeypot.dst_port': 'Destination port',
  'honeypot.fleet_peer': 'Fleet peer (relay)',
  'honeypot.internal_probe': 'Internal health probe',
  'honeypot.canonical_attck_techniques': 'ATT&CK techniques (pipeline)',
  'source.ip_recovered': 'Source address recovered',
  'network.community_id': 'Community ID',
  'network.community_id_attacker': 'Community ID (attacker side)',
  'network.relay_ip': 'Relay address',
  'network.relay_unresolved': 'Relay not resolved',
  'session.id': 'Session',
  'host.name': 'Shipper host',
  'log.file.path': 'Log file',
  'log.file.inode': 'Log file inode',
  'log.file.device_id': 'Log file device',
  'log.file.fingerprint': 'Log file fingerprint',
  'log.offset': 'Log file offset',
  logset: 'Log set',
  pipeline: 'Ingest pipeline',
  zeek_log: 'Zeek log',
  _zeek_suffix: 'Zeek log suffix',
  'event.sensor': 'Sensor',
  'apiary.reputation.level': 'Reputation',
  'apiary.reputation.count': 'Feeds listing the address',
  'apiary.reputation.sources': 'Reputation feeds',
  'apiary.enrichment.schema': 'Enrichment schema version',
  'apiary.enrichment.attack_version': 'ATT&CK version used',
  'apiary.enrichment.cvelist_version': 'CVE list version used',
  'apiary.enrichment.attck_sources': 'ATT&CK mapping sources',
  'apiary.enrichment.cve_sources': 'CVE mapping sources',
  'event.category': 'Event category',
}

/** Words written as acronyms, units, or with a fixed spelling. */
const WORDS: Record<string, string> = {
  kw: 'keyword copy',
  ip: 'IP',
  ips: 'IPs',
  id: 'id',
  ids: 'ids',
  uid: 'uid',
  uuid: 'UUID',
  url: 'URL',
  uri: 'URI',
  ttl: 'TTL',
  ttls: 'TTLs',
  tcp: 'TCP',
  udp: 'UDP',
  tls: 'TLS',
  ssl: 'SSL',
  ssh: 'SSH',
  http: 'HTTP',
  https: 'HTTPS',
  dns: 'DNS',
  sip: 'SIP',
  smb: 'SMB',
  rdp: 'RDP',
  smtp: 'SMTP',
  ftp: 'FTP',
  asn: 'ASN',
  as: 'AS',
  cve: 'CVE',
  mac: 'MAC',
  mss: 'MSS',
  os: 'OS',
  pdu: 'PDU',
  asdu: 'ASDU',
  mei: 'MEI',
  bvlc: 'BVLC',
  enip: 'ENIP',
  cip: 'CIP',
  szl: 'SZL',
  cotp: 'COTP',
  ntlm: 'NTLM',
  ldap: 'LDAP',
  snmp: 'SNMP',
  ja3: 'JA3',
  ja3s: 'JA3S',
  ja4: 'JA4',
  sni: 'SNI',
  sha1: 'SHA-1',
  sha256: 'SHA-256',
  md5: 'MD5',
  b64: 'base64',
  base64: 'base64',
  hex: 'hex',
  ms: 'ms',
  src: 'source',
  dst: 'destination',
  dest: 'destination',
  orig: 'originator',
  resp: 'responder',
  pkts: 'packets',
  num: 'number',
  addr: 'address',
  func: 'function',
  fc: 'function code',
  cot: 'cause of transmission',
  tid: 'transaction id',
  ts: 'time',
  attck: 'ATT&CK',
  iso: 'ISO',
  utc: 'UTC',
  xff: 'X-Forwarded-For',
  ua: 'user agent',
  kex: 'key exchange',
  alg: 'algorithm',
  algs: 'algorithms',
  cs: 'client→server',
  sc: 'server→client',
  iface: 'interface',
  cn: 'CN',
  san: 'SAN',
  vnc: 'VNC',
  rfb: 'RFB',
  dhcp: 'DHCP',
  ntp: 'NTP',
  mqtt: 'MQTT',
  opcua: 'OPC UA',
  dicom: 'DICOM',
  ae: 'AE',
  ipmi: 'IPMI',
  ot: 'OT',
  ics: 'ICS',
}

const words = (segment: string): string => {
  const index = /^(.*)\[(\d+)\]$/.exec(segment)
  if (index) return `${words(index[1])} ${Number(index[2]) + 1}`
  // Traefik's captured headers: `request_User-Agent`, `downstream_Content-Type`.
  const header = /^(request|downstream|origin)_(.+)$/.exec(segment)
  if (header && /[A-Z-]/.test(header[2]))
    return `${header[1] === 'request' ? 'request' : 'response'} header ${header[2]}`
  // A header name or other sensor-chosen key keeps its own spelling.
  if (/[-]/.test(segment) || /^[A-Z][a-z]+(-[A-Z][a-z]+)+$/.test(segment))
    return segment
  const parts = segment
    .replace(/_h$/, '_host')
    .replace(/_p$/, '_port')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[_\s]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
  return parts
    .map(
      (p) =>
        WORDS[p.toLowerCase()] ??
        (p === p.toUpperCase() && p.length > 1 ? p : p.toLowerCase()),
    )
    .join(' ')
}

const sentence = (text: string) =>
  text ? text[0].toUpperCase() + text.slice(1) : text

/** A field's name in plain words. The group heading already says whose field
 * it is, so `honeypot.` and `zeek.` are left out; nesting reads as ` › `. */
export function labelOf(field: string, path: string = field): string {
  const numbered =
    path !== field
      ? [...path.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]) + 1)
      : []
  if (LABELS[field])
    return LABELS[field] + (numbered.length ? ` (${numbered.join('.')})` : '')
  // A feed match: `threat.enrichments[1].feed.name` reads `Match 2 › feed › name`.
  const feed = /^threat\.enrichments(?:\[(\d+)\])?\.(.+)$/.exec(path)
  if (feed) {
    const n = (feed[1] as string | undefined) ? ` ${Number(feed[1]) + 1}` : ''
    return `Match${n} › ${feed[2].split('.').map(words).join(' › ')}`
  }
  const { rest } = groupOf(field)
  const strip = field.length - rest.length
  const segments = path.slice(strip).split('.')
  const out = segments.map(words)
  return sentence(out.join(' › '))
}

// ---- Value helpers ----------------------------------------------------------

const ISO_TIME =
  /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/
const HEX_STRING = /^(0x)?[0-9a-fA-F]+$/
const LONG_TEXT = 160

/** In the operator's time zone (Settings), with the year: a record can be old. */
const localTime = (date: Date): string =>
  `${formatAbsoluteDateTime(date.toISOString())} ${date.getUTCFullYear()}`

/** A time value as a local time, or undefined when it is not one. */
export function asTime(field: string, value: Scalar): Date | undefined {
  const last = field.split('.').pop() ?? field
  if (typeof value === 'string' && ISO_TIME.test(value.trim())) {
    const d = new Date(
      value
        .trim()
        .replace(' ', 'T')
        .replace(/(\.\d{3})\d+/, '$1') +
        (/(Z|[+-]\d{2}:?\d{2})$/.test(value.trim()) ? '' : 'Z'),
    )
    return Number.isNaN(d.getTime()) ? undefined : d
  }
  // Epoch seconds: Zeek's `ts` and the time fields it writes.
  if (
    typeof value === 'number' &&
    /(^ts$|_time$|^time$|_ts$|^rec_time$|^ref_time$|^org_time$|^xmt_time$)/.test(
      last,
    ) &&
    value > 1e9 &&
    value < 1e10
  ) {
    return new Date(value * 1000)
  }
  if (
    typeof value === 'number' &&
    /(^ts$|_ms_ts$|epoch_ms$)/.test(last) &&
    value > 1e12 &&
    value < 1e13
  )
    return new Date(value)
  return undefined
}

/** Bytes from a hex string (`0a1b…` or `0x0a1b…`), or undefined. */
export function hexBytes(value: string): Uint8Array | undefined {
  const hex = value.startsWith('0x') ? value.slice(2) : value
  if (hex.length < 2 || hex.length % 2 !== 0 || !HEX_STRING.test(hex))
    return undefined
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i += 1)
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

const printableShare = (bytes: Uint8Array) => {
  if (bytes.length === 0) return 1
  let n = 0
  for (const b of bytes)
    if ((b >= 0x20 && b < 0x7f) || b === 0x0a || b === 0x0d || b === 0x09)
      n += 1
  return n / bytes.length
}

const asText = (bytes: Uint8Array) =>
  Array.from(bytes, (b) =>
    b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '.',
  ).join('')

/** What a byte string looks like: the protocol its first bytes announce. */
export function sniffBytes(bytes: Uint8Array): string | undefined {
  const b = bytes
  const text = asText(b.subarray(0, 64))
  if (b.length >= 6 && b[0] === 0x16 && b[1] === 0x03 && b[5] === 0x01)
    return `TLS ClientHello (record version 3.${b[2]})`
  if (b.length >= 3 && b[0] === 0x16 && b[1] === 0x03)
    return 'TLS handshake record'
  if (b.length >= 4 && b[0] === 0x03 && b[1] === 0x00) {
    const cookie = /Cookie: mstshash=([^\r\n.]*)/.exec(text)
    return cookie
      ? `RDP connection request (TPKT/X.224), mstshash cookie “${cookie[1]}”`
      : 'TPKT/X.224 (RDP or S7comm transport)'
  }
  if (b.length >= 2 && b[0] === 0x05 && b[1] === 0x64)
    return 'DNP3 link-layer frame (starts 05 64)'
  if (
    b.length >= 4 &&
    b[0] === 0xff &&
    b[1] === 0x53 &&
    b[2] === 0x4d &&
    b[3] === 0x42
  )
    return 'SMB1 message'
  if (
    b.length >= 8 &&
    b[4] === 0xfe &&
    b[5] === 0x53 &&
    b[6] === 0x4d &&
    b[7] === 0x42
  )
    return 'SMB2/3 message'
  if (
    b.length >= 8 &&
    b[4] === 0xff &&
    b[5] === 0x53 &&
    b[6] === 0x4d &&
    b[7] === 0x42
  )
    return 'SMB1 message (NetBIOS session)'
  if (/^SSH-\d/.test(text)) return 'SSH version banner'
  if (
    /^(GET|POST|HEAD|PUT|OPTIONS|DELETE|CONNECT|PATCH) \S+ HTTP\/\d/.test(text)
  )
    return 'HTTP request'
  if (/^HTTP\/\d/.test(text)) return 'HTTP response'
  if (/^RFB \d{3}\.\d{3}/.test(text)) return 'VNC (RFB) version banner'
  if (/^(INVITE|OPTIONS|REGISTER) sip:/.test(text)) return 'SIP request'
  if (b.length >= 2 && b[0] === 0x68 && b.length >= 6)
    return 'possibly an IEC 104 APCI frame (starts 68)'
  if (b.length >= 7 && b[2] === 0x00 && b[3] === 0x00)
    return 'possibly a Modbus/TCP frame (protocol id 0)'
  return undefined
}

const fmtNumber = (n: number) =>
  Number.isInteger(n) ? n.toLocaleString('en-US') : String(n)

/** Counts read with separators; ports, ids, codes and versions never do. */
const COUNT_FIELD =
  /(count|bytes|pkts|packets|len|length|size|total|num_|_num|objects|reports|score|attempts|lines|depth|requests|responses)$/i

const humanBytes = (n: number) => {
  if (n < 1024) return `${fmtNumber(n)} B`
  const units = ['KiB', 'MiB', 'GiB', 'TiB']
  let v = n
  let u = -1
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024
    u += 1
  }
  return `${v.toFixed(v >= 10 ? 0 : 1)} ${units[u]} (${fmtNumber(n)} bytes)`
}

const humanDuration = (ms: number) => {
  if (ms < 1000) return `${ms < 10 ? ms.toFixed(2) : Math.round(ms)} ms`
  const s = ms / 1000
  if (s < 120) return `${s.toFixed(s < 10 ? 2 : 1)} s`
  const m = s / 60
  if (m < 120) return `${m.toFixed(1)} min`
  return `${(m / 60).toFixed(1)} h`
}

const code = (
  table: Record<number, CodeName>,
  n: number,
  unit = 'code',
): Omit<Decoded, 'by'> | undefined => {
  const hit = get(table, n)
  return hit
    ? { text: hit.name, raw: `${unit} ${n}`, note: hit.note }
    : undefined
}

const titleCase = (s: string) =>
  s.toLowerCase().replace(/(^|[\s/-])\w/g, (m) => m.toUpperCase())

// ---- Decoders ---------------------------------------------------------------

type Decoder = {
  name: string
  /** The fields it reads: exact names or patterns over the field name. */
  fields: Array<string | RegExp>
  /** Only for records of these Zeek logs / sensors / event types. */
  logs?: RegExp
  decode: (
    value: Scalar,
    ctx: Ctx,
    field: string,
  ) => Omit<Decoded, 'by'> | undefined
}

const num = (value: Scalar): number | undefined => {
  if (typeof value === 'number') return value
  if (typeof value === 'string' && /^\s*(0x[0-9a-f]+|\d+)\s*$/i.test(value))
    return Number(value.trim())
  return undefined
}

const modbusFunction = (value: Scalar): Omit<Decoded, 'by'> | undefined => {
  const n = num(value)
  if (n !== undefined) {
    if (n >= 0x80) {
      const base = get(MODBUS_FUNCTIONS, n - 0x80)
      return {
        text: `Exception response to ${base ? base.name : `function ${n - 0x80}`}`,
        raw: `function ${n}`,
        note: 'the device refused the request; the exception code says why',
      }
    }
    return (
      code(MODBUS_FUNCTIONS, n, 'function') ?? {
        text: `Unknown function ${n}`,
        raw: String(value),
        note: 'not a function code the Modbus specification defines',
      }
    )
  }
  if (typeof value !== 'string') return undefined
  const unknown = /^unknown-(\d+)$/.exec(value)
  if (unknown) {
    const n2 = Number(unknown[1])
    if (n2 >= 0x80)
      return {
        text: `Exception response to function ${n2 - 0x80}`,
        raw: value,
        note: `function byte ${n2}: the high bit marks an exception response; function ${n2 - 0x80} is not a defined Modbus function`,
      }
    return {
      text: `Unknown function ${n2}`,
      raw: value,
      note:
        n2 === 0
          ? 'function 0 is invalid in Modbus: a scanner or a malformed packet'
          : 'not a function code the Modbus specification defines',
    }
  }
  const exception = value.endsWith('_EXCEPTION')
  const id = get(
    MODBUS_ZEEK_NAMES,
    exception ? value.slice(0, -'_EXCEPTION'.length) : value,
  )
  const hit = id === undefined ? undefined : get(MODBUS_FUNCTIONS, id)
  if (id === undefined || !hit) return undefined
  return exception
    ? {
        text: `Exception response to ${hit.name}`,
        raw: `${value} (function ${id + 0x80})`,
        note: 'the device refused the request; the exception code says why',
      }
    : { text: hit.name, raw: `${value} (function ${id})`, note: hit.note }
}

const yesNo = (
  value: Scalar,
  yes: string,
  no: string,
): Omit<Decoded, 'by'> | undefined =>
  typeof value === 'boolean'
    ? { text: value ? 'Yes' : 'No', note: value ? yes : no }
    : undefined

const TLS_YES: Record<string, string> = {
  'zeek.established': 'the TLS handshake completed',
  'zeek.resumed': 'the client resumed an earlier session',
  'zeek.sni_matches_cert': 'the requested name matches the certificate',
}
const TLS_NO: Record<string, string> = {
  'zeek.established': 'the TLS handshake did not complete',
  'zeek.resumed': 'a full handshake',
  'zeek.sni_matches_cert': 'the requested name does not match the certificate',
}
const SHARE_TYPES: Record<string, string> = {
  DISK: 'Disk share',
  PIPE: 'Named pipe (IPC)',
  PRINT: 'Printer share',
}

export const DECODERS: Decoder[] = [
  // Modbus (Zeek modbus, modbus_detailed, read_device_identification; Conpot)
  {
    name: 'modbus.function',
    fields: ['zeek.func'],
    logs: /modbus/,
    decode: modbusFunction,
  },
  {
    name: 'modbus.exception',
    fields: ['zeek.exception', 'zeek.exception_code'],
    logs: /modbus/,
    decode: (value) => {
      const n =
        num(value) ??
        (typeof value === 'string' ? MODBUS_EXCEPTION_NAMES[value] : undefined)
      if (n === undefined) return undefined
      return (
        code(MODBUS_EXCEPTIONS, n, 'exception') ?? {
          text: `Unknown exception ${n}`,
          raw: String(value),
        }
      )
    },
  },
  {
    name: 'modbus.matched',
    fields: ['zeek.matched'],
    logs: /modbus/,
    decode: (value) =>
      yesNo(
        value,
        'Zeek paired this request with its response (same transaction id) and logged them as one record.',
        'Zeek logged this message without a matching counterpart: a request that got no answer, or an answer to a request it did not see. Some keys have both a matched and an unmatched record (APIARY#4208).',
      ),
  },
  {
    name: 'modbus.unit',
    fields: ['zeek.unit', 'zeek.unit_id'],
    logs: /modbus/,
    decode: (value) => {
      const n = num(value)
      if (n === undefined) return undefined
      if (n === 0)
        return {
          text: '0',
          note: 'unit 0: broadcast on a serial line; on Modbus/TCP the server itself',
        }
      if (n === 255)
        return {
          text: '255',
          note: 'unit 255: "not used" on Modbus/TCP, the server itself',
        }
      return {
        text: String(n),
        note: 'the addressed device behind a gateway (slave id)',
      }
    },
  },
  {
    name: 'modbus.pdu_type',
    fields: [
      'zeek.pdu_type',
      'zeek.request_response',
      'zeek.network_direction',
    ],
    logs: /modbus/,
    decode: (v) =>
      typeof v === 'string'
        ? {
            text: /^REQ/i.test(v)
              ? 'Request'
              : /^RESP/i.test(v)
                ? 'Response'
                : titleCase(v),
            raw: v,
          }
        : undefined,
  },
  {
    name: 'modbus.tid',
    fields: ['zeek.tid'],
    logs: /modbus/,
    decode: (v) =>
      num(v) !== undefined
        ? {
            text: String(v),
            note: 'Modbus/TCP transaction id: pairs a request with its response',
          }
        : undefined,
  },
  {
    name: 'modbus.mei',
    fields: ['zeek.mei_type'],
    logs: /modbus/,
    decode: (v) =>
      typeof v === 'string'
        ? {
            text: titleCase(v.replace(/-/g, ' ')),
            raw: v,
            note: 'MEI type 14 (0x0E): asks for vendor, product and version strings',
          }
        : undefined,
  },
  {
    name: 'modbus.object_id',
    fields: ['zeek.object_id_code'],
    logs: /modbus/,
    decode: (v) => {
      const n = num(v)
      return n !== undefined && MODBUS_DEVICE_OBJECTS[n]
        ? { text: MODBUS_DEVICE_OBJECTS[n], raw: String(v) }
        : undefined
    },
  },
  {
    name: 'modbus.device_id_code',
    fields: ['zeek.device_id_code'],
    logs: /modbus/,
    decode: (v) => {
      const n = num(v)
      return n !== undefined && MODBUS_DEVICE_ID_CODES[n]
        ? { text: MODBUS_DEVICE_ID_CODES[n], raw: `code ${n}` }
        : undefined
    },
  },
  // DNP3 (Zeek dnp3/dnp3_objects; the dnp3 sensor)
  {
    name: 'dnp3.function',
    fields: ['zeek.fc_request', 'zeek.fc_reply', 'honeypot.app_function'],
    logs: /dnp3/,
    decode: (v) => {
      const n = num(v)
      if (n !== undefined) return code(DNP3_FUNCTIONS, n, 'function')
      if (typeof v !== 'string') return undefined
      const key = v.toUpperCase()
      const entry = Object.entries(DNP3_FUNCTIONS).find(
        ([, c]) =>
          c.name.toUpperCase().replace(/[^A-Z]/g, '') ===
            key.replace(/[^A-Z]/g, '') || DNP3_ZEEK[key] === c,
      )
      return entry
        ? {
            text: entry[1].name,
            raw: `${v} (function ${entry[0]})`,
            note: entry[1].note,
          }
        : undefined
    },
  },
  {
    name: 'dnp3.function_code',
    fields: ['zeek.function_code'],
    logs: /dnp3/,
    decode: (v) =>
      typeof v === 'string' && get(DNP3_ZEEK, v.toUpperCase())
        ? {
            text: DNP3_ZEEK[v.toUpperCase()].name,
            raw: v,
            note: DNP3_ZEEK[v.toUpperCase()].note,
          }
        : undefined,
  },
  {
    name: 'dnp3.link_function',
    fields: ['honeypot.function'],
    logs: /dnp3/,
    decode: (v) =>
      typeof v === 'string' && get(DNP3_LINK_FUNCTIONS, v)
        ? {
            text: DNP3_LINK_FUNCTIONS[v].name,
            raw: v,
            note: DNP3_LINK_FUNCTIONS[v].note,
          }
        : undefined,
  },
  {
    name: 'dnp3.iin',
    fields: ['zeek.iin'],
    logs: /dnp3/,
    decode: (v) => {
      const n = num(v)
      if (n === undefined) return undefined
      const bits = [
        'all stations',
        'class 1 events',
        'class 2 events',
        'class 3 events',
        'need time',
        'local control',
        'device trouble',
        'device restart',
        'function not supported',
        'object unknown',
        'parameter error',
        'event buffer overflow',
        'already executing',
        'configuration corrupt',
        'reserved',
        'reserved',
      ]
      const set = bits.filter((_, i) => (n >> (i < 8 ? i + 8 : i - 8)) & 1)
      return {
        text: set.length ? set.join(', ') : 'none set',
        raw: `0x${n.toString(16).padStart(4, '0')}`,
        note: 'the outstation’s internal indication flags',
      }
    },
  },
  // S7comm / COTP (Zeek ICSNPP s7comm, cotp)
  {
    name: 's7.rosctr',
    fields: ['zeek.rosctr_code'],
    logs: /s7comm/,
    decode: (v) =>
      num(v) !== undefined ? code(S7_ROSCTR, num(v)!, 'ROSCTR') : undefined,
  },
  {
    name: 's7.function',
    fields: ['zeek.function_code'],
    logs: /s7comm/,
    decode: (v, ctx) => {
      const n = num(v)
      if (n === undefined) return undefined
      const rosctr = num(at(ctx.record, ['zeek', 'rosctr_code']) as Scalar)
      if (rosctr === 7 || (n & 0xf0) === 0x40 || (n & 0xf0) === 0x80) {
        const group = S7_USERDATA_GROUPS[n & 0x0f]
        const dir =
          (n & 0xf0) === 0x40
            ? 'Request'
            : (n & 0xf0) === 0x80
              ? 'Response'
              : 'Push'
        if (group)
          return {
            text: `${dir}: ${group}`,
            raw: String(v),
            note: 'User-Data function group',
          }
      }
      return code(S7_FUNCTIONS, n, 'function')
    },
  },
  {
    name: 's7.szl',
    fields: ['zeek.szl_id'],
    logs: /s7comm/,
    decode: (v) => {
      const n = num(v)
      return n !== undefined
        ? {
            text: S7_SZL[n] ?? `SZL ${String(v)}`,
            raw: String(v),
            note: 'system status list: what the client asked the PLC to describe about itself',
          }
        : undefined
    },
  },
  {
    name: 's7.error',
    fields: ['zeek.error_class', 'zeek.return_code_name'],
    logs: /s7comm/,
    decode: (v) =>
      typeof v === 'string'
        ? {
            text: v,
            note: /no error|success/i.test(v)
              ? 'the PLC accepted the request'
              : 'the PLC refused the request',
          }
        : undefined,
  },
  {
    name: 'cotp.pdu',
    fields: ['zeek.pdu_code'],
    logs: /cotp/,
    decode: (v) => {
      const n = num(v)
      if (n === undefined) return undefined
      // ICSNPP writes the TPDU code as its 4-bit value (DT = 0x0f), the wire byte is its high nibble (0xf0).
      const hit = get(COTP_PDUS, n < 0x10 ? n << 4 : n & 0xf0)
      return hit
        ? { text: hit.name, raw: String(v), note: hit.note }
        : undefined
    },
  },
  // IEC 60870-5-104 (Zeek iec104, iec104_asdu; Conpot)
  {
    name: 'iec104.type',
    fields: ['zeek.type_id'],
    logs: /iec104/,
    decode: (v) =>
      num(v) !== undefined
        ? (code(IEC104_TYPES, num(v)!, 'type') ?? {
            text: `Type ${String(v)}`,
            note: 'not a standard type id (private range or malformed)',
          })
        : undefined,
  },
  {
    name: 'iec104.cot',
    fields: ['zeek.cot'],
    logs: /iec104/,
    decode: (v) => {
      const n = num(v)
      if (n === undefined) return undefined
      // Bit 6 is the P/N (negative confirm) flag, bit 7 the test flag.
      const base = n & 0x3f
      const flags = [
        n & 0x40 ? 'negative confirmation' : '',
        n & 0x80 ? 'test' : '',
      ].filter(Boolean)
      const name = IEC104_COT[base] ?? `cause ${base}`
      return {
        text: sentence(name) + (flags.length ? ` (${flags.join(', ')})` : ''),
        raw: `cause ${n}`,
      }
    },
  },
  {
    name: 'iec104.u_function',
    fields: ['zeek.u_function'],
    logs: /iec104/,
    decode: (v) =>
      typeof v === 'string' && IEC104_U_FUNCTIONS[v]
        ? { text: IEC104_U_FUNCTIONS[v], raw: v }
        : undefined,
  },
  {
    name: 'iec104.format',
    fields: ['zeek.format'],
    logs: /iec104/,
    decode: (v) =>
      typeof v === 'string' && IEC104_FORMATS[v]
        ? { text: IEC104_FORMATS[v], raw: v }
        : undefined,
  },
  // BACnet / EtherNet-IP
  {
    name: 'bacnet.pdu_type',
    fields: ['zeek.pdu_type'],
    logs: /bacnet/,
    decode: (v) =>
      typeof v === 'string' && BACNET_PDU_TYPES[v]
        ? { text: BACNET_PDU_TYPES[v], raw: v }
        : undefined,
  },
  {
    name: 'bacnet.service',
    fields: ['zeek.pdu_service'],
    logs: /bacnet/,
    decode: (v) => {
      if (typeof v !== 'string') return undefined
      const role = /-(request|ack)$/.exec(v)?.[1]
      const base = v.replace(/_/g, '-').replace(/-(request|ack)$/, '')
      return {
        text:
          titleCase(base.replace(/-/g, ' ')) +
          (role ? ` (${role === 'ack' ? 'answer' : 'request'})` : ''),
        raw: v,
        note: BACNET_SERVICES[base],
      }
    },
  },
  {
    name: 'bacnet.bvlc',
    fields: ['zeek.bvlc_function'],
    logs: /bacnet/,
    decode: (v) =>
      typeof v === 'string'
        ? { text: BACNET_BVLC[v] ?? v.replace(/_/g, ' '), raw: v }
        : undefined,
  },
  {
    name: 'bacnet.instance',
    fields: ['zeek.instance_number'],
    logs: /bacnet/,
    decode: (v) =>
      num(v) === 4194303
        ? {
            text: '4194303 (any device)',
            raw: String(v),
            note: 'the wildcard device instance: the client does not know the device yet',
          }
        : undefined,
  },
  {
    name: 'enip.command',
    fields: ['zeek.enip_command_code'],
    logs: /enip/,
    decode: (v) => {
      const n = num(v)
      return n !== undefined ? code(ENIP_COMMANDS, n, 'command') : undefined
    },
  },
  {
    name: 'enip.command_name',
    fields: ['zeek.enip_command'],
    logs: /enip/,
    decode: (v) => {
      if (typeof v !== 'string') return undefined
      const hit = Object.values(ENIP_COMMANDS).find(
        (c) => c.name.toLowerCase() === v.toLowerCase(),
      )
      return { text: v, note: hit?.note }
    },
  },
  {
    name: 'enip.status',
    fields: ['zeek.enip_status'],
    logs: /enip/,
    decode: (v) =>
      typeof v === 'string' && v.startsWith('Unknown ENIP Status')
        ? {
            text: v,
            note: 'not an EtherNet/IP status code: the client sent something else on the ENIP port (a scanner’s generic probe)',
          }
        : undefined,
  },
  // Conpot / ICS sensors
  {
    name: 'conpot.event',
    fields: ['honeypot.event_type'],
    logs: /conpot/,
    decode: (v) =>
      typeof v === 'string' && CONPOT_EVENTS[v]
        ? { text: CONPOT_EVENTS[v], raw: v }
        : undefined,
  },
  {
    name: 'conpot.data_type',
    fields: ['honeypot.data_type'],
    logs: /conpot/,
    decode: (v) =>
      typeof v === 'string' && CONPOT_DATA_TYPES[v]
        ? { text: CONPOT_DATA_TYPES[v], raw: v }
        : undefined,
  },
  // Zeek connection
  {
    name: 'zeek.conn_state',
    fields: ['zeek.conn_state'],
    decode: (v) =>
      typeof v === 'string' && ZEEK_CONN_STATES[v]
        ? { text: ZEEK_CONN_STATES[v], raw: v }
        : undefined,
  },
  {
    name: 'zeek.history',
    fields: ['zeek.history'],
    decode: (v) => (typeof v === 'string' ? decodeHistory(v) : undefined),
  },
  {
    name: 'zeek.duration',
    fields: ['zeek.duration'],
    decode: (v) =>
      typeof v === 'number'
        ? { text: humanDuration(v * 1000), raw: `${v} s` }
        : undefined,
  },
  {
    name: 'zeek.ip_proto',
    fields: ['zeek.ip_proto'],
    decode: (v) => {
      const n = num(v)
      const names: Record<number, string> = {
        1: 'ICMP',
        6: 'TCP',
        17: 'UDP',
        41: 'IPv6 encapsulation',
        47: 'GRE',
        50: 'ESP',
        58: 'ICMPv6',
        132: 'SCTP',
      }
      return n !== undefined && names[n]
        ? { text: names[n], raw: `protocol ${n}` }
        : undefined
    },
  },
  {
    name: 'zeek.local',
    fields: ['zeek.local_orig', 'zeek.local_resp'],
    decode: (v, _c, f) =>
      yesNo(
        v,
        `the ${f.endsWith('orig') ? 'originator' : 'responder'} address is inside the sensor's own networks`,
        `the ${f.endsWith('orig') ? 'originator' : 'responder'} address is outside the sensor's own networks`,
      ),
  },
  {
    name: 'zeek.is_orig',
    fields: ['zeek.is_orig'],
    decode: (v) =>
      yesNo(
        v,
        'this message came from the originator (the client that opened the connection)',
        'this message came from the responder (the decoy)',
      ),
  },
  {
    name: 'zeek.weird',
    fields: ['zeek.name'],
    logs: /weird/,
    decode: (v) =>
      typeof v === 'string'
        ? {
            text: v.replace(/_/g, ' '),
            raw: v,
            note: 'a protocol anomaly Zeek noticed (malformed, out of order, or unexpected traffic)',
          }
        : undefined,
  },
  {
    name: 'zeek.notice',
    fields: ['zeek.note'],
    logs: /notice/,
    decode: (v) =>
      typeof v === 'string'
        ? { text: v.replace(/::/g, ': ').replace(/_/g, ' '), raw: v }
        : undefined,
  },
  // DNS
  {
    name: 'dns.qtype',
    fields: ['zeek.qtype', 'honeypot.qtype', /^suricata\.eve\.dns\..*rrtype$/],
    decode: (v) => {
      const n = num(v)
      return n !== undefined && DNS_TYPES[n]
        ? { text: DNS_TYPES[n], raw: `type ${n}` }
        : undefined
    },
  },
  {
    name: 'dns.rcode',
    fields: ['zeek.rcode', 'honeypot.rcode'],
    decode: (v) => {
      const n = num(v)
      return n !== undefined ? code(DNS_RCODES, n, 'rcode') : undefined
    },
  },
  {
    name: 'dns.flag',
    fields: [
      'zeek.AA',
      'zeek.TC',
      'zeek.RD',
      'zeek.RA',
      'zeek.Z',
      'honeypot.rd',
    ],
    decode: (v, _c, f) => {
      const flag = f.split('.').pop()!.toUpperCase()
      return typeof v === 'boolean' || typeof v === 'number'
        ? {
            text: v === true || v === 1 ? 'Set' : 'Not set',
            note: DNS_FLAGS[flag],
          }
        : undefined
    },
  },
  // HTTP / SIP
  // HTTP and SIP share the status classes; FTP/SMTP reply codes do not, so `reply_code` is left to the generic formatter.
  {
    name: 'http.status',
    fields: [
      'zeek.status_code',
      'honeypot.status',
      'honeypot.status_code',
      'honeypot.response_code',
      'traefik.DownstreamStatus',
      'traefik.OriginStatus',
      /^suricata\.eve\.http\.status$/,
      /^honeypot\.http(Response|_response)\.(status|status_code)$/,
    ],
    logs: /http|sip|traefik|tanner|galah|beelzebub|honeypot|api|citrix|cisco|sonicwall|hellpot|elasticpot/,
    decode: (v) => {
      const n = num(v)
      if (n === undefined || n < 100 || n > 699) return undefined
      return HTTP_STATUS[n]
        ? { text: `${n} ${HTTP_STATUS[n]}`, raw: String(v) }
        : undefined
    },
  },
  // TLS / SSH / fingerprints
  {
    name: 'tls.version',
    fields: [
      'zeek.version',
      /^suricata\.eve\.tls\.version$/,
      'traefik.TLSVersion',
    ],
    decode: (v, ctx, f) => {
      if (typeof v !== 'string') return undefined
      if (f === 'zeek.version' && !/ssl/.test(ctx.log)) return undefined
      return TLS_VERSIONS[v]
        ? { text: TLS_VERSIONS[v], raw: v }
        : /^\d\.\d$/.test(v) && f.startsWith('traefik')
          ? { text: `TLS ${v}`, raw: v }
          : undefined
    },
  },
  {
    name: 'tls.cipher',
    fields: ['zeek.cipher', 'traefik.TLSCipher', /suricata\.eve\.tls\.cipher/],
    decode: (v) =>
      typeof v === 'string' && /^TLS_/.test(v) ? decodeCipher(v) : undefined,
  },
  {
    name: 'tls.bool',
    fields: ['zeek.established', 'zeek.resumed', 'zeek.sni_matches_cert'],
    logs: /ssl/,
    decode: (v, _c, f) => yesNo(v, TLS_YES[f] ?? '', TLS_NO[f] ?? ''),
  },
  {
    name: 'ssh.auth_success',
    fields: ['zeek.auth_success'],
    logs: /ssh/,
    decode: (v) =>
      yesNo(
        v,
        'Zeek’s heuristic: the client authenticated',
        'Zeek’s heuristic: the client did not authenticate',
      ),
  },
  {
    name: 'ssh.version',
    fields: ['zeek.version'],
    logs: /ssh/,
    decode: (v) =>
      num(v) !== undefined ? { text: `SSH ${v}`, raw: String(v) } : undefined,
  },
  {
    name: 'ssh.direction',
    fields: ['zeek.direction'],
    decode: (v) =>
      typeof v === 'string'
        ? {
            text:
              v === 'INBOUND'
                ? 'Inbound (towards the decoy)'
                : v === 'OUTBOUND'
                  ? 'Outbound (from the decoy)'
                  : v,
            raw: v,
          }
        : undefined,
  },
  {
    name: 'fingerprint.ja4',
    fields: ['zeek.ja4', /suricata\.eve\..*ja4$/],
    decode: (v) => (typeof v === 'string' ? decodeJa4(v) : undefined),
  },
  {
    name: 'fingerprint.ja4s',
    fields: ['zeek.ja4s'],
    decode: (v) => (typeof v === 'string' ? decodeJa4s(v) : undefined),
  },
  {
    name: 'fingerprint.ja4t',
    fields: ['zeek.ja4t', 'zeek.ja4ts', 'zeek_kw.ja4t'],
    decode: (v) => (typeof v === 'string' ? decodeJa4t(v) : undefined),
  },
  {
    name: 'fingerprint.ja4h',
    fields: ['zeek.ja4h'],
    decode: (v) => (typeof v === 'string' ? decodeJa4h(v) : undefined),
  },
  {
    name: 'fingerprint.ja4l',
    fields: ['zeek.ja4l', 'zeek.ja4ls', 'zeek_kw.ja4l', 'zeek_kw.ja4ls'],
    decode: (v) => {
      if (typeof v !== 'string') return undefined
      const [us, ttl] = v.split('_')
      return us && ttl
        ? {
            text: `${(Number(us) / 1000).toFixed(1)} ms one-way latency, TTL ${ttl}`,
            raw: v,
            code: true,
            note: 'JA4L: half the handshake round trip, and the observed TTL (a hint at the hop count and OS)',
          }
        : undefined
    },
  },
  // HASSH hashes each side's own key-exchange offer, so the two directions say
  // something about different machines (#571). The fingerprint lookup indexes
  // the client side only (the sensors' canonical fingerprint): a server's
  // digest stays visible and copyable, without a link that would match nothing
  // or, worse, a visitor.
  {
    name: 'fingerprint.hassh',
    fields: ['zeek.hassh', 'honeypot.hassh'],
    decode: (v) =>
      typeof v === 'string'
        ? {
            text: v,
            code: true,
            note: 'HASSH: MD5 of the key-exchange, cipher, MAC and compression lists the SSH client offered. It describes the client software and its settings, which many machines share; the link finds other clients that offered the same lists',
            link: { kind: 'fingerprint', id: v },
          }
        : undefined,
  },
  {
    name: 'fingerprint.hassh_server',
    fields: ['zeek.hasshServer'],
    decode: (v) =>
      typeof v === 'string'
        ? {
            text: v,
            code: true,
            note: 'HASSH server: MD5 of the key-exchange, cipher, MAC and compression lists the SSH server offered. It describes the software that answered (here usually the decoy), not the visitor',
          }
        : undefined,
  },
  {
    name: 'fingerprint.p0f',
    fields: ['huginn.observation.sig', /huginn\.observation\..*sig$/],
    decode: (v) => (typeof v === 'string' ? decodeP0f(v) : undefined),
  },
  // SMB / RDP / VNC
  {
    name: 'smb.share',
    fields: ['zeek.path'],
    logs: /smb/,
    decode: (v) =>
      typeof v === 'string' && /\\IPC\$$/i.test(v)
        ? {
            text: v,
            code: true,
            note: 'IPC$: the share for named pipes and RPC; connecting to it is the usual first step of SMB enumeration',
          }
        : typeof v === 'string' && /\\ADMIN\$$|\\C\$$/i.test(v)
          ? {
              text: v,
              code: true,
              note: 'an administrative share: needs admin rights; used for lateral movement',
            }
          : undefined,
  },
  {
    name: 'smb.share_type',
    fields: ['zeek.share_type'],
    decode: (v) =>
      typeof v === 'string' ? { text: SHARE_TYPES[v] ?? v, raw: v } : undefined,
  },
  {
    name: 'rdp.cookie',
    fields: ['zeek.cookie'],
    logs: /rdp/,
    decode: (v) =>
      typeof v === 'string'
        ? {
            text: v || '(empty)',
            code: true,
            note: 'the mstshash cookie of the first RDP packet: a name the client claims before any authentication. No password goes with it',
          }
        : undefined,
  },
  {
    name: 'vnc.auth',
    fields: ['zeek.auth'],
    logs: /rfb/,
    decode: (v) =>
      yesNo(
        v,
        'the VNC authentication succeeded',
        'the VNC authentication failed or was not attempted',
      ),
  },
  // Suricata
  {
    name: 'suricata.severity',
    fields: ['suricata.eve.alert.severity'],
    decode: (v) =>
      num(v) !== undefined
        ? code(SURICATA_SEVERITY, num(v)!, 'severity')
        : undefined,
  },
  {
    name: 'suricata.action',
    fields: ['suricata.eve.alert.action'],
    decode: (v) =>
      typeof v === 'string'
        ? {
            text:
              v === 'allowed'
                ? 'Allowed (detected only)'
                : v === 'blocked'
                  ? 'Blocked'
                  : v,
            raw: v,
            note:
              v === 'allowed'
                ? 'Suricata runs as an IDS here: it records the alert and lets the traffic through'
                : undefined,
          }
        : undefined,
  },
  {
    name: 'suricata.signature_id',
    fields: ['suricata.eve.alert.signature_id'],
    decode: (v) =>
      num(v) !== undefined
        ? {
            text: String(v),
            note:
              num(v)! >= 2_200_000 && num(v)! < 2_300_000
                ? 'a Suricata built-in decoder/protocol rule (22xxxxx)'
                : num(v)! >= 2_000_000 && num(v)! < 3_000_000
                  ? 'an Emerging Threats rule'
                  : undefined,
            link: { kind: 'signature', id: String(v) },
          }
        : undefined,
  },
  {
    name: 'suricata.direction',
    fields: ['suricata.eve.direction'],
    decode: (v) =>
      typeof v === 'string'
        ? {
            text:
              v === 'to_server'
                ? 'To the server (the decoy)'
                : v === 'to_client'
                  ? 'To the client (the attacker)'
                  : v,
            raw: v,
          }
        : undefined,
  },
  // Sensors
  {
    name: 'cowrie.eventid',
    fields: ['honeypot.eventid'],
    decode: (v) =>
      typeof v === 'string' && COWRIE_EVENTS[v]
        ? { text: COWRIE_EVENTS[v], raw: v }
        : undefined,
  },
  {
    name: 'honeypot.internal_probe',
    fields: ['honeypot.internal_probe'],
    decode: (v) =>
      yesNo(
        v,
        'an internal health probe from the fleet, not an attacker',
        'traffic from outside the fleet',
      ),
  },
  {
    name: 'honeypot.duration_ms',
    fields: [
      /(^|\.)(held_ms|tarpit_ms|duration_ms|session_time_ms|Duration|OriginDuration|Overhead)$/,
    ],
    decode: (v, _c, f) => {
      const n = num(v)
      if (n === undefined) return undefined
      const ms = /traefik\.(Duration|OriginDuration|Overhead)$/.test(f)
        ? n / 1e6
        : n
      return { text: humanDuration(ms), raw: String(v) }
    },
  },
  {
    name: 'honeypot.bytes',
    fields: [
      /(^|\.)(bytes|orig_bytes|resp_bytes|orig_ip_bytes|resp_ip_bytes|missed_bytes|seen_bytes|total_bytes|overflow_bytes|missing_bytes|tarpit_bytes|req_bytes|BYTES|request_body_len|response_body_len|body_captured_bytes|body_declared_bytes|bytes_toserver|bytes_toclient|DownstreamContentSize|OriginContentSize|RequestContentSize|size|total_size|filesize)$/,
    ],
    decode: (v) => {
      const n = num(v)
      return n !== undefined && n >= 1024
        ? { text: humanBytes(n), raw: String(v) }
        : undefined
    },
  },
  // Enrichment
  {
    name: 'reputation.level',
    fields: ['apiary.reputation.level', 'threat.enrichments.feed.verdict'],
    decode: (v) =>
      typeof v === 'string'
        ? { text: sentence(v), note: REPUTATION_LEVELS[v.toLowerCase()] }
        : undefined,
  },
  {
    name: 'enrichment.asn',
    fields: ['source.as.asn', 'destination.as.asn'],
    decode: (v) =>
      num(v) !== undefined
        ? {
            text: `AS${v}`,
            raw: String(v),
            link: { kind: 'asn', id: `AS${v}` },
          }
        : undefined,
  },
  {
    name: 'enrichment.country',
    fields: ['source.geo.country_iso_code'],
    decode: (v) =>
      typeof v === 'string'
        ? { text: v, link: { kind: 'country', id: v } }
        : undefined,
  },
  {
    name: 'enrichment.matched',
    fields: ['threat.enrichments.matched.field'],
    decode: (v) =>
      typeof v === 'string'
        ? { text: v, code: true, note: 'the record field the feed matched on' }
        : undefined,
  },
  // ATT&CK / CVE
  {
    name: 'attck.technique',
    fields: [
      'threat.technique.id',
      'threat.technique.subtechnique.id',
      'honeypot.canonical_attck_techniques',
      'threat.enrichments.indicator.technique',
    ],
    decode: (v) =>
      typeof v === 'string' && /^T\d{4}(\.\d{3})?$/.test(v)
        ? {
            text: v,
            link: { kind: 'technique', id: v },
            note: 'MITRE ATT&CK technique',
          }
        : undefined,
  },
  {
    name: 'attck.tactic',
    fields: ['threat.tactic.id'],
    decode: (v) =>
      typeof v === 'string' && /^TA\d{4}$/.test(v)
        ? {
            text: v,
            note: 'MITRE ATT&CK tactic (the attacker’s goal at this step)',
          }
        : undefined,
  },
  {
    name: 'cve.id',
    fields: ['vulnerability.id'],
    decode: (v) =>
      typeof v === 'string' && /^CVE-\d{4}-\d{4,}$/i.test(v)
        ? { text: v.toUpperCase(), link: { kind: 'cve', id: v.toUpperCase() } }
        : undefined,
  },
  {
    name: 'enrichment.rejected',
    fields: [
      'apiary.enrichment.rejected_attck',
      'apiary.enrichment.rejected_cve',
    ],
    decode: (v, _c, f) =>
      typeof v === 'string'
        ? {
            text: v,
            code: true,
            note: f.endsWith('cve')
              ? 'a CVE id the sensor claimed that the pipeline rejected: not in the CVE list it loaded'
              : 'a technique id the sensor claimed that the pipeline rejected: not in the ATT&CK version it loaded',
          }
        : undefined,
  },
  // Pipeline
  {
    name: 'network.relay_unresolved',
    fields: ['network.relay_unresolved'],
    decode: (v) =>
      yesNo(
        v,
        'the event came through a relay (portbridge) and the attacker behind it could not be resolved: the source address is the relay',
        'the attacker behind the relay was resolved',
      ),
  },
  {
    name: 'source.ip_recovered',
    fields: ['source.ip_recovered'],
    decode: (v) =>
      yesNo(
        v,
        'the pipeline recovered the attacker address from the relay’s connection log',
        'the source address is the sensor’s own',
      ),
  },
  {
    name: 'event.sensor',
    fields: ['event.sensor'],
    decode: (v) =>
      typeof v === 'string'
        ? { text: v, link: { kind: 'sensor', id: v } }
        : undefined,
  },
  {
    name: 'session.id',
    fields: ['session.id', 'honeypot.session', 'honeypot.session_id'],
    decode: (v) =>
      typeof v === 'string' && v
        ? { text: v, code: true, link: { kind: 'session', id: v } }
        : undefined,
  },
  {
    name: 'source.ip',
    fields: [
      'source.ip',
      'honeypot.src_ip',
      'zeek.id.orig_h',
      'suricata.eve.src_ip',
      'huginn.src_ip',
      'portbridge.src_ip',
    ],
    decode: (v) =>
      typeof v === 'string' && /^[0-9a-f:.]+$/i.test(v) && /[.:]/.test(v)
        ? { text: v, link: { kind: 'source', id: v } }
        : undefined,
  },
]

/** Zeek's DNP3 function names (base/protocols/dnp3/consts.zeek). */
const DNP3_ZEEK: Record<string, CodeName> = Object.fromEntries(
  Object.entries({
    CONFIRM: 0,
    READ: 1,
    WRITE: 2,
    SELECT: 3,
    OPERATE: 4,
    DIRECT_OPERATE: 5,
    DIRECT_OPERATE_NR: 6,
    IMMED_FREEZE: 7,
    IMMED_FREEZE_NR: 8,
    FREEZE_CLEAR: 9,
    FREEZE_CLEAR_NR: 10,
    FREEZE_AT_TIME: 11,
    FREEZE_AT_TIME_NR: 12,
    COLD_RESTART: 13,
    WARM_RESTART: 14,
    INITIALIZE_DATA: 15,
    INITIALIZE_APPL: 16,
    START_APPL: 17,
    STOP_APPL: 18,
    SAVE_CONFIG: 19,
    ENABLE_UNSOLICITED: 20,
    DISABLE_UNSOLICITED: 21,
    ASSIGN_CLASS: 22,
    DELAY_MEASURE: 23,
    RECORD_CURRENT_TIME: 24,
    OPEN_FILE: 25,
    CLOSE_FILE: 26,
    DELETE_FILE: 27,
    GET_FILE_INFO: 28,
    AUTHENTICATE_FILE: 29,
    ABORT_FILE: 30,
    ACTIVATE_CONFIG: 31,
    AUTHENTICATE_REQ: 32,
    AUTHENTICATE_ERR: 33,
    RESPONSE: 129,
    UNSOLICITED_RESPONSE: 130,
    AUTHENTICATE_RESP: 131,
  }).map(([name, n]) => [name, DNP3_FUNCTIONS[n]]),
)

/** A table lookup that admits a miss (the tables are partial). */
const get = <T>(
  table: Record<string | number, T>,
  key: string | number,
): T | undefined => table[key]

const at = (node: unknown, path: string[]): unknown =>
  path.reduce<unknown>(
    (cur, key) => (isObject(cur) ? cur[key] : undefined),
    node,
  )

function decodeHistory(history: string): Omit<Decoded, 'by'> {
  const steps: string[] = []
  for (const ch of history) {
    const lower = ch.toLowerCase()
    const what = ZEEK_HISTORY[lower]
    if (!what) {
      steps.push(ch)
      continue
    }
    if (ch === '^') steps.push('direction flipped')
    else steps.push(`${ch === lower ? 'responder' : 'originator'} ${what}`)
  }
  return {
    text: steps.join(' → '),
    raw: history,
    note: 'upper case: the originator (client); lower case: the responder (decoy). A repeated letter means 10, 100, … such packets.',
  }
}

function decodeCipher(name: string): Omit<Decoded, 'by'> {
  const m = /^TLS_(?:(\w+?)_WITH_)?(\w+)$/.exec(name)
  if (!m) return { text: name, code: true }
  const [, kx, rest] = m
  const parts: string[] = []
  if (kx) {
    const [exchange, ...auth] = kx.split('_')
    parts.push(`key exchange ${exchange}`)
    if (auth.length) parts.push(`authentication ${auth.join(' ')}`)
  } else parts.push('TLS 1.3 suite')
  const mac = /_(SHA\d*|MD5)$/.exec(rest)?.[1]
  const cipher = rest.replace(/_(SHA\d*|MD5)$/, '').replace(/_/g, '-')
  parts.push(`cipher ${cipher}`)
  if (mac) parts.push(`hash ${mac.replace('SHA', 'SHA-').replace(/-$/, '-1')}`)
  return { text: name, code: true, note: sentence(parts.join(', ')) }
}

function decodeJa4(v: string): Omit<Decoded, 'by'> | undefined {
  const m = /^([tqd])(\w\w)([di])(\d\d)(\d\d)(\w\w)_/.exec(v)
  if (!m) return undefined
  const [, proto, ver, sni, ciphers, exts, alpn] = m
  const parts = [
    { t: 'TCP', q: 'QUIC', d: 'DTLS' }[proto]!,
    JA4_TLS[ver] ?? `version ${ver}`,
    sni === 'd'
      ? 'asked for a domain (SNI)'
      : 'no domain name (connected by IP)',
    `${Number(ciphers)} cipher suites`,
    `${Number(exts)} extensions`,
    alpn === '00' ? 'no ALPN' : `ALPN ${alpn}`,
  ]
  return {
    text: v,
    code: true,
    note: `JA4 TLS client fingerprint: ${parts.join(', ')}`,
    link: { kind: 'fingerprint', id: v },
  }
}

function decodeJa4s(v: string): Omit<Decoded, 'by'> | undefined {
  const m = /^([tqd])(\w\w)(\d\d)(\w\w)_([0-9a-f]{4})_/.exec(v)
  if (!m) return undefined
  const [, proto, ver, exts, alpn, cipher] = m
  return {
    text: v,
    code: true,
    note: `JA4S TLS server fingerprint: ${{ t: 'TCP', q: 'QUIC', d: 'DTLS' }[proto]}, ${JA4_TLS[ver] ?? ver}, ${Number(exts)} extensions, ${alpn === '00' ? 'no ALPN' : `ALPN ${alpn}`}, chosen cipher 0x${cipher}`,
  }
}

function decodeJa4t(v: string): Omit<Decoded, 'by'> | undefined {
  const parts = v.split('_')
  if (parts.length < 2 || !parts[0]) return undefined
  const [win, opts, mss, scale] = parts
  const options = opts
    ? opts
        .split('-')
        .map((o) => TCP_OPTIONS[o] ?? `option ${o}`)
        .join(', ')
    : 'none'
  return {
    text: v,
    code: true,
    note: `JA4T TCP fingerprint: window ${win}, options ${options}${mss ? `, MSS ${mss}` : ''}${scale ? `, window scale ${scale}` : ''}. The window, options and MSS together point at the OS and network path.`,
  }
}

function decodeJa4h(v: string): Omit<Decoded, 'by'> | undefined {
  const m = /^(\w\w)(\d\d)([cn])([rn])(\d\d)(\w{4})_/.exec(v)
  if (!m) return undefined
  const [, method, ver, cookie, referer, headers, lang] = m
  const versions: Record<string, string> = {
    '10': 'HTTP/1.0',
    '11': 'HTTP/1.1',
    '20': 'HTTP/2',
    '30': 'HTTP/3',
    '00': 'unknown version',
  }
  return {
    text: v,
    code: true,
    note: `JA4H HTTP client fingerprint: method ${method.toUpperCase()}, ${versions[ver] ?? ver}, ${cookie === 'c' ? 'with' : 'no'} cookie, ${referer === 'r' ? 'with' : 'no'} referer, ${Number(headers)} headers, language ${lang === '0000' ? 'none' : lang}`,
  }
}

function decodeP0f(sig: string): Omit<Decoded, 'by'> | undefined {
  const parts = sig.split(':')
  if (parts.length < 7) return undefined
  const [ver, ttl, olen, mss, win, layout, quirks, pclass] = parts
  const [wsize, scale] = win.split(',')
  const ttlText = ttl.includes('+')
    ? `initial TTL ${Number(ttl.split('+')[0]) + Number(ttl.split('+')[1] === '?' ? 0 : ttl.split('+')[1])} (${ttl.split('+')[1]} hops away)`
    : `TTL ${ttl}`
  const bits = [
    `IPv${ver === '*' ? '4/6' : ver}`,
    ttlText,
    `IP options ${olen} bytes`,
    `MSS ${mss}`,
    `window ${wsize}${scale ? `, scale ${scale}` : ''}`,
    `options ${layout
      .split(',')
      .map((o) => TCP_OPTIONS[o] ?? o)
      .join(', ')}`,
    quirks
      ? `quirks: ${quirks
          .split(',')
          .filter(Boolean)
          .map((q) => P0F_QUIRKS[q] ?? q)
          .join(', ')}`
      : 'no quirks',
    pclass === '0' ? 'no payload' : pclass === '+' ? 'with payload' : '',
  ].filter(Boolean)
  return {
    text: sig,
    code: true,
    note: `p0f TCP signature: ${bits.join('; ')}`,
  }
}

/** The generic formatter: every value gets one, decoder or not. */
export function genericDecode(
  field: string,
  value: LeafValue,
): Omit<Decoded, 'by'> {
  if (Array.isArray(value)) {
    if (value.length === 0) return { text: '(empty list)' }
    const text = value.map((v) => (v === null ? 'null' : String(v))).join(', ')
    return text.length > LONG_TEXT
      ? {
          text: `${value.length} values`,
          block: {
            code: value.map((v) => String(v)).join('\n'),
            language: 'text',
          },
        }
      : { text, code: value.every((v) => typeof v === 'string') }
  }
  if (isObject(value))
    return {
      text: '(empty object)',
      note: 'the sensor wrote this field with nothing in it',
    }
  if (value === null)
    return { text: 'null', note: 'the sensor wrote the field without a value' }
  if (typeof value === 'boolean')
    return { text: value ? 'Yes' : 'No', raw: String(value) }
  const time = asTime(field, value)
  if (time) return { text: localTime(time), raw: String(value) }
  const last = field.split('.').pop() ?? field
  if (typeof value === 'number')
    return {
      text:
        Number.isInteger(value) &&
        Math.abs(value) >= 10_000 &&
        COUNT_FIELD.test(last)
          ? fmtNumber(value)
          : String(value),
    }
  const s = value
  if (s === '')
    return {
      text: '(empty text)',
      note: 'the sensor wrote the field as an empty string',
    }
  // Bytes: a `_hex`/`_b64` field, a long hex run, or base64 that is not text.
  if (
    /(_hex|hex)$/i.test(last) ||
    (/^[0-9a-f]+$/i.test(s) &&
      s.length >= 32 &&
      s.length % 2 === 0 &&
      !/(hash|sha|md5|fingerprint|fuid|uid|id|hassh|ja\d|community|key|serial|digest|checksum|token)/i.test(
        last,
      ))
  ) {
    const bytes = hexBytes(s)
    if (bytes)
      return {
        text: `${fmtNumber(bytes.length)} bytes`,
        bytes,
        note: sniffBytes(bytes),
      }
  }
  if (/^0x[0-9a-f]+$/i.test(s)) {
    const n = s.length <= 10 ? parseInt(s, 16) : undefined
    const bytes = hexBytes(s)
    const share = bytes ? printableShare(bytes.filter((b) => b !== 0)) : 0
    const txt =
      bytes && bytes.length >= 4 && share === 1 && bytes.some((b) => b !== 0)
        ? `, as text “${asText(bytes.filter((b) => b !== 0))}”`
        : ''
    return {
      text: s,
      code: true,
      note:
        n !== undefined
          ? `decimal ${fmtNumber(n)}${txt}`
          : txt
            ? txt.slice(2)
            : undefined,
    }
  }
  if (
    /(_b64|_base64|base64)$/i.test(last) ||
    (s.length >= 24 &&
      /^[A-Za-z0-9+/]+={0,2}$/.test(s) &&
      s.length % 4 === 0 &&
      /[+/=]|[a-z].*[A-Z]|[A-Z].*[a-z]/.test(s))
  ) {
    const bytes = decodeBase64(s)
    if (
      bytes &&
      (/(_b64|_base64|base64)$/i.test(last) || printableShare(bytes) < 0.85)
    )
      return {
        text: `${fmtNumber(bytes.length)} bytes (base64)`,
        bytes,
        note: sniffBytes(bytes),
      }
  }
  const trimmed = s.trim()
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      return {
        text:
          trimmed.length > LONG_TEXT
            ? `JSON, ${fmtNumber(trimmed.length)} characters`
            : trimmed,
        block: {
          code: JSON.stringify(JSON.parse(trimmed), null, 2),
          language: 'json',
        },
        code: true,
      }
    } catch {
      /* not JSON: fall through */
    }
  }
  if (s.length > LONG_TEXT || /[\r\n]/.test(s))
    return {
      text: `${fmtNumber(s.length)} characters`,
      block: { code: s, language: 'text' },
    }
  return { text: s, code: /^[^\s]+$/.test(s) && /[\d._/:-]/.test(s) }
}

const matches = (d: Decoder, field: string) =>
  d.fields.some((f) => (typeof f === 'string' ? f === field : f.test(field)))

/** The decoder that owns a field in this context, if any. */
export function decoderFor(field: string, log: string): Decoder | undefined {
  return DECODERS.find(
    (d) => matches(d, field) && (!d.logs || d.logs.test(log)),
  )
}

/** One field's value in plain words. */
export function decodeField(
  field: string,
  value: LeafValue,
  ctx: Ctx,
): Decoded {
  if (ctx.captured.has(field)) {
    const bytes = typeof value === 'string' ? decodeBase64(value) : undefined
    return {
      text: bytes ? `${fmtNumber(bytes.length)} bytes (base64)` : 'binary',
      shownIn: 'Captured bytes',
      note: 'shown as hex and printable text in Captured bytes on this page; the base64 is in the Raw tab',
      by: 'captured-bytes',
    }
  }
  const values = Array.isArray(value) ? value : [value]
  for (const d of DECODERS) {
    if (!matches(d, field) || (d.logs && !d.logs.test(ctx.log))) continue
    if (Array.isArray(value)) {
      if (value.length === 0) break
      const parts = values.map((v) => d.decode(v as Scalar, ctx, field))
      if (parts.every(Boolean)) {
        const first = parts[0]!
        return {
          text: parts.map((p) => p!.text).join(', '),
          raw: value.join(', '),
          note: parts.length === 1 ? first.note : undefined,
          link: parts.length === 1 ? first.link : undefined,
          code: first.code,
          by: d.name,
        }
      }
      continue
    }
    const out = d.decode(value as Scalar, ctx, field)
    if (out) {
      // A decoder's text still shows the value; keep the generic block or bytes when it brings them.
      return { ...out, by: d.name }
    }
  }
  return { ...genericDecode(field, value), by: 'generic' }
}

/** The log, event type or sensor that wrote a record: what decoders key on. */
export function recordKind(record: Record<string, unknown>): {
  log: string
  sensor: string
} {
  const pick = (...paths: string[][]) =>
    paths.map((p) => at(record, p)).find((v) => typeof v === 'string' && v) as
      | string
      | undefined
  const sensor =
    pick(['event', 'sensor'], ['honeypot', 'sensor'], ['logset']) ?? ''
  const zeekFile = pick(['log', 'file', 'path'])?.match(
    /zeek\/([\w-]+)\.log$/,
  )?.[1]
  const log =
    pick(['zeek_log']) ??
    zeekFile ??
    pick(['suricata', 'eve', 'event_type']) ??
    sensor
  return { log: `${log} ${sensor}`.trim(), sensor }
}

const GROUP_ORDER: GroupId[] = [
  'sensor',
  'connection',
  'enrichment',
  'feeds',
  'attck',
  'ingest',
  'other',
]

/** Every field of a stored record, grouped, labelled and decoded. */
export function recordFields(
  record: Record<string, unknown> | undefined,
): FieldGroup[] {
  if (!record) return []
  const { log, sensor } = recordKind(record)
  const captured = new Set(capturedBytesOf(record).map((c) => c.path))
  const ctx: Ctx = { record, log, sensor, captured }
  const groups = new Map<GroupId, FieldRow[]>()
  for (const { path, field, value } of flatten(record)) {
    const { group } = groupOf(field)
    const row: FieldRow = {
      path,
      field,
      label: labelOf(field, path),
      value,
      decoded: decodeField(field, value, ctx),
    }
    groups.set(group, [...(groups.get(group) ?? []), row])
  }
  // Path order keeps related fields together (id.orig_h by id.orig_p, a feed's fields by each other).
  const byPath = (a: FieldRow, b: FieldRow) =>
    a.path.localeCompare(b.path, 'en', { numeric: true })
  return GROUP_ORDER.filter((id) => groups.has(id)).map((id) => ({
    id,
    title: GROUP_TITLES[id],
    rows: groups.get(id)!.sort(byPath),
  }))
}
