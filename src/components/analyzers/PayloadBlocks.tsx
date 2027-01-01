import { useNavigate } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { ContextMenu } from '@astryxdesign/core/ContextMenu'
import { DropdownMenu, DropdownMenuItem } from '@astryxdesign/core/DropdownMenu'
import { Icon } from '@astryxdesign/core/Icon'
import {
  ArrowDownTrayIcon,
  WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline'
import { HStack } from '@astryxdesign/core/Stack'
import { pixel, proportional } from '@astryxdesign/core/Table'
import type { TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import type { Ioc } from '#/data/types'
import { EntityLink } from '../EntityLink'
import { IndicatorContext } from '../IndicatorContext'
import { useNewRunHref } from '#/lib/newRun'
import { useIsAdmin } from '#/lib/session'
import { apiHref } from '#/lib/apiHref'

export const VERDICT_COLOR = {
  malicious: 'red',
  suspicious: 'orange',
  clean: 'green',
} as const

export const iocColumns: TableColumn<Ioc>[] = [
  {
    key: 'kind',
    header: 'Kind',
    width: pixel(88),
    renderCell: (row) => <Token size="sm" label={row.kind} />,
  },
  {
    key: 'value',
    header: 'Indicator',
    width: proportional(1),
    renderCell: (row) => (
      <HStack gap={1} vAlign="center">
        {row.kind === 'ip' ? (
          <EntityLink kind="source" id={row.value} />
        ) : (
          <Text type="code">{row.value}</Text>
        )}
        <IndicatorContext kind={row.kind} value={row.value} />
      </HStack>
    ),
  },
]

/** The operator's actions on one sample, as one menu in the payload's header
 * next to "Open in": queue more analysis, take the bytes. Admins
 * only; nothing runs on this host, every job goes to an isolated worker. */
export function PayloadOperatorMenu({ hash }: { hash: string }) {
  const isAdmin = useIsAdmin()
  const navigate = useNavigate()
  const newRunHref = useNewRunHref(hash)
  if (!isAdmin) return null
  // One list of operator actions: the Operator actions menu shows it, and the
  // right-click menu on the same control offers the same entries at the cursor.
  const actions: Array<{
    label: string
    description?: string
    onClick?: () => void
    isDisabled?: boolean
    endContent?: ReactNode
  }> = [
    {
      label: 'New analysis run',
      description: 'Pick analyzers or a recipe for this sample',
      onClick: () => void navigate({ href: newRunHref }),
    },
    // No backend endpoint generates a payload's PDF yet (api.ts queuePayloadAction): shown, not offered.
    {
      label: 'Generate PDF report',
      description:
        'Not available yet: the backend has no PDF generation for a sample',
      isDisabled: true,
    },
    {
      label: 'Download sample',
      description: 'Live malware: the captured bytes, unchanged',
      endContent: <Icon icon={ArrowDownTrayIcon} size="sm" />,
      onClick: () =>
        void window.location.assign(
          apiHref(`/api/payload/${encodeURIComponent(hash)}/download`),
        ),
    },
  ]
  return (
    <>
      <ContextMenu
        triggerAs="span"
        size="sm"
        menuWidth="240px"
        label="Operator actions"
        items={actions.map(({ label, onClick, isDisabled }) => ({
          label,
          onClick,
          isDisabled,
        }))}
      >
        <DropdownMenu
          placement="below"
          alignment="end"
          menuWidth={300}
          button={{
            label: 'Operator actions',
            size: 'sm',
            variant: 'secondary',
            icon: <Icon icon={WrenchScrewdriverIcon} size="sm" />,
          }}
        >
          {actions.map((action) => (
            <DropdownMenuItem
              key={action.label}
              label={action.label}
              description={action.description}
              isDisabled={action.isDisabled}
              endContent={action.endContent}
              onClick={action.onClick}
            />
          ))}
        </DropdownMenu>
      </ContextMenu>
    </>
  )
}
