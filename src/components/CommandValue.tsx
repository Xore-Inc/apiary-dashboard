import { useMemo } from 'react'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/Stack'
import { decodeCommand, decodedLabel } from '#/lib/commandDecode'

/** Lines shown for a decoded value or hex dump. Longer output is counted,
 * not dropped silently: the full decoded text is one click away on the
 * event page. */
const SHOWN_LINES = 40

function Lines({ text, maxLines }: { text: string; maxLines: number }) {
  const lines = text.split('\n')
  const shown = lines.slice(0, SHOWN_LINES)
  return (
    <VStack gap={0}>
      {shown.map((line, index) => (
        <Text key={index} type="code" color="inherit" maxLines={maxLines} wordBreak="break-all">
          {line === '' ? ' ' : line}
        </Text>
      ))}
      {lines.length > SHOWN_LINES && <Text type="supporting">{`... ${lines.length - SHOWN_LINES} more lines`}</Text>}
    </VStack>
  )
}

/** A captured command or payload: the raw value exactly as captured, and
 * beside it, when one exists, the decoded value labeled with its encoding
 * (#382). Every command list renders through this one component. */
export function CommandValue({ raw, maxLines = 2 }: { raw: string; maxLines?: number }) {
  const decoding = useMemo(() => decodeCommand(raw), [raw])
  return (
    <VStack gap={1}>
      <Text type="code" color="inherit" maxLines={maxLines} wordBreak="break-all">{raw}</Text>
      {decoding.decoded !== null && (
        <VStack gap={1}>
          <Text type="supporting">{decodedLabel(decoding)}</Text>
          <Lines text={decoding.decoded} maxLines={maxLines} />
          {decoding.hexDump !== null && <Lines text={decoding.hexDump} maxLines={1} />}
        </VStack>
      )}
    </VStack>
  )
}
