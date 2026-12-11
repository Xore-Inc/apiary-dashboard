// /shared/{token} — a read-only report shared from one analysis run (APIARY #4102).
// Who may open it (Xore, 2026-12-01): a signed-in user, or a visitor with the
// link's access code. A visitor without a session sees a code prompt and
// nothing else until a valid code is entered; with it, the redacted report of
// that one run (state and analyzer summaries: no owner, no samples, no links).
// The page sits outside the signed-in layout, so a visitor reaches no
// navigation and no other read. Wrong codes count against the link (locked
// after five) and against the visitor's address.
import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { Heading } from '@astryxdesign/core/Heading'
import { List, ListItem } from '@astryxdesign/core/List'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { openSharedRun } from '#/data/queries'
import { formatDateTime } from '#/lib/format'
import { RunStateToken } from '#/components/analyzers/RunStateToken'
import type { SharedRunView } from '#/data/types'

export const Route = createFileRoute('/shared/$token')({
  head: () => ({
    meta: [
      { title: 'Shared analysis report · APIARY' },
      { name: 'robots', content: 'noindex' },
    ],
  }),
  component: SharedRunPage,
})

const REFUSED: Record<string, string> = {
  expired: 'This link has expired.',
  malformed: 'This link is not valid.',
  signature: 'This link is not valid.',
  unavailable: 'This link has been revoked or is no longer available.',
  locked:
    'This link is locked after repeated wrong access codes. Ask the person who shared it for a new link.',
  rate: 'Too many access code attempts from this network. Try again in a few minutes.',
}

function SharedRunPage() {
  const { token } = Route.useParams()
  // The code a visitor submitted; empty for the first look (a signed-in user
  // opens without one).
  const [code, setCode] = useState('')
  const [typed, setTyped] = useState('')
  const shared = useQuery({
    queryKey: ['openSharedRun', token, code],
    queryFn: () => openSharedRun(token, code),
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  })

  if (shared.isPending)
    return <Text type="supporting">Loading the shared report…</Text>
  if (shared.isError)
    return (
      <Banner
        status="error"
        title="Report unavailable"
        description="The report could not be loaded. Try again later."
      />
    )
  const result = shared.data
  if (result.ok) return <SharedReport view={result.view} />
  if (result.reason !== 'code')
    return (
      <Banner
        status="warning"
        title="Report unavailable"
        description={REFUSED[result.reason] ?? 'This link is not available.'}
      />
    )
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        setCode(typed.trim())
      }}
    >
      <VStack gap={3}>
        <Heading level={2} accessibilityLevel={1}>
          Shared analysis report
        </Heading>
        <Text>Enter the access code that came with this link, or sign in.</Text>
        {code && (
          <Banner
            status="error"
            title="Wrong access code"
            description="The code does not match this link. After five wrong codes the link is locked."
          />
        )}
        <TextInput
          label="Access code"
          value={typed}
          onChange={setTyped}
          autoComplete="off"
          width="100%"
        />
        <Button
          label="Open the report"
          type="submit"
          variant="primary"
          isDisabled={!typed.trim()}
        />
        <Button
          label="Sign in instead"
          variant="ghost"
          href={`/auth/login?return_to=${encodeURIComponent(`/shared/${token}`)}`}
        />
      </VStack>
    </form>
  )
}

function SharedReport({ view }: { view: SharedRunView }) {
  const { run, share } = view
  return (
    // A named region: what the link grants.
    <section aria-label="Shared analysis report">
      <VStack gap={4}>
        <Heading level={2} accessibilityLevel={1}>
          Shared analysis report
        </Heading>
        <Card padding={4}>
          <MetadataList orientation="vertical">
            <MetadataListItem label="Run">{run.id}</MetadataListItem>
            <MetadataListItem label="Status">
              <RunStateToken state={run.state} />
            </MetadataListItem>
            <MetadataListItem label="Started">
              {formatDateTime(run.createdAt)}
            </MetadataListItem>
            <MetadataListItem label="Last update">
              {formatDateTime(run.updatedAt)}
            </MetadataListItem>
            <MetadataListItem label="Link expires">
              {formatDateTime(share.expiresAt)}
            </MetadataListItem>
          </MetadataList>
        </Card>
        <List density="compact" hasDividers>
          {run.children.map((child) => (
            <ListItem
              key={child.analyzerId}
              label={
                <VStack gap={0.5}>
                  <Text weight="semibold">{child.displayName}</Text>
                  <RunStateToken state={child.state} />
                </VStack>
              }
              description={
                <Text type="supporting">{child.summary || 'No summary.'}</Text>
              }
            />
          ))}
        </List>
      </VStack>
    </section>
  )
}
