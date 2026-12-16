import { describe, expect, it } from 'vitest'
import { sandboxRun } from '#/data/adapters/evidence'
import type { SandboxRunWire } from '#/data/contracts/evidence'
import { sandboxReportModel } from './runReportModel'

const wire = {
  job: 'sbx-1',
  sha256: 'f'.repeat(64),
  requested_at: '2026-10-01T09:00:00Z',
  started_at: '2026-10-01T09:00:05Z',
  completed_at: '2026-10-01T09:04:31Z',
  exit_status: 'ok',
  run_status: 'completed',
  duration_seconds: 266,
  risk_score: 0,
  risk_level: 'low',
  platform: 'linux-x86_64',
  changed_files: [],
  sockets_before: [],
  sockets_after: [],
  top_syscalls: [],
  iocs: [],
  techniques: [],
  stdout: '',
  stderr: '',
} satisfies SandboxRunWire

describe('sandboxReportModel verdict', () => {
  it('reads a completed run with a low score as no threats detected', () => {
    const model = sandboxReportModel(sandboxRun({ sandbox: wire }))
    expect(model.verdict).toBe('benign')
    expect(model.verdictLabel).toBe('No threats detected')
    expect(model.score).toBe('0 / 100')
  })

  it.each([undefined, null, '0', false, -1, 101, NaN, Infinity])(
    'keeps a completed run unassessed for risk %s',
    (score) => {
      const run = sandboxRun({
        sandbox: {
          ...wire,
          risk_score: score,
          techniques: [
            { id: 'T1000', name: 'Observed technique', evidence: 'fixture' },
          ],
        },
      })
      expect(run.diagnostics.run_status).toBe('completed')
      expect(run.risk).toBeNull()
      const model = sandboxReportModel(run)
      expect(model.verdict).toBe('unknown')
      expect(model.verdictLabel).toBe('Assessment unavailable')
      expect(model.score).toBe('no score')
      expect(model.findings[0]).toContain('sandbox')
      expect(model.techniques[0].id).toBe('T1000')
    },
  )

  it.each([
    [0, 'benign'],
    [40, 'benign'],
    [41, 'suspicious'],
    [70, 'suspicious'],
    [71, 'malicious'],
    [100, 'malicious'],
  ] as const)(
    'preserves score %i and its threshold on legacy records',
    (score, expected) => {
      const run = sandboxRun({
        sandbox: { ...wire, run_status: undefined, risk_score: score },
      })
      expect(run.risk).toBe(score)
      expect(run.verdict).toBe(expected)
    },
  )

  it('never says no threats detected for a run that did not complete', () => {
    const model = sandboxReportModel(
      sandboxRun({ sandbox: { ...wire, run_status: 'failed' } }),
    )
    expect(model.verdict).toBe('unknown')
    expect(model.verdictLabel).toBe('Run did not complete')
    expect(model.score).toBe('no score')
    expect(model.findings[0]).toContain('run status failed')
    expect(model.notes[0]).toContain('no verdict')
  })

  it.each(['timeout', 'ok'])('treats run status %s as incomplete', (status) => {
    const model = sandboxReportModel(
      sandboxRun({ sandbox: { ...wire, run_status: status } }),
    )
    expect(model.verdict).toBe('unknown')
    expect(model.findings[0]).toContain(`run status ${status}`)
  })
})

