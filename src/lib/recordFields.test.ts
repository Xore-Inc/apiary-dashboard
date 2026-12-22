// The field guard (APIARY#4373) and the protocol decoders.
//
// The guard reads every field the live sensor and enricher indices carry
// (src/data/__fixtures__/field-inventory.json, written by APIARY
// scripts/es-field-inventory.py --fixture) and fails when one would not get
// a row on the event and session pages, or when a protocol field that has a
// dedicated decoder loses it. A sensor's new field therefore either shows up
// through the generic formatter or turns this test red. Refresh the fixture
// after a sensor change (see the script's docstring).
import { describe, expect, it } from 'vitest'
import inventory from '#/data/__fixtures__/field-inventory.json'
import {
  decodeField,
  decoderFor,
  flatten,
  genericDecode,
  groupOf,
  labelOf,
  recordFields,
  recordKind,
  sniffBytes,
} from '#/lib/recordFields'
import type { FieldRow } from '#/lib/recordFields'

type Family = { docs: number; fields: Record<string, string> }
const families = (inventory as { families: Record<string, Family> }).families

/** A value of the stored type, for a synthetic record. */
function sample(type: string): unknown {
  const t = type.split('|')[0]
  if (/^(long|integer|int|short|byte|unsigned_long)$/.test(t)) return 7
  if (/^(float|double|half_float|scaled_float)$/.test(t)) return 1.5
  if (/^(bool|boolean)$/.test(t)) return true
  if (t === 'date') return '2026-12-05T10:00:00.000Z'
  if (t === 'ip') return '192.0.2.10'
  if (t === 'array') return []
  if (t === 'object') return {}
  return 'sample-value'
}

/** A record holding one field at its path. */
function recordWith(path: string, value: unknown): Record<string, unknown> {
  const parts = path.split('.')
  const root: Record<string, unknown> = {}
  let node = root
  parts.forEach((part, i) => {
    if (i === parts.length - 1) node[part] = value
    else {
      const child: Record<string, unknown> = {}
      node[part] = child
      node = child
    }
  })
  return root
}

/** The Zeek log, Suricata event type or sensor a family's records carry. */
function familyLog(family: string): Record<string, unknown> {
  const [index, sub] = family.split('/')
  if (index.startsWith('zeek'))
    return { zeek_log: sub, event: { sensor: 'zeek' } }
  if (index.startsWith('suricata'))
    return {
      suricata: { eve: { event_type: sub } },
      event: { sensor: 'suricata' },
    }
  if (index === 'honeypot-v2') return { event: { sensor: sub } }
  return { event: { sensor: index.replace(/-v\d+$/, '') } }
}

const rowsOf = (record: Record<string, unknown>): FieldRow[] =>
  recordFields(record).flatMap((g) => g.rows)

describe('field guard: every field the live indices carry gets a row', () => {
  const entries = Object.entries(families)

  it('covers every event index family', () => {
    // A family the backend's event reads cover (es.rs EVENT_INDICES) must be in the fixture.
    for (const prefix of [
      'honeypot-v2/',
      'suricata-v2/',
      'zeek-v1/',
      'zeek-proxy-v1/',
      'portbridge-v2',
      'huginn-v1',
      'traefik-v1',
    ]) {
      expect(
        entries.some(([name]) => name.startsWith(prefix)),
        prefix,
      ).toBe(true)
    }
    expect(
      entries.reduce((n, [, f]) => n + Object.keys(f.fields).length, 0),
    ).toBeGreaterThan(5000)
  })

  for (const [family, { fields }] of entries) {
    it(`${family}: ${Object.keys(fields).length} fields each render`, () => {
      const missing: string[] = []
      const blank: string[] = []
      for (const [field, type] of Object.entries(fields)) {
        const record = {
          ...familyLog(family),
          ...recordWith(field, sample(type)),
        }
        // The context fields merge with the field's own object when they share a parent.
        if (field.startsWith('event.'))
          Object.assign(record, recordWith(field, sample(type)))
        const rows = rowsOf(record)
        const row = rows.find((r) => r.field === field)
        if (!row) missing.push(field)
        else if (!row.decoded.text.trim() || !row.label.trim())
          blank.push(field)
      }
      expect(missing, `fields with no row on the event page`).toEqual([])
      expect(blank, `fields whose row has no label or value`).toEqual([])
    })
  }
})

