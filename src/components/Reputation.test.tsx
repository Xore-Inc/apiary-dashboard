// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReputationPanel, RepToken } from './Reputation'

vi.mock('#/lib/prefs', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePreferences: () => undefined,
}))

afterEach(cleanup)

describe('RepToken', () => {
  it('shows how many sources flagged the indicator, and who', async () => {
    render(
      <RepToken
        rep={{
          level: 'malicious',
          flagged: 3,
          names: ['cins-army', 'feodo-tracker', 'otx'],
        }}
      />,
    )
    const token = screen.getByText('malicious · 3')
    fireEvent.mouseEnter(token)
    fireEvent.mouseOver(token)
    expect(
      await screen.findByText('Flagged by cins-army, feodo-tracker, otx'),
    ).toBeTruthy()
  })

  it('shows a clean verdict and nothing for an indicator no source knows', () => {
    expect(
      renderToStaticMarkup(
        <RepToken rep={{ level: 'benign', flagged: 0, names: [] }} />,
      ),
    ).toContain('clean')
    expect(renderToStaticMarkup(<RepToken />)).not.toContain('malicious')
    expect(
      renderToStaticMarkup(
        <RepToken rep={{ level: 'unknown', flagged: 0, names: [] }} />,
      ),
    ).not.toContain('unknown')
  })
})

describe('ReputationPanel', () => {
  const relevance = {
    state: 'expired' as const,
    label: 'Warning withdrawn',
    reasons: [
      { code: 'no_warning_left', text: 'No source warns about it any more.' },
      { code: 'withdrawn', text: 'some-list took it off its list on 26 Dec.' },
    ],
    nextReview: '',
    policy: '1.7',
    evidence: [{ source: 'some-list', text: 'taken off the list 26 Dec' }],
  }

  it('says why a warning ended although no source is left to list', () => {
    render(
      <ReputationPanel
        what="address"
        indicator="192.0.2.1"
        data={{
          '192.0.2.1': { level: 'unknown', flagged: 0, sources: [], relevance },
        }}
      />,
    )
    expect(screen.getByText('Warning withdrawn')).toBeTruthy()
    expect(screen.getByText(relevance.reasons[1].text)).toBeTruthy()
    fireEvent.click(screen.getByText('What this is based on'))
    expect(screen.getByText('taken off the list 26 Dec')).toBeTruthy()
    expect(screen.getByText('version 1.7')).toBeTruthy()
  })

  it('shows no such block when no source warns or warned', () => {
    render(
      <ReputationPanel
        what="address"
        indicator="192.0.2.1"
        data={{
          '192.0.2.1': {
            level: 'benign',
            flagged: 0,
            sources: [],
            relevance: null,
          },
        }}
      />,
    )
    expect(screen.queryByText('What this is based on')).toBeNull()
  })

  it('says why a name was not looked up', () => {
    render(
      <ReputationPanel
        what="domain"
        indicator="_service._tcp.example.org"
        data={{
          '_service._tcp.example.org': {
            level: 'unknown',
            flagged: 0,
            sources: [],
            relevance: null,
            notAsked: "a DNS record's name, not a host",
          },
        }}
      />,
    )
    expect(
      screen.getByText("Not looked up: a DNS record's name, not a host."),
    ).toBeTruthy()
    expect(screen.queryByText(/No upstream feed/)).toBeNull()
  })
})
