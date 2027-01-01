// The pages of a captured PDF file as still pictures (APIARY#4726). The list
// names every page and what became of it; only the page on show is loaded.
// The document itself never comes here.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Pagination } from '@astryxdesign/core/Pagination'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { Panel } from '#/components/DashboardBlocks'
import type { DocumentPageWire } from '#/data/contracts/evidence'
import { documentPagesQuery } from '#/data/resources'
import { describeError } from '#/lib/actionError'
import { apiHref } from '#/lib/apiHref'
import { formatDateTime } from '#/lib/format'
import { useIsAdmin } from '#/lib/session'

/** One page: its picture, or the words for why there is none. */
function PageView({ hash, page }: { hash: string; page: DocumentPageWire }) {
  // The page whose picture did not load.
  const [failed, setFailed] = useState<number | null>(null)
  if (!page.has_picture || failed === page.page)
    return (
      <EmptyState
        isCompact
        title={failed === page.page ? 'The picture did not load' : page.label}
        description={page.text}
      />
    )
  return (
    <img
      key={page.page}
      src={apiHref(
        `/api/document-page/${encodeURIComponent(hash)}/${page.page}`,
      )}
      alt={page.text}
      width={page.width ?? undefined}
      height={page.height ?? undefined}
      onError={() => setFailed(page.page)}
      className="h-auto max-w-full"
    />
  )
}

export function DocumentPages({ hash }: { hash: string }) {
  const isAdmin = useIsAdmin()
  const read = useQuery({ ...documentPagesQuery(hash), enabled: isAdmin })
  const [at, setAt] = useState(1)
  const data = read.data
  // Most files are no documents: the panel is there only for one that is.
  if (!isAdmin || data?.state === 'unsupported' || (!data && !read.isError))
    return null
  if (!data)
    return (
      <Panel title="Pages of this document">
        <Text type="supporting">{describeError(read.error)}</Text>
      </Panel>
    )
  const page = data.pages[at - 1] as DocumentPageWire | undefined
  return (
    <Panel title="Pages of this document">
      <VStack gap={3}>
        <HStack gap={2} wrap="wrap" vAlign="center">
          <Token
            size="sm"
            color={data.state === 'complete' ? 'green' : 'gray'}
            label={data.label}
          />
          <Text>{data.note}</Text>
        </HStack>
        {page && (
          <>
            {data.pages.length > 1 && (
              <Pagination
                label="Pages of this document"
                page={at}
                onChange={setAt}
                totalPages={data.pages.length}
              />
            )}
            <Text type="supporting">{`${page.label}. ${page.text}.`}</Text>
            <PageView hash={hash} page={page} />
          </>
        )}
        {data.rendered_at && (
          <Text type="supporting">{`Still pictures, drawn offline by ${data.renderer} on ${formatDateTime(data.rendered_at)}. Links and scripts in the document do nothing here.`}</Text>
        )}
      </VStack>
    </Panel>
  )
}