describe('field guard: protocol fields keep their dedicated decoder', () => {
  // [field, which families (by name) must decode it]
  const REQUIRED: Array<[string, RegExp]> = [
    ['zeek.func', /modbus/],
    ['zeek.exception', /\/modbus$/],
    ['zeek.matched', /modbus_detailed/],
    ['zeek.unit', /modbus/],
    ['zeek.tid', /modbus/],
    ['zeek.mei_type', /modbus/],
    ['zeek.fc_request', /\/dnp3$/],
    ['zeek.function_code', /s7comm$|dnp3_objects/],
    ['zeek.rosctr_code', /s7comm$/],
    ['zeek.pdu_code', /cotp/],
    ['zeek.type_id', /iec104_asdu/],
    ['zeek.cot', /iec104_asdu/],
    ['zeek.u_function', /\/iec104$/],
    ['zeek.format', /\/iec104$/],
    ['zeek.pdu_type', /\/bacnet$/],
    ['zeek.pdu_service', /bacnet/],
    ['zeek.bvlc_function', /\/bacnet$/],
    ['zeek.enip_command_code', /enip/],
    ['zeek.conn_state', /\/conn$/],
    ['zeek.history', /\/conn$/],
    ['zeek.ja4t', /\/conn$/],
    ['zeek.cipher', /\/ssl$/],
    ['zeek.version', /\/ssl$/],
    ['zeek.ja4', /\/ssl$/],
    ['zeek.auth_success', /\/ssh$/],
    ['zeek.hassh', /\/ssh$/],
    ['zeek.hasshServer', /\/ssh$/],
    ['zeek.share_type', /smb_mapping/],
    ['zeek.status_code', /\/sip$/],
    ['suricata.eve.alert.severity', /suricata-v2\/alert/],
    ['suricata.eve.alert.action', /suricata-v2\/alert/],
    ['suricata.eve.alert.signature_id', /suricata-v2\/alert/],
    ['honeypot.eventid', /cowrie/],
    ['honeypot.event_type', /conpot/],
    ['honeypot.data_type', /conpot/],
    ['honeypot.app_function', /\/dnp3$/],
    ['honeypot.function', /\/dnp3$/],
    ['honeypot.internal_probe', /honeypot-v2/],
    ['huginn.observation.sig', /huginn/],
    ['apiary.reputation.level', /.*/],
    ['threat.technique.id', /.*/],
    ['vulnerability.id', /.*/],
    ['source.as.asn', /.*/],
  ]

  for (const [field, which] of REQUIRED) {
    it(`${field} is decoded in ${which}`, () => {
      const hits = Object.entries(families).filter(
        ([name, f]) => which.test(name) && field in f.fields,
      )
      expect(
        hits.length,
        `no live family carries ${field}; drop it from REQUIRED or refresh the fixture`,
      ).toBeGreaterThan(0)
      for (const [name] of hits) {
        const { log } = recordKind(familyLog(name))
        expect(decoderFor(field, log)?.name, `${name}: ${field}`).toBeTruthy()
      }
    })
  }
})

const ctxFor = (record: Record<string, unknown>) => ({
  record,
  ...recordKind(record),
  captured: new Set<string>(),
})
const decode = (
  field: string,
  value: unknown,
  record: Record<string, unknown> = {},
) => decodeField(field, value as never, ctxFor(record))

