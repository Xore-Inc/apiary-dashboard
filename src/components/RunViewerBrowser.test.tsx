// @vitest-environment jsdom
// apiary-dashboard#735: what each step in the Browser data tab does to the
// address, and so to Back: switching and picking take the current entry's
// place, following a step to what it came from is a step Back undoes.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { BrowserData } from './RunViewerBrowser'
import type { Place } from './RunViewer'

vi.mock('#/components/RunViewerPages', () => ({ BrowserPages: () => 'pages' }))
vi.mock('#/components/RunViewerNavigation', () => ({
  RunViewerNavigation: (p: {
    onSelect: (key: string) => void
    onFollow: (key: string) => void
    onClose: () => void
  }) => (
    <>
      <button onClick={() => p.onSelect('n2')}>pick</button>
      <button onClick={() => p.onFollow('n1')}>follow</button>
      <button onClick={p.onClose}>close</button>
    </>
  ),
}))
afterEach(cleanup)

it('keeps the address in step with the view and the picked step', () => {
  const place = { go: vi.fn(), open: vi.fn() }
  const show = (nav?: 'tree') => (
    <BrowserData
      runId="run"
      analyzerId="windows-sandbox"
      place={{ ...place, nav } as unknown as Place}
    />
  )
  const view = render(show())
  expect(screen.getByText('pages')).toBeTruthy()
  fireEvent.click(screen.getByRole('radio', { name: 'How they were reached' }))
  expect(place.go).toHaveBeenLastCalledWith({ nav: 'tree' })

  view.rerender(show('tree'))
  fireEvent.click(screen.getByText('pick'))
  expect(place.go).toHaveBeenLastCalledWith({ visit: 'n2' })
  expect(place.open).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('follow'))
  expect(place.open).toHaveBeenLastCalledWith({ visit: 'n1' })
  fireEvent.click(screen.getByText('close'))
  expect(place.go).toHaveBeenLastCalledWith({ visit: null })
  fireEvent.click(screen.getByRole('radio', { name: 'Pages' }))
  expect(place.go).toHaveBeenLastCalledWith({ nav: null })
})
