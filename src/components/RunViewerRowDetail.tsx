// The run viewer's row details (apiary-dashboard#612, steps 3a, 3b, 3d; #689): Network stream (a connection's kept bytes as Send/Recv chunks),
// Request details (request and response, every header, the bodies) and
// Threat details (the IDS alert, its flow, its rule metadata). The backend
// writes every value, the hex lines and the text renderings included
// (GET .../network/{tab}/{row}); this file renders them. The HEX/Text switch
// only picks which of the backend's two renderings to show. A threat's
// stream button opens its connection's stream; Back leads to the threat.
import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { Link } from '@astryxdesign/core/Link'
import { Pagination } from '@astryxdesign/core/Pagination'
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@astryxdesign/core/SegmentedControl'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Switch } from '@astryxdesign/core/Switch'
import { Table } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { Panel } from '#/components/DashboardBlocks'
import { DetailRegion } from '#/components/DetailRegion'
import { DisplayFacts } from '#/components/DisplayRegions'
import type { Place } from '#/components/RunViewer'
import { runViewerRowQuery } from '#/data/resources'
import type { RunViewerBytes, RunViewerRowDetail } from '#/data/types'
import { describeError } from '#/lib/actionError'
import { keepWithin } from '#/lib/query'

export type RowTab = 'connections' | 'http' | 'threats'

const TONE = {
  danger: 'red',
  warning: 'orange',
  info: 'blue',
  neutral: 'gray',
} as const

const TITLE: Record<RowTab, string> = {
  connections: 'Network stream',
  http: 'Request details',
  threats: 'Threat details',
}

type HexLine = RunViewerBytes['lines'][number] & { id: string }

/** The backend's hex lines as a table: offset, hex, ASCII. */
function HexLines({ lines }: { lines: RunViewerBytes['lines'] }) {
  const data: HexLine[] = lines.map((line) => ({ ...line, id: line.offset }))
  return (
    <Table
      data={data}
      idKey="id"
      density="compact"
      aria-label="Hex dump"
      columns={[
        {
          key: 'offset',
          header: 'Offset',
          renderCell: (line: HexLine) => <Text type="code">{line.offset}</Text>,
        },
        {
          key: 'hex',
          header: 'Hex',
          renderCell: (line: HexLine) => <Text type="code">{line.hex}</Text>,
        },
        {
          key: 'ascii',
          header: 'ASCII',
          renderCell: (line: HexLine) => <Text type="code">{line.ascii}</Text>,
        },
      ]}
    />
  )
}

function Bytes({ body }: { body: RunViewerBytes }) {
  if (body.state !== 'ok')
    return <Text type="supporting">{body.note || 'No body.'}</Text>
  return (
    <VStack gap={1}>
      <HStack gap={2} vAlign="center" wrap="wrap">
        <Token size="sm" color="gray" label={body.size_text} />
        {body.sha256 && <Text type="code">{body.sha256}</Text>}
      </HStack>
      {body.render === 'hex' ? (
        <HexLines lines={body.lines} />
      ) : (
        <CodeBlock code={body.text} isWrapped hasCopyButton />
      )}
      {body.note && <Text type="supporting">{body.note}</Text>}
    </VStack>
  )
}

function Raw({ raw }: { raw: string }) {
  return (
    <Collapsible trigger="Raw record">
      <CodeBlock code={raw} language="json" hasCopyButton />
    </Collapsible>
  )
}

const BACK: Record<RowTab, string> = {
  connections: 'Back to connections',
  http: 'Back to HTTP requests',
  threats: 'Back to network threats',
}

