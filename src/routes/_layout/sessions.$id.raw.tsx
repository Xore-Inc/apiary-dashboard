import { useState } from 'react'
import { pageSsr } from '#/lib/pageSsr'
import { JsonBlock } from '#/components/EntityBlocks'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { VStack } from '@astryxdesign/core/Stack'
import { Panel } from '#/components/DashboardBlocks'
import { RecordFields } from '#/components/RecordFields'
import { Text } from '@astryxdesign/core/Text'
import { formatDateTime, formatNumber } from '#/lib/format'
import { usePageQuery } from '#/lib/query'
import { sessionDetailQuery } from '#/data/resources'
import type { HoneypotEvent } from '#/data/types'

const parent = getRouteApi('/_layout/sessions/$id')

export const Route = createFileRoute('/_layout/sessions/$id/raw')({
  ssr: pageSsr,
  component: TabView,
  pendingComponent: TabView,
})

/** One record, field by field (APIARY#4373). Its fields render when it is
 * opened, so a thousand-record session stays light until one is read. */
function RecordItem({
  record,
  event,
  index,
}: {
  record: Record<string, unknown>
  event: HoneypotEvent | undefined
  index: number
}) {
  const [open, setOpen] = useState(false)
  const title = event
    ? [formatDateTime(event.timestamp), event.sensor, event.eventName]
        .filter(Boolean)
        .join(' · ')
    : `Record ${index + 1}`
  return (
    <Collapsible
      trigger={<Text>{title}</Text>}
      isOpen={open}
      onOpenChange={setOpen}
    >
      {open && <RecordFields record={record} />}
    </Collapsible>
  )
}

function TabView() {
  const session = usePageQuery(sessionDetailQuery(parent.useParams().id))
  const shown = session?.records.length ?? 0
  // The session's search loads its first 1000 records; a longer session says so.
  const partial = !!session && session.total > shown
  return (
    <VStack gap={4}>
      {session && shown > 0 && (
        <Panel title="Every record, field by field">
          <Text type="supporting">
            Open a record for every field it has, in plain words, with the raw
            field name under each value.
          </Text>
          <VStack gap={2}>
            {session.records.map((record, i) => (
              <RecordItem
                key={session.events[i]?.id ?? String(i)}
                record={record}
                event={session.events.at(i)}
                index={i}
              />
            ))}
          </VStack>
        </Panel>
      )}
      <Panel title="Every record in this session">
        {partial && (
          <Text type="supporting">{`Showing the first ${formatNumber(shown)} of ${formatNumber(session.total)} records. Open an event for its own record.`}</Text>
        )}
        <JsonBlock value={session?.records} maxHeight={960} />
      </Panel>
    </VStack>
  )
}
