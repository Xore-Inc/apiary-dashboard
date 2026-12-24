import { Fragment, useMemo } from 'react'
import type { ReactNode } from 'react'
import { Code } from '@astryxdesign/core/Code'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/Stack'
import { decodeCommand, decodedLabel } from '#/lib/commandDecode'
import type { DecodedSegment } from '#/lib/commandDecode'
import { formatBody } from '#/lib/bodyFormat'
import { BodyView } from '#/components/BodyView'

/** Lines shown for a decoded value or hex dump. Longer output is counted,
 * not dropped silently: the full value is one click away on the event page. */
const SHOWN_LINES = 40

/** The segments of a decoded value, split into lines. A decoded run keeps its
 * flag across a line break, so each line says which of its parts were decoded. */
function linesOf(segments: DecodedSegment[]): DecodedSegment[][] {
  const lines: DecodedSegment[][] = [[]]
  for (const segment of segments) {
    segment.text.split('\n').forEach((part, index) => {
      if (index > 0) lines.push([])
      if (part !== '')
        lines[lines.length - 1].push({ text: part, decoded: segment.decoded })
    })
  }
  return lines
}

function Lines({ text }: { text: string }) {
  const lines = text.split('\n')
  return (
    <VStack gap={0}>
      {/* Their bytes: on tape and whole, the line ends kept. */}
      <Code>{lines.slice(0, SHOWN_LINES).join('\n')}</Code>
      {lines.length > SHOWN_LINES && (
        <Text type="supporting">{`... ${lines.length - SHOWN_LINES} more lines`}</Text>
      )}
    </VStack>
  )
}

/** The words on a piece of tape: whole, or kept to a number of rows with the
 * rest a hover away. */
function Clamp({ lines, children }: { lines?: number; children: ReactNode }) {
  return lines === undefined ? (
    children
  ) : (
    <Text type="code" color="inherit" maxLines={lines} wordBreak="break-all">
      {children}
    </Text>
  )
}

/** A captured command, payload or indicator value: the raw value exactly as
 * captured, and beside it, when one exists, the decoded value labeled with its
 * encodings, the decoded runs set in bold (#382). Every command and IOC value
 * on the dashboard renders through this one component. */
export function CommandValue({
  raw,
  body = false,
  tapeLines,
}: {
  raw: string
  body?: boolean
  /** The value stands on tape and whole. Where the same line already stands
   * whole on the page (an event's own card), this many rows of tape are
   * enough, the rest a hover away. */
  tapeLines?: number
}) {
  const decoding = useMemo(() => decodeCommand(raw), [raw])
  // A structured body (XML, JSON, a form) also gets the formatted view, with
  // the raw one a toggle away; the decoded view takes its place when there is one.
  const structured =
    body && decoding.decoded === null && formatBody(raw).changed
  return (
    <VStack gap={1}>
      {/* What they typed: on tape and whole. */}
      <Code>
        <Clamp lines={tapeLines}>{raw}</Clamp>
      </Code>
      {structured && <BodyView raw={raw} maxHeight={320} />}
      {decoding.decoded !== null && (
        <VStack gap={1}>
          <Text type="supporting">{decodedLabel(decoding)}</Text>
          {/* What they sent, decoded: their words too, so on tape and
              whole, the decoded runs in bold as everywhere. */}
          <Code>
            <Clamp lines={tapeLines}>
              {linesOf(decoding.segments)
                .slice(0, SHOWN_LINES)
                .map((line, index) => (
                  <Fragment key={index}>
                    {index > 0 && '\n'}
                    {line.map((segment, at) =>
                      segment.decoded ? (
                        <Text
                          key={at}
                          as="span"
                          type="code"
                          color="inherit"
                          weight="bold"
                        >
                          {segment.text}
                        </Text>
                      ) : (
                        <Fragment key={at}>{segment.text}</Fragment>
                      ),
                    )}
                  </Fragment>
                ))}
            </Clamp>
          </Code>
          {linesOf(decoding.segments).length > SHOWN_LINES && (
            <Text type="supporting">{`... ${linesOf(decoding.segments).length - SHOWN_LINES} more lines`}</Text>
          )}
          {decoding.hexDump !== null && <Lines text={decoding.hexDump} />}
        </VStack>
      )}
    </VStack>
  )
}
