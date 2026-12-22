// "Payload report": generates the sample's PDF report and opens it on its own
// page (#689). Back leads here again, and the report is not made a second
// time to look at it.
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { VStack } from '@astryxdesign/core/Stack'
import { useReady } from '#/lib/earlyClick'
import { reportsQuery } from '#/data/resources'
import { generatePayloadReportWrite } from '#/data/writes'
import { useDataMutation } from '#/lib/mutation'
import { useGuardedAction } from '#/lib/useGuardedAction'
import { useIsAdmin } from '#/lib/session'

export function PayloadReportButton({ hash }: { hash: string }) {
  const ready = useReady()
  const isAdmin = useIsAdmin()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const queryClient = useQueryClient()
  const make = useDataMutation(generatePayloadReportWrite())
  const { error, guard, clearError } = useGuardedAction()
  const generate = async () => {
    setBusy(true)
    const made = await guard(async () => {
      const report = await make.mutateAsync([hash])
      // The report's page looks it up in the list, which has to know it.
      await queryClient.query(reportsQuery())
      return report
    })
    if (made)
      await navigate({ to: '/reports/generated/$id', params: { id: made.id } })
    setBusy(false)
  }
  if (!isAdmin) return null
  return (
    <VStack gap={2}>
      <Button
        label="Payload report"
        size="sm"
        variant="secondary"
        isLoading={busy}
        isDisabled={!ready}
        onClick={() => void generate()}
      />
      {error && (
        <Banner
          status="error"
          title="The report was not generated"
          description={error}
          isDismissable
          onDismiss={clearError}
        />
      )}
    </VStack>
  )
}
