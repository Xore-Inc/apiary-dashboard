// @vitest-environment jsdom
// Unsaved profile edits are asked about once, whichever way the editor would
// go away (#652); its lists speak about their lines (#661).
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Theme } from '@astryxdesign/core/theme'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  RouterProvider,
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ApiError } from '#/data/errors'
import { beginReauth, resetReauth } from '#/lib/reauth'
import { verbatimTheme } from '#/themes/apiary/verbatim/verbatim'
import { AutomationProfileDialog } from './AutomationProfileDialog'

const write = vi.hoisted(() => vi.fn())
vi.mock('#/data/writes', () => ({
  saveAutomationProfileWrite: () => ({
    write,
    invalidates: [],
    reloadRoutes: false,
  }),
}))

beforeEach(() => write.mockReset().mockResolvedValue(null))
afterEach(() => {
  cleanup()
  history?.destroy()
  resetReauth()
})

const DRAFT = {
  id: 'p1',
  name: 'Installer',
  description: '',
  actions: {
    clickDialogs: true,
    extraLabels: ['Next'],
    moveMouse: true,
    scroll: false,
    typeText: false,
    openDocuments: false,
    enableMacros: false,
    browseUrls: ['https://a.example/'],
    reboot: false,
  },
  timing: {
    startDelaySeconds: 0,
    intervalMinMs: 800,
    intervalMaxMs: 2500,
    rebootAfterSeconds: 60,
  },
  analyzersAfter: [],
  defaultsFor: [],
}

function Page() {
  const [open, setOpen] = useState(true)
  return (
    <Theme theme={verbatimTheme}>
      <p>{open ? 'editor open' : 'editor closed'}</p>
      {open && (
        <AutomationProfileDialog
          draft={DRAFT}
          types={['pe']}
          analyzers={['capa']}
          onClose={() => setOpen(false)}
        />
      )}
    </Theme>
  )
}

let history: ReturnType<typeof createBrowserHistory> | undefined
async function open() {
  // The browser's own history: only there do Back and a reload go through the
  // blocker as they do for the operator.
  history = createBrowserHistory()
  for (const path of ['/events', '/automation-profiles']) {
    history.push(path)
    history.flush()
  }
  const root = createRootRoute()
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: '/automation-profiles',
        component: Page,
      }),
      createRoute({
        getParentRoute: () => root,
        path: '/events',
        component: () => <p>events</p>,
      }),
    ]),
    history,
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  )
  await screen.findByText('editor open')
  return { router, user: userEvent.setup() }
}
/** Back, once the address has settled after an earlier one that was refused.
 * jsdom moves through its history some time after it is asked to, and says
 * with `popstate` when it has. */
async function back(router: { history: { back: () => void } }) {
  await waitFor(() =>
    expect(window.location.pathname).toBe('/automation-profiles'),
  )
  await act(async () => {
    const moved = new Promise((resolve) =>
      window.addEventListener('popstate', resolve, { once: true }),
    )
    router.history.back()
    await moved
  })
}
const urls = () => screen.getByLabelText(/^Browse/)
/** Lines put at the end of the list in one go; only the tests about the
 * question itself type, since every keystroke renders the editor again. */
async function add(user: ReturnType<typeof userEvent.setup>, lines: string) {
  await user.click(urls())
  await user.paste(lines)
}
const cancel = () => screen.getByRole('button', { name: 'Cancel' })
const questions = () =>
  screen
    .queryAllByText('Discard changes?')
    .map((title) => title.closest('dialog'))
    .filter((dialog) => dialog?.open)
const answer = (name: string) =>
  within(questions()[0]!).getByRole('button', { name })

it('closes at once when nothing changed, or everything was put back', async () => {
  const { user } = await open()
  await user.type(urls(), 'x')
  await user.type(urls(), '{Backspace}')
  await user.click(cancel())
  expect(screen.getByText('editor closed')).toBeTruthy()
})

it('asks after an edit to the URLs alone, and keeps them on "Keep editing"', async () => {
  const { user } = await open()
  await add(user, '\nhttps://b.example/')
  await user.click(cancel())
  expect(questions()).toHaveLength(1)
  await user.click(answer('Keep editing'))
  expect(questions()).toHaveLength(0)
  expect((urls() as HTMLTextAreaElement).value).toBe(
    'https://a.example/\nhttps://b.example/',
  )
  await user.click(cancel())
  await user.click(answer('Discard'))
  expect(screen.getByText('editor closed')).toBeTruthy()
})

