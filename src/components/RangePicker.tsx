import { useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Selector } from '@astryxdesign/core/Selector'
import { DateTimeInput } from '@astryxdesign/core/DateTimeInput'
import { Text } from '@astryxdesign/core/Text'
import { VStack, HStack } from '@astryxdesign/core/Stack'
import { Layout, LayoutContent, LayoutFooter } from '@astryxdesign/core/Layout'
import { AppDialog, AppDialogHeader } from '#/components/AppDialog'
import { useNavigate, useSearch } from '@tanstack/react-router'
import {
  DEFAULT_RANGE,
  PRESETS,
  customSpan,
  isRange,
  presetRange,
  rangeLabel,
  rangeShort,
  spanOf,
  weekCapped,
  weekRangeOf,
} from '#/lib/range'
import type { RangeId, TimeScope } from '#/lib/range'

/** A custom value's option, and the entry that opens the dialog to write one. */
const CUSTOM_OPEN = 'custom'

/** The app-wide time range: one picker for the routes that read by time (see
 * timeScopeOf). `presets` offers the five windows, `week` the four up to seven
 * days; `full` also offers All time and a custom span, written in UTC. */
export function RangePicker({
  compact = false,
  scope,
  defaultRange = DEFAULT_RANGE,
}: {
  compact?: boolean
  scope: Exclude<TimeScope, 'none'>
  defaultRange?: RangeId
}) {
  const navigate = useNavigate()
  const raw = useSearch({
    strict: false,
    // A link's own window (/events?since=1h) wins over the range, as it does
    // for the page's reads, so the picker shows the window in effect (#703).
    select: ({ since, range: chosen }: Record<string, unknown>) =>
      [since, chosen].find((v): v is string => typeof v === 'string'),
  })
  // A preset-only page shows the window its backend reads: All time and a custom span read as 30 days.
  const range: RangeId =
    scope === 'presets'
      ? presetRange(raw)
      : scope === 'week'
        ? weekRangeOf(raw)
        : isRange(raw)
          ? raw
          : defaultRange
  const span = customSpan(range)
  // A capped page reads less than the range asks for: All time and a custom span say so, not silently show the cap.
  const capped =
    (scope === 'presets' && (raw === 'all' || customSpan(raw) !== undefined)) ||
    (scope === 'week' && weekCapped(raw))
  const capNote =
    scope === 'week'
      ? 'This page reads the last 7 days at most.'
      : 'This page reads the last 30 days at most.'
  const [editing, setEditing] = useState(false)

  const apply = (value: RangeId) =>
    void navigate({
      to: '.',
      search: (prev: Record<string, unknown>) => ({
        ...prev,
        // Another window: the link's gives way, and the list starts over.
        since: undefined,
        page: undefined,
        range: value === defaultRange ? undefined : value,
      }),
    })

  const presets =
    scope === 'presets'
      ? PRESETS.filter((r) => r.id !== 'all')
      : scope === 'week'
        ? PRESETS.filter((r) => r.id !== 'all' && r.id !== '30d')
        : PRESETS
  const options = [
    ...presets.map((r) => ({
      value: r.id,
      label: compact ? rangeShort(r.id) : r.label,
    })),
    ...(scope === 'full'
      ? [{ value: CUSTOM_OPEN, label: 'Custom range…' }]
      : []),
    ...(span
      ? [{ value: range, label: compact ? 'Custom' : rangeLabel(range) }]
      : []),
  ]

  return (
    <>
      <Selector
        label={`Time range: ${compact ? rangeShort(range) : rangeLabel(range)}`}
        isLabelHidden
        size={compact ? 'md' : 'sm'}
        value={range}
        onChange={(value) => {
          if (value === CUSTOM_OPEN) setEditing(true)
          else apply(value as RangeId)
        }}
        options={options}
      />
      {capped && (
        <Text type="supporting" color="secondary">
          {capNote}
        </Text>
      )}
      {scope === 'full' && editing && (
        <CustomRangeDialog
          initial={span}
          onClose={() => setEditing(false)}
          onApply={(value) => {
            setEditing(false)
            apply(value)
          }}
        />
      )}
    </>
  )
}

/** Two UTC instants, from and to. A span is applied only when it is ordered. */
function CustomRangeDialog({
  initial,
  onClose,
  onApply,
}: {
  initial?: { from: string; to: string }
  onClose: () => void
  onApply: (value: RangeId) => void
}) {
  const now = new Date()
  const day = new Date(now.getTime() - 24 * 60 * 60 * 1000)
  // DateTimeInput reads and writes local ISO strings; the range is UTC, so the Z is dropped on the way in and added on the way out.
  const [from, setFrom] = useState<string | undefined>(
    (initial?.from ?? day.toISOString()).slice(0, 16),
  )
  const [to, setTo] = useState<string | undefined>(
    (initial?.to ?? now.toISOString()).slice(0, 16),
  )
  const ordered =
    from !== undefined &&
    to !== undefined &&
    Date.parse(`${to}:00Z`) > Date.parse(`${from}:00Z`)
  return (
    <AppDialog isOpen onClose={onClose} kind="form">
      <Layout
        padding={4}
        header={
          <AppDialogHeader title="Custom time range" hasDivider={false} />
        }
        content={
          <LayoutContent>
            <VStack gap={3}>
              <DateTimeInput
                label="From (UTC)"
                value={from as never}
                onChange={(value) => setFrom(value)}
                hasClear={false}
                presentation="popover"
              />
              <DateTimeInput
                label="To (UTC)"
                value={to as never}
                onChange={(value) => setTo(value)}
                hasClear={false}
                presentation="popover"
              />
              {!ordered && (
                <Text type="supporting" color="secondary">
                  The end must be after the start.
                </Text>
              )}
            </VStack>
          </LayoutContent>
        }
        footer={
          <LayoutFooter hasDivider={false}>
            <HStack gap={2} justify="end">
              <Button label="Cancel" variant="secondary" onClick={onClose} />
              <Button
                label="Apply"
                isDisabled={!ordered}
                onClick={() =>
                  ordered &&
                  onApply(
                    spanOf(new Date(`${from}:00Z`), new Date(`${to}:00Z`)),
                  )
                }
              />
            </HStack>
          </LayoutFooter>
        }
      />
    </AppDialog>
  )
}
