import { describe, expect, it } from 'vitest'
import {
  ReplayCursor,
  countUntil,
  markersOf,
  parseRecorded,
  stateAt,
} from './replay'

const feed = [
  JSON.stringify({
    k: 'hello',
    run: 'run_x',
    route: 'windows-sandbox',
    recorded: true,
    published_at: 100,
    first_event: 100.5,
    last_event: 130,
    sources: {},
  }),
  JSON.stringify({
    k: 'proc',
    t: 110,
    pid: 7,
    ppid: 1,
    name: 'cmd.exe',
    cmd: 'cmd /c whoami',
  }),
  JSON.stringify({
    k: 'conn',
    t: 100.5,
    conn: 'tcp-00000000000001',
    proto: 'tcp',
    client: '10.0.0.2:1',
    server: '192.0.2.4:443',
    server_ip: '192.0.2.4',
    server_port: 443,
    cc: 'DE',
  }),
  '{cut',
  JSON.stringify({
    k: 'alert',
    t: '1970-01-01T00:02:00Z',
    signature: 'ET test',
    severity: 1,
    level: 'high',
    src: '10.0.0.2:1',
    dst: '192.0.2.4:443',
  }),
  JSON.stringify({
    k: 'http',
    t: 125,
    id: 'mitm-1',
    source: 'mitm',
    method: 'GET',
    url: 'https://a.example/',
    content_type: 'text/html',
    req_headers: [],
  }),
  JSON.stringify({ k: 'end', t: 130, reason: 'recorded run' }),
].join('\n')

describe('recorded replay', () => {
  it('parses, orders by time and counts what was cut', () => {
    const rec = parseRecorded(feed)
    expect(rec.events.map((e) => e.k)).toEqual([
      'conn',
      'proc',
      'alert',
      'http',
    ])
    expect(rec.skipped).toBe(1)
    expect([rec.first, rec.last]).toEqual([100.5, 130])
    expect(countUntil(rec, 110)).toBe(2)
  })

  it('shows at each position exactly what had happened, forward and back', () => {
    const rec = parseRecorded(feed)
    expect(stateAt(rec, 105).procOrder).toEqual([])
    expect(stateAt(rec, 115).procOrder).toEqual([7])
    expect(stateAt(rec, Infinity).ended).toBe('recorded run')
    const cursor = new ReplayCursor(rec)
    expect(cursor.at(126).httpOrder).toEqual(['mitm-1'])
    expect(cursor.at(126).alerts).toHaveLength(1)
    expect(cursor.at(111).httpOrder).toEqual([])
    expect(cursor.at(111).procOrder).toEqual([7])
    expect(cursor.at(111).conns['tcp-00000000000001']?.cc).toBe('DE')
    expect(cursor.at(111).hello?.recorded).toBe(true)
  })

  it('marks process starts, threats and page loads', () => {
    const kinds = markersOf(parseRecorded(feed)).map((m) => m.kind)
    expect(kinds).toEqual(['process', 'threat', 'page'])
  })
})
