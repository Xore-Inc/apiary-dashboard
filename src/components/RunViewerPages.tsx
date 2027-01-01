// The run viewer's Browser data tab (apiary-dashboard#612, step 5): the pages
// a URL run's browser opened, as the backend wrote them (GET /api/v1/
// workbench/runs/{id}/viewer/{analyzer_id}/pages): title, URL (text, never a
// link: it may carry a victim's address or token), verdict, facts, the first
// server-made screenshot and the link into the web-page analysis. Filtered
// and paged by the backend.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Badge } from '@astryxdesign/core/Badge'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { Pagination } from '@astryxdesign/core/Pagination'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Thumbnail } from '@astryxdesign/core/Thumbnail'
import { ActionLink } from '#/components/ActionLink'
import { DisplayFacts } from '#/components/DisplayRegions'
import { runViewerPagesQuery } from '#/data/resources'
import type { RunViewerPages } from '#/data/types'
import { describeError } from '#/lib/actionError'
import { useDebouncedValue } from '#/lib/useDebouncedValue'

const BADGE = {
  danger: 'error',
  warning: 'warning',
  success: 'success',
  neutral: 'neutral',
} as const

export function BrowserPages({
  runId,
  analyzerId,
  important,
}: {
  runId: string
  analyzerId: string
  important: boolean
}) {
  const [search, setSearch] = useState('')
  const [unresolved, setUnresolved] = useState(false)
  const [page, setPage] = useState(1)
  const q = useDebouncedValue(search.trim(), 300)
  const read = useQuery(
    runViewerPagesQuery(runId, analyzerId, q, important, page, unresolved),
  )
  const data = read.data
  return (
    <VStack gap={3} data-viewer-pages>
      <TextInput
        label="Search the pages"
        isLabelHidden
        placeholder="Search the pages"
        size="sm"
        width={360}
        hasClear
        value={search}
        onChange={(next) => {
          setSearch(next)
          setPage(1)
        }}
      />
      <Switch
        label="Only unresolved assessments"
        value={unresolved}
        onChange={(next) => {
          setUnresolved(next)
          setPage(1)
        }}
      />
      {read.error ? (
        <Banner
          status="error"
          title="The pages did not load"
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
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} width={`${80 - i * 10}%`} height={64} />
          ))}
        </VStack>
      ) : data.pages.length === 0 ? (
        <Text type="supporting">{data.empty}</Text>
      ) : (
        <VStack gap={3} aria-busy={read.isFetching}>
          {data.pages.map((p) => (
            <PageCard key={p.id} page={p} />
          ))}
          {data.pager.range_text && (
            <Text type="supporting">{data.pager.range_text}</Text>
          )}
          {data.pager.pages > 1 && (
            <Pagination
              page={data.pager.page}
              onChange={setPage}
              totalItems={data.pager.total}
              pageSize={data.pager.size}
              variant="count"
            />
          )}
          <Text type="supporting">{data.source}</Text>
        </VStack>
      )}
    </VStack>
  )
}

function PageCard({ page }: { page: RunViewerPages['pages'][number] }) {
  return (
    <Card data-viewer-page={page.id}>
      <HStack gap={4} vAlign="start" wrap="wrap">
        {page.screenshot ? (
          <Thumbnail
            src={page.screenshot.href}
            alt={page.screenshot.alt}
            label={page.screenshots_text}
          />
        ) : (
          <Text type="supporting">{page.screenshots_text}</Text>
        )}
        <VStack gap={2}>
          <HStack gap={2} vAlign="center" wrap="wrap">
            <Text weight="semibold">{page.title}</Text>
            <Badge
              variant={BADGE[page.verdict.tone]}
              label={page.verdict.label}
            />
            <Text type="supporting">{page.detections_text}</Text>
          </HStack>
          <Text type="code">{page.url}</Text>
          {page.origin && <Origin origin={page.origin} />}
          {page.led_to && <Text type="supporting">{page.led_to.text}</Text>}
          <DisplayFacts facts={page.facts} />
          <ActionLink href={page.analysis_href}>
            Open the web-page analysis
          </ActionLink>
        </VStack>
      </HStack>
    </Card>
  )
}

type Page = RunViewerPages['pages'][number]

/** How the page was reached, as the backend wrote it. Redirect addresses are
 * text, like every captured address. */
function Origin({ origin }: { origin: NonNullable<Page['origin']> }) {
  const { parent } = origin
  return (
    <VStack gap={0.5}>
      <Text type="supporting">{origin.text}</Text>
      {origin.via.map((hop, index) => (
        <Text key={index} type="code" wordBreak="break-all">
          {hop.status} {hop.url}
        </Text>
      ))}
      {origin.via_omitted > 0 && (
        <Text type="supporting">and {origin.via_omitted} more redirects</Text>
      )}
      {parent && !parent.listed && parent.analysis_href && (
        <Text type="supporting">The filter hides that page.</Text>
      )}
      {parent?.analysis_href && (
        <ActionLink href={parent.analysis_href}>
          Open the page it came from
        </ActionLink>
      )}
    </VStack>
  )
}
