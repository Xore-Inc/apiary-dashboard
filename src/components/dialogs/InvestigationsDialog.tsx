// Saved investigations of the event explorer (#575): save this view under a
// name, open one again, rename or delete it. A view is saved either rolling
// (the last hour, whenever it is opened) or fixed (the same two instants), and
// the list says which, because the two answer different questions tomorrow.
import { useState } from 'react'
import type { RefObject } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Layout, LayoutContent } from '@astryxdesign/core/Layout'
import { Link } from '@astryxdesign/core/Link'
import { List, ListItem } from '@astryxdesign/core/List'
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList'
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { useToast } from '@astryxdesign/core/Toast'
import { useRouter } from '@tanstack/react-router'
import { AppDialog, AppDialogHeader } from '#/components/AppDialog'
import { FILTER_KEYS, filterChip } from '#/lib/eventFilters'
import {
  TITLE_MAX,
  deleteInvestigation,
  fixedRange,
  opened,
  renameInvestigation,
  saveInvestigation,
} from '#/lib/investigations'
import type { Investigation } from '#/lib/investigations'
import { customSpan, rangeLabel } from '#/lib/range'
import type { RangeId } from '#/lib/range'
import { useHandedState, useTypedText } from '#/lib/useTypedText'

/** "sensor: cowrie · kind: login", or that nothing is filtered. */
function scopeOf(filters: Record<string, unknown>): string {
  const parts: string[] = []
  for (const key of FILTER_KEYS)
    if (filters[key] !== undefined) parts.push(filterChip(key, filters[key]))
  return parts.length ? parts.join(' · ') : 'every event'
}

const windowOf = (range: RangeId) =>
  customSpan(range)
    ? `Fixed: ${rangeLabel(range)}`
    : `Rolling: ${rangeLabel(range).toLowerCase()}`

export function InvestigationsDialog({
  isOpen,
  onClose,
  list,
  search,
  range,
}: {
  isOpen: boolean
  onClose: () => void
  list: Investigation[]
  /** The explorer's filters and its window, as they are now. */
  search: Record<string, unknown>
  range: RangeId
}) {
  const [title, setTitle, titleField] = useTypedText('investigation name')
  const [renaming, setRenaming] = useState<{ id: string; title: string }>()
  return (
    <AppDialog
      isOpen={isOpen}
      onClose={() => {
        setTitle('')
        setRenaming(undefined)
        onClose()
      }}
      isDirty={title.trim() !== '' || renaming !== undefined}
    >
      <Layout
        header={
          <AppDialogHeader
            title="Saved investigations"
            subtitle="Filters and a time window, by name. Kept in this browser for your account; no events are stored."
          />
        }
        content={
          <LayoutContent>
            <VStack gap={6}>
              <SaveForm
                title={title}
                field={titleField}
                setTitle={setTitle}
                search={search}
                range={range}
              />
              {list.length === 0 ? (
                <Text type="supporting">Nothing saved yet.</Text>
              ) : (
                <List header="Saved" hasDividers>
                  {list.map((it) => (
                    <SavedItem
                      key={it.id}
                      item={it}
                      draft={
                        renaming?.id === it.id ? renaming.title : undefined
                      }
                      setDraft={(next) =>
                        setRenaming(
                          next === undefined
                            ? undefined
                            : { id: it.id, title: next },
                        )
                      }
                      onOpen={onClose}
                    />
                  ))}
                </List>
              )}
            </VStack>
          </LayoutContent>
        }
      />
    </AppDialog>
  )
}

