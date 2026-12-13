// Tools slice adapters: one realistic wire fixture per endpoint, mapped to
// the page types the canarytokens and credentials pages already render.
import { describe, expect, it } from 'vitest'
import type {
  CanarytokenRecordWire,
  CredentialRecordWire,
} from '../contracts/tools'
import { baitCredential, canaryToken, createdCanarytoken } from './tools'

const record: CanarytokenRecordWire = {
  id: 'a1b2c3d4e5f6a7b8c9d0e1f2a',
  token_type: 'doc_msword',
  memo: 'finance share bait',
  token_url: 'http://canary.example.test/tags/a1b2/index.html',
  hostname: 'a1b2.canary.example.test',
  filename_hint: 'payroll.docx',
  created_by: 'analyst',
  created_at: '2026-09-30T10:00:00Z',
}

const credential: CredentialRecordWire = {
  id: 'cred_0011223344556677',
  target: 'cowrie_honeyfs',
  path: 'home/admin/.aws/credentials',
  username: 'deploy',
  password: 'bait-password-not-real',
  content_template: 'username={{username}}\npassword={{password}}\n',
  memo: 'aws bait',
  created_by: 'analyst',
  created_at: '2026-09-29T08:00:00Z',
}

describe('tools adapters', () => {
  it('maps POST /canarytokens without a file artifact', () => {
    const { filename_hint: _, ...created } = record
    const token = createdCanarytoken(created)
    expect(token).toEqual({
      id: record.id,
      type: 'doc_msword',
      memo: 'finance share bait',
      url: record.token_url,
      hostname: record.hostname,
      createdAt: record.created_at,
      createdBy: 'analyst',
    })
    expect('artifact' in token).toBe(false)
  })

  it('maps a token record, filename_hint as the artifact', () => {
    expect(canaryToken(record)).toMatchObject({
      id: record.id,
      type: 'doc_msword',
      artifact: 'payroll.docx',
    })
  })

  it('maps a credential record', () => {
    expect(baitCredential(credential)).toEqual({
      id: credential.id,
      path: credential.path,
      target: 'cowrie_honeyfs',
      username: 'deploy',
      password: credential.password,
      memo: 'aws bait',
      template: credential.content_template,
      createdAt: credential.created_at,
      createdBy: 'analyst',
    })
  })

  it('maps rotate and link-token records, dropping an unlinked token', () => {
    const rotated = baitCredential({
      ...credential,
      rotated_at: '2026-10-02T09:00:00Z',
      rotated_by: 'admin',
      linked_token_id: record.id,
    })
    expect(rotated).toMatchObject({
      rotatedAt: '2026-10-02T09:00:00Z',
      rotatedBy: 'admin',
      linkedTokenId: record.id,
    })
    expect(
      'linkedTokenId' in baitCredential({ ...credential, linked_token_id: '' }),
    ).toBe(false)
  })
})
