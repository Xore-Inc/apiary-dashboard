// The live workspace's slim top bar and status banner (APIARY#4338 addenda 2
// and 3). The workspace is a focused page: no app navigation and no page
// header, only back, the run's name, its verdict, share and close. Under it
// one banner says what the screen is: starting, interactive, automated, or a
// recording of a finished run. Each banner can be dismissed.
import { useState } from 'react'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import { HStack, StackItem } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { ArrowLeftIcon, LinkIcon, XMarkIcon } from '@heroicons/react/24/outline'
import type { PageVerdict } from '#/lib/webPages'
import type { WorkspaceState } from '#/lib/liveWorkspace'

export type RunVerdict = {
  label: string
  color: 'red' | 'orange' | 'green' | 'gray' | 'blue'
}

/** The run's verdict for the pill: in progress while it runs, then the
 * sandbox's risk level (and a web page's verdict, when worse). */
export function runVerdict(
  s: WorkspaceState,
  summary: string,
  finished: boolean,
  pageVerdict?: PageVerdict,
): RunVerdict {
  if (!finished && !s.hello?.recorded)
    return { label: 'Analysis in progress', color: 'blue' }
  const level =
    /\((critical|high|medium|low|none)\)/i.exec(summary)?.[1]?.toLowerCase() ??
    ''
  const rank = (v: string) =>
    v === 'malicious' ? 2 : v === 'suspicious' ? 1 : 0
  const fromRisk =
    level === 'critical' || level === 'high'
      ? 'malicious'
      : level === 'medium'
        ? 'suspicious'
        : level
          ? 'no-threats'
          : ''
  const worst = [fromRisk, pageVerdict ?? '']
    .filter(Boolean)
    .sort((a, b) => rank(b) - rank(a))[0]
  if (worst === 'malicious')
    return { label: 'Malicious activity', color: 'red' }
  if (worst === 'suspicious')
    return { label: 'Suspicious activity', color: 'orange' }
  if (pageVerdict === 'unresolved')
    return { label: 'Assessment unavailable', color: 'gray' }
  if (worst === 'no-threats')
    return { label: 'No threats detected', color: 'green' }
  return { label: 'No verdict yet', color: 'gray' }
}

export function WorkspaceTopBar({
  name,
  verdict,
  onBack,
  onClose,
}: {
  name: string
  verdict: RunVerdict
  onBack: () => void
  onClose: () => void
}) {
  const [copied, setCopied] = useState('')
  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied('Link copied: it opens for anyone who may read this run.')
    } catch {
      setCopied('The browser refused the clipboard.')
    }
    setTimeout(() => setCopied(''), 4000)
  }
  return (
    <HStack gap={2} vAlign="center" wrap="wrap">
      <IconButton
        label="Back"
        icon={<ArrowLeftIcon />}
        size="sm"
        variant="ghost"
        onClick={onBack}
      />
      <Text weight="semibold" maxLines={1}>
        {name}
      </Text>
      <Token size="sm" color={verdict.color} label={verdict.label} />
      <StackItem size="fill" />
      {copied && <Text type="supporting">{copied}</Text>}
      <Button
        label="Share"
        icon={<LinkIcon />}
        size="sm"
        variant="secondary"
        onClick={() => void share()}
      />
      <IconButton
        label="Close the workspace"
        icon={<XMarkIcon />}
        size="sm"
        variant="ghost"
        onClick={onClose}
      />
    </HStack>
  )
}

const BANNERS = {
  starting: {
    status: 'info',
    title: 'Starting',
    description:
      'The VM is loading. You will be able to control it once it is up.',
  },
  interactive: {
    status: 'warning',
    title: 'Interactive',
    description: 'You control this VM. Click and type inside it.',
  },
  watching: {
    status: 'info',
    title: 'Interactive run',
    description:
      'The run allows control; take it from the right column to click and type inside the VM.',
  },
  automated: {
    status: 'info',
    title: 'Automated',
    description: 'The automation drives this VM; you watch.',
  },
  ended: {
    status: 'info',
    title: 'The live session is over',
    description:
      'The evidence is being collected; the recording and the report follow when the run finishes.',
  },
  recorded: {
    status: 'success',
    title: 'Recorded',
    description:
      'Analysis finished: you are watching a video of the VM. Everything below follows the playback position.',
  },
} as const

export type BannerState = keyof typeof BANNERS

export function bannerState(
  s: WorkspaceState,
  recorded: boolean,
  finished = false,
): BannerState {
  if (recorded) return 'recorded'
  if (s.ended || finished) return 'ended'
  if (!s.hello) return 'starting'
  if (s.control?.controllable && s.control.mode === 'analyst')
    return 'interactive'
  if (s.hello.interactive) return 'watching'
  return 'automated'
}

/** One banner per state; dismissing hides that state's banner until the state changes. */
export function StatusBanner({ state }: { state: BannerState }) {
  const [dismissed, setDismissed] = useState<BannerState | null>(null)
  if (dismissed === state) return null
  const b = BANNERS[state]
  return (
    <Banner
      status={b.status}
      title={b.title}
      description={b.description}
      isDismissable
      onDismiss={() => setDismissed(state)}
    />
  )
}
