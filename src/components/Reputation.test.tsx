// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { RepToken } from './Reputation'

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
