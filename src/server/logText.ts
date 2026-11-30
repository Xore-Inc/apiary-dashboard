// Text that arrives from outside (a query parameter, an identity provider's
// error, a thrown message) before it is written to a log line. Control
// characters and line separators are written as escapes, so one request can
// neither forge a second log line nor smuggle terminal sequences, and the
// value is capped so one request cannot flood the sink. Server-only.

export const MAX_LOG_TEXT = 200

const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g

export function safeLogText(value: unknown, max = MAX_LOG_TEXT): string {
  const raw = typeof value === 'string' ? value : value instanceof Error ? value.message : String(value ?? '')
  const text = raw.replace(UNSAFE, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`)
  return text.length > max ? `${text.slice(0, max)}...(${text.length - max} more)` : text
}

/** An OAuth error code, as a metric label: the RFC 6749 charset or "other". */
export function providerReason(error: string): string {
  return /^[a-z0-9_.-]{1,40}$/i.test(error) ? error.toLowerCase() : 'other'
}