describe("the report names the run's real route, image and OS (dash#548)", () => {
  const windows = (image?: string) =>
    sandboxReportModel(
      sandboxRun({
        sandbox: {
          ...wire,
          platform: 'Windows',
          file_type: 'PE32+ executable (GUI) x86-64, for MS Windows',
          ...(image ? { guest_image: image } : {}),
        },
      }),
    )
  const stems = (m: ReturnType<typeof windows>) =>
    JSON.stringify([
      m.title,
      m.osArch,
      m.sandbox,
      m.notes,
      m.matrix,
      m.iocs.map((i) => i.source),
      m.techniques.map((t) => t.source),
      m.network.notes,
    ])

  it.each([
    ['win11', 'Windows sandbox run report (Windows 11)', 'Windows 11 · x64'],
    ['win10', 'Windows sandbox run report (Windows 10)', 'Windows 10 · x64'],
    [
      'server2025',
      'Windows sandbox run report (Windows Server 2025)',
      'Windows Server 2025 · x64',
    ],
  ])('a %s run is a Windows sandbox run', (image, title, osArch) => {
    const model = windows(image)
    expect(model.title).toBe(title)
    expect(model.osArch).toBe(osArch)
    expect(model.kind).toBe('windows')
    expect(model.sandbox).toBe('Windows sandbox')
    expect(stems(model)).not.toContain('Linux')
  })

  it('a Windows run without a recorded image still says Windows', () => {
    const model = windows()
    expect(model.title).toBe('Windows sandbox run report')
    expect(model.osArch).toBe('Windows · x64')
    expect(stems(model)).not.toContain('Linux')
  })

  it('names an image it does not know instead of calling it Linux', () => {
    expect(windows('win12').title).toBe(
      'Windows sandbox run report (Windows (win12))',
    )
  })

  it('a Windows run counts files and registry changes, not syscalls', () => {
    const model = sandboxReportModel(
      sandboxRun({
        sandbox: {
          ...wire,
          platform: 'Windows',
          guest_image: 'win11',
          files_written: [{ path: 'C:\\a' }],
          registry_changes: ['HKCU\\x', 'HKCU\\y'],
        },
      }),
    )
    expect(model.stats.map((s) => s.label)).toEqual([
      'Processes added',
      'Files written',
      'Registry changes',
      'Packets',
      'Remote IPs',
    ])
    expect(model.stats.find((s) => s.label === 'Registry changes')?.value).toBe(
      2,
    )
    expect(model.notes.join(' ')).toContain('Registry: 2 value(s)')
  })

  it('a Linux run is a Linux sandbox run with its kernel', () => {
    const model = sandboxReportModel(
      sandboxRun({
        sandbox: {
          ...wire,
          file_type: 'ELF 64-bit LSB executable, x86-64',
          artifacts: { kernel: 'Linux box 6.8.0-147-generic #1' },
        },
      }),
    )
    expect(model.title).toBe('Linux sandbox run report')
    expect(model.kind).toBe('linux')
    expect(model.sandbox).toBe('Linux sandbox')
    expect(model.osArch).toBe('Linux · 6.8.0-147-generic · x64')
    expect(model.notes.join(' ')).toContain('No registry: the Linux sandbox')
    expect(JSON.stringify(model.matrix)).toContain(
      'The Linux sandbox produces no signature set',
    )
  })
})

describe('the report carries every analyst and automation action (APIARY#4370)', () => {
  const actions = [
    {
      t: '2026-12-04T13:30:36.73-07:00',
      by: 'automation',
      actor: 'automation',
      action: 'interaction running profile=default',
    },
    {
      seq: 1,
      t: 1796416123.301,
      actor: 'system',
      by: 'system',
      action: 'session',
      detail: {
        control_mode: 'hybrid',
        drives: 'automation',
        duration: 290,
        extend_max: 300,
        idle_fallback: 120,
      },
    },
    {
      seq: 3,
      t: 1796416286.07,
      actor: 'alice',
      by: 'analyst',
      action: 'take-control',
      detail: { signal_sent: true },
    },
  ]
  it('a Windows run: time order, who drove, the profile by name, every detail', () => {
    const model = sandboxReportModel(
      sandboxRun({
        sandbox: {
          ...wire,
          platform: 'windows-x86_64',
          actions,
          control_mode: 'hybrid',
          automation_profile: {
            name: 'Installer',
            actions: { click_dialogs: true },
          },
        },
      }),
    )
    // The guest's ISO stamp (20:30:36Z) falls between the session (20:28:43Z) and the take-over (20:31:26Z).
    expect(model.actions.map((a) => a.action)).toEqual([
      'session',
      'interaction running profile=default',
      'take-control',
    ])
    expect(model.actions[0].text).toContain(
      'hybrid; automation drives; up to 300 s may be added',
    )
    expect(model.actions[2]).toMatchObject({
      by: 'analyst',
      actor: 'alice',
      text: 'Took control',
      detail: { signal_sent: true },
    })
    expect(model.actions[1].raw).toEqual(actions[0])
    expect(model.control).toEqual(
      expect.arrayContaining([
        { label: 'Who drives', value: expect.stringContaining('Hybrid') },
        { label: 'Automation profile', value: 'Installer' },
      ]),
    )
  })
  it("a Linux run shows the simulated user's whole record", () => {
    const interaction = {
      applied: true,
      keys_sent: 22,
      windows_seen: ['xfce4-panel', 'Desktop'],
      steps: [],
    }
    const model = sandboxReportModel(
      sandboxRun({
        sandbox: { ...wire, actions: actions.slice(1), interaction },
      }),
    )
    expect(model.actions).toHaveLength(2)
    expect(model.automation).toEqual([
      { label: 'Applied', value: 'true' },
      { label: 'Keys sent', value: '22' },
      { label: 'Windows seen', value: 'xfce4-panel · Desktop' },
      { label: 'Steps', value: 'none' },
    ])
  })
  it('a run without a log says so instead of an empty list', () => {
    const model = sandboxReportModel(sandboxRun({ sandbox: wire }))
    expect(model.actions).toEqual([])
    expect(model.control).toEqual([])
  })
})
