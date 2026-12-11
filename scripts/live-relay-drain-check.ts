// APIARY#4324: what the live relay does when its server is told to stop, run against the
// real relay code (src/server/liveRelay.ts) on a local Bun server with a stand-in bridge on
// a unix socket. One round: a browser-side WebSocket opens a live session through the relay,
// the bridge answers OK and sends frames, the server drains (what server.ts does on SIGTERM),
// the client must see close code 1012 "dashboard restarting", and a new upgrade must be
// refused with 503. No dashboard session, no sandbox: it runs anywhere with bun.
//
//   bun scripts/live-relay-drain-check.ts [rounds]      default 10; every round must pass
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

process.env.EXTERNAL_URL = 'http://relay.test'
const rounds = Number(process.argv[2] ?? 10)
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
const token = `${b64({ run: `run_${'a'.repeat(64)}`, route: 'linux-sandbox', actor: 'check', mode: 'view', exp: 9999999999 })}.${'s'.repeat(43)}`

async function round(n: number): Promise<string | null> {
  // The relay module keeps module-level state (draining), so each round loads a fresh copy.
  const { drainLive, liveWebSocket, upgradeLive, CLOSE_RESTARTING } =
    await import(`../src/server/liveRelay.ts?round=${n}`)
  const dir = mkdtempSync(join(tmpdir(), 'live-drain-'))
  const socketPath = join(dir, 'bridge.sock')
  const bridge = Bun.listen<{
    greeted: boolean
    timer?: ReturnType<typeof setInterval>
  }>({
    unix: socketPath,
    socket: {
      open(sock) {
        sock.data = { greeted: false }
      },
      data(sock) {
        if (!sock.data.greeted) {
          sock.data.greeted = true
          sock.write('OK view 600\n')
          const timer = setInterval(() => sock.write(new Uint8Array(512)), 50)
          sock.data.timer = timer
        }
      },
      close(sock) {
        if (sock.data.timer) clearInterval(sock.data.timer)
      },
    },
  })
  const server = Bun.serve({
    port: 0,
    websocket: liveWebSocket(socketPath),
    fetch: async (req, srv) =>
      (await upgradeLive(req, srv as never, async () => ({
        ok: true,
        session: 'check-session',
      }))) ?? undefined,
  })
  try {
    const url = `ws://127.0.0.1:${server.port}/`
    const ws = new WebSocket(url, {
      protocols: ['apiary-live.v1', token],
      headers: { origin: 'http://relay.test' },
    } as never)
    let frames = 0
    const closed = new Promise<{ code: number; reason: string }>((resolve) =>
      ws.addEventListener('close', (e) =>
        resolve({ code: e.code, reason: e.reason }),
      ),
    )
    ws.binaryType = 'arraybuffer'
    ws.addEventListener('message', () => (frames += 1))
    await new Promise<void>((resolve, reject) => {
      ws.addEventListener('open', () => resolve())
      ws.addEventListener('error', () =>
        reject(new Error('WebSocket did not open')),
      )
    })
    const until = Date.now() + 3000
    while (frames < 5 && Date.now() < until) await Bun.sleep(20)
    if (frames < 5) return `only ${frames} frames before the drain`
    const drained = drainLive()
    if (drained !== 1) return `drainLive closed ${drained} sessions, expected 1`
    const end = await Promise.race([closed, Bun.sleep(3000).then(() => null)])
    if (!end) return 'the client was not closed by the drain'
    if (end.code !== CLOSE_RESTARTING)
      return `closed with ${end.code} ${end.reason}, expected ${CLOSE_RESTARTING}`
    const again = await fetch(`http://127.0.0.1:${server.port}/`, {
      headers: {
        upgrade: 'websocket',
        connection: 'upgrade',
        origin: 'http://relay.test',
        'sec-websocket-protocol': `apiary-live.v1, ${token}`,
        'sec-websocket-key': Buffer.from(
          crypto.getRandomValues(new Uint8Array(16)),
        ).toString('base64'),
        'sec-websocket-version': '13',
      },
    })
    if (again.status !== 503)
      return `a new live view while draining answered ${again.status}, expected 503`
    return null
  } finally {
    server.stop(true)
    bridge.stop(true)
    rmSync(dir, { recursive: true, force: true })
  }
}

let failed = 0
for (let n = 1; n <= rounds; n += 1) {
  const problem = await round(n)
  console.log(
    problem
      ? `FAIL round ${n}: ${problem}`
      : `PASS round ${n}: 1012 on drain, 503 for a new live view`,
  )
  if (problem) failed += 1
}
console.log(
  failed
    ? `${failed} of ${rounds} rounds failed`
    : `all ${rounds} rounds passed`,
)
process.exit(failed ? 1 : 0)