describe('decoders', () => {
  const modbus = { zeek_log: 'modbus_detailed' }
  it('names Modbus functions, exceptions, units and the matched flag (APIARY#4208)', () => {
    expect(decode('zeek.func', 'READ_HOLDING_REGISTERS', modbus).text).toBe(
      'Read Holding Registers',
    )
    expect(decode('zeek.func', 'READ_HOLDING_REGISTERS', modbus).raw).toContain(
      'function 3',
    )
    expect(decode('zeek.func', 'READ_COILS_EXCEPTION', modbus).text).toBe(
      'Exception response to Read Coils',
    )
    expect(decode('zeek.func', 'unknown-128', modbus).text).toBe(
      'Exception response to function 0',
    )
    expect(decode('zeek.func', 'ENCAP_INTERFACE_TRANSPORT', modbus).text).toBe(
      'Encapsulated Interface Transport',
    )
    expect(
      decode('zeek.exception', 'ILLEGAL_DATA_ADDRESS', { zeek_log: 'modbus' })
        .text,
    ).toBe('Illegal Data Address')
    expect(decode('zeek.matched', true, modbus).text).toBe('Yes')
    expect(decode('zeek.matched', false, modbus).note).toMatch(
      /without a matching counterpart/,
    )
    expect(decode('zeek.unit', 0, modbus).note).toMatch(/broadcast/)
  })

  it('names DNP3, S7, COTP, IEC 104, BACnet and ENIP codes', () => {
    expect(
      decode('zeek.fc_request', 'DELAY_MEASURE', { zeek_log: 'dnp3' }).text,
    ).toBe('Delay Measurement')
    expect(
      decode('honeypot.app_function', 'direct_operate', {
        event: { sensor: 'dnp3' },
      }).text,
    ).toBe('Direct Operate')
    expect(
      decode('honeypot.function', 'request_link_status', {
        event: { sensor: 'dnp3' },
      }).text,
    ).toBe('Request Link Status')
    expect(decode('zeek.rosctr_code', 7, { zeek_log: 's7comm' }).text).toBe(
      'User-Data',
    )
    expect(
      decode('zeek.function_code', '0xf0', {
        zeek_log: 's7comm',
        zeek: { rosctr_code: 1 },
      }).text,
    ).toBe('Setup Communication')
    expect(
      decode('zeek.function_code', '0x44', {
        zeek_log: 's7comm',
        zeek: { rosctr_code: 7 },
      }).text,
    ).toBe('Request: CPU functions')
    expect(decode('zeek.pdu_code', '0x0f', { zeek_log: 'cotp' }).text).toBe(
      'Data (DT)',
    )
    expect(decode('zeek.type_id', 13, { zeek_log: 'iec104_asdu' }).note).toBe(
      'measured value, short floating point',
    )
    expect(
      decode('zeek.type_id', 100, { zeek_log: 'iec104_asdu' }).note,
    ).toMatch(/general interrogation/)
    expect(decode('zeek.cot', 20, { zeek_log: 'iec104_asdu' }).text).toBe(
      'Interrogated by station interrogation',
    )
    expect(decode('zeek.cot', 0x47, { zeek_log: 'iec104_asdu' }).text).toBe(
      'Activation confirmation (negative confirmation)',
    )
    expect(
      decode('zeek.u_function', 'STARTDT_ACT', { zeek_log: 'iec104' }).text,
    ).toMatch(/Start data transfer/)
    expect(
      decode('zeek.pdu_service', 'read-property-multiple-request', {
        zeek_log: 'bacnet',
      }).text,
    ).toBe('Read Property Multiple (request)')
    expect(
      decode('zeek.pdu_service', 'who_is', { zeek_log: 'bacnet' }).note,
    ).toMatch(/discovery/)
    expect(
      decode('zeek.instance_number', 4194303, { zeek_log: 'bacnet_property' })
        .text,
    ).toBe('4194303 (any device)')
    expect(
      decode('zeek.enip_command_code', '0x63', { zeek_log: 'enip' }).text,
    ).toBe('List Identity')
  })

  it('explains Zeek connection state and history', () => {
    expect(decode('zeek.conn_state', 'S0', { zeek_log: 'conn' }).text).toBe(
      'Connection attempt seen, no reply',
    )
    expect(decode('zeek.history', 'ShAdDaFf', { zeek_log: 'conn' }).text).toBe(
      'originator SYN → responder SYN-ACK → originator ACK → responder data → originator data → responder ACK → originator FIN → responder FIN',
    )
    expect(decode('zeek.duration', 0.5, { zeek_log: 'conn' }).text).toBe(
      '500 ms',
    )
  })

  it('decodes fingerprints', () => {
    expect(
      decode('zeek.ja4t', '64240_2-4-8-1-3_1460_7', { zeek_log: 'conn' }).note,
    ).toMatch(
      /window 64240, options MSS, SACK permitted, timestamps, NOP, window scale, MSS 1460, window scale 7/,
    )
    expect(
      decode('zeek.ja4', 't13i141000_cbb2034c60b8_e5728521abd4', {
        zeek_log: 'ssl',
      }).note,
    ).toMatch(
      /TCP, TLS 1.3, no domain name.*14 cipher suites, 10 extensions, no ALPN/,
    )
    expect(
      decode(
        'zeek.ja4h',
        'op00nn100000_b1a2b3724a73_000000000000_000000000000',
        { zeek_log: 'http' },
      ).note,
    ).toMatch(/method OP/)
    expect(
      decode(
        'huginn.observation.sig',
        '6:56+8:0:1360:65535,13:mss,sok,ts,nop,ws:flow:0',
        { event: { sensor: 'huginn' } },
      ).note,
    ).toMatch(
      /IPv6; initial TTL 64 \(8 hops away\).*MSS 1360.*window 65535, scale 13.*IPv6 flow label/,
    )
    expect(
      decode('zeek.cipher', 'TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256', {
        zeek_log: 'ssl',
      }).note,
    ).toBe(
      'Key exchange ECDHE, authentication RSA, cipher AES-128-GCM, hash SHA-256',
    )
    expect(decode('zeek.version', 'TLSv12', { zeek_log: 'ssl' }).text).toBe(
      'TLS 1.2',
    )
  })

  // #571: the same digest means another machine on the other side.
  it('tells a client HASSH from a server one', () => {
    const digest = 'ec7378c1a92f5a8dde7e8b7a1ddf33d1'
    const zeek = { hassh: digest, hasshServer: digest }
    const rows = rowsOf({ zeek_log: 'ssh', zeek })
    const row = (field: string) => rows.find((r) => r.field === field)!
    const client = row('zeek.hassh')
    expect(client.label).toBe('HASSH (client)')
    expect(client.decoded.note).toMatch(/SSH client offered/)
    expect(client.decoded.link).toEqual({ kind: 'fingerprint', id: digest })
    const server = row('zeek.hasshServer')
    expect(server.label).toBe('HASSH (server)')
    expect(server.decoded.text).toBe(digest)
    expect(server.decoded.note).toMatch(/not the visitor/)
    expect(server.decoded.note).not.toMatch(/client/i)
    // The lookup knows clients only.
    expect(server.decoded.link).toBeUndefined()
    expect(
      decode('honeypot.hassh', digest, { event: { sensor: 'cowrie' } }).link,
    ).toEqual({ kind: 'fingerprint', id: digest })
  })

  // #574: false, zero and an empty text are what the log says, not gaps.
  it('labels the MQTT fields and keeps false, zero and empty values', () => {
    const rows = rowsOf({
      zeek_log: 'mqtt_publish',
      zeek: { from_client: false, retain: false, payload_len: 0, topic: '' },
    })
    const said = Object.fromEntries(
      rows.map((r) => [r.label, r.decoded.text] as const),
    )
    expect(said).toMatchObject({
      'Sent by the client': 'No',
      'Retain flag': 'No',
      'Message size (bytes)': '0',
      Topic: '(empty text)',
    })
  })

  it('names Suricata, Cowrie, Conpot and reputation values', () => {
    const alert = { suricata: { eve: { event_type: 'alert' } } }
    expect(decode('suricata.eve.alert.severity', 1, alert).text).toBe('High')
    expect(decode('suricata.eve.alert.action', 'allowed', alert).text).toBe(
      'Allowed (detected only)',
    )
    expect(
      decode('honeypot.eventid', 'cowrie.login.failed', {
        event: { sensor: 'cowrie' },
      }).text,
    ).toBe('A login the decoy refused')
    expect(
      decode('honeypot.event_type', 'NEW_CONNECTION', {
        event: { sensor: 'conpot-s7-1200' },
      }).text,
    ).toMatch(/connected/)
    expect(decode('apiary.reputation.level', 'benign').note).toMatch(
      /legitimate/,
    )
    expect(decode('threat.technique.id', 'T1110.001').link).toEqual({
      kind: 'technique',
      id: 'T1110.001',
    })
    expect(decode('vulnerability.id', 'cve-2017-0144').link).toEqual({
      kind: 'cve',
      id: 'CVE-2017-0144',
    })
    expect(decode('zeek.status_code', 404, { zeek_log: 'sip' }).text).toBe(
      '404 Not Found',
    )
  })

  it('shows bytes as hex and text, and says what they are', () => {
    // rdp-honeypot `data`: a base64 TLS ClientHello.
    const rdp = decode(
      'honeypot.data',
      'FgMBAO4BAADqAwMxDp6M15sPuTXeAlf9rGifgWGyB0l6TqXK4ZpfrFao+yB0ybz2K4yK3O1uvs/BS1Usta0UvTCM5M731Hl19udcFgAmzKjMqcAvwDDA',
      { event: { sensor: 'rdp-honeypot' } },
    )
    expect(rdp.bytes?.[0]).toBe(0x16)
    expect(rdp.note).toMatch(/TLS ClientHello/)
    const dnp3 = decode('honeypot.frame_hex', '056405c900000000364c', {
      event: { sensor: 'dnp3' },
    })
    expect(dnp3.bytes).toHaveLength(10)
    expect(dnp3.note).toMatch(/DNP3/)
    expect(
      decode('zeek.sender_context', '0x000063656e737973', { zeek_log: 'enip' })
        .note,
    ).toMatch(/censys/)
    expect(
      sniffBytes(
        new TextEncoder().encode(
          '\u0003\u0000\u0000+&à\u0000\u0000\u0000\u0000\u0000Cookie: mstshash=admin\r\n',
        ),
      ),
    ).toMatch(/mstshash cookie “admin”/)
  })

  it('formats the generic cases: times, lists, long text, JSON, empties', () => {
    expect(genericDecode('zeek.ts', 1796484381.745444).raw).toBe(
      '1796484381.745444',
    )
    expect(
      genericDecode('honeypot.timestamp', '2026-12-05T16:28:11.454650').text,
    ).toMatch(/2026/)
    expect(genericDecode('tags', ['a', 'b']).text).toBe('a, b')
    expect(genericDecode('tags', []).text).toBe('(empty list)')
    expect(genericDecode('honeypot.data', {}).text).toBe('(empty object)')
    expect(
      genericDecode(
        'honeypot.sip_message',
        'OPTIONS sip:x SIP/2.0\r\nVia: y\r\n',
      ).block?.code,
    ).toContain('Via: y')
    expect(genericDecode('message', '{"a":1}').block?.language).toBe('json')
    expect(genericDecode('x', null).text).toBe('null')
  })
})

