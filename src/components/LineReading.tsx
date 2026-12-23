// A reading: what a recorded line means, in a plain sentence, made by a fixed
// rule in the backend (Xore-Inc/APIARY docs/READINGS.md). It stands beside the
// recorded line and never replaces it. A line no rule covers has no reading:
// nothing is guessed.
//
// Readings belong to the new look, so they show only where the Verbatim
// palette is chosen (Settings > Appearance) until that look is the only one.
import { Fragment } from 'react'
import type { ReactNode } from 'react'
import { VStack } from '@astryxdesign/core/Stack'
import { Code } from '@astryxdesign/core/Code'
import { Link } from '@astryxdesign/core/Link'
import { Text } from '@astryxdesign/core/Text'
import type { LineReading } from '#/data/types'
import { usePreferences } from '#/lib/prefs'

/** Whether this reader sees the new look: recorded lines on tape, and
 * readings. */
export const useReadings = (): boolean =>
  usePreferences()?.palette === 'verbatim'

/** The number that ties a marked part of a recorded line to the sentence
 * about it, where several lines or sentences stand together. */
function Tie({ n }: { n: number }) {
  return <mark className="bg-mark px-1 font-bold text-on-mark">{n}</mark>
}

/** The recorded line, word for word, with the parts a reading quotes marked.
 * The spans are the backend's offsets into this text (UTF-16 code units, end
 * exclusive), in order; one that does not fit the text is left unmarked. The
 * text is set as text, never as markup.
 *
 * In the new look the line stands on a piece of tape and is whole: it wraps
 * instead of being cut. `tie` numbers the marked parts from that number on,
 * for the sentences that carry the same numbers (`ReadingDetail`,
 * `ReadingLine`). For other readers it is the code text it has always been. */
export function RecordedLine({
  text,
  reading,
  tie,
  href,
}: {
  text: string
  reading: LineReading | undefined
  tie?: number
  /** Where the line leads, when it is a link (new look only: other readers
   * get the plain code text, and the caller's own link around it). */
  href?: string
}) {
  // A lone dash is our placeholder for "no line", not their words: no tape.
  if (!useReadings() || text === '—' || text === '–')
    return <Text type="code">{text}</Text>
  const parts: ReactNode[] = []
  let at = 0
  for (const [index, { start, end }] of (reading?.clauses ?? []).entries()) {
    if (start === undefined || end === undefined) continue
    if (start < at || end <= start || end > text.length) continue
    if (start > at)
      parts.push(<Fragment key={`t${index}`}>{text.slice(at, start)}</Fragment>)
    parts.push(
      <mark key={`m${index}`} className="bg-mark text-on-mark">
        {text.slice(start, end)}
      </mark>,
    )
    if (tie !== undefined)
      parts.push(
        <Fragment key={`n${index}`}>
          {' '}
          <Tie n={tie + index} />
        </Fragment>,
      )
    at = end
  }
  if (at < text.length)
    parts.push(<Fragment key="rest">{text.slice(at)}</Fragment>)
  return <Code>{href ? <Link href={href}>{parts}</Link> : parts}</Code>
}

/** One recorded value in a table (a user name, a password, a path): on tape
 * and whole in the new look, else one line of code text as it has always
 * been. */
export function RecordedValue({ children }: { children: string }) {
  return useReadings() ? (
    <Code>{children}</Code>
  ) : (
    <Text type="code" maxLines={1}>
      {children}
    </Text>
  )
}

/** The reading under the recorded line, for a table row: quiet, and whole.
 * Nothing when the line has no reading. */
export function ReadingLine({
  reading,
  tie,
}: {
  reading: LineReading | undefined
  tie?: number
}) {
  if (!useReadings() || !reading) return null
  // A sentence cut in half says less than none, so it wraps even where the
  // table keeps long recorded values on one line.
  return (
    <Text type="supporting" textWrap="wrap">
      {reading.clauses.map((clause, index) => (
        <Fragment key={index}>
          {index > 0 && ' '}
          {tie !== undefined && clause.start !== undefined && (
            <>
              <Tie n={tie + index} />{' '}
            </>
          )}
          {clause.text}
        </Fragment>
      ))}
    </Text>
  )
}

/** The reading in full, for the event's own page: each sentence, and under it
 * the rule that made it and the recorded fields the rule read. A line without
 * a reading says so. */
export function ReadingDetail({
  reading,
}: {
  reading: LineReading | undefined
}) {
  if (!useReadings()) return null
  if (!reading)
    return (
      <Text type="supporting">
        No reading: no rule covers this line. The record below is complete.
      </Text>
    )
  return (
    <VStack gap={2}>
      {reading.clauses.map((clause, index) => (
        <VStack key={index} gap={0.5}>
          <Text>
            {clause.start !== undefined && (
              <>
                <Tie n={index + 1} />{' '}
              </>
            )}
            {clause.text}
          </Text>
          <Text type="supporting">
            Rule <Text type="code">{clause.rule}</Text>, read from{' '}
            {clause.fields.map((field, at) => (
              <Fragment key={field}>
                {at > 0 && ', '}
                <Text type="code">{field}</Text>
              </Fragment>
            ))}
          </Text>
        </VStack>
      ))}
    </VStack>
  )
}
