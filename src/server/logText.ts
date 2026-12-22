// Text that arrives from outside (a query parameter, an identity provider's
// error, a thrown message) before it is written to a log line. Control
// characters and line separators are written as escapes, so one request can
// neither forge a second log line nor smuggle terminal sequences, and the
// value is capped so one request cannot flood the sink. Server-only.

export const MAX_LOG_TEXT = 200

// What must never reach a log, whoever wrote the message: a password in a
// URL, a bearer or compact-JWS token, and the values of the query parameters
// that carry a credential. Replaced before the text is capped, so a cap can
// never leave half of one behind (dash#722).
const SECRETS: Array<[RegExp, string]> = [
  [/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/?#@]*@/gi, '$1[redacted]@'],
  [/\b(bearer\s+)[\w.~+/-]+=*/gi, '$1[redacted]'],
  [/\beyJ[\w-]+\.[\w-]*\.[\w-]*(?:\.[\w-]*){0,2}/g, '[redacted]'],
  [
    /([?&#](?:code|state|sid|session[\w-]*|[\w-]*token|[\w-]*secret|password|assertion)=)[^&#\s"']+/gi,
    '$1[redacted]',
  ],
]

const redact = (text: string) => {
  let result = text
  for (const [pattern, replacement] of SECRETS)
    result = result.replace(pattern, replacement)
  return result
}

/** Control characters (C0, DEL, C1) and the Unicode line separators. */
const unsafe = (code: number) =>
  code < 0x20 ||
  (code >= 0x7f && code <= 0x9f) ||
  code === 0x2028 ||
  code === 0x2029

export function safeLogText(value: unknown, max = MAX_LOG_TEXT): string {
  const raw =
    typeof value === 'string'
      ? value
      : value instanceof Error
        ? value.message
        : String(value ?? '')
  let text = ''
  for (const char of redact(raw)) {
    const code = char.codePointAt(0) ?? 0
    text += unsafe(code) ? `\\u${code.toString(16).padStart(4, '0')}` : char
  }
  return text.length > max
    ? `${text.slice(0, max)}...(${text.length - max} more)`
    : text
}

/** An OAuth error code, as a metric label: the RFC 6749 charset or "other". */
export function providerReason(error: string): string {
  return /^[a-z0-9_.-]{1,40}$/i.test(error) ? error.toLowerCase() : 'other'
}
