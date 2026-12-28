// The workspace's screen area (APIARY#4338 addenda 2 and 3): the guest's
// live screen while the run goes (noVNC through this server's relay), and
// after it the run's screen recording in the same place, with the replay bar
// under it: play/pause, speed, a scrubber, the event strip (process starts,
// threats, file drops, page loads, actions; click one to jump there) and
// "Show all". Everything else on the page follows the playback position.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@astryxdesign/core/SegmentedControl'
import { Slider } from '@astryxdesign/core/Slider'
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import {
  LockClosedIcon,
  PauseIcon,
  PlayIcon,
} from '@heroicons/react/24/outline'
import { EChart } from '#/components/EChart'
import { SkeletonLines } from '#/components/EntityBlocks'
import { VncViewer } from '#/components/VncViewer'
import type { VncView } from '#/components/VncViewer'
import type { LiveViewGrant } from '#/data/types'
import { LIVE_PROTOCOL, liveSocketUrl } from '#/lib/liveView'
import type { ChartTheme } from '#/lib/chartTheme'
import { markersOf } from '#/lib/replay'
import type { Recorded } from '#/lib/replay'
import { markerStripOption } from '#/lib/workspaceCharts'

export function LiveScreen({
  isAdmin,
  grant,
  error,
  label,
  inputHeld = false,
  onClosed,
  onConnected,
}: {
  isAdmin: boolean
  grant: LiveViewGrant | null
  error: string
  label: string
  inputHeld?: boolean
  onClosed: (d: { code: number; reason: string }) => void
  onConnected: () => void
}) {
  const [view, setView] = useState<VncView>('fit')
  if (!isAdmin)
    return (
      <EmptyState
        icon={<Icon icon={LockClosedIcon} size="lg" />}
        title="Screen: admin only"
        description="The guest screen is streamed to admins; the run's data around it is yours to read."
      />
    )
  if (error)
    return <Banner status="error" title="No live screen" description={error} />
  if (!grant) return <SkeletonLines count={2} />
  return (
    <VncViewer
      key={grant.token}
      view={view}
      onView={setView}
      bridge={liveSocketUrl(window.location)}
      protocols={[LIVE_PROTOCOL, grant.token]}
      viewOnly={grant.mode !== 'interact'}
      inputHeld={inputHeld}
      label={label}
      onClosed={onClosed}
      onConnected={onConnected}
    />
  )
}

const SPEEDS = ['0.5', '1', '2', '4', '8']

const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** The recording plus the replay bar. `onPosition` gets the playback position
 * as epoch seconds (Infinity while "Show all" is on). */
