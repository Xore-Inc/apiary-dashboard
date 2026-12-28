// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { FileDispositions } from './FileDispositions'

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
})
