/** Readable views of captured shell commands, payloads and IOC values (#382).
 *
 * The caller always shows the raw value as captured; this module only
 * computes the readable alternative and says which parts of it were decoded,
 * so the UI can highlight them. One implementation serves every page that
 * shows a command or an indicator value. It is pure and has no I/O.
 *
 * Layers, applied in this order on each pass:
 *   - hex escapes (`\x41`), in any text;
 *   - octal escapes (`\101`), only where `printf` or `echo -e` is present;
 *   - URL percent-encoding (`%2b`);
 *   - plain hex strings (`6563686f`);
 *   - base64 blobs (`QVZT...`, typically `echo ... | base64 -d`).
 * Passes repeat (at most `maxDepth`) so a decoded value can decode again.
 * A run that decodes to bytes that are not printable text is shown as a
 * placeholder, and its first bytes are returned as a hex dump. */

export type DecodeLayer = 'hex' | 'octal' | 'URL' | 'base64'

/** A piece of the decoded text. `decoded` pieces came out of a decode. */
export type DecodedSegment = { text: string; decoded: boolean }

export type CommandDecoding = {
  /** The value as captured. Never changed here. */
  raw: string
  /** The decoded text, every decodable run replaced in place; `null` when nothing decoded. */
  decoded: string | null
  /** The decoded text in pieces, so the decoded runs can be highlighted. Empty when `decoded` is null. */
  segments: DecodedSegment[]
  /** The encodings that produced text, in the order they were first applied. */
  layers: DecodeLayer[]
  /** True when a run decoded to bytes that are not printable text. */
  nonPrintable: boolean
  /** Hex dump of the first non-printable run, or `null`. */
  hexDump: string | null
}

export const DECODE_LIMITS = {
  /** Longer captured values are not decoded at all. */
  maxInput: 16_384,
  /** Decoded output may not grow past this. */
  maxOutput: 65_536,
  /** Passes: a decoded value is decoded again up to this many times. */
  maxDepth: 3,
  /** Bytes shown in a hex dump. */
  maxDumpBytes: 256,
} as const

/** True for C0 controls except tab, newline and carriage return; DEL; C1 controls; U+FFFD. */
function hasNonPrintable(text: string): boolean {
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0
    if (
      (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) ||
      (code >= 0x7f && code <= 0x9f) ||
      code === 0xfffd
    )
      return true
  }
  return false
}

const ESCAPE_RUN = /(?:\\x[0-9a-fA-F]{2})+/g
/** Three-digit octal escapes that fit a byte (`\000` to `\377`). */
const OCTAL_RUN = /(?:\\[0-3][0-7]{2})+/g
const URL_RUN = /(?:%[0-9a-fA-F]{2})+/g
/** An even run of at least 16 hex digits, not glued to other word characters. */
const PLAIN_HEX = /(?<![0-9A-Za-z])(?:[0-9a-fA-F]{2}){8,}(?![0-9A-Za-z])/g
/** A base64-alphabet token of at least 16 characters, with optional padding. */
const BASE64_TOKEN =
  /(?<![A-Za-z0-9+/])[A-Za-z0-9+/]{16,}={0,2}(?![A-Za-z0-9+/=])/g
const BASE64_DECODE_CONTEXT = /base64\s+(?:-d|--decode|-D)\b/
const OCTAL_CONTEXT = /\bprintf\b|\becho\s+-[a-zA-Z]*e/

type Pass = {
  layers: DecodeLayer[]
  nonPrintable: Uint8Array | null
  changed: boolean
}

/** Bytes as text when they are valid UTF-8 and printable; otherwise `null`. */
function printableText(bytes: Uint8Array): string | null {
  if (bytes.length === 0) return null
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return null
  }
  return hasNonPrintable(text) ? null : text
}

/** A standard 16-bytes-per-line hex dump of the first `maxDumpBytes` bytes. */
export function hexDump(bytes: Uint8Array): string {
  const shown = bytes.subarray(0, DECODE_LIMITS.maxDumpBytes)
  const lines: string[] = []
  for (let offset = 0; offset < shown.length; offset += 16) {
    const row = shown.subarray(offset, offset + 16)
    const hex = Array.from(row, (b) => b.toString(16).padStart(2, '0'))
      .join(' ')
      .padEnd(47, ' ')
    const ascii = Array.from(row, (b) =>
      b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '.',
    ).join('')
    lines.push(`${offset.toString(16).padStart(8, '0')}  ${hex}  |${ascii}|`)
  }
  if (bytes.length > shown.length)
    lines.push(`... ${bytes.length - shown.length} more bytes`)
  return lines.join('\n')
}

const placeholder = (count: number) => `<non-printable: ${count} bytes>`

function hexBytes(hex: string): Uint8Array {
  return Uint8Array.from({ length: hex.length / 2 }, (_, i) =>
    parseInt(hex.slice(i * 2, i * 2 + 2), 16),
  )
}

/** What one run turns into: its text, or `null` to keep the run as captured. */
type Convert = (run: string) => string | null

/** Replaces every match of `pattern` in the undecoded and decoded pieces alike
 * (a decoded value can decode again), splitting pieces at the matches. A
 * replacement is always a decoded piece; the text around it keeps its own flag. */
function mapRuns(
  pieces: DecodedSegment[],
  pattern: RegExp,
  convert: Convert,
): DecodedSegment[] {
  const out: DecodedSegment[] = []
  for (const piece of pieces) {
    let last = 0
    for (const match of piece.text.matchAll(pattern)) {
      const start = match.index
      const replacement = convert(match[0])
      if (replacement === null) continue
      if (start > last)
        out.push({
          text: piece.text.slice(last, start),
          decoded: piece.decoded,
        })
      out.push({ text: replacement, decoded: true })
      last = start + match[0].length
    }
    if (last < piece.text.length)
      out.push({ text: piece.text.slice(last), decoded: piece.decoded })
    else if (last === 0 && piece.text.length === 0) out.push(piece)
  }
  return out
}

