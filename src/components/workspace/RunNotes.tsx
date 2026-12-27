// Analysts' notes on moments of a finished run's recording (APIARY#4666),
// administrators only. The backend stores them, orders them, and says whether
// the file a note was written on is still the same; this list shows them and
// jumps the replay to one. Notes are not guest activity and are never sent to
// the guest.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@astryxdesign/core/Button'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { Heading } from '@astryxdesign/core/Heading'
import { Selector } from '@astryxdesign/core/Selector'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import type { RunNotesWire } from '#/data/contracts/evidence'
import { runNotesQuery } from '#/data/resources'
import {
  addRunNoteWrite,
  editRunNoteWrite,
  removeRunNoteWrite,
} from '#/data/writes'
import { describeError } from '#/lib/actionError'
import { formatDateTime } from '#/lib/format'
import { useDataMutation } from '#/lib/mutation'
import { countUntil } from '#/lib/replay'
import type { Recorded } from '#/lib/replay'

type Note = RunNotesWire['notes'][number]

/** Where a note sends the replay: a time, and for a note on an event the
 * number of events up to and including it (events of one time stay apart). */
export interface NoteTarget {
  epoch: number
  count: number | null
}

export function targetOf(note: Note, rec: Recorded): NoteTarget {
  if (note.anchor.kind === 'event') {
    const at = rec.indices.indexOf(note.anchor.index)
    if (at >= 0) return { epoch: rec.times[at], count: at + 1 }
  }
  return { epoch: rec.first + note.at_ms / 1000, count: null }
}

const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function eventLabel(e: Record<string, unknown>): string {
  const what =
    e.signature ?? e.name ?? e.path ?? e.qname ?? e.host ?? e.dst ?? e.action
  return `${String(e.k ?? 'event')} ${typeof what === 'string' ? what : ''}`
    .trim()
    .slice(0, 80)
}

const THIS_MOMENT = 'time'
/** Events offered to write a note on, the newest at the position first. */
const OFFERED = 40

interface Draft {
  /** Events shown when the form was opened; the offer does not move. */
  shown: number
  at: number
  on: string
  text: string
  stretch: boolean
}

