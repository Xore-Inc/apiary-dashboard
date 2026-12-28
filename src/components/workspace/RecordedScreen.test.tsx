// @vitest-environment jsdom
// APIARY#4666: an opened note moves the replay once; the viewer's own moves
// afterwards stay.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { RecordedScreen } from './WorkspaceScreen'
import { parseRecorded } from '#/lib/replay'

vi.mock('#/components/EChart', () => ({ EChart: () => null }))
afterEach(cleanup)

const rec = parseRecorded(
  [
    { k: 'hello', first_event: 100, last_event: 160 },
    { k: 'proc', t: 100, pid: 1, name: 'a.exe' },
    { k: 'proc', t: 160, pid: 2, name: 'b.exe' },
  ]
    .map((e) => JSON.stringify(e))
    .join('\n'),
)

it('jumps to an opened note once and then leaves the viewer alone', () => {
  const onPosition = vi.fn()
  const onUserMove = vi.fn()
  const jump = { epoch: 130 }
  const view = (to: { epoch: number }) => (
    <RecordedScreen
      src="/r"
      rec={rec}
      label="recording"
      onPosition={onPosition}
      jump={to}
      onUserMove={onUserMove}
    />
  )
  const { rerender } = render(view(jump))
  expect(onPosition).toHaveBeenLastCalledWith(130)

  fireEvent.click(screen.getByRole('switch', { name: 'Show all' }))
  expect(onUserMove).toHaveBeenCalled()
  expect(onPosition).toHaveBeenLastCalledWith(Infinity)

  // The video's length arrives and the page renders again: no second jump.
  const video = screen.getByTestId('replay-video')
  Object.defineProperty(video, 'duration', { value: 90, configurable: true })
  fireEvent.durationChange(video)
  rerender(view(jump))
  expect(onPosition).toHaveBeenLastCalledWith(Infinity)

  // Opening it again is a new jump.
  rerender(view({ epoch: 130 }))
  expect(onPosition).toHaveBeenLastCalledWith(130)
})
