import { describe, expect, it } from 'vitest'
import { safeHelpHref } from './ShellNotices'

describe('safeHelpHref (#3978)', () => {
  it('accepts an https URL and returns its normalized form', () => {
    expect(safeHelpHref('https://docs.example.test/help')).toBe(
      'https://docs.example.test/help',
    )
    expect(safeHelpHref('  https://docs.example.test/a b  ')).toBe(
      'https://docs.example.test/a%20b',
    )
  })

  it('gives no link for an empty value', () => {
    expect(safeHelpHref('')).toBeUndefined()
    expect(safeHelpHref('   ')).toBeUndefined()
  })

  it('refuses script, data and plain http schemes', () => {
    for (const bad of [
      'javascript:alert(document.cookie)',
      'JaVaScRiPt:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'http://docs.example.test/help',
      'file:///etc/passwd',
    ]) {
      expect(safeHelpHref(bad), bad).toBeUndefined()
    }
  })

  it('refuses URLs with credentials and unparseable values', () => {
    expect(safeHelpHref('https://user:pass@docs.example.test/')).toBeUndefined()
    expect(safeHelpHref('https://user@docs.example.test/')).toBeUndefined()
    expect(safeHelpHref('not a url')).toBeUndefined()
  })
})
