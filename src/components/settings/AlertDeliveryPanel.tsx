/** Administration › Alert mail (APIARY#4477): what the backend sends to
 * Alertmanager, who gets the mail, and the silences. Display only; the
 * backend decides what fires and what is recovered. */
import { useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Banner } from '@astryxdesign/core/Banner'
import { NumberInput } from '@astryxdesign/core/NumberInput'
import { Selector } from '@astryxdesign/core/Selector'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Switch } from '@astryxdesign/core/Switch'
import { Table, proportional } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Token } from '@astryxdesign/core/Token'
import { SettingsCard, SettingsRow } from './parts'
import { alertDeliveryQuery } from '#/data/resources'
import {
  addAlertSilenceWrite,
  endAlertSilenceWrite,
  removeAlertRecipientWrite,
  setAlertSendingWrite,
} from '#/data/writes'
import { useDataMutation } from '#/lib/mutation'
import { usePageQuery } from '#/lib/query'
import { useGuardedAction } from '#/lib/useGuardedAction'
import { formatDateTime } from '#/lib/format'
import type { AlertDelivery } from '#/data/types'

const EVERY_FEED = 'all'

type AlertRow = AlertDelivery['alerts'][number] & { id: string }

export function AlertDeliveryPanel() {
  const data = usePageQuery(alertDeliveryQuery())
  if (!data) return <Skeleton height={240} />
  return <AlertDeliveryCards data={data} />
}

function AlertDeliveryCards({ data }: { data: AlertDelivery }) {
  const save = useDataMutation(setAlertSendingWrite())
  const remove = useDataMutation(removeAlertRecipientWrite())
  const add = useDataMutation(addAlertSilenceWrite())
  const end = useDataMutation(endAlertSilenceWrite())
  const { error, guard } = useGuardedAction()
  const [feed, setFeed] = useState(EVERY_FEED)
  const [hours, setHours] = useState(4)
  const [reason, setReason] = useState('')
  const { enabled, recipients, service } = data
  return (
    <VStack gap={4}>
      {error && <Banner status="error" title={error} />}
      <SettingsCard title="Sending">
        <SettingsRow
          setting="alertSending"
          control={
            <Switch
              label="Send ingestion alerts"
              isLabelHidden
              value={enabled}
              onChange={(on) => void guard(() => save.mutateAsync([on]))}
            />
          }
          detail={<Text type="supporting">{service.summary}</Text>}
        />
        <SettingsRow
          setting="alertRecipients"
          detail={
            recipients.length === 0 ? (
              <Text type="supporting">
                Nobody. An administrator adds their own address under Account.
              </Text>
            ) : (
              <HStack gap={1}>
                {recipients.map((address) => (
                  <Token
                    key={address}
                    size="sm"
                    label={address}
                    onRemove={() =>
                      void guard(() => remove.mutateAsync([address]))
                    }
                  />
                ))}
              </HStack>
            )
          }
        />
      </SettingsCard>
      <SettingsCard title="Ingestion feeds">
        <Table
          data={data.alerts.map((row) => ({ ...row, id: row.code }))}
          idKey="id"
          density="compact"
          columns={[
            {
              key: 'feed',
              header: 'Feed',
              width: proportional(1),
              renderCell: (row: AlertRow) => `${row.feed} (${row.code})`,
            },
            {
              key: 'label',
              header: 'State',
              width: proportional(1),
              renderCell: (row: AlertRow) => (
                <Token size="sm" color={row.tone} label={row.label} />
              ),
            },
            {
              key: 'why',
              header: 'Why',
              width: proportional(2),
              renderCell: (row: AlertRow) => row.why,
            },
            {
              key: 'evidence_at',
              header: 'Last proof',
              width: proportional(1),
              renderCell: (row: AlertRow) =>
                row.evidence_at ? formatDateTime(row.evidence_at) : 'none yet',
            },
          ]}
        />
      </SettingsCard>
      <SettingsCard title="Silences">
        <SettingsRow
          setting="alertSilence"
          detail={
            <VStack gap={2}>
              <HStack gap={2} vAlign="end" wrap="wrap">
                <Selector
                  label="Feed"
                  value={feed}
                  onChange={setFeed}
                  options={[
                    { value: EVERY_FEED, label: 'Every feed' },
                    ...data.alerts.map((row) => ({
                      value: row.code,
                      label: row.feed,
                    })),
                  ]}
                />
                <NumberInput
                  label="Hours"
                  value={hours}
                  min={1}
                  max={168}
                  isIntegerOnly
                  onChange={setHours}
                />
                <TextInput label="Reason" value={reason} onChange={setReason} />
                <Button
                  label="Silence"
                  isDisabled={!reason.trim() || !service.reachable}
                  onClick={() =>
                    void guard(async () => {
                      await add.mutateAsync([
                        {
                          feed: feed === EVERY_FEED ? null : feed,
                          hours,
                          reason: reason.trim(),
                        },
                      ])
                      setReason('')
                    })
                  }
                />
              </HStack>
              {data.silences.map((silence) => (
                <HStack key={silence.id} gap={2} vAlign="center">
                  <Text type="supporting">
                    {silence.feed_name} until {formatDateTime(silence.ends_at)},
                    by {silence.by}: {silence.reason}
                  </Text>
                  <Button
                    label="End now"
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      void guard(() => end.mutateAsync([silence.id]))
                    }
                  />
                </HStack>
              ))}
            </VStack>
          }
        />
      </SettingsCard>
    </VStack>
  )
}
