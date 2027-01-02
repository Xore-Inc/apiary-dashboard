/** Administration › Maintenance windows (apiary-dashboard#731, APIARY#4707):
 * for a limited time the chosen operational alerts are not sent, on any route.
 * The checks go on and the alerts stay in the list. The backend decides what a
 * window may hold, what it would have held, and what it did hold. */
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { CheckboxList, CheckboxListItem } from '@astryxdesign/core/CheckboxList'
import { DateTimeInput } from '@astryxdesign/core/DateTimeInput'
import type { ISODateTimeString } from '@astryxdesign/core/DateTimeInput'
import { FormLayout } from '@astryxdesign/core/FormLayout'
import { Link } from '@astryxdesign/core/Link'
import { Selector } from '@astryxdesign/core/Selector'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Switch } from '@astryxdesign/core/Switch'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Token } from '@astryxdesign/core/Token'
import type { TokenColor } from '@astryxdesign/core/Token'
import { ConfirmDialog } from '#/components/AppDialog'
import { Panel } from '#/components/DashboardBlocks'
import { FilterSelect } from '#/components/FilterSelect'
import { SeverityToken } from '#/components/SeverityToken'
import type {
  AlertWindowPreviewWire,
  AlertWindowScope,
  AlertWindowWire,
  AlertWindowsWire,
} from '#/data/contracts/operations'
import {
  alertWindowPreviewQuery,
  alertWindowsQuery,
  sensorCatalogQuery,
} from '#/data/resources'
import type { Severity } from '#/data/types'
import { cancelAlertWindowWrite, createAlertWindowWrite } from '#/data/writes'
import { describeError } from '#/lib/actionError'
import { browserTimeZone } from '#/lib/browserZone'
import {
  formatAbsoluteDateTime,
  formatDateTime,
  formatNumber,
} from '#/lib/format'
import { useDataMutation } from '#/lib/mutation'
import { orPending } from '#/lib/pending'
import { useGuardedAction } from '#/lib/useGuardedAction'
import { TIMEZONES, timezoneOption } from './timezones'

const STATES: Record<string, { label: string; color: TokenColor }> = {
  active: { label: 'Active', color: 'orange' },
  upcoming: { label: 'Upcoming', color: 'blue' },
  ended: { label: 'Ended', color: 'default' },
  cancelled: { label: 'Cancelled', color: 'default' },
}
const SUMMARIES: Record<string, string> = {
  nothing: 'Nothing was still open, so no summary was sent',
  sending: 'The summary is being sent',
  sent: 'The summary was sent',
  failed: 'The summary did not get out yet and is tried again',
  'given-up': 'The summary did not get out; the alerts were sent one by one',
  'no-webhook': 'No destination is set up for a summary',
}

/** `YYYY-MM-DDTHH:MM`, as the backend reads a wall-clock time. */
const minutes = (value: string) => value.slice(0, 16)