it('asks once for a Back, also while already asking, and goes there on "Discard"', async () => {
  const { router, user } = await open()
  await user.type(urls(), 'x')
  await back(router)
  expect(router.state.location.pathname).toBe('/automation-profiles')
  expect(questions()).toHaveLength(1)
  await user.click(answer('Keep editing'))
  expect(screen.getByText('editor open')).toBeTruthy()

  await user.click(cancel())
  await back(router)
  expect(questions()).toHaveLength(1)
  await user.click(answer('Discard'))
  expect(await screen.findByText('events')).toBeTruthy()
})

it('keeps the draft and names the line after a refused save, and lets go after a good one', async () => {
  const { router, user } = await open()
  write.mockRejectedValueOnce(
    new ApiError('invalid', 'saveAutomationProfile', {
      detail: 'browse URL "http://10.0.0.1/": 10.0.0.1 is not a public address',
    }),
  )
  await add(user, '\nhttp://10.0.0.1/')
  await user.click(screen.getByRole('button', { name: 'Save profile' }))
  expect(await screen.findByText(/^Line 2 of Browse: /)).toBeTruthy()
  await back(router)
  expect(questions()).toHaveLength(1)
  await user.click(answer('Keep editing'))

  await user.clear(urls())
  await add(user, 'https://a.example/\nhttps://c.example/')
  await user.click(screen.getByRole('button', { name: 'Save profile' }))
  await waitFor(() => expect(screen.getByText('editor closed')).toBeTruthy())
  expect(write.mock.lastCall?.[0][0].actions.browseUrls).toEqual([
    'https://a.example/',
    'https://c.example/',
  ])
  await back(router)
  await waitFor(() => expect(router.state.location.pathname).toBe('/events'))
})

it('does not hold the page back once the session is over', async () => {
  const { user } = await open()
  await user.type(urls(), 'x')
  const leave = () => {
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    return event.defaultPrevented
  }
  expect(leave()).toBe(true)
  beginReauth({
    pathname: '/automation-profiles',
    search: '',
    hash: '',
    assign: () => {},
  })
  expect(leave()).toBe(false)
})

// The parts without a text field are only built again when their own part of
// the draft changes. So each is looked at right after it was set, before a
// change elsewhere in the same part could bring it up to date.
it('shows and saves what is set in every part of the editor', async () => {
  const { user } = await open()
  const field = (name: RegExp) => screen.getByLabelText<HTMLInputElement>(name)
  /** Clicks a switch or box and says how it then looks. */
  const flip = async (name: RegExp) => {
    await user.click(field(name))
    return field(name).checked
  }
  const number = async (name: RegExp, keys: string) => {
    await user.type(field(name), keys)
    await user.tab()
    return field(name).value
  }
  expect(await flip(/^Move the mouse/)).toBe(false)
  expect(await flip(/^Reboot the guest/)).toBe(true)
  expect(await number(/^Start after/, '5')).toBe('5')
  expect(await number(/^Reboot after/, '{Backspace}5')).toBe('65')
  expect(await flip(/^capa/)).toBe(true)
  expect(await flip(/^PE/)).toBe(true)
  await user.type(field(/^Description/), 'x')
  await user.click(screen.getByRole('button', { name: 'Save profile' }))
  expect(write.mock.lastCall?.[0][0]).toMatchObject({
    description: 'x',
    actions: { clickDialogs: true, reboot: true, moveMouse: false },
    timing: { startDelaySeconds: 5, rebootAfterSeconds: 65 },
    analyzersAfter: ['capa'],
    defaultsFor: ['pe'],
  })
})

it('checks a pasted list line by line once it is left, and cuts nothing', async () => {
  const { user } = await open()
  await user.click(urls())
  await user.paste(
    '\nhttps://a.example/\nnot a url\nhttps://3.example/\nhttps://4.example/\nhttps://5.example/',
  )
  expect(screen.getByText(/6 of 5: 1 too many\./)).toBeTruthy()
  expect(screen.queryByText(/Line 3 is not/)).toBeNull()
  await user.tab()
  expect(
    screen.getAllByText(
      /Line 3 is not a full .* Line 6 is over the limit of 5\. Line 2 repeats line 1/,
    ).length,
  ).toBeGreaterThan(0)
  await user.click(screen.getByRole('button', { name: 'Save profile' }))
  expect(write.mock.lastCall?.[0][0].actions.browseUrls).toHaveLength(6)
})
