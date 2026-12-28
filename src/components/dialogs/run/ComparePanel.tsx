/**
 * Two setups of one target, run one after the other (APIARY#4674): which one
 * is being edited, what differs, and what both together cost. The backend
 * works all of it out; this shows its answer.
 */
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@astryxdesign/core/SegmentedControl'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Heading, Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { RunDifferences } from '#/components/analyzers/RunDifferences'
import type { RunEditorState } from './useRunDialog'

export function ComparePanel({ d }: { d: RunEditorState }) {
  const { comparing, comparisonCheck: check } = d
  if (!comparing) return null
  const { active, labels } = comparing
  const other = labels[active === 0 ? 1 : 0]
  return (
    <Card variant="muted" padding={4}>
      <VStack gap={4}>
        <VStack gap={1}>
          <Heading level={3}>Compare two setups</Heading>
          <Text type="supporting">
            {`The options below belong to ${labels[active]}; ${other} stays as it is. The target, the tools and the privacy are the same for both.`}
          </Text>
        </VStack>
        <HStack gap={3} vAlign="end" wrap="wrap">
          <SegmentedControl
            label="Setup being edited"
            value={String(active)}
            onChange={(v) => d.editVariant(v === '1' ? 1 : 0)}
          >
            <SegmentedControlItem value="0" label={labels[0] || 'Variant A'} />
            <SegmentedControlItem value="1" label={labels[1] || 'Variant B'} />
          </SegmentedControl>
          <TextInput
            label="Name of this setup"
            value={labels[active]}
            onChange={(v) => d.nameVariant(v.slice(0, 80))}
          />
          <Button
            label={`Run ${labels[active]} alone`}
            variant="ghost"
            onClick={d.stopComparing}
          />
        </HStack>
        {check ? (
          <VStack gap={2} aria-busy={d.checking}>
            <RunDifferences rows={check.differences} labels={labels} />
            <Text type="supporting">{check.order_text}</Text>
            <Text type="supporting">{check.guest_text}</Text>
            <Text type="supporting">
              {`Counts as ${check.quota.runs} runs. ${check.quota.active} of ${check.quota.max} of your runs count toward the limit now.`}
            </Text>
            {check.left_out.map((route) => (
              <Text
                key={route.analyzer_id}
                type="supporting"
              >{`Not available here: ${route.text}`}</Text>
            ))}
          </VStack>
        ) : (
          d.checkWaits && <Skeleton height={96} />
        )}
      </VStack>
    </Card>
  )
}
