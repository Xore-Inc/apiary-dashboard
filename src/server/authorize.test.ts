// The authorization matrix (#5): every query of the data seam against an
// anonymous caller, a viewer and an admin, enforced by the backend itself.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { liveQuery } from '#/data/api'
import { queryNames } from '#/data/backend'
import { asApiError } from '#/data/errors'
import type { SessionUser } from '#/data/types'
import {
  ADMIN_READS,
  PUBLIC_QUERIES,
  authorize,
  isAdminOnly,
  isRead,
} from './authorize'

const viewer: SessionUser = {
  name: 'Analyst',
  email: 'analyst@example.test',
  roles: ['viewer'],
}
const admin: SessionUser = {
  name: 'Operator',
  email: 'operator@example.test',
  roles: ['admin'],
}

describe('authorization matrix', () => {
  it.each(queryNames().map((name) => [name]))('%s', (name) => {
    const expected = PUBLIC_QUERIES.has(name)
      ? ['allowed', 'allowed', 'allowed']
      : isAdminOnly(name)
        ? ['sign-in', 'admin-only', 'allowed']
        : ['sign-in', 'allowed', 'allowed']
    expect([
      authorize(name, null),
      authorize(name, viewer),
      authorize(name, admin),
    ]).toEqual(expected)
  })

  it('gives a caller with no session nothing but the code-gated share view (Xore, 2026-12-01)', () => {
    expect([...PUBLIC_QUERIES]).toEqual(['openSharedRun'])
    const allowed = queryNames().filter(
      (name) => authorize(name, null) !== 'sign-in',
    )
    expect(allowed).toEqual(['openSharedRun'])
    // The two that used to be public, by name.
    for (const name of ['getSessionUser', 'getPreferences'])
      expect(authorize(name, null), name).toBe('sign-in')
    // Signed-in roles open a link too; it is not an admin-only write.
    expect([
      authorize('openSharedRun', {
        name: 'v',
        email: 'v@example.test',
        roles: ['viewer'],
      }),
      isAdminOnly('openSharedRun'),
    ]).toEqual(['allowed', false])
  })

  it('names only queries that exist', () => {
    const names = new Set<string>(queryNames())
    expect(
      [...ADMIN_READS, ...PUBLIC_QUERIES].filter((name) => !names.has(name)),
    ).toEqual([])
  })

  it('keeps the canonical admin-only writes admin-only', () => {
    // Canonical's 30 admin-only functions, by this dashboard's names (see
    // docs/migration/server-functions.md).
    for (const name of [
      'setIpBlocked',
      'purgeDeadLetters',
      'setProblemStatus',
      'saveConfigSection',
      'rollbackConfig',
      'runServiceAction',
      'acknowledgeAnomalies',
      'acknowledgeAllAnomalies',
      'setAnomalyDisposition',
      'saveReportDefinition',
      'deleteReportDefinition',
      'generateReport',
      'deleteGeneratedReport',
      'startAnalysisRun',
      'runAgain',
      'abortGpuJob',
      'queuePayloadAction',
      'generatePayloadReport',
      'provisionCredential',
      'rotateCredential',
      'linkCredentialToken',
    ])
      expect(isAdminOnly(name), name).toBe(true)
  })

  it('keeps the credential pairs to an administrator (D4, #3976)', () => {
    // The pairs carry captured passwords: a viewer gets the accounts alone
    // (getOverviewViews), never the pairs.
    expect(isAdminOnly('getCredentialPairs')).toBe(true)
    expect([
      authorize('getCredentialPairs', null),
      authorize('getCredentialPairs', viewer),
      authorize('getCredentialPairs', admin),
    ]).toEqual(['sign-in', 'admin-only', 'allowed'])
    expect(authorize('getOverviewViews', viewer)).toBe('allowed')
  })

  it('leaves a viewer no write at all (APIARY#3857)', () => {
    // What canonical left to any signed-in operator is admin-only now:
    // alert ack and reopen (one query each way), canarytoken creation,
    // preferences, problem reports, config validation and report preview.
    for (const name of [
      'setAlertsAcknowledged',
      'acknowledgeAllAlerts',
      'createCanarytoken',
      'getCanarytoken',
      'placeCanarytoken',
      'unplaceCanarytoken',
      'retireCanarytoken',
      'savePreferences',
      'submitProblemReport',
      'validateConfig',
      'previewReport',
    ])
      expect(authorize(name, viewer), name).toBe('admin-only')
    // Every query a viewer may run is a read.
    const viewerMay = queryNames().filter(
      (name) => authorize(name, viewer) === 'allowed',
    )
    // Except opening a share link, which anyone may (it records the open on the
    // link's own access log and changes nothing else).
    expect(viewerMay.filter((name) => !isRead(name))).toEqual(['openSharedRun'])
  })
})

// The live tier applies the decision before it calls the backend, so a
// refusal never reaches the network; nothing here is fetched.
describe('the live tier enforces it', () => {
  beforeEach(() => vi.stubEnv('BACKEND_URL', 'http://backend-service:8080'))
  afterEach(() => vi.unstubAllEnvs())

  const failure = async (
    name: string,
    user: SessionUser | null,
    ...args: unknown[]
  ) => {
    try {
      await liveQuery(name, user)!(...args)
    } catch (e) {
      return asApiError(e)?.kind
    }
    return undefined
  }

  it('without a session: every call is refused with expired, the shell reads included', async () => {
    expect(await failure('getEvents', null, {})).toBe('expired')
    expect(await failure('setIpBlocked', null, '198.51.100.1', true)).toBe(
      'expired',
    )
    expect(await failure('getSessionUser', null)).toBe('expired')
    expect(await failure('getPreferences', null)).toBe('expired')
  })

  it('a viewer is refused every write and every admin-only read', async () => {
    for (const name of queryNames().filter(isAdminOnly))
      expect(await failure(name, viewer), name).toBe('forbidden')
  })

  it('an admin is not refused', async () => {
    expect(await liveQuery('getSessionUser', admin)!()).toEqual(admin)
  })
})

describe('administration-only reads', () => {
  it.each(['getAuthEvents', 'getAutomationProfiles', 'getDeadLetter'])(
    '%s is refused to a viewer',
    (name) => {
      expect(authorize(name, viewer)).toBe('admin-only')
      expect(authorize(name, admin)).toBe('allowed')
    },
  )
})
