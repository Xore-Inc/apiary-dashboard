// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Theme } from '@astryxdesign/core/theme'
import { useState } from 'react'
import { afterEach, expect, it } from 'vitest'
import { verbatimTheme } from '#/themes/apiary/verbatim/verbatim'
import { FacetSelect } from './FacetSelect'

afterEach(cleanup)

const OPTIONS = [
  { value: 'critical', count: 3 },
  { value: 'high', count: 1200 },
  { value: 'low', count: 0 },
]
let last: string[] = []

function Harness({ start = [] as string[] }) {
  const [value, setValue] = useState(start)
  return (
    <Theme theme={verbatimTheme}>
      <FacetSelect
        label="Severity"
        placeholder="All severities"
        width={160}
        options={OPTIONS}
        value={value}
        onChange={(next) => {
          last = next
          setValue(next)
        }}
      />
    </Theme>
  )
}

it('names the field, counts each value and picks several', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  const field = screen.getByRole('combobox', { name: /Severity/ })
  expect(field.textContent).toContain('All severities')
  await user.click(field)
  const list = await screen.findByRole('listbox')
  expect(within(list).getAllByRole('option')).toHaveLength(3)
  expect(within(list).getByText('1,200')).toBeTruthy()
  expect(within(list).getByText('0')).toBeTruthy()
  await user.click(within(list).getByRole('option', { name: /critical/ }))
  await user.click(within(list).getByRole('option', { name: /low/ }))
  expect(last).toEqual(['critical', 'low'])
  expect(field.textContent).toContain('critical, low')
})

it('keeps a picked value the list no longer has, and clears it', async () => {
  const user = userEvent.setup()
  render(<Harness start={['medium']} />)
  const field = screen.getByRole('combobox', { name: /Severity/ })
  expect(field.textContent).toContain('medium')
  await user.click(field)
  expect(
    (await screen.findByRole('option', { name: /medium/ })).getAttribute(
      'aria-selected',
    ),
  ).toBe('true')
  await user.keyboard('{Escape}')
  await user.click(screen.getByRole('button', { name: /clear/i }))
  expect(last).toEqual([])
})

it('opens on a typed letter, picks and clears from the keyboard', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  const field = screen.getByRole('combobox', { name: /Severity/ })
  await user.tab()
  expect(document.activeElement).toBe(field)
  await user.keyboard('h')
  expect(field.getAttribute('aria-expanded')).toBe('true')
  await user.keyboard('{Enter}')
  expect(last).toEqual(['high'])
  await user.keyboard('{Escape}')
  expect(field.getAttribute('aria-expanded')).toBe('false')
  await user.keyboard('{Delete}')
  expect(last).toEqual([])
})
