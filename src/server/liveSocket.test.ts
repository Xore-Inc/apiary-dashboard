import { createServer } from 'node:net'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { fetchStream, openFeed, sendControl } from './liveSocket'

const TOKEN = `${'a'.repeat(40)}.${'b'.repeat(43)}`
const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

function host(
  answer: (hello: string, write: (s: string) => void, end: () => void) => void,
): string {
  const dir = mkdtempSync(join(tmpdir(), 'live-sock-'))
  dirs.push(dir)
  const path = join(dir, 's.sock')
  const server = createServer((sock) => {
    let buf = ''
    sock.on('data', (c) => {
      buf += c.toString()
      if (buf.includes('\n'))
        answer(
          buf.split('\n')[0],
          (s) => sock.write(s),
          () => sock.end(),
        )
    })
  })
  server.listen(path)
  return path
}

describe('the sandbox host link', () => {
  it('sends a control token and reads the answer', async () => {
    const path = host((hello, write, end) => {
      expect(hello).toBe(`APIARY-CTL/1 ${TOKEN}`)
      write(
        'OK {"queued":"extend","seconds":60,"ends_by":5,"cap_ends_by":9,"mode":"automation"}\n',
      )
      end()
    })
    expect((await sendControl(TOKEN, path)).queued).toBe('extend')
  })

  it('turns a refusal into an error with its reason', async () => {
    const path = host((_h, write, end) => {
      write('ERR not-controllable this run is automatic\n')
      end()
    })
    await expect(sendControl(TOKEN, path)).rejects.toThrow(
      'this run is automatic',
    )
  })

  it('reads one stream and refuses a malformed connection id', async () => {
    const path = host((hello, write, end) => {
      expect(hello).toBe(`APIARY-STREAM/1 ${TOKEN} tcp-0123456789abcd`)
      write('OK stream\n{"conn":"tcp-0123456789abcd","messages":[]}\n')
      end()
    })
    expect(await fetchStream(TOKEN, 'tcp-0123456789abcd', path)).toEqual({
      conn: 'tcp-0123456789abcd',
      messages: [],
    })
    await expect(fetchStream(TOKEN, '../x', path)).rejects.toThrow('malformed')
  })

  it('relays the feed as server-sent events after the prelude', async () => {
    const path = host((_h, write, end) => {
      write('OK feed 100\n{"k":"hello"}\n{"k":"dns"')
      setTimeout(() => {
        write(',"qname":"x"}\n')
        end()
      }, 20)
    })
    const body = await openFeed(
      TOKEN,
      ['event: grant\ndata: {}\n\n'],
      new AbortController().signal,
      path,
    )
    const text = await new Response(body).text()
    expect(text).toBe(
      'event: grant\ndata: {}\n\ndata: {"k":"hello"}\n\ndata: {"k":"dns","qname":"x"}\n\n',
    )
  })
})
