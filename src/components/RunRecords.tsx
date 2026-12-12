// What one sandbox analyzer of a run recorded, in the run view (APIARY#4182):
// its output by section (logcat included), the files it created or changed
// with their content previews, and the files it exported with their
// downloads. The backend writes out every value (GET
// /api/v1/workbench/runs/{id}/records/{analyzer_id}); this only renders it.
import { useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { Link } from '@astryxdesign/core/Link'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import type { RunRecords as Records } from '#/data/types'
import { runRecordsQuery } from '#/data/resources'
import { describeError } from '#/lib/actionError'
import { apiHref } from '#/lib/apiHref'
import { browserTimeZone } from '#/lib/browserZone'
import { useIsAdmin } from '#/lib/session'

type FileRow = Records['files']['rows'][number]
type ArtifactRow = Records['artifacts']['rows'][number]

const FILE_COLUMNS: TableColumn<FileRow>[] = [
  {
    key: 'path',
    header: 'Path',
    width: proportional(3),
    renderCell: (row) => (
      <VStack gap={0}>
        <Text type="code">{row.path}</Text>
        {row.process && <Text type="supporting">by {row.process}</Text>}
      </VStack>
    ),
  },
  {
    key: 'operation',
    header: 'Change',
    width: pixel(104),
    renderCell: (row) =>
      row.operation ? <Token size="sm" label={row.operation} /> : null,
  },
  {
    key: 'size',
    header: 'Size',
    width: pixel(88),
    align: 'end',
    renderCell: (row) => <Text type="supporting">{row.size}</Text>,
  },
  {
    key: 'modified',
    header: 'When',
    width: pixel(184),
    renderCell: (row) => <Text type="supporting">{row.modified}</Text>,
  },
  {
    key: 'preview',
    header: 'Content',
    width: proportional(2),
    renderCell: (row) => <Text type="code">{row.preview}</Text>,
  },
]

const ARTIFACT_COLUMNS: TableColumn<ArtifactRow>[] = [
  {
    key: 'filename',
    header: 'File',
    width: proportional(2),
    renderCell: (row) => <Link href={apiHref(row.href)}>{row.filename}</Link>,
  },
  {
    key: 'kind',
    header: 'Kind',
    width: pixel(160),
    renderCell: (row) => <Token size="sm" label={row.kind} />,
  },
  {
    key: 'size',
    header: 'Size',
    width: pixel(112),
    align: 'end',
    renderCell: (row) => <Text type="supporting">{row.size}</Text>,
  },
]

/** An administrator's read (the backend refuses it to a viewer, as it does
 * the artifact downloads): for a viewer nothing is fetched or shown. */
export function RunRecords({
  runId,
  analyzerId,
}: {
  runId: string
  analyzerId: string
}) {
  const isAdmin = useIsAdmin()
  return isAdmin ? (
    <RecordsRegion runId={runId} analyzerId={analyzerId} />
  ) : null
}

function RecordsRegion({
  runId,
  analyzerId,
}: {
  runId: string
  analyzerId: string
}) {
  const { data, error, refetch } = useQuery(
    runRecordsQuery(runId, analyzerId, browserTimeZone()),
  )
  if (error)
    return (
      <Banner
        status="error"
        title="What the run recorded did not load"
        description={describeError(error)}
        endContent={
          <Button
            label="Try again"
            size="sm"
            variant="secondary"
            onClick={() => void refetch()}
          />
        }
      />
    )
  if (!data)
    return (
      <VStack gap={2} aria-busy>
        <Skeleton height={24} width={280} />
        <Skeleton height={120} />
      </VStack>
    )
  return (
    <VStack gap={3} data-run-records={analyzerId}>
      {data.notice && <Banner status="info" title={data.notice} />}
      {data.output.map((section) => (
        <Collapsible
          key={section.title}
          trigger={section.title}
          defaultIsOpen={section.open}
        >
          <VStack gap={1}>
            <CodeBlock
              isWrapped
              code={section.text}
              language="text"
              maxHeight={320}
            />
            {section.note && <Text type="supporting">{section.note}</Text>}
          </VStack>
        </Collapsible>
      ))}
      {data.imported && (
        <Collapsible trigger="Files created or changed" defaultIsOpen>
          {data.files.rows.length === 0 ? (
            <Text type="supporting">{data.files.empty_text}</Text>
          ) : (
            <VStack gap={1}>
              <Table
                data={data.files.rows}
                columns={FILE_COLUMNS}
                idKey="id"
                density="compact"
              />
              {data.files.note && (
                <Text type="supporting">{data.files.note}</Text>
              )}
            </VStack>
          )}
        </Collapsible>
      )}
      <Collapsible trigger="Exported files" defaultIsOpen>
        {data.artifacts.rows.length === 0 ? (
          <Text type="supporting">{data.artifacts.empty_text}</Text>
        ) : (
          <Table
            data={data.artifacts.rows}
            columns={ARTIFACT_COLUMNS}
            idKey="filename"
            density="compact"
          />
        )}
      </Collapsible>
    </VStack>
  )
}
