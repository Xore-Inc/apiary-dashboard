// Browser downloads for the event explorer.

function download(filename: string, type: string, body: string | Blob) {
  const url = URL.createObjectURL(new Blob([body], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

function csvCell(value: unknown): string {
  const text = Array.isArray(value)
    ? value.join(' ')
    : value === undefined || value === null
      ? ''
      : String(value)
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/** Rows as CSV, one column per key, quoted where a value needs it. */
export function toCsv<T extends Record<string, unknown>>(
  rows: T[],
  columns: Array<keyof T & string>,
): string {
  const lines = [
    columns.join(','),
    ...rows.map((row) =>
      columns.map((column) => csvCell(row[column])).join(','),
    ),
  ]
  return `${lines.join('\n')}\n`
}

export function downloadJson(filename: string, value: unknown) {
  download(filename, 'application/json', JSON.stringify(value, null, 2))
}

/** One authenticated response supplies both the original file and its status. */
export async function downloadEvents(href: string): Promise<string> {
  const response = await fetch(href, { cache: 'no-store', redirect: 'error' })
  if (
    !response.ok ||
    response.headers.get('content-type')?.split(';')[0] !== 'text/csv'
  )
    throw new Error('CSV unavailable')
  const rows = response.headers.get('x-export-rows')
  const limit = response.headers.get('x-export-limit')
  const state = response.headers.get('x-export-state')
  download('events.csv', 'text/csv', await response.blob())
  if (!rows || !limit || !/^\d+$/.test(rows) || !/^[1-9]\d*$/.test(limit))
    return 'CSV downloaded. Completeness unknown.'
  const summary = `${rows} ${rows === '1' ? 'row' : 'rows'} exported (limit ${limit}).`
  if (state === 'limited')
    return `CSV limited. ${summary} More matches exist. Narrow the filters to export fewer rows.`
  if (state === 'complete') return `CSV complete. ${summary}`
  return `CSV completeness unknown. ${summary}`
}
