// The run report's zip (APIARY#4146): what goes in for a viewer and for an
// administrator, the one-time grant for the zip with the sample, and that the
// sample zip is AES-256 encrypted and opens with the shown password only.
import { describe, expect, it } from 'vitest'
import {
  TextWriter,
  Uint8ArrayReader,
  Uint8ArrayWriter,
  ZipReader,
} from '@zip.js/zip.js'
import type { FileEntry } from '@zip.js/zip.js'
import {
  buildRunZip,
  droppedFiles,
  grantSampleZip,
  redeemSampleZip,
  validRun,
  zipEntries,
} from './runZip'
import type { ZipSources } from './runZip'
import type { SessionUser } from '#/data/types'

const SHA = '83fbc9b1d450bdf9f0ab2de2adff1faf74824189fbf4f73ef887769e29fe59eb'
const JOB = 'windows-20261205T221343-83fbc9b1d450'
const admin: SessionUser = {
  name: 'Alice',
  email: 'alice@example.test',
  roles: ['admin'],
}
const otherAdmin: SessionUser = {
  name: 'Bob',
  email: 'bob@example.test',
  roles: ['admin'],
}

function sources(
  over: Partial<ZipSources> = {},
): ZipSources & { asked: string[] } {
  const asked: string[] = []
  return {
    asked,
    raw: async () => ({
      sandbox: {
        job: JOB,
        sha256: SHA,
        files_written: ['C:\\\\Users\\\\a\\\\x.txt'],
        changed_files: [],
        downloads: [],
      },
    }),
    exports: async () => [{ name: 'report/report.txt', data: 'text report' }],
    llm: async () => ({
      summary: '## Verdict\nBenign.',
      rules: [{ title: 'Run key written', rule: 'title: Run key written\n' }],
    }),
    artifacts: async () => {
      asked.push('artifacts')
      return [
        { filename: `${JOB}.host.pcap`, sizeBytes: 4 },
        { filename: `${JOB}.screenshots.zip`, sizeBytes: 4 },
      ]
    },
    artifact: async (name) => {
      asked.push(`artifact:${name}`)
      return new Uint8Array([1, 2, 3, 4])
    },
    sample: async (sha) => {
      asked.push(`sample:${sha}`)
      return new Uint8Array([0x4d, 0x5a, 0x90, 0])
    },
    ...over,
  }
}

const names = (built: { entries: Array<{ name: string }> } | null) =>
  built?.entries.map((e) => e.name) ?? []

