import { VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import type { FeedSource } from '#/data/types'
import { formatDateTime, formatNumber } from '#/lib/format'

export const QUEUE_NOTE =
  'A lookup service works through a queue of indicators within its own budget. Waiting is how many are queued; done is how many the last pass looked up. One pass with nothing done is not a fault: a used-up budget or a backoff holds work back. Whether waiting work is getting older is not reported yet.'

/** A lookup service's budget and queue (apiary-dashboard#666), as the backend
 * reports them: no state is judged here. A plain download has neither. */
export function FeedBudgetCell({ feed }: { feed: FeedSource }) {
  const { quota, counts, kind, lastAttemptAt } = feed
  if (!quota && kind !== 'lookup')
    return (
      <Text type="supporting" color="secondary">
        –
      </Text>
    )
  const { queued, looked_up_this_pass: done } = counts
  return (
    <VStack gap={0.5}>
      {quota && (
        <Text>{`${formatNumber(quota.used)} / ${formatNumber(quota.limit)} per ${quota.window}`}</Text>
      )}
      {quota?.backoffUntil && (
        <Text
          type="supporting"
          color="secondary"
        >{`backing off until ${formatDateTime(quota.backoffUntil)}`}</Text>
      )}
      <Text type="supporting" color="secondary">
        {queued === undefined
          ? 'queue not reported'
          : `${formatNumber(queued)} waiting`}
        {done !== undefined && `, ${formatNumber(done)} done in the last pass`}
      </Text>
      {lastAttemptAt && (
        <Text
          type="supporting"
          color="secondary"
        >{`last pass ${formatDateTime(lastAttemptAt)}`}</Text>
      )}
    </VStack>
  )
}
