import { useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/Stack'
import { CanaryTokenDialog } from '#/components/dialogs/CanaryTokenDialog'
import { pageSsr } from '#/lib/pageSsr'
import { SkeletonPanels } from '#/components/EntityBlocks'
import { Pending } from '#/components/Pending'
import { ensure, usePageQuery } from '#/lib/query'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { TokenInspector } from '#/components/details/Canary'
import { canarytokenQuery, canarytokensQuery } from '#/data/resources'
import { EntityFrame } from '#/components/EntityFrame'
import { NotFound } from '#/components/NotFound'
import { formatDateTime } from '#/lib/format'
import { useIsAdmin } from '#/lib/session'

export const Route = createFileRoute('/_layout/canarytokens/$id')({
  ssr: pageSsr,
  loader: async ({ params, context }) => {
    const detail = await ensure(context, canarytokenQuery(params.id))
    if (!detail) throw notFound()
    return detail
  },
  notFoundComponent: MissingToken,
  component: CanaryTokenPage,
  pendingComponent: CanaryTokenPage,
})

/** The tokens are an admin's (the list page says so too). */
const ADMIN_ONLY = 'Only administrators see the deployed tokens.'

function MissingToken() {
  const isAdmin = useIsAdmin()
  return (
    <NotFound
      title="Canarytoken"
      description={isAdmin ? 'No canarytoken has this id.' : ADMIN_ONLY}
    />
  )
}

function CanaryTokenPage() {
  const { id } = Route.useParams()
  const isAdmin = useIsAdmin()
  if (!isAdmin) return <MissingToken />
  return <CanaryToken id={id} />
}

/** A new token that names the retired one as its predecessor (APIARY#4475). */
function Replacement({ of }: { of: string }) {
  const types = usePageQuery(canarytokensQuery())?.types
  const [isOpen, setOpen] = useState(false)
  const navigate = Route.useNavigate()
  if (!types?.length) return null
  return (
    <HStack>
      <Button
        label="Create a replacement"
        size="sm"
        variant="secondary"
        onClick={() => setOpen(true)}
      />
      {isOpen && (
        <CanaryTokenDialog
          types={types}
          isOpen={isOpen}
          onOpenChange={setOpen}
          replaces={of}
          onCreated={(token) =>
            void navigate({ to: '/canarytokens/$id', params: { id: token.id } })
          }
        />
      )}
    </HStack>
  )
}

/** The token's own read: every token has its page, however old. */
function CanaryToken({ id }: { id: string }) {
  const d = usePageQuery(canarytokenQuery(id))
  return (
    <EntityFrame
      kind="Canarytoken"
      title={<Pending width={280}>{d?.token.memo}</Pending>}
      basePath={`/canarytokens/${encodeURIComponent(id)}`}
      facts={[
        { label: 'Type', value: d?.token.type },
        { label: 'Created', value: d && formatDateTime(d.token.createdAt) },
        { label: 'By', value: d?.token.createdBy },
        { label: 'Placement', value: d?.token.placement },
      ]}
    >
      {d ? <TokenInspector detail={d} /> : <SkeletonPanels />}
      {d?.actions.replace && <Replacement of={id} />}
    </EntityFrame>
  )
}
