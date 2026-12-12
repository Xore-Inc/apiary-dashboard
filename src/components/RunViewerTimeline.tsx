// The run viewer's timeline and replay (apiary-dashboard#612, step 6), as the
// backend wrote them in the shell answer: the CPU/RAM state (not captured
// yet), the guest's screen recording (the browser's own player over the
// run-scoped stream) and the screenshot frames placed from payload start,
// each opening in the lightbox.
import { useState } from 'react'
import { Carousel } from '@astryxdesign/core/Carousel'
import { Lightbox } from '@astryxdesign/core/Lightbox'
import { VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { Thumbnail } from '@astryxdesign/core/Thumbnail'
import { Panel } from '#/components/DashboardBlocks'
import type { RunViewer } from '#/data/types'
import { apiHref } from '#/lib/apiHref'

export function Timeline({
  timeline,
}: {
  timeline: NonNullable<RunViewer['timeline']>
}) {
  const [frame, setFrame] = useState<number | null>(null)
  return (
    <Panel title="Timeline and replay">
      <VStack gap={3} data-viewer-region="timeline">
        <Text type="supporting">{timeline.resources.text}</Text>
        <Text type="supporting">{timeline.replay_text}</Text>
        {timeline.recording && (
          <video
            data-testid="viewer-recording"
            controls
            preload="metadata"
            src={apiHref(timeline.recording.href)}
            aria-label={timeline.recording.label}
            style={{
              width: '100%',
              maxHeight: 480,
              borderRadius: 8,
              backgroundColor: 'var(--color-background-muted)',
            }}
          />
        )}
        {timeline.frames.length > 0 && (
          <Carousel aria-label="Screenshot frames of the run" gap={2}>
            {timeline.frames.map((f, n) => (
              <Thumbnail
                key={f.index}
                src={apiHref(f.href)}
                alt={f.alt}
                label={f.offset_text}
                onClick={() => setFrame(n)}
              />
            ))}
          </Carousel>
        )}
        {frame !== null && (
          <Lightbox
            isOpen
            onOpenChange={(open) => !open && setFrame(null)}
            media={timeline.frames.map((f) => ({
              src: apiHref(f.href),
              alt: f.alt,
              caption: f.offset_text,
            }))}
            index={frame}
            onIndexChange={setFrame}
          />
        )}
      </VStack>
    </Panel>
  )
}