/** One decoded run: its text, or `null` when it should stay as captured. The
 * caller says whether a non-printable run becomes a placeholder. */
function printableOrPlaceholder(
  bytes: Uint8Array,
  placeholderOk: boolean,
  pass: Pass,
): string | null {
  const plain = printableText(bytes)
  if (plain !== null) return plain
  if (!placeholderOk) return null
  pass.nonPrintable ??= bytes
  return placeholder(bytes.length)
}

function decodeBase64Token(
  token: string,
  inPipeline: boolean,
): Uint8Array | null {
  const body = token.replace(/=+$/, '')
  if (body.length % 4 === 1) return null
  if (token.includes('=') && token.length % 4 !== 0) return null
  // A real blob mixes upper and lower case with digits or symbols. Hex
  // digests, lower-case paths and plain words do not qualify.
  if (
    !/[A-Z]/.test(body) ||
    !/[a-z]/.test(body) ||
    !/[0-9+/]/.test(body) ||
    /^[0-9a-fA-F]+$/.test(body)
  )
    return null
  try {
    const binary = atob(body + '='.repeat((4 - (body.length % 4)) % 4))
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
    // Binary is reported only where a decode was asked for, or for a long blob.
    return printableText(bytes) !== null || inPipeline || token.length >= 64
      ? bytes
      : null
  } catch {
    return null
  }
}

function decodePass(pieces: DecodedSegment[], pass: Pass): DecodedSegment[] {
  const text = pieces.map((piece) => piece.text).join('')
  const octal = OCTAL_CONTEXT.test(text)
  const inPipeline = BASE64_DECODE_CONTEXT.test(text)
  const note = (layer: DecodeLayer) => {
    pass.layers.push(layer)
    pass.changed = true
  }

  let next = mapRuns(pieces, ESCAPE_RUN, (run) => {
    const out = printableOrPlaceholder(
      hexBytes(run.replace(/\\x/g, '')),
      true,
      pass,
    )
    if (out !== null) note('hex')
    return out
  })
  if (octal) {
    next = mapRuns(next, OCTAL_RUN, (run) => {
      const out = printableOrPlaceholder(
        Uint8Array.from(run.split('\\').slice(1), (o) => parseInt(o, 8)),
        true,
        pass,
      )
      if (out !== null) note('octal')
      return out
    })
  }
  next = mapRuns(next, URL_RUN, (run) => {
    const bytes = Uint8Array.from(run.split('%').slice(1), (h) =>
      parseInt(h, 16),
    )
    const plain = printableText(bytes)
    if (plain === null) return null
    note('URL')
    return plain
  })
  next = mapRuns(next, PLAIN_HEX, (run) => {
    const plain = printableText(hexBytes(run))
    if (plain === null || !/[A-Za-z0-9]/.test(plain)) return null
    note('hex')
    return plain
  })
  next = mapRuns(next, BASE64_TOKEN, (token) => {
    const bytes = decodeBase64Token(token, inPipeline)
    if (bytes === null) return null
    const plain = printableText(bytes)
    note('base64')
    if (plain !== null && /[A-Za-z0-9]/.test(plain)) return plain
    pass.nonPrintable ??= bytes
    return placeholder(bytes.length)
  })
  return next
}

/** Decodes a captured value. Returns `decoded: null` when nothing decoded
 * (or the value is too long to decode). */
export function decodeCommand(raw: string): CommandDecoding {
  const none: CommandDecoding = {
    raw,
    decoded: null,
    segments: [],
    layers: [],
    nonPrintable: false,
    hexDump: null,
  }
  if (raw.length === 0 || raw.length > DECODE_LIMITS.maxInput) return none

  let pieces: DecodedSegment[] = [{ text: raw, decoded: false }]
  const layers: DecodeLayer[] = []
  let dump: Uint8Array | null = null
  for (let depth = 0; depth < DECODE_LIMITS.maxDepth; depth++) {
    const pass: Pass = { layers: [], nonPrintable: null, changed: false }
    const next = decodePass(pieces, pass)
    const nextText = next.map((piece) => piece.text).join('')
    if (
      !pass.changed ||
      nextText === pieces.map((piece) => piece.text).join('') ||
      nextText.length > DECODE_LIMITS.maxOutput
    )
      break
    pieces = next
    layers.push(...pass.layers)
    dump ??= pass.nonPrintable
  }
  const decoded = pieces.map((piece) => piece.text).join('')
  if (decoded === raw) return none
  return {
    raw,
    decoded,
    segments: pieces,
    layers: [...new Set(layers)],
    nonPrintable: dump !== null,
    hexDump: dump === null ? null : hexDump(dump),
  }
}

/** The label for a decoded value, e.g. "decoded (hex → text)". */
export function decodedLabel(decoding: CommandDecoding): string {
  const how = decoding.layers.join(' + ')
  return decoding.nonPrintable
    ? `decoded (${how} → text, non-printable bytes as hex dump)`
    : `decoded (${how} → text)`
}

/** A short one-line headline for a command or indicator value: the decoded
 * text when there is one, otherwise the raw value; the first line only, cut
 * to `max` characters with an ellipsis. Pages title with this and show the
 * full value (raw and decoded) in their body. */
export function commandHeadline(raw: string, max = 80): string {
  const text = decodeCommand(raw).decoded ?? raw
  const firstLine = text.split('\n')[0]
  return firstLine.length > max ? `${firstLine.slice(0, max - 1)}…` : firstLine
}
