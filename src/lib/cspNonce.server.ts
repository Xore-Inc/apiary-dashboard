// The Content-Security-Policy, with a fresh nonce per request (#5; APIARY
// #2028): a second line of defence behind escaping, for pages that render
// attacker-controlled bytes (event details, commands, payload previews).
//
// start.ts's request middleware runs each request inside withCspScope: the
// header goes on the response, and the rest of the pipeline runs in an
// AsyncLocalStorage scope holding the nonce. The router reads it from there
// (router.tsx, through globalThis: that file is in both bundles and cannot
// import node:async_hooks) into `ssr.nonce`, which is what puts the nonce on
// every script tag the framework and react-dom emit.
//
// default-src 'self' (Xore, 2026-11-27): everything comes from the dashboard
// itself except the attack map's tiles and the proxy's analytics script.
// Inline scripts need the nonce. Inline styles stay allowed: Astryx, the map,
// the charts, the graph and the terminal set style attributes (which no nonce
// or hash covers) and some add style elements at run time without a nonce. No
// <base> element, and a form may only post to the dashboard itself. A proxy
// in front must not replace this header. CSP_CONNECT_SRC adds origins the browser may open a
// socket to (a sandbox VNC bridge on another host), space separated.
import { randomBytes } from 'node:crypto'
import { AsyncLocalStorage } from 'node:async_hooks'
import { mapTiles } from '#/data/mapTiles'

const storage = new AsyncLocalStorage<string>()

/** What router.tsx reads through globalThis. */
export type CspRuntime = { readonly current?: () => string | undefined }

const globalScope = globalThis as typeof globalThis & {
  __APIARY_CSP__?: CspRuntime
}
// Assigned, not ??=: a reloaded module (dev) must publish its own store.
globalScope.__APIARY_CSP__ = { current: () => storage.getStore() }

/** A tile template's origin as a CSP source: Leaflet's {s} is any subdomain. */
const tileSource = (template: string) => {
  const [, scheme, host] = /^(https?:\/\/)([^/?#]+)/i.exec(template) ?? []
  return host ? `${scheme}${host.replace(/^\{s\}/i, '*')}` : ''
}

/** Cloudflare Web Analytics (Xore, 2026-12-22): the proxy in front adds this
 * script to every page, one version per path below it. It reports to the
 * dashboard's own /cdn-cgi/rum, which 'self' already covers. */
const ANALYTICS_SCRIPT = 'https://static.cloudflareinsights.com/beacon.min.js/'

export function buildCsp(
  nonce: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const tiles = mapTiles(env)
  // The dark layer is often the light one, darkened: list its host once.
  const images = new Set([
    tileSource(tiles.light.url),
    tileSource(tiles.dark.url),
  ])
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' ${ANALYTICS_SCRIPT}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${[...images].join(' ')}`,
    "font-src 'self' data:",
    `connect-src 'self' ${env.CSP_CONNECT_SRC?.trim() ?? ''}`.trim(),
    "frame-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ].join('; ')
}

/** Once per HTTP request, before anything renders: the header, then the
 * rest of the pipeline inside the nonce's scope (run(), not enterWith(), so
 * everything `next` spawns sees it). */
export async function withCspScope<T>(
  restOfPipeline: () => T,
): Promise<Awaited<T>> {
  const { setResponseHeader } = await import('@tanstack/react-start/server')
  const nonce = randomBytes(16).toString('base64')
  setResponseHeader('content-security-policy', buildCsp(nonce))
  return storage.run(nonce, restOfPipeline) as Awaited<T>
}
