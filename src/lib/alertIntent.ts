// Acknowledge and reopen show while they are pending (#660): the cache keeps
// only what the backend answered, and the pending writes are laid over it
// where alerts are drawn. A refused write then takes nothing else with it.
import { useMutationState } from '@tanstack/react-query'
import type { AlertGroup } from '#/data/types'

export const ACKNOWLEDGE_KEY = ['write', 'acknowledgeAlerts']

export type Acknowledgement = { keys: string[]; acknowledged: boolean }

/** A group with these member keys set to `acknowledged`. */
const acknowledgeIn = (
  group: AlertGroup,
  { keys, acknowledged }: Acknowledgement,
): AlertGroup => {
  const hit = (key: string) => keys.includes(key)
  if (!group.members.some((m) => hit(m.key))) return group
  const members = group.members.map((m) =>
    hit(m.key) ? { ...m, acknowledged } : m,
  )
  return {
    ...group,
    members,
    acknowledged: members.every((m) => m.acknowledged),
  }
}

/** The group as it will read once the pending writes are confirmed, oldest
 * first, so the newest wins on a record. */
export const shownGroup = (
  group: AlertGroup,
  pending: Acknowledgement[],
): AlertGroup => {
  let shown = group
  for (const write of pending) shown = acknowledgeIn(shown, write)
  return shown
}

const usePendingAcknowledgements = (): Acknowledgement[] =>
  useMutationState({
    filters: { mutationKey: ACKNOWLEDGE_KEY, status: 'pending' },
    select: (mutation) => mutation.state.variables as Acknowledgement,
  })

/** Lays the pending writes over a group. */
export function useShownAlert(): (group: AlertGroup) => AlertGroup {
  const pending = usePendingAcknowledgements()
  return (group) => shownGroup(group, pending)
}

/** What one alert's state will read once the pending writes are confirmed,
 * oldest first, so the newest wins. */
export function useShownAcknowledged(): (
  key: string,
  acknowledged: boolean,
) => boolean {
  const pending = usePendingAcknowledgements()
  return (key, acknowledged) => {
    let shown = acknowledged
    for (const write of pending)
      if (write.keys.includes(key)) shown = write.acknowledged
    return shown
  }
}
