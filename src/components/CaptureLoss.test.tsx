// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { CaptureLoss } from './CaptureLoss'

afterEach(cleanup)

const collector = {
  id: 'suricata',
  label: 'Suricata (edge)',
  state: 'not_collected',
  sustained_loss: false,
  measure: 'Packets the kernel dropped.',
  volume_unit: 'packets',
  min_volume: 1000,
  interval_seconds: 60,
  source: 'capture-stats-v1-*, logset suricata',
  last_sample: '',
  last_ingest: '',
  windows: [],
}

describe('CaptureLoss', () => {
  it('says so when nothing was collected, instead of showing a zero', () => {
    render(
      <CaptureLoss
        capture={{
          window_seconds: 3600,
          loss_threshold: 0.01,
          collectors: [collector],
        }}
      />,
    )
    expect(screen.getAllByText('not collected').length).toBeGreaterThan(0)
    expect(screen.queryByText(/%/)).toBeNull()
  })

  it('shows nothing against a backend that has no capture block', () => {
    const { container } = render(<CaptureLoss capture={undefined} />)
    expect(container.innerHTML).toBe('')
  })
})