export function RowDetail({
  runId,
  analyzerId,
  tab,
  row,
  place,
}: {
  runId: string
  analyzerId: string
  tab: RowTab
  row: number
  place: Place
}) {
  const stream = place.stream ?? 1
  // The chunk page belongs to one stream of one row, all of it or not.
  const [chunks, setChunks] = useState({ of: '', page: 1, all: false })
  const of = `${row}/${stream}`
  const page = chunks.of === of ? chunks.page : 1
  const { all } = chunks
  const read = useQuery({
    ...keepWithin(
      5,
      runViewerRowQuery(runId, analyzerId, tab, row, stream, page, all),
    ),
  })
  const shown = useRef('')
  // Another row: its own content or none; another page of a stream stays.
  const data =
    read.isPlaceholderData && shown.current !== of ? undefined : read.data
  if (read.data && !read.isPlaceholderData) shown.current = of
  return (
    <DetailRegion
      record={of}
      title={TITLE[tab]}
      subtitle={
        data?.kind === 'threat'
          ? data.subtitle
          : data?.kind === 'stream'
            ? data.header.text
            : undefined
      }
      back={place.via === undefined ? BACK[tab] : 'Back to the threat'}
      onBack={() =>
        place.back(
          place.via === undefined
            ? { row: null }
            : { view: 'threats', row: place.via },
        )
      }
    >
      <VStack
        data-viewer-row-detail={tab}
        aria-busy={read.isPlaceholderData || undefined}
      >
        {read.error ? (
          <Banner
            status="error"
            title="The details did not load"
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
        ) : !data ? (
          <VStack gap={1.5} aria-busy>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} width={`${85 - i * 7}%`} height={16} />
            ))}
          </VStack>
        ) : data.kind === 'threat' ? (
          <VStack gap={3}>
            <HStack gap={2} vAlign="center" wrap="wrap">
              <Token
                size="md"
                color={TONE[data.badge.tone]}
                label={data.badge.label}
              />
              <Token size="sm" color="gray" label={data.severity_label} />
            </HStack>
            <Text weight="semibold">{data.title}</Text>
            <DisplayFacts facts={data.facts} />
            <HStack gap={2} vAlign="center" wrap="wrap">
              <Button
                label={data.stream.label}
                size="sm"
                variant="secondary"
                isDisabled={data.stream.row === null}
                tooltip={data.stream.reason || undefined}
                onClick={() => {
                  if (data.stream.row === null) return
                  place.open({
                    view: 'connections',
                    row: data.stream.row,
                    via: row,
                  })
                }}
              />
              {data.stream.reason && (
                <Text type="supporting">{data.stream.reason}</Text>
              )}
            </HStack>
            <Panel title="Rule metadata">
              {data.metadata.length ? (
                <DisplayFacts facts={data.metadata} />
              ) : (
                <Text type="supporting">{data.metadata_empty}</Text>
              )}
            </Panel>
            <Panel title="Rule">
              <Text type="supporting">{data.rule.text}</Text>
            </Panel>
            <Link href={data.source.href} isExternalLink>
              {data.source.label}
            </Link>
            <Raw raw={data.raw} />
          </VStack>
        ) : data.kind === 'request' ? (
          <VStack gap={3}>
            <Text type="code">{data.title}</Text>
            {data.note && <Text type="supporting">{data.note}</Text>}
            {data.sections.map((section) => (
              <Collapsible
                key={section.id}
                trigger={section.label}
                defaultIsOpen
              >
                <VStack gap={3}>
                  <DisplayFacts facts={section.facts} />
                  <Text weight="semibold">Headers</Text>
                  {section.headers.length ? (
                    <DisplayFacts
                      facts={section.headers.map((header) => ({
                        label: header.name,
                        value: header.value,
                        code: true,
                      }))}
                    />
                  ) : (
                    <Text type="supporting">
                      {section.headers_note || 'No headers.'}
                    </Text>
                  )}
                  <Text weight="semibold">Body</Text>
                  <Bytes body={section.body} />
                </VStack>
              </Collapsible>
            ))}
            <Raw raw={data.raw} />
          </VStack>
        ) : (
          <StreamView
            data={data}
            onStream={(next) => place.go({ stream: next })}
            all={all}
            onAll={(next) => setChunks({ of, page: 1, all: next })}
            onPage={(next) => setChunks({ of, page: next, all })}
          />
        )}
      </VStack>
    </DetailRegion>
  )
}

function StreamView({
  data,
  onStream,
  all,
  onAll,
  onPage,
}: {
  data: Extract<RunViewerRowDetail, { kind: 'stream' }>
  onStream: (next: number) => void
  all: boolean
  onAll: (next: boolean) => void
  onPage: (next: number) => void
}) {
  const [view, setView] = useState<'hex' | 'text'>('hex')
  return (
    <VStack gap={3}>
      <HStack gap={2} vAlign="center" wrap="wrap">
        <Token size="sm" color="gray" label={data.header.proto} />
        <Text type="code">{data.header.remote}</Text>
      </HStack>
      {data.state !== 'ok' ? (
        <VStack gap={0} data-viewer-empty="stream">
          <Text weight="semibold">Not captured for this run</Text>
          <Text type="supporting">{data.reason}</Text>
        </VStack>
      ) : (
        <>
          <DisplayFacts facts={data.facts} />
          <Text type="supporting">{data.fingerprints.text}</Text>
          <HStack gap={2} vAlign="center" wrap="wrap">
            <Button
              label="Previous stream"
              size="sm"
              variant="secondary"
              isDisabled={data.prev === null}
              onClick={() => data.prev !== null && onStream(data.prev)}
            />
            <Text data-viewer-position>{data.position_text}</Text>
            <Button
              label="Next stream"
              size="sm"
              variant="secondary"
              isDisabled={data.next === null}
              onClick={() => data.next !== null && onStream(data.next)}
            />
            <SegmentedControl
              label="View"
              size="sm"
              value={view}
              onChange={(next) => setView(next as 'hex' | 'text')}
            >
              <SegmentedControlItem value="hex" label="HEX" />
              <SegmentedControlItem value="text" label="Text" />
            </SegmentedControl>
            <Switch label="Show all" value={all} onChange={onAll} />
            <Text type="supporting">{data.chunks.total_text}</Text>
          </HStack>
          {data.note && <Text type="supporting">{data.note}</Text>}
          {data.chunks.items.map((chunk) => (
            <VStack
              key={chunk.index}
              gap={1}
              data-viewer-chunk={chunk.direction}
            >
              <HStack gap={2} vAlign="center" wrap="wrap">
                <Token
                  size="sm"
                  color={chunk.direction === 'send' ? 'blue' : 'green'}
                  label={chunk.label}
                />
                <Text type="supporting">{chunk.size_text}</Text>
                <Text type="code">{chunk.offset_text}</Text>
              </HStack>
              {view === 'hex' ? (
                <HexLines lines={chunk.lines} />
              ) : (
                <CodeBlock code={chunk.text} isWrapped hasCopyButton />
              )}
              {chunk.more_text && (
                <Text type="supporting">{chunk.more_text}</Text>
              )}
            </VStack>
          ))}
          {data.chunks.pages > 1 && (
            <Pagination
              page={data.chunks.page}
              onChange={onPage}
              totalItems={data.chunks.total}
              pageSize={data.chunks.size}
              variant="count"
            />
          )}
        </>
      )}
    </VStack>
  )
}
