// The run viewer's Network section (apiary-dashboard#612, step 3): one tab
// (HTTP requests, connections, DNS requests, network threats) as the backend
// wrote it (GET /api/v1/workbench/runs/{id}/viewer/{analyzer_id}/network/
// {tab}): the table, filtered by text and "only important" and paged by the
// backend, and the run's capture files (PCAPs, TLS key log) to download.
import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { DropdownMenu, DropdownMenuItem } from '@astryxdesign/core/DropdownMenu'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { TextInput } from '@astryxdesign/core/TextInput'
import { DisplayRegionPanel } from '#/components/DisplayRegions'
import { runViewerNetworkQuery } from '#/data/resources'
import type { RunViewerNetwork } from '#/data/types'
import { describeError } from '#/lib/actionError'
import { apiHref } from '#/lib/apiHref'
import { useDebouncedValue } from '#/lib/useDebouncedValue'

export function NetworkTab({
  runId,
  analyzerId,
  tab,
  important,
}: {
  runId: string
  analyzerId: string
  tab: RunViewerNetwork['tab']
  important: boolean
}) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const q = useDebouncedValue(search.trim(), 300)
  const read = useQuery({
    ...runViewerNetworkQuery(runId, analyzerId, tab, q, important, page),
    placeholderData: keepPreviousData,
  })
  const data = read.data?.tab === tab ? read.data : undefined
  return (
    <VStack gap={3} data-viewer-network={tab}>
      <HStack gap={3} wrap="wrap" vAlign="center" hAlign="between">
        <TextInput
          label="Search this table"
          isLabelHidden
          placeholder="Search this table"
          size="sm"
          width={360}
          hasClear
          value={search}
          onChange={(next) => {
            setSearch(next)
            setPage(1)
          }}
        />
        {data && <Captures captures={data.captures} />}
      </HStack>
      {read.error ? (
        <Banner
          status="error"
          title="The table did not load"
          description={describeError(read.error)}
          endContent={
            <Button
              label="Try again"
              size="sm"
              variant="secondary"
              onClick={() => void read.refetch()}
            />
          }
        />
      ) : data ? (
        <DisplayRegionPanel
          region={data.region}
          busy={read.isPlaceholderData}
          onPage={(_, next) => setPage(next)}
        />
      ) : (
        <VStack gap={1.5} aria-busy>
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} width={`${80 - i * 8}%`} height={16} />
          ))}
        </VStack>
      )}
    </VStack>
  )
}

/** The run's capture files: each downloads, or is disabled with the
 * backend's reason. */
function Captures({ captures }: { captures: RunViewerNetwork['captures'] }) {
  return (
    <DropdownMenu
      button={{ label: 'Captures', size: 'sm', variant: 'secondary' }}
    >
      {captures.map((capture) =>
        capture.enabled && capture.href ? (
          <DropdownMenuItem
            key={capture.id}
            label={capture.label}
            description={capture.size}
            href={apiHref(capture.href)}
          />
        ) : (
          <DropdownMenuItem
            key={capture.id}
            label={capture.label}
            description={capture.reason}
            isDisabled
          />
        ),
      )}
    </DropdownMenu>
  )
}
