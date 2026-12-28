/**
 * Operator uploads from the run dialog (APIARY#4222, #4223): the file goes to
 * the dashboard's own upload route as the request body, which streams it to
 * the backend. The route is same-origin only and admin only; the custom
 * header makes a cross-site form unable to send it without a preflight.
 */
import type { PayloadUpload, RunTool } from '#/data/types'

type ClassificationWire = { code: string }

/** The submission a chosen file belongs to until it was answered. Sending it
 * again after an interruption names the same one, so the backend keeps one
 * receipt (APIARY#4698). */
const submissions = new WeakMap<File, string>()

async function post(
  kind: 'sample' | 'tool',
  file: File,
): Promise<Record<string, unknown>> {
  const submission = submissions.get(file) ?? crypto.randomUUID()
  submissions.set(file, submission)
  const response = await fetch(
    `/api/upload/${kind}?${new URLSearchParams({ filename: file.name, submission })}`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/octet-stream',
        'x-apiary-upload': '1',
      },
      body: file,
      credentials: 'same-origin',
    },
  )
  const body = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >
  // Taken or refused for good: the same file again is a submission of its own.
  if (response.status < 500 && response.status !== 429) submissions.delete(file)
  if (!response.ok)
    throw new Error(
      typeof body.error === 'string'
        ? body.error
        : `Upload refused (${response.status}).`,
    )
  return body
}

export async function uploadTool(file: File): Promise<RunTool> {
  const tool = (await post('tool', file)).tool as {
    sha256: string
    name: string
    size: number
    kind: string
  }
  return {
    sha256: tool.sha256,
    name: tool.name,
    size: tool.size,
    kind: tool.kind,
  }
}

export async function uploadSample(file: File): Promise<PayloadUpload> {
  const body = await post('sample', file)
  const payload = body.payload as {
    sha256: string
    size: number
    name: string
    new: boolean
    classification: ClassificationWire
  }
  const email = body.email as null | {
    format: string
    subject: string
    from: string
    attachments: Array<{
      sha256?: string
      name: string
      size?: number
      classification?: ClassificationWire
      error?: string
    }>
    urls: string[]
    skipped: string[]
  }
  return {
    sha256: payload.sha256,
    size: payload.size,
    name: payload.name,
    kind: payload.classification.code,
    isNew: payload.new,
    email: email
      ? {
          format: email.format,
          subject: email.subject,
          from: email.from,
          attachments: email.attachments.map((a) => ({
            sha256: a.sha256 ?? '',
            name: a.name,
            size: a.size ?? 0,
            kind: a.classification?.code ?? '',
            ...(a.error ? { error: a.error } : {}),
          })),
          urls: email.urls,
          skipped: email.skipped,
        }
      : null,
  }
}
