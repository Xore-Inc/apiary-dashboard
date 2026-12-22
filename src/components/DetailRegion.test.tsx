// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DetailRegion, SplitDetail, useReturnFocus } from './DetailRegion'

let width = 1600
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  Element.prototype.scrollIntoView = vi.fn()
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(
    () => width,
  )
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function Page({ open, listed = true }: { open?: number; listed?: boolean }) {
  useReturnFocus(open, (closed) => `#row-${closed}`)
  return (
    <SplitDetail
      wideAt={1000}
      record={open}
      list={listed && <button id="row-3">Row 3</button>}
      detail={
        <DetailRegion
          record={open ?? 0}
          title={`Record ${open}`}
          back="Back to the list"
          onBack={() => {}}
        >
          text
        </DetailRegion>
      }
    />
  )
}

it('shows the record beside its list where both fit, and alone where not', () => {
  width = 1600
  const { unmount } = render(<Page open={3} />)
  expect(screen.getByText('Row 3')).toBeTruthy()
  expect(document.activeElement?.textContent).toBe('Record 3')
  unmount()
  width = 390
  render(<Page open={3} />)
  expect(screen.queryByText('Row 3')).toBeNull()
  expect(screen.getByRole('button', { name: 'Back to the list' })).toBeTruthy()
})

it('gives the focus back to the row, also when the list comes back later', async () => {
  width = 390
  const { rerender } = render(<Page open={3} />)
  rerender(<Page listed={false} />)
  expect(document.activeElement).toBe(document.body)
  await act(async () => rerender(<Page />))
  expect(document.activeElement?.id).toBe('row-3')
})
