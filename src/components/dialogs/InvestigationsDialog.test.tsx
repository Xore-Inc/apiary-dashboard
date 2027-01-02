// @vitest-environment jsdom
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { useState, useSyncExternalStore } from 'react'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { customSpan } from '#/lib/range'
import {
  getInvestigations,
  getServerInvestigations,
  subscribe,
} from '#/lib/investigations'
import { InvestigationsDialog } from './InvestigationsDialog'

beforeEach(() => localStorage.clear())
afterEach(cleanup)

function Page() {
  const [open, setOpen] = useState(true)
  const list = useSyncExternalStore(
    subscribe,
    getInvestigations,
    getServerInvestigations,
  )
  return (
    <InvestigationsDialog
      isOpen={open}
      onClose={() => setOpen(false)}
      list={list}
      search={{ sensor: 'cowrie', kind: 'login' }}
      range="1h"
    />
  )
}

it('saves the view both ways, opens, renames and deletes it', async () => {
  const root = createRootRoute()
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: '/events',
        component: Page,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/events'] }),
  })
  render(<RouterProvider router={router as never} />)
  const user = userEvent.setup()
  const name = await screen.findByLabelText(/Save this view as/)
  const save = () =>
    user.click(screen.getByRole('button', { name: 'Save investigation' }))
  // A name is put in at once: typing it renders the dialog for every letter,
  // and what is asked here is what gets saved.
  const put = async (field: HTMLElement, text: string) => {
    await user.click(field)
    await user.paste(text)
  }
  await put(name, 'Triage')
  await save()
  await put(name, 'Incident')
  await user.click(screen.getByRole('radio', { name: /Fixed/ }))
  await save()

  const [incident, triage] = getInvestigations()
  expect(triage).toMatchObject({ title: 'Triage', range: '1h' })
  expect(customSpan(incident.range)).toBeDefined()
  expect(
    new URL(
      screen.getByRole('link', { name: 'Open Triage' }).getAttribute('href')!,
      'http://x',
    ).search,
  ).toBe('?sensor=cowrie&kind=login&range=1h')
  const list = screen.getByRole('list', { name: 'Saved' })
  expect(within(list).getByText('Rolling: last hour')).toBeTruthy()
  expect(within(list).getByText(/^Fixed: /)).toBeTruthy()

  await user.click(screen.getByRole('button', { name: 'Rename Triage' }))
  const draft = screen.getByLabelText('New name for Triage')
  await user.clear(draft)
  await put(draft, 'Daily triage')
  await user.keyboard('{Enter}')
  await screen.findByRole('link', { name: 'Open Daily triage' })
  await user.click(screen.getByRole('button', { name: 'Delete Incident' }))
  await waitFor(() =>
    expect(getInvestigations().map((entry) => entry.title)).toEqual([
      'Daily triage',
    ]),
  )
})