describe('the run zip', () => {
  it('accepts only real run keys', () => {
    expect(validRun('sandbox', JOB)).toBe(true)
    expect(validRun('cape', SHA)).toBe(true)
    expect(validRun('sandbox', SHA)).toBe(false)
    expect(validRun('sandbox', '../etc/passwd')).toBe(false)
    expect(validRun('cape', 'ABC')).toBe(false)
    expect(validRun('other', JOB)).toBe(false)
  })

  it('gives a viewer the report, the LLM output and the dropped-file metadata, never captures or the sample', async () => {
    const src = sources()
    const built = await buildRunZip(
      { kind: 'sandbox', id: JOB, admin: false },
      src,
    )
    expect(names(built)).toEqual([
      'README.txt',
      'report/run.json',
      'report/report.txt',
      'dropped-files.json',
      'report/summary-and-recommendations.md',
      'sigma/01-run_key_written.yml',
    ])
    expect(src.asked).toEqual([])
    const readme = String(built?.entries[0].data)
    expect(readme).toContain('This archive holds no sample.')
    expect(readme).toContain('run artifacts are for administrators only')
  })

  it('gives an administrator the captures too, but the sample only with a password', async () => {
    const src = sources()
    const built = await buildRunZip(
      { kind: 'sandbox', id: JOB, admin: true },
      src,
    )
    expect(names(built)).toContain(`captures/${JOB}.host.pcap`)
    expect(names(built)).toContain(`captures/${JOB}.screenshots.zip`)
    expect(names(built).some((n) => n.startsWith('sample/'))).toBe(false)
    expect(src.asked.some((a) => a.startsWith('sample:'))).toBe(false)
    const withSample = await buildRunZip(
      { kind: 'sandbox', id: JOB, admin: true, password: 'pw' },
      sources(),
    )
    expect(names(withSample)).toContain(`sample/${SHA}.malware.bin`)
    expect(withSample?.name).toBe(`sandbox-${JOB}-with-sample.zip`)
    expect(String(withSample?.entries[0].data)).toContain('LIVE MALWARE')
  })

  it('keeps only the metadata of dropped files', () => {
    const cape = droppedFiles('cape', {
      report: {
        dropped: [{ name: 'b.dll', sha256: 'cd', data: 'TVqQ' }],
        CAPE: { payloads: [{ sha256: 'ef', data: 'TVqQ' }] },
      },
    })
    expect(JSON.stringify(cape)).not.toContain('TVqQ')
    expect(cape).toEqual({
      dropped: [{ name: 'b.dll', sha256: 'cd' }],
      payloads: [{ sha256: 'ef' }],
    })
  })

  it("names the run's route, image and OS in the README (dash#548)", async () => {
    const built = await buildRunZip(
      { kind: 'sandbox', id: JOB, admin: false },
      sources({ title: () => 'Windows sandbox run report (Windows 11)' }),
    )
    const readme = String(built!.entries[0].data)
    expect(readme).toContain('Report: Windows sandbox run report (Windows 11)')
    expect(readme).not.toContain('Linux')
    expect(
      String(
        (await buildRunZip(
          { kind: 'sandbox', id: JOB, admin: false },
          sources(),
        ))!.entries[0].data,
      ),
    ).not.toContain('Report:')
  })

  it('encrypts the sample zip with AES-256, which opens with the password and not without it', async () => {
    const built = await buildRunZip(
      {
        kind: 'sandbox',
        id: JOB,
        admin: true,
        password: 'correct-horse-battery',
      },
      sources(),
    )
    const bytes = await zipEntries(built!.entries, 'correct-horse-battery')
    const reader = new ZipReader(new Uint8ArrayReader(bytes))
    const entries = await reader.getEntries()
    expect(entries.every((e) => e.encrypted)).toBe(true)
    const readme = entries.find(
      (e): e is FileEntry => !e.directory && e.filename === 'README.txt',
    )!
    expect(
      await readme.getData(new TextWriter(), {
        password: 'correct-horse-battery',
      }),
    ).toContain('LIVE MALWARE')
    await expect(
      readme.getData(new TextWriter(), { password: 'wrong' }),
    ).rejects.toThrow()
    const sample = entries.find(
      (e): e is FileEntry => !e.directory && e.filename.startsWith('sample/'),
    )!
    expect(
      Array.from(
        await sample.getData(new Uint8ArrayWriter(), {
          password: 'correct-horse-battery',
        }),
      ),
    ).toEqual([0x4d, 0x5a, 0x90, 0])
    // The viewer's zip is a plain one.
    const plain = await zipEntries([{ name: 'a.txt', data: 'x' }])
    expect(
      (await new ZipReader(new Uint8ArrayReader(plain)).getEntries())[0]
        .encrypted,
    ).toBe(false)
  })

  it('redeems a grant once, for the same run and administrator, before it expires', () => {
    const now = Date.parse('2026-12-06T04:00:00Z')
    const grant = grantSampleZip('sandbox', JOB, admin, now)
    expect(grant.password).toHaveLength(24)
    expect(
      redeemSampleZip(grant.token, 'sandbox', 'other-run', admin, now),
    ).toBeNull()
    expect(
      redeemSampleZip(grant.token, 'sandbox', JOB, otherAdmin, now),
    ).toBeNull()
    expect(
      redeemSampleZip(grant.token, 'sandbox', JOB, admin, now)?.password,
    ).toBe(grant.password)
    expect(redeemSampleZip(grant.token, 'sandbox', JOB, admin, now)).toBeNull()
    const late = grantSampleZip('sandbox', JOB, admin, now)
    expect(
      redeemSampleZip(late.token, 'sandbox', JOB, admin, now + 11 * 60_000),
    ).toBeNull()
  })
})
