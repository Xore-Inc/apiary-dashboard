// The network an address is listed under: the /24 of an IPv4 address and the
// /48 of an IPv6 one, the split the share-link access logs keep too
// (server/shareAccess.ts clientNetwork). Pure, so the pages and the server
// read one rule. An IPv4 split by dots alone would name an IPv6 address
// "…:0001.0/24", which the backend refuses (400).

/** IPv6 address as eight 16-bit groups, or null when it does not parse. An
 * embedded IPv4 tail takes the last two groups. */
export function ipv6Groups(address: string): number[] | null {
  const halves = address.split('::')
  if (halves.length > 2) return null
  const gap = halves.length === 2
  const part = (text: string) => (text ? text.split(':') : [])
  const left = part(halves[0])
  const right = gap ? part(halves[1]) : []
  const last = (right.length ? right : left).at(-1) ?? ''
  const v4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(last)
    ? last.split('.').map(Number)
    : null
  const words = (list: string[]) => list.map((w) => parseInt(w, 16))
  const leftWords = words(v4 && !right.length ? left.slice(0, -1) : left)
  const rightWords = words(v4 && right.length ? right.slice(0, -1) : right)
  const tailWords = v4 ? [(v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]] : []
  const fill = 8 - leftWords.length - rightWords.length - tailWords.length
  if (fill < 0 || (!gap && fill !== 0)) return null
  const all = [
    ...leftWords,
    ...Array<number>(gap ? fill : 0).fill(0),
    ...rightWords,
    ...tailWords,
  ]
  return all.length === 8 &&
    all.every((w) => Number.isInteger(w) && w >= 0 && w <= 0xffff)
    ? all
    : null
}

/** The network of an address as the pages link it (`/networks/<cidr>`), or
 * null when it is not an address. */
export function networkOf(ip: string): string | null {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip))
    return `${ip.split('.').slice(0, 3).join('.')}.0/24`
  const words = ipv6Groups(ip)
  return words
    ? `${words
        .slice(0, 3)
        .map((w) => w.toString(16))
        .join(':')}::/48`
    : null
}
