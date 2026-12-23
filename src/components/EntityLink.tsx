import type { ReactNode } from 'react'
import { openInNewTab } from '#/lib/newTab'
import { ContextMenu } from '@astryxdesign/core/ContextMenu'
import { Code } from '@astryxdesign/core/Code'
import { Link } from '@astryxdesign/core/Link'
import { Text } from '@astryxdesign/core/Text'
import { Icon } from '@astryxdesign/core/Icon'
import { EllipsisHorizontalIcon } from '@heroicons/react/24/outline'
import { useNavigate } from '@tanstack/react-router'
import { ENTITIES, isEntityValue, isRedactedSecret } from '#/lib/entities'
import { CommandValue } from '#/components/CommandValue'
import { TAPE_LINK, useReadings } from '#/components/LineReading'
import type { EntityKind } from '#/lib/entities'

type EntityLinkProps = {
  kind: EntityKind
  id: string
  /** Visible text; defaults to the id. */
  children?: ReactNode
  /** The children are a recorded line (on tape in the new look), although
   * the kind is not one of recorded words: an event shown by its line. */
  recorded?: boolean
}

/** Any value that can be drilled into. Click opens its page (or, for values
 * without a page yet, the events carrying it); right-click offers every
 * pivot the registry knows. */
export function EntityLink({
  kind,
  id,
  children,
  recorded = false,
}: EntityLinkProps) {
  const navigate = useNavigate()
  const onTape = useReadings()
  // No value, no link: a dash that says "not recorded" instead of an empty
  // anchor to a page that does not exist.
  if (!isEntityValue(id))
    return <Text color="secondary">{children ?? '—'}</Text>
  // A pair whose password was removed for this role (APIARY#3976): its page
  // is admin-only, so the account is shown without a link.
  if (isRedactedSecret(kind, id)) return <Text>{children ?? id}</Text>
  const def = ENTITIES[kind]
  // A captured value with a NUL byte (a binary probe sent as a "command")
  // cannot travel in an address: the edge proxy answers 400 to any URL
  // carrying %00. It is shown with its copy action and no link.
  const addressable = !id.includes('\u0000')
  const href = addressable ? def.href?.(id) : undefined
  const events = addressable ? def.events?.(id) : undefined
  const target = href ?? events
  // Their words, on tape in the new look.
  const taped = onTape && (recorded || def.isRecorded === true)
  // A hash or fingerprint breaks anywhere instead of pushing the page wider
  // (a phone has no room for 64 hex digits); past three lines it truncates,
  // whole on hover, and the menu copies it.
  // A command (or any value of that kind) shows its raw and decoded forms (#382).
  const label =
    children ??
    (kind === 'command' ? (
      <CommandValue raw={id} />
    ) : onTape && def.isRecorded ? (
      <Code>{id}</Code>
    ) : def.isCode ? (
      <Text type="code" color="inherit" maxLines={3} wordBreak="break-all">
        {id}
      </Text>
    ) : (
      id
    ))

  const items = [
    ...(href
      ? [{ label: `Open ${def.noun}`, onClick: () => void navigate({ href }) }]
      : []),
    ...(href
      ? [
          {
            label: 'Open in new tab',
            onClick: () => void openInNewTab(href),
          },
        ]
      : []),
    ...(events
      ? [
          {
            label: 'Events with this',
            onClick: () => void navigate({ href: events }),
          },
        ]
      : []),
    {
      label: 'Copy value',
      onClick: () => void navigator.clipboard.writeText(id),
    },
  ]

  // The affordance of an actionable value (#383): Hive Copper text (the
  // accent token, which Link uses) with an underline that is always shown,
  // so the cue does not rest on colour alone. A value with no page of its
  // own has no link to underline: it takes the accent text and a menu icon.
  return (
    <ContextMenu
      items={items}
      size="sm"
      menuWidth="200px"
      label={`${def.noun} ${id}`}
    >
      {target ? (
        // Their words on tape take the rule under the tape as the cue, not an
        // underline through them (TAPE_LINK).
        <Link
          href={target}
          hasUnderline={!taped}
          className={taped ? TAPE_LINK : undefined}
        >
          {label}
        </Link>
      ) : (
        <Text color="accent">
          {label} <Icon icon={EllipsisHorizontalIcon} size="sm" />
        </Text>
      )}
    </ContextMenu>
  )
}
