import { pageSsr } from '#/lib/pageSsr'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { PageFrame } from '#/components/PageFrame'
import {
  NewRunAction,
  RESULTS_DESCRIPTIONS,
  RunsList,
  runsArgs,
  runsListSearch,
  useRunsPage,
} from '#/components/analyzers/ResultsParts'
import type { AnalysisRunsPage } from '#/data/types'
import { analysisTabs } from '#/lib/navFamilies'
import { ensure } from '#/lib/query'
import { analysisRunsQuery } from '#/data/resources'
import { validateRunsList } from '#/lib/resultsSearch'

/** Every analysis path's runs (apiary-dashboard#579): one backend read, the
 * merged list paged, filtered and counted by the backend. */
export const Route = createFileRoute('/_layout/payload-workbench/results/all')({
  ssr: pageSsr,
  staticData: {
    viewTabs: analysisTabs(
      (id, loaded) => (loaded as AnalysisRunsPage | undefined)?.tabs[id],
    ),
  },
  validateSearch: validateRunsList,
  loaderDeps: ({ search }) => ({
    range: (search as { range?: string }).range,
  }),
  loader: ({ deps, context, location }) =>
    ensure(
      context,
      analysisRunsQuery(
        runsArgs(
          deps.range,
          undefined,
          validateRunsList(location.search as Record<string, unknown>),
        ),
      ),
    ),
  component: AllPathsPage,
  pendingComponent: AllPathsPage,
})

function AllPathsPage() {
  const { range } = Route.useLoaderDeps()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const read = useRunsPage(runsArgs(range, undefined, search))
  return (
    <PageFrame
      title={RESULTS_DESCRIPTIONS.all.label}
      description={RESULTS_DESCRIPTIONS.all.description}
      actions={<NewRunAction onQueued={() => undefined} />}
    >
      <RunsList
        read={read}
        label="All analysis runs"
        onChange={(change) =>
          void navigate({ to: '.', search: runsListSearch(change) } as never)
        }
      />
    </PageFrame>
  )
}
