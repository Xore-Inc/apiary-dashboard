// The token files other sites read are the roles, nothing else: they are
// generated, and this holds the copies in the repository to the generator.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { tokensCss, tokensJson } from '../../../scripts/brand-tokens'

const file = (name: string) =>
  readFileSync(
    join(import.meta.dirname, '../../../public/brand/verbatim', name),
    'utf8',
  )

it('public/brand/verbatim/tokens.css is what the roles generate', () => {
  expect(file('tokens.css')).toBe(tokensCss())
})

it('public/brand/verbatim/tokens.json is what the roles generate', () => {
  expect(file('tokens.json')).toBe(tokensJson())
})
