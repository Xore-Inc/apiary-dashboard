// The one-time codes of the live checks' test accounts: what an authenticator
// app would show, computed from the secret handed in. The kind of code is
// the realm's policy: HmacSHA256, 6 digits, a new one every 30 seconds.
import { createHmac } from 'node:crypto'

const PERIOD_MS = 30_000
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function toBase32(bytes: Uint8Array): string {
  const bits = Array.from(bytes, (b) => b.toString(2).padStart(8, '0')).join('')
  return (bits.match(/.{1,5}/g) ?? [])
    .map((five) => ALPHABET[parseInt(five.padEnd(5, '0'), 2)])
    .join('')
}

export function fromBase32(text: string): Buffer {
  const bits = Array.from(text.replace(/[\s=]/g, '').toUpperCase(), (char) => {
    const value = ALPHABET.indexOf(char)
    if (value < 0) throw new Error('the one-time code secret is not base32')
    return value.toString(2).padStart(5, '0')
  }).join('')
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)))
}

/** The code of one 30-second step (RFC 6238). */
export function codeAt(secret: string, step: number, digits = 6): string {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const mac = createHmac('sha256', fromBase32(secret)).update(counter).digest()
  const at = mac[mac.length - 1] & 0x0f
  const number = (mac.readUInt32BE(at) & 0x7fffffff) % 10 ** digits
  return String(number).padStart(digits, '0')
}

/** The present step, or the next one when this one was used already or is about
 * to end: the realm refuses a code it has seen. */
export async function nextStep(last: number): Promise<number> {
  const step = () => Math.floor(Date.now() / PERIOD_MS)
  // A clock that was ahead must not make this wait for hours.
  const used = last <= step() + 1 ? last : 0
  while (step() <= used || Date.now() % PERIOD_MS > PERIOD_MS - 4000)
    await new Promise((resolve) => setTimeout(resolve, 250))
  return step()
}
