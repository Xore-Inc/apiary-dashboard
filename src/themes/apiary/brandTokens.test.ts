// The token files other sites read are the roles, nothing else: they are
// generated, and this holds the copies in the repository to the generator.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { tokensCss, tokensJson } from '../../../scripts/brand-tokens'

const DIR = join(import.meta.dirname, '../../../public/brand/verbatim')

it('public/brand/verbatim/tokens.css is what the roles generate', () => {
  expect(readFileSync(join(DIR, 'tokens.css'), 'utf8')).toBe(tokensCss())
})

it('public/brand/verbatim/tokens.json is what the roles generate', () => {
  expect(readFileSync(join(DIR, 'tokens.json'), 'utf8')).toBe(tokensJson())
})
