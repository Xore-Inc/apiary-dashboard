// The analyst and automation actions of a sandbox run (APIARY#4370): the live
// control log (live_control.py: session, take control, hand back, added time,
// stop, idle hand-over, refusals) and the automation's own steps, as the run's
// stored result carries them (`actions` on Windows, Linux and CAPE runs), for
// the workspace's Actions tab and the report's Actions page. Pure.

export type ActionRow = {
  /** Position in the stored log (stable key). */
  id: string
  /** Epoch seconds, or null when the entry's time could not be read. */
  at: number | null
  /** The time as the log wrote it (epoch seconds or the guest's ISO stamp). */
  rawTime: string
  by: string
  actor: string
  action: string
  /** The sentence the report shows. */
  text: string
  detail: Record<string, unknown>
  /** The whole entry as stored. */
  raw: Record<string, unknown>
}

const str = (v: unknown) =>
  typeof v === 'string'
    ? v
    : typeof v === 'number' || typeof v === 'boolean'
      ? String(v)
      : ''
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** One action as a sentence. */
export function actionText(action: string, d: Record<string, unknown>): string {
  switch (action) {
    case 'session':
      return `Session started (${str(d.control_mode)}; ${str(d.drives)} drives${d.extend_max ? `; up to ${str(d.extend_max)} s may be added` : ''}${d.fixed_end ? '; the sandbox keeps its own timer' : ''})`
    case 'extend':
      return `Added ${str(d.seconds)} s`
    case 'stop':
      return `Stop (${str(d.reason)})`
    case 'take-control':
      return 'Took control'
    case 'hand-back':
      return 'Handed control back to the automation'
    case 'idle-fallback':
      return `No input for ${str(d.idle_seconds)} s: the automation took over`
    case 'refused':
      return `Refused ${str(d.request)}: ${str(d.reason)}`
    case 'session-end':
      return `Session ended (${str(d.reason)})`
    default:
      return action
  }
}

function epochOf(t: unknown): number | null {
  if (typeof t === 'number' && Number.isFinite(t)) return t
  if (typeof t === 'string' && t) {
    const parsed = Date.parse(t)
    return Number.isFinite(parsed) ? parsed / 1000 : null
  }
  return null
}

/** The stored `actions` list, every entry kept, ordered by time (entries without one last, in log order). */
export function actionRowsOf(wire: unknown): ActionRow[] {
  if (!Array.isArray(wire)) return []
  const rows = wire.filter(isRecord).map((entry, index): ActionRow => {
    const action = str(entry.action)
    const detail = isRecord(entry.detail) ? entry.detail : {}
    return {
      id: `a${index}`,
      at: epochOf(entry.t),
      rawTime: str(entry.t),
      by: str(entry.by) || 'system',
      actor: str(entry.actor),
      action,
      text: actionText(action, detail),
      detail,
      raw: entry,
    }
  })
  return rows
    .map((row, index) => ({ row, index }))
    .sort(
      (a, b) =>
        (a.row.at ?? Infinity) - (b.row.at ?? Infinity) || a.index - b.index,
    )
    .map(({ row }) => row)
}

/** A detail value as text: strings and numbers as they are, anything else as JSON. */
export function detailValue(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value)
  if (value === null || value === undefined) return '—'
  return JSON.stringify(value)
}

const CONTROL_LABEL: Record<string, string> = {
  automatic: 'Automatic: the automation drives for the whole run',
  manual:
    'Manual: the analyst drives; the automation takes over when the analyst goes idle',
  hybrid:
    'Hybrid: the automation drives; the analyst can take control and hand it back',
}

export const controlModeLabel = (mode: string): string =>
  CONTROL_LABEL[mode] ?? (mode || 'Not recorded')
