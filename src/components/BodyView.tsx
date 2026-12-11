import { useMemo, useState } from 'react'
import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@astryxdesign/core/SegmentedControl'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/Stack'
import { formatBody } from '#/lib/bodyFormat'

/** A captured body or payload text: the readable view, and the exact bytes
 * one toggle away (D3 item 5). The raw view is never altered, so nothing is
 * changed silently. The text is rendered as text: captured markup is escaped. */
export function BodyView({
  raw,
  contentType,
  maxHeight = 360,
}: {
  raw: string
  contentType?: string
  maxHeight?: number
}) {
  const [view, setView] = useState<'formatted' | 'raw'>('formatted')
  const body = useMemo(() => formatBody(raw, contentType), [raw, contentType])
  const showFormatted = view === 'formatted' && body.changed
  return (
    <VStack gap={1}>
      {body.changed && (
        <SegmentedControl
          label="Body view"
          value={view}
          onChange={(value) => setView(value as 'formatted' | 'raw')}
        >
          <SegmentedControlItem value="formatted" label="Formatted" />
          <SegmentedControlItem value="raw" label="Raw" />
        </SegmentedControl>
      )}
      <CodeBlock
        code={showFormatted ? body.formatted : raw}
        language={showFormatted ? body.language : 'plaintext'}
        isWrapped
        maxHeight={maxHeight}
        hasCopyButton
      />
      {showFormatted && (
        <Text type="supporting">{`Shown ${body.format === 'text' ? 'as text' : body.format.toUpperCase()}; the Raw view has the exact captured value.`}</Text>
      )}
      {body.note && <Text type="supporting">{body.note}</Text>}
    </VStack>
  )
}
