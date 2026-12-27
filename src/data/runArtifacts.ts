// A finished sandbox run's recorded files (APIARY#4338 addendum 2), read in
// the browser from this server's /api/run-artifact stream route, which hands
// the mounted backend's file through without buffering it (the same route the
// PCAP download and the recording use; admin or the run's owner). These are
// files, some of them large (a recorded feed is up to 48 MiB), so they do not
// travel as a server function's JSON: each is fetched once and kept in the
// TanStack Query cache for the page's life. A run that kept no such file
// answers null, never an error; the recorded feed answers the backend's
// reason instead (dash#619), which the live view shows as it is.
import { useQuery } from '@tanstack/react-query'
import type { LiveStream } from '#/data/types'
import { parseRecorded } from '#/lib/replay'
import type { Recorded } from '#/lib/replay'
import { webPagesOf } from '#/lib/webPages'
import type { BodyRef, WebPages } from '#/lib/webPages'

const href = (runId: string, analyzer: string, kind: string) =>
  `/api/run-artifact/${encodeURIComponent(runId)}/${encodeURIComponent(analyzer)}/${encodeURIComponent(kind)}`

export const artifactHref = href

async function fetchText(
  url: string,
  signal?: AbortSignal,
): Promise<string | null> {
  const r = await fetch(url, { signal, credentials: 'same-origin' })
  if (r.status === 404) return null
  if (!r.ok)
    throw new Error(
      `${url}: ${r.status} ${(await r.text().catch(() => '')).slice(0, 200)}`,
    )
  return r.text()
}

/** Why the run has no such file, as the backend wrote it (dash#619):
 * `not_captured` (it never will) or `pending` (written when the run ends). */
export interface MissingArtifact {
  state: 'not_captured' | 'pending'
  text: string
}

/** The file's text and revision, or the backend's reason it has none. */
async function fetchOrReason(
  url: string,
  signal?: AbortSignal,
): Promise<{ text: string; revision: string } | { missing: MissingArtifact }> {
  const r = await fetch(url, { signal, credentials: 'same-origin' })
  if (r.status === 404) {
    const body = (await r.json().catch(() => null)) as {
      error?: unknown
      state?: unknown
    } | null
    return {
      missing: {
        state: body?.state === 'pending' ? 'pending' : 'not_captured',
        text: typeof body?.error === 'string' ? body.error : '',
      },
    }
  }
  if (!r.ok)
    throw new Error(
      `${url}: ${r.status} ${(await r.text().catch(() => '')).slice(0, 200)}`,
    )
  return {
    text: await r.text(),
    revision: r.headers.get('x-artifact-revision') ?? '',
  }
}

const KEEP = {
  staleTime: Infinity,
  gcTime: 30 * 60_000,
  retry: 1,
  refetchOnWindowFocus: false,
} as const

/** The run's recorded feed, or the backend's reason it has none (a Linux
 * run, an older run, one still running). */
export function useRecordedFeed(
  runId: string,
  analyzer: string,
  enabled: boolean,
) {
  return useQuery<
    { recorded: Recorded; revision: string } | { missing: MissingArtifact }
  >({
    queryKey: ['runArtifact', runId, analyzer, 'feed'],
    queryFn: async ({ signal }) => {
      const answer = await fetchOrReason(href(runId, analyzer, 'feed'), signal)
      return 'missing' in answer
        ? answer
        : {
            recorded: parseRecorded(answer.text),
            revision: answer.revision,
          }
    },
    enabled: enabled && Boolean(runId),
    ...KEEP,
  })
}

/** The run's web-page analysis, or null (not a URL run, or an older one). */
export function useWebPages(runId: string, analyzer: string, enabled = true) {
  return useQuery<WebPages | null>({
    queryKey: ['runArtifact', runId, analyzer, 'webpages'],
    queryFn: async ({ signal }) => {
      const text = await fetchText(href(runId, analyzer, 'webpages'), signal)
      return text === null ? null : webPagesOf(JSON.parse(text))
    },
    enabled: enabled && Boolean(runId),
    ...KEEP,
  })
}

/** One connection's bytes from the recorded streams (the stream viewer's shape). */
export function useRecordedStream(
  runId: string,
  analyzer: string,
  conn: string | null,
) {
  return useQuery<LiveStream | null>({
    queryKey: ['runArtifact', runId, analyzer, `stream-${conn ?? ''}`],
    queryFn: async ({ signal }) => {
      const text = await fetchText(
        href(runId, analyzer, `stream-${conn}`),
        signal,
      )
      if (text === null)
        return {
          error:
            'this connection carried no kept payload (or was over the recording limits)',
          messages: [],
        } as unknown as LiveStream
      const answer = JSON.parse(text) as LiveStream
      return {
        ...answer,
        messages: Array.isArray(answer.messages) ? answer.messages : [],
      }
    },
    enabled: Boolean(conn && runId),
    ...KEEP,
  })
}

/** One body out of the run's bodies file, by its byte range. */
export function useBody(runId: string, analyzer: string, ref: BodyRef | null) {
  const ok = Boolean(ref && ref.offset !== null && ref.len > 0)
  return useQuery<Uint8Array | null>({
    queryKey: [
      'runArtifact',
      runId,
      analyzer,
      'bodies',
      ref?.offset ?? -1,
      ref?.len ?? 0,
    ],
    queryFn: async ({ signal }) => {
      if (!ref || ref.offset === null) return null
      const r = await fetch(href(runId, analyzer, 'bodies'), {
        signal,
        credentials: 'same-origin',
        headers: { range: `bytes=${ref.offset}-${ref.offset + ref.len - 1}` },
      })
      if (r.status === 404) return null
      if (r.status !== 206 && r.status !== 200)
        throw new Error(`bodies: ${r.status}`)
      const bytes = new Uint8Array(await r.arrayBuffer())
      return r.status === 200
        ? bytes.subarray(ref.offset, ref.offset + ref.len)
        : bytes
    },
    enabled: ok,
    ...KEEP,
  })
}
