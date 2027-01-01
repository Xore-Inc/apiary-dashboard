// What the stored mail carried, and how much of it is held as a file
// (APIARY#4716). GET /api/v1/mail-attachments counts over the stored mail when
// it is asked for, so this is read when the tab opens and on request, never on
// the live interval.
import { useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Panel } from '#/components/DashboardBlocks'
import type { MailAttachmentsWire } from '#/data/contracts/evidence'
import { mailAttachmentsQuery } from '#/data/resources'
import { describeError } from '#/lib/actionError'
import { formatDateTime, formatNumber } from '#/lib/format'
import { orPending } from '#/lib/pending'
import { useIsAdmin } from '#/lib/session'

const columns: TableColumn<MailAttachmentsWire['states'][number]>[] = [
  { key: 'label', header: 'Attachment', width: proportional(1) },
  {
    key: 'count',
    header: 'Count',
    width: pixel(80),
    align: 'end',
    renderCell: (row) => formatNumber(row.count),
  },
]

function Counts({ data }: { data: MailAttachmentsWire }) {
  return (
    <VStack gap={3}>
      {data.read < data.mails && (
        <Banner
          status="info"
          title="Only the newest mails were read"
          description={`${formatNumber(data.read)} of ${formatNumber(data.mails)} stored mails are in this count.`}
        />
      )}
      {!!data.empty_mails && (
        <Text type="supporting">
          {`Empty mails, of which nothing was received: ${formatNumber(data.empty_mails)}.`}
        </Text>
      )}
      {data.unreadable > 0 && (
        <Banner
          status="warning"
          title="Some mails could not be read"
          description={`Mails with unreadable content: ${formatNumber(data.unreadable)}. Their attachments are not counted.`}
        />
      )}
      <Text>
        {`Mails read: ${formatNumber(data.read)}. Mails with attachments: ${formatNumber(data.with_attachments)}. Attachments: ${formatNumber(data.attachments)}, different files: ${formatNumber(data.distinct)}.`}
      </Text>
      {data.attachments > 0 && (
        <Table
          data={data.states}
          columns={columns}
          idKey="state"
          density="compact"
          aria-label="Attachments by what the payload inventory has"
        />
      )}
      <Text>
        {data.stored_percent === null
          ? 'No share is given: no attachment could be compared with the payload inventory.'
          : `Held in the payload inventory: ${formatNumber(data.stored_percent)} % of the ${formatNumber(data.compared)} attachments that could be compared.`}
      </Text>
      {data.left_out > 0 && (
        <Text type="supporting">
          {`Not counted, because a mail had too many: ${formatNumber(data.left_out)}.`}
        </Text>
      )}
      {data.from && data.to && (
        <Text type="supporting">
          {`Mails stored from ${formatDateTime(data.from)} to ${formatDateTime(data.to)}.`}
        </Text>
      )}
    </VStack>
  )
}

function Report() {
  const read = useQuery(mailAttachmentsQuery())
  const data = orPending(read.data)
  const error = orPending(read.error)
  return (
    <Panel title="Mail attachments held as files">
      <VStack gap={3} aria-busy={!data && !error}>
        <HStack gap={3} vAlign="center" wrap="wrap">
          <Text type="supporting">
            Every attachment of the stored mail, compared by checksum with the
            payload inventory. Nothing is stored or looked up outside.
          </Text>
          <Button
            label="Count again"
            size="sm"
            variant="secondary"
            isLoading={read.isFetching}
            onClick={() => void read.refetch()}
          />
        </HStack>
        {error && (
          <Banner
            status="error"
            title="Attachments were not counted"
            description={`${describeError(error)}${data ? ' The counts below are from the last successful read.' : ''}`}
          />
        )}
        {data ? <Counts data={data} /> : !error && <Skeleton height={160} />}
      </VStack>
    </Panel>
  )
}

/** Mail and payloads are an administrator's, and so is this count. */
export function MailAttachments() {
  return useIsAdmin() ? <Report /> : null
}
