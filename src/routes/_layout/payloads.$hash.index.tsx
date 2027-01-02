import { pageSsr } from '#/lib/pageSsr'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { MetaItem } from '#/components/MetaItem'
import { Grid } from '@astryxdesign/core/Grid'
import { Link } from '@astryxdesign/core/Link'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { createFileRoute, getRouteApi } from '@tanstack/react-router'
import { RelatedPanel } from '#/components/Related'
import { Panel, StatTile } from '#/components/DashboardBlocks'
import { formatDateTime } from '#/lib/format'
import { orPending } from '#/lib/pending'
import { startQuery } from '#/lib/query'
import { useQueries } from '@tanstack/react-query'
import {
  capeRunQuery,
  githubAnalysisQuery,
  relatedQuery,
  reputationQuery,
  revDeckRunQuery,
  trailQuery,
} from '#/data/resources'
import { usePayloadPage } from '#/data/pageData'
import { DocumentPages } from '#/components/DocumentPages'
import { PayloadProducedBy } from '#/components/PayloadOrigins'
import { Deferred } from '#/components/Deferred'
import { RunStateToken } from '#/components/analyzers/RunStateToken'
import { AnalysisPaths } from '#/components/analyzers/AnalysisPaths'
import { TrailRegion } from '#/components/finding/TrailRegion'
import { ReputationPanel } from '#/components/Reputation'
import { browserTimeZone } from '#/lib/browserZone'

const parent = getRouteApi('/_layout/payloads/$hash')

export const Route = createFileRoute('/_layout/payloads/$hash/')({
  ssr: pageSsr,
  // The slow reads start here and the page renders without waiting for
  // them: the related panel, and the three analyzers whose one-line result
  // the "Analyses of this sample" panel shows (#579: their own tabs read
  // them too, the payload shell no longer does).
  loader: ({ params, context }) => {
    startQuery(context, trailQuery('file', params.hash, browserTimeZone()))
    startQuery(context, relatedQuery('payload', params.hash))
    const rep = reputationArgs(params.hash)
    if (rep) startQuery(context, reputationQuery(rep))
    const [cape, revdeck, github] = analyzerReads(params.hash)
    startQuery(context, cape)
    startQuery(context, revdeck)
    startQuery(context, github)
  },
  component: PayloadOverview,
  pendingComponent: PayloadOverview,
})

/** The analyzers whose own record the overview summarizes in one line. */
const analyzerReads = (hash: string) =>
  [
    capeRunQuery(hash),
    revDeckRunQuery(hash),
    githubAnalysisQuery(hash),
  ] as const

/** Feeds and lookup services know SHA-256 checksums only. */
const reputationArgs = (hash: string) =>
  /^[0-9a-f]{64}$/i.test(hash)
    ? { hashes: [hash.toLowerCase()], tz: browserTimeZone() }
    : undefined

const UNAVAILABLE = 'unavailable'

/** One analyzer's line, from its read's state (see `analyses`). */
function lineOf<T>(
  read: { data: T | null | undefined; isError: boolean },
  line: (record: T) => string,
): string | null | undefined {
  if (read.isError) return UNAVAILABLE
  const data = orPending(read.data)
  return data === undefined ? undefined : data && line(data)
}

