// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ObservedNetworks } from './ObservedNetworks'

vi.mock('#/components/EntityLink', () => ({
  EntityLink: ({ id }: { id: string }) => <a href={`/asn/${id}`}>{id}</a>,
}))

const row = (as_number: number | null, organization: string | null) => ({
  as_number,
  organization,
  count: 3,
  first: '2026-10-04T00:00:00Z',
  last: '2026-10-05T00:00:00Z',
})

afterEach(cleanup)

describe('ObservedNetworks', () => {
  it('draws nothing for one network, or none', () => {
    const one = render(
      <ObservedNetworks networks={[row(64512, 'One')]} complete />,
    )
    expect(one.container.textContent).toBe('')
    cleanup()
    const none = render(<ObservedNetworks networks={[]} complete={false} />)
    expect(none.container.textContent).toBe('')
  })

  it('lists each pair, and says what was not recorded', () => {
    render(
      <ObservedNetworks
        networks={[row(64512, 'One'), row(null, 'Two'), row(64513, null)]}
        complete
      />,
    )
    expect(screen.getByText('3 network entries observed')).toBeTruthy()
    expect(
      screen.getByRole('link', { name: 'AS64512' }).getAttribute('href'),
    ).toBe('/asn/AS64512')
    expect(screen.getByText('Two')).toBeTruthy()
    expect(screen.getAllByText('not recorded')).toHaveLength(2)
  })

  it('says so when there may be more than it was given', () => {
    render(<ObservedNetworks networks={[row(64512, 'One')]} complete={false} />)
    expect(screen.getByText('At least 1 network entry observed')).toBeTruthy()
  })
})
