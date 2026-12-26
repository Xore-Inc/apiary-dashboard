// @vitest-environment jsdom
// The record field view (APIARY#4373): every leaf of the stored record is on
// the page under its raw name, decoded where a decoder knows it, and the
// Modbus `matched` flag that used to be stored but shown nowhere (#4208) is
// one of them.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { RecordFieldsPanel } from './RecordFields'
import { flatten } from '#/lib/recordFields'

// The reader's preferences come from the app's cache; here: none chosen yet.
vi.mock('#/lib/prefs', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePreferences: () => undefined,
}))

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useNavigate: () => () => {},
}))

afterEach(cleanup)

const MODBUS = {
  '@timestamp': '2026-12-01T10:50:48.000Z',
  zeek_log: 'modbus_detailed',
  event: { sensor: 'zeek', category: 'modbus_detailed' },
  source: {
    ip: '198.51.100.7',
    port: 49794,
    geo: { country_iso_code: 'US', location: { lat: 1.5, lon: 2.5 } },
  },
  zeek: {
    uid: 'CoFAuS2rgXXtd0FMUb',
    'id.orig_h': '198.51.100.7',
    'id.orig_p': 49794,
    'id.resp_h': '203.0.113.5',
    'id.resp_p': 502,
    unit: 0,
    func: 'READ_HOLDING_REGISTERS',
    tid: 23111,
    matched: true,
    ts: 1796484381.745444,
  },
  threat: {
    enrichments: [
      { feed: { name: 'a', verdict: 'malicious' } },
      { feed: { name: 'b', verdict: 'benign' } },
    ],
  },
  tags: ['source_ip_promoted'],
  honeypot: { data: {}, frame_hex: '056405c900000000364c' },
}

/** The raw names the panel prints, as the live check reads them. */
const namesIn = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-field]')].map((n) => n.textContent)

describe('RecordFieldsPanel', () => {
  it('shows every leaf of the record under its raw name', () => {
    const { container } = render(<RecordFieldsPanel record={MODBUS} />)
    const names = namesIn(container)
    expect(names.sort()).toEqual(
      flatten(MODBUS)
        .map((f) => f.path)
        .sort(),
    )
  })

  it('does not count a longer name or a value as the field itself', () => {
    const { container } = render(
      <RecordFieldsPanel record={{ status_code: 200, note: 'status' }} />,
    )
    expect(namesIn(container)).not.toContain('status')
  })

  it('decodes protocol codes and explains the matched flag', () => {
    const { container } = render(<RecordFieldsPanel record={MODBUS} />)
    const text = String(container.textContent)
    expect(text).toContain('Read Holding Registers')
    expect(text).toContain('Matched request and response')
    expect(text).toContain('Zeek paired this request with its response')
    expect(text).toContain('DNP3 link-layer frame')
    expect(text).toContain('05 64 05 c9')
  })

  it('renders nothing without a record', () => {
    const { container } = render(<RecordFieldsPanel record={undefined} />)
    expect(container.textContent).toBe('')
  })
})
