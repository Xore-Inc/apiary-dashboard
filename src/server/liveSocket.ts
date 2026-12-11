// The live workspace's link to the sandbox host (APIARY#4338): the live
// bridge's unix socket (APIARY sandbox/live/live_bridge.py), mounted into this
// container only. Three protocols beside the screen relay (liveRelay.ts):
//
//   APIARY-FEED/1 <token>            -> "OK feed <s>" then JSON lines until the run ends
//   APIARY-STREAM/1 <token> <conn>   -> "OK stream" then one JSON line
//   APIARY-CTL/1 <token>             -> "OK <json>" | "ERR <code> <reason>"
//
// The tokens are minted by the backend (live_view.rs) for one run and checked
// by the host; this tier never sees the key. The feed is relayed as
// Server-Sent Events with real backpressure: the socket is paused while more
// than HIGH bytes wait for the browser and resumed below LOW, so a slow page
// slows the host's own file reading instead of growing a queue here.
import { createConnection } from 'node:net'
import type { Socket } from 'node:net'

export const socketPath = () =>
  process.env.APIARY_LIVE_SOCKET ?? '/run/apiary-live/bridge.sock'
const TOKEN = /^[A-Za-z0-9_-]{16,1800}\.[A-Za-z0-9_-]{16,128}$/
const CONN = /^(tcp|udp)-[0-9a-f]{14}$/
const HIGH = 1024 * 1024
const LOW = 256 * 1024
const MAX_LINE = 2 * 1024 * 1024
const MAX_ONESHOT = 24 * 1024 * 1024
const CONNECT_MS = 5000
const HEARTBEAT_MS = 15000

export class LiveHostError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message)
  }
}

/** "ERR <code> <reason>" as an error the page can show. */
export function refusalOf(line: string): LiveHostError {
  const [, code = 'refused', ...rest] = line.trim().split(' ')
  return new LiveHostError(
    code,
    rest.join(' ') || 'refused by the sandbox host',
  )
}

function connect(path: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ path })
    const timer = setTimeout(() => {
      socket.destroy()
      reject(
        new LiveHostError('unreachable', 'the sandbox host did not answer'),
      )
    }, CONNECT_MS)
    socket.once('connect', () => {
      clearTimeout(timer)
      resolve(socket)
    })
    socket.once('error', () => {
      clearTimeout(timer)
      reject(
        new LiveHostError(
          'unreachable',
          'the sandbox host is not reachable from this dashboard',
        ),
      )
    })
  })
}

/** Sends one hello and reads everything the host answers until it closes. */
export async function oneShot(
  hello: string,
  path = socketPath(),
): Promise<string> {
  const socket = await connect(path)
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    socket.setTimeout(120_000, () => socket.destroy(new Error('timeout')))
    socket.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_ONESHOT) {
        socket.destroy()
        reject(
          new LiveHostError(
            'too-large',
            'the answer is larger than this dashboard relays',
          ),
        )
        return
      }
      chunks.push(chunk)
    })
    socket.on('error', () =>
      reject(
        new LiveHostError(
          'unreachable',
          'the sandbox host closed the connection',
        ),
      ),
    )
    socket.on('close', () => resolve(Buffer.concat(chunks).toString('utf8')))
    socket.write(hello)
  })
}

export type ControlAnswer = {
  queued: string
  seconds: number
  ends_by: number | null
  cap_ends_by: number | null
  mode: string
}

export async function sendControl(
  token: string,
  path = socketPath(),
): Promise<ControlAnswer> {
  if (!TOKEN.test(token))
    throw new LiveHostError('token', 'malformed control token')
  const answer =
    (await oneShot(`APIARY-CTL/1 ${token}\n`, path)).split('\n')[0] ?? ''
  if (!answer.startsWith('OK ')) throw refusalOf(answer)
  return JSON.parse(answer.slice(3)) as ControlAnswer
}

export async function fetchStream(
  token: string,
  conn: string,
  path = socketPath(),
): Promise<unknown> {
  if (!TOKEN.test(token))
    throw new LiveHostError('token', 'malformed feed token')
  if (!CONN.test(conn))
    throw new LiveHostError('conn', 'malformed connection id')
  const answer = await oneShot(`APIARY-STREAM/1 ${token} ${conn}\n`, path)
  const cut = answer.indexOf('\n')
  const first = cut < 0 ? answer : answer.slice(0, cut)
  if (first.trim() !== 'OK stream') throw refusalOf(first)
  return JSON.parse(answer.slice(cut + 1))
}

/**
 * Opens the run's feed and hands back an SSE body: the `prelude` frames first
 * (the grant), then one `data:` frame per host line. Resolves once the host has
 * accepted the token; rejects with its refusal otherwise.
 */
export async function openFeed(
  token: string,
  prelude: string[],
  signal: AbortSignal,
  path = socketPath(),
): Promise<ReadableStream<Uint8Array>> {
  if (!TOKEN.test(token))
    throw new LiveHostError('token', 'malformed feed token')
  const socket = await connect(path)
  const encoder = new TextEncoder()
  const queue: Uint8Array[] = []
  let queued = 0
  let pending = ''
  let done = false
  let wake: (() => void) | undefined
  const notify = () => {
    const w = wake
    wake = undefined
    w?.()
  }
  const push = (frame: string) => {
    const bytes = encoder.encode(frame)
    queue.push(bytes)
    queued += bytes.length
    if (queued > HIGH) socket.pause()
    notify()
  }
  const accepted = await new Promise<string>((resolve, reject) => {
    let head = ''
    const onData = (chunk: Buffer) => {
      head += chunk.toString('utf8')
      const cut = head.indexOf('\n')
      if (cut < 0) {
        if (head.length > 4096)
          reject(
            new LiveHostError('hello', 'the sandbox host sent no greeting'),
          )
        return
      }
      socket.off('data', onData)
      const first = head.slice(0, cut)
      if (!first.startsWith('OK feed')) {
        socket.destroy()
        reject(refusalOf(first))
        return
      }
      resolve(head.slice(cut + 1))
    }
    socket.on('data', onData)
    socket.once('close', () =>
      reject(new LiveHostError('closed', 'the sandbox host closed the feed')),
    )
    socket.write(`APIARY-FEED/1 ${token}\n`)
  })
  for (const frame of prelude) push(frame)
  const take = (text: string) => {
    pending += text
    let cut = pending.indexOf('\n')
    while (cut >= 0) {
      const line = pending.slice(0, cut)
      pending = pending.slice(cut + 1)
      if (line && line.length <= MAX_LINE) push(`data: ${line}\n\n`)
      cut = pending.indexOf('\n')
    }
    if (pending.length > MAX_LINE) pending = ''
  }
  take(accepted)
  socket.on('data', (chunk: Buffer) => take(chunk.toString('utf8')))
  const finish = () => {
    if (done) return
    done = true
    notify()
  }
  socket.on('close', finish)
  socket.on('error', finish)
  const heartbeat = setInterval(() => push(': keep-alive\n\n'), HEARTBEAT_MS)
  const stop = () => {
    clearInterval(heartbeat)
    socket.destroy()
    finish()
  }
  signal.addEventListener('abort', stop, { once: true })
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      while (!queue.length && !done) await new Promise<void>((r) => (wake = r))
      const next = queue.shift()
      if (next) {
        queued -= next.length
        if (queued < LOW && socket.isPaused()) socket.resume()
        controller.enqueue(next)
        return
      }
      clearInterval(heartbeat)
      controller.close()
    },
    cancel() {
      stop()
    },
  })
}