function useWindowColumns(
  kinds: AlertWindowsWire['kinds'],
  onCancel: (row: AlertWindowWire) => void,
): TableColumn<AlertWindowWire>[] {
  const kindLabel = (name: string) =>
    kinds.find((kind) => kind.name === name)?.label ?? name
  return [
    {
      key: 'state',
      header: 'State',
      width: pixel(112),
      renderCell: (row) => {
        const state = STATES[row.state] as (typeof STATES)[string] | undefined
        return (
          <Token
            size="sm"
            color={state?.color}
            label={state?.label ?? row.state}
          />
        )
      },
    },
    {
      key: 'starts_at',
      header: 'When',
      width: proportional(2, { minWidth: 224 }),
      renderCell: (row) => (
        <VStack gap={0}>
          <Text>{`${formatAbsoluteDateTime(row.starts_at)} until ${formatAbsoluteDateTime(row.ends_at)}`}</Text>
          <Text type="supporting" wordBreak="break-word">
            {`UTC: ${row.starts_at} until ${row.ends_at}. Entered in ${row.timezone}.`}
          </Text>
          {row.cancelled_at && (
            <Text type="supporting">
              {`Cancelled by ${row.cancelled_by}, ${formatDateTime(row.cancelled_at)}`}
            </Text>
          )}
        </VStack>
      ),
    },
    {
      key: 'kinds',
      header: 'Not sent',
      width: proportional(2, { minWidth: 208 }),
      renderCell: (row) => (
        <VStack gap={0}>
          <Text>{row.kinds.map(kindLabel).join(', ')}</Text>
          <Text type="supporting" wordBreak="break-word">
            {row.sensors.length
              ? `Only for: ${row.sensors.join(', ')}`
              : 'For every sensor'}
          </Text>
          <Text type="supporting">
            {row.critical_goes_out
              ? 'Critical alerts are sent all the same'
              : 'Critical alerts are held too'}
          </Text>
        </VStack>
      ),
    },
    {
      key: 'reason',
      header: 'Reason',
      width: proportional(2, { minWidth: 160 }),
      renderCell: (row) => (
        <VStack gap={0}>
          <Text wordBreak="break-word">{row.reason}</Text>
          <Text type="supporting">{`By ${row.owner}`}</Text>
        </VStack>
      ),
    },
    {
      key: 'held',
      header: 'Alerts held back',
      width: proportional(2, { minWidth: 184 }),
      renderCell: (row) => (
        <VStack gap={0}>
          <Text>{formatNumber(row.held)}</Text>
          {row.released_at && (
            <Text type="supporting">
              {`Still open at the end: ${formatNumber(row.still_open)}`}
            </Text>
          )}
          {row.summary_state && (
            <Text type="supporting">
              {SUMMARIES[row.summary_state] ?? row.summary_state}
            </Text>
          )}
        </VStack>
      ),
    },
    {
      key: 'id',
      header: '',
      width: pixel(104),
      renderCell: (row) =>
        row.state === 'active' || row.state === 'upcoming' ? (
          <Button
            label="Cancel"
            aria-label={`Cancel the window: ${row.reason}`}
            size="sm"
            variant="secondary"
            onClick={() => onCancel(row)}
          />
        ) : null,
    },
  ]
}

function Windows({ data }: { data: AlertWindowsWire }) {
  const cancel = useDataMutation(cancelAlertWindowWrite())
  const { error, guard } = useGuardedAction()
  const [asked, setAsked] = useState<AlertWindowWire>()
  const columns = useWindowColumns(data.kinds, setAsked)
  return (
    <>
      {error && (
        <Banner
          status="error"
          title="The window was not cancelled"
          description={error}
        />
      )}
      {data.windows.length === 0 ? (
        <Text>No window was ever planned. Every alert is sent.</Text>
      ) : (
        <Table
          data={data.windows}
          columns={columns}
          idKey="id"
          density="compact"
          verticalAlign="top"
          aria-label="Maintenance windows"
        />
      )}
      <ConfirmDialog
        isOpen={asked !== undefined}
        onOpenChange={(open) => !open && setAsked(undefined)}
        title="Cancel this window?"
        description="What it holds back and is still open is sent as one summary. An alert that another open window also covers stays held by that one."
        cancelLabel="Keep the window"
        actionLabel="Cancel the window"
        actionVariant="destructive"
        isActionLoading={cancel.isPending}
        onAction={() =>
          void guard(() => cancel.mutateAsync([asked!.id])).finally(() =>
            setAsked(undefined),
          )
        }
      />
    </>
  )
}

const previewColumns: TableColumn<AlertWindowPreviewWire['alerts'][number]>[] =
  [
    {
      key: 'title',
      header: 'Alert',
      width: proportional(3, { minWidth: 208 }),
      renderCell: (row) => (
        <VStack gap={0}>
          <Link href={`/alerts/${encodeURIComponent(row.key)}`}>
            {row.title}
          </Link>
          <Text type="supporting">{row.label}</Text>
        </VStack>
      ),
    },
    {
      key: 'severity',
      header: 'Severity',
      width: pixel(104),
      renderCell: (row) => (
        <SeverityToken severity={row.severity as Severity} />
      ),
    },
    {
      key: 'last_seen',
      header: 'Last seen',
      width: pixel(184),
      renderCell: (row) => (
        <Text type="supporting">{formatDateTime(row.last_seen)}</Text>
      ),
    },
  ]

