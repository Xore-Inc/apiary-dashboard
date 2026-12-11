// One Suricata alert in full (APIARY#4369), from the live workspace's Threats
// tab and from the run report's Network threats tab. The sandbox's own IDS pass
// keeps the whole EVE record; this shows it all: the rule and the flow, the
// rule's metadata, each app-layer section (DNS, HTTP, TLS, ...), the payload and
// the packet decoded from base64 as text or hex, and every field as a table and
// as JSON. The full-records rule applies: nothing is summarised away.
import { useMemo, useState } from 'react'
import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { Layout, LayoutContent } from '@astryxdesign/core/Layout'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@astryxdesign/core/SegmentedControl'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Table, pixel, proportional } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import type { TokenColor } from '@astryxdesign/core/Token'
import { AppDialog, AppDialogHeader } from '#/components/AppDialog'
import { hexDump, printableView } from '#/lib/capturedBytes'
import { eveView } from '#/lib/eveRecord'
import type { EveRecord, FieldRow } from '#/lib/eveRecord'
import { formatNumber } from '#/lib/format'

export const ALERT_LEVEL_COLOR: Record<string, TokenColor> = {
  high: 'red',
  medium: 'orange',
  low: 'yellow',
  info: 'gray',
}

function Fields({ rows, empty }: { rows: FieldRow[]; empty: string }) {
  if (!rows.length) return <Text type="supporting">{empty}</Text>
  return (
    <Table
      data={rows.map((r, i) => ({ ...r, id: String(i) }))}
      idKey="id"
      density="compact"
      columns={[
        {
          key: 'name',
          header: 'Field',
          width: pixel(240),
          renderCell: (r) => <Text type="code">{r.name}</Text>,
        },
        {
          key: 'value',
          header: 'Value',
          width: proportional(3),
          renderCell: (r) => <Text type="code">{r.value}</Text>,
        },
      ]}
    />
  )
}

function Decoded({
  bytes,
  label,
  printable,
}: {
  bytes: Uint8Array
  label: string
  printable?: string
}) {
  const [view, setView] = useState<'text' | 'hex'>('text')
  return (
    <VStack gap={2}>
      <HStack gap={2} vAlign="center" wrap="wrap">
        <SegmentedControl
          value={view}
          onChange={(v) => setView(v as 'text' | 'hex')}
          label={`${label} view`}
          size="sm"
        >
          <SegmentedControlItem value="text" label="Text" />
          <SegmentedControlItem value="hex" label="Hex" />
        </SegmentedControl>
        <Text type="supporting">{`${formatNumber(bytes.length)} bytes, decoded from the record's base64`}</Text>
      </HStack>
      <CodeBlock
        code={
          view === 'hex'
            ? hexDump(bytes, bytes.length)
            : (printable ?? printableView(bytes, bytes.length))
        }
        language="text"
        hasCopyButton
      />
    </VStack>
  )
}

export function SuricataAlertDialog({
  raw,
  when,
  onClose,
}: {
  raw: EveRecord | null
  when?: string
  onClose: () => void
}) {
  const view = useMemo(() => (raw ? eveView(raw) : null), [raw])
  const json = useMemo(() => (raw ? JSON.stringify(raw, null, 2) : ''), [raw])
  if (!raw || !view) return null
  const rule = [
    view.gid !== null ? `${view.gid}` : '',
    view.sid !== null ? `${view.sid}` : '',
    view.rev !== null ? `${view.rev}` : '',
  ]
    .filter(Boolean)
    .join(':')
  const printable =
    typeof raw.payload_printable === 'string'
      ? raw.payload_printable
      : undefined
  return (
    <AppDialog isOpen onClose={onClose} kind="drawer">
      <Layout
        header={
          <AppDialogHeader
            title={view.signature || 'Suricata alert'}
            subtitle={`Suricata alert${rule ? ` ${rule}` : ''}`}
            hasDivider={false}
          />
        }
        content={
          <LayoutContent>
            <VStack gap={3}>
              <HStack gap={2} wrap="wrap" vAlign="center">
                <Token
                  size="sm"
                  color={ALERT_LEVEL_COLOR[view.level] ?? 'gray'}
                  label={`severity ${view.severity} (${view.level})`}
                />
                {view.category && (
                  <Token size="sm" color="gray" label={view.category} />
                )}
                {view.appProto && (
                  <Token size="sm" color="blue" label={view.appProto} />
                )}
              </HStack>
              <MetadataList orientation="vertical">
                <MetadataListItem label="When">
                  {when ? `${when} (${view.time})` : view.time || '—'}
                </MetadataListItem>
                <MetadataListItem label="Flow">
                  <Text type="code">{`${view.proto} ${view.src} → ${view.dst}`}</Text>
                </MetadataListItem>
                <MetadataListItem label="Rule">
                  <Text type="code">{`gid ${view.gid ?? '—'} · sid ${view.sid ?? '—'} · rev ${view.rev ?? '—'}`}</Text>
                </MetadataListItem>
                <MetadataListItem label="Action">
                  {view.action
                    ? `${view.action} (the sensor only reads the capture; it never blocks)`
                    : '—'}
                </MetadataListItem>
                {view.direction && (
                  <MetadataListItem label="Direction">
                    {view.direction}
                  </MetadataListItem>
                )}
                {view.communityId && (
                  <MetadataListItem label="Community ID">
                    <Text type="code">{view.communityId}</Text>
                  </MetadataListItem>
                )}
                {view.flowId && (
                  <MetadataListItem label="Flow id">
                    <Text type="code">{view.flowId}</Text>
                  </MetadataListItem>
                )}
              </MetadataList>
              {view.dropped.length > 0 && (
                <Text type="supporting">{`This record was over the size kept per alert, so these fields were left out: ${view.dropped.join(', ')}. Every other field is here.`}</Text>
              )}
              <Collapsible
                trigger={
                  <Text weight="semibold">{`Rule metadata (${formatNumber(view.metadata.length)})`}</Text>
                }
                defaultIsOpen
              >
                <Fields
                  rows={view.metadata}
                  empty="The rule carries no metadata."
                />
              </Collapsible>
              {view.sections.map((section) => (
                <Collapsible
                  key={section.name}
                  trigger={
                    <Text weight="semibold">{`${section.name} (${formatNumber(section.rows.length)})`}</Text>
                  }
                  defaultIsOpen
                >
                  <Fields rows={section.rows} empty="Empty." />
                </Collapsible>
              ))}
              <Collapsible
                trigger={<Text weight="semibold">Payload</Text>}
                defaultIsOpen
              >
                {view.payload ? (
                  <Decoded
                    bytes={view.payload}
                    label="Payload"
                    printable={printable}
                  />
                ) : (
                  <Text type="supporting">The record has no payload.</Text>
                )}
              </Collapsible>
              <Collapsible trigger={<Text weight="semibold">Packet</Text>}>
                {view.packet ? (
                  <Decoded bytes={view.packet} label="Packet" />
                ) : (
                  <Text type="supporting">The record has no packet.</Text>
                )}
              </Collapsible>
              <Collapsible
                trigger={
                  <Text weight="semibold">{`All fields (${formatNumber(view.fields.length)})`}</Text>
                }
              >
                <VStack gap={2}>
                  <Fields rows={view.fields} empty="No fields." />
                  <CodeBlock code={json} language="json" hasCopyButton />
                </VStack>
              </Collapsible>
            </VStack>
          </LayoutContent>
        }
      />
    </AppDialog>
  )
}
