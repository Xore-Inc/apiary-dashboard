// The guest screen recording of a sandbox run (APIARY#4220): the browser's own
// video player over the run-scoped stream, which the backend serves in byte
// ranges so the player can seek. The recording is a file beside the run's
// result, never part of it.
import { Text } from '@astryxdesign/core/Text'
import { Panel } from '#/components/DashboardBlocks'
import { apiHref } from '#/lib/apiHref'
import type { RecordingView } from '#/lib/runReportModel'

export function RecordingPanel({ view, label }: { view: RecordingView; label: string }) {
  return (
    <Panel title="Screen recording">
      <Text type="supporting">{view.summary}</Text>
      {view.src ? (
        <video data-testid="run-recording" controls preload="metadata" src={apiHref(view.src)} aria-label={label} style={{ width: '100%', maxHeight: 540, borderRadius: 8, backgroundColor: 'var(--color-background-muted)' }} />
      ) : (
        <Text type="supporting">This recording names no Workbench run, so it is not served here.</Text>
      )}
    </Panel>
  )
}