function Preview({ preview }: { preview: AlertWindowPreviewWire }) {
  return (
    <VStack gap={2}>
      <Text>
        {`Alerts seen since ${formatDateTime(preview.since)} that such a window would have held back: ${preview.complete ? '' : 'at least '}${formatNumber(preview.count)}.`}
      </Text>
      {!preview.complete && (
        <Text type="supporting">
          {preview.incomplete_reason ??
            'There were more alerts than one preview looks at.'}
        </Text>
      )}
      {preview.alerts.length > 0 && (
        <Table
          data={preview.alerts}
          columns={previewColumns}
          idKey="key"
          density="compact"
          aria-label="Alerts that would have been held back"
        />
      )}
      {preview.count > preview.alerts.length && (
        <Text type="supporting">
          {`The newest ${formatNumber(preview.alerts.length)} are listed.`}
        </Text>
      )}
    </VStack>
  )
}

/** The shared list's entry for the zone of this device. */
const BROWSER = 'browser'

const newDraft = () => ({
  id: crypto.randomUUID(),
  starts: undefined as ISODateTimeString | undefined,
  ends: undefined as ISODateTimeString | undefined,
  timezone: BROWSER,
  reason: '',
  kinds: [] as string[],
  sensors: [] as string[],
  critical: true,
})

