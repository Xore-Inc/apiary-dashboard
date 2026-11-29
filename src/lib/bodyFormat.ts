/** Readable views of captured bodies and payload text (D3 item 5).
 *
 * One formatter for every place that shows a captured body: the sensor's
 * request body, a command, an artefact. The format is sniffed from the content
 * (the sensor's Content-Type is only a note, because captured headers are often
 * wrong: an XML body arrived as application/x-www-form-urlencoded). The caller
 * always keeps the exact raw bytes available beside the formatted view.
 *
 * Never returns markup to render: the formatted text is plain text, and the
 * caller shows it as text, so a captured `<script>` is escaped, not run. */

import { decodeCommand } from './commandDecode'

export type BodyFormat = 'xml' | 'json' | 'form' | 'base64' | 'hex' | 'text'

export type FormattedBody = {
  format: BodyFormat
  /** Language for syntax highlighting of `formatted`. */
  language: 'xml' | 'json' | 'plaintext'
  /** The readable view. Equal to `raw` when there is nothing to change. */
  formatted: string
  /** The exact captured value. */
  raw: string
  /** True when `formatted` differs from `raw`. */
  changed: boolean
  /** Set when the captured Content-Type disagrees with what the body is. */
  note?: string
}

/** Longer bodies are not reformatted; the raw view still shows them whole. */
export const BODY_FORMAT_LIMIT = 64 * 1024

/** A tag, a comment, a CDATA section, a declaration, or text between tags. */
const TOKEN = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<\/?[A-Za-z_][^\s/>]*(?:\s+(?:[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?))*\s*\/?>|[^<]+/g

type Token = { kind: 'open' | 'close' | 'self' | 'other' | 'text'; value: string }

function tokensOf(xml: string): Token[] {
  const out: Token[] = []
  for (const match of xml.matchAll(TOKEN)) {
    const value = match[0]
    if (value.startsWith('</')) out.push({ kind: 'close', value })
    else if (value.startsWith('<') && value.endsWith('/>')) out.push({ kind: 'self', value })
    else if (value.startsWith('<') && !value.startsWith('<!') && !value.startsWith('<?')) out.push({ kind: 'open', value })
    else if (value.startsWith('<')) out.push({ kind: 'other', value })
    else if (value.trim() !== '') out.push({ kind: 'text', value: value.trim() })
  }
  return out
}

/** Markup, one element per line, indented by depth. An element whose only
 * content is text stays on one line with its closing tag. */
export function formatXml(xml: string): string {
  const tokens = tokensOf(xml)
  const lines: string[] = []
  let depth = 0
  const pad = () => '  '.repeat(Math.max(depth, 0))
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    if (token.kind === 'open') {
      const next = tokens.at(i + 1)
      const after = tokens.at(i + 2)
      if (next?.kind === 'text' && after?.kind === 'close') {
        lines.push(`${pad()}${token.value}${next.value}${after.value}`)
        i += 2
        continue
      }
      lines.push(`${pad()}${token.value}`)
      depth += 1
    } else if (token.kind === 'close') {
      depth -= 1
      lines.push(`${pad()}${token.value}`)
    } else if (token.kind === 'text') {
      lines.push(`${pad()}${token.value}`)
    } else {
      lines.push(`${pad()}${token.value}`)
    }
  }
  return lines.join('\n')
}

/** `key = value` rows for a query string or a form body, decoded. */
export function formatForm(body: string): string {
  const params = new URLSearchParams(body)
  const rows: string[] = []
  params.forEach((value, key) => rows.push(`${key} = ${value}`))
  return rows.join('\n')
}

// A form or query: `key=value` pairs, the first value not empty, so the padding
// of a base64 blob (`...==`) is never read as one.
const FORM = /^[^=&\s]+=[^&\s]+(?:&[^=&\s]+=[^&\s]*)*$/

function sniff(raw: string): BodyFormat {
  const trimmed = raw.trim()
  if (trimmed.startsWith('<') && /<\/?[A-Za-z?!]/.test(trimmed)) return 'xml'
  if ((trimmed.startsWith('{') || trimmed.startsWith('[')) && isJson(trimmed)) return 'json'
  if (FORM.test(trimmed)) return 'form'
  const decoded = decodeCommand(trimmed)
  if (decoded.decoded !== null && decoded.layers.length === 1 && decoded.layers[0] === 'base64' && /^[A-Za-z0-9+/=\s]+$/.test(trimmed)) return 'base64'
  if (decoded.decoded !== null && decoded.layers.length === 1 && decoded.layers[0] === 'hex' && /^(?:[0-9a-fA-F]{2})+$/.test(trimmed)) return 'hex'
  return 'text'
}

function isJson(text: string): boolean {
  try {
    JSON.parse(text)
    return true
  } catch {
    return false
  }
}

const CONTENT_TYPE_FORMAT: Record<string, BodyFormat> = {
  'application/xml': 'xml',
  'text/xml': 'xml',
  'text/html': 'xml',
  'application/json': 'json',
  'application/x-www-form-urlencoded': 'form',
}

/** The format of a captured body and its readable view. `contentType` is the
 * sensor's Content-Type header, when it has one: it is noted when it disagrees
 * with the body, and never overrides what the content is. */
export function formatBody(raw: string, contentType?: string): FormattedBody {
  const plain = (format: BodyFormat, formatted: string, note?: string): FormattedBody => ({
    format,
    language: format === 'xml' ? 'xml' : format === 'json' ? 'json' : 'plaintext',
    formatted,
    raw,
    changed: formatted !== raw,
    ...(note ? { note } : {}),
  })
  if (raw.length === 0 || raw.length > BODY_FORMAT_LIMIT) return plain('text', raw)

  const format = sniff(raw)
  const declared = contentType ? CONTENT_TYPE_FORMAT[contentType.split(';')[0].trim().toLowerCase()] : undefined
  const note = declared && declared !== format ? `The sensor labeled this ${contentType}; the body is ${format === 'text' ? 'plain text' : format.toUpperCase()}.` : undefined

  switch (format) {
    case 'xml':
      return plain('xml', formatXml(raw.trim()), note)
    case 'json':
      return plain('json', JSON.stringify(JSON.parse(raw.trim()), null, 2), note)
    case 'form':
      return plain('form', formatForm(raw.trim()), note)
    case 'base64':
    case 'hex': {
      const decoded = decodeCommand(raw.trim())
      const text = decoded.decoded ?? raw
      return plain(format, decoded.hexDump ? `${text}\n${decoded.hexDump}` : text, note)
    }
    default:
      return plain('text', raw, note)
  }
}
