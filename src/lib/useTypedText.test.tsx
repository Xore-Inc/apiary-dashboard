// @vitest-environment jsdom
// The router's own swap from a page's pending render to the page (#785).
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { useQueryDraft } from './useQueryDraft'
import { useHandedState, useTypedText } from './useTypedText'

let answer = () => {}
/** A page left: its fields' text is forgotten right after. */
const leave = async () => {
  cleanup()
  await new Promise((r) => setTimeout(r, 5))
}
beforeEach(() => window.history.replaceState(null, '', '/list'))
afterEach(leave)

function Page() {
  const [text, setText, field] = useTypedText('filter')
  const [draft, setDraft, , box] = useQueryDraft('applied')
  const [isOpen, setOpen] = useHandedState('dialog open', false)
  return (
    <>
      <button onClick={() => setOpen(true)}>
        {isOpen ? 'Opened' : 'Open'}
      </button>
      <input
        aria-label="Filter"
        ref={field}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <input
        aria-label="Query"
        ref={box}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
    </>
  )
}

async function open() {
  const root = createRootRoute()
  const list = createRoute({
    getParentRoute: () => root,
    path: '/list',
    loader: () => new Promise<void>((resolve) => (answer = resolve)),
    component: Page,
    pendingComponent: Page,
    pendingMs: 0,
    pendingMinMs: 0,
  })
  const router = createRouter({
    routeTree: root.addChildren([
      list,
      createRoute({ getParentRoute: () => root, path: '/other' }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/list'] }),
  })
  render(<RouterProvider router={router as never} />)
  await screen.findByLabelText('Filter')
  return { router, user: userEvent.setup() }
}
const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name)
const load = async (before: HTMLElement) => {
  await act(async () => {
    answer()
    await new Promise((r) => setTimeout(r, 20))
  })
  // The premise: the page is a new copy, not the pending render kept.
  expect(before.isConnected).toBe(false)
}

it('hands the text, the focus and the caret to the loaded page', async () => {
  const { user } = await open()
  const before = field('Filter')
  await user.type(before, 'user')
  before.setSelectionRange(2, 2)
  await load(before)
  expect(field('Filter').value).toBe('user')
  expect(document.activeElement).toBe(field('Filter'))
  // Typing goes on where it was.
  await user.keyboard('X')
  expect(field('Filter').value).toBe('usXer')
})

it('does the same for a search box whose value is in the address', async () => {
  const { user } = await open()
  const before = field('Query')
  await user.clear(before)
  await user.type(before, 'typed')
  await load(before)
  expect(field('Query').value).toBe('typed')
  expect(field('Filter').value).toBe('')
})

it('keeps a dialog opened during the load open', async () => {
  const { user } = await open()
  await user.click(screen.getByText('Open'))
  await load(field('Filter'))
  expect(screen.getByText('Opened')).toBeTruthy()
})

it('takes no focus nobody had, and forgets the text with the page', async () => {
  const { user } = await open()
  const before = field('Filter')
  await user.type(before, 'user')
  before.blur()
  await load(before)
  expect(document.activeElement).toBe(document.body)
  await leave()
  await open()
  expect(field('Filter').value).toBe('')
})

it("keeps what was typed into the server's page before it was hydrated", async () => {
  const host = document.createElement('div')
  document.body.append(host)
  host.innerHTML = renderToString(<Page />)
  host.querySelector<HTMLInputElement>('[aria-label="Filter"]')!.value = 'early'
  const root = await act(async () => hydrateRoot(host, <Page />))
  expect(field('Filter').value).toBe('early')
  // In the page's state too, not only on screen: typing goes on from it.
  await userEvent.setup().type(field('Filter'), '!')
  expect(field('Filter').value).toBe('early!')
  expect(field('Query').value).toBe('applied')
  act(() => root.unmount())
  host.remove()
})
