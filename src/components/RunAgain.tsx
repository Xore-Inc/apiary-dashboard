// Run again (apiary-dashboard#683), for the live workspace and the run viewer.
// The backend repeats the run with exactly its settings and refuses with the
// reason when it cannot; this shows its answer and opens the new run.
import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Layout, LayoutContent, LayoutFooter } from '@astryxdesign/core/Layout'
import { VStack } from '@astryxdesign/core/Stack'
import { AppDialog, AppDialogHeader } from '#/components/AppDialog'
import { SharesMade } from '#/components/dialogs/run/SharesMade'
import type { QueuedShare } from '#/data/types'
import { runAgainWrite } from '#/data/writes'
import { useDataMutation } from '#/lib/mutation'
import { useGuardedAction } from '#/lib/useGuardedAction'

export function RunAgain({
  runId,
  analyzerId,
  label,
  blocked,
}: {
  runId: string
  analyzerId: string
  label: string
  /** Why it cannot be run again now; blank when it can. */
  blocked: string
}) {
  const navigate = useNavigate()
  const again = useDataMutation(runAgainWrite())
  const { error, guard, clearError } = useGuardedAction()
  // The new links of a run shared by link: their codes are shown only here, so
  // the new run opens once they are read.
  const [made, setMade] = useState<{ runId: string; shares: QueuedShare[] }>()
  const open = (id: string) =>
    void navigate({
      to: '/live/$runId/$analyzerId',
      params: { runId: id, analyzerId },
    })
  const start = async () => {
    const answer = await guard(() => again.mutateAsync([runId]))
    if (!answer) return
    if (answer.shares?.length)
      setMade({ runId: answer.run.id, shares: answer.shares })
    else open(answer.run.id)
  }
  const done = () => {
    if (made) open(made.runId)
    setMade(undefined)
  }
  return (
    <VStack gap={1}>
      <Button
        label={label}
        size="sm"
        variant="secondary"
        isDisabled={Boolean(blocked)}
        tooltip={blocked || 'Starts a new run with exactly these settings.'}
        isLoading={again.isPending}
        onClick={() => void start()}
      />
      {error && (
        <Banner
          status="error"
          title="Not run again"
          description={error}
          isDismissable
          onDismiss={clearError}
        />
      )}
      {made && (
        <AppDialog isOpen onClose={done} kind="form">
          <Layout
            header={<AppDialogHeader title="Run queued" />}
            content={
              <LayoutContent>
                <SharesMade shares={made.shares} />
              </LayoutContent>
            }
            footer={
              <LayoutFooter>
                <Button
                  label="Open the new run"
                  variant="primary"
                  onClick={done}
                />
              </LayoutFooter>
            }
          />
        </AppDialog>
      )}
    </VStack>
  )
}
