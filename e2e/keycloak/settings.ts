// The dashboard's transport and redirect settings in a realm (APIARY#4691).
// The same rules hold for the versioned copy in contracts/realm/ (a test, on
// every change) and for the live realm, which CI never reads. At a deploy:
// Keycloak admin console, Realm settings, Action, Partial export with clients
// (secrets come out masked), then
//
//   bun e2e/keycloak/settings.ts <export.json>
//
// Only the names of broken rules are printed, never a value from the file.
import { readFileSync } from 'node:fs'

interface Client {
  clientId?: string
  enabled?: boolean
  publicClient?: boolean
  standardFlowEnabled?: boolean
  implicitFlowEnabled?: boolean
  directAccessGrantsEnabled?: boolean
  serviceAccountsEnabled?: boolean
  fullScopeAllowed?: boolean
  rootUrl?: string
  redirectUris?: string[]
  webOrigins?: string[]
  attributes?: Record<string, string>
}

export interface Realm {
  sslRequired?: string
  clients?: Client[]
}

export const CLIENT_ID = 'apiary-dashboard-rewrite'

const originOf = (address: string) => {
  try {
    const url = new URL(address)
    return url.protocol === 'https:' && !url.host.includes('*')
      ? url.origin
      : null
  } catch {
    return null
  }
}

/** The rules this realm breaks, by name. None means it passes. */
export function settingsProblems(realm: Realm): string[] {
  const client = realm.clients?.find((c) => c.clientId === CLIENT_ID)
  if (!client) return ['the dashboard client is missing']
  const home = originOf(client.rootUrl ?? '')
  const atHome = (address: string) =>
    !address.includes('*') && home !== null && originOf(address) === home
  const redirects = client.redirectUris ?? []
  const signedOut = (client.attributes?.['post.logout.redirect.uris'] ?? '')
    .split('##')
    .filter(Boolean)
  const rules: [boolean, string][] = [
    [
      realm.sslRequired === 'external' || realm.sslRequired === 'all',
      'the realm requires TLS',
    ],
    [client.enabled === true, 'the client is enabled'],
    [client.publicClient === false, 'the client holds a secret'],
    [client.standardFlowEnabled === true, 'sign-in uses the code flow'],
    [client.implicitFlowEnabled === false, 'the implicit flow is off'],
    [client.directAccessGrantsEnabled === false, 'password grants are off'],
    [client.serviceAccountsEnabled === false, 'no service account'],
    [client.fullScopeAllowed === false, 'the client scope is restricted'],
    [
      client.attributes?.['pkce.code.challenge.method'] === 'S256',
      'PKCE S256 is required',
    ],
    [home !== null, 'the home address is one https host'],
    [
      redirects.length > 0 && redirects.every(atHome),
      'redirects stay on the home address',
    ],
    [
      (client.webOrigins ?? []).every((o) => home !== null && o === home),
      'web origins are the home address only',
    ],
    [
      signedOut.length > 0 && signedOut.every(atHome),
      'the signed-out redirect stays on the home address',
    ],
  ]
  return rules.filter(([holds]) => !holds).map(([, rule]) => rule)
}

if (import.meta.main) {
  const [file] = process.argv.slice(2)
  if (!file) throw new Error('usage: bun e2e/keycloak/settings.ts <realm.json>')
  const broken = settingsProblems(JSON.parse(readFileSync(file, 'utf8')))
  for (const rule of broken) console.log(`FAIL ${rule}`)
  console.log(broken.length ? `${broken.length} failed` : 'all passed')
  process.exit(broken.length ? 1 : 0)
}
