// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { KeyFindings } from './KeyFindings'
import { FINDING_CLASSES } from '#/lib/runFindings'
import type { FindingRow } from '#/lib/runFindings'

afterEach(cleanup)

describe('the key findings counts', () => {
  it('says which count is chosen (aria-pressed), and lets it go again', () => {
    const cells = Object.fromEntries(
      FINDING_CLASSES.map((cls) => [cls, []]),
    ) as unknown as FindingRow['cells']
    cells[FINDING_CLASSES[0]] = [{ label: 'one', value: '1' } as never]
    render(
      <KeyFindings
        matrix={[{ id: 'processes', label: 'Processes', cells } as FindingRow]}
      />,
    )
    const count = screen.getByRole('button', { name: /Processes: 1 item/ })
    expect(count.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(count)
    expect(count.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(count)
    expect(count.getAttribute('aria-pressed')).toBe('false')
  })
})
