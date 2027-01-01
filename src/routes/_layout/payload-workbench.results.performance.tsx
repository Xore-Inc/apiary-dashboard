import { pageSsr } from '#/lib/pageSsr'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { PageFrame } from '#/components/PageFrame'
import {
  PerformanceView,
  usePerformancePage,
} from '#/components/analyzers/PerformanceView'
import type { PerformanceSplit } from '#/data/contracts/evidence'
import { analysisPerformanceQuery } from '#/data/resources'
import { analysisTabs } from '#/lib/navFamilies'
import { startQuery } from '#/lib/query'
import { validatePerformance } from '#/lib/resultsSearch'

/** How long analyses waited and worked (apiary-dashboard#729). */
export const Route = createFileRoute(
  '/_layout/payload-workbench/results/performance',
)({
  ssr: pageSsr,
  staticData: { viewTabs: analysisTabs() },
  validateSearch: validatePerformance,
  loaderDeps: ({ search }) => ({
    range: (search as { range?: string }).range ?? 'all',
    by: search.by,
  }),
  loader: ({ deps, context }) => {
    startQuery(context, analysisPerformanceQuery(deps.range, deps.by))
  },
  component: PerformancePage,
  pendingComponent: PerformancePage,
})

function PerformancePage() {
  const { range, by } = Route.useLoaderDeps()
  const navigate = useNavigate()
  const page = usePerformancePage(range, by)
  const split = (next: PerformanceSplit | undefined) =>
    void navigate({
      to: '.',
      search: (previous: Record<string, unknown>) => ({
        ...previous,
        by: next,
      }),
    } as never)
  return (
    <PageFrame
      title="Performance"
      description="How long the workbench’s analyses waited, how long they worked, and how long a run took to its first completed result. Only runs you may see are counted."
    >
      <PerformanceView range={range} by={by} onSplit={split} page={page} />
    </PageFrame>
  )
}
