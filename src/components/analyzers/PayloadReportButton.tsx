// "Payload report": generates the sample's PDF report and shows it in the
// browser's own PDF viewer, with a way out to a tab of its own.
import { useState } from 'react'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { AppDialog, AppDialogHeader } from '../AppDialog'
import { Layout, LayoutContent } from '@astryxdesign/core/Layout'
import { VStack } from '@astryxdesign/core/Stack'
import { useReady } from '#/lib/earlyClick'
import { generatePayloadReport } from '#/data/queries'
import type { GeneratedReport } from '#/data/types'
import { reportPdfHref } from '#/lib/reportPdf'
import { useGuardedAction } from '#/lib/useGuardedAction'
import { useIsAdmin } from '#/lib/session'

export function PayloadReportButton({ hash }: { hash: string }) {
  const ready = useReady()
  const isAdmin = useIsAdmin()
  const [report, setReport] = useState<GeneratedReport | null>(null)
  const [busy, setBusy] = useState(false)
  const { error, guard, clearError } = useGuardedAction()
  const generate = async () => {
    setBusy(true)
    const made = await guard(() => generatePayloadReport(hash))
    setBusy(false)
    if (made) setReport(made)
  }
  const pdf = report ? reportPdfHref(report) : undefined
  return (
    <>
      {isAdmin && (
        <Button
          label="Payload report"
          size="sm"
          variant="secondary"
          isLoading={busy}
          isDisabled={!ready}
          onClick={() => void generate()}
        />
      )}
      <AppDialog
        isOpen={report !== null || error !== undefined}
        onClose={() => (setReport(null), clearError())}
        kind="large"
      >
        <Layout
          padding={4}
          header={
            <AppDialogHeader
              title={report?.title ?? 'Payload report'}
              endContent={
                pdf && (
                  <Button
                    label="Open in new tab"
                    size="sm"
                    variant="secondary"
                    href={pdf}
                    target="_blank"
                    rel="noopener noreferrer"
                  />
                )
              }
            />
          }
          content={
            <LayoutContent>
              <VStack gap={3}>
                {error && (
                  <Banner
                    status="error"
                    title="The report was not generated"
                    description={error}
                  />
                )}
                {pdf && (
                  <iframe
                    title={`${report?.title ?? 'Payload report'} (PDF)`}
                    src={pdf}
                    style={{
                      width: '100%',
                      height: 'calc(64dvh / var(--ui-zoom, 1))',
                      border: 0,
                      borderRadius: 8,
                      display: 'block',
                    }}
                  />
                )}
              </VStack>
            </LayoutContent>
          }
        />
      </AppDialog>
    </>
  )
}