export function RecordedScreen({
  src,
  rec,
  label,
  onPosition,
  jump,
  onUserMove,
}: {
  src: string
  rec: Recorded
  label: string
  onPosition: (epoch: number) => void
  /** Go to this epoch time (a note was opened); a new object jumps, once. */
  jump?: { epoch: number } | null
  /** The viewer moved the replay: play, scrub, a mark or "Show all". */
  onUserMove?: () => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const start =
    typeof rec.hello?.published_at === 'number' && rec.hello.published_at > 0
      ? rec.hello.published_at
      : rec.first
  const [videoLength, setVideoLength] = useState(0)
  const [position, setPosition] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState('1')
  const [showAll, setShowAll] = useState(false)
  const [failed, setFailed] = useState('')
  // A recording written while the guest ran may carry no duration; the feed's last event bounds it then.
  const duration = Math.max(videoLength, rec.last - start, 1)
  const markers = useMemo(() => markersOf(rec), [rec])

  useEffect(
    () => onPosition(showAll ? Infinity : start + position),
    [showAll, start, position, onPosition],
  )

  const seek = useCallback(
    (seconds: number) => {
      const s = Math.max(0, Math.min(duration, seconds))
      setPosition(s)
      if (
        video.current &&
        Number.isFinite(video.current.duration) &&
        s <= video.current.duration
      )
        video.current.currentTime = s
    },
    [duration],
  )

  // Once per opened note: `seek` changes when the video's length arrives.
  const jumped = useRef<{ epoch: number } | null>(null)
  useEffect(() => {
    if (!jump || jumped.current === jump) return
    jumped.current = jump
    video.current?.pause()
    setShowAll(false)
    seek(jump.epoch - start)
  }, [jump, seek, start])

  useEffect(() => {
    if (video.current) video.current.playbackRate = Number(speed)
  }, [speed])

  const toggle = () => {
    const v = video.current
    if (!v) return
    onUserMove?.()
    if (v.paused)
      void v
        .play()
        .catch((e: unknown) =>
          setFailed(
            e instanceof Error
              ? e.message
              : 'the browser would not play the recording',
          ),
        )
    else v.pause()
  }

  const build = useCallback(
    (t: ChartTheme) => markerStripOption(markers, start, duration, position, t),
    [markers, start, duration, position],
  )
  const rows = new Set(markers.map((m) => m.kind)).size

  return (
    <VStack gap={2}>
      <video
        ref={video}
        src={src}
        preload="metadata"
        aria-label={label}
        data-testid="replay-video"
        className="w-full rounded-lg bg-muted"
        onLoadedMetadata={(e) =>
          setVideoLength(
            Number.isFinite(e.currentTarget.duration)
              ? e.currentTarget.duration
              : 0,
          )
        }
        onDurationChange={(e) =>
          Number.isFinite(e.currentTarget.duration) &&
          setVideoLength(e.currentTarget.duration)
        }
        onTimeUpdate={(e) => setPosition(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={() =>
          setFailed('the recording could not be loaded (it may have expired)')
        }
      />
      {failed && (
        <Banner status="warning" title="Recording" description={failed} />
      )}
      <HStack gap={2} vAlign="center">
        <IconButton
          label={playing ? 'Pause' : 'Play'}
          icon={playing ? <PauseIcon /> : <PlayIcon />}
          size="sm"
          variant="primary"
          onClick={toggle}
        />
        <Text type="code">{`${clock(position)} / ${clock(duration)}`}</Text>
        <StackItem size="fill">
          <Slider
            label="Playback position"
            isLabelHidden
            value={Math.min(position, duration)}
            min={0}
            max={Math.ceil(duration)}
            step={1}
            formatValue={(v: number) => `+${clock(v)}`}
            onChange={(v: number) => {
              onUserMove?.()
              seek(v)
            }}
          />
        </StackItem>
      </HStack>
      <HStack gap={2} vAlign="center" wrap="wrap">
        <SegmentedControl
          value={speed}
          onChange={(v) => setSpeed(v)}
          label="Playback speed"
          size="sm"
        >
          {SPEEDS.map((sp) => (
            <SegmentedControlItem key={sp} value={sp} label={`${sp}×`} />
          ))}
        </SegmentedControl>
        <Switch
          label="Show all"
          value={showAll}
          onChange={(on) => {
            onUserMove?.()
            setShowAll(on)
          }}
          size="sm"
        />
      </HStack>
      {rows > 0 ? (
        <EChart
          height={14 + rows * 16}
          build={build}
          label="Events over the run: threats, process starts, file drops, page loads and actions. Select one to jump there."
          onItemClick={(e) => {
            const value = (e.data as { value?: [number, string] } | undefined)
              ?.value
            if (value) {
              onUserMove?.()
              seek(value[0])
            }
          }}
        />
      ) : (
        <Text type="supporting">
          No marked events in this run (no process starts, threats, file drops
          or page loads were recorded).
        </Text>
      )}
    </VStack>
  )
}

export function ReconnectRow({
  onReconnect,
  isDisabled,
}: {
  onReconnect: () => void
  isDisabled: boolean
}) {
  return (
    <Button
      label="Reconnect"
      size="sm"
      variant="secondary"
      onClick={onReconnect}
      isDisabled={isDisabled}
    />
  )
}
