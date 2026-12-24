// @vitest-environment jsdom
import { pixel, Table } from '@astryxdesign/core/Table'
import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { useDeskWidths, wholeValues } from './columns'
import type { RoomyColumn } from './columns'

type Row = Record<string, unknown> & { id: string; kind: string; note: string }

const columns: RoomyColumn<Row>[] = [
  { key: 'kind', header: 'Kind', width: pixel(104), deskWidth: 160 },
  { key: 'note', header: 'Note', width: pixel(104) },
]

function Records() {
  return (
    <Table
      data={[{ id: '1', kind: 'POSIX shell script', note: 'a long note' }]}
      columns={useDeskWidths(columns)}
      idKey="id"
      textOverflow="truncate"
      plugins={{ whole: wholeValues<Row>() }}
    />
  )
}

// A column that names a `deskWidth` holds a value that is never cut, also
// where the table itself would cut a plain cell (dash#830/#834).
test('a value column wraps, with or without a renderer of its own', () => {
  render(<Records />)
  const kind = screen.getByText('POSIX shell script')
  expect(kind.tagName).toBe('TD')
  expect(kind.className).toContain('whitespace-normal')
  // Its neighbour is cut by the table as before.
  expect(screen.getByText('a long note').tagName).not.toBe('TD')
})
