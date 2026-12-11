import { useCallback, useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Badge } from '@astryxdesign/core/Badge'
import { Button } from '@astryxdesign/core/Button'
import { Icon } from '@astryxdesign/core/Icon'
import { HStack } from '@astryxdesign/core/Stack'
import { BellIcon } from '@heroicons/react/24/outline'
import { useLocation } from '@tanstack/react-router'
import { shellSummaryQuery } from '#/data/resources'
import type { ShellSummary } from '#/data/types'
import { useLiveInterval } from '#/lib/live'

/** The bell as the backend words it (the shell summary, #578): every minute
 * while live is on, and on a navigation once the summary is older than its
 * freshness window (lib/query.ts). Acknowledging invalidates it, so it
 * drops at once. Null while it loads or when the alert store did not answer. */
function useBell(pathname: string): ShellSummary['bell'] {
  const queryClient = useQueryClient()
  const { data, isError } = useQuery(shellSummaryQuery())
  const refresh = useCallback(
    () =>
      void queryClient.invalidateQueries(
        { queryKey: shellSummaryQuery().queryKey },
        { cancelRefetch: false },
      ),
    [queryClient],
  )
  useLiveInterval(refresh, 60_000)
  // query() is a no-op while the summary is fresh.
  useEffect(
    () => void queryClient.query(shellSummaryQuery()).catch(() => {}),
    [queryClient, pathname],
  )
  return isError ? null : (data?.bell ?? null)
}

/** No count yet, or none open: the plain bell. */
const QUIET_BELL = { label: 'Alerts', badge: '', tooltip: 'Alerts' }

/** The top bar's bell: the open-alert count, and the way to Alerts. */
/** Compact: the drawer layout, sized for touch. */
export function AlertBell({ compact = false }: { compact?: boolean }) {
  const pathname = useLocation({ select: (location) => location.pathname })
  const text = useBell(pathname) ?? QUIET_BELL
  const open = text.badge !== ''
  return (
    <Button
      label={text.label}
      tooltip={text.tooltip}
      variant="secondary"
      size={compact ? 'md' : 'sm'}
      href="/alerts"
      isIconOnly={!open}
      icon={open ? undefined : <Icon icon={BellIcon} size="sm" />}
    >
      {open ? (
        <HStack gap={1.5} vAlign="center">
          <Icon icon={BellIcon} size="sm" />
          <Badge variant="warning" label={text.badge} />
        </HStack>
      ) : undefined}
    </Button>
  )
}
