// Where the dashboard may send SERVICE_TOKEN: the backend URLs must name the
// backend on a private network, or use TLS. Every backend call carries the
// shared token (and the signed actor) in headers, so a BACKEND_URL or
// BACKEND_MOUNTED_URL that points plain http at a public host would hand the
// backend-wide secret to whoever is on the path. Server-only, no imports, so
// both the boot policy and the per-call base URL can use it.

const isPrivateIPv4 = (host: string): boolean => {
  const parts = host.split('.')
  if (parts.length !== 4 || !parts.every((part) => /^\d{1,3}$/.test(part)))
    return false
  const [a, b] = parts.map(Number)
  if (parts.some((part) => Number(part) > 255)) return false
  return (
    a === 127 ||
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  )
}

const isPrivateIPv6 = (host: string): boolean => {
  // URL.hostname keeps the brackets for an IPv6 literal.
  const bare = host.replace(/^\[|\]$/g, '').toLowerCase()
  return bare === '::1' || /^f[cd][0-9a-f]{0,2}:/.test(bare)
}

/** True for a host that cannot be reached across the internet: a Docker
 * service or container name (one label, resolved by the network's own DNS,
 * e.g. `backend-service`), `localhost`, or a loopback or private address
 * literal (127/8, 10/8, 172.16/12, 192.168/16, ::1, fc00::/7). */
export const isInternalBackendHost = (hostname: string): boolean => {
  const host = hostname.toLowerCase()
  if (host === '') return false
  if (host === 'localhost') return true
  if (host.startsWith('[')) return isPrivateIPv6(host)
  if (/^[\d.]+$/.test(host)) return isPrivateIPv4(host)
  return !host.includes('.')
}

/** Why `value` may not carry the service token, or undefined when it may:
 * https to any host, or http to an internal host only. */
export function backendUrlRefusal(
  name: string,
  value: string,
): string | undefined {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return `${name} is not an http(s) URL`
  }
  if (url.protocol === 'https:') return undefined
  if (url.protocol !== 'http:') return `${name} is not an http(s) URL`
  if (isInternalBackendHost(url.hostname)) return undefined
  return `${name} sends the service token over plain http to ${url.hostname}, which is not on a private network. Use https, or the backend's name or private address on the internal Docker network`
}
