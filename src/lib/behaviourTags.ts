// The live workspace's behaviour tags (APIARY#4338, #4370, #4400): what the run was
// seen doing, never guessed, and only what the detonated sample's own process tree
// did. For a URL run that tree is the browser the launcher started and everything
// below it. The sandbox's tooling, the processes the guest image starts on its own
// (its per-image baseline) and anything else outside the tree never make a tag.
// One list: a tag that an indicator icon also names (persistence, network tools)
// is one entry, with the icon. Pure.
import type { Indicator, WorkspaceState } from '#/lib/liveWorkspace'
import {
  fileTechniques,
  indicatorsOf,
  isSampleRow,
  procRows,
  registryTechniques,
} from '#/lib/liveWorkspace'

export type TagColor = 'red' | 'orange' | 'blue' | 'gray'
export type BehaviourTag = {
  key: string
  label: string
  color: TagColor
  /** The process indicator this tag also is, for its icon. */
  indicator?: Indicator
  /** Counted among the key findings (the indicator-only tags are not). */
  finding: boolean
}

const INDICATOR_TAG: Record<Indicator, { label: string; color: TagColor }> = {
  network: { label: 'network tools', color: 'orange' },
  script: { label: 'script', color: 'blue' },
  persistence: { label: 'persistence', color: 'red' },
  'tmp-exec': { label: 'runs from temp', color: 'orange' },
  discovery: { label: 'discovery', color: 'gray' },
  evasion: { label: 'evasion', color: 'red' },
  permissions: { label: 'permissions', color: 'gray' },
  privilege: { label: 'privilege', color: 'red' },
}

/** Registry techniques that mean the sample set itself up to run again. */
const PERSISTENCE_TECHNIQUES = new Set([
  'T1547.001',
  'T1543.003',
  'T1547.004',
  'T1546.012',
  'T1037.001',
  'T1053.005',
  'T1053.003',
  'T1543.002',
  'T1098.004',
  'T1546.004',
  'T1037.004',
])

/** Windows doing its own work (Defender's platform updates, dwm and csrss at boot), for runs before the origin existed. */
const OS_OWN = /^(?:[a-z]:\\windows\\system32\\|.*\\windows defender\\)/i

export function behaviourTags(
  s: WorkspaceState,
  opts: { urlRun?: boolean } = {},
): BehaviourTag[] {
  const tags: BehaviourTag[] = []
  const add = (tag: BehaviourTag) => {
    const at = tags.findIndex((t) => t.key === tag.key)
    if (at < 0) tags.push(tag)
    else
      tags[at] = {
        ...tags[at],
        indicator: tags[at].indicator ?? tag.indicator,
        finding: tags[at].finding || tag.finding,
      }
  }
  const scoped = (r: {
    origin?: string
    tooling?: boolean
    process?: string
  }) => isSampleRow(r) && (r.origin ? true : !OS_OWN.test(r.process ?? ''))

  const high = s.alerts.filter((a) => a.severity <= 1).length
  if (high)
    add({
      key: 'alerts',
      label: `${high} high-severity alert${high === 1 ? '' : 's'}`,
      color: 'red',
      finding: true,
    })
  else if (s.alerts.length)
    add({
      key: 'alerts',
      label: `${s.alerts.length} alert${s.alerts.length === 1 ? '' : 's'}`,
      color: 'orange',
      finding: true,
    })

  const files = s.files.filter(scoped)
  const reg = s.reg.filter(scoped)
  const procs = procRows(s).filter((p) => isSampleRow(p))
  const exe = /\.(exe|dll|scr|sys)$/i
  if (
    files.some(
      (f) =>
        f.op !== 'delete' &&
        (f.magic === 'elf' ||
          f.magic === 'pe' ||
          (!f.magic && f.source && exe.test(f.path))),
    )
  )
    add({
      key: 'drops',
      label: 'drops an executable',
      color: 'red',
      finding: true,
    })
  if (
    procs.some((p) => indicatorsOf(p).includes('persistence')) ||
    files.some((f) =>
      /cron|systemd\/system|rc\.local|authorized_keys/.test(f.path),
    ) ||
    fileTechniques(files).some((t) => PERSISTENCE_TECHNIQUES.has(t.id)) ||
    registryTechniques(reg).some((t) => PERSISTENCE_TECHNIQUES.has(t.id))
  )
    add({
      key: 'persistence',
      label: 'persistence',
      color: 'red',
      indicator: 'persistence',
      finding: true,
    })
  if (s.gsys.some((g) => scoped(g) && (g.eid === 8 || g.eid === 25)))
    add({
      key: 'injection',
      label: 'process injection or tampering',
      color: 'red',
      finding: true,
    })
  if (procs.some((p) => indicatorsOf(p).includes('network')))
    add({
      key: 'network',
      label: 'network tools',
      color: 'orange',
      indicator: 'network',
      finding: true,
    })
  if (s.httpOrder.some((id) => s.http[id]?.source === 'mitm'))
    add({
      key: 'https',
      label: 'HTTPS decrypted',
      color: 'blue',
      finding: true,
    })

  // The indicator icons of the sample's processes (persistence and network tools above are the same entries).
  for (const p of procs)
    for (const i of indicatorsOf(p)) {
      const key = i === 'network' ? 'network' : i
      add({
        key,
        label: INDICATOR_TAG[i].label,
        color: INDICATOR_TAG[i].color,
        indicator: i,
        finding: false,
      })
    }
  // Outbound connections: the sample's own (Sysmon names the process) where the
  // run says who made them; a URL run's browser connecting is the point of the run.
  const attributed = s.gnet.some((g) => g.origin)
  const connects = attributed
    ? s.gnet.some(
        (g) =>
          g.origin === 'sample' &&
          g.initiated &&
          g.dst &&
          !/^(127\.|0\.0\.0\.0|::1$)/.test(g.dst),
      )
    : s.connOrder.length > 0
  if (connects && !opts.urlRun)
    add({
      key: 'connects',
      label: 'network activity',
      color: 'orange',
      finding: false,
    })
  return tags
}
