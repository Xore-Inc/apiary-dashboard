// APIARY#4691: the versioned realm keeps the dashboard client's transport and
// redirect rules, and a realm that does not is refused.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CLIENT_ID, settingsProblems } from '../../e2e/keycloak/settings'
import type { Realm } from '../../e2e/keycloak/settings'

const committed = JSON.parse(
  readFileSync(
    join(import.meta.dirname, '../../contracts/realm/apiary-realm.json'),
    'utf8',
  ),
) as Realm

const changed = (edit: (client: Record<string, unknown>) => void) => {
  const realm = structuredClone(committed)
  edit(
    realm.clients!.find((c) => c.clientId === CLIENT_ID) as unknown as Record<
      string,
      unknown
    >,
  )
  return settingsProblems(realm)
}

describe('the dashboard client in the realm', () => {
  it('passes as committed', () => {
    expect(settingsProblems(committed)).toEqual([])
  })

  it.each([
    ['redirectUris', ['https://honeypot.example.invalid/*']],
    ['redirectUris', ['http://honeypot.example.invalid/auth/callback']],
    ['redirectUris', ['https://elsewhere.example.test/auth/callback']],
    ['webOrigins', ['+']],
    ['rootUrl', 'http://honeypot.example.invalid'],
    ['publicClient', true],
    ['directAccessGrantsEnabled', true],
    ['fullScopeAllowed', true],
    ['attributes', {}],
  ])('refuses %s changed to %j', (key, value) => {
    expect(
      changed((client) => {
        client[key] = value
      }),
    ).not.toEqual([])
  })

  it('refuses a realm without TLS and one without the client', () => {
    expect(settingsProblems({ ...committed, sslRequired: 'none' })).toEqual([
      'the realm requires TLS',
    ])
    expect(settingsProblems({ ...committed, clients: [] })).toEqual([
      'the dashboard client is missing',
    ])
  })
})
