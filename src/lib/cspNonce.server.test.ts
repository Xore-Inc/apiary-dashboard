import { describe, expect, it } from 'vitest'
import { buildCsp } from './cspNonce.server'

const directives = (env: NodeJS.ProcessEnv) =>
  new Map(
    buildCsp('n0nce', env)
      .split('; ')
      .map((d) => {
        const [name, ...values] = d.split(' ')
        return [name, values] as const
      }),
  )

describe('buildCsp (#326)', () => {
  it('limits every source to the dashboard and the default map tiles', () => {
    const csp = directives({})
    expect(csp.get('default-src')).toEqual(["'self'"])
    expect(csp.get('script-src')).toEqual([
      "'self'",
      "'nonce-n0nce'",
      // One script of Cloudflare's, not its whole host.
      'https://static.cloudflareinsights.com/beacon.min.js/',
    ])
    expect(csp.get('style-src')).toEqual(["'self'", "'unsafe-inline'"])
    expect(csp.get('img-src')).toEqual([
      "'self'",
      'data:',
      'blob:',
      'https://tile.openstreetmap.org',
    ])
    expect(csp.get('connect-src')).toEqual(["'self'"])
  })

  it('takes no <base> element and posts no form elsewhere', () => {
    const csp = directives({})
    expect(csp.get('base-uri')).toEqual(["'none'"])
    expect(csp.get('object-src')).toEqual(["'none'"])
    expect(csp.get('form-action')).toEqual(["'self'"])
  })

  it('allows the configured tile hosts and the extra connect origins', () => {
    const csp = directives({
      MAP_TILE_URL: 'https://{s}.tile.example.test/{z}/{x}/{y}.png',
      MAP_TILE_DARK_URL: 'https://dark.example.test/{z}/{x}/{y}.png?k={apikey}',
      CSP_CONNECT_SRC: 'wss://vnc.example.test',
    })
    expect(csp.get('img-src')).toContain('https://*.tile.example.test')
    expect(csp.get('img-src')).toContain('https://dark.example.test')
    expect(csp.get('connect-src')).toEqual(["'self'", 'wss://vnc.example.test'])
  })
})
