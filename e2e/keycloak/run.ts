// Sign-in against a real, disposable Keycloak (APIARY#3750, APIARY#4691): the
// built dashboard, a versioned copy of the APIARY realm, and synthetic
// accounts in containers this run creates and removes. No production
// identity, session or secret is involved, and only pass or fail is printed.
//
//   bun run build && bun e2e/keycloak/run.ts
//
// Needs docker and a Chrome (CHROME_PATH, else the system's). REALM_FILE uses
// another realm export than contracts/realm/. A change on either side runs this
// whole check: the realm's arrives as a new contracts/realm/, the application's
// as the pull request itself. APIARY runs it too, against its own realm file
// and stack image (REALM_FILE, KEYCLOAK_IMAGE). The last line names both
// revisions.
import { spawn, spawnSync } from 'node:child_process'
import { createHash, createHmac, randomBytes } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { createServer } from 'node:http'
import { createServer as createSocketServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { toJSONAsync } from 'seroval'
import type { BrowserContext, Page } from 'playwright-core'
import type { AddressInfo } from 'node:net'
import { CLIENT_ID, settingsProblems } from './settings'

/** The policy under test: a copy of the APIARY realm (SOURCE.json names the
 * commit). Updating it is the reviewed step a policy change needs. */
const REALM_FILE = join(
  import.meta.dirname,
  '../../contracts/realm/apiary-realm.json',
)
/** The image APIARY's keycloak stack runs; move it when that stack moves.
 * APIARY's own job passes the stack's image as KEYCLOAK_IMAGE. */
const KEYCLOAK_IMAGE =
  process.env.KEYCLOAK_IMAGE ??
  'ghcr.io/xore-inc/base-keycloak:26.8.4@sha256:03b14bf58caba275fc9e58fd3e3110b90f348e2ce9b28d11b768275d1187ac77'
const STORE_IMAGE =
  'valkey/valkey:9.2.2-alpine3.25@sha256:63acba13b60aa26caba528dd1db935fc635607daf043cd49f76162187059784c'
const SESSION_COOKIE = '__Host-apiary_bff'

const run = `apiary-kc-${process.pid}`
const kc = `${run}-keycloak`
const store = `${run}-redis`
/** A port nothing listens on: the machine that runs this may serve others. */
const freePort = () =>
  new Promise<number>((done) => {
    const probe = createSocketServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo
      probe.close(() => done(port))
    })
  })
const appPort = await freePort()
const kcPort = await freePort()
const app = `http://localhost:${appPort}`
const idp = `http://127.0.0.1:${kcPort}`
const password = () => `Aa1!${randomBytes(12).toString('hex')}`
const bootstrap = password()
const work = mkdtempSync(join(tmpdir(), `${run}-`))

