// The effective role policy for every generated HTTP route and every server
// query. Route paths come from TanStack's generated tree; query names come
// from the one backend facade, so additions cannot silently miss the matrix.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { queryNames } from '../src/data/backend'
import { authorize } from '../src/server/authorize'
import type { SessionUser } from '../src/data/types'

const root = join(import.meta.dirname, '..')

export type RoutePolicy =
  | 'public'
  | 'same-origin'
  | 'service-token'
  | 'network'
  | 'session-or-token'
  | 'page'
  | 'handler'
  | 'admin-page'
  | 'admin-handler'
  | 'share-code'
  | 'internal'

export function routeEntries(
  tree = readFileSync(join(root, 'src/routeTree.gen.ts'), 'utf8'),
): Array<{ path: string; type: string }> {
  const start = tree.indexOf('export interface FileRoutesByFullPath')
  const block = tree.slice(start, tree.indexOf('\n}', start))
  return [...block.matchAll(/^\s+'([^']+)': typeof (\w+)/gm)].map((match) => ({
    path: match[1],
    type: match[2],
  }))
}

export const routePaths = (tree?: string): string[] =>
  routeEntries(tree).map((route) => route.path)
const generatedTypes = new Map(
  routeEntries().map((route) => [route.path, route.type]),
)

const trimIndexSlash = (path: string) =>
  path.length > 1 ? path.replace(/\/$/, '') : path

export function routePolicy(
  path: string,
  type = generatedTypes.get(path),
): RoutePolicy {
  const route = trimIndexSlash(path)
  if (['/auth/login', '/auth/callback', '/healthz', '/readyz'].includes(route))
    return 'public'
  if (route === '/auth/logout') return 'same-origin'
  if (route === '/metrics') return 'service-token'
  if (route === '/export/portbridge-manual-blackhole.txt')
    return 'session-or-token'
  if (route === '/admin') return 'admin-page'
  if (route === '/shared/$token') return 'share-code'
  if (route === '/api/payload/$hash/download') return 'admin-handler'
  // A canarytoken's artifact is bait: admin only.
  if (route === '/api/canarytoken/$id/download') return 'admin-handler'
  // APIARY#4222/#4223: operator uploads are admin only (GET answers 401/403/405).
  if (route === '/api/upload/$kind') return 'admin-handler'
  // APIARY#4220: recordings are admin only. The live view's session check is
  // called in-process by server.ts only; from outside it does not exist.
  if (route === '/api/run-recording/$runId/$analyzerId') return 'admin-handler'
  // APIARY#3976, dash#546: run artifacts (captures, TLS keys, screenshots,
  // diagnostics, a Ghidra run's files) are admin only, on both file routes.
  if (route === '/api/artifact/$kind/$key/$filename') return 'admin-handler'
  if (route === '/api/document-page/$hash/$page') return 'admin-handler'
  if (route === '/api/run-artifact/$runId/$analyzerId/$kind')
    return 'admin-handler'
  // APIARY#4560: a run's whole data, the sample included, is admin only.
  if (route === '/api/run-zip/$kind/$id') return 'admin-handler'
  // apiary-dashboard#725: its small bundle, offered to administrators only.
  if (route === '/api/run-handoff/$kind/$id') return 'admin-handler'
  // apiary-dashboard#727: a run's STIX and MISP exports, any signed-in reader.
  if (route === '/api/run-export/$kind/$id/$name') return 'handler'
  if (route === '/api/live-view/authorize') return 'internal'
  if (route.startsWith('/api/')) return 'handler'
  if (type?.startsWith('Layout')) return 'page'
  throw new Error(
    `No authorization policy for ${path} (${type ?? 'unknown route type'})`,
  )
}

const ROUTE_ACCESS: Record<
  RoutePolicy,
  { anonymous: string; viewer: string; admin: string; enforcement: string }
