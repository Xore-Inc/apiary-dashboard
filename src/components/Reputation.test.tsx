import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { RepToken } from './Reputation'

describe('RepToken', () => {
  it('shows how many sources flagged the indicator, and who', () => {
    const html = renderToStaticMarkup(
      <RepToken
        rep={{
          level: 'malicious',
          flagged: 3,
          names: ['cins-army', 'feodo-tracker', 'otx'],
        }}
      />,
    )
    expect(html).toContain('malicious · 3')
    expect(html).toContain('Flagged by cins-army, feodo-tracker, otx')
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