export function RunNotes({
  runId,
  analyzer,
  rec,
  revision,
  position,
  shown,
  onOpen,
}: {
  runId: string
  analyzer: string
  rec: Recorded
  /** The revision of the recorded feed this page is showing. */
  revision: string
  /** The playback position (epoch seconds); Infinity while "Show all" is on. */
  position: number
  /** Events the page shows at that position. */
  shown: number | null
  onOpen: (target: NoteTarget) => void
}) {
  const query = useQuery(runNotesQuery(runId, analyzer))
  const add = useDataMutation(addRunNoteWrite())
  const edit = useDataMutation(editRunNoteWrite())
  const remove = useDataMutation(removeRunNoteWrite())
  const [draft, setDraft] = useState<Draft | null>(null)
  const [editing, setEditing] = useState<{ note: Note; text: string } | null>(
    null,
  )

  // The recording starts where the video does.
  const start =
    typeof rec.hello?.published_at === 'number' && rec.hello.published_at > 0
      ? rec.hello.published_at
      : rec.first
  const onClock = (atMs: number) => clock(rec.first + atMs / 1000 - start)
  const msOf = (epoch: number) =>
    Math.round(Math.max(0, Math.min(epoch, rec.last) - rec.first) * 1000)

  if (query.isPending) return <Skeleton height={48} />
  if (query.isError)
    return (
      <Text type="supporting">{`Analyst notes could not be read: ${describeError(query.error)}`}</Text>
    )
  if (!query.data) return null
  const { notes, max_chars: maxChars } = query.data
  const showingAll = position === Infinity
  const failed = add.error ?? edit.error ?? remove.error

  const offered = draft
    ? rec.indices
        .slice(Math.max(0, draft.shown - OFFERED), draft.shown)
        .map((index, i) => ({
          index,
          row: Math.max(0, draft.shown - OFFERED) + i,
        }))
        .reverse()
    : []
  const from =
    draft && draft.on !== THIS_MOMENT
      ? msOf(rec.times[rec.indices.indexOf(Number(draft.on))])
      : (draft?.at ?? 0)
  const now = showingAll ? 0 : msOf(position)

  const save = () => {
    const text = draft?.text.trim()
    if (!draft || !text || add.isPending) return
    add.mutate(
      [
        runId,
        analyzer,
        {
          anchor:
            draft.on === THIS_MOMENT
              ? { kind: 'time', at_ms: draft.at }
              : { kind: 'event', index: Number(draft.on) },
          revision,
          text,
          ...(draft.stretch && now > from ? { end_ms: now } : {}),
        },
      ],
      { onSuccess: () => setDraft(null) },
    )
  }
  const saveEdit = () => {
    const text = editing?.text.trim()
    if (!editing || !text || edit.isPending) return
    edit.mutate(
      [runId, analyzer, editing.note.id, text, editing.note.version],
      { onSuccess: () => setEditing(null) },
    )
  }

  return (
    <VStack gap={2} data-testid="run-notes">
      <HStack gap={2} wrap="wrap" vAlign="center">
        <Heading level={3}>Analyst notes</Heading>
        {!draft && (
          <Button
            label="Add note here"
            size="sm"
            variant="ghost"
            isDisabled={showingAll || !revision}
            onClick={() => {
              add.reset()
              const count = shown ?? countUntil(rec, position)
              setDraft({
                shown: count,
                at: msOf(position),
                on: count ? String(rec.indices[count - 1]) : THIS_MOMENT,
                text: '',
                stretch: false,
              })
            }}
          />
        )}
      </HStack>
      {!revision && (
        <Text type="supporting">
          The recording came without its version, so no note can be added.
        </Text>
      )}
      {showingAll && !draft && (
        <Text type="supporting">Turn off “Show all” to add a note.</Text>
      )}
      {draft && (
        <VStack gap={2}>
          <Selector
            label="Note on"
            size="sm"
            value={draft.on}
            onChange={(on) => setDraft({ ...draft, on })}
            options={[
              ...offered.map(({ index, row }) => ({
                value: String(index),
                label: `+${clock(rec.times[row] - start)} ${eventLabel(rec.events[row])}`,
              })),
              {
                value: THIS_MOMENT,
                label: `The screen at +${onClock(draft.at)}, no event`,
              },
            ]}
          />
          <TextArea
            label="Note"
            value={draft.text}
            onChange={(text) => setDraft({ ...draft, text })}
            maxLength={maxChars}
            rows={3}
          />
          {now > from && (
            <CheckboxInput
              label={`Covers +${onClock(from)} to +${onClock(now)}`}
              value={draft.stretch}
              onChange={(stretch) => setDraft({ ...draft, stretch })}
            />
          )}
          <HStack gap={1}>
            <Button
              label="Save note"
              size="sm"
              variant="secondary"
              isDisabled={!draft.text.trim()}
              isLoading={add.isPending}
              onClick={save}
            />
            <Button
              label="Cancel"
              size="sm"
              variant="ghost"
              onClick={() => setDraft(null)}
            />
          </HStack>
        </VStack>
      )}
      {!notes.length && <Text type="supporting">No notes on this run.</Text>}
      {notes.length > 0 && (
        <ol aria-label="Analyst notes, in the order of the recording">
          {notes.map((note) => {
            const same =
              note.available &&
              (note.precision === 'frame' || note.revision === revision)
            const when = `+${onClock(note.at_ms)}${
              note.end_ms === undefined ? '' : ` to +${onClock(note.end_ms)}`
            }`
            const edited = note.history.at(-1)
            return (
              <li key={note.id}>
                <VStack gap={1}>
                  <HStack gap={1} wrap="wrap" vAlign="center">
                    {same ? (
                      <Button
                        label={`${when}, go to analyst note`}
                        size="sm"
                        variant="secondary"
                        onClick={() => onOpen(targetOf(note, rec))}
                      >
                        {when}
                      </Button>
                    ) : (
                      <Text type="code">{when}</Text>
                    )}
                    <Text type="supporting">
                      {`${note.precision === 'time' ? 'time only' : `on a${note.precision === 'event' ? 'n event' : ' screen picture'}`} · ${note.created_by}, ${formatDateTime(note.created_at)}${
                        edited
                          ? ` · edited by ${edited.by}, ${formatDateTime(edited.at)}`
                          : ''
                      }`}
                    </Text>
                  </HStack>
                  {!same && (
                    <Text type="supporting">
                      {note.available
                        ? 'The recording changed since this page loaded; load the page again.'
                        : 'Unavailable: the recording this note was written on was replaced or is gone.'}
                    </Text>
                  )}
                  {editing?.note.id === note.id ? (
                    <VStack gap={1}>
                      <TextArea
                        label="Note"
                        isLabelHidden
                        value={editing.text}
                        onChange={(text) => setEditing({ ...editing, text })}
                        maxLength={maxChars}
                        rows={3}
                      />
                      <HStack gap={1}>
                        <Button
                          label="Save change"
                          size="sm"
                          variant="secondary"
                          isDisabled={!editing.text.trim()}
                          isLoading={edit.isPending}
                          onClick={saveEdit}
                        />
                        <Button
                          label="Cancel"
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditing(null)}
                        />
                      </HStack>
                    </VStack>
                  ) : (
                    <>
                      <Text className="whitespace-pre-wrap wrap-anywhere">
                        {note.text}
                      </Text>
                      <HStack gap={1}>
                        <Button
                          label="Edit"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            edit.reset()
                            setEditing({ note, text: note.text })
                          }}
                        />
                        <Button
                          label="Remove"
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            remove.mutate([runId, analyzer, note.id])
                          }
                        />
                      </HStack>
                    </>
                  )}
                </VStack>
              </li>
            )
          })}
        </ol>
      )}
      {failed ? (
        <Text type="supporting" role="alert">
          {describeError(failed)}
        </Text>
      ) : null}
    </VStack>
  )
}
