// @vitest-environment jsdom
// The app's value-filter control: every value listed under the field with a
// search that narrows it, several values at once, and typing to open.
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Theme } from '@astryxdesign/core/theme'
import { verbatimTheme } from '#/themes/apiary/verbatim/verbatim'
import { listParam, toParam } from '#/lib/searchParams'
import { FilterSelect } from './FilterSelect'

const OPTIONS = [
  { value: 'conpot-s7-1200', count: 299 },
  { value: 'conpot-iec104', count: 334 },
  { value: 'dionaea', count: 473 },
]

let last: string[] = []
function Harness({
  mode,
  allowCustom,
  hasSelectAll,
}: {
  mode?: 'single' | 'multiple'
  allowCustom?: boolean
  hasSelectAll?: boolean
}) {
  const [value, setValue] = useState<string[]>([])
  return (
    <Theme theme={verbatimTheme}>
      <FilterSelect
        label="Sensor"
        options={OPTIONS}
        value={value}
        mode={mode}
        allowCustom={allowCustom}
        hasSelectAll={hasSelectAll}
        allLabel="All 3 sensors"
        onChange={(next) => {
          last = next
          setValue(next)
        }}
      />
    </Theme>
  )
}

const search = () => screen.findByPlaceholderText('Search 3 values')

afterEach(() => {
  cleanup()
  last = []
})

describe('FilterSelect', () => {
  it('picks nothing on Enter while the rows do not answer the text (#685)', async () => {
    const user = userEvent.setup()
    const picked: string[][] = []
    render(
      <Theme theme={verbatimTheme}>
        <FilterSelect
          label="Sensor"
          mode="single"
          options={[OPTIONS[0]]}
          value={[]}
          onSearch={() => {}}
          isSearching
          onChange={(next) => picked.push(next)}
        />
      </Theme>,
    )
    await user.click(screen.getByRole('button', { name: /Sensor/ }))
    await user.type(
      await screen.findByPlaceholderText('Search 1 values'),
      'dio{Enter}',
    )
    expect(picked).toEqual([])
  })

  it('selects every value and none with the bulk actions, and names a full selection (dash#525)', async () => {
    const user = userEvent.setup()
    render(<Harness hasSelectAll />)
    await user.click(screen.getByRole('button', { name: /Sensor/ }))
    await user.click(await screen.findByRole('button', { name: 'Select all' }))
    expect(last).toEqual(['conpot-s7-1200', 'conpot-iec104', 'dionaea'])
    expect(screen.queryByRole('button', { name: 'Select all' })).toBeNull()
    expect(screen.getAllByText('All 3 sensors').length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Select none' }))
    expect(last).toEqual([])
  })

  it('lists every value with its count and narrows as you type', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: /Sensor/ }))
    expect(
      await screen.findByRole('checkbox', { name: 'dionaea' }),
    ).toBeTruthy()
    expect(screen.getByText('473')).toBeTruthy()
    await user.type(await search(), 'conpot')
    expect(screen.queryByRole('checkbox', { name: 'dionaea' })).toBeNull()
    expect(screen.getByText('2 of 3 match')).toBeTruthy()
  })

  it('takes several values, and Select matches adds every hit', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: /Sensor/ }))
    await user.click(await screen.findByRole('checkbox', { name: 'dionaea' }))
    expect(last).toEqual(['dionaea'])
    await user.type(await search(), 'conpot')
    await user.click(screen.getByRole('button', { name: 'Select matches' }))
    expect(new Set(last)).toEqual(
      new Set(['dionaea', 'conpot-s7-1200', 'conpot-iec104']),
    )
  })

  it('adds typed text as a value of its own when allowed', async () => {
    const user = userEvent.setup()
    render(<Harness allowCustom />)
    await user.click(screen.getByRole('button', { name: /Sensor/ }))
    await user.type(await search(), 'tanner')
    await user.click(screen.getByRole('button', { name: 'Add “tanner”' }))
    expect(last).toEqual(['tanner'])
  })

  it('picks exactly one value in single mode and closes', async () => {
    const user = userEvent.setup()
    render(<Harness mode="single" />)
    await user.click(screen.getByRole('button', { name: /Sensor/ }))
    await user.click(
      await screen.findByRole('checkbox', { name: 'conpot-iec104' }),
    )
    await user.click(screen.getByRole('button', { name: /Sensor/ }))
    await user.click(await screen.findByRole('checkbox', { name: 'dionaea' }))
    expect(last).toEqual(['dionaea'])
  })

  it('opens with the typed key already searched', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    screen.getByRole('button', { name: /Sensor/ }).focus()
    await user.keyboard('di')
    expect(((await search()) as HTMLInputElement).value).toBe('di')
  })
})

describe('list params', () => {
  it('round-trip comma lists and accept single legacy values', () => {
    expect(listParam('a,b')).toEqual(['a', 'b'])
    expect(listParam(22)).toEqual(['22'])
    expect(listParam(undefined)).toEqual([])
    expect(toParam([])).toBeUndefined()
    expect(toParam(['a', 'b'])).toBe('a,b')
  })
})