let failed = 0
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`)
  if (!ok) failed++
}
const docker = (...args: string[]) => {
  const result = spawnSync('docker', args, { encoding: 'utf8' })
  if (result.status !== 0)
    throw new Error(`docker ${args[0]} failed: ${result.stderr.slice(-400)}`)
  return result.stdout.trim()
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function until(what: string, ready: () => Promise<boolean>) {
  for (let i = 0; i < 240; i++) {
    if (await ready().catch(() => false)) return
    await sleep(1000)
  }
  throw new Error(`timed out waiting for ${what}`)
}
const up = (url: string) => async () => (await fetch(url)).ok

// ---- the identity provider's admin API -----------------------------------

async function admin(path: string, method = 'GET', body?: unknown) {
  const token = (await (
    await fetch(`${idp}/realms/master/protocol/openid-connect/token`, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'password',
        client_id: 'admin-cli',
        username: 'test-admin',
        password: bootstrap,
      }),
    })
  ).json()) as { access_token: string }
  const response = await fetch(`${idp}/admin/realms/apiary${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token.access_token}`,
      'content-type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok)
    throw new Error(`admin ${method} ${path}: ${response.status}`)
  const text = await response.text()
  return { location: response.headers.get('location'), body: text }
}

type Account = {
  username: string
  password: string
  id: string
  secret?: string
  lastStep?: number
}

async function account(
  username: string,
  roles: string[],
  temporary = false,
): Promise<Account> {
  const given = password()
  const created = await admin('/users', 'POST', {
    username,
    enabled: true,
    emailVerified: true,
    email: `${username}@example.test`,
    firstName: 'Test',
    lastName: 'Account',
    credentials: [{ type: 'password', value: given, temporary }],
  })
  const id = created.location!.split('/').pop()!
  await setRoles(id, 'POST', roles)
  return { username, password: given, id }
}

async function setRoles(user: string, method: string, roles: string[]) {
  const [client] = JSON.parse(
    (await admin(`/clients?clientId=${CLIENT_ID}`)).body,
  ) as { id: string }[]
  const all = JSON.parse((await admin(`/clients/${client.id}/roles`)).body) as {
    name: string
  }[]
  await admin(
    `/users/${user}/role-mappings/clients/${client.id}`,
    method,
    all.filter((role) => roles.includes(role.name)),
  )
}

// ---- TOTP, as the realm's policy sets it (HmacSHA256, 6 digits, 30 s) -----

function base32(text: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const char of text.replace(/[\s=]/g, '').toUpperCase())
    bits += alphabet.indexOf(char).toString(2).padStart(5, '0')
  return Buffer.from(
    (bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)),
  )
}

/** A code that was not used before: the realm refuses a repeated one. */
async function totp(of: Account): Promise<string> {
  const stepNow = () => Math.floor(Date.now() / 30_000)
  while (stepNow() === of.lastStep || Date.now() % 30_000 > 25_000)
    await sleep(500)
  of.lastStep = stepNow()
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(of.lastStep))
  const mac = createHmac('sha256', base32(of.secret!)).update(counter).digest()
  const offset = mac[mac.length - 1] & 0x0f
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(
    6,
    '0',
  )
}

// ---- the browser ----------------------------------------------------------

type SignIn = { steps: string[]; callback: string; authorize: URL }

/** Walks whatever pages the realm puts in front of this account. */
async function signIn(page: Page, who: Account): Promise<SignIn> {
  const steps: string[] = []
  let callback = ''
  let authorize: URL | undefined
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.pathname.endsWith('/protocol/openid-connect/auth'))
      authorize ??= url
    if (url.origin === app && url.searchParams.has('code'))
      callback = request.url()
  })
  await page.goto(`${app}/auth/login?return_to=%2Fevents`)
  for (let i = 0; i < 8; i++) {
    await page.waitForLoadState('load')
    if (new URL(page.url()).origin === app) break
    const visible = (selector: string) => page.locator(selector).isVisible()
    const submit = () =>
      Promise.all([
        page.waitForNavigation(),
        page.locator('input[type="submit"], button[type="submit"]').click(),
      ])
    if (await visible('#password-new')) {
      steps.push('update-password')
      who.password = password()
      await page.fill('#password-new', who.password)
      await page.fill('#password-confirm', who.password)
    } else if (await visible('#mode-manual')) {
      await Promise.all([page.waitForNavigation(), page.click('#mode-manual')])
      continue
    } else if (await visible('#totp')) {
      steps.push('enrol-totp')
      who.secret = await page.locator('#kc-totp-secret-key').innerText()
      await page.fill('#totp', await totp(who))
    } else if (await visible('#otp')) {
      steps.push('otp')
      await page.fill('#otp', await totp(who))
    } else if (await visible('#password')) {
      steps.push('password')
      if (await visible('#username')) await page.fill('#username', who.username)
      await page.fill('#password', who.password)
    } else if (await visible('#username')) {
      await page.fill('#username', who.username)
    } else throw new Error(`unknown sign-in page after ${steps.join(', ')}`)
    await submit()
  }
  return { steps, callback, authorize: authorize! }
}

const sessionId = async (context: BrowserContext) =>
  (await context.cookies(app)).find((c) => c.name === SESSION_COOKIE)?.value
const stored = (sid: string | undefined) => {
  const raw = sid
    ? docker('exec', store, 'valkey-cli', 'get', `bff:session:${sid}`)
    : ''
  return raw ? (JSON.parse(raw) as { sub: string; role: string }) : null
}
const sessionCount = () =>
  docker('exec', store, 'valkey-cli', 'keys', 'bff:session:*')
    .split('\n')
    .filter(Boolean).length
/** What a protected page answers a saved cookie, without following. */
const protectedPage = async (sid: string) =>
  (
    await fetch(`${app}/events`, {
      redirect: 'manual',
      headers: { cookie: `${SESSION_COOKIE}=${sid}` },
    })
  ).status

/** Served to a session: not a redirect to sign-in and not a refusal. With no
 * backend behind it the page itself is an error state. */
const opens = (status: number) =>
  ![301, 302, 303, 307, 401, 403].includes(status)

/** A token shaped as the backend's; only the sandbox host checks signatures,
 * and the stand-in below does not. */
const liveToken = (claims: object) =>
  `${Buffer.from(JSON.stringify(claims)).toString('base64url')}.${'x'.repeat(32)}`
const RUN_ID = 'run_0123456789'

// Stands in for the backend's two live calls: the event stream, which says
// nothing but keep-alives, and the grant for a run's feed. Every other call is
// cut off, as with no backend at all.
const backend = createServer((request, response) => {
  if (request.url?.startsWith(`/api/v1/workbench/runs/${RUN_ID}/live/feed`)) {
    response.writeHead(200, { 'content-type': 'application/json' })
    return void response.end(
      JSON.stringify({
        token: liveToken({ run: RUN_ID }),
        run_id: RUN_ID,
        analyzer_id: 'linux-sandbox',
        control_mode: 'view',
        may_control: false,
        extend_max_seconds: 0,
        idle_fallback_seconds: 0,
        duration_seconds: 600,
        session_ends_at: null,
        automation_profile: null,
      }),
    )
  }
  if (!request.url?.startsWith('/api/v1/live'))
    return void request.socket.destroy()
  response.writeHead(200, { 'content-type': 'text/event-stream' })
  response.write(': open\n\n')
  const beat = setInterval(() => response.write(': keep-alive\n\n'), 5000)
  response.on('close', () => clearInterval(beat))
})

// Stands in for the sandbox host's live bridge: it accepts a feed or a view
// and keeps sending until the dashboard hangs up.
const bridgeSocket = join(work, 'bridge.sock')
const bridge = createSocketServer((socket) => {
  socket.on('error', () => {})
  socket.once('data', (hello: Buffer) => {
    const feed = hello.toString().startsWith('APIARY-FEED/1 ')
    socket.write(feed ? 'OK feed 600\n' : 'OK view 600\n')
    const beat = setInterval(() => socket.write('{"k":"beat"}\n'), 2000)
    socket.on('close', () => clearInterval(beat))
  })
})

/** A live stream (by default the events one) as a saved cookie gets it, and
 * whether it is still open. */
const liveStream = async (sid: string, path = '/api/live') => {
  const stop = new AbortController()
  const response = await fetch(`${app}${path}`, {
    headers: { cookie: `${SESSION_COOKIE}=${sid}` },
    signal: stop.signal,
  })
  let ended = !response.ok
  if (response.ok) {
    const reader = response.body!.getReader()
    void (async () => {
      while (!(await reader.read()).done);
    })()
      .catch(() => {})
      .finally(() => (ended = true))
  }
  return {
    status: response.status,
    open: () => !ended,
    stop: () => stop.abort(),
  }
}

const FEED = `/api/live-feed/${RUN_ID}/linux-sandbox`

/** Opens the live view socket in a page of the signed-in browser. Answers the
 * page, its close code so far (0 while open) and whether anything arrived. */
const liveView = async (context: BrowserContext, username: string) => {
  const page = await context.newPage()
  await page.goto(`${app}/healthz`)
  await page.evaluate(
    (token) =>
      new Promise<void>((settled) => {
        const state = { frames: 0, closed: 0 }
        Object.assign(window, { liveView: state })
        const socket = new WebSocket(
          `${location.origin.replace(/^http/, 'ws')}/api/live-view`,
          ['apiary-live.v1', token],
        )
        socket.onmessage = () => {
          state.frames++
          settled()
        }
        socket.onclose = (event) => {
          state.closed = event.code
          settled()
        }
        setTimeout(settled, 15_000)
      }),
    liveToken({
      run: RUN_ID,
      route: 'linux-sandbox',
      actor: username,
      mode: 'view',
      exp: Math.floor(Date.now() / 1000) + 60,
    }),
  )
  const state = () =>
    page.evaluate(
      () =>
        (window as unknown as { liveView: { frames: number; closed: number } })
          .liveView,
    )
  return { state }
}

// ---- the run --------------------------------------------------------------

let server: ReturnType<typeof spawn> | undefined
const cleanup = () => {
  server?.kill()
  backend.closeAllConnections()
  backend.close()
  bridge.close()
  spawnSync('docker', ['rm', '-fv', kc, store])
  rmSync(work, { recursive: true, force: true })
}
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => {
    cleanup()
    process.exit(130)
  })

const realmSource = readFileSync(process.env.REALM_FILE ?? REALM_FILE, 'utf8')
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ??
    (existsSync('/usr/bin/google-chrome')
      ? '/usr/bin/google-chrome'
      : undefined),
  args: ['--no-sandbox'],
})
try {
  const source = realmSource
  const broken = settingsProblems(JSON.parse(source))
  check(
    broken.length === 0,
    `the realm keeps the transport and redirect rules${broken.length ? `: ${broken.join(', ')}` : ''}`,
  )
  await new Promise<void>((done) => backend.listen(0, '127.0.0.1', done))
  await new Promise<void>((done) => bridge.listen(bridgeSocket, done))
  // The image has no import directory: it is copied in whole.
  const importDir = join(work, 'import')
  mkdirSync(importDir, { mode: 0o755 })
  const realmFile = join(importDir, 'apiary-realm.json')
  // Only the dashboard's own domain becomes this run's address.
  writeFileSync(
    realmFile,
    source.replaceAll('https://honeypot.example.invalid', app),
    { mode: 0o644 },
  )
  const envFile = join(work, 'keycloak.env')
  writeFileSync(
    envFile,
    `KC_BOOTSTRAP_ADMIN_USERNAME=test-admin\nKC_BOOTSTRAP_ADMIN_PASSWORD=${bootstrap}\n`,
    { mode: 0o600 },
  )
  // The store asks for a password, as the deployed one does.
  const storePassword = randomBytes(24).toString('hex')
  const storeEnv = join(work, 'store.env')
  const storeSecret = join(work, 'store-password')
  writeFileSync(
    storeEnv,
    `REDISCLI_AUTH=${storePassword}\nVALKEY_EXTRA_FLAGS=--requirepass ${storePassword}\n`,
    { mode: 0o600 },
  )
  writeFileSync(storeSecret, `${storePassword}\n`, { mode: 0o600 })
  docker(
    'run',
    '-d',
    '--name',
    store,
    '-p',
    '127.0.0.1::6379',
    '--env-file',
    storeEnv,
    STORE_IMAGE,
  )
  const redisPort = docker('port', store, '6379').split(':').pop()
  docker(
    'create',
    '--name',
    kc,
    '-p',
    `127.0.0.1:${kcPort}:8080`,
    '--env-file',
    envFile,
    '-e',
    `KC_HOSTNAME=${idp}`,
    KEYCLOAK_IMAGE,
    'start-dev',
    '--import-realm',
  )
  docker('cp', importDir, `${kc}:/opt/keycloak/data/`)
  docker('start', kc)
  await until(
    'Keycloak and the realm',
    up(`${idp}/realms/apiary/.well-known/openid-configuration`),
  )

  const [client] = JSON.parse(
    (await admin(`/clients?clientId=${CLIENT_ID}`)).body,
  ) as { id: string }[]
  const { value: clientSecret } = JSON.parse(
    (await admin(`/clients/${client.id}/client-secret`)).body,
  ) as { value: string }

  const log = openSync(join(work, 'dashboard.log'), 'a')
  server = spawn('bun', ['run', 'start'], {
    stdio: ['ignore', log, log],
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      PORT: String(appPort),
      EXTERNAL_URL: app,
      BACKEND_URL: `http://127.0.0.1:${(backend.address() as AddressInfo).port}`,
      BACKEND_TIMEOUT_MS: '500',
      // Without it the idle limit follows that short backend timeout and cuts
      // every open stream after seconds; a deployment's is two minutes.
      BFF_IDLE_TIMEOUT_S: '120',
      APIARY_LIVE_SOCKET: bridgeSocket,
      SERVICE_TOKEN: 'checks',
      OIDC_ISSUER_URL: `${idp}/realms/apiary`,
      OIDC_ALLOW_INSECURE: '1',
      OIDC_CLIENT_ID: CLIENT_ID,
      OIDC_CLIENT_SECRET: clientSecret,
      OIDC_BINDING_SECRET: randomBytes(32).toString('hex'),
      OIDC_SESSION_REDIS_URL: `redis://127.0.0.1:${redisPort}/0`,
      OIDC_SESSION_REDIS_PASSWORD_FILE: storeSecret,
    },
  })
  await until('the dashboard', up(`${app}/healthz`))

  const viewer = await account('viewer-test', ['access'])
  const boss = await account('admin-test', ['access', 'admin'])
  const fresh = await account('first-test', ['access'], true)
  const open = async () => {
    const context = await browser.newContext()
    return { context, page: await context.newPage() }
  }

  // Sign-in, second factor and what the session holds.
  const nobody = await account('nobody-test', [])
  const one = await open()
  const first = await signIn(one.page, viewer)
  const asked = first.authorize.searchParams
  check(
    asked.get('client_id') === CLIENT_ID &&
      asked.get('code_challenge_method') === 'S256' &&
      !!asked.get('code_challenge') &&
      !!asked.get('state') &&
      !!asked.get('nonce'),
    'the sign-in asks with PKCE S256, a state and a nonce',
  )
  check(
    first.steps.includes('enrol-totp'),
    'a new account has to enrol a second factor',
  )
  const sid = (await sessionId(one.context))!
  console.log(new URL(one.page.url()).pathname, await protectedPage(sid))
  check(
    new URL(one.page.url()).pathname === '/events' &&
      opens(await protectedPage(sid)),
    'the session opens the page that asked for sign-in',
  )
  check(stored(sid)?.role === 'viewer', 'access alone is a viewer')
  check(stored(sid)?.sub === viewer.id, 'the session is keyed by the subject')

  // The gate in front of the server functions (server/serverFnGate.ts): the
  // signed-in browser's call is answered, the same call without its session
  // is not.
  // `?payload=` is the call's arguments as the client serializes them: none.
  // The call's address is read from the scripts the page loaded, and both
  // calls are made from that page: with its cookie, then without.
  const noArgs = JSON.stringify(await toJSONAsync({ data: [] }))
  const calls = await one.page.evaluate(async (payload) => {
    const named =
      /\(`getSessionUser`,[^)]*\)(?:\.middleware\([^)]*\))?\.handler\([\w$]+\(`([0-9a-f]{16,})`\)\)/
    let id = ''
    for (const { name } of performance.getEntriesByType('resource')) {
      if (!name.endsWith('.js')) continue
      id = named.exec(await (await fetch(name)).text())?.[1] ?? ''
      if (id) break
    }
    const url = `/_serverFn/${id}?${new URLSearchParams({ payload })}`
    const headers = { 'x-tsr-serverFn': 'true', 'x-csrf-token': '1' }
    const answer = async (credentials: RequestCredentials) => {
      const response = await fetch(url, { headers, credentials })
      return { status: response.status, body: await response.text() }
    }
    return {
      found: !!id,
      mine: await answer('same-origin'),
      stranger: await answer('omit'),
    }
  }, noArgs)
  check(
    calls.found &&
      calls.mine.status === 200 &&
      calls.mine.body.includes('viewer'),
    "a signed-in browser's server function call passes the gate",
  )
  check(
    calls.stranger.status === 401 &&
      calls.stranger.body === 'request: 401 expired',
    'the same call without the session gets the short 401',
  )

  const two = await open()
  const second = await signIn(two.page, boss)
  const adminSid = (await sessionId(two.context))!
  check(
    second.steps.length > 0 && stored(adminSid)?.role === 'admin',
    'access and admin is an admin',
  )

  const three = await open()
  const third = await signIn(three.page, fresh)
  check(
    third.steps.includes('update-password') &&
      !!(await sessionId(three.context)),
    'a temporary password has to be replaced before any access',
  )

  // A dashboard role is required: without one there is no session, the
  // sign-on session at Keycloak ends, and a page says so.
  const outside = await open()
  const sessionsBefore = sessionCount()
  await signIn(outside.page, nobody)
  check(
    new URL(outside.page.url()).searchParams.get('code') === 'no-access' &&
      (await outside.page.getByText('No access to the dashboard').count()) > 0,
    'an account with no dashboard role lands on the "no access" page',
  )
  check(
    (await outside.page.getByText('Ask an administrator for').count()) > 0 &&
      (await outside.page.locator('nav, a[href="/events"]').count()) === 0,
    'that page says who gives access and shows nothing of the dashboard',
  )
  check(
    !(await sessionId(outside.context)) && sessionCount() === sessionsBefore,
    'an account with no dashboard role gets no session',
  )
  const nobodySessions = JSON.parse(
    (await admin(`/users/${nobody.id}/sessions`)).body,
  ) as unknown[]
  check(
    nobodySessions.length === 0,
    "Keycloak's sign-on session of a refused account is ended",
  )
  await outside.page.getByText('Sign out', { exact: true }).click()
  await outside.page.waitForSelector('#username')
  check(
    new URL(outside.page.url()).origin === idp,
    'signing out from that page ends at the sign-in form, to use another account',
  )

  // Refusals.
  const before = sessionCount()
  await one.page.goto(first.callback)
  check(
    one.page.url().includes('code=expired') && sessionCount() === before,
    'a replayed code grants nothing',
  )
  const forged = await open()
  await forged.page.goto(`${app}/auth/callback?code=x&state=forged`)
  check(
    forged.page.url().includes('code=expired') &&
      !(await sessionId(forged.context)),
    'a forged state grants nothing',
  )
  const cross = await fetch(`${app}/auth/logout`, {
    redirect: 'manual',
    headers: {
      cookie: `${SESSION_COOKIE}=${sid}`,
      origin: 'https://elsewhere.example.test',
    },
  })
  check(
    cross.status === 403 && !!stored(sid),
    "another site's sign-out is refused and the session stays",
  )
  const half = await open()
  await half.page.goto(`${app}/auth/login`)
  await half.page.fill('#username', viewer.username)
  await half.page.fill('#password', viewer.password)
  await Promise.all([
    half.page.waitForNavigation(),
    half.page.locator('input[type="submit"], button[type="submit"]').click(),
  ])
  await half.page.goto(`${app}/events`)
  check(
    !(await sessionId(half.context)) &&
      !!(await half.page.$('#otp, #username')),
    'a password without the second factor signs nobody in',
  )

  // Changed membership and a disabled account reach a live session (#599).
  const leaver = await account('leaver-test', ['access'])
  const gone = await open()
  await signIn(gone.page, leaver)
  const leaverSid = (await sessionId(gone.context))!
  check(stored(leaverSid)?.role === 'viewer', 'a second viewer signs in')
  // A connection that stays open has to follow too (#650). Each kind is opened
  // before the change, with one account of each left as it is.
  const unchangedSid = (await sessionId(three.context))!
  const keeper = await account('keeper-test', ['access', 'admin'])
  const kept = await open()
  await signIn(kept.page, keeper)
  const feeds = {
    demoted: await liveStream(adminSid, FEED),
    removed: await liveStream(leaverSid, FEED),
    disabled: await liveStream(sid, FEED),
    unchanged: await liveStream(unchangedSid, FEED),
  }
  check(
    Object.values(feeds).every((f) => f.status === 200 && f.open()),
    'a signed-in account can open the live run feed',
  )
  const views = {
    demoted: await liveView(two.context, boss.username),
    unchanged: await liveView(kept.context, keeper.username),
  }
  check(
    (await views.demoted.state()).frames > 0 &&
      (await views.unchanged.state()).frames > 0,
    'an administrator can open the live view',
  )
  const streams = {
    demoted: await liveStream(adminSid),
    removed: await liveStream(leaverSid),
    disabled: await liveStream(sid),
    unchanged: await liveStream(unchangedSid),
  }
  check(
    Object.values(streams).every((s) => s.status === 200 && s.open()),
    'a signed-in account can open the live stream',
  )
  await setRoles(boss.id, 'DELETE', ['admin'])
  await setRoles(leaver.id, 'DELETE', ['access'])
  await admin(`/users/${viewer.id}`, 'PUT', { enabled: false })
  await sleep(62_000)
  // Nothing else is asked for these sessions yet: the streams end by their own
  // watch, two of its intervals at the latest.
  const changed = [streams.demoted, streams.removed, streams.disabled]
  for (let i = 0; i < 35 && changed.some((s) => s.open()); i++)
    await sleep(1000)
  check(
    !streams.demoted.open(),
    'a removed admin role closes the open live stream',
  )
  check(
    !streams.removed.open() && !streams.disabled.open(),
    'an account that lost access or was disabled loses its open live stream',
  )
  check(
    streams.unchanged.open(),
    'the stream of an unchanged account stays open',
  )
  streams.unchanged.stop()
  // Each connection has its own watch, so each is waited for: a view or feed
  // may close some seconds after the stream of the same account.
  const lost = [feeds.demoted, feeds.removed, feeds.disabled]
  for (let i = 0; i < 35 && lost.some((f) => f.open()); i++) await sleep(1000)
  for (let i = 0; i < 35 && (await views.demoted.state()).closed === 0; i++)
    await sleep(1000)
  check(
    !feeds.demoted.open() && !feeds.removed.open() && !feeds.disabled.open(),
    'the same changes close the open live run feed',
  )
  check(feeds.unchanged.open(), "an unchanged account's run feed stays open")
  feeds.unchanged.stop()
  // 4401 is the dashboard's own "signed out or no longer allowed".
  check(
    (await views.demoted.state()).closed === 4401,
    'a removed admin role closes the open live view',
  )
  check(
    (await views.unchanged.state()).closed === 0,
    "an unchanged administrator's live view stays open",
  )
  check(
    opens(await protectedPage(unchangedSid)) && !!stored(unchangedSid),
    'an unchanged session goes on past the token refresh',
  )
  await protectedPage(leaverSid)
  await protectedPage(adminSid)
  // The request that asks Keycloak, and any beside it, may still be served:
  // the re-check is one per session. Within seconds the cookie is refused.
  let next = await protectedPage(sid)
  for (let i = 0; i < 10 && opens(next); i++) {
    await sleep(1000)
    next = await protectedPage(sid)
  }
  check(
    stored(adminSid)?.role === 'viewer',
    'a removed admin role reaches the session within a minute',
  )
  check(
    !opens(next) && !stored(sid),
    'a disabled account loses its session within a minute',
  )
  let leaverNext = await protectedPage(leaverSid)
  for (let i = 0; i < 10 && opens(leaverNext); i++) {
    await sleep(1000)
    leaverNext = await protectedPage(leaverSid)
  }
  check(
    !opens(leaverNext) && !stored(leaverSid),
    'taking the last dashboard role away ends the session within a minute',
  )
  // Opening the stream again is decided as a fresh sign-in is.
  const demotedAgain = await liveStream(adminSid)
  const afresh = await open()
  await signIn(afresh.page, boss)
  check(
    demotedAgain.status === 200 &&
      stored(await sessionId(afresh.context))?.role === 'viewer',
    'the demoted account reconnects as a viewer, as a fresh sign-in makes it',
  )
  demotedAgain.stop()
  const removedAgain = await open()
  await signIn(removedAgain.page, leaver)
  check(
    (await liveStream(leaverSid)).status === 401 &&
      !(await sessionId(removedAgain.context)),
    'the removed account gets no stream again and no fresh session',
  )
  await admin(`/users/${viewer.id}`, 'PUT', { enabled: true })

  // Sign-out.
  const four = await open()
  await signIn(four.page, viewer)
  const leaving = (await sessionId(four.context))!
  const ends: URL[] = []
  four.page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.pathname.endsWith('/protocol/openid-connect/logout')) ends.push(url)
  })
  await four.page.goto(`${app}/events`)
  const signedOut = await liveStream(leaving)
  check(signedOut.open(), 'the live stream opens before sign-out')
  await four.page.evaluate(() => location.assign('/auth/logout'))
  // With Keycloak the signed-out address goes straight on to its form, which
  // asks for the password again because its own session ended.
  await four.page.waitForSelector('#username')
  check(
    !!ends[0]?.searchParams.get('id_token_hint'),
    "sign-out ends Keycloak's session with an id_token_hint",
  )
  check(
    !stored(leaving) && !opens(await protectedPage(leaving)),
    'the cookie saved before sign-out no longer works',
  )
  for (let i = 0; i < 20 && signedOut.open(); i++) await sleep(1000)
  check(!signedOut.open(), 'sign-out closes the open live stream')

  // The live checks' own sign-in (e2e/live/): two accounts an operator
  // excused from a second factor, before and after they get their one-time code.
  for (const [file, name, roles] of [
    ['uitest-account', 'uitest-test', ['access']],
    ['uitest-admin-account', 'uitest-admin-test', ['admin']],
  ] as const) {
    const uitest = await account(name, [...roles])
    await admin(`/users/${uitest.id}`, 'PUT', { requiredActions: [] })
    writeFileSync(
      join(work, file),
      `username=${uitest.username}\npassword=${uitest.password}\n`,
      { mode: 0o600 },
    )
  }
  const live = (script: string, ...args: string[]) => {
    const done = spawnSync('bun', [`e2e/live/${script}`, ...args], {
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        BASE_URL: app,
        STATE_DIR: work,
        CHROME_PATH:
          process.env.CHROME_PATH ??
          (existsSync('/usr/bin/google-chrome')
            ? '/usr/bin/google-chrome'
            : chromium.executablePath()),
      },
    })
    console.log(done.stdout.trim().replace(/^/gm, '      | '))
    return { ok: done.status === 0, said: done.stdout }
  }
  // A realm that asks everybody for a code sends these accounts to set one up.
  const everybody = JSON.parse(source).authenticationFlows.some(
    (flow: {
      alias: string
      authenticationExecutions: { flowAlias?: string; requirement: string }[]
    }) =>
      flow.alias === 'forms' &&
      flow.authenticationExecutions.some(
        (step) =>
          step.flowAlias === 'Browser - Conditional 2FA' &&
          step.requirement === 'REQUIRED',
      ),
  )
  const plain = live('session-refresh.ts', '--force')
  check(
    everybody
      ? !plain.ok && plain.said.includes('set up a one-time code first')
      : plain.ok,
    everybody
      ? 'the live sign-in without a code says that one has to be set up'
      : 'the live sign-in works without a code',
  )
  check(
    live('otp-enrol.ts', 'viewer').ok && live('otp-enrol.ts', 'admin').ok,
    'each test account gets its code and signs in with it',
  )
  check(
    live('session-refresh.ts', '--force').ok,
    'the live sign-in works with a code',
  )

  // The identity provider goes away, then comes back.
  const five = await open()
  await signIn(five.page, fresh)
  const lasting = (await sessionId(five.context))!
  docker('stop', kc)
  await sleep(62_000)
  check(
    opens(await protectedPage(lasting)) && !!stored(lasting),
    'an established session survives a dark identity provider',
  )
  const dark = await fetch(`${app}/auth/login`, { redirect: 'manual' })
  check(
    dark.status === 303 &&
      !(dark.headers.get('set-cookie') ?? '').includes(SESSION_COOKIE),
    'a sign-in started while it is dark sets no session',
  )
  await fetch(`${app}/auth/logout`, {
    redirect: 'manual',
    headers: { cookie: `${SESSION_COOKIE}=${lasting}`, origin: app },
  })
  check(
    !stored(lasting),
    'sign-out while it is dark still ends the session here',
  )
  docker('start', kc)
  await until(
    'Keycloak again',
    up(`${idp}/realms/apiary/.well-known/openid-configuration`),
  )
  const six = await open()
  await signIn(six.page, boss)
  check(
    !!stored(await sessionId(six.context)),
    'sign-in works again after the outage',
  )
} catch (error) {
  check(
    false,
    `the run stopped: ${error instanceof Error ? error.message : error}`,
  )
} finally {
  await browser.close()
  if (failed)
    console.log(readFileSync(join(work, 'dashboard.log'), 'utf8').slice(-4000))
  cleanup()
}
// Revisions and the outcome only, for the record of a release.
const revision = createHash('sha256').update(realmSource).digest('hex')
const built = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' })
console.log(
  `keycloak ${/:([^@]+)@/.exec(KEYCLOAK_IMAGE)?.[1]} realm sha256:${revision.slice(0, 16)} app ${built.stdout.trim()}: ${failed ? 'failed' : 'passed'}`,
)
console.log(failed ? `${failed} failed` : 'all passed')
process.exit(failed ? 1 : 0)
