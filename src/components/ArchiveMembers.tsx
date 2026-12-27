// apiary-dashboard#673: the members of one captured archive. Which members can
// be chosen, why not, and which analyzers take each one are the backend's
// answer (APIARY#4675); this draws them and sends back what was confirmed.
import { useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { Link } from '@astryxdesign/core/Link'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Heading, Text } from '@astryxdesign/core/Text'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import type {
  ArchiveChosenWire,
  ArchiveMemberWire,
  ArchiveSelectionWire,
} from '#/data/contracts/evidence'
import {
  approveArchiveSelectionWrite,
  declineArchiveSelectionWrite,
} from '#/data/writes'
import { formatBytes } from '#/lib/format'
import { useDataMutation } from '#/lib/mutation'
import { useGuardedAction } from '#/lib/useGuardedAction'

type Picked = { member: ArchiveMemberWire; analyzers: Record<string, true> }

const chosenColumns: TableColumn<ArchiveChosenWire>[] = [
  { key: 'name', header: 'Member', width: proportional(2) },
  {
    key: 'analyzers',
    header: 'Analyzers',
    width: proportional(1),
    renderCell: (row) => row.analyzers.join(', '),
  },
  {
    key: 'sha256',
    header: 'Result',
    width: proportional(2),
    renderCell: (row) =>
      row.run_id ? (
        <Link href={`/payloads/${row.sha256}/runs`}>Runs of this member</Link>
      ) : (
        <Text type="supporting">Not queued: {row.error}</Text>
      ),
  },
]

export function ArchiveMembers({
  selection,
}: {
  selection: ArchiveSelectionWire
}) {
  // Kept whole, so a member filtered out of view stays chosen and reviewable.
  const [picked, setPicked] = useState<Record<string, Picked>>({})
  const approve = useDataMutation(approveArchiveSelectionWrite())
  const decline = useDataMutation(declineArchiveSelectionWrite())
  const { error, guard } = useGuardedAction()
  const open =
    selection.state === 'awaiting' &&
    !selection.changed &&
    !selection.unavailable
  const review = Object.values(picked)
  const full = review.length >= selection.max_selected
  const busy = approve.isPending || decline.isPending

  const pick = (member: ArchiveMemberWire, on: boolean) =>
    setPicked((current) => {
      const { [member.id]: _, ...rest } = current
      return on ? { ...rest, [member.id]: { member, analyzers: {} } } : rest
    })
  const setAnalyzer = (id: string, analyzer: string, on: boolean) =>
    setPicked((current) => {
      const entry = current[id]
      const { [analyzer]: _, ...others } = entry.analyzers
      const analyzers = on ? { ...others, [analyzer]: true as const } : others
      return { ...current, [id]: { ...entry, analyzers } }
    })

  const columns: TableColumn<ArchiveMemberWire>[] = [
    {
      key: 'choose',
      header: 'Choose',
      width: pixel(80),
      renderCell: (row) => (
        <CheckboxInput
          label={`Choose member ${row.number}`}
          isLabelHidden
          value={row.id in picked}
          isDisabled={!open || !row.selectable || (full && !(row.id in picked))}
          onChange={(on) => pick(row, on)}
        />
      ),
    },
    { key: 'number', header: 'No.', width: pixel(64) },
    {
      key: 'name',
      header: 'Name',
      width: proportional(3),
      renderCell: (row) => (
        <Text type="code">
          {row.name}
          {row.name_clipped ? ' (name cut)' : ''}
        </Text>
      ),
    },
    {
      key: 'size',
      header: 'Size',
      width: pixel(96),
      renderCell: (row) => formatBytes(row.size),
    },
    {
      key: 'kind',
      header: 'Kind',
      width: proportional(1),
      renderCell: (row) => row.kind ?? '—',
    },
    {
      key: 'sha256',
      header: 'SHA-256',
      width: proportional(2),
      renderCell: (row) => (
        <Text type="code" maxLines={1}>
          {row.sha256 ?? '—'}
        </Text>
      ),
    },
    {
      key: 'reason',
      header: 'Eligibility',
      width: proportional(2),
      renderCell: (row) => row.reason ?? 'Can be chosen',
    },
  ]

  return (
    <VStack gap={4}>
      {selection.chosen.length > 0 && (
        <VStack gap={2}>
          <Heading level={2}>Chosen</Heading>
          <Table
            data={selection.chosen}
            columns={chosenColumns}
            idKey="member"
            density="compact"
          />
        </VStack>
      )}
      <Table
        data={selection.members}
        columns={columns}
        idKey="id"
        density="compact"
      />
      {open && review.length > 0 && (
        <Card padding={4}>
          <VStack gap={4}>
            <Heading level={2}>Review</Heading>
            {review.map(({ member, analyzers }) => (
              <VStack key={member.id} gap={2}>
                <Text type="label">
                  Member {member.number}: {member.name}
                </Text>
                <HStack gap={4} wrap="wrap">
                  {member.analyzers.map((a) => (
                    <CheckboxInput
                      key={a.id}
                      label={
                        a.detonates ? `${a.name} (runs it in a guest)` : a.name
                      }
                      value={a.id in analyzers}
                      onChange={(on) => setAnalyzer(member.id, a.id, on)}
                    />
                  ))}
                </HStack>
              </VStack>
            ))}
            <HStack gap={3} vAlign="center">
              <Button
                label={`Queue ${review.length} ${review.length === 1 ? 'run' : 'runs'}`}
                variant="primary"
                isDisabled={
                  busy || review.some((p) => !Object.keys(p.analyzers).length)
                }
                isLoading={approve.isPending}
                onClick={() =>
                  void guard(() =>
                    approve.mutateAsync([
                      selection.id,
                      {
                        revision: selection.revision,
                        members: review.map((p) => ({
                          member: p.member.id,
                          analyzers: Object.keys(p.analyzers),
                        })),
                      },
                    ]),
                  )
                }
              />
              <Text type="supporting">
                One run per chosen member, at most {selection.max_selected}.
              </Text>
            </HStack>
          </VStack>
        </Card>
      )}
      {selection.state === 'awaiting' && (
        <HStack>
          <Button
            label="Finish without running"
            variant="secondary"
            isDisabled={busy}
            isLoading={decline.isPending}
            onClick={() =>
              void guard(() => decline.mutateAsync([selection.id]))
            }
          />
        </HStack>
      )}
      {error && <Text type="supporting">{error}</Text>}
    </VStack>
  )
}
