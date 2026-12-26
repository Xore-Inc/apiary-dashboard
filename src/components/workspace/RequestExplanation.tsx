// A local model's explanation of one request of a recorded run (APIARY#4399),
// for administrators: asked for with a click, written on the GPU queue, stored
// with the run. The backend reads the request itself; this shows the job.
import { useQuery } from '@tanstack/react-query'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { AiGenerated } from '#/components/AiGenerated'
import { requestExplanationQuery } from '#/data/resources'
import { requestExplanationWrite } from '#/data/writes'
import { describeError } from '#/lib/actionError'
import { formatDateTime, formatNumber } from '#/lib/format'
import { useDataMutation } from '#/lib/mutation'

const REFETCH_MS = 5000
const waits = (status: string | undefined) =>
  status === 'queued' || status === 'claimed' || status === 'running'

export function RequestExplanation({
  runId,
  analyzer,
  request,
}: {
  runId: string
  analyzer: string
  request: string
}) {
  const query = useQuery({
    ...requestExplanationQuery(runId, analyzer, request),
    refetchInterval: (q) =>
      waits(q.state.data?.job?.status) ? REFETCH_MS : false,
  })
  const ask = useDataMutation(requestExplanationWrite())

  if (query.isPending) return <Skeleton height={32} />
  if (query.isError)
    return (
      <Text type="supporting">{`The explanation could not be read: ${describeError(query.error)}`}</Text>
    )
  if (!query.data) return null
  const { job, used, limit } = query.data
  const done = job?.status === 'completed' ? job.result : null
  return (
    <VStack gap={2}>
      <HStack gap={2} wrap="wrap" vAlign="center">
        <Text weight="semibold">Explanation</Text>
        {done && <AiGenerated />}
        {done && job && (
          <Text type="supporting">{`${job.model}, ${formatDateTime(job.finished_at ?? '')}`}</Text>
        )}
      </HStack>
      {done && <Text wordBreak="break-word">{done.explanation}</Text>}
      {done?.cut_by_token_limit && (
        <Text type="supporting">The model stopped at its length limit.</Text>
      )}
      {done?.evidence_cut && (
        <Text type="supporting">
          Long values were cut before the model read them.
        </Text>
      )}
      {job && waits(job.status) && (
        <Text type="supporting" role="status">
          {job.status === 'running'
            ? 'The local model is writing it.'
            : `Waiting for the GPU${job.queue_ahead ? `: ${formatNumber(job.queue_ahead)} job(s) ahead` : ''}.`}
        </Text>
      )}
      {(job?.status === 'failed' || job?.status === 'aborted') && (
        <Banner
          status="warning"
          title="The explanation was not made"
          description={job.error || 'The job recorded no reason.'}
        />
      )}
      {!done && !waits(job?.status) && (
        <HStack gap={2} wrap="wrap" vAlign="center">
          <Button
            label="Explain with the local model"
            size="sm"
            variant="secondary"
            isLoading={ask.isPending}
            onClick={() => ask.mutate([runId, analyzer, request])}
          />
          <Text type="supporting">{`${formatNumber(used)} of ${formatNumber(limit)} explanations used for this run.`}</Text>
        </HStack>
      )}
      {ask.error ? (
        <Text type="supporting" role="alert">
          {describeError(ask.error)}
        </Text>
      ) : null}
    </VStack>
  )
}
