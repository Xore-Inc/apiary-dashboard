import { useEffect, useState } from 'react'
import { Banner } from '@astryxdesign/core/Banner'
import { Link } from '@astryxdesign/core/Link'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { ArchiveMembers } from '#/components/ArchiveMembers'
import { SkeletonPanels } from '#/components/EntityBlocks'
import { NotFound } from '#/components/NotFound'
import { PageFrame } from '#/components/PageFrame'
import { archiveSelectionQuery } from '#/data/resources'
import { formatDateTime } from '#/lib/format'
import { pageSsr } from '#/lib/pageSsr'
import { orPending } from '#/lib/pending'
import { ensure } from '#/lib/query'
import { useIsAdmin } from '#/lib/session'

const TITLE = 'Choose archive members'
const DESCRIPTION =
  'What one captured ZIP holds. Nothing runs until you choose members and queue them.'

const missing = () => (
  <NotFound
    title={TITLE}
    description="There is no archive selection of yours with this id."
  />
)

/** apiary-dashboard#673: the resumable page of one selection. */
export const Route = createFileRoute('/_layout/analysis/archive/$id')({
  ssr: pageSsr,
  loader: async ({ params, context }) => {
    if (!(await ensure(context, archiveSelectionQuery(params.id, ''))))
      throw notFound()
  },
  notFoundComponent: missing,
  component: ArchiveSelectionPage,
  pendingComponent: ArchiveSelectionPage,
})

function ArchiveSelectionPage() {
  const { id } = Route.useParams()
  const isAdmin = useIsAdmin()
  const [typed, setTyped] = useState('')
  const [q, setQ] = useState('')
  // The backend reads the archive again for each answer: ask when typing rests.
  useEffect(() => {
    const timer = setTimeout(() => setQ(typed), 300)
    return () => clearTimeout(timer)
  }, [typed])
  const selection = orPending(
    useQuery({
      ...archiveSelectionQuery(id, q),
      placeholderData: keepPreviousData,
      enabled: isAdmin,
    }).data,
  )

  if (!isAdmin)
    return (
      <PageFrame title={TITLE} description={DESCRIPTION}>
        <Text type="supporting">Admin role required.</Text>
      </PageFrame>
    )
  return (
    <PageFrame title={TITLE} description={DESCRIPTION}>
      {!selection ? (
        <SkeletonPanels />
      ) : (
        <VStack gap={4}>
          <MetadataList orientation="horizontal">
            <MetadataListItem label="Archive">
              <Link href={`/payloads/${selection.parent_sha256}`}>
                <Text type="code" maxLines={1}>
                  {selection.parent_sha256}
                </Text>
              </Link>
            </MetadataListItem>
            <MetadataListItem label="State">
              {selection.state_label}
            </MetadataListItem>
            <MetadataListItem label="Choice open until">
              {formatDateTime(selection.expires_at)}
            </MetadataListItem>
            <MetadataListItem label="Members">
              {selection.total ?? '—'}
            </MetadataListItem>
          </MetadataList>
          {selection.unavailable && (
            <Banner
              status="warning"
              title="The archive cannot be listed now"
              description={selection.unavailable}
            />
          )}
          {selection.changed && (
            <Banner
              status="warning"
              title="The listing changed since you opened this selection"
              description="Start a new selection from the archive and review it again."
            />
          )}
          {!!selection.omitted && (
            <Banner
              status="warning"
              title={`${selection.omitted} members are not listed`}
              description="The listing stops at its limit, so this is not the whole archive."
            />
          )}
          <TextInput label="Find by name" value={typed} onChange={setTyped} />
          <ArchiveMembers selection={selection} />
        </VStack>
      )}
    </PageFrame>
  )
}