describe('rows, groups and labels', () => {
  it('flattens nested objects, arrays of objects and Zeek dotted keys', () => {
    const rows = flatten({
      zeek: { 'id.orig_h': '192.0.2.1' },
      threat: {
        enrichments: [{ feed: { name: 'a' } }, { feed: { name: 'b' } }],
      },
      tags: ['x'],
      honeypot: { data: {} },
    })
    expect(rows.map((r) => r.path)).toEqual([
      'zeek.id.orig_h',
      'threat.enrichments[0].feed.name',
      'threat.enrichments[1].feed.name',
      'tags',
      'honeypot.data',
    ])
    expect(rows[1].field).toBe('threat.enrichments.feed.name')
  })

  it('groups and labels fields in plain words', () => {
    expect(groupOf('zeek.func').group).toBe('sensor')
    expect(groupOf('source.geo.city_name').group).toBe('enrichment')
    expect(groupOf('threat.enrichments.feed.name').group).toBe('feeds')
    expect(
      labelOf(
        'threat.enrichments.feed.name',
        'threat.enrichments[1].feed.name',
      ),
    ).toBe('Match 2 › feed › name')
    expect(groupOf('threat.technique.id').group).toBe('attck')
    expect(groupOf('log.file.path').group).toBe('ingest')
    expect(groupOf('something.new').group).toBe('other')
    expect(labelOf('zeek.id.orig_h')).toBe('Originator (client) address')
    expect(labelOf('honeypot.httpRequest.headers.User-Agent')).toBe(
      'HTTP request › headers › User-Agent',
    )
    expect(labelOf('zeek.source_h')).toBe('Sender address')
    expect(labelOf('zeek.destination_p')).toBe('Receiver port')
    expect(labelOf('suricata.eve.flow.pkts_toserver')).toBe(
      'Flow › packets toserver',
    )
  })

  it('renders every leaf of a real-shaped record, Modbus matched included', () => {
    const record = {
      '@timestamp': '2026-12-01T10:50:48.000Z',
      zeek_log: 'modbus_detailed',
      event: { sensor: 'zeek' },
      zeek: {
        uid: 'CoFAuS2rgXXtd0FMUb',
        'id.orig_h': '198.51.100.7',
        'id.orig_p': 49794,
        'id.resp_h': '203.0.113.5',
        'id.resp_p': 502,
        unit: 0,
        func: 'ENCAP_INTERFACE_TRANSPORT',
        tid: 23111,
        matched: true,
        mei_type: 'Read Device Identification',
        ts: 1796484381.745444,
      },
    }
    const rows = rowsOf(record)
    expect(rows.map((r) => r.path).sort()).toEqual(
      flatten(record)
        .map((r) => r.path)
        .sort(),
    )
    expect(rows.find((r) => r.field === 'zeek.matched')?.decoded.by).toBe(
      'modbus.matched',
    )
  })
})
