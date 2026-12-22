import { Banner } from '@astryxdesign/core/Banner'
import { useQuery } from '@tanstack/react-query'
import {
  createFileRoute,
  getRouteApi,
  useNavigate,
} from '@tanstack/react-router'
import { SkeletonPanels } from '#/components/EntityBlocks'
import { DisplayRegions } from '#/components/DisplayRegions'
import {
  STATIC_SECTIONS,
  impliedStaticSection,
  staticSectionOf,
} from '#/components/analyzers/sections'
import type { StaticSection } from '#/components/analyzers/sections'
import { sectionOf } from '#/components/ViewTabs'
import { payloadStaticQuery } from '#/data/resources'
import type { PayloadStaticQuery } from '#/data/types'
import { browserTimeZone } from '#/lib/browserZone'
import { pageSsr } from '#/lib/pageSsr'
import { orPending } from '#/lib/pending'
import { keepWithin, startQuery } from '#/lib/query'

const parent = getRouteApi('/_layout/payloads/$hash')

type StaticSearch = { section?: StaticSection; strings_page?: number }

function validateStaticSearch(search: Record<string, unknown>): StaticSearch {
  const page = Number(search.strings_page)
  return {
    section: STATIC_SECTIONS.find((s) => s.id === search.section)?.id,
    strings_page: Number.isInteger(page) && page > 1 ? page : undefined,
  }
}

/** What the tab asks the backend for: the strings page, and the browser's
 * zone (the same on the server, from the cookie, as in the browser). */
const staticArgs = (search: StaticSearch): PayloadStaticQuery => ({
  stringsPage: search.strings_page,
  tz: browserTimeZone(),
})

export const Route = createFileRoute('/_layout/payloads/$hash/static')({
  ssr: pageSsr,
  validateSearch: validateStaticSearch,
  // The backend answers the whole tab in one read (dash#596); it starts with
  // the navigation and the regions fill in under their skeletons.
  loader: ({ params, context, location }) => {
    startQuery(
      context,
      payloadStaticQuery(
        params.hash,
        staticArgs(validateStaticSearch(location.search)),
      ),
    )
  },
  component: PayloadStatic,
  pendingComponent: PayloadStatic,
})

/** The payload's whole static analysis, as the backend wrote it out: file
 * type and hashes, packing, rules, YARA, indicators, strings, FLOSS, capa,
 * structure, embedded artifacts, crypto constants, Ghidra and the AI triage,
 * in three sections the top bar lists under Static (#450).
 * The sample is never executed here. */
function PayloadStatic() {
  const { hash } = parent.useParams()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const read = useQuery({
    ...keepWithin(1, payloadStaticQuery(hash, staticArgs(search))),
  })
  const page = orPending(read.data)
  const section = sectionOf(
    STATIC_SECTIONS,
    search.section ?? impliedStaticSection(search),
  )
  const onPage = (param: string, next: number) =>
    void navigate({
      to: '.',
      search: (prev: Record<string, unknown>) => ({
        ...prev,
        // Page 1 leaves `strings_page` out, which alone would mean Findings.
        section,
        [param]: next > 1 ? next : undefined,
      }),
      resetScroll: false,
    } as never)
  if (!page) {
    if (read.error)
      return (
        <Banner
          status="warning"
          title="The static analysis did not load"
          description={
            read.error instanceof Error
              ? read.error.message
              : String(read.error)
          }
        />
      )
    return <SkeletonPanels count={6} lines={6} />
  }
  return (
    <DisplayRegions
      regions={page.regions}
      shows={(region) => staticSectionOf(region.id) === section}
      onPage={onPage}
      busy={read.isPlaceholderData}
    />
  )
}
