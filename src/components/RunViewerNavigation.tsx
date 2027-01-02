// The steps between the pages of a URL run (APIARY#4713, apiary-dashboard#735),
// as the backend sends them (GET /api/v1/workbench/runs/{id}/viewer/
// {analyzer_id}/navigation): nested under what the record proves each came
// from, the unproven ones apart, or in order of time. Addresses are text, never
// links. Nothing here works out a relation.
import { useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { TreeList } from '@astryxdesign/core/TreeList'
import type { TreeListItemData } from '@astryxdesign/core/TreeList'
import { ActionLink } from '#/components/ActionLink'
import { runViewerNavigationQuery } from '#/data/resources'
import type { RunViewerStep } from '#/data/types'
import { describeError } from '#/lib/actionError'

const NAME = (step: RunViewerStep) => step.title || step.url

function find(steps: RunViewerStep[], key: string): RunViewerStep | undefined {
  for (const step of steps) {
    if (step.key === key) return step
    const below = find(step.children ?? [], key)
    if (below) return below
  }
}

export function RunViewerNavigation({
  runId,
  analyzerId,
  order,
  selected,
  onSelect,
  onFollow,
  onClose,
}: {
  runId: string
  analyzerId: string
  order: 'tree' | 'time'
  selected?: string
  onSelect: (key: string) => void
  /** To the step the picked one came from. */
  onFollow: (key: string) => void
  onClose: () => void
}) {
  const read = useQuery(runViewerNavigationQuery(runId, analyzerId, order))
  const data = read.data
  if (read.error)
    return (
      <Banner
        status="error"
        title="The steps did not load"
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
    )
  if (!data)
    return (
      <VStack gap={1.5} aria-busy>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} width={`${80 - i * 10}%`} height={32} />
        ))}
      </VStack>
    )
  if (data.text) return <Text type="supporting">{data.text}</Text>
  const picked = selected
    ? find([...data.tree, ...data.unlinked, ...data.rows], selected)
    : undefined
  const item = (step: RunViewerStep): TreeListItemData => ({
    id: step.key,
    label: (
      <VStack gap={0.5}>
        <Text weight="semibold">
          {step.kind_label} · {NAME(step)}
        </Text>
        <Text type="supporting">{step.how}</Text>
      </VStack>
    ),
    endContent: <Text type="supporting">{step.at_text}</Text>,
    isSelected: step.key === selected,
    isExpanded: true,
    onClick: () => onSelect(step.key),
    children: step.children?.length ? step.children.map(item) : undefined,
  })
  return (
    <VStack gap={3} data-viewer-navigation>
      <Text type="supporting">{data.count_text}</Text>
      {data.omitted_text && <Text type="supporting">{data.omitted_text}</Text>}
      {selected && (
        <Picked step={picked} onFollow={onFollow} onClose={onClose} />
      )}
      {order === 'tree' ? (
        <>
          <TreeList items={data.tree.map(item)} density="compact" />
          {data.unlinked.length > 0 && (
            <VStack gap={1}>
              <Text weight="semibold">Not linked to what came before</Text>
              <TreeList items={data.unlinked.map(item)} density="compact" />
            </VStack>
          )}
        </>
      ) : (
        <Table
          data={data.rows.map((step) => ({ ...step }))}
          idKey="key"
          density="compact"
          columns={[
            {
              key: 'at_text',
              header: 'When',
              width: pixel(110),
            },
            {
              key: 'kind_label',
              header: 'What',
              width: pixel(140),
            },
            {
              key: 'url',
              header: 'Address',
              width: proportional(2),
              renderCell: (step: RunViewerStep) => (
                <Text type="code" wordBreak="break-all">
                  {step.url}
                </Text>
              ),
            },
            {
              key: 'how',
              header: 'How it was reached',
              width: proportional(2),
            },
            {
              key: 'key',
              header: '',
              width: pixel(100),
              renderCell: (step: RunViewerStep) => (
                <Button
                  label={`Details of step ${step.key}`}
                  size="sm"
                  variant="ghost"
                  onClick={() => onSelect(step.key)}
                >
                  Details
                </Button>
              ),
            },
          ]}
        />
      )}
    </VStack>
  )
}

function Picked({
  step,
  onFollow,
  onClose,
}: {
  step: RunViewerStep | undefined
  onFollow: (key: string) => void
  onClose: () => void
}) {
  const from = step?.from
  return (
    <Card data-viewer-step={step?.key}>
      <VStack gap={2}>
        {step ? (
          <>
            <Text weight="semibold">
              {step.kind_label} · {NAME(step)}
            </Text>
            <Text type="code" wordBreak="break-all">
              {step.url}
            </Text>
            <Text type="supporting">
              {step.how}
              {step.at_text ? ` · ${step.at_text}` : ''}
            </Text>
            <HStack gap={3} wrap="wrap" vAlign="center">
              {from && (
                <Button
                  label="Show what it came from"
                  size="sm"
                  variant="secondary"
                  onClick={() => onFollow(from)}
                />
              )}
              {step.analysis_href && (
                <ActionLink href={step.analysis_href}>
                  Open the web-page analysis
                </ActionLink>
              )}
              {step.request_href && (
                <ActionLink href={step.request_href}>
                  Open the request that loaded it
                </ActionLink>
              )}
            </HStack>
          </>
        ) : (
          <Text type="supporting">This step is not in the run's record.</Text>
        )}
        <HStack>
          <Button label="Close" size="sm" variant="ghost" onClick={onClose} />
        </HStack>
      </VStack>
    </Card>
  )
}
