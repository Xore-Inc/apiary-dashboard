import { createFileRoute, useNavigate } from '@tanstack/react-router'
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@astryxdesign/core/SegmentedControl'
import { PayloadAnalysisFrame } from '#/components/PayloadAnalysisFrame'
import { StoredFields } from '#/components/StoredFields'
import type { RecordKind } from '#/data/types'
import { pageSsr } from '#/lib/pageSsr'
import { payloadAnalysisTabs } from '#/lib/navFamilies'

/** The records stored under a payload's hash. */
const RECORDS: Array<{ kind: RecordKind; label: string }> = [
  { kind: 'payload', label: 'Payload and runs' },
  { kind: 'ghidra', label: 'Ghidra' },
  { kind: 'revdeck', label: 'RevDeck' },
  { kind: 'cape', label: 'CAPE' },
  { kind: 'github-analysis', label: 'GitHub' },
]

export const Route = createFileRoute('/_layout/payload-analysis/$hash/fields')({
  ssr: pageSsr,
  staticData: { viewTabs: payloadAnalysisTabs },
  validateSearch: (
    search: Record<string, unknown>,
  ): { record?: RecordKind } => ({
    record: RECORDS.find((r) => r.kind === search.record)?.kind,
  }),
  component: FieldsPage,
  pendingComponent: FieldsPage,
})

function FieldsPage() {
  const { hash } = Route.useParams()
  const { record = 'payload' } = Route.useSearch()
  const navigate = useNavigate()
  return (
    <PayloadAnalysisFrame hash={hash}>
      <SegmentedControl
        label="Record"
        value={record}
        onChange={(value) =>
          void navigate({ to: '.', search: { record: value } } as never)
        }
      >
        {RECORDS.map((r) => (
          <SegmentedControlItem key={r.kind} value={r.kind} label={r.label} />
        ))}
      </SegmentedControl>
      <StoredFields key={record} kind={record} id={hash} />
    </PayloadAnalysisFrame>
  )
}