> = {
  public: {
    anonymous: 'allow (sign-in flow or health probe, no data)',
    viewer: 'allow',
    admin: 'allow',
    enforcement: 'public route handler',
  },
  'same-origin': {
    anonymous: 'same-origin',
    viewer: 'same-origin',
    admin: 'same-origin',
    enforcement: '`Origin`/`Referer`; cross-origin 403',
  },
  'service-token': {
    anonymous: 'token',
    viewer: 'token',
    admin: 'token',
    enforcement: '`x-service-token`; roles do not grant access',
  },
  network: {
    anonymous: 'allow',
    viewer: 'allow',
    admin: 'allow',
    enforcement: 'network boundary; backend service token',
  },
  'share-code': {
    anonymous:
      "code prompt only; the redacted report of that one run with the link's valid access code",
    viewer: 'allow (signed link)',
    admin: 'allow (signed link)',
    enforcement:
      'HMAC token signed and checked by the backend (run_share_token.rs), the share record, and the access code checked, counted and logged by the backend (run_share_access.rs); five wrong codes lock the link, the BFF limits attempts per address',
  },
  'session-or-token': {
    anonymous: '401 (or signed pull)',
    viewer: 'allow',
    admin: 'allow',
    enforcement:
      "`x-export-assertion` signed by the VPS's `vps-export` identity (APIARY#4432); the retired `x-export-token` = `EXPORT_TOKEN` only under `EXPORT_IDENTITY_MODE=observe`; else session with `getBlockedIps` access",
  },
  page: {
    anonymous: '307 sign-in',
    viewer: 'allow',
    admin: 'allow',
    enforcement: '`_layout` navigation guard',
  },
  handler: {
    anonymous: '401',
    viewer: 'allow',
    admin: 'allow',
    enforcement: 'route handler session check',
  },
  'admin-page': {
    anonymous: '307 sign-in',
    viewer: 'redirect `/`',
    admin: 'allow',
    enforcement: '`_layout` then route `beforeLoad`',
  },
  'admin-handler': {
    anonymous: '401',
    viewer: '403',
    admin: 'allow',
    enforcement: 'route handler session and role checks',
  },
  internal: {
    anonymous: '404',
    viewer: '404',
    admin: '404',
    enforcement:
      'in-process only: `server.ts` calls it with the per-process `LIVE_RELAY_INTERNAL` header before a live view upgrade, and it then refuses no session 401 and a viewer 403',
  },
}

const viewer: SessionUser = {
  name: 'Viewer',
  email: 'viewer@example.test',
  roles: ['viewer'],
}
const admin: SessionUser = {
  name: 'Admin',
  email: 'admin@example.test',
  roles: ['admin'],
}
const decision = (name: string, user: SessionUser | null) => {
  const value = authorize(name, user)
  return value === 'allowed' ? 'allow' : value === 'sign-in' ? '401' : '403'
}

export function renderAuthorizationMatrix(
  paths = routePaths(),
  queries = queryNames(),
): string {
  const routeRows = paths.map((path) => ({
    path,
    ...ROUTE_ACCESS[routePolicy(path)],
  }))
  return [
    '# Authorization matrix',
    '',
    'Effective access for every generated HTTP route and every server query. “Viewer” is the canonical user role, and strictly read-only (APIARY#3857): every state-changing query is admin-only. A page redirect is navigation behavior; a direct handler or server query returns an HTTP refusal.',
    '',
    `## HTTP routes (${routeRows.length})`,
    '',
    '| Route | Anonymous | Viewer | Admin | Enforcement owner |',
    '|---|---|---|---|---|',
    ...routeRows.map(
      (row) =>
        `| \`${row.path}\` | ${row.anonymous} | ${row.viewer} | ${row.admin} | ${row.enforcement} |`,
    ),
    '',
    'The two canonical catch-all BFF routes are intentionally absent: browser-selected upstream paths were removed. `src/data/api.ts` owns fixed server-side backend calls and sends the service token. Static assets are served by `server.ts` and contain no protected data.',
    '',
    `## Server queries (${queries.length})`,
    '',
    'Every TanStack server function call first passes the gate in `src/start.ts` (`src/server/serverFnGate.ts`), before its body is decoded: the same-origin rule, then the session (without one only the public queries are reached). State-changing calls also require `x-csrf-token`; the role decision below is then enforced by `liveQuery` in `src/data/api.ts` before the backend is called. `e2e/live/authorization.ts` proves this table on the running dashboard.',
    '',
    '| Query | Anonymous | Viewer | Admin |',
    '|---|---|---|---|',
    ...[...queries]
      .sort()
      .map(
        (name) =>
          `| \`${name}\` | ${name === 'openSharedRun' ? "allow with the link's access code" : decision(name, null)} | ${decision(name, viewer)} | ${decision(name, admin)} |`,
      ),
    '',
  ].join('\n')
}

if (import.meta.main) {
  writeFileSync(
    join(root, 'docs/migration/authorization-matrix.md'),
    renderAuthorizationMatrix(),
  )
  console.log(
    `docs/migration/authorization-matrix.md: ${routePaths().length} routes, ${queryNames().length} queries`,
  )
}
