// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { DisplayRegions } from './DisplayRegions'
import type { DisplayRegion } from '#/data/types'
import { staticSectionOf } from './analyzers/sections'

afterEach(cleanup)

const regions: DisplayRegion[] = [
  { id: 'risk', title: 'Risk', facts: [{ label: 'Score', value: '12' }] },
  {
    id: 'capa',
    title: 'Capabilities',
    description: 'What the code can do.',
    empty: 'capa does not cover this sample.',
  },
  { id: 'strings', title: 'Strings', text: ['abc'] },
]

it('shows an empty region as one line that keeps the words of the backend', () => {
  const { container } = render(
    <DisplayRegions regions={regions} shows={(r) => r.id !== 'strings'} />,
  )
  const ids = [...container.querySelectorAll('[data-region]')].map((el) => [
    el.getAttribute('data-region'),
    el.tagName,
  ])
  expect(ids).toEqual([
    ['risk', 'SECTION'],
    ['capa', 'SPAN'],
  ])
  expect(screen.getByText('Nothing found')).toBeTruthy()
  expect(
    screen.getByText('What the code can do. capa does not cover this sample.'),
  ).toBeTruthy()
})

it('has no such panel when every region has something', () => {
  render(<DisplayRegions regions={regions} shows={(r) => r.id !== 'capa'} />)
  expect(screen.queryByText('Nothing found')).toBeNull()
})

it('counts a region it does not know as a finding, so none is left out', () => {
  expect(staticSectionOf('strings')).toBe('strings')
  expect(staticSectionOf('file')).toBe('bytes')
  expect(staticSectionOf('a-region-of-tomorrow')).toBe('findings')
})
