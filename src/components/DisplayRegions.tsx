// A record page's sections as the backend writes them out (APIARY
// display_regions.rs, dash#596): each region a panel of facts, paragraphs, a
// code block, tables and lists, every value already a string. Nothing here
// sorts, filters, counts or formats: the regions render as they come, and a
// region with no record shows the backend's sentence saying so.
import { Button } from '@astryxdesign/core/Button'
import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { Pagination } from '@astryxdesign/core/Pagination'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Panel } from '#/components/DashboardBlocks'
import type {
  DisplayFact,
  DisplayList,
  DisplayRegion,
  DisplayRow,
  DisplayTable,
} from '#/data/types'

export function DisplayFacts({ facts }: { facts: DisplayFact[] }) {
  return (
    <MetadataList label={{ position: 'start', width: 168 }}>
      {facts.map((fact) => (
        <MetadataListItem key={fact.label} label={fact.label}>
          {fact.code ? <Text type="code">{fact.value}</Text> : fact.value}
        </MetadataListItem>
      ))}
    </MetadataList>
  )
}

function RegionTable({
  table,
  onOpen,
  openRow,
}: {
  table: DisplayTable
  onOpen?: (row: DisplayRow) => void
  openRow?: string
}) {
  const columns: TableColumn<DisplayRow>[] = table.columns.map((column) => ({
    key: column.key,
    header: column.label,
    width: column.width === 'narrow' ? pixel(128) : proportional(1),
    align: column.align,
    renderCell: (row) =>
      column.code ? (
        <Text type="code">{row.cells[column.key] ?? ''}</Text>
      ) : (
        (row.cells[column.key] ?? '')
      ),
  }))
  // A row with a detail (the backend's `detail` cell) gets its button.
  if (onOpen)
    columns.push({
      key: 'detail',
      header: '',
      width: pixel(96),
      renderCell: (row) =>
        'detail' in row.cells && row.cells.detail !== '' ? (
          <Button
            label="Details"
            size="sm"
            variant={row.cells.detail === openRow ? 'secondary' : 'ghost'}
            aria-current={row.cells.detail === openRow || undefined}
            onClick={() => onOpen(row)}
            data-viewer-row-open={row.cells.detail}
          />
        ) : null,
    })
  return (
    <VStack gap={2}>
      {table.caption && <Text weight="semibold">{table.caption}</Text>}
      {table.rows.length === 0 ? (
        <Text type="supporting">{table.empty ?? '—'}</Text>
      ) : (
        <Table
          data={table.rows}
          columns={columns}
          idKey="id"
          density="compact"
          aria-label={table.caption || table.id}
        />
      )}
      {table.note && <Text type="supporting">{table.note}</Text>}
    </VStack>
  )
}

export function RegionList({ list }: { list: DisplayList }) {
  return (
    <VStack gap={1}>
      {list.caption && <Text weight="semibold">{list.caption}</Text>}
      {list.items.length === 0 ? (
        <Text type="supporting">{list.empty ?? '—'}</Text>
      ) : (
        list.items.map((item, i) => (
          <Text key={`${i}-${item}`} type={list.code ? 'code' : undefined}>
            {item}
          </Text>
        ))
      )}
      {list.note && <Text type="supporting">{list.note}</Text>}
    </VStack>
  )
}

/** One region as a panel. `onPage` moves its pager (the URL's parameter). */
export function DisplayRegionPanel({
  region,
  onPage,
  busy,
  onOpen,
  openRow,
}: {
  region: DisplayRegion
  onPage?: (param: string, page: number) => void
  busy?: boolean
  /** Opens a row's detail; tables show a Details button per row. */
  onOpen?: (row: DisplayRow) => void
  /** The `detail` cell of the row whose detail is open. */
  openRow?: string
}) {
  const pager = region.pager
  return (
    <VStack as="section" data-region={region.id} aria-busy={busy || undefined}>
      <Panel title={region.title}>
        <VStack gap={3}>
          {region.description && (
            <Text type="supporting">{region.description}</Text>
          )}
          {region.empty ? (
            <Text type="supporting">{region.empty}</Text>
          ) : (
            <>
              {region.facts && region.facts.length > 0 && (
                <DisplayFacts facts={region.facts} />
              )}
              {region.text?.map((paragraph) => (
                <Text key={paragraph}>{paragraph}</Text>
              ))}
              {region.code_block && (
                <CodeBlock
                  isWrapped
                  code={region.code_block}
                  hasCopyButton={false}
                />
              )}
              {region.tables?.map((table) => (
                <RegionTable
                  key={table.id}
                  table={table}
                  onOpen={onOpen}
                  openRow={openRow}
                />
              ))}
              {region.lists?.map((list) => (
                <RegionList key={list.id} list={list} />
              ))}
              {pager && (
                <HStack hAlign="between" vAlign="center" gap={2} wrap="wrap">
                  <Text type="supporting">{pager.range_text}</Text>
                  {pager.pages > 1 && onPage && (
                    <Pagination
                      page={pager.page}
                      onChange={(next) => onPage(pager.param, next)}
                      totalItems={pager.total}
                      pageSize={pager.size}
                      variant="count"
                    />
                  )}
                </HStack>
              )}
            </>
          )}
        </VStack>
      </Panel>
    </VStack>
  )
}

/** A page's regions: those with something to show as panels, and after them
 * one line each for the others, with the backend's sentence that names what
 * was looked for (#450). `shows` picks the regions of the open section. */
export function DisplayRegions({
  regions,
  shows,
  onPage,
  busy,
}: {
  regions: DisplayRegion[]
  shows: (region: DisplayRegion) => boolean
  onPage?: (param: string, page: number) => void
  /** Another page of a paged region is loading. */
  busy?: boolean
}) {
  return (
    <VStack gap={4}>
      {regions.map((region) =>
        shows(region) && !region.empty ? (
          <DisplayRegionPanel
            key={region.id}
            region={region}
            onPage={onPage}
            busy={busy && region.pager !== undefined}
          />
        ) : null,
      )}
      {regions.some((region) => shows(region) && region.empty) && (
        <Panel title="Nothing found">
          <MetadataList label={{ position: 'start', width: 168 }}>
            {regions.map((region) =>
              shows(region) && region.empty ? (
                <MetadataListItem key={region.id} label={region.title}>
                  <Text type="supporting" data-region={region.id}>
                    {region.description
                      ? `${region.description} ${region.empty}`
                      : region.empty}
                  </Text>
                </MetadataListItem>
              ) : null,
            )}
          </MetadataList>
        </Panel>
      )}
    </VStack>
  )
}
