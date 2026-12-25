import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/Stack'
import { acknowledgeAlertsWrite } from '#/data/writes'
import { useDataMutation } from '#/lib/mutation'
import { useGuardedAction } from '#/lib/useGuardedAction'
import { FieldStatus } from '@astryxdesign/core/FieldStatus'
import { useIsAdmin } from '#/lib/session'

export function AckButton({
  group,
}: {
  group: { acknowledged: boolean; members: Array<{ key: string }> }
}) {
  // Shown at once (the lists, the detail and the bell), rolled back if the
  // backend refuses (lib/mutation.ts).
  const acknowledge = useDataMutation(acknowledgeAlertsWrite())
  const { error, guard } = useGuardedAction()
  // Acknowledge and reopen are writes: an admin's alone (APIARY#3857).
  const isAdmin = useIsAdmin()
  if (!isAdmin) return null
  const keys = group.members.map((m) => m.key)
  const button = (
    <Button
      label={
        group.acknowledged
          ? 'Reopen'
          : group.members.length > 1
            ? `Acknowledge ${group.members.length}`
            : 'Acknowledge'
      }
      size="sm"
      variant="secondary"
      isLoading={acknowledge.isPending}
      onClick={() =>
        void guard(() =>
          acknowledge.mutateAsync({ keys, acknowledged: !group.acknowledged }),
        )
      }
    />
  )
  return error ? (
    <HStack gap={2} vAlign="center">
      {button}
      <FieldStatus type="error" variant="detached" message={error} />
    </HStack>
  ) : (
    button
  )
}
