import { pageSsr } from '#/lib/pageSsr'
import { Banner } from '@astryxdesign/core/Banner'
import { VStack } from '@astryxdesign/core/Stack'
import { Token } from '@astryxdesign/core/Token'
import { Outlet, createFileRoute, notFound } from '@tanstack/react-router'
import {
  PayloadOperatorMenu,
  VERDICT_COLOR,
} from '#/components/analyzers/PayloadBlocks'
import { EntityFrame } from '#/components/EntityFrame'
import { OpenInMenu } from '#/components/OpenInMenu'
import { PayloadReportButton } from '#/components/analyzers/PayloadReportButton'
import { virusTotalLink } from '#/lib/toolLinks'
import { entityTabs } from '#/components/ViewTabs'
import type { ViewTab } from '#/components/ViewTabs'
import { NotFound } from '#/components/NotFound'
import { loadPayloadPage, usePayloadPage } from '#/data/pageData'
import { formatDateTime, formatNumber } from '#/lib/format'
import {
  GHIDRA_SECTIONS,
  REVDECK_SECTIONS,
  SANDBOX_SECTIONS,
  STATIC_SECTIONS,
  impliedStaticSection,
} from '#/components/analyzers/sections'

const LINUX_SANDBOX = SANDBOX_SECTIONS.filter((s) => s.id !== 'file')
const STATIC_TAB: ViewTab = {
  id: 'static',
  label: 'Static',
  sections: STATIC_SECTIONS,
  impliedSection: impliedStaticSection,
}
const REVDECK_TAB: ViewTab = {
  id: 'revdeck',
  label: 'RevDeck',
  sections: REVDECK_SECTIONS,
}

export const Route = createFileRoute('/_layout/payloads/$hash')({
  ssr: pageSsr,
  staticData: {
    viewTabs: entityTabs({
      label: 'Payload views',
      basePath: (params) => `/payloads/${params.hash}`,
      tabs: tabsFor,
    }),
  },
  loader: async ({ params, context }) => {
    const page = await loadPayloadPage(context, params.hash)
    if (!page) throw notFound()
    return page
  },
  notFoundComponent: () => (
    <NotFound
      title="Payload"
      description="No captured payload has this hash."
    />
  ),
  component: PayloadLayout,
  pendingComponent: PayloadLayout,
})

/** One captured file and every analysis of it, in one place (epic #25). */
function PayloadLayout() {
  const loaded = usePayloadPage(Route.useParams().hash)
  // The hash is in the address: the title and the actions need no data.
  const { hash } = Route.useParams()
  const a = loaded?.analysis
  const delivery = loaded?.delivery
  const p = a?.payload
  // The file left the store but its analyses are still on record (APIARY#4078): no size, capture or download to show.
  const absent = a?.sampleInStore === false
  // Only a recorded run names it (APIARY#4663): no analysis, so no scores.
  const producedOnly = absent && !a.analysed
  // The latest deterministic analysis (the Workbench card, shared with the
  // analysis page); the legacy static document's score only without one.
  const latest = a?.workbench?.deterministic

  return (
    <EntityFrame
      kind="Payload"
      title={`${hash.slice(0, 16)}…`}
      description={
        a && p
          ? producedOnly
            ? 'Produced by a recorded run'
            : absent
              ? 'Sample file not in the store'
              : `${a.fileType} · ${p.platform}`
          : undefined
      }
      basePath={`/payloads/${hash}`}
      actions={
        <>
          <PayloadReportButton hash={hash} />
          {!absent && <PayloadOperatorMenu hash={hash} />}
          <OpenInMenu links={[virusTotalLink(hash)]} />
        </>
      }
      tokens={
        p && (
          <>
            {p.verdict && (
              <Token
                size="sm"
                color={VERDICT_COLOR[p.verdict.label]}
                label={p.verdict.label}
              />
            )}
            {p.verdict?.family && (
              <Token size="sm" color="purple" label={p.verdict.family} />
            )}
            {p.sources.map((s) => (
              <Token key={s} size="sm" label={s} />
            ))}
          </>
        )
      }
      facts={[
        {
          label: 'Size',
          value:
            p &&
            (absent
              ? 'Not in the store'
              : `${formatNumber(p.sizeBytes)} bytes`),
        },
        {
          label: 'First captured',
          value: p && (absent ? 'Not recorded' : formatDateTime(p.capturedAt)),
        },
        {
          label: 'Copies',
          value: p && (absent ? 'Not recorded' : formatNumber(p.copies)),
        },
        latest
          ? {
              label: 'Risk (latest analysis)',
              value: `${latest.riskScore} / 100`,
            }
          : {
              label: 'Static risk',
              value:
                a && (producedOnly ? 'Not analysed' : `${a.staticRisk} / 100`),
            },
        {
          label: 'Delivered by',
          value:
            delivery &&
            `${formatNumber(delivery.sources.length)} ${delivery.sources.length === 1 ? 'address' : 'addresses'}`,
        },
      ]}
    >
      <VStack gap={3}>
        {absent && !producedOnly && (
          <Banner
            status="info"
            title="Sample file not in the store"
            description="The captured file for this hash is not stored here, so there is no size, capture time, copy count or download. Every analysis recorded for it is still shown in the tabs, and File origins names the runs that produced it, where one did."
          />
        )}
        <Outlet />
      </VStack>
    </EntityFrame>
  )
}

/** The top-bar tabs: static until the loader data arrives, then with counts. */
function tabsFor(loaded: unknown): ViewTab[] {
  if (!loaded)
    return [
      { id: 'overview', label: 'Overview' },
      STATIC_TAB,
      { id: 'runs', label: 'Analysis runs' },
      { id: 'origins', label: 'File origins' },
      { id: 'indicators', label: 'Indicators' },
      { id: 'sandbox', label: 'Sandbox', sections: LINUX_SANDBOX },
      { id: 'ghidra', label: 'Ghidra', sections: GHIDRA_SECTIONS },
      { id: 'cape', label: 'CAPE' },
      REVDECK_TAB,
      { id: 'github', label: 'GitHub' },
      { id: 'delivered-by', label: 'Delivered by' },
      { id: 'sessions', label: 'Sessions' },
      { id: 'timeline', label: 'Timeline' },
      { id: 'fields', label: 'Every field' },
    ]
  const data = loaded as ReturnType<typeof Route.useLoaderData>
  const { analysis: a, delivery } = data
  return [
    { id: 'overview', label: 'Overview' },
    STATIC_TAB,
    { id: 'runs', label: 'Analysis runs' },
    { id: 'origins', label: 'File origins' },
    {
      id: 'indicators',
      label: 'Indicators',
      count: a?.iocs.length + a?.yara.length,
    },
    // File forensics reads a Windows PE; other samples have nothing there.
    {
      id: 'sandbox',
      label: 'Sandbox',
      sections: a?.payload.kind === 'PE32' ? SANDBOX_SECTIONS : LINUX_SANDBOX,
    },
    { id: 'ghidra', label: 'Ghidra', sections: GHIDRA_SECTIONS },
    { id: 'cape', label: 'CAPE' },
    REVDECK_TAB,
    { id: 'github', label: 'GitHub' },
    {
      id: 'delivered-by',
      label: 'Delivered by',
      count: delivery?.sources.length,
    },
    { id: 'sessions', label: 'Sessions', count: delivery?.sessions.length },
    { id: 'timeline', label: 'Timeline' },
    { id: 'fields', label: 'Every field' },
  ]
}
