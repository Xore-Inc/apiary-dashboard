// The live workspace's header strip and left rail (APIARY#4338): what the run
// has shown so far (tags from observed behaviour only), the IOC summary with
// copy, and the caller's active and recent sandbox runs to switch between.
import { useMemo, useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { Layout, LayoutContent } from '@astryxdesign/core/Layout'
import { Selector } from '@astryxdesign/core/Selector'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { ActionLink } from '#/components/ActionLink'
import { AppDialog, AppDialogHeader } from '#/components/AppDialog'
import { RunStateToken } from '#/components/analyzers/RunStateToken'
import type { WorkbenchRun } from '#/data/types'
import { formatNumber, formatRelative } from '#/lib/format'
import { behaviourTags } from '#/lib/behaviourTags'
import type { BehaviourTag } from '#/lib/behaviourTags'
import { iocsOf, statusPill } from '#/lib/liveWorkspace'
import type { Ioc, IocKind, WorkspaceState } from '#/lib/liveWorkspace'

const LIVE = new Set(['windows-sandbox', 'linux-sandbox', 'cape'])

/** Tags from what the run was seen doing, never guessed: the key findings among
 * the behaviour tags (APIARY#4400: from the detonated sample's own process tree only). */
export function observedTags(
  s: WorkspaceState,
  opts: { urlRun?: boolean } = {},
): BehaviourTag[] {
  return behaviourTags(s, opts).filter((t) => t.finding)
}

export function WorkspaceStatus({
  s,
  onIocs,
}: {
  s: WorkspaceState
  onIocs: () => void
}) {
  const pill = statusPill(s)
  const tags = observedTags(s)
  const iocs = useMemo(() => iocsOf(s), [s])
  return (
    <HStack gap={2} wrap="wrap" vAlign="center">
      <Token label={pill.label} color={pill.color} />
      <Text type="supporting">
        {s.ended ? 'Verdict in the report' : 'No verdict while it runs'}
      </Text>
      {tags.map((t) => (
        <Token key={t.label} size="sm" color={t.color} label={t.label} />
      ))}
      {!tags.length && s.hello && (
        <Text type="supporting">Nothing notable observed yet.</Text>
      )}
      <Button
        label={`IOCs (${formatNumber(iocs.length)})`}
        size="sm"
        variant="secondary"
        onClick={onIocs}
      />
    </HStack>
  )
}

const KIND_LABEL: Record<IocKind, string> = {
  domain: 'Domains',
  ip: 'IP addresses',
  url: 'URLs',
  sha256: 'SHA-256',
  file: 'Files',
}

export function IocSummary({
  s,
  isOpen,
  onClose,
}: {
  s: WorkspaceState
  isOpen: boolean
  onClose: () => void
}) {
  const iocs = useMemo(() => iocsOf(s), [s])
  const [kind, setKind] = useState<'all' | IocKind>('all')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [copied, setCopied] = useState('')
  if (!isOpen) return null
  const key = (i: Ioc) => `${i.kind}:${i.value}`
  const rows = iocs
    .filter((i) => kind === 'all' || i.kind === kind)
    .map((i) => ({ ...i, id: key(i) }))
  const counts = Object.fromEntries(
    (Object.keys(KIND_LABEL) as IocKind[]).map((k) => [
      k,
      iocs.filter((i) => i.kind === k).length,
    ]),
  )
  const copy = async () => {
    const chosen = rows.filter((r) => picked.has(r.id)).map((r) => r.value)
    try {
      await navigator.clipboard.writeText(chosen.join('\n'))
      setCopied(`Copied ${chosen.length}.`)
    } catch {
      setCopied('The browser refused the clipboard.')
    }
  }
  return (
    <AppDialog isOpen onClose={onClose} kind="large">
      <Layout
        header={
          <AppDialogHeader
            title={`Indicators so far (${formatNumber(iocs.length)})`}
            hasDivider={false}
          />
        }
        content={
          <LayoutContent>
            <VStack gap={3}>
              <HStack gap={2} wrap="wrap" vAlign="end">
                <Selector
                  label="Type"
                  size="sm"
                  options={[
                    {
                      value: 'all',
                      label: `All (${formatNumber(iocs.length)})`,
                    },
                    ...(Object.keys(KIND_LABEL) as IocKind[]).map((k) => ({
                      value: k,
                      label: `${KIND_LABEL[k]} (${formatNumber(counts[k] ?? 0)})`,
                    })),
                  ]}
                  value={kind}
                  onChange={(v) => v && setKind(v as 'all' | IocKind)}
                />
                <Button
                  label="Select all shown"
                  size="sm"
                  variant="secondary"
                  onClick={() => setPicked(new Set(rows.map((r) => r.id)))}
                />
                <Button
                  label="Clear"
                  size="sm"
                  variant="secondary"
                  onClick={() => setPicked(new Set())}
                />
                <Button
                  label={`Copy selected (${formatNumber(rows.filter((r) => picked.has(r.id)).length)})`}
                  size="sm"
                  variant="primary"
                  isDisabled={!rows.some((r) => picked.has(r.id))}
                  onClick={() => void copy()}
                />
                {copied && <Text type="supporting">{copied}</Text>}
              </HStack>
              <Text type="supporting">
                Reputation is "malicious" only where this run's own Suricata
                alerts name the indicator; everything else is unknown here. Each
                indicator links to its catalog page.
              </Text>
              {rows.length ? (
                <Table
                  data={rows}
                  idKey="id"
                  density="compact"
                  columns={[
                    {
                      key: 'pick',
                      header: '',
                      width: pixel(48),
                      renderCell: (r) => (
                        <CheckboxInput
                          label={`Select ${r.value}`}
                          isLabelHidden
                          value={picked.has(r.id)}
                          onChange={(on) =>
                            setPicked((prev) => {
                              const next = new Set(prev)
                              if (on) next.add(r.id)
                              else next.delete(r.id)
                              return next
                            })
                          }
                        />
                      ),
                    },
                    {
                      key: 'kind',
                      header: 'Type',
                      width: pixel(96),
                      renderCell: (r) => <Token size="sm" label={r.kind} />,
                    },
                    {
                      key: 'value',
                      header: 'Indicator',
                      width: proportional(3),
                      renderCell: (r) =>
                        r.kind === 'file' ? (
                          <Text type="code">{r.value}</Text>
                        ) : (
                          <ActionLink href={iocHref(r)}>{r.value}</ActionLink>
                        ),
                    },
                    {
                      key: 'reputation',
                      header: 'Reputation',
                      width: pixel(104),
                      renderCell: (r) => (
                        <Token
                          size="sm"
                          color={r.reputation === 'malicious' ? 'red' : 'gray'}
                          label={r.reputation}
                        />
                      ),
                    },
                    {
                      key: 'why',
                      header: 'Seen as',
                      width: proportional(1),
                      renderCell: (r) => <Text type="supporting">{r.why}</Text>,
                    },
                  ]}
                />
              ) : (
                <Text type="supporting">No indicators yet.</Text>
              )}
            </VStack>
          </LayoutContent>
        }
      />
    </AppDialog>
  )
}

function iocHref(i: Ioc): string {
  if (i.kind === 'sha256') return `/payloads/${i.value}`
  const kind = i.kind === 'domain' ? 'domain' : i.kind === 'ip' ? 'ip' : 'url'
  return `/ioc/${kind}/${encodeURIComponent(i.value)}`
}

/** The caller's sandbox runs: live ones first, then the most recent. */
export function RunsRail({
  runs,
  current,
}: {
  runs: WorkbenchRun[] | undefined
  current: string
}) {
  if (!runs) return <Text type="supporting">Loading your runs…</Text>
  const rows = runs
    .flatMap((run) =>
      run.children
        .filter((c) => LIVE.has(c.analyzerWire ?? ''))
        .map((c) => ({ run, child: c })),
    )
    .sort(
      (a, b) =>
        Number(isActive(b.child.state)) - Number(isActive(a.child.state)) ||
        b.run.createdAt.localeCompare(a.run.createdAt),
    )
    .slice(0, 20)
  if (!rows.length) return <Text type="supporting">No sandbox runs yet.</Text>
  return (
    <VStack gap={2}>
      {rows.map(({ run, child }) => {
        const wire = child.analyzerWire ?? ''
        const live = isActive(child.state) && child.runOptions?.liveVideo
        const href = live
          ? `/live/${run.id}/${wire}`
          : child.resultHref || `/payloads/${run.hash}`
        return (
          <VStack key={`${run.id}-${wire}`} gap={0}>
            <HStack gap={2} vAlign="center" wrap="wrap">
              <ActionLink href={href}>
                {run.label || run.hash.slice(0, 12)}
              </ActionLink>
              {run.id === current && (
                <Token size="sm" color="orange" label="open" />
              )}
            </HStack>
            <HStack gap={2} vAlign="center" wrap="wrap">
              <RunStateToken state={child.state} />
              <Text type="supporting">{`${wire.replace('-sandbox', '')} · ${formatRelative(run.createdAt)}`}</Text>
            </HStack>
          </VStack>
        )
      })}
    </VStack>
  )
}

const isActive = (state: string) => state === 'queued' || state === 'running'
