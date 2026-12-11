import { describe, expect, it } from 'vitest'
import { base64Bytes, eveView, flattenRecord } from './eveRecord'

// A DNS self-test alert as the sandbox's Suricata pass writes it (APIARY#4369).
const alert = {
  timestamp: '2026-12-06T04:06:09.123456+0000',
  flow_id: 1234567,
  event_type: 'alert',
  src_ip: '10.10.10.2',
  src_port: 51234,
  dest_ip: '10.10.10.1',
  dest_port: 53,
  proto: 'UDP',
  app_proto: 'dns',
  community_id: '1:abc=',
  direction: 'to_server',
  alert: {
    action: 'allowed',
    gid: 1,
    signature_id: 9436901,
    rev: 1,
    signature:
      'APIARY sandbox IDS self-test: DNS query for the decoy test domain',
    category: 'Misc activity',
    severity: 3,
    metadata: { apiary_issue: ['4369'], created_at: ['2026_12_06'] },
  },
  dns: {
    type: 'request',
    id: 101,
    queries: [{ rrname: 'apiary-ids-selftest.example.com', rrtype: 'A' }],
  },
  flow: {
    pkts_toserver: 1,
    pkts_toclient: 0,
    bytes_toserver: 89,
    bytes_toclient: 0,
    start: '2026-12-06T04:06:09.123456+0000',
  },
  payload: 'AGUBAAABAAAAAAAA',
  payload_printable: '.e..........',
  packet: 'UlQAAAAB',
}

describe('eveView', () => {
  it('names the rule, the flow and the severity', () => {
    const v = eveView(alert)
    expect(v).toMatchObject({
      signature: alert.alert.signature,
      sid: 9436901,
      gid: 1,
      rev: 1,
      severity: 3,
      level: 'low',
      action: 'allowed',
      proto: 'UDP',
      src: '10.10.10.2:51234',
      dst: '10.10.10.1:53',
      appProto: 'dns',
      communityId: '1:abc=',
      flowId: '1234567',
    })
  })

  it('keeps the rule metadata and every app-layer section, the flow counters included', () => {
    const v = eveView(alert)
    expect(v.metadata).toEqual([
      { name: 'apiary_issue', value: '4369' },
      { name: 'created_at', value: '2026_12_06' },
    ])
    expect(v.sections.map((s) => s.name)).toEqual(['dns', 'flow'])
    expect(v.sections[0].rows).toContainEqual({
      name: 'queries[0].rrname',
      value: 'apiary-ids-selftest.example.com',
    })
  })

  it('decodes the payload and the packet from base64', () => {
    const v = eveView(alert)
    expect(Array.from(v.payload ?? [])).toEqual([
      0x00, 0x65, 0x01, 0x00, 0x00, 0x01, 0, 0, 0, 0, 0, 0,
    ])
    expect(v.packet?.length).toBe(6)
    expect(base64Bytes('not base64!')).toBeNull()
  })

  it('lists every leaf of the record, nothing left out', () => {
    const v = eveView(alert)
    const names = v.fields.map((f) => f.name)
    for (const name of [
      'timestamp',
      'alert.signature_id',
      'alert.metadata.apiary_issue',
      'dns.queries[0].rrtype',
      'flow.bytes_toserver',
      'payload_printable',
      'packet',
    ])
      expect(names).toContain(name)
  })

  it('names the fields a record dropped for size', () => {
    expect(
      eveView({ ...alert, _dropped: ['packet', 'payload'] }).dropped,
    ).toEqual(['packet', 'payload'])
  })
})

describe('flattenRecord', () => {
  it('joins arrays of scalars and indexes arrays of objects', () => {
    expect(
      flattenRecord({ a: [1, 'x'], b: [{ c: true }], d: null, e: {} }),
    ).toEqual([
      { name: 'a', value: '1, x' },
      { name: 'b[0].c', value: 'true' },
      { name: 'd', value: 'null' },
      { name: 'e', value: '{}' },
    ])
  })
})
