import { pageSsr } from '#/lib/pageSsr'
import { useMemo, useState } from 'react'
import { reportPdfHref } from '#/lib/reportPdf'
import { ConfirmDialog } from '#/components/AppDialog'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/Stack'
import { pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { createFileRoute } from '@tanstack/react-router'
import { FacetSelect } from '#/components/FacetSelect'
import { listParam, toParam } from '#/lib/searchParams'
import { Pending } from '#/components/Pending'
import { RecordList } from '#/components/RecordList'
import { deleteGeneratedReportWrite } from '#/data/writes'
import { useDataMutation } from '#/lib/mutation'
import type { ReportHistoryRow } from '#/data/types'
import { formatDateTime, formatNumber } from '#/lib/format'
import { useGuardedAction } from '#/lib/useGuardedAction'
import { FieldStatus } from '@astryxdesign/core/FieldStatus'
import { reportTabs } from '#/lib/navFamilies'
import { useIsAdmin } from '#/lib/session'
import { ensure, usePageQuery } from '#/lib/query'
import { reportHistoryQuery } from '#/data/resources'

export const Route = createFileRoute('/_layout/reports/history')({
  ssr: pageSsr,
  staticData: { viewTabs: reportTabs },
  validateSearch: (
    search: Record<string, unknown>,
  ): { origin?: string; template?: string } => ({
    origin: toParam(
      listParam(search.origin).filter(
        (o) => o === 'manual' || o === 'schedule',
      ),
    ),
    template: toParam(listParam(search.template)),
  }),
  loaderDeps: ({ search }) => ({
    origin: search.origin,
    template: search.template,
  }),
  loader: ({ context, deps }) => ensure(context, reportHistoryQuery(deps)),
  component: HistoryPage,
  pendingComponent: HistoryPage,
})

const historyColumns = (
  isAdmin: boolean,
  setConfirm: (row: ReportHistoryRow) => void,
): TableColumn<ReportHistoryRow>[] => [
  {
    key: 'createdAt',
    header: 'Generated',
    width: pixel(184),
    renderCell: (row) => (
      <Text type="supporting">{formatDateTime(row.createdAt)}</Text>
    ),
  },
  {
    key: 'title',
    header: 'Title',
    width: proportional(2),
    renderCell: (row) => <Text weight="semibold">{row.title}</Text>,
  },
  {
    key: 'template',
    header: 'Template',
    width: pixel(168),
    renderCell: (row) => row.templateName,
  },
  {
    key: 'definitionId',
    header: 'From',
    width: proportional(1),
    renderCell: (row) => <Text type="supporting">{row.source}</Text>,
  },
  {
    key: 'origin',
    header: 'Origin',
    width: pixel(96),
    renderCell: (row) => (
      <Token
        size="sm"
        label={row.origin}
        color={row.origin === 'schedule' ? 'blue' : 'gray'}
      />
    ),
  },
  {
    key: 'sizeBytes',
    header: 'Size',
    width: pixel(80),
    align: 'end',
    renderCell: (row) => `${Math.round(row.sizeBytes / 1024)} KB`,
  },
  {
    key: 'id',
    header: '',
    width: pixel(160),
    renderCell: (row) => (
      <HStack gap={1}>
        <Button
          label="PDF"
          size="sm"
          variant="ghost"
          tooltip="Open the PDF in a new tab"
          href={reportPdfHref(row)}
          target="_blank"
          rel="noopener noreferrer"
        />
        {isAdmin && (
          <Button
            label="Delete"
            size="sm"
            variant="ghost"
            onClick={() => setConfirm(row)}
          />
        )}
      </HStack>
    ),
  },
]

/** Every PDF generated, newest first; a row opens the report. */
function HistoryPage() {
  const { origin, template } = Route.useSearch()
  const data = usePageQuery(reportHistoryQuery({ origin, template }))
  const navigate = Route.useNavigate()
  const setFilter = (patch: { origin?: string; template?: string }) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch }) })
  const deleteReport = useDataMutation(deleteGeneratedReportWrite())
  const [confirm, setConfirm] = useState<ReportHistoryRow | null>(null)
  const [busy, setBusy] = useState(false)
  const { error, guard } = useGuardedAction()
  const isAdmin = useIsAdmin()
  // One array while the rights stay, so Table draws only the rows that
  // changed (dash#709).
  const columns = useMemo(() => historyColumns(isAdmin, setConfirm), [isAdmin])

  return (
    <>
      <RecordList
        title="Report history"
        description="Every PDF the studio produced, by hand or on a schedule."
        actions={
          <HStack gap={2} vAlign="center">
            {error && (
              <FieldStatus type="error" variant="detached" message={error} />
            )}
            <Button
              label="Generate a report"
              size="sm"
              href="/reports/generate"
            />
          </HStack>
        }
        toolbar={
          <HStack gap={2} wrap="wrap">
            <FacetSelect
              label="Origin"
              width={180}
              placeholder="Manual and scheduled"
              options={data?.origins ?? []}
              value={listParam(origin)}
              onChange={(values) => setFilter({ origin: toParam(values) })}
            />
            <FacetSelect
              label="Template"
              width={200}
              placeholder="Any template"
              options={data?.templates ?? []}
              value={listParam(template)}
              onChange={(values) => setFilter({ template: toParam(values) })}
            />
            <Text type="supporting">
              <Pending>
                {data &&
                  `${formatNumber(data.matched)} of ${formatNumber(data.total)} reports; the newest ${formatNumber(data.kept)} are kept`}
              </Pending>
            </Text>
          </HStack>
        }
        rows={data?.rows}
        columns={columns}
        getId={(row) => row.id}
        getHref={(row) => `/reports/generated/${row.id}`}
        emptyState={
          data?.total
            ? {
                title: 'No report matches these filters',
                description: `${formatNumber(data.total)} reports are kept; none has this origin and template.`,
                actions: (
                  <Button
                    label="Clear filters"
                    onClick={() =>
                      setFilter({ origin: undefined, template: undefined })
                    }
                  />
                ),
              }
            : {
                title: 'No reports yet',
                description:
                  'Generate one, or wait for a scheduled definition to run.',
              }
        }
      />
      <ConfirmDialog
        isOpen={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
        title="Delete this report?"
        description={`“${confirm?.title ?? ''}” generated ${confirm ? formatDateTime(confirm.createdAt) : ''} will be removed permanently.`}
        actionLabel="Delete"
        isActionLoading={busy}
        onAction={async () => {
          if (!confirm) return
          setBusy(true)
          try {
            await guard(async () => {
              await deleteReport.mutateAsync([confirm.id])
            })
          } finally {
            setBusy(false)
            setConfirm(null)
          }
        }}
      />
    </>
  )
}
