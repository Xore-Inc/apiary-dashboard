// @vitest-environment jsdom
// APIARY#4673: the subfolder and working directory fields show what the backend
// answers: the two folders, or its refusal at the field.
import { cleanup, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, expect, it, vi } from 'vitest'
import { defaultRunOptions, emptyRunSpec } from '#/lib/runOptions'
import type { SandboxRunOptions } from '#/data/types'
import { StartFields } from './OptionFields'

const placement = vi.hoisted(() => vi.fn<() => Promise<unknown>>())
vi.mock('#/data/resources', async (original) => ({
  ...(await original()),
  runPlacementQuery: (...args: unknown[]) => ({
    queryKey: ['placement', ...args],
    queryFn: () => placement(),
  }),
}))

afterEach(() => {
  cleanup()
  placement.mockReset()
})

const offered = { supported: true, reason: '' }
function show(
  supported: boolean,
  own: Partial<SandboxRunOptions> = {},
  urlRun = false,
) {
  const spec = emptyRunSpec('linux-sandbox')
  if (supported)
    spec.capabilities = {
      start_subfolder: offered,
      working_directory: offered,
    }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <StartFields
        s={{
          spec,
          own: { ...defaultRunOptions(spec), ...own },
          set: vi.fn(),
          problems: {},
          routeId: 'linux-sandbox',
          urlRun,
        }}
      />
    </QueryClientProvider>,
  )
}
const subfolder = () => screen.getByRole('textbox', { name: /Subfolder/ })
const off = (field: HTMLElement) =>
  field.hasAttribute('disabled') ||
  field.getAttribute('aria-disabled') === 'true'

it("shows both folders in the backend's words", async () => {
  placement.mockResolvedValue({
    sampleFolder: '~/tool',
    workingDirectory: '/tmp',
  })
  show(true, { startSubfolder: 'tool' })
  expect(
    await screen.findByText(
      'The sample is placed in ~/tool and started in /tmp.',
    ),
  ).toBeTruthy()
})

it('shows a refusal at the subfolder field', async () => {
  placement.mockResolvedValue({ refused: 'a subfolder may not contain ..' })
  show(true, { startSubfolder: '../x' })
  expect(await screen.findByText('A subfolder may not contain ..')).toBeTruthy()
})

it('asks nothing for a route that cannot take them, or for a URL', () => {
  show(false)
  expect(off(subfolder())).toBe(true)
  cleanup()
  show(true, {}, true)
  expect(off(subfolder())).toBe(true)
  expect(placement).not.toHaveBeenCalled()
})

it('keeps a held value editable where the route cannot take it', () => {
  show(false, { startSubfolder: 'tool' })
  expect(off(subfolder())).toBe(false)
})