function NewWindow({
  kinds,
  onDirty,
}: {
  kinds: AlertWindowsWire['kinds']
  onDirty: (dirty: boolean) => void
}) {
  const sensors = useQuery(sensorCatalogQuery())
  const create = useDataMutation(createAlertWindowWrite())
  const { error, guard, clearError } = useGuardedAction()
  const [draft, setDraft] = useState(newDraft)
  const [dirty, setDirty] = useState(false)
  const [saved, setSaved] = useState<AlertWindowWire>()
  // The scope a preview was asked for. Another scope needs its own.
  const [asked, setAsked] = useState<string>()
  useEffect(() => onDirty(dirty), [dirty, onDirty])
  useEffect(() => () => onDirty(false), [onDirty])

  const edit = (patch: Partial<typeof draft>) => {
    // Another content is another window; the same one sent twice is not.
    setDraft((now) => ({ ...now, ...patch, id: crypto.randomUUID() }))
    setDirty(true)
    setSaved(undefined)
    clearError()
  }
  const scope: AlertWindowScope = {
    kinds: draft.kinds,
    sensors: draft.sensors,
    critical_goes_out: draft.critical,
  }
  const scopeKey = JSON.stringify(scope)
  const preview = useQuery({
    ...alertWindowPreviewQuery(scope),
    enabled: asked === scopeKey,
  })
  const shown = asked === scopeKey ? preview.data : undefined
  const { starts, ends } = draft
  // The first thing that keeps the window from being planned.
  const missing =
    draft.kinds.length === 0
      ? 'Choose at least one kind of alert.'
      : !starts
        ? 'Set a start.'
        : !ends
          ? 'Set an end.'
          : !draft.reason.trim()
            ? 'Give a reason.'
            : !shown
              ? 'Preview this choice first.'
              : undefined
  const zone = draft.timezone === BROWSER ? browserTimeZone() : draft.timezone

  const save = () =>
    guard(async () => {
      const made = await create.mutateAsync([
        draft.id,
        {
          starts: minutes(starts!),
          ends: minutes(ends!),
          timezone: zone,
          reason: draft.reason.trim(),
          ...scope,
        },
      ])
      setDraft(newDraft())
      setDirty(false)
      setAsked(undefined)
      setSaved(made)
    })

  return (
    <VStack gap={4}>
      <FormLayout>
        <CheckboxList
          label="Alerts that are not sent"
          description="Only operational alerts can be held back. Alerts about attacks, captured files and safety checks are always sent."
          density="compact"
          value={draft.kinds}
          onChange={(next) => edit({ kinds: next })}
        >
          {kinds.map((kind) => (
            <CheckboxListItem
              key={kind.name}
              value={kind.name}
              label={kind.label}
            />
          ))}
        </CheckboxList>
        <FilterSelect
          label="Sensors"
          description={
            sensors.error
              ? 'The list of sensors did not load. Names can be typed in.'
              : 'None chosen means any. With some chosen, an alert is held only when all its sensors are among them.'
          }
          placeholder="Any sensor"
          options={(sensors.data ?? []).map((one) => ({ value: one.sensor }))}
          value={draft.sensors}
          onChange={(next) => edit({ sensors: next })}
          allowCustom
        />
        <Switch
          label="Send critical alerts all the same"
          value={draft.critical}
          onChange={(next) => edit({ critical: next })}
        />
        <Selector
          label="Time zone of the times below"
          description={`The times are read in ${zone}.`}
          value={draft.timezone}
          onChange={(next) => edit({ timezone: next })}
          options={TIMEZONES.map(timezoneOption)}
        />
        <DateTimeInput
          label="Starts"
          isRequired
          hourFormat="24h"
          value={starts}
          onChange={(next) => edit({ starts: next })}
        />
        <DateTimeInput
          label="Ends"
          isRequired
          hourFormat="24h"
          description="At most 7 days after the start."
          value={ends}
          onChange={(next) => edit({ ends: next })}
        />
        <TextInput
          label="Reason"
          isRequired
          description="At most 200 characters. It is part of the summary."
          value={draft.reason}
          onChange={(next) => edit({ reason: next })}
        />
      </FormLayout>
      {asked === scopeKey && preview.error && (
        <Banner
          status="error"
          title="The preview did not load"
          description={describeError(preview.error)}
        />
      )}
      {asked === scopeKey && !shown && !preview.error && (
        <Skeleton height={96} />
      )}
      {shown && <Preview preview={shown} />}
      {error && (
        <Banner
          status="error"
          title="The window was not saved"
          description={error}
        />
      )}
      {saved && (
        <Banner
          status="success"
          title="The window is planned"
          description={`${formatAbsoluteDateTime(saved.starts_at)} until ${formatAbsoluteDateTime(saved.ends_at)}. UTC: ${saved.starts_at} until ${saved.ends_at}.`}
        />
      )}
      <HStack gap={2} vAlign="center" wrap="wrap">
        <Button
          label="Preview"
          variant="secondary"
          isDisabled={draft.kinds.length === 0}
          isLoading={preview.isFetching}
          onClick={() => {
            if (asked === scopeKey) void preview.refetch()
            else setAsked(scopeKey)
          }}
        />
        <Button
          label="Plan the window"
          variant="primary"
          isDisabled={missing !== undefined}
          isLoading={create.isPending}
          onClick={() => void save()}
        />
        {missing && <Text type="supporting">{missing}</Text>}
      </HStack>
    </VStack>
  )
}

export function AlertWindowsPanel({
  onDirty,
}: {
  onDirty: (dirty: boolean) => void
}) {
  const read = useQuery(alertWindowsQuery())
  const data = orPending(read.data)
  const error = orPending(read.error)
  return (
    <VStack gap={4}>
      <Text>
        A window stops the sending on every route: the webhook, Alertmanager and
        its mail. The checks go on. Every alert is still recorded, counted and
        listed under <Link href="/alerts">Alerts</Link>, where one that is held
        back is marked. The banner for all users is not changed.
      </Text>
      {error ? (
        <Banner
          status="error"
          title="The maintenance windows did not load"
          description={`${describeError(error)} Whether alerts are held back right now is not known.`}
          endContent={
            <Button
              label="Try again"
              size="sm"
              variant="secondary"
              onClick={() => void read.refetch()}
            />
          }
        />
      ) : !data ? (
        <Skeleton height={320} />
      ) : (
        <>
          <Panel title="Windows">
            <Windows data={data} />
          </Panel>
          <Panel title="Plan a window">
            <NewWindow kinds={data.kinds} onDirty={onDirty} />
          </Panel>
        </>
      )}
    </VStack>
  )
}
