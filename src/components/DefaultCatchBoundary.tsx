import { useEffect, useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { useAnnounce } from '@astryxdesign/core/hooks'
import { Icon } from '@astryxdesign/core/Icon'
import { VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import {
  ArrowRightEndOnRectangleIcon,
  ClockIcon,
  ExclamationTriangleIcon,
  LockClosedIcon,
  SignalSlashIcon,
} from '@heroicons/react/24/outline'
import {
  useLocation,
  useMatch,
  useNavigate,
  useRouter,
} from '@tanstack/react-router'
import type { ErrorComponentProps } from '@tanstack/react-router'
import type { ComponentType, SVGProps } from 'react'
import { NOT_YET, asApiError } from '#/data/errors'
import type { ApiErrorKind } from '#/data/errors'
import { PageFrame } from './PageFrame'
import {
  formatAbsoluteDateTime,
  formatClock,
  formatDurationMs,
  zoneLabel,
} from '#/lib/format'
import { pageFor } from '#/lib/nav'
import { useWait } from '#/lib/retryAfter'

type Reading = {
  icon: ComponentType<SVGProps<SVGSVGElement>>
  title: string
  description: string
}

/** What each failure means for the operator, and what to do next. */
const READING: Record<ApiErrorKind | 'unknown', Reading> = {
  unavailable: {
    icon: SignalSlashIcon,
    title: 'The backend did not answer',
    description:
      'The data service is unreachable (502). Nothing here is cached, so retrying asks again.',
  },
  overloaded: {
    icon: ClockIcon,
    title: 'The backend is busy',
    description: 'The request was shed to protect the service (503).',
  },
  expired: {
    icon: ArrowRightEndOnRectangleIcon,
    title: 'Your session expired',
    description: 'Sign in again to continue; you come back to this page.',
  },
  locked: {
    icon: LockClosedIcon,
    title: 'The dashboard is read-only',
    description:
      'An admin has frozen changes for everyone. Reading still works.',
  },
  forbidden: {
    icon: LockClosedIcon,
    title: 'Not available to your role',
    description:
      'This needs the admin role. Ask an admin, or open a page your role can see.',
  },
  invalid: {
    icon: ExclamationTriangleIcon,
    title: 'The request was refused',
    description:
      'The backend did not accept what this page asked for (400). Check the address or the filters.',
  },
  missing: {
    icon: ExclamationTriangleIcon,
    title: 'Not found',
    description:
      'What this page asked for is not there, or not in your reach (404).',
  },
  unknown: {
    icon: ExclamationTriangleIcon,
    title: 'This page failed to load',
    description:
      'The request failed. Nothing here is cached, so retrying asks again.',
  },
}

/** A view whose backend route does not exist yet (#221): retrying cannot help. */
const NOT_YET_READING: Reading = {
  icon: SignalSlashIcon,
  title: 'Not available from the backend yet',
  description:
    'The backend has no route for this view yet, so retrying will not change it.',
}

/** A wait beyond this is said to be a long one: the page is not coming back
 * while the operator watches it. */
const LONG_WAIT_SECONDS = 600

/** When asking again is welcome, in words (#655). */
function waitText(seconds: number, until: number | undefined, over: boolean) {
  if (over) return 'The wait it asked for is over.'
  const length = formatDurationMs(seconds * 1000)
  if (until === undefined) return `It asked to wait ${length}.`
  const iso = new Date(until).toISOString()
  return seconds > LONG_WAIT_SECONDS
    ? `It asked for an unusually long wait (${length}), until ${formatAbsoluteDateTime(iso)}. The rest of the dashboard may still work.`
    : `It asked to wait ${length}, until ${formatClock(iso)} ${zoneLabel()}.`
}

/** "Try again", held back until the wait the backend asked for is over, and
 * one attempt at a time. Asks again for the view that failed only: the
 * route, its filters and everything around it stay as they are. */
function RetryButton({ isWaiting }: { isWaiting: boolean }) {
  const router = useRouter()
  const matchId = useMatch({ strict: false, select: (match) => match.id })
  const [isRetrying, setRetrying] = useState(false)
  const announce = useAnnounce()
  // Said once, when the button comes free; the wait itself is never counted
  // down aloud.
  const [waited, setWaited] = useState(false)
  if (isWaiting && !waited) setWaited(true)
  const isFree = waited && !isWaiting
  useEffect(() => {
    if (isFree) announce('You can try again now.')
  }, [isFree, announce])
  const retry = () => {
    if (isRetrying || isWaiting) return
    setRetrying(true)
    void router
      .invalidate({
        filter: (match) => match.id === matchId || match.status === 'error',
      })
      .finally(() => setRetrying(false))
  }
  return (
    <Button
      label="Try again"
      isLoading={isRetrying}
      isDisabled={isWaiting}
      onClick={retry}
    />
  )
}

/** Route error boundary: says why the load failed (never that data is
 * absent) and offers the next step for that kind of failure. */
export function DefaultCatchBoundary({ error }: ErrorComponentProps) {
  const navigate = useNavigate()
  const api = asApiError(error)
  const notYet =
    api?.kind === 'unavailable' && Boolean(api.detail?.startsWith(NOT_YET))
  const reading = notYet ? NOT_YET_READING : READING[api?.kind ?? 'unknown']
  const { isWaiting, until } = useWait(api?.retryAfter, error)
  if (!api) console.error('Route error:', error)
  // Through sign-in and back to this page.
  const href = useLocation({ select: (l) => l.href })
  const signIn = () =>
    void navigate({ to: '/auth/login', search: { return_to: href } })
  // The page keeps its name; what went wrong is the content.
  const pathname = useLocation({ select: (l) => l.pathname })
  return (
    <PageFrame title={pageFor(pathname)}>
      <VStack gap={4}>
        <EmptyState
          icon={<Icon icon={reading.icon} size="lg" />}
          title={reading.title}
          description={
            api?.retryAfter
              ? `${reading.description} ${waitText(api.retryAfter, until, !isWaiting)}`
              : reading.description
          }
          actions={
            api?.kind === 'expired' ? (
              <Button label="Sign in again" onClick={signIn} />
            ) : api?.kind === 'forbidden' || notYet ? undefined : (
              <RetryButton isWaiting={isWaiting} />
            )
          }
        />
        {api && (
          <Text
            type="supporting"
            color="secondary"
          >{`Failed call: ${api.endpoint} (${api.status})`}</Text>
        )}
        {api?.detail && (
          <Text type="supporting" color="secondary">
            {api.detail}
          </Text>
        )}
        {!api && import.meta.env.DEV && (
          <CodeBlock
            isWrapped
            code={
              error instanceof Error
                ? (error.stack ?? error.message)
                : String(error)
            }
            title="Error"
            maxHeight={240}
          />
        )}
      </VStack>
    </PageFrame>
  )
}