function SaveForm({
  title,
  setTitle,
  field,
  search,
  range,
}: {
  title: string
  setTitle: (title: string) => void
  field: RefObject<HTMLInputElement | null>
  search: Record<string, unknown>
  range: RangeId
}) {
  const toast = useToast()
  const isSpan = customSpan(range) !== undefined
  const [wanted, setWanted] = useHandedState<'rolling' | 'fixed'>(
    'investigation window',
    'rolling',
  )
  // A span has no rolling form, and All time no fixed one.
  const hasFixed = range !== 'all'
  const mode = isSpan ? 'fixed' : hasFixed ? wanted : 'rolling'
  const save = () => {
    if (!title.trim()) return
    const saved =
      mode === 'fixed' ? (fixedRange(range, new Date()) ?? range) : range
    const kept = saveInvestigation(title, search, saved)
    setTitle('')
    toast(
      kept
        ? { body: 'Investigation saved' }
        : {
            type: 'error',
            body: 'This browser refused to store it: it is gone after a reload.',
          },
    )
  }
  return (
    <VStack gap={3}>
      <TextInput
        ref={field}
        label="Save this view as"
        description={`${scopeOf(search)}, ${rangeLabel(range).toLowerCase()}`}
        value={title}
        onChange={(text) => setTitle(text.slice(0, TITLE_MAX))}
        onEnter={save}
        placeholder="SSH logins from the campaign"
      />
      <RadioList
        label="Time window"
        value={mode}
        onChange={(value) => setWanted(value as 'rolling' | 'fixed')}
      >
        <RadioListItem
          value="rolling"
          label="Rolling"
          description={
            isSpan
              ? 'Pick a preset window to save one that moves with the clock'
              : range === 'all'
                ? 'Everything stored whenever it is opened'
                : `The ${rangeLabel(range).toLowerCase()} whenever it is opened`
          }
          isDisabled={isSpan}
        />
        <RadioListItem
          value="fixed"
          label="Fixed"
          description={
            hasFixed
              ? 'The same start and end every time, for an incident'
              : 'All time has no start to fix'
          }
          isDisabled={!hasFixed}
        />
      </RadioList>
      <HStack gap={2}>
        <StackItem size="fill" />
        <Button
          label="Save investigation"
          variant="primary"
          isDisabled={!title.trim()}
          onClick={save}
        />
      </HStack>
    </VStack>
  )
}

function SavedItem({
  item,
  draft,
  setDraft,
  onOpen,
}: {
  item: Investigation
  /** The new name while it is being renamed. */
  draft: string | undefined
  setDraft: (title: string | undefined) => void
  onOpen: () => void
}) {
  const router = useRouter()
  const { filters, dropped } = opened(item)
  // The window is always named: without it the page would keep the one it has.
  const href = router.buildLocation({
    to: '/events',
    search: { ...filters, range: item.range },
  } as never).href
  const rename = () => {
    if (!draft?.trim()) return
    renameInvestigation(item.id, draft)
    setDraft(undefined)
  }
  if (draft !== undefined)
    return (
      <ListItem
        label={item.title}
        description={
          <TextInput
            label={`New name for ${item.title}`}
            isLabelHidden
            size="sm"
            hasAutoFocus
            value={draft}
            onChange={(text) => setDraft(text.slice(0, TITLE_MAX))}
            onEnter={rename}
          />
        }
        endContent={
          <HStack gap={1}>
            <Button
              label="Save name"
              size="sm"
              variant="secondary"
              isDisabled={!draft.trim()}
              onClick={rename}
            />
            <Button
              label="Cancel"
              size="sm"
              variant="ghost"
              onClick={() => setDraft(undefined)}
            />
          </HStack>
        }
      />
    )
  return (
    <ListItem
      label={item.title}
      description={
        <VStack gap={0}>
          <Text type="supporting">{windowOf(item.range)}</Text>
          <Text type="supporting">{scopeOf({ ...filters })}</Text>
          {dropped.length > 0 && (
            <Text type="supporting">
              {`Wider than when it was saved: no longer a filter: ${dropped.join(', ')}`}
            </Text>
          )}
        </VStack>
      }
      endContent={
        <HStack gap={1} vAlign="center">
          <Link
            href={href}
            label={`Open ${item.title}`}
            isStandalone
            onClick={(event) => {
              if (!event.metaKey && !event.ctrlKey && !event.shiftKey) onOpen()
            }}
          >
            Open
          </Link>
          <Button
            label="Rename"
            aria-label={`Rename ${item.title}`}
            size="sm"
            variant="ghost"
            onClick={() => setDraft(item.title)}
          />
          <Button
            label="Delete"
            aria-label={`Delete ${item.title}`}
            size="sm"
            variant="ghost"
            onClick={() => deleteInvestigation(item.id)}
          />
        </HStack>
      }
    />
  )
}
