// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import type { FileDispositionsWire } from '#/data/contracts/operations'
import { FileDispositions } from './FileDispositions'

afterEach(cleanup)

const importer: NonNullable<FileDispositionsWire['importer']> = {
  as_of: '2027-01-01T12:00:00Z',
  stale: false,
  waiting: 5000,
  waiting_max: 5000,
  oldest_since: '2027-01-01T09:00:00Z',
  reading_paused: true,
  refused: 2,
  gone: 1,
  unread_logs_removed: 3,
}
const empty = { observed: 0, outcomes: [] }

describe('FileDispositions', () => {
  it('says that unread counts are unread, not zero', () => {
    render(<FileDispositions data={null} />)
    expect(screen.getByText('These counts could not be read.')).toBeTruthy()
  })

  it("lists the backend's outcomes in its words", () => {
    render(
      <FileDispositions
        data={{
          observed: 3,
          outcomes: [{ outcome: 'unresolved', label: 'Unexplained', files: 3 }],
        }}
      />,
    )
    expect(screen.getByText('Unexplained')).toBeTruthy()
  })

  it('shows a full waiting list with its count and oldest entry', () => {
    const { container } = render(
      <FileDispositions data={{ ...empty, importer }} />,
    )
    expect(screen.getByText('The waiting list is full')).toBeTruthy()
    expect(container.textContent).toContain('5,000 of 5,000')
    expect(container.textContent).toContain('oldest since')
    expect(container.textContent).toContain('2 refused by the store')
    expect(container.textContent).toContain('1 given up')
    expect(container.textContent).toContain('3 logs removed before')
    // The sensor's retention removes what the importer has not read.
    expect(container.textContent).not.toContain('Nothing is dropped')
  })

  it('says when the importer has not reported, or not lately', () => {
    const { rerender } = render(<FileDispositions data={empty} />)
    expect(screen.getByText('The importer has not reported.')).toBeTruthy()
    rerender(
      <FileDispositions
        data={{
          ...empty,
          importer: {
            ...importer,
            stale: true,
            waiting: 0,
            oldest_since: null,
            reading_paused: false,
          },
        }}
      />,
    )
    expect(screen.getByText('The importer has stopped reporting')).toBeTruthy()
    expect(screen.queryByText('The waiting list is full')).toBeNull()
  })
})