function PayloadOverview() {
  const loaded = usePayloadPage(parent.useParams().hash)
  const a = loaded?.analysis
  const p = a?.payload
  // The hash is in the address.
  const { hash } = parent.useParams()
  const base = `/payloads/${hash}`
  const [cape, revdeck, github] = useQueries({ queries: analyzerReads(hash) })
  const rep = reputationArgs(hash)
  // Each line: its result, null when the analyzer has not run, undefined
  // while its read loads, UNAVAILABLE when the read failed.
  const analyses: Array<[string, string, string | null | undefined]> = [
    [
      'Sandbox',
      a?.sandbox?.tab ?? 'sandbox',
      a && (a.sandbox?.display ?? null),
    ],
    ['Ghidra', 'ghidra', a && (a.ghidra ? 'decompiled' : null)],
    ['CAPE', 'cape', lineOf(cape, (run) => `malscore ${run.malscore}`)],
    ['RevDeck', 'revdeck', lineOf(revdeck, (run) => run.verdict)],
    [
      'GitHub',
      'github',
      lineOf(github, (g) => `${g.detections}/${g.engines} engines`),
    ],
  ]
  return (
    <VStack gap={4}>
      <Text type="code">{hash}</Text>
      <TrailRegion kind="file" id={hash} />
      {a && !a.sampleInStore && !a.analysed ? (
        <PayloadProducedBy hash={hash} />
      ) : (
        <Grid columns={{ minWidth: 180, repeat: 'fit' }} gap={4}>
          <StatTile
            label="Static risk"
            value={a?.staticRisk}
            caption="out of 100"
            href={`${base}/static`}
          />
          <StatTile
            label="Packing likelihood"
            value={a?.packingLikelihood}
            caption="percent"
            href={`${base}/static`}
          />
          <StatTile
            label="Extracted IOCs"
            value={a?.iocs.length}
            href={`${base}/indicators`}
          />
          <StatTile
            label="YARA matches"
            value={a?.yara.length}
            href={`${base}/indicators`}
          />
        </Grid>
      )}
      {rep && (
        <Deferred query={reputationQuery(rep)}>
          {(data) => (
            <ReputationPanel
              what="file"
              data={data}
              indicator={rep.hashes[0]}
            />
          )}
        </Deferred>
      )}
      <DocumentPages key={hash} hash={hash} />
      <Panel title="Analysis paths">
        <AnalysisPaths hash={hash} />
      </Panel>
      {a?.workbench && (
        <Panel title="Workbench static analysis">
          <VStack gap={2}>
            <HStack gap={2} wrap="wrap">
              <RunStateToken state={a.workbench.state} />
              <Text type="supporting">{`updated ${formatDateTime(a.workbench.updatedAt)}`}</Text>
            </HStack>
            <Text>{a.workbench.summary}</Text>
            <HStack gap={4} wrap="wrap">
              <Link href={`${base}/runs`}>Analysis results</Link>
              <Link href={`${base}/static`}>Static view</Link>
            </HStack>
          </VStack>
        </Panel>
      )}
      <Panel title="Analyses of this sample">
        <HStack gap={4} wrap="wrap">
          {analyses.map(([label, tab, result]) =>
            result === undefined ? (
              <Skeleton key={tab} width={120} height={14} />
            ) : result === UNAVAILABLE ? (
              <Link
                key={tab}
                href={`${base}/${tab}`}
              >{`${label}: result unavailable`}</Link>
            ) : result ? (
              <Link
                key={tab}
                href={`${base}/${tab}`}
              >{`${label}: ${result}`}</Link>
            ) : (
              <Text key={tab} type="supporting">{`${label}: not run`}</Text>
            ),
          )}
        </HStack>
      </Panel>
      <Grid columns={{ minWidth: 340, repeat: 'fit' }} gap={4}>
        <Panel title="What this file is">
          <MetadataList label={{ position: 'start', width: 128 }}>
            <MetaItem label="File type">{a?.fileType}</MetaItem>
            <MetaItem label="Platform">{p && p.platform}</MetaItem>
            <MetaItem label="MIME">{p && p.mime}</MetaItem>
            <MetaItem label="Size">
              {p && `${p.sizeBytes.toLocaleString('en-US')} bytes`}
            </MetaItem>
            <MetaItem label="Copies captured">{p && String(p.copies)}</MetaItem>
            <MetaItem label="First captured">
              {p && formatDateTime(p.capturedAt)}
            </MetaItem>
            {a?.entryPoint && (
              <MetadataListItem label="Entry point">
                {a.entryPoint}
              </MetadataListItem>
            )}
            {a?.classification && (
              <MetadataListItem label="Script class">
                {a.classification}
              </MetadataListItem>
            )}
            <MetaItem label="Analysis path">
              {p &&
                (p.dynamic
                  ? 'static + dynamic (sandbox route available)'
                  : 'static only')}
            </MetaItem>
            <MetaItem label="MD5">
              {a && <Text type="code">{a.hashes.md5}</Text>}
            </MetaItem>
            <MetaItem label="SHA-1">
              {a && <Text type="code">{a.hashes.sha1}</Text>}
            </MetaItem>
            <MetaItem label="ssdeep">
              {a && <Text type="code">{a.hashes.ssdeep}</Text>}
            </MetaItem>
          </MetadataList>
        </Panel>
      </Grid>
      <Deferred query={relatedQuery('payload', Route.useParams().hash)}>
        {(groups) => (
          <RelatedPanel center={`${hash.slice(0, 16)}…`} groups={groups} />
        )}
      </Deferred>
    </VStack>
  )
}
