// "Open in": the deployment's other tools, for one event or file. Each
// opens in a new tab: they are other applications, with their own sign-in.
// Nothing renders when no tool applies.
import { ContextMenu } from '@astryxdesign/core/ContextMenu'
import { DropdownMenu, DropdownMenuItem } from '@astryxdesign/core/DropdownMenu'
import { Icon } from '@astryxdesign/core/Icon'
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline'
import type { ToolLink } from '#/lib/toolLinks'

const open = (href: string) =>
  // nosemgrep: AIK_js_xss_location -- links are the operator-configured tool origins (EveBox, Kibana, Arkime) or VirusTotal, with every event value encodeURIComponent'd
  void window.open(href, '_blank', 'noopener,noreferrer')

export function OpenInMenu({
  links,
  compact = false,
}: {
  links: ToolLink[]
  compact?: boolean
}) {
  if (links.length === 0) return null
  const menu = (
    <DropdownMenu
      placement="below"
      alignment="end"
      menuWidth={280}
      // In a table row it is one icon: no chevron to crowd it into an ellipsis.
      hasChevron={!compact}
      button={{
        label: 'Open in',
        icon: <Icon icon={ArrowTopRightOnSquareIcon} size="sm" />,
        size: 'sm',
        variant: compact ? 'ghost' : 'secondary',
        ...(compact
          ? { isIconOnly: true, tooltip: 'Open in another tool' }
          : {}),
      }}
    >
      {links.map((link) => (
        <DropdownMenuItem
          key={link.tool}
          label={link.tool}
          description={link.purpose}
          endContent={<Icon icon={ArrowTopRightOnSquareIcon} size="sm" />}
          onClick={() => open(link.href)}
        />
      ))}
    </DropdownMenu>
  )
  // The same tools at the cursor on a right-click. In a table row the compact
  // control keeps no menu of its own: a right-click there is the row's menu.
  if (compact) return menu
  return (
    <ContextMenu
      triggerAs="span"
      size="sm"
      menuWidth="220px"
      label="Open in another tool"
      items={links.map((link) => ({
        label: link.tool,
        onClick: () => open(link.href),
      }))}
    >
      {menu}
    </ContextMenu>
  )
}
