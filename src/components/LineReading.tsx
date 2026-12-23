// A reading: what a recorded line means, in a plain sentence, made by a fixed
// rule in the backend (Xore-Inc/APIARY docs/READINGS.md). It stands beside the
// recorded line and never replaces it. A line no rule covers has no reading:
// nothing is guessed.
//
// Readings belong to the new look, so they show only where the Verbatim
// palette is chosen (Settings > Appearance) until that look is the only one.
import { Fragment, useMemo } from 'react'
import type { ReactNode } from 'react'
import { Grid } from '@astryxdesign/core/Grid'
import { VStack } from '@astryxdesign/core/Stack'
import { proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Code } from '@astryxdesign/core/Code'
import { Link } from '@astryxdesign/core/Link'
import { Text } from '@astryxdesign/core/Text'
import type { LineReading } from '#/data/types'
import { usePreferences } from '#/lib/prefs'

/** Whether this reader sees the new look: recorded lines on tape, and
 * readings. */
export const useReadings = (): boolean =>
  usePreferences()?.palette === 'verbatim'

/** A link around a piece of tape. The link's underline would run through
 * their words, where it reads as underscores between them; so the tape itself
 * is never underlined, and a linked piece has a rule under it instead. The
 * link is as wide as its tape and stays within the place it stands in, so
 * the line wraps instead of being cut. */
export const TAPE_LINK =
  'inline-block w-fit max-w-full border-b border-accent pb-0.5 no-underline'

/** The number that ties a part of a recorded line to the sentence about it,
 * where several lines or sentences stand together. */
function Tie({ n }: { n: number }) {
  return <mark className="bg-mark px-1 font-bold text-on-mark">{n}</mark>
}

/** The same number inside a recorded line. It is ours, and the line is
 * theirs: selecting the line and copying it gives the record without the
 * number, and a screen reader reads the record without it (the sentence
 * under the line says what it is about in its own words). It keeps its
 * distance by a margin, not by a space that would be copied. */
function TieInLine({ n }: { n: number }) {
  return (
    <mark
      aria-hidden="true"
      className="ml-1 inline-block bg-mark px-1 font-bold whitespace-nowrap text-on-mark select-none"
    >
      {n}
    </mark>
  )
}

/** The clauses of a reading with their numbers: a clause that quotes a part
 * of the line gets the next number from `first` on; one that quotes nothing
 * has none. */
function numbered(reading: LineReading, first: number) {
  let n = first
  return reading.clauses.map((clause) => ({
    clause,
    number:
      clause.start !== undefined && clause.end !== undefined ? n++ : undefined,
  }))
}

/** How many numbers a reading takes: its clauses that quote a part of the
 * line. For a list that counts through several lines. */
export function tiesOf(reading: LineReading | undefined): number {
  let count = 0
  for (const clause of reading?.clauses ?? [])
    if (clause.start !== undefined && clause.end !== undefined) count++
  return count
}

/** The recorded line, word for word, with the parts a reading quotes marked.
 * The spans are the backend's offsets into this text (UTF-16 code units, end
 * exclusive), in order; one that does not fit the text is left unmarked. The
 * text is set as text, never as markup.
 *
 * The marker is for the decisive part of a line (the file that is fetched or
 * started, the word that is decoded). A sentence about a command as a whole
 * marks nothing: a mark on everything says nothing. Its command gets only
 * its number.
 *
 * In the new look the line stands on a piece of tape and is whole: it wraps
 * instead of being cut. `tie` numbers the quoted parts from that number on,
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
  // Numbers count the clauses that quote a part of the line, as
  // `ReadingLine` and `ReadingDetail` count them.
  let n = tie ?? 1
  for (const [index, clause] of (reading?.clauses ?? []).entries()) {
    const { start, end } = clause
    if (start === undefined || end === undefined) continue
    const number = n++
    if (start < at || end <= start || end > text.length) continue
    // Nothing to show for a whole command where no numbers are shown.
    if (clause.whole_command && tie === undefined) continue
    if (start > at)
      parts.push(<Fragment key={`t${index}`}>{text.slice(at, start)}</Fragment>)
    parts.push(
      clause.whole_command ? (
        <Fragment key={`m${index}`}>{text.slice(start, end)}</Fragment>
      ) : (
        <mark key={`m${index}`} className="bg-mark text-on-mark">
          {text.slice(start, end)}
        </mark>
      ),
    )
    if (tie !== undefined)
      parts.push(<TieInLine key={`n${index}`} n={number} />)
    at = end
  }
  if (at < text.length)
    parts.push(<Fragment key="rest">{text.slice(at)}</Fragment>)
  return href ? (
    <Link href={href} className={TAPE_LINK}>
      <Code>{parts}</Code>
    </Link>
  ) : (
    <Code>{parts}</Code>
  )
}

/** A table whose `key` column holds recorded lines. In the new look a line
 * wraps instead of being cut, so that column keeps room for it: at the
 * table's smallest column width (a phone) a line would become a tower. For
 * other readers the columns are the ones given. */
export function useTapeColumns<T extends Record<string, unknown>>(
  columns: TableColumn<T>[],
  key: string,
): TableColumn<T>[] {
  const onTape = useReadings()
  return useMemo(
    () =>
      onTape
        ? columns.map((column) =>
            column.key === key
              ? { ...column, width: proportional(3, { minWidth: 320 }) }
              : column,
          )
        : columns,
    [columns, key, onTape],
  )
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
      {numbered(reading, tie ?? 1).map(({ clause, number }, index) => (
        <Fragment key={index}>
          {index > 0 && ' '}
          {tie !== undefined && number !== undefined && (
            <>
              <Tie n={number} />{' '}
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
  // As many columns of sentences as the place has room for: a legend beside
  // the line is wide and would otherwise be a long, narrow list.
  return (
    <Grid columns={{ minWidth: 280, repeat: 'fit' }} rowGap={2} columnGap={4}>
      {numbered(reading, 1).map(({ clause, number }, index) => (
        <VStack key={index} gap={0.5}>
          <Text>
            {number !== undefined && (
              <>
                <Tie n={number} />{' '}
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
    </Grid>
  )
}
