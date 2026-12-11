// Test-only signer for the VPS export identity (APIARY#4432): what
// scripts/service-identity/mint-service-assertion.sh in APIARY produces, with
// knobs to forge every way the verifier must refuse.
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import type { KeyObject } from 'node:crypto'
import { EXPORT_AUDIENCE, fingerprintOf } from './exportIdentity'

export type Keys = { privateKey: KeyObject; publicKey: KeyObject }
export const newKeys = (): Keys => generateKeyPairSync('ed25519')

const b64 = (value: string | Buffer) => Buffer.from(value).toString('base64url')

/** A registry line for `keys` under `kid`. */
export const registryLine = (kid: string, keys: Keys, caller = 'vps-export') =>
  `${kid} ${caller} ${keys.publicKey.export({ type: 'spki', format: 'der' }).toString('base64')}`
export const fingerprint = (keys: Keys) => fingerprintOf(keys.publicKey)

export type MintOptions = {
  kid?: string
  header?: Record<string, unknown>
  claims?: Record<string, unknown>
  drop?: string[]
  now?: number
  signWith?: KeyObject
}

/** One export assertion for GET /export/portbridge-manual-blackhole.txt. */
export function mint(keys: Keys, options: MintOptions = {}): string {
  const now = options.now ?? Math.floor(Date.now() / 1000)
  const header = options.header ?? {
    alg: 'EdDSA',
    typ: 'JWT',
    kid: options.kid ?? 'vps-export-20261206-abcdef',
  }
  const claims: Record<string, unknown> = {
    iss: 'vps-export',
    sub: 'service:vps-export',
    aud: EXPORT_AUDIENCE,
    iat: now,
    nbf: now,
    exp: now + 60,
    jti: randomBytes(16).toString('hex'),
    htm: 'GET',
    htu: '/export/portbridge-manual-blackhole.txt',
    ...options.claims,
  }
  for (const key of options.drop ?? []) delete claims[key]
  const input = `${b64(JSON.stringify(header))}.${b64(JSON.stringify(claims))}`
  return `${input}.${b64(sign(null, Buffer.from(input), options.signWith ?? keys.privateKey))}`
}
