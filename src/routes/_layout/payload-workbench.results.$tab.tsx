import { pageSsr } from '#/lib/pageSsr'
import { createFileRoute, notFound, useNavigate } from '@tanstack/react-router'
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
import { isResultTab, validateRunsList } from '#/lib/resultsSearch'
import type { ResultTab } from '#/lib/resultsSearch'

/** One analyzer's runs in the range (apiary-dashboard#579): one backend
 * read, the tab's paths paged, filtered and counted by the backend. */
export const Route = createFileRoute('/_layout/payload-workbench/results/$tab')(
  {
    ssr: pageSsr,
    staticData: {
      viewTabs: analysisTabs(
        (id, loaded) => (loaded as AnalysisRunsPage | undefined)?.tabs[id],
      ),
    },
    validateSearch: validateRunsList,
    beforeLoad: ({ params }) => {
      if (!isResultTab(params.tab)) throw notFound()
    },
    loaderDeps: ({ search }) => ({
      range: (search as { range?: string }).range,
    }),
    loader: ({ deps, context, params, location }) =>
      ensure(
        context,
        analysisRunsQuery(
          runsArgs(
            deps.range,
            params.tab as ResultTab,
            validateRunsList(location.search as Record<string, unknown>),
          ),
        ),
      ),
    component: AnalyzerRunsPage,
    pendingComponent: AnalyzerRunsPage,
  },
)

function AnalyzerRunsPage() {
  const { tab } = Route.useParams()
  const { range } = Route.useLoaderDeps()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const meta = RESULTS_DESCRIPTIONS[tab as ResultTab]
  const read = useRunsPage(runsArgs(range, tab as ResultTab, search))
  return (
    <PageFrame
      title="Analysis results"
      description={meta.description}
      actions={<NewRunAction onQueued={() => undefined} />}
    >
      <RunsList
        read={read}
        label={`${meta.label} runs`}
        onChange={(change) =>
          void navigate({ to: '.', search: runsListSearch(change) } as never)
        }
      />
    </PageFrame>
  )
}
