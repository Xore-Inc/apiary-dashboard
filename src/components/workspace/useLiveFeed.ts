// The live workspace's feed (APIARY#4338): one EventSource on
// /api/live-feed/<run>/<analyzer>, folded into the workspace model. Events are
// pushed by the server (no polling) and applied in batches, at most a few
// times a second, so a busy run does not re-render the page per packet.
import { useEffect, useRef, useState } from 'react'
import { applyEvents, emptyWorkspace } from '#/lib/liveWorkspace'
import type { WorkspaceState } from '#/lib/liveWorkspace'

const FLUSH_MS = 250
const RETRY_MS = 4000
/** Live-feed answers that will not change on a retry. */
const FINAL = new Set([400, 401, 403, 404])

export type FeedHealth =
  | 'connecting'
  | 'open'
  | 'retrying'
  | 'closed'
  | 'refused'

export function useLiveFeed(
  runId: string,
  analyzerId: string,
  enabled: boolean,
): { state: WorkspaceState; health: FeedHealth; refusal: string } {
  const [state, setState] = useState<WorkspaceState>(emptyWorkspace)
  const [health, setHealth] = useState<FeedHealth>('connecting')
  const [refusal, setRefusal] = useState('')
  const pending = useRef<Array<Record<string, unknown>>>([])
  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') return
    let source: EventSource | undefined
    let retry: ReturnType<typeof setTimeout> | undefined
    let ended = false
    let closed = false
    const asking = new AbortController()
    const url = `/api/live-feed/${encodeURIComponent(runId)}/${encodeURIComponent(analyzerId)}`
    const flush = setInterval(() => {
      if (!pending.current.length) return
      const batch = pending.current
      pending.current = []
      setState((s) => applyEvents(s, batch))
    }, FLUSH_MS)
    const open = () => {
      source?.close()
      setHealth('connecting')
      source = new EventSource(url)
      source.addEventListener('grant', (m) =>
        pending.current.push({
          k: 'grant',
          ...(JSON.parse((m as MessageEvent<string>).data) as Record<
            string,
            unknown
          >),
        }),
      )
      source.onopen = () => setHealth('open')
      source.onmessage = (m: MessageEvent<string>) => {
        try {
          const event = JSON.parse(m.data) as Record<string, unknown>
          if (event.k === 'end') ended = true
          pending.current.push(event)
        } catch {
          /* a cut frame; the next one is whole */
        }
      }
      source.onerror = () => {
        if (closed) return
        if (ended) {
          source?.close()
          setHealth('closed')
          return
        }
        if (source?.readyState === EventSource.CLOSED) {
          // The server refused (run over, no access, host busy): ask once why,
          // then try again later in case the run is just starting.
          setHealth('retrying')
          fetch(url, {
            headers: { accept: 'text/event-stream' },
            signal: asking.signal,
          }).then(
            async (r) => {
              if (r.ok) {
                void r.body?.cancel()
                if (!closed) retry = setTimeout(open, RETRY_MS)
                return
              }
              const why = (await r.text().catch(() => '')).slice(0, 300)
              if (closed) return
              setRefusal(why || `the live feed answered ${r.status}`)
              // A final answer is not retried: no access, no such run, or the
              // backend's 400 (the run is over, or has no live workspace;
              // dash#619), after which the page loads the recording instead.
              const final = FINAL.has(r.status)
              setHealth(final ? 'refused' : 'retrying')
              if (!final) retry = setTimeout(open, RETRY_MS * 3)
            },
            // The question itself failed (offline, a deploy): try again.
            () => {
              if (!closed) retry = setTimeout(open, RETRY_MS * 3)
            },
          )
          return
        }
        setHealth('retrying')
      }
    }
    open()
    return () => {
      closed = true
      asking.abort()
      pending.current = []
      clearInterval(flush)
      clearTimeout(retry)
      source?.close()
    }
  }, [runId, analyzerId, enabled])
  return { state, health, refusal }
}
