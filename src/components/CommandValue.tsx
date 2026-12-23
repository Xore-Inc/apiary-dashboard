import { Fragment, useMemo } from 'react'
import type { ReactNode } from 'react'
import { Code } from '@astryxdesign/core/Code'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/Stack'
import { decodeCommand, decodedLabel } from '#/lib/commandDecode'
import type { DecodedSegment } from '#/lib/commandDecode'
import { formatBody } from '#/lib/bodyFormat'
import { BodyView } from '#/components/BodyView'
import { useReadings } from '#/components/LineReading'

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

/** One line of text: the decoded runs are set in bold, so they are told apart
 * by weight as well as by the label above (not by colour alone). */
function SegmentLine({
  segments,
  maxLines,
}: {
  segments: DecodedSegment[]
  maxLines: number
}) {
  if (segments.length === 0)
    return (
      <Text type="code" color="inherit">
        {' '}
      </Text>
    )
  return (
    <Text type="code" color="inherit" maxLines={maxLines} wordBreak="break-all">
      {segments.map((segment, index) =>
        segment.decoded ? (
          <Text key={index} as="span" type="code" color="inherit" weight="bold">
            {segment.text}
          </Text>
        ) : (
          <Text key={index} as="span" type="code" color="inherit">
            {segment.text}
          </Text>
        ),
      )}
    </Text>
  )
}

function Lines({ text, maxLines }: { text: string; maxLines: number }) {
  const onTape = useReadings()
  const lines = text.split('\n')
  const shown = lines.slice(0, SHOWN_LINES)
  return (
    <VStack gap={0}>
      {onTape ? (
        // Their bytes: on tape and whole, the line ends kept.
        <Code>{shown.join('\n')}</Code>
      ) : (
        shown.map((line, index) => (
          <Text
            key={index}
            type="code"
            color="inherit"
            maxLines={maxLines}
            wordBreak="break-all"
          >
            {line === '' ? ' ' : line}
          </Text>
        ))
      )}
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
  maxLines = 2,
  body = false,
  tapeLines,
}: {
  raw: string
  maxLines?: number
  body?: boolean
  /** In the new look the value stands on tape and whole. Where the same line
   * already stands whole on the page (an event's own card), this many rows of
   * tape are enough, the rest a hover away. */
  tapeLines?: number
}) {
  const decoding = useMemo(() => decodeCommand(raw), [raw])
  const onTape = useReadings()
  // A structured body (XML, JSON, a form) also gets the formatted view, with
  // the raw one a toggle away; the decoded view takes its place when there is one.
  const structured =
    body && decoding.decoded === null && formatBody(raw).changed
  return (
    <VStack gap={1}>
      {/* What they typed: in the new look on tape and whole, else the code
          text it has always been. */}
      {onTape ? (
        <Code>
          <Clamp lines={tapeLines}>{raw}</Clamp>
        </Code>
      ) : (
        <Text
          type="code"
          color="inherit"
          maxLines={maxLines}
          wordBreak="break-all"
        >
          {raw}
        </Text>
      )}
      {structured && <BodyView raw={raw} maxHeight={320} />}
      {decoding.decoded !== null && (
        <VStack gap={1}>
          <Text type="supporting">{decodedLabel(decoding)}</Text>
          {onTape ? (
            // What they sent, decoded: their words too, so on tape and
            // whole, the decoded runs in bold as everywhere.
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
          ) : (
            linesOf(decoding.segments)
              .slice(0, SHOWN_LINES)
              .map((line, index) => (
                <SegmentLine key={index} segments={line} maxLines={maxLines} />
              ))
          )}
          {linesOf(decoding.segments).length > SHOWN_LINES && (
            <Text type="supporting">{`... ${linesOf(decoding.segments).length - SHOWN_LINES} more lines`}</Text>
          )}
          {decoding.hexDump !== null && (
            <Lines text={decoding.hexDump} maxLines={1} />
          )}
        </VStack>
      )}
    </VStack>
  )
}
