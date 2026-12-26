/** Every field of a stored record, in plain words (APIARY#4373): grouped,
 * labelled, decoded, each with its raw field name under the value. Long
 * values scroll in a block and bytes show as hex and text; nothing is cut.
 * The Raw tab keeps the JSON exactly as stored. */
import { useMemo } from 'react'
import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { Text } from '@astryxdesign/core/Text'
import { Tooltip } from '@astryxdesign/core/Tooltip'
import { VStack } from '@astryxdesign/core/Stack'
import { Panel } from '#/components/DashboardBlocks'
import { EntityLink } from '#/components/EntityLink'
import { VIEW_LIMIT, hexDump, printableView } from '#/lib/capturedBytes'
import { formatNumber } from '#/lib/format'
import { recordFields } from '#/lib/recordFields'
import type { FieldGroup, FieldRow } from '#/lib/recordFields'

/** One field's decoded value, what it means, and its raw name. */
function FieldValue({ row }: { row: FieldRow }) {
  const d = row.decoded
  const main = d.link ? (
    <EntityLink kind={d.link.kind} id={d.link.id}>
      {d.code ? (
        <Text type="code" color="inherit" wordBreak="break-all">
          {d.text}
        </Text>
      ) : (
        d.text
      )}
    </EntityLink>
  ) : d.code ? (
    <Text type="code" wordBreak="break-all">
      {d.text}
    </Text>
  ) : (
    <Text>{d.text}</Text>
  )
  return (
    <VStack gap={0.5}>
      {main}
      {d.raw !== undefined && d.raw !== d.text && (
        <Text type="supporting">{`Stored as ${d.raw}`}</Text>
      )}
      {d.note && <Text type="supporting">{d.note}</Text>}
      {d.bytes && (
        <VStack gap={1}>
          <Collapsible
            trigger="Hex and ASCII"
            defaultIsOpen={d.bytes.length <= 512}
          >
            <CodeBlock
              code={hexDump(d.bytes)}
              language="text"
              maxHeight={320}
              size="sm"
              hasCopyButton={false}
            />
          </Collapsible>
          <Collapsible trigger="Printable text" defaultIsOpen={false}>
            <CodeBlock
              isWrapped
              code={printableView(d.bytes)}
              language="text"
              maxHeight={240}
              size="sm"
              hasCopyButton={false}
            />
          </Collapsible>
          {d.bytes.length > VIEW_LIMIT && (
            <Text type="supporting">{`The views show the first ${formatNumber(VIEW_LIMIT)} of ${formatNumber(d.bytes.length)} bytes; the Raw tab has the whole value.`}</Text>
          )}
        </VStack>
      )}
      {d.block && (
        <CodeBlock
          isWrapped
          code={d.block.code}
          language={d.block.language}
          maxHeight={320}
          size="sm"
          width="100%"
        />
      )}
      <Tooltip
        content={
          row.path === row.field
            ? 'The field as stored'
            : `The field as stored; mapped as ${row.field}`
        }
      >
        <Text type="supporting" wordBreak="break-all">
          <Text type="code" size="xsm" color="secondary" data-field={row.path}>
            {row.path}
          </Text>
        </Text>
      </Tooltip>
    </VStack>
  )
}

function Group({ group }: { group: FieldGroup }) {
  return (
    <Collapsible
      trigger={
        <Text type="label">{`${group.title} · ${formatNumber(group.rows.length)}`}</Text>
      }
      defaultIsOpen={
        group.id !== 'ingest' &&
        !(group.id === 'feeds' && group.rows.length > 16)
      }
    >
      <MetadataList label={{ position: 'start', width: 184 }}>
        {group.rows.map((row) => (
          <MetadataListItem key={row.path} label={row.label}>
            <FieldValue row={row} />
          </MetadataListItem>
        ))}
      </MetadataList>
    </Collapsible>
  )
}

/** The record's fields, grouped. Renders nothing until the record is here. */
export function RecordFields({
  record,
  groups: given,
}: {
  record: Record<string, unknown> | undefined
  groups?: FieldGroup[]
}) {
  const computed = useMemo(
    () => (given ? undefined : recordFields(record)),
    [record, given],
  )
  const groups = given ?? computed ?? []
  return (
    <VStack gap={3}>
      {groups.map((group) => (
        <Group key={group.id} group={group} />
      ))}
    </VStack>
  )
}

export function RecordFieldsPanel({
  record,
  title = 'Every field',
}: {
  record: Record<string, unknown> | undefined
  title?: string
}) {
  const groups = useMemo(() => recordFields(record), [record])
  const count = groups.reduce((n, g) => n + g.rows.length, 0)
  if (!record) return null
  return (
    <Panel
      title={title}
      action={<Text type="supporting">{`${formatNumber(count)} fields`}</Text>}
    >
      <Text type="supporting">
        Every field the stored record has, in plain words, with the raw field
        name under each value. Codes are decoded where a decoder knows them; the
        Raw tab has the record exactly as stored.
      </Text>
      <RecordFields record={record} groups={groups} />
    </Panel>
  )
}
