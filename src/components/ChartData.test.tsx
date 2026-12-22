// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ChartOrData, CoverageData, RankData, SensorData } from './ChartData'

afterEach(cleanup)

describe('a chart’s own values as a table (dash#710)', () => {
  it('mounts only the chosen view', () => {
    render(
      <ChartOrData
        label="Ports"
        chart={() => <p>the chart</p>}
        data={() => <p>the data</p>}
      />,
    )
    expect(screen.getByRole('radiogroup').getAttribute('aria-label')).toBe(
      'Ports: chart or data',
    )
    expect(screen.queryByText('the data')).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'Data' }))
    expect(screen.getByText('the data')).toBeTruthy()
    expect(screen.queryByText('the chart')).toBeNull()
  })

  it('shows a rank’s whole value, and copies it from a button', () => {
    const copy = vi.fn()
    const label = 'x'.repeat(300)
    render(<RankData rows={[{ id: 'a', label, count: 1234 }]} onCopy={copy} />)
    expect(screen.getByText(label)).toBeTruthy()
    expect(screen.getByText('1,234')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: `Copy ${label}` }))
    expect(copy).toHaveBeenCalledWith(label)
  })

  it('links a technique where the chart opens one', () => {
    const cells = [
      { tactic: 'Execution', technique: 'T1059', name: 'Shell', events: 7 },
    ]
    const { rerender } = render(
      <CoverageData cells={cells} hrefOf={(id) => `/iocs/${id}`} />,
    )
    expect(
      screen.getByRole('link', { name: 'T1059 Shell' }).getAttribute('href'),
    ).toBe('/iocs/T1059')
    rerender(<CoverageData cells={cells} />)
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText('T1059 Shell')).toBeTruthy()
  })

  it('has one row per sensor and one column per hour', () => {
    const cells = Array.from({ length: 24 }, (_, i) => i * 1000)
    render(
      <SensorData
        rows={[{ sensor: 'cowrie', cells }]}
        startIso="2026-12-21T00:00:00Z"
      />,
    )
    expect(screen.getAllByRole('columnheader')).toHaveLength(25)
    expect(screen.getByText('23,000')).toBeTruthy()
    expect(
      screen.getByRole('link', { name: 'cowrie' }).getAttribute('href'),
    ).toBe('/events?sensor=cowrie')
  })
})
