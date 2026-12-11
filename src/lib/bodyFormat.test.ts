import { describe, expect, it } from 'vitest'
import { formatBody, formatForm, formatXml } from './bodyFormat'

// The request body of cisco-asa-honeypot event suw5JaIBRoScrgjuRJgD, exactly
// as the sensor captured it (the sensor's own redaction of the auth methods).
const CISCO_BODY =
  '<?xml version="1.0" encoding="UTF-8"?><config-auth client="vpn" type="init" aggregate-auth-version="2"><version who="vpn">5-1-7-80</version><device-id computer-name="DESKTOP-DDAPU3H" device-type="VMware, Inc. VMware20,1" platform-version="10.83.11224" unique-id="F113EB304E9D6A4EE7CC9398B2424AF569F78B8E2F57B7D22B60F270C4C2D8B3" unique-id-global="A4D110D457E6811E721C999E406EE3DA74AFD78DD906147774FB05FADE37A13D">win-x64</device-id><mac-address-list><mac-address public-interface="true">2E-CE-FB-41-27-EB</mac-address></mac-address-list><group-access>https://192.0.2.10:8443</group-access><capabilities><auth-method>[redacted]</auth-method><auth-method>[redacted]</auth-method><auth-method>[redacted]</auth-method><auth-method>[redacted]</auth-method></capabilities></config-auth>'

describe('formatBody: the cisco-asa request body (XML)', () => {
  const body = formatBody(CISCO_BODY, 'application/x-www-form-urlencoded')

  it('is sniffed as XML, whatever the Content-Type says', () => {
    expect(body.format).toBe('xml')
    expect(body.language).toBe('xml')
    expect(body.note).toContain('application/x-www-form-urlencoded')
  })

  it('renders one element per line, indented by depth', () => {
    const lines = body.formatted.split('\n')
    expect(lines).toHaveLength(15)
    expect(lines[0]).toBe('<?xml version="1.0" encoding="UTF-8"?>')
    expect(lines[1]).toBe(
      '<config-auth client="vpn" type="init" aggregate-auth-version="2">',
    )
    expect(lines[2]).toBe('  <version who="vpn">5-1-7-80</version>')
    expect(lines[4]).toBe('  <mac-address-list>')
    expect(lines[5]).toBe(
      '    <mac-address public-interface="true">2E-CE-FB-41-27-EB</mac-address>',
    )
    expect(lines[8]).toBe('  <capabilities>')
    expect(lines[9]).toBe('    <auth-method>[redacted]</auth-method>')
    expect(lines[14]).toBe('</config-auth>')
  })

  it('keeps the exact raw bytes, and changes nothing in the values', () => {
    expect(body.raw).toBe(CISCO_BODY)
    expect(body.changed).toBe(true)
    expect(body.formatted.replace(/\s+/g, '')).toBe(
      CISCO_BODY.replace(/\s+/g, ''),
    )
  })
})

describe('formatBody: other shapes', () => {
  it('pretty-prints JSON', () => {
    const d = formatBody('{"a":1,"b":[true,null]}', 'application/json')
    expect(d.format).toBe('json')
    expect(d.language).toBe('json')
    expect(d.formatted).toBe(
      '{\n  "a": 1,\n  "b": [\n    true,\n    null\n  ]\n}',
    )
    expect(d.note).toBeUndefined()
  })

  it('lists a form body or query string as decoded key = value rows', () => {
    const d = formatBody(
      'redirect_to=/wp-admin&user=a+b&q=%2Bx',
      'application/x-www-form-urlencoded',
    )
    expect(d.format).toBe('form')
    expect(d.formatted).toBe('redirect_to = /wp-admin\nuser = a b\nq = +x')
  })

  it('decodes a base64 body and says so', () => {
    const d = formatBody('QVZTSUdOX1ZFUj0xLjAwMDAwClJFR19LRVk9Xwo=')
    expect(d.format).toBe('base64')
    expect(d.formatted).toBe('AVSIGN_VER=1.00000\nREG_KEY=_\n')
    expect(d.changed).toBe(true)
  })

  it('decodes a plain hex body', () => {
    const d = formatBody('6563686f68656c6c6f')
    expect(d.format).toBe('hex')
    expect(d.formatted).toBe('echohello')
  })

  it('keeps plain text as captured, line breaks included', () => {
    const d = formatBody('line one\nline two')
    expect(d.format).toBe('text')
    expect(d.formatted).toBe('line one\nline two')
    expect(d.changed).toBe(false)
  })

  it('shows captured markup as text, never as markup', () => {
    const d = formatBody('<script>alert(1)</script>')
    expect(d.format).toBe('xml')
    expect(d.formatted).toContain('<script>alert(1)</script>')
  })

  it('leaves an empty body alone', () => {
    expect(formatBody('').formatted).toBe('')
  })
})

describe('formatXml', () => {
  it('keeps an element with only text on one line with its closing tag', () => {
    expect(formatXml('<a><b>x</b></a>')).toBe('<a>\n  <b>x</b>\n</a>')
  })
  it('keeps CDATA and comments whole', () => {
    expect(formatXml('<a><![CDATA[1 < 2]]><!-- note --></a>')).toBe(
      '<a>\n  <![CDATA[1 < 2]]>\n  <!-- note -->\n</a>',
    )
  })
})

describe('formatForm', () => {
  it('decodes percent-encoding and plus signs', () => {
    expect(formatForm('x=a%20b&y=c+d')).toBe('x = a b\ny = c d')
  })
})

describe('formatXml on hostile input', () => {
  // Every '<' that starts nothing once rescanned the rest of the body: 64 KB
  // of these took seconds in the browser and in the server's render.
  const LIMIT = 64 * 1024
  const fill = (unit: string) => unit.repeat(Math.floor(LIMIT / unit.length))
  for (const [name, body] of [
    ['unclosed tags', `<a${fill(' <a')}`],
    ['unclosed comments', fill('<!--')],
    ['unclosed CDATA', fill('<![CDATA[')],
    ['unclosed doctypes', fill('<!DOCTYPE')],
    ['unclosed instructions', fill('<?x')],
    ['unclosed quotes', `<a ${fill('b="<a ')}`],
  ] as const) {
    it(`formats 64 KB of ${name} in linear time`, () => {
      const started = performance.now()
      formatBody(body)
      expect(performance.now() - started).toBeLessThan(500)
    })
  }

  it('keeps a stray < in the text instead of dropping it', () => {
    expect(formatXml('<a>1 < 2</a>')).toBe('<a>1 < 2</a>')
    expect(formatXml('<a><b>x</b> <c</a>')).toBe('<a>\n  <b>x</b>\n  <c\n</a>')
  })
})
